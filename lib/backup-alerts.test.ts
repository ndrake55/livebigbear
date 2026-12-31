import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { backupFor, backupOverText, backupText, resetBackupTablesForTests, runBackupAlerts } from './backup-alerts';
import { setSqlForTests, type Sql } from './db';
import type { Trip } from './drivetime';
import { DEFAULT_PREFS, normalizePrefs } from './prefs';
import { ensureEmailTables, resetEmailTablesForTests } from './subscribers';
import { ensureTextTables, resetTextTablesForTests } from './text-plan';

let pg: PGlite;
let sql: Sql;
beforeAll(async () => {
  pg = new PGlite();
  sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  setSqlForTests(sql);
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});

let texts: { to: string; body: string }[] = [];
beforeEach(async () => {
  // Test database only: start each case from nothing.
  await pg.exec('DROP TABLE IF EXISTS backup_text_log; DROP TABLE IF EXISTS drive_backups; DROP TABLE IF EXISTS text_log; DROP TABLE IF EXISTS text_codes; DROP TABLE IF EXISTS email_subscribers; DROP TABLE IF EXISTS email_rate;');
  resetEmailTablesForTests();
  resetTextTablesForTests();
  resetBackupTablesForTests();
  await ensureEmailTables();
  await ensureTextTables();
  texts = [];
  delete process.env.BACKUP_TEXTS;
  delete process.env.TEXT_ALERTS;
});

// A Sunday, 1 PM Pacific.
const T0 = new Date('2027-01-17T13:00:00-08:00');
const plus = (min: number) => new Date(T0.getTime() + min * 60_000);
const trip = (way: string, dir: Trip['dir'], delay: number, usual = 50, over: Partial<Trip> = {}): Trip => ({ way, dir, minutes: usual + delay, usual, delay, miles: 31, pace: delay >= 25 ? 'jammed' : delay >= 10 ? 'slow' : 'normal', onWay: true, ...over });
async function person(email: string, phone: string, prefs: Partial<typeof DEFAULT_PREFS> = {}): Promise<string> {
  const id = String((await sql`INSERT INTO email_subscribers (email, status, confirmed_at, prefs) VALUES (${email}, 'confirmed', now(), ${JSON.stringify({ ...DEFAULT_PREFS, quietFrom: 0, quietTo: 0, ...prefs })}::jsonb) RETURNING id`)[0].id);
  await sql`UPDATE email_subscribers SET phone = ${phone}, phone_verified_at = now(), text_status = 'active', texts_stopped = false WHERE email = ${email}`;
  return id;
}
const check = (trips: Trip[], now: Date, closed: string[] = []) => runBackupAlerts(trips, closed, now, { send: async (to, body) => void texts.push({ to, body }), on: true });

describe('the backup setting', () => {
  it('starts everyone at an hour or more, and a saved "never" stays never', () => {
    expect(DEFAULT_PREFS.textBackup).toBe(60);
    expect(normalizePrefs({}).textBackup).toBe(60);
    expect(normalizePrefs({ textBackup: 0 }).textBackup).toBe(0);
    expect(normalizePrefs({ textBackup: '0' }).textBackup).toBe(0);
    expect(normalizePrefs({ textBackup: '30' }).textBackup).toBe(30);
    expect(normalizePrefs({ textBackup: 15 }).textBackup).toBe(15);
    expect(normalizePrefs({ textBackup: 45 }).textBackup).toBe(60);
    expect(normalizePrefs({ textBackup: 'lots' }).textBackup).toBe(60);
  });

  it('respects roads, days, pause, quiet hours and "never"', () => {
    const p = { ...DEFAULT_PREFS, quietFrom: 21, quietTo: 6 };
    expect(backupFor(p, '330', '2027-01-17', 0, 13)).toBe(true);
    expect(backupFor(p, '330', '2027-01-17', 0, 22)).toBe(false);
    expect(backupFor({ ...p, textBackup: 0 }, '330', '2027-01-17', 0, 13)).toBe(false);
    expect(backupFor({ ...p, days: [5] }, '330', '2027-01-17', 0, 13)).toBe(false);
    expect(backupFor({ ...p, pauseUntil: '2027-02-01' }, '330', '2027-01-17', 0, 13)).toBe(false);
    // Roads are matched through the way's own stretches: Hwy 330's way also runs on the front of Hwy 18.
    expect(backupFor({ ...p, roads: ['38'] }, '330', '2027-01-17', 0, 13)).toBe(false);
    expect(backupFor({ ...p, roads: ['18-front'] }, '330', '2027-01-17', 0, 13)).toBe(true);
  });

  it('the texts say how bad it is, fit in one message, and never say open or clear', () => {
    const bad = trip('330', 'down', 65);
    const body = backupText(bad, [bad, trip('38', 'down', 2, 80), trip('crestline', 'down', 30, 66)]);
    expect(body).toBe('Live Big Bear: Hwy 330 down the hill is about 1 hr 5 min slower than usual: 1 hr 55 min to Highland. Hwy 38: usual time. livebigbear.com Reply STOP to end.');
    expect(body.length).toBeLessThanOrEqual(160);
    // No other way is named when none is at its usual time, or for the desert side.
    expect(backupText(bad, [bad, trip('38', 'down', 20, 80)])).not.toContain(': usual time.');
    expect(backupText(trip('back', 'up', 40, 37), [trip('38', 'up', 0, 80)])).not.toContain('Hwy 38');
    // A way up is never offered for a drive down.
    expect(backupText(bad, [bad, trip('38', 'up', 0, 80)])).not.toContain('Hwy 38');
    const over = backupOverText(trip('330', 'up', 3));
    expect(over).toBe('Live Big Bear: Hwy 330 up the hill is back to about its usual time: 53 min from Highland. livebigbear.com Reply STOP to end.');
    for (const t of [body, over, backupText(trip('crestline', 'up', 125, 66), [trip('38', 'up', 0, 80)])]) {
      expect(t.length).toBeLessThanOrEqual(160);
      expect(t).not.toMatch(/\bopen\b|\bclear\b/i);
    }
  });
});

describe('sending backup texts', () => {
  it('everyone hears at an hour or more; smaller delays only reach people who chose them', async () => {
    await person('default@example.com', '+19095550001');
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    await person('never@example.com', '+19095550003', { textBackup: 0 });
    await check([trip('330', 'down', 35)], T0);
    expect(texts.map((t) => t.to)).toEqual(['+19095550002']);
    // It grows past an hour: the default person hears now, the other is not told again.
    await check([trip('330', 'down', 70)], plus(20));
    expect(texts.map((t) => t.to)).toEqual(['+19095550002', '+19095550001']);
    await check([trip('330', 'down', 90)], plus(40));
    await check([trip('330', 'down', 45)], plus(60));
    expect(texts.length).toBe(2);
  });

  it('two texts at most per backup: one at the start, one when it is back to usual, and only for people who were told', async () => {
    await person('default@example.com', '+19095550001');
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    await check([trip('330', 'down', 40)], T0);
    await check([trip('330', 'down', 12)], plus(20));
    // Between the end mark and the start mark: nothing is sent and it is not over yet.
    expect(texts.length).toBe(1);
    const run = await check([trip('330', 'down', 4)], plus(40));
    expect(texts.map((t) => t.to)).toEqual(['+19095550002', '+19095550002']);
    expect(texts[1].body).toContain('back to about its usual time');
    expect(run.open).toBe(0);
    await check([trip('330', 'down', 2)], plus(60));
    expect(texts.length).toBe(2);
    // A new backup later the same day is a new one.
    await check([trip('330', 'down', 50)], plus(180));
    expect(texts.length).toBe(3);
  });

  it('up and down, and each way, are separate backups', async () => {
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    const run = await check([trip('330', 'down', 40), trip('330', 'up', 3), trip('38', 'down', 45, 80)], T0);
    expect(texts.length).toBe(2);
    expect(run.open).toBe(2);
  });

  it('always leaves one text of the daily limit free for a road closing', async () => {
    await person('cap@example.com', '+19095550005', { textBackup: 15, textCap: 3 });
    const run = await check([trip('330', 'down', 40), trip('38', 'down', 45, 80), trip('crestline', 'down', 50, 66)], T0);
    expect(texts.length).toBe(2);
    expect(run.capped).toBe(1);
  });

  it('says nothing for a way with a closed road, and a closure ends a backup without a "back to usual" text', async () => {
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    await check([trip('330', 'down', 70)], T0, ['330']);
    expect(texts).toEqual([]);
    await check([trip('38', 'down', 70, 80)], plus(20));
    expect(texts.length).toBe(1);
    const run = await check([trip('38', 'down', 5, 80)], plus(40), ['38']);
    expect(texts.length).toBe(1);
    expect(run.open).toBe(0);
  });

  it('a trip TomTom sent another way changes nothing', async () => {
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    await check([trip('330', 'down', 40)], T0);
    const run = await check([trip('330', 'down', 0, 50, { onWay: false })], plus(20));
    expect(run.open).toBe(1);
    expect(texts.length).toBe(1);
    expect((await check([trip('330', 'up', 90, 50, { onWay: false })], plus(40))).sent).toBe(0);
  });

  it('a backup never seen to end is dropped quietly: no morning "back to usual" text', async () => {
    await person('thirty@example.com', '+19095550002', { textBackup: 30 });
    await check([trip('330', 'down', 40)], new Date('2027-01-17T22:40:00-08:00'));
    texts = [];
    const run = await check([trip('330', 'down', 1)], new Date('2027-01-18T07:00:00-08:00'));
    expect(texts).toEqual([]);
    expect(run.open).toBe(0);
  });

  it('quiet hours hold, and it can be switched off', async () => {
    await person('night@example.com', '+19095550006', { textBackup: 15, quietFrom: 12, quietTo: 15 });
    await check([trip('330', 'down', 70)], T0);
    expect(texts).toEqual([]);
    process.env.BACKUP_TEXTS = 'off';
    expect((await check([trip('38', 'down', 70, 80)], plus(180))).note).toBe('Switched off.');
    delete process.env.BACKUP_TEXTS;
    process.env.TEXT_ALERTS = 'off';
    expect((await check([trip('38', 'down', 70, 80)], plus(180))).note).toBe('Switched off.');
    expect(texts).toEqual([]);
  });
});

describe('backup alerts in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('run only straight after a new set of drive times, and never ask TomTom themselves', () => {
    const cron = read('app', 'api', 'cron', 'poll', 'route.ts');
    expect(cron.indexOf('refreshDriveTimes(')).toBeLessThan(cron.indexOf('runBackupAlerts('));
    expect(cron).toContain("if (drive.startsWith('Asked TomTom')) {");
    expect(read('lib', 'drivetime.ts')).toContain('return `Asked TomTom ${asked} times:');
    expect(read('lib', 'backup-alerts.ts')).not.toMatch(/tomtom\.com|refreshDriveTimes|fetch\(/);
  });

  it('the choice is on both settings pages and saved by both', () => {
    expect(read('app', 'alerts', 'text-section.tsx')).toContain('name="textBackup"');
    expect(read('app', 'api', 'subscribe', 'prefs', 'route.ts')).toContain("textBackup: String(form.get('textBackup') ?? '')");
    expect(read('app', 'api', 'subscribe', 'prefs', 'route.ts')).toContain('textBackup: before.textBackup');
    expect(read('app', 'api', 'text', 'choose', 'route.ts')).toContain("textBackup: String(form.get('textBackup') ?? '')");
  });

  it('cabin guests are never sent backup texts', () => {
    expect(read('lib', 'backup-alerts.ts')).not.toMatch(/host_guests|guest-send|from '\.\/guests'/);
  });
});
