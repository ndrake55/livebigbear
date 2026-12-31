import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Incident } from './chp';
import { crashLevelCovers, crashText, resetCrashTextTablesForTests, runCrashTexts, wantsCrashText } from './crash-texts';
import { setSqlForTests, type Sql } from './db';
import { listIncidentLog, recordIncidents, resetIncidentLogForTests } from './incident-log';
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
  await pg.exec('DROP TABLE IF EXISTS crash_text_log; DROP TABLE IF EXISTS chp_incident_log; DROP TABLE IF EXISTS text_log; DROP TABLE IF EXISTS text_codes; DROP TABLE IF EXISTS email_subscribers; DROP TABLE IF EXISTS email_rate;');
  resetEmailTablesForTests();
  resetTextTablesForTests();
  resetIncidentLogForTests();
  resetCrashTextTablesForTests();
  await ensureEmailTables();
  await ensureTextTables();
  texts = [];
  delete process.env.CRASH_TEXTS;
  delete process.env.TEXT_ALERTS;
});

// A Saturday, 10 AM Pacific.
const T0 = new Date('2027-01-16T10:00:00-08:00');
const plus = (min: number) => new Date(T0.getTime() + min * 60_000);
const inc = (over: Partial<Incident> = {}): Incident => ({ id: '0412', route: '330', kind: 'crash', impact: 'blocking', title: 'Crash, no injuries', where: 'Hwy 330 northbound, at Highland Ave', direction: 'northbound', at: T0.toISOString(), time: '10:00 AM', notes: [], lat: 34.2, lon: -117.1, ...over });
const chp = (incidents: Incident[], over: Record<string, unknown> = {}) => ({ ok: true, incidents, ...over });
async function person(email: string, phone: string, prefs: Partial<typeof DEFAULT_PREFS> = {}): Promise<string> {
  const id = String((await sql`INSERT INTO email_subscribers (email, status, confirmed_at, prefs) VALUES (${email}, 'confirmed', now(), ${JSON.stringify({ ...DEFAULT_PREFS, quietFrom: 0, quietTo: 0, ...prefs })}::jsonb) RETURNING id`)[0].id);
  await sql`UPDATE email_subscribers SET phone = ${phone}, phone_verified_at = now(), text_status = 'active', texts_stopped = false WHERE email = ${email}`;
  return id;
}
/** One scheduled check: the log is written, then crash texts run. */
async function check(list: Incident[], now: Date, closed: string[] = [], over: Record<string, unknown> = {}) {
  await recordIncidents(chp(list, over), closed, null, now);
  return runCrashTexts(chp(list, over), closed, now, { send: async (to, body) => void texts.push({ to, body }), on: true });
}

describe('the crash setting', () => {
  it('starts everyone on "every lane blocked only", and keeps only values it knows', () => {
    expect(DEFAULT_PREFS.textCrash).toBe('full');
    expect(normalizePrefs({}).textCrash).toBe('full');
    expect(normalizePrefs({ textCrash: 'lanes' }).textCrash).toBe('lanes');
    expect(normalizePrefs({ textCrash: 'all' }).textCrash).toBe('all');
    expect(normalizePrefs({ textCrash: 'everything!' }).textCrash).toBe('full');
  });

  it('each level adds only what it says', () => {
    const some = inc();
    const none = inc({ impact: 'info' });
    expect([crashLevelCovers('full', some), crashLevelCovers('lanes', some), crashLevelCovers('all', some)]).toEqual([false, true, true]);
    expect([crashLevelCovers('full', none), crashLevelCovers('lanes', none), crashLevelCovers('all', none)]).toEqual([false, false, true]);
    // A full blockage is the other alert's job, at every level.
    expect(crashLevelCovers('all', inc({ impact: 'closed' }))).toBe(false);
    // A hazard counts only when it blocks a lane.
    expect(crashLevelCovers('all', inc({ kind: 'hazard', impact: 'info' }))).toBe(false);
    expect(crashLevelCovers('lanes', inc({ kind: 'hazard' }))).toBe(true);
    // Never fires, roadwork, weather reports, or streets inside the valley.
    for (const kind of ['fire', 'roadwork', 'weather'] as const) expect(crashLevelCovers('all', inc({ kind }))).toBe(false);
    expect(crashLevelCovers('all', inc({ route: 'valley' }))).toBe(false);
  });

  it('respects the roads, days, pause and quiet hours the person chose', () => {
    const p = { ...DEFAULT_PREFS, textCrash: 'lanes' as const, quietFrom: 21, quietTo: 6 };
    expect(wantsCrashText(p, inc(), '2027-01-16', 6, 10)).toBe(true);
    expect(wantsCrashText(p, inc(), '2027-01-16', 6, 22)).toBe(false);
    expect(wantsCrashText({ ...p, roads: ['38'] }, inc(), '2027-01-16', 6, 10)).toBe(false);
    expect(wantsCrashText({ ...p, days: [0] }, inc(), '2027-01-16', 6, 10)).toBe(false);
    expect(wantsCrashText({ ...p, pauseUntil: '2027-02-01' }, inc(), '2027-01-16', 6, 10)).toBe(false);
  });

  it('the text fits in one message and only says what CHP reports', () => {
    const body = crashText(inc());
    expect(body).toBe('Live Big Bear: CHP reports: crash, Hwy 330 northbound, at Highland Ave. Some lanes blocked. livebigbear.com Reply STOP to end.');
    expect(crashText(inc({ impact: 'info' }))).toContain('No lanes reported blocked.');
    const long = crashText(inc({ where: `Hwy 18 westbound, between ${'a very long place name '.repeat(12)}` }));
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long).toMatch(/Reply STOP to end\.$/);
    expect(body + long).not.toMatch(/\bopen\b|\bclear\b/i);
  });
});

describe('sending crash texts', () => {
  it('sends nothing to anyone who has not turned the setting up', async () => {
    await person('default@example.com', '+19095550001');
    await check([inc()], T0);
    const run = await check([inc()], plus(10));
    expect(texts).toEqual([]);
    expect(run.note).toBe('Nobody has asked for crash texts.');
  });

  it('waits for the second check, then sends one text per report and never repeats it', async () => {
    await person('lanes@example.com', '+19095550002', { textCrash: 'lanes' });
    await check([inc()], T0);
    expect(texts).toEqual([]);
    await check([inc()], plus(10));
    expect(texts.map((t) => t.to)).toEqual(['+19095550002']);
    await check([inc()], plus(20));
    await check([inc()], plus(30));
    // Gone: no "cleared" follow-up for a small crash.
    await check([], plus(40));
    expect(texts.length).toBe(1);
    expect((await listIncidentLog())[0].crashTexts).toBe(1);
  });

  it('each person gets only the level they chose', async () => {
    await person('lanes@example.com', '+19095550002', { textCrash: 'lanes' });
    await person('all@example.com', '+19095550003', { textCrash: 'all' });
    const minor = inc({ id: '0500', impact: 'info' });
    await check([inc(), minor], T0);
    await check([inc(), minor], plus(10));
    expect(texts.filter((t) => t.to === '+19095550002').length).toBe(1);
    expect(texts.filter((t) => t.to === '+19095550003').length).toBe(2);
  });

  it('never texts about old news: a report first seen over an hour ago', async () => {
    await check([inc()], T0);
    await check([inc()], plus(10));
    // They turn the setting on later, while the same report is still there.
    await person('late@example.com', '+19095550004', { textCrash: 'lanes' });
    await check([inc()], plus(70));
    expect(texts).toEqual([]);
  });

  it('always leaves one text of the daily limit free for a road closing', async () => {
    const id = await person('cap@example.com', '+19095550005', { textCrash: 'all', textCap: 3 });
    const list = ['a', 'b', 'c', 'd'].map((x) => inc({ id: x }));
    await check(list, T0);
    const run = await check(list, plus(10));
    expect(texts.length).toBe(2);
    expect(run.capped).toBe(2);
    expect((await sql`SELECT count(*)::int AS n FROM text_log WHERE subscriber = ${id}::bigint`)[0].n).toBe(2);
  });

  it('sends nothing for a road Caltrans has closed, during a CHP outage, or when switched off', async () => {
    await person('lanes@example.com', '+19095550002', { textCrash: 'lanes' });
    await check([inc()], T0, ['330']);
    await check([inc()], plus(10), ['330']);
    expect(texts).toEqual([]);
    const other = inc({ id: '0900', route: '38', where: 'Hwy 38 eastbound' });
    await check([other], plus(20));
    expect((await check([other], plus(30), [], { ok: false })).note).toMatch(/not answering/);
    expect((await check([other], plus(30), [], { keptFrom: T0.toISOString() })).note).toMatch(/not answering/);
    process.env.CRASH_TEXTS = 'off';
    expect((await check([other], plus(30))).note).toBe('Switched off.');
    expect(texts).toEqual([]);
    delete process.env.CRASH_TEXTS;
    await check([other], plus(40));
    expect(texts.length).toBe(1);
  });
});

describe('crash texts in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('run after the incident log is written, and after the full-blockage alert', () => {
    const cron = read('app', 'api', 'cron', 'poll', 'route.ts');
    expect(cron.indexOf('runBlockageAlerts(')).toBeLessThan(cron.indexOf('recordIncidents('));
    expect(cron.indexOf('recordIncidents(')).toBeLessThan(cron.indexOf('runCrashTexts('));
  });

  it('the choice is on the text settings form and saved with it, and the consent wording is untouched', () => {
    const section = read('app', 'alerts', 'text-section.tsx');
    expect(section).toContain('name="textCrash"');
    expect(section).toContain('one text of your limit is always kept free for a road closing');
    const save = read('app', 'api', 'subscribe', 'prefs', 'route.ts');
    expect(save).toContain("textCrash: String(form.get('textCrash') ?? '')");
    expect(save).toContain('textCrash: before.textCrash');
  });

  it('cabin guests are never sent crash texts', () => {
    expect(read('lib', 'crash-texts.ts')).not.toMatch(/host_guests|guest-send|from '\.\/guests'/);
  });
});
