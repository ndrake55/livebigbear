import type { RouteSummary } from './caltrans';
import { getSql, type StatusChange } from './db';
import { isDisposable, normalizeEmail } from './email-check';
import { HOST_TEXTS_PER_MONTH, HOST_TRIAL_TEXTS } from './host-rules';
import { ensureHostTables, type Host, hostAllow, hostLive, listHosts, pacificDay } from './hosts';
import { APPROACHES, routeById } from './routes';
import { changeLine, eventFor, normalizePhone, type RoadChange } from './sms';
import { isChains, type Level, verdict } from './status';
import { pacificParts, QUIET_FROM_HOUR, QUIET_UNTIL_HOUR } from './storm-mail';
import { fingerprint, signLink, verifyLink } from './tokens';

/**
 * Free road alerts for a host's guests, for the length of a stay (step 5, Dec 27, 2026).
 *
 * A guest signs up on a host's guest page, by email (confirmed with a link) or by text (confirmed
 * with a code, after ticking a separate consent box). Alerts stop by themselves when the stay
 * ends, and the guest's address or number is deleted 30 days after that.
 *
 * A host never sees a guest's email or phone: only counts. Nothing here touches the $24 text
 * plan's subscribers, except to read whether a guest already gets the same alert from it.
 */

export const STAY_CHOICES = [3, 5, 7];
/** However often a stay is extended, alerts never run past this many days from signup. */
export const STAY_MAX_DAYS = 14;
export const GUEST_TEXTS_PER_DAY = 3;
export const GUEST_TEXTS_PER_STAY = 8;
export const GUEST_EMAILS_PER_DAY = 8;
/** No texts between 9 PM and 5 AM. A morning summary covers what changed overnight. */
export const GUEST_QUIET_FROM = QUIET_FROM_HOUR;
export const GUEST_QUIET_UNTIL = QUIET_UNTIL_HOUR;
export const GUEST_MORNING_FROM = 6;
export const GUEST_MORNING_UNTIL = 9;
export const GUEST_CODE_MINUTES = 10;
export const GUEST_CODE_TRIES = 5;
/** Days after a stay ends before the guest's email or phone is deleted. */
export const GUEST_KEEP_DAYS = 30;
const DAY = 86_400_000;

/** The most text segments sent for all hosts' guests in one day. A ceiling on cost, set in Vercel. */
export const smsDailyLimit = () => {
  const n = Number(process.env.HOST_SMS_DAILY_SEGMENT_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 300;
};
/** Guest texts can be stopped at once with the same switch as every other alert text. */
export const guestTextsOff = () => process.env.TEXT_ALERTS === 'off';
/** The host's name goes in a guest text only when this is set, once the text registration covers it. */
export const smsShowsHostName = () => process.env.HOST_SMS_SHOW_NAME === 'true';

export type GuestChannel = 'email' | 'sms';
export interface Guest {
  id: string;
  hostId: string;
  channel: GuestChannel;
  email: string;
  phone: string;
  status: 'pending' | 'active' | 'ended';
  stayDays: number;
  createdAt: Date;
  startsAt: Date | null;
  endsAt: Date | null;
}

const toGuest = (r: Record<string, any>): Guest => ({
  id: String(r.id),
  hostId: String(r.host_id),
  channel: r.channel === 'sms' ? 'sms' : 'email',
  email: String(r.email ?? ''),
  phone: String(r.phone ?? ''),
  status: r.status === 'active' ? 'active' : r.status === 'ended' ? 'ended' : 'pending',
  stayDays: Number(r.stay_days),
  createdAt: new Date(r.created_at),
  startsAt: r.starts_at ? new Date(r.starts_at) : null,
  endsAt: r.ends_at ? new Date(r.ends_at) : null,
});

export const cleanStay = (raw: unknown): number | null => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= STAY_MAX_DAYS ? n : null;
};

export async function guestById(id: unknown): Promise<Guest | null> {
  if (!/^\d{1,18}$/.test(String(id))) return null;
  await ensureHostTables();
  const rows = await getSql()`SELECT * FROM host_guests WHERE id = ${String(id)}::bigint`;
  return rows[0] ? toGuest(rows[0]) : null;
}

// ───────────────────────── Links ─────────────────────────

export const guestConfirmToken = (id: string, now = Date.now()) => signLink('guest-confirm', id, 48 * 3600, now);
/** Lets a guest change or stop their alerts. Works for the stay and the 30 days after. */
export const guestManageToken = (id: string, now = Date.now()) => signLink('guest-manage', id, (STAY_MAX_DAYS + GUEST_KEEP_DAYS) * 86_400, now);
export const guestFromToken = async (kind: 'guest-confirm' | 'guest-manage', token: string | null | undefined, now = Date.now()): Promise<Guest | null> => {
  try {
    return await guestById(verifyLink(kind, token, now));
  } catch {
    return null;
  }
};

// ───────────────────────── Signing up ─────────────────────────

export type GuestStart = { ok: true; guest: Guest; code?: string } | { ok: false; problem: string };

/** One person can only start so many free stays: this is alerts for a visit, not a free plan. */
const contactAllowed = (contact: string, now: Date) => hostAllow(`guest-contact:${fingerprint(contact)}`, 4, 30 * 86_400, now);

/** Email signup: held as pending until the link in the email is clicked. */
export async function startGuestEmail(host: Host, input: { email: unknown; days: unknown }, now = new Date()): Promise<GuestStart> {
  if (!hostLive(host, now)) return { ok: false, problem: 'Alerts are not available on this page right now.' };
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, problem: 'Enter a valid email address.' };
  if (isDisposable(email)) return { ok: false, problem: 'Please use an email address you can open, not a temporary one.' };
  const days = cleanStay(input.days);
  if (!days) return { ok: false, problem: 'Choose how many days you are staying.' };
  if (!(await contactAllowed(email, now))) return { ok: false, problem: 'This address has used guest alerts several times lately. For alerts all season, see the Alerts page.' };
  const rows = await getSql()`
    INSERT INTO host_guests (host_id, channel, email, status, stay_days, created_at)
    VALUES (${host.id}::bigint, 'email', ${email}, 'pending', ${days}, ${now.toISOString()}::timestamptz)
    RETURNING *`;
  return { ok: true, guest: toGuest(rows[0]) };
}

const hashCode = (guestId: string, code: string) => fingerprint(`guest-code:${guestId}:${code}`);
const newCode = () => String(100_000 + Math.floor(Math.random() * 900_000));

/**
 * Text signup: needs the consent box ticked, then a 6-digit code sent to the phone proves the
 * number is theirs. Returns the code for the caller to text; it is stored only as a fingerprint.
 */
export async function startGuestSms(host: Host, input: { phone: unknown; days: unknown; consent: unknown }, now = new Date(), makeCode: () => string = newCode): Promise<GuestStart> {
  if (!hostLive(host, now)) return { ok: false, problem: 'Alerts are not available on this page right now.' };
  if (input.consent !== 'yes') return { ok: false, problem: 'Tick the box to agree to get texts, or use email instead.' };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, problem: 'Enter a US mobile number, like 909 555 1234.' };
  const days = cleanStay(input.days);
  if (!days) return { ok: false, problem: 'Choose how many days you are staying.' };
  await ensureHostTables();
  const sql = getSql();
  if ((await sql`SELECT 1 FROM host_suppressions WHERE phone = ${phone}`).length > 0) return { ok: false, problem: 'This number has asked us to stop texting it. Reply START to one of our texts first, or use email instead.' };
  if (!(await contactAllowed(phone, now))) return { ok: false, problem: 'This number has used guest alerts several times lately. For alerts all season, see the Alerts page.' };
  const rows = await sql`
    INSERT INTO host_guests (host_id, channel, phone, status, stay_days, created_at, sms_consent_at)
    VALUES (${host.id}::bigint, 'sms', ${phone}, 'pending', ${days}, ${now.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)
    RETURNING *`;
  const guest = toGuest(rows[0]);
  const code = makeCode();
  await sql`UPDATE host_guests SET code_hash = ${hashCode(guest.id, code)}, code_expires_at = ${new Date(now.getTime() + GUEST_CODE_MINUTES * 60_000).toISOString()}::timestamptz, code_tries = 0 WHERE id = ${guest.id}::bigint`;
  return { ok: true, guest, code };
}

/** Switches a pending guest's alerts on, for the days they chose, starting now. */
async function activate(guest: Guest, now: Date): Promise<Guest> {
  const sql = getSql();
  const ends = new Date(now.getTime() + guest.stayDays * DAY).toISOString();
  const rows = await sql`
    UPDATE host_guests SET status = 'active', starts_at = ${now.toISOString()}::timestamptz, ends_at = ${ends}::timestamptz, code_hash = NULL, code_expires_at = NULL
    WHERE id = ${guest.id}::bigint AND status = 'pending' RETURNING *`;
  if (!rows[0]) return (await guestById(guest.id)) ?? guest;
  // An earlier signup by the same person on the same host's page is replaced by this one.
  if (guest.channel === 'sms') await sql`UPDATE host_guests SET status = 'ended' WHERE host_id = ${guest.hostId}::bigint AND phone = ${guest.phone} AND status = 'active' AND id <> ${guest.id}::bigint`;
  else await sql`UPDATE host_guests SET status = 'ended' WHERE host_id = ${guest.hostId}::bigint AND email = ${guest.email} AND status = 'active' AND id <> ${guest.id}::bigint`;
  // The host sees a count go up. Nothing else about the guest.
  await sql`
    INSERT INTO host_days (host_id, day, guest_signups) VALUES (${guest.hostId}::bigint, ${pacificDay(now)}, 1)
    ON CONFLICT (host_id, day) DO UPDATE SET guest_signups = host_days.guest_signups + 1`;
  return toGuest(rows[0]);
}

/** The link in the confirmation email was clicked and the button pressed. */
export async function confirmGuestEmail(guest: Guest, now = new Date()): Promise<Guest> {
  return guest.status === 'pending' && guest.channel === 'email' ? activate(guest, now) : guest;
}

export type CodeResult = 'ok' | 'wrong' | 'expired' | 'locked';

/** Checks the 6-digit code. Five wrong tries and the code is dead: they start again. */
export async function verifyGuestCode(guest: Guest, code: unknown, now = new Date()): Promise<CodeResult> {
  if (guest.channel !== 'sms') return 'expired';
  if (guest.status === 'active') return 'ok';
  const sql = getSql();
  const rows = await sql`UPDATE host_guests SET code_tries = code_tries + 1 WHERE id = ${guest.id}::bigint AND status = 'pending' RETURNING code_hash, code_expires_at, code_tries`;
  const r = rows[0];
  if (!r?.code_hash || !r.code_expires_at || new Date(r.code_expires_at).getTime() < now.getTime()) return 'expired';
  if (Number(r.code_tries) > GUEST_CODE_TRIES) return 'locked';
  if (!/^\d{6}$/.test(String(code ?? '').trim()) || hashCode(guest.id, String(code).trim()) !== String(r.code_hash)) return 'wrong';
  await activate(guest, now);
  return 'ok';
}

/** A guest changes how long they are staying. Counted from now, and never past 14 days from signup. */
export async function updateStay(guest: Guest, days: unknown, now = new Date()): Promise<Guest | null> {
  const n = cleanStay(days);
  if (!n || guest.status !== 'active') return null;
  const latest = guest.createdAt.getTime() + STAY_MAX_DAYS * DAY;
  const ends = new Date(Math.min(now.getTime() + n * DAY, latest)).toISOString();
  const rows = await getSql()`UPDATE host_guests SET ends_at = ${ends}::timestamptz, stay_days = ${n} WHERE id = ${guest.id}::bigint AND status = 'active' RETURNING *`;
  return rows[0] ? toGuest(rows[0]) : null;
}

/** A guest stops their alerts. */
export async function stopGuest(guestId: string, now = new Date()): Promise<boolean> {
  if (!/^\d{1,18}$/.test(guestId)) return false;
  await ensureHostTables();
  const rows = await getSql()`UPDATE host_guests SET status = 'ended', ends_at = least(coalesce(ends_at, ${now.toISOString()}::timestamptz), ${now.toISOString()}::timestamptz) WHERE id = ${guestId}::bigint AND status <> 'ended' RETURNING id`;
  return rows.length > 0;
}

/**
 * STOP and START replies, as Twilio reports them, for guest numbers. STOP ends every guest stay
 * on that number and blocks further guest texts to it until START.
 */
export async function applyGuestReply(fromPhone: string, body: string, now = new Date()): Promise<'stopped' | 'started' | 'ignored'> {
  const phone = normalizePhone(fromPhone);
  const word = body.trim().toUpperCase();
  if (!phone) return 'ignored';
  await ensureHostTables();
  const sql = getSql();
  if (['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'].includes(word)) {
    await sql`INSERT INTO host_suppressions (phone, at) VALUES (${phone}, ${now.toISOString()}::timestamptz) ON CONFLICT (phone) DO NOTHING`;
    await sql`UPDATE host_guests SET status = 'ended' WHERE phone = ${phone} AND status <> 'ended'`;
    return 'stopped';
  }
  if (['START', 'YES', 'UNSTOP'].includes(word)) {
    await sql`DELETE FROM host_suppressions WHERE phone = ${phone}`;
    return 'started';
  }
  return 'ignored';
}

// ───────────────────────── Housekeeping ─────────────────────────

/**
 * Runs on every scheduled check, before anything that depends on Caltrans answering. Ends stays
 * that are over and deletes what is no longer needed. Every delete names exactly which rows.
 */
export async function runGuestCleanup(now = new Date()): Promise<{ ended: number; deleted: number }> {
  await ensureHostTables();
  const sql = getSql();
  const at = now.toISOString();
  const ended = await sql`UPDATE host_guests SET status = 'ended' WHERE status = 'active' AND ends_at <= ${at}::timestamptz RETURNING id`;
  // Signups never confirmed within two days.
  const stale = await sql`DELETE FROM host_guests WHERE status = 'pending' AND created_at < ${at}::timestamptz - interval '2 days' RETURNING id`;
  // The guest's email or phone goes 30 days after the stay ended, with the record of what they were sent.
  const old = await sql`DELETE FROM host_guests WHERE status = 'ended' AND coalesce(ends_at, created_at) < ${at}::timestamptz - make_interval(days => ${GUEST_KEEP_DAYS}::int) RETURNING id`;
  await sql`DELETE FROM host_guest_sends WHERE NOT EXISTS (SELECT 1 FROM host_guests g WHERE g.id = host_guest_sends.guest_id)`;
  // Leftovers from the hosts page: old previews, signups never paid for, spent limits, old Stripe notices.
  await sql`DELETE FROM host_previews WHERE created_at < ${at}::timestamptz - interval '30 days'`;
  await sql`DELETE FROM host_signups WHERE used_at IS NULL AND created_at < ${at}::timestamptz - interval '30 days'`;
  await sql`DELETE FROM host_rate_limits WHERE reset_at < ${at}::timestamptz - interval '1 day'`;
  await sql`DELETE FROM host_stripe_events WHERE done = true AND received_at < ${at}::timestamptz - interval '90 days'`;
  await sql`DELETE FROM host_sms_days WHERE day < ${pacificDay(new Date(now.getTime() - 400 * DAY))}`;
  return { ended: ended.length, deleted: stale.length + old.length };
}

// ───────────────────────── Sending ─────────────────────────

/** How many segments a text costs: 160 characters fit in one, longer texts are cut into 153s. */
export const segmentsFor = (body: string) => (body.length <= 160 ? 1 : Math.ceil(body.length / 153));

/** Takes `n` segments from today's site-wide allowance. False when that would go over the ceiling. */
export async function reserveSiteSegments(n: number, now: Date, limit = smsDailyLimit()): Promise<boolean> {
  if (n > limit) return false;
  await ensureHostTables();
  const rows = await getSql()`
    INSERT INTO host_sms_days (day, segments) VALUES (${pacificDay(now)}, ${n})
    ON CONFLICT (day) DO UPDATE SET segments = host_sms_days.segments + ${n} WHERE host_sms_days.segments + ${n} <= ${limit}
    RETURNING segments`;
  return rows.length > 0;
}

const monthOf = (now: Date) => pacificDay(now).slice(0, 7);

export type Reserve = { ok: true; used: number; cap: number; warn: boolean } | { ok: false; why: 'month' | 'trial'; first: boolean };

/**
 * Takes one guest text from a host's allowance: the trial's while on trial, and the month's
 * always. One statement each, so two alerts going out together can never both take the last one.
 * `warn` is true the one time the month passes 80%. `first` is true the one time a limit is hit.
 */
export async function reserveHostText(host: Pick<Host, 'id' | 'tier' | 'status'>, now: Date): Promise<Reserve> {
  await ensureHostTables();
  const sql = getSql();
  if (host.status === 'trialing') {
    const took = await sql`UPDATE host_accounts SET trial_texts = trial_texts + 1 WHERE id = ${host.id}::bigint AND trial_texts < ${HOST_TRIAL_TEXTS[host.tier]} RETURNING trial_texts`;
    if (took.length === 0) {
      const first = await sql`UPDATE host_accounts SET trial_capped_at = ${now.toISOString()}::timestamptz WHERE id = ${host.id}::bigint AND trial_capped_at IS NULL RETURNING id`;
      return { ok: false, why: 'trial', first: first.length > 0 };
    }
  }
  const cap = HOST_TEXTS_PER_MONTH[host.tier];
  const month = monthOf(now);
  const rows = await sql`
    INSERT INTO host_usage (host_id, month, texts) VALUES (${host.id}::bigint, ${month}, 1)
    ON CONFLICT (host_id, month) DO UPDATE SET texts = host_usage.texts + 1 WHERE host_usage.texts < ${cap}
    RETURNING texts`;
  if (rows.length === 0) {
    const first = await sql`UPDATE host_usage SET paused = true WHERE host_id = ${host.id}::bigint AND month = ${month} AND paused = false RETURNING host_id`;
    return { ok: false, why: 'month', first: first.length > 0 };
  }
  const used = Number(rows[0].texts);
  let warn = false;
  if (used >= Math.ceil(cap * 0.8) && used < cap) {
    warn = (await sql`UPDATE host_usage SET warned = true WHERE host_id = ${host.id}::bigint AND month = ${month} AND warned = false RETURNING host_id`).length > 0;
  }
  return { ok: true, used, cap, warn };
}

export interface HostUsage {
  texts: number;
  cap: number;
  activeGuests: number;
}
export async function hostUsage(host: Pick<Host, 'id' | 'tier'>, now = new Date()): Promise<HostUsage> {
  await ensureHostTables();
  const sql = getSql();
  const u = await sql`SELECT texts FROM host_usage WHERE host_id = ${host.id}::bigint AND month = ${monthOf(now)}`;
  const g = await sql`SELECT count(*)::int AS n FROM host_guests WHERE host_id = ${host.id}::bigint AND status = 'active' AND ends_at > ${now.toISOString()}::timestamptz`;
  return { texts: Number(u[0]?.texts ?? 0), cap: HOST_TEXTS_PER_MONTH[host.tier], activeGuests: Number(g[0]?.n ?? 0) };
}

/** Whether a new guest on this host's page can be offered texts right now, or email only. */
export async function textsOfferedFor(host: Host, now = new Date()): Promise<boolean> {
  if (guestTextsOff()) return false;
  if (host.status === 'trialing' && host.trialTexts >= HOST_TRIAL_TEXTS[host.tier]) return false;
  const u = await hostUsage(host, now);
  return u.texts < u.cap;
}

export const guestPageUrl = (site: string, slug: string) => `${site.replace(/^https?:\/\/(www\.)?/, '')}/p/${slug}`;

/** The alert text a guest gets. Short, so it stays in one segment when it can. */
export function guestChangeText(changes: RoadChange[], host: Pick<Host, 'name' | 'slug'>, site: string): string {
  const shown = changes.slice(0, 3).map(changeLine).join('. ');
  const more = changes.length > 3 ? ` and ${changes.length - 3} more` : '';
  const who = smsShowsHostName() ? `Live Big Bear for ${host.name}` : 'Live Big Bear road alert';
  return `${who}: ${shown}${more}. ${guestPageUrl(site, host.slug)} Reply STOP to end.`;
}
export const guestMorningText = (headline: string, host: Pick<Host, 'slug'>, site: string) => `Live Big Bear this morning: ${headline}. ${guestPageUrl(site, host.slug)} Reply STOP to end.`;
export const guestCodeText = (code: string) => `Live Big Bear: your code is ${code}. It works for ${GUEST_CODE_MINUTES} minutes. If you did not ask for it, ignore this text.`;
export const guestWelcomeText = (until: string) => `Live Big Bear: road alerts are on for your stay, through ${until}. Msg frequency varies. Msg and data rates may apply. Reply STOP to end, HELP for help.`;

export interface GuestRun {
  texts: number;
  emails: number;
  /** Not sent because the host's allowance, the trial's or the site's daily ceiling was used up. */
  capped: number;
  /** Texts held back overnight. */
  quiet: number;
  /** Not sent because the guest already had it, had reached their own limit, or gets it from the text plan. */
  skipped: number;
  failed: number;
}

export interface GuestDeps {
  site: string;
  text: (to: string, body: string) => Promise<void>;
  mail: (guest: Guest, host: Host, subject: string, lines: string[]) => Promise<void>;
  /** Tells a host their month is 80% used, used up, or their trial's texts are used up. */
  tellHost: (host: Host, what: 'warn' | 'month' | 'trial', used: number, cap: number) => Promise<void>;
  textsReady: boolean;
  mailReady: boolean;
}

/** Records that a guest is being sent this, once. False when they already were. */
async function claim(guestId: string, key: string, channel: GuestChannel, day: string, now: Date): Promise<boolean> {
  const rows = await getSql()`
    INSERT INTO host_guest_sends (guest_id, send_key, channel, day, at) VALUES (${guestId}::bigint, ${key}, ${channel}, ${day}, ${now.toISOString()}::timestamptz)
    ON CONFLICT (guest_id, send_key) DO NOTHING RETURNING guest_id`;
  return rows.length > 0;
}

/**
 * Sends road alerts to guests whose stay is on. Called after the paid plan's alerts on every
 * scheduled check. Road changes go out as they happen (texts not overnight), and on a morning
 * with chains or closures each guest gets one summary.
 */
export async function runGuestAlerts(routes: RouteSummary[], changes: StatusChange[], now: Date, deps: GuestDeps): Promise<GuestRun> {
  const run: GuestRun = { texts: 0, emails: 0, capped: 0, quiet: 0, skipped: 0, failed: 0 };
  const events: RoadChange[] = [];
  for (const c of changes) {
    const event = eventFor(c.from, c.to as Level);
    const def = routeById(c.id);
    if (event && def) events.push({ id: c.id, name: def.name, event, to: c.to as Level });
  }
  const { date, hour } = pacificParts(now);
  const hit = routes.filter((r) => r.level === 'closed' || isChains(r.level));
  const morning = hit.length > 0 && hour >= GUEST_MORNING_FROM && hour < GUEST_MORNING_UNTIL;
  if (events.length === 0 && !morning) return run;

  await ensureHostTables();
  const sql = getSql();
  const guests = (await sql`SELECT * FROM host_guests WHERE status = 'active' AND starts_at <= ${now.toISOString()}::timestamptz AND ends_at > ${now.toISOString()}::timestamptz ORDER BY id`).map(toGuest);
  if (guests.length === 0) return run;
  const hosts = new Map((await listHosts()).map((h) => [h.id, h]));
  const stopped = new Set((await sql`SELECT phone FROM host_suppressions`).map((r) => String(r.phone)));
  // People who already get the same alert from the paid text plan or the storm emails are not
  // sent it twice. Read only: nothing about them is changed here.
  const paidPhones = new Set<string>();
  const subscribedEmails = new Set<string>();
  const noMail = new Set<string>();
  try {
    for (const r of await sql`SELECT phone FROM email_subscribers WHERE text_status = 'active' AND phone_verified_at IS NOT NULL AND texts_stopped = false AND phone IS NOT NULL`) paidPhones.add(String(r.phone));
    for (const r of await sql`SELECT email, status FROM email_subscribers WHERE status IN ('confirmed', 'suppressed')`) (r.status === 'suppressed' ? noMail : subscribedEmails).add(String(r.email));
  } catch {
    // The paid plan's tables are not there yet. Nobody to leave out.
  }
  const quiet = hour >= GUEST_QUIET_FROM || hour < GUEST_QUIET_UNTIL;
  const v = verdict(routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level })), APPROACHES);
  const changeKey = events.length > 0 ? `change:${date}:${events.map((e) => `${e.id}=${e.to}`).sort().join(',')}` : '';

  for (const g of guests) {
    const host = hosts.get(g.hostId);
    if (!host || !hostLive(host, now)) continue;
    const jobs: { key: string; sms: string; subject: string; lines: string[] }[] = [];
    if (events.length > 0) jobs.push({ key: changeKey, sms: guestChangeText(events, host, deps.site), subject: `Road alert: ${changeLine(events[0])}${events.length > 1 ? ` and ${events.length - 1} more` : ''}`, lines: events.map(changeLine) });
    if (morning) jobs.push({ key: `morning:${date}`, sms: guestMorningText(v.headline, host, deps.site), subject: `This morning: ${v.headline}`, lines: [v.headline, v.detail].filter(Boolean) });

    for (const job of jobs) {
      try {
        if (g.channel === 'email') {
          if (!deps.mailReady || noMail.has(g.email) || subscribedEmails.has(g.email)) {
            run.skipped++;
            continue;
          }
          const today = await sql`SELECT count(*)::int AS n FROM host_guest_sends WHERE guest_id = ${g.id}::bigint AND day = ${date}`;
          if (Number(today[0].n) >= GUEST_EMAILS_PER_DAY || !(await claim(g.id, job.key, 'email', date, now))) {
            run.skipped++;
            continue;
          }
          await deps.mail(g, host, job.subject, job.lines);
          run.emails++;
          continue;
        }
        // Texts.
        if (!deps.textsReady || guestTextsOff() || stopped.has(g.phone) || paidPhones.has(g.phone)) {
          run.skipped++;
          continue;
        }
        if (quiet) {
          run.quiet++;
          continue;
        }
        const sent = await sql`SELECT count(*)::int AS stay, count(*) FILTER (WHERE day = ${date})::int AS today FROM host_guest_sends WHERE guest_id = ${g.id}::bigint`;
        if (Number(sent[0].today) >= GUEST_TEXTS_PER_DAY || Number(sent[0].stay) >= GUEST_TEXTS_PER_STAY || !(await claim(g.id, job.key, 'sms', date, now))) {
          run.skipped++;
          continue;
        }
        const took = await reserveHostText(host, now);
        if (!took.ok) {
          run.capped++;
          if (took.first) await deps.tellHost(host, took.why, 0, HOST_TEXTS_PER_MONTH[host.tier]).catch(() => undefined);
          continue;
        }
        if (took.warn) await deps.tellHost(host, 'warn', took.used, took.cap).catch(() => undefined);
        if (!(await reserveSiteSegments(segmentsFor(job.sms), now))) {
          run.capped++;
          continue;
        }
        await deps.text(g.phone, job.sms);
        run.texts++;
      } catch {
        run.failed++;
      }
    }
  }
  return run;
}

/** For the data check page: today's guest texts against the ceiling, and how many stays are on. */
export async function guestTotals(now = new Date()): Promise<{ segmentsToday: number; limit: number; activeGuests: number }> {
  await ensureHostTables();
  const sql = getSql();
  const s = await sql`SELECT segments FROM host_sms_days WHERE day = ${pacificDay(now)}`;
  const g = await sql`SELECT count(*)::int AS n FROM host_guests WHERE status = 'active' AND ends_at > ${now.toISOString()}::timestamptz`;
  return { segmentsToday: Number(s[0]?.segments ?? 0), limit: smsDailyLimit(), activeGuests: Number(g[0]?.n ?? 0) };
}
