import type { Incident, IncidentData } from './chp';
import { getSql } from './db';
import { ensureIncidentLog, incidentKey } from './incident-log';
import { type CrashLevel, isQuiet, type Prefs } from './prefs';
import { ROUTES } from './routes';
import { sendText } from './sms';
import { pacificParts } from './storm-mail';
import { ensureTextTables, type Reader, readers, type TextRun, textsOn } from './text-plan';

/**
 * Crash texts for people who ask for more than the default (Dec 30, 2026).
 *
 * Out of the box a text-plan subscriber hears about a crash only when CHP reports every lane
 * blocked (lib/blockage-alerts.ts). On their settings page they can turn that up: "any lane
 * blocked", or "every crash". This file sends those extra texts. Nobody gets one without having
 * chosen it.
 *
 * The rules that keep it respectful:
 *  - Off unless chosen. The default stays "every lane blocked", which this file never sends.
 *  - One text per report, per person. No follow-up when a minor crash clears.
 *  - Two checks. A report is texted only once it has been seen on two scheduled checks in a row,
 *    about ten minutes, the same honesty rule as the full-blockage alert.
 *  - Fresh only. A report first seen more than an hour ago is never texted, so turning the
 *    setting on, or quiet hours ending, does not bring a burst about old news.
 *  - The person's own roads, days, pause, quiet hours and daily limit all apply.
 *  - One text of the daily limit is always left free, so crash texts can never use up the room
 *    for a road closing.
 *  - Highways into the valley only. Fender benders on streets inside the valley are not texted.
 *  - Fires and roadwork are never texted. Weather reports are left to the chain control alerts.
 *  - A road Caltrans reports closed gets no crash texts: the closure alert has already gone.
 *  - A CHP outage sends nothing.
 *
 * A text never says a road is open or clear. It says what CHP reports.
 */
type Texter = (to: string, body: string) => Promise<void>;

const HIGHWAYS = new Set(ROUTES.map((r) => r.id));
const TEXTED_KINDS = new Set(['crash', 'hazard', 'other']);
export const CRASH_FRESH_MINUTES = 60;
export const CRASH_RUNS_TO_CONFIRM = 2;

let ready: Promise<void> | null = null;
export function ensureCrashTextTables(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    await Promise.all([ensureIncidentLog(), ensureTextTables()]);
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS crash_text_log (
        key TEXT NOT NULL,
        subscriber BIGINT NOT NULL,
        at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (key, subscriber)
      )`;
    await sql`ALTER TABLE chp_incident_log ADD COLUMN IF NOT EXISTS crash_texts INT NOT NULL DEFAULT 0`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
export const resetCrashTextTablesForTests = () => {
  ready = null;
};

/** Which reports each level adds on top of the default. A full blockage is never in here: the blockage alert sends that. */
export function crashLevelCovers(level: CrashLevel, i: Pick<Incident, 'kind' | 'impact' | 'route'>): boolean {
  if (level === 'full' || i.impact === 'closed') return false;
  if (!HIGHWAYS.has(i.route) || !TEXTED_KINDS.has(i.kind)) return false;
  if (i.impact === 'blocking') return true;
  return level === 'all' && i.kind === 'crash';
}

/** Should this person be texted about this report right now? */
export function wantsCrashText(prefs: Prefs, i: Pick<Incident, 'kind' | 'impact' | 'route'>, today: string, weekday: number, hour: number): boolean {
  if (prefs.pauseUntil && today < prefs.pauseUntil) return false;
  if (prefs.days.length > 0 && !prefs.days.includes(weekday)) return false;
  if (isQuiet(prefs, hour)) return false;
  if (prefs.roads.length > 0 && !prefs.roads.includes(i.route)) return false;
  return crashLevelCovers(prefs.textCrash, i);
}

const TAIL = ' livebigbear.com Reply STOP to end.';
/** One text, within 160 characters. It says what CHP reports and nothing more. */
export function crashText(i: Pick<Incident, 'title' | 'where' | 'impact'>): string {
  const what = i.title.split(',')[0].trim() || 'Incident';
  const lanes = i.impact === 'blocking' ? ' Some lanes blocked.' : ' No lanes reported blocked.';
  const head = 'Live Big Bear: CHP reports: ';
  const room = 160 - head.length - lanes.length - TAIL.length - what.length - 3;
  const where = i.where.length > room ? `${i.where.slice(0, Math.max(0, room - 1)).trimEnd()}…` : i.where;
  return `${head}${what.toLowerCase()}, ${where}.${lanes}${TAIL}`;
}

export interface CrashTextRun extends TextRun {
  /** Reports that were confirmed, fresh and worth offering to someone on this check. */
  reports: number;
  note?: string;
}

/**
 * Runs once per scheduled check, after the incident log has been written (it reads the log to
 * know a report has been seen twice and when it was first seen).
 */
export async function runCrashTexts(chp: Pick<IncidentData, 'ok' | 'incidents' | 'off' | 'keptFrom' | 'demo'>, closedByCaltrans: string[], now: Date, o: { send?: Texter; on?: boolean } = {}): Promise<CrashTextRun> {
  const run: CrashTextRun = { sent: 0, failed: 0, capped: 0, reports: 0 };
  if (process.env.CRASH_TEXTS === 'off' || process.env.TEXT_ALERTS === 'off') return { ...run, note: 'Switched off.' };
  if (!(o.on ?? textsOn())) return { ...run, note: 'Text alerts are not set up.' };
  if (chp.off || chp.demo) return { ...run, note: 'CHP is switched off.' };
  if (!chp.ok || chp.keptFrom) return { ...run, note: 'CHP is not answering: nothing sent.' };
  const offered = chp.incidents.filter((i) => crashLevelCovers('all', i) && !closedByCaltrans.includes(i.route));
  if (offered.length === 0) return run;
  await ensureCrashTextTables();
  const sql = getSql();
  const people = (await readers()).filter((r) => r.prefs.textCrash !== 'full');
  if (people.length === 0) return { ...run, note: 'Nobody has asked for crash texts.' };
  const { date, hour } = pacificParts(now);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const send = o.send ?? sendText;
  for (const i of offered) {
    const key = incidentKey(i, now);
    const seen = (await sql`SELECT runs, first_seen FROM chp_incident_log WHERE key = ${key}`)[0];
    if (!seen || Number(seen.runs) < CRASH_RUNS_TO_CONFIRM) continue;
    if (now.getTime() - new Date(seen.first_seen).getTime() > CRASH_FRESH_MINUTES * 60_000) continue;
    run.reports++;
    let sentHere = 0;
    for (const r of people) {
      if (!wantsCrashText(r.prefs, i, date, weekday, hour)) continue;
      if (await crashTextOnce(r, key, date, crashText(i), send, run)) sentHere++;
    }
    if (sentHere > 0) await sql`UPDATE chp_incident_log SET crash_texts = crash_texts + ${sentHere} WHERE key = ${key}`;
  }
  return run;
}

/** One text per report per person, inside their daily limit with one text always left free. True when it was sent. */
async function crashTextOnce(r: Reader, key: string, day: string, body: string, send: Texter, run: TextRun): Promise<boolean> {
  const sql = getSql();
  if ((await sql`SELECT 1 FROM crash_text_log WHERE key = ${key} AND subscriber = ${r.id}::bigint`).length > 0) return false;
  const used = await sql`SELECT count(*)::int AS n FROM text_log WHERE subscriber = ${r.id}::bigint AND day = ${day}`;
  if (used[0].n >= r.prefs.textCap - 1) {
    run.capped++;
    return false;
  }
  // Claimed before sending, so a check that is cut off cannot text the same report twice.
  const claimed = await sql`INSERT INTO crash_text_log (key, subscriber) VALUES (${key}, ${r.id}::bigint) ON CONFLICT DO NOTHING RETURNING key`;
  if (claimed.length === 0) return false;
  await sql`INSERT INTO text_log (subscriber, kind, day) VALUES (${r.id}::bigint, 'crash', ${day})`;
  try {
    await send(r.phone, body);
    run.sent++;
    return true;
  } catch {
    run.failed++;
    return false;
  }
}

/** Housekeeping: who was texted about which report is kept 30 days, like the incident log. */
export async function cleanCrashTextLog(now: Date): Promise<number> {
  await ensureCrashTextTables();
  return (await getSql()`DELETE FROM crash_text_log WHERE at < ${now.toISOString()}::timestamptz - interval '30 days' RETURNING key`).length;
}
