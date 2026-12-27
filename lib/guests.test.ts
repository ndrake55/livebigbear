import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_TABLES } from './backup';
import type { RouteSummary } from './caltrans';
import { setSqlForTests, type Sql, type StatusChange } from './db';
import { GUEST_PROBLEMS, guestProblem } from './guest-says';
import { guestAlertMail, guestConfirmMail, hostAllowanceMail } from './guest-send';
import {
  applyGuestReply,
  confirmGuestEmail,
  type Guest,
  guestById,
  guestChangeText,
  guestCodeText,
  type GuestDeps,
  guestFromToken,
  guestManageToken,
  guestTotals,
  guestWelcomeText,
  hostUsage,
  reserveHostText,
  reserveSiteSegments,
  runGuestAlerts,
  runGuestCleanup,
  segmentsFor,
  startGuestEmail,
  startGuestSms,
  stopGuest,
  textsOfferedFor,
  updateStay,
  verifyGuestCode,
} from './guests';
import { createHost, type Host, hostById, hostCounts, resetHostTablesForTests, setHostSuspended } from './hosts';
import { ROUTES } from './routes';
import { resetEmailTablesForTests } from './subscribers';
import { ensureTextTables, resetTextTablesForTests } from './text-plan';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
  process.env.EMAIL_TOKEN_SECRET = 'test-secret-for-links';
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetHostTablesForTests();
  resetEmailTablesForTests();
  resetTextTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage', 'email_subscribers', 'email_rate', 'text_codes', 'text_log']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});
afterEach(() => {
  for (const k of ['TEXT_ALERTS', 'HOST_SMS_SHOW_NAME', 'HOST_SMS_DAILY_SEGMENT_LIMIT']) delete process.env[k];
});

// Noon in Big Bear on a winter Sunday.
const NOON = new Date('2026-12-27T20:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SITE = 'https://www.livebigbear.com';

async function host(over: Record<string, unknown> = {}): Promise<Host> {
  const made = await createHost({ name: 'Cozy Pine Cabin', email: 'host@example.com', tier: 'solo', pass: 'winter', source: 'owner', ...over }, NOON);
  if (!made.ok) throw new Error(made.problem);
  return made.host;
}
async function emailGuest(h: Host, email = 'guest@example.com', days = 3, now = NOON): Promise<Guest> {
  const s = await startGuestEmail(h, { email, days }, now);
  if (!s.ok) throw new Error(s.problem);
  return confirmGuestEmail(s.guest, now);
}
async function smsGuest(h: Host, phone = '909 555 1234', days = 3, now = NOON): Promise<Guest> {
  const s = await startGuestSms(h, { phone, days, consent: 'yes' }, now, () => '123456');
  if (!s.ok) throw new Error(s.problem);
  expect(await verifyGuestCode(s.guest, '123456', now)).toBe('ok');
  return (await guestById(s.guest.id))!;
}
const routes = (levels: Record<string, string> = {}): RouteSummary[] => ROUTES.map((def) => ({ def, level: (levels[def.id] ?? 'open') as RouteSummary['level'], points: [], description: '', since: '' }));
const chainsOn330: StatusChange[] = [{ id: '330', from: 'open', to: 'r2' }];

function deps(over: Partial<GuestDeps> = {}) {
  const texts: { to: string; body: string }[] = [];
  const mails: { to: string; subject: string; lines: string[] }[] = [];
  const told: { host: string; what: string }[] = [];
  const d: GuestDeps = {
    site: SITE,
    text: async (to, body) => void texts.push({ to, body }),
    mail: async (guest, _host, subject, lines) => void mails.push({ to: guest.email, subject, lines }),
    tellHost: async (h, what) => void told.push({ host: h.name, what }),
    textsReady: true,
    mailReady: true,
    ...over,
  };
  return { d, texts, mails, told };
}

describe('a guest signing up by email', () => {
  it('is held until the link is confirmed, then runs for the days chosen', async () => {
    const h = await host();
    const s = await startGuestEmail(h, { email: ' Guest@Example.com ', days: '5' }, NOON);
    expect(s.ok && s.guest).toMatchObject({ status: 'pending', email: 'guest@example.com', channel: 'email', stayDays: 5, endsAt: null });
    if (!s.ok) return;
    expect((await hostCounts(h.id, NOON)).guestSignups).toBe(0);
    const on = await confirmGuestEmail(s.guest, NOON);
    expect(on.status).toBe('active');
    expect(on.endsAt?.getTime()).toBe(NOON.getTime() + 5 * DAY);
    // The host sees a count, and confirming twice does not count twice.
    await confirmGuestEmail(on, NOON);
    expect((await hostCounts(h.id, NOON)).guestSignups).toBe(1);
  });

  it('refuses a bad address, a throwaway address, a stay that is too long, and a page whose host is not running', async () => {
    const h = await host();
    expect((await startGuestEmail(h, { email: 'nope', days: 3 }, NOON)).ok).toBe(false);
    expect((await startGuestEmail(h, { email: 'x@mailinator.com', days: 3 }, NOON)).ok).toBe(false);
    for (const days of [0, 15, 'lots', 2.5]) expect((await startGuestEmail(h, { email: 'guest@example.com', days }, NOON)).ok, String(days)).toBe(false);
    await setHostSuspended(h.id, true);
    expect(await startGuestEmail((await hostById(h.id))!, { email: 'guest@example.com', days: 3 }, NOON)).toEqual({ ok: false, problem: 'Alerts are not available on this page right now.' });
    // A pass that has run out: no free alerts on that page.
    await setHostSuspended(h.id, false);
    expect((await startGuestEmail((await hostById(h.id))!, { email: 'guest@example.com', days: 3 }, new Date('2027-06-01T20:00:00Z'))).ok).toBe(false);
  });

  it('signing up again on the same page replaces the earlier stay, and one address cannot do it forever', async () => {
    const h = await host();
    const first = await emailGuest(h);
    const second = await emailGuest(h, 'guest@example.com', 7, new Date(NOON.getTime() + DAY));
    expect((await guestById(first.id))!.status).toBe('ended');
    expect(second.status).toBe('active');
    await emailGuest(h, 'guest@example.com', 3, new Date(NOON.getTime() + 2 * DAY));
    await emailGuest(h, 'guest@example.com', 3, new Date(NOON.getTime() + 3 * DAY));
    // The fifth time in 30 days is turned away.
    expect((await startGuestEmail(h, { email: 'guest@example.com', days: 3 }, new Date(NOON.getTime() + 4 * DAY))).ok).toBe(false);
  });
});

describe('a guest signing up by text', () => {
  it('needs the consent box, a US mobile number and the code we texted', async () => {
    const h = await host();
    expect((await startGuestSms(h, { phone: '909 555 1234', days: 3, consent: '' }, NOON)).ok).toBe(false);
    expect((await startGuestSms(h, { phone: '12345', days: 3, consent: 'yes' }, NOON)).ok).toBe(false);
    expect((await startGuestSms(h, { phone: '+44 20 7946 0958', days: 3, consent: 'yes' }, NOON)).ok).toBe(false);
    const s = await startGuestSms(h, { phone: '(909) 555-1234', days: 3, consent: 'yes' }, NOON, () => '123456');
    expect(s.ok && s.guest).toMatchObject({ status: 'pending', phone: '+19095551234', channel: 'sms' });
    if (!s.ok) return;
    // The code itself is not stored.
    expect(JSON.stringify((await pg.query('SELECT * FROM host_guests')).rows)).not.toContain('123456');
    expect(await verifyGuestCode(s.guest, '000000', NOON)).toBe('wrong');
    expect(await verifyGuestCode(s.guest, 'abc', NOON)).toBe('wrong');
    expect(await verifyGuestCode(s.guest, '123456', NOON)).toBe('ok');
    expect((await guestById(s.guest.id))!).toMatchObject({ status: 'active' });
  });

  it('a code dies after 10 minutes or five wrong tries', async () => {
    const h = await host();
    const a = await startGuestSms(h, { phone: '909 555 1234', days: 3, consent: 'yes' }, NOON, () => '123456');
    if (!a.ok) throw new Error('setup');
    expect(await verifyGuestCode(a.guest, '123456', new Date(NOON.getTime() + 11 * 60_000))).toBe('expired');
    const b = await startGuestSms(h, { phone: '909 555 9876', days: 3, consent: 'yes' }, NOON, () => '654321');
    if (!b.ok) throw new Error('setup');
    for (let i = 0; i < 5; i++) expect(await verifyGuestCode(b.guest, '111111', NOON)).toBe('wrong');
    // Even the right code is refused now.
    expect(await verifyGuestCode(b.guest, '654321', NOON)).toBe('locked');
    expect((await guestById(b.guest.id))!.status).toBe('pending');
  });

  it('STOP ends the stay and blocks the number until START', async () => {
    const h = await host();
    const g = await smsGuest(h);
    expect(await applyGuestReply('+19095551234', ' stop ', NOON)).toBe('stopped');
    expect((await guestById(g.id))!.status).toBe('ended');
    expect(await startGuestSms(h, { phone: '909 555 1234', days: 3, consent: 'yes' }, NOON)).toMatchObject({ ok: false });
    expect(await applyGuestReply('+19095551234', 'START', NOON)).toBe('started');
    expect((await startGuestSms(h, { phone: '909 555 1234', days: 3, consent: 'yes' }, NOON)).ok).toBe(true);
    expect(await applyGuestReply('+19095551234', 'thanks!', NOON)).toBe('ignored');
    expect(await applyGuestReply('not a number', 'STOP', NOON)).toBe('ignored');
  });
});

describe('a guest changing or stopping', () => {
  it('a stay can be changed, but never runs past 14 days from signup', async () => {
    const h = await host();
    const g = await emailGuest(h, 'guest@example.com', 7);
    const longer = await updateStay(g, 7, new Date(NOON.getTime() + 6 * DAY));
    expect(longer?.endsAt?.getTime()).toBe(NOON.getTime() + 13 * DAY);
    const capped = await updateStay(longer!, 7, new Date(NOON.getTime() + 12 * DAY));
    expect(capped?.endsAt?.getTime()).toBe(NOON.getTime() + 14 * DAY);
    expect(await updateStay(g, 99, NOON)).toBeNull();
  });

  it('stopping is immediate, and the link only works for that guest', async () => {
    const h = await host();
    const g = await emailGuest(h);
    const other = await emailGuest(h, 'other@example.com');
    const token = guestManageToken(g.id, NOON.getTime());
    expect((await guestFromToken('guest-manage', token, NOON.getTime()))?.id).toBe(g.id);
    expect(await guestFromToken('guest-confirm', token, NOON.getTime())).toBeNull();
    expect(await guestFromToken('guest-manage', `${other.id}.0.forged`, NOON.getTime())).toBeNull();
    expect(await stopGuest(g.id, NOON)).toBe(true);
    expect((await guestById(g.id))!.status).toBe('ended');
    expect((await guestById(other.id))!.status).toBe('active');
    expect(await stopGuest(g.id, NOON)).toBe(false);
  });
});

describe('housekeeping on every scheduled check', () => {
  it('ends stays that are over, and deletes guest details 30 days after the stay', async () => {
    const h = await host();
    const g = await emailGuest(h, 'guest@example.com', 3);
    const pending = await startGuestEmail(h, { email: 'never@example.com', days: 3 }, NOON);
    expect(await runGuestCleanup(new Date(NOON.getTime() + 2 * DAY))).toEqual({ ended: 0, deleted: 0 });
    expect(await runGuestCleanup(new Date(NOON.getTime() + 3 * DAY + 1000))).toMatchObject({ ended: 1, deleted: 1 });
    expect((await guestById(g.id))!.status).toBe('ended');
    expect(pending.ok && (await guestById(pending.guest.id))).toBeNull();
    // Still there 29 days after the stay, gone after 30.
    await runGuestCleanup(new Date(NOON.getTime() + 32 * DAY));
    expect(await guestById(g.id)).not.toBeNull();
    await runGuestCleanup(new Date(NOON.getTime() + 34 * DAY));
    expect(await guestById(g.id)).toBeNull();
    expect((await pg.query('SELECT count(*)::int AS n FROM host_guests')).rows[0]).toEqual({ n: 0 });
    // The host and their counts are untouched.
    expect((await hostCounts(h.id, NOON)).guestSignups).toBe(1);
    expect(await hostById(h.id)).not.toBeNull();
  });

  it('guest details are never in the nightly backup', () => {
    for (const t of ['host_guests', 'host_guest_sends', 'host_suppressions', 'host_previews', 'host_signups']) expect(BACKUP_TABLES as readonly string[]).not.toContain(t);
  });
});

describe('the limits on guest texts', () => {
  it('a host’s month: a warning once at 80%, then a stop at the limit, told once', async () => {
    const h = await host();
    const results = [];
    for (let i = 0; i < 82; i++) results.push(await reserveHostText(h, NOON));
    expect(results.filter((r) => r.ok).length).toBe(80);
    expect(results.filter((r) => r.ok && r.warn).length).toBe(1);
    expect(results[63]).toMatchObject({ ok: true, used: 64, warn: true });
    expect(results[80]).toEqual({ ok: false, why: 'month', first: true });
    expect(results[81]).toEqual({ ok: false, why: 'month', first: false });
    expect(await hostUsage(h, NOON)).toMatchObject({ texts: 80, cap: 80 });
    expect(await textsOfferedFor(h, NOON)).toBe(false);
    // A new month starts from nothing.
    expect(await reserveHostText(h, new Date('2027-01-02T20:00:00Z'))).toMatchObject({ ok: true, used: 1 });
  });

  it('two alerts going out together cannot both take the last text', async () => {
    const h = await host();
    for (let i = 0; i < 79; i++) await reserveHostText(h, NOON);
    const both = await Promise.all([reserveHostText(h, NOON), reserveHostText(h, NOON)]);
    expect(both.filter((r) => r.ok).length).toBe(1);
  });

  it('a host on the free trial stops at the trial’s limit', async () => {
    const h = await host({ tier: 'agency' });
    await pg.query(`UPDATE host_accounts SET status = 'trialing' WHERE id = ${h.id}`);
    const trial = (await hostById(h.id))!;
    const results = [];
    for (let i = 0; i < 102; i++) results.push(await reserveHostText(trial, NOON));
    expect(results.filter((r) => r.ok).length).toBe(100);
    expect(results[100]).toEqual({ ok: false, why: 'trial', first: true });
    expect(results[101]).toEqual({ ok: false, why: 'trial', first: false });
    expect(await textsOfferedFor((await hostById(h.id))!, NOON)).toBe(false);
  });

  it('the whole site stops at the daily ceiling, counted in segments', async () => {
    process.env.HOST_SMS_DAILY_SEGMENT_LIMIT = '5';
    expect(await reserveSiteSegments(2, NOON)).toBe(true);
    expect(await reserveSiteSegments(2, NOON)).toBe(true);
    expect(await reserveSiteSegments(2, NOON)).toBe(false);
    expect(await reserveSiteSegments(1, NOON)).toBe(true);
    expect(await reserveSiteSegments(1, NOON)).toBe(false);
    expect((await guestTotals(NOON)).segmentsToday).toBe(5);
    // Tomorrow is a new day.
    expect(await reserveSiteSegments(2, new Date(NOON.getTime() + DAY))).toBe(true);
    expect(segmentsFor('x'.repeat(160))).toBe(1);
    expect(segmentsFor('x'.repeat(161))).toBe(2);
  });
});

describe('sending road alerts to guests', () => {
  it('a road change goes to each guest once, by the way they chose', async () => {
    const h = await host();
    await emailGuest(h);
    await smsGuest(h);
    const { d, texts, mails } = deps();
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 1, emails: 1, failed: 0 });
    expect(texts).toEqual([{ to: '+19095551234', body: 'Live Big Bear road alert: Hwy 330 chains required (R2). livebigbear.com/p/cozy-pine-cabin Reply STOP to end.' }]);
    expect(mails).toEqual([{ to: 'guest@example.com', subject: 'Road alert: Hwy 330 chains required (R2)', lines: ['Hwy 330 chains required (R2)'] }]);
    // The same change reported again sends nothing more.
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 0, emails: 0, skipped: 2 });
    expect(texts.length).toBe(1);
    expect((await hostUsage(h, NOON)).texts).toBe(1);
  });

  it('nothing goes out when nothing changed, and data going missing is not an alert', async () => {
    const h = await host();
    await smsGuest(h);
    const { d, texts } = deps();
    await runGuestAlerts(routes(), [], NOON, d);
    await runGuestAlerts(routes({ '330': 'unknown' }), [{ id: '330', from: 'open', to: 'unknown' }], NOON, d);
    await runGuestAlerts(routes(), [{ id: '330', from: 'unknown', to: 'open' }], NOON, d);
    expect(texts).toEqual([]);
  });

  it('a guest whose stay is over, or whose host is switched off or expired, gets nothing', async () => {
    const h = await host();
    await smsGuest(h, '909 555 1234', 3);
    const off = await host({ name: 'Other Cabin', email: 'other@example.com' });
    await smsGuest(off, '909 555 2222', 7);
    await setHostSuspended(off.id, true);
    const { d, texts } = deps();
    // Day 4: the 3-day stay is over (even before housekeeping has run).
    await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, new Date(NOON.getTime() + 4 * DAY), d);
    expect(texts).toEqual([]);
  });

  it('no texts between 9 PM and 5 AM; emails still go; the morning summary covers the night', async () => {
    const h = await host();
    await smsGuest(h, '909 555 1234', 5);
    await emailGuest(h, 'guest@example.com', 5);
    const { d, texts, mails } = deps();
    const twoAm = new Date('2026-12-28T10:00:00Z');
    expect(await runGuestAlerts(routes({ '330': 'closed' }), [{ id: '330', from: 'open', to: 'closed' }], twoAm, d)).toMatchObject({ texts: 0, quiet: 1, emails: 1 });
    // 5:30 AM: quiet hours are over but it is not yet time for the summary.
    expect(await runGuestAlerts(routes({ '330': 'closed' }), [], new Date('2026-12-28T13:30:00Z'), d)).toMatchObject({ texts: 0, emails: 0 });
    // 6:10 AM with the road still closed: one summary each.
    const morning = new Date('2026-12-28T14:10:00Z');
    expect(await runGuestAlerts(routes({ '330': 'closed' }), [], morning, d)).toMatchObject({ texts: 1, emails: 1 });
    expect(texts[0].body).toMatch(/^Live Big Bear this morning: .* livebigbear\.com\/p\/cozy-pine-cabin Reply STOP to end\.$/);
    // Ten minutes later: not again.
    expect(await runGuestAlerts(routes({ '330': 'closed' }), [], new Date(morning.getTime() + 600_000), d)).toMatchObject({ texts: 0, emails: 0 });
    expect(mails.length).toBe(2);
    // A clear morning: no summary at all.
    const { d: d2, texts: t2 } = deps();
    await runGuestAlerts(routes(), [], new Date('2026-12-29T14:10:00Z'), d2);
    expect(t2).toEqual([]);
  });

  it('one guest gets at most 3 texts a day and 8 in a stay', async () => {
    const h = await host();
    await smsGuest(h, '909 555 1234', 7);
    const { d, texts } = deps();
    for (let i = 0; i < 6; i++) await runGuestAlerts(routes(), [{ id: ['330', '38', '18-front', '18-back', '18-crestline', '330'][i], from: 'open', to: i === 5 ? 'closed' : 'r2' }], new Date(NOON.getTime() + i * 600_000), d);
    expect(texts.length).toBe(3);
    for (let day = 1; day <= 4; day++) for (let i = 0; i < 4; i++) await runGuestAlerts(routes(), [{ id: ['330', '38', '18-front', '18-back'][i], from: 'open', to: 'r2' }], new Date(NOON.getTime() + day * DAY + i * 600_000), d);
    expect(texts.length).toBe(8);
  });

  it('TEXT_ALERTS=off stops guest texts at once; emails are not affected', async () => {
    const h = await host();
    await smsGuest(h);
    await emailGuest(h);
    process.env.TEXT_ALERTS = 'off';
    const { d, texts, mails } = deps();
    await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d);
    expect(texts).toEqual([]);
    expect(mails.length).toBe(1);
    expect(await textsOfferedFor(h, NOON)).toBe(false);
  });

  it('someone already on the paid text plan, or the storm emails, is not told twice; a bounced address is not emailed', async () => {
    const h = await host();
    await smsGuest(h, '909 555 1234');
    await emailGuest(h, 'subscriber@example.com');
    await emailGuest(h, 'bounced@example.com');
    await emailGuest(h, 'fresh@example.com');
    await ensureTextTables();
    await pg.query(`INSERT INTO email_subscribers (email, status, phone, phone_verified_at, text_status) VALUES ('payer@example.com', 'confirmed', '+19095551234', now(), 'active'), ('subscriber@example.com', 'confirmed', NULL, NULL, 'none'), ('bounced@example.com', 'suppressed', NULL, NULL, 'none')`);
    const before = JSON.stringify((await pg.query('SELECT * FROM email_subscribers ORDER BY id')).rows);
    const { d, texts, mails } = deps();
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 0, emails: 1, skipped: 3 });
    expect(texts).toEqual([]);
    expect(mails.map((m) => m.to)).toEqual(['fresh@example.com']);
    // The paid plan's list was read, not changed.
    expect(JSON.stringify((await pg.query('SELECT * FROM email_subscribers ORDER BY id')).rows)).toBe(before);
  });

  it('when a host’s texts run out their guests’ texts pause, emails go on, and the host is told once', async () => {
    const h = await host();
    await pg.query(`INSERT INTO host_usage (host_id, month, texts) VALUES (${h.id}, '2026-12', 80)`);
    await smsGuest(h, '909 555 1234');
    await smsGuest(h, '909 555 2222');
    await emailGuest(h);
    const { d, texts, mails, told } = deps();
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 0, capped: 2, emails: 1 });
    expect(texts).toEqual([]);
    expect(mails.length).toBe(1);
    expect(told).toEqual([{ host: 'Cozy Pine Cabin', what: 'month' }]);
  });

  it('the site-wide ceiling holds even when hosts have texts left', async () => {
    process.env.HOST_SMS_DAILY_SEGMENT_LIMIT = '1';
    const h = await host();
    await smsGuest(h, '909 555 1234');
    await smsGuest(h, '909 555 2222');
    const { d, texts } = deps();
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 1, capped: 1 });
    expect(texts.length).toBe(1);
  });

  it('a text that fails to send is counted and does not stop the others', async () => {
    const h = await host();
    await smsGuest(h, '909 555 1234');
    await smsGuest(h, '909 555 2222');
    let n = 0;
    const { d } = deps({
      text: async () => {
        if (n++ === 0) throw new Error('Twilio answered 500');
      },
    });
    expect(await runGuestAlerts(routes({ '330': 'r2' }), chainsOn330, NOON, d)).toMatchObject({ texts: 1, failed: 1 });
  });
});

describe('what guests are sent', () => {
  const h = { name: 'Cozy Pine Cabin', slug: 'cozy-pine-cabin' };
  const change = { id: '330', name: 'Hwy 330', event: 'chainsOn' as const, to: 'r2' as const };

  it('a text names Live Big Bear, fits one segment for one change, and always says how to stop', () => {
    const one = guestChangeText([change], h, SITE);
    expect(one.length).toBeLessThanOrEqual(160);
    expect(one).toMatch(/Reply STOP to end\.$/);
    // The host's name is left out until the text registration covers it.
    expect(one).not.toContain('Cozy Pine Cabin');
    process.env.HOST_SMS_SHOW_NAME = 'true';
    expect(guestChangeText([change], h, SITE)).toMatch(/^Live Big Bear for Cozy Pine Cabin: /);
    delete process.env.HOST_SMS_SHOW_NAME;
    const many = guestChangeText([change, change, change, change, change], h, SITE);
    expect(many).toContain('and 2 more');
    expect(guestCodeText('123456')).toContain('123456');
    expect(guestWelcomeText('Wednesday, December 30')).toMatch(/Msg and data rates may apply\. Reply STOP to end, HELP for help\.$/);
  });

  it('every alert email has a way to stop, and a one-tap unsubscribe for mail apps', async () => {
    const hostRow = await host();
    const g = await emailGuest(hostRow);
    const mail = guestAlertMail(g, hostRow, 'Road alert: Hwy 330 CLOSED', ['Hwy 330 CLOSED'], SITE);
    expect(mail.to).toBe('guest@example.com');
    expect(mail.text).toContain(`${SITE}/guest/manage?token=`);
    expect(mail.unsubscribeUrl).toMatch(/\/api\/guest\/stop\?token=/);
    expect(mail.text).toContain('Cozy Pine Cabin');
    const confirm = guestConfirmMail(g, { ...hostRow, name: 'Bear & <Co>' }, 'https://x/confirm');
    expect(confirm.html).toContain('Bear &amp; &lt;Co&gt;');
  });

  it('the host’s allowance emails say plainly what happened and that nothing extra is charged', async () => {
    const hostRow = await host();
    expect(hostAllowanceMail(hostRow, 'warn', 64, 80, SITE).subject).toBe('64 of 80 guest texts used this month');
    expect(hostAllowanceMail(hostRow, 'month', 80, 80, SITE).text).toContain('You are not charged extra');
    expect(hostAllowanceMail(hostRow, 'trial', 0, 80, SITE).text).toContain('start your paid plan now');
  });
});

describe('guest alerts in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('housekeeping runs before the Caltrans check, and guest alerts after the paid plan’s', () => {
    const cron = read('app', 'api', 'cron', 'poll', 'route.ts');
    expect(cron.indexOf('runGuestCleanup(')).toBeLessThan(cron.indexOf('const snap = await getSnapshot()'));
    expect(cron.indexOf('runGuestCleanup(')).toBeGreaterThan(-1);
    expect(cron.indexOf('runGuestAlerts(')).toBeGreaterThan(cron.indexOf('runBlockageAlerts('));
    expect(cron).toContain('if (hostsOn()) {');
  });

  it('a host never sees a guest’s email or phone: only counts reach their page and the owner’s', () => {
    for (const file of [['app', 'hosts', 'dashboard', 'page.tsx'], ['app', 'partners', 'admin', 'hosts-section.tsx'], ['app', 'status', 'host-status-row.tsx'], ['lib', 'host-plan.ts']]) {
      const text = read(...file);
      expect(text, file.join('/')).not.toMatch(/guestById|guestFromToken|host_guests|\.phone\b|guest\.email|maskPhone/);
    }
    // The only functions those pages use return numbers.
    const lib = read('lib', 'guests.ts');
    expect(lib).toMatch(/export interface HostUsage \{\s+texts: number;\s+cap: number;\s+activeGuests: number;\s+\}/);
  });

  it('the guest page offers alerts only for a host whose plan is running, with separate consent for texts', () => {
    const page = read('app', 'p', '[slug]', 'page.tsx');
    expect(page).toContain('const alerts = live && isMailConfigured() ?');
    const form = read('app', 'p', '[slug]', 'guest-alerts.tsx');
    expect(form).toContain('<input type="checkbox" name="consent" value="yes" required />');
    expect(form).toContain('Message and data rates may apply. Reply STOP to end, HELP for help.');
    // The consent box belongs to the text form only, and is never ticked for them.
    expect(form).not.toMatch(/name="consent"[^>]*(defaultChecked|checked)/);
    expect(form.indexOf('name="consent"')).toBeGreaterThan(form.indexOf('value="sms"'));
    expect(form).not.toMatch(/\$24|SponsorRow/);
  });

  it('a guest page only ever shows a message from the fixed list', () => {
    const sources = read('app', 'api', 'guest', 'signup', 'route.ts') + read('lib', 'guests.ts');
    const used = [...sources.matchAll(/problem(?:\(|: )'([^']+)'/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(10);
    for (const text of used) expect(GUEST_PROBLEMS, text).toContain(text);
    expect(guestProblem('Call 555-0100 to unlock your booking')).toBeNull();
    expect(guestProblem(GUEST_PROBLEMS[0])).toBe(GUEST_PROBLEMS[0]);
    expect(read('app', 'hosts', 'dashboard', 'page.tsx')).not.toMatch(/problem/);
  });

  it('guest routes and pages are shut while hosts are switched off, and kept out of search', () => {
    for (const r of ['signup', 'verify', 'confirm', 'stay', 'stop']) expect(read('app', 'api', 'guest', r, 'route.ts')).toContain('if (!hostsOn()) return notFound404();');
    expect(read('app', 'api', 'hosts', 'start-now', 'route.ts')).toContain('if (!hostsOn()) return notFound404();');
    for (const p of ['confirm', 'manage']) {
      const text = read('app', 'guest', p, 'page.tsx');
      expect(text).toContain('if (!hostsOn()) notFound();');
      expect(text).toContain('robots: { index: false, follow: false }');
    }
  });

  it('opening the link in a confirmation email switches nothing on by itself', () => {
    const page = read('app', 'guest', 'confirm', 'page.tsx');
    expect(page).not.toMatch(/confirmGuestEmail|activate/);
    expect(page).toContain('<form method="post" action="/api/guest/confirm">');
  });

  it('a STOP reply reaches guest alerts as well as the paid plan', () => {
    const twilio = read('app', 'api', 'text', 'twilio', 'route.ts');
    expect(twilio).toContain("const result = await applyReply(params.From ?? '', params.Body ?? '')");
    expect(twilio).toContain('if (hostsOn()) await applyGuestReply(');
  });
});
