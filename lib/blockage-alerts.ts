import type { RouteSummary } from './caltrans';
import type { Incident, IncidentData } from './chp';
import { closuresOf, effectiveRoads } from './closure';
import { getSql, hasDb, type Sql } from './db';
import { isMailConfigured, type Mail, sendMail } from './mailer';
import { normalizePrefs, wants, wantsText } from './prefs';
import { sendText } from './sms';
import { deliver, ensureSendLog, pacificParts, type Person, QUIET_FROM_HOUR, QUIET_UNTIL_HOUR, type SendResult, stormMail } from './storm-mail';
import { ensureEmailTables } from './subscribers';
import { ensureTextTables, readers, textOnce, type TextRun, textsOn } from './text-plan';
import type { Weather } from './weather';

type Texter = (to: string, body: string) => Promise<void>;

/**
 * Alerts for a road blocked by a crash or other incident. The other alerts only know what
 * Caltrans reports (chain control and weather closures). A crash that shuts Hwy 330 shows only
 * in the CHP log, and it is exactly what people sign up to hear about.
 *
 * Each scheduled run looks for roads where CHP reports every lane blocked (the same rule as
 * closure mode, see closure.ts). The rules that keep this honest:
 *  - Two checks. A blockage is announced only when it is there on two runs in a row, about ten
 *    minutes. A single log line saying "all lanes blocked" is often corrected within minutes.
 *  - A CHP outage is not a clearing. When CHP is not answering, nothing is compared, nothing is
 *    forgotten and nothing is sent.
 *  - "No longer blocked", never "open". When CHP stops reporting the blockage, the people who
 *    were texted about it get one text saying so. It does not say the road is open.
 *  - Caltrans takes over. If Caltrans reports the road closed, its own closed and reopened
 *    alerts apply and this one steps aside without a clearing text.
 *
 *  - Overnight. No email goes out between 9 PM and 5 AM. If the road is still reported blocked when
 *    quiet hours end, the email goes then.
 *
 * It reuses the existing lists and switches: the email goes to people with "major closures" on,
 * for the roads and days they chose, outside the overnight quiet hours; the text goes to paying
 * subscribers with "road closed" on, inside their own quiet hours and daily limit.
 */
export const RUNS_TO_CONFIRM = 2;

interface Held {
  /** The CHP log it came from. */
  log: string;
  /** Runs in a row it has been seen. */
  seen: number;
  /** Announced already. */
  told: boolean;
  /** The email has gone out. False while it waits for the overnight quiet hours to end. */
  emailed?: boolean;
  /** Subscriber ids who were texted, so only they hear when it clears. */
  texted: string[];
}
type State = Record<string, Held>;

const KEY = 'blockage_alerts';
const table = (sql: Sql) => sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
const save = (sql: Sql, state: State) => sql`INSERT INTO app_notes (key, value) VALUES (${KEY}, ${JSON.stringify(state)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()`;
async function load(sql: Sql): Promise<State> {
  const rows = await sql`SELECT value FROM app_notes WHERE key = ${KEY}`;
  return rows[0] ? (JSON.parse(String(rows[0].value)) as State) : {};
}

export const blockedText = (road: string, i: Pick<Incident, 'where' | 'title'>) =>
  `Live Big Bear: ${road} BLOCKED. CHP reports every lane blocked: ${i.title.split(',')[0].toLowerCase()}, ${i.where}. livebigbear.com Reply STOP to end.`;
export const clearedText = (road: string) => `Live Big Bear: CHP no longer reports ${road} blocked. Check livebigbear.com before you go. Reply STOP to end.`;

export interface BlockageRun {
  /** Roads announced on this run. */
  alerted: string[];
  /** Roads CHP stopped reporting blocked on this run, that had been announced. */
  cleared: string[];
  /** Roads seen blocked once and waiting for the second check. */
  waiting: string[];
  email?: SendResult;
  texts?: TextRun;
  note?: string;
}

export async function runBlockageAlerts(
  routes: RouteSummary[],
  chp: Pick<IncidentData, 'ok' | 'incidents' | 'off'>,
  weather: Weather | null,
  now: Date,
  o: { sql?: Sql; mail?: (m: Mail) => Promise<void>; text?: Texter; mailOn?: boolean; textOn?: boolean } = {},
): Promise<BlockageRun> {
  const run: BlockageRun = { alerted: [], cleared: [], waiting: [] };
  if (process.env.BLOCKAGE_ALERTS === 'off') return { ...run, note: 'Switched off.' };
  if (chp.off) return { ...run, note: 'CHP is switched off.' };
  if (!chp.ok) return { ...run, note: 'CHP is not answering: nothing compared, nothing sent.' };
  if (!o.sql && !hasDb()) return { ...run, note: 'No database.' };
  const sql = o.sql ?? getSql();
  await table(sql);
  const state = await load(sql);
  const roads = routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level, since: r.since }));
  const name = (id: string) => roads.find((r) => r.id === id)?.name ?? id;
  // Roads shut by a CHP report alone. A road Caltrans already reports closed is left to the Caltrans alerts.
  const blocked = new Map<string, Incident>();
  for (const c of closuresOf(roads, chp)) {
    if (c.by !== 'chp') continue;
    const log = chp.incidents.find((i) => i.route === c.id && i.impact === 'closed' && i.kind !== 'roadwork');
    if (log) blocked.set(c.id, log);
  }

  const next: State = {};
  const toAnnounce: [string, Incident][] = [];
  // Announced already, but the email was held back overnight and the road is still blocked.
  const toEmail: [string, Incident][] = [];
  for (const [id, log] of blocked) {
    const was = state[id];
    const held: Held = was ? { ...was, log: log.id, seen: was.seen + 1 } : { log: log.id, seen: 1, told: false, texted: [] };
    if (!held.told && held.seen >= RUNS_TO_CONFIRM) {
      held.told = true;
      toAnnounce.push([id, log]);
      run.alerted.push(id);
      toEmail.push([id, log]);
    } else if (!held.told) run.waiting.push(id);
    else if (!held.emailed) toEmail.push([id, log]);
    next[id] = held;
  }
  const toClear: [string, Held][] = [];
  for (const [id, was] of Object.entries(state)) {
    if (blocked.has(id) || !was.told) continue;
    // Caltrans now reports it closed: its own alerts cover the closing and the reopening.
    if (roads.find((r) => r.id === id)?.level === 'closed') continue;
    toClear.push([id, was]);
    run.cleared.push(id);
  }
  // Saved before anything is sent, so a run that is cut off cannot announce the same thing twice.
  await save(sql, next);
  if (toAnnounce.length === 0 && toClear.length === 0 && toEmail.length === 0) return run;

  const { date, hour } = pacificParts(now);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const textOn = (o.textOn ?? textsOn()) && process.env.TEXT_ALERTS !== 'off';
  const mailOn = (o.mailOn ?? isMailConfigured()) && process.env.STORM_EMAILS !== 'off';

  if (textOn) {
    await ensureTextTables();
    const texts: TextRun = { sent: 0, failed: 0, capped: 0 };
    const people = await readers();
    for (const [id, log] of toAnnounce) {
      for (const r of people) {
        if (!wantsText(r.prefs, 'closed', id, date, weekday, hour)) continue;
        const before = texts.sent;
        await textOnce(r, 'blocked', date, blockedText(name(id), log), o.text ?? sendText, texts);
        if (texts.sent > before) next[id].texted.push(r.id);
      }
    }
    for (const [id, was] of toClear) {
      for (const r of people) {
        // Only people who were told it was blocked, and who want to hear about reopenings.
        if (!was.texted.includes(r.id) || !wantsText(r.prefs, 'reopened', id, date, weekday, hour)) continue;
        await textOnce(r, 'unblocked', date, clearedText(name(id)), o.text ?? sendText, texts);
      }
    }
    run.texts = texts;
    if (toAnnounce.length > 0) await save(sql, next);
  }

  if (mailOn && toEmail.length > 0) {
    if (hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR) run.note = 'Overnight quiet hours: no email sent.';
    else {
      await Promise.all([ensureEmailTables(), ensureSendLog()]);
      const everyone: Person[] = (await sql`SELECT id, email, prefs FROM email_subscribers WHERE status = 'confirmed' ORDER BY id`).map((s) => ({ id: String(s.id), email: String(s.email), prefs: normalizePrefs(s.prefs) }));
      // The email's road list counts the blocked road as closed, as the site does.
      const shown = effectiveRoads(routes.map((r) => ({ ...r, id: r.def.id, name: r.def.name })), chp);
      const total: SendResult = { sent: 0, failed: 0 };
      for (const [id, log] of toEmail) {
        const people = everyone.filter((s) => wants(s.prefs, 'closure', [id], date, weekday));
        const about = { blocked: { road: name(id), line: `CHP reports every lane blocked on ${log.where}${log.time ? `, reported ${log.time}` : ''} (${log.title.split(',')[0].toLowerCase()}).` } };
        // One email per CHP log, however many runs see it.
        const r = await deliver(`blocked:${date}:${id}:${log.id}`, 'blocked', people, (s, unsub, one, manage) => stormMail(s.email, 'blocked', shown, weather, now, unsub, one, manage, s.prefs.roads, about), now, o.mail ?? sendMail);
        total.sent += r.sent;
        total.failed += r.failed;
        next[id].emailed = true;
      }
      await save(sql, next);
      run.email = total;
    }
  }
  return run;
}

/** For the data check page: what is being watched right now. */
export async function blockageWatch(): Promise<{ id: string; seen: number; told: boolean }[]> {
  if (!hasDb()) return [];
  try {
    return Object.entries(await load(getSql())).map(([id, h]) => ({ id, seen: h.seen, told: h.told }));
  } catch {
    return [];
  }
}
