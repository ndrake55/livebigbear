import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { blockedText, clearedText, runBlockageAlerts } from './blockage-alerts';
import type { RouteSummary } from './caltrans';
import { SAMPLE_INCIDENTS } from './chp';
import { setSqlForTests, type Sql } from './db';
import type { Mail } from './mailer';
import { DEFAULT_PREFS } from './prefs';
import { ROUTES } from './routes';
import type { Level } from './status';
import { resetSendLogForTests } from './storm-mail';
import { resetEmailTablesForTests, ensureEmailTables } from './subscribers';
import { ensureTextTables, resetTextTablesForTests } from './text-plan';

let pg: PGlite;
let sql: Sql;
beforeAll(async () => {
  process.env.EMAIL_TOKEN_SECRET = 'test-secret';
  pg = new PGlite();
  sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  setSqlForTests(sql);
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});

const routes = (levels: Record<string, Level> = {}): RouteSummary[] => ROUTES.map((def) => ({ def, level: levels[def.id] ?? 'open', points: [], description: '', since: '' }));
// Sample log 1 is every lane blocked on Hwy 330.
const blocked = { ok: true, incidents: SAMPLE_INCIDENTS };
const quiet = { ok: true, incidents: [] };
const down = { ok: false, incidents: [] };
const at = (hhmm: string) => new Date(`2027-01-16T${hhmm}:00-08:00`);

let mails: Mail[] = [];
let texts: { to: string; body: string }[] = [];
const o = () => ({ mail: async (m: Mail) => void mails.push(m), text: async (to: string, body: string) => void texts.push({ to, body }), mailOn: true, textOn: true });
const go = (chp: typeof blocked, time: string, r = routes()) => runBlockageAlerts(r, chp, null, at(time), o());

async function person(email: string, prefs: Partial<typeof DEFAULT_PREFS> = {}, phone = ''): Promise<void> {
  await sql`INSERT INTO email_subscribers (email, status, confirmed_at, prefs) VALUES (${email}, 'confirmed', now(), ${JSON.stringify({ ...DEFAULT_PREFS, ...prefs })}::jsonb)`;
  if (phone) await sql`UPDATE email_subscribers SET phone = ${phone}, phone_verified_at = now(), text_status = 'active', texts_stopped = false WHERE email = ${email}`;
}

beforeEach(async () => {
  await pg.exec('DROP TABLE IF EXISTS text_log; DROP TABLE IF EXISTS text_codes; DROP TABLE IF EXISTS email_subscribers; DROP TABLE IF EXISTS email_rate; DROP TABLE IF EXISTS email_sends; DROP TABLE IF EXISTS app_notes;');
  resetEmailTablesForTests();
  resetTextTablesForTests();
  resetSendLogForTests();
  await ensureEmailTables();
  await ensureTextTables();
  mails = [];
  texts = [];
  delete process.env.BLOCKAGE_ALERTS;
  await person('free@example.com');
  await person('paid@example.com', {}, '+19095551234');
});

describe('crash closure alerts', () => {
  it('waits for a second check, then emails and texts once', async () => {
    expect((await go(blocked, '14:00')).waiting).toEqual(['330']);
    expect(mails).toHaveLength(0);
    expect(texts).toHaveLength(0);

    const second = await go(blocked, '14:10');
    expect(second.alerted).toEqual(['330']);
    expect(mails.map((m) => m.to).sort()).toEqual(['free@example.com', 'paid@example.com']);
    expect(mails[0].subject).toBe('Big Bear road blocked: Hwy 330');
    expect(mails[0].text).toContain('CHP reports every lane blocked on Hwy 330');
    expect(mails[0].text).not.toContain('Caltrans has just reported a closure');
    // This subscriber's first alert text carries their "Choose your alerts" link in place of the plain site address.
    expect(texts).toHaveLength(1);
    expect(texts[0].to).toBe('+19095551234');
    expect(texts[0].body.replace(/ Choose your alerts: livebigbear\.com\/a\/[A-Z2-9]{10} Reply/, ' livebigbear.com Reply')).toBe(blockedText('Hwy 330', SAMPLE_INCIDENTS[0]));
    expect(texts[0].body).toContain('Hwy 330 BLOCKED. CHP reports every lane blocked');

    // Still blocked an hour later: nobody is told again.
    await go(blocked, '14:20');
    await go(blocked, '15:20');
    expect(mails).toHaveLength(2);
    expect(texts).toHaveLength(1);
  });

  it('says nothing about a report that is gone by the next check', async () => {
    await go(blocked, '14:00');
    const second = await go(quiet, '14:10');
    expect(second).toMatchObject({ alerted: [], cleared: [] });
    // Back again later: the count starts over.
    expect((await go(blocked, '14:20')).waiting).toEqual(['330']);
    expect(mails).toHaveLength(0);
    expect(texts).toHaveLength(0);
  });

  it('texts "no longer blocked", never "open", only to people who were told', async () => {
    await person('late@example.com', { quietFrom: 13, quietTo: 15 }, '+19095550000');
    await go(blocked, '14:00');
    await go(blocked, '14:10');
    expect(texts.map((t) => t.to)).toEqual(['+19095551234']);
    const cleared = await go(quiet, '15:30');
    expect(cleared.cleared).toEqual(['330']);
    expect(texts[1]).toEqual({ to: '+19095551234', body: clearedText('Hwy 330') });
    expect(texts).toHaveLength(2);
    expect(texts[1].body).not.toMatch(/\bopen\b|reopened|clear\b/i);
    // And only once.
    await go(quiet, '15:40');
    expect(texts).toHaveLength(2);
    // No "cleared" email is sent.
    expect(mails).toHaveLength(3);
  });

  it('does not read a CHP outage as the road clearing, or as a second sighting', async () => {
    await go(blocked, '14:00');
    expect((await go(down, '14:10')).note).toContain('not answering');
    expect(texts).toHaveLength(0);
    await go(blocked, '14:20');
    expect(texts).toHaveLength(1);
    await go(down, '14:30');
    await go(down, '14:40');
    expect(texts).toHaveLength(1);
    // CHP is back and the road is still blocked: nothing new.
    await go(blocked, '14:50');
    expect(texts).toHaveLength(1);
  });

  it('steps aside when Caltrans reports the road closed', async () => {
    await go(blocked, '14:00');
    await go(blocked, '14:10');
    const run = await go(blocked, '14:20', routes({ '330': 'closed' }));
    expect(run).toMatchObject({ alerted: [], cleared: [] });
    expect(texts).toHaveLength(1);
    // A road Caltrans already has closed is never announced here.
    await pg.exec('DELETE FROM app_notes WHERE true');
    await go(blocked, '16:00', routes({ '330': 'closed' }));
    await go(blocked, '16:10', routes({ '330': 'closed' }));
    expect(texts).toHaveLength(1);
  });

  it('respects the road, the switch and quiet hours each person chose', async () => {
    await pg.exec('DELETE FROM email_subscribers WHERE true');
    await person('other-road@example.com', { roads: ['38'] }, '+19095550001');
    await person('no-closures@example.com', { closures: false, textClosed: false }, '+19095550002');
    await person('mine@example.com', { roads: ['330'] }, '+19095550003');
    await go(blocked, '14:00');
    await go(blocked, '14:10');
    expect(mails.map((m) => m.to)).toEqual(['mine@example.com']);
    expect(texts.map((t) => t.to)).toEqual(['+19095550003']);
  });

  it('sends no email overnight, and texts only people without quiet hours', async () => {
    await person('night@example.com', { quietFrom: 0, quietTo: 0 }, '+19095550009');
    await go(blocked, '23:00');
    const run = await go(blocked, '23:10');
    expect(run.note).toBe('Overnight quiet hours: no email sent.');
    expect(mails).toHaveLength(0);
    expect(texts.map((t) => t.to)).toEqual(['+19095550009']);
    // Still blocked when quiet hours end: the email goes then, once.
    const day2 = (hhmm: string) => runBlockageAlerts(routes(), blocked, null, new Date(`2027-01-17T${hhmm}:00-08:00`), o());
    await day2('04:50');
    expect(mails).toHaveLength(0);
    await day2('05:00');
    expect(mails).toHaveLength(3);
    await day2('05:10');
    expect(mails).toHaveLength(3);
    expect(texts).toHaveLength(1);
  });

  it('can be switched off', async () => {
    process.env.BLOCKAGE_ALERTS = 'off';
    await go(blocked, '14:00');
    expect((await go(blocked, '14:10')).note).toBe('Switched off.');
    expect(texts).toHaveLength(0);
  });

  it('never alerts for lanes blocked, roadwork or a crash inside the valley', async () => {
    const partial = { ok: true, incidents: SAMPLE_INCIDENTS.map((i) => (i.impact === 'closed' ? { ...i, impact: 'blocking' as const } : i)) };
    await go(partial, '14:00');
    expect((await go(partial, '14:10')).alerted).toEqual([]);
    const valley = { ok: true, incidents: [{ ...SAMPLE_INCIDENTS[0], route: 'valley' }] };
    await go(valley, '14:20');
    expect((await go(valley, '14:30')).alerted).toEqual([]);
    expect(texts).toHaveLength(0);
  });
});
