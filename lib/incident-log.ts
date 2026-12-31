import type { BlockageRun } from './blockage-alerts';
import type { Impact, Incident, IncidentData } from './chp';
import { getSql } from './db';

/**
 * A 30-day record of what CHP reported on our roads, and what the app did about each report
 * (Dec 30, 2026). The site itself only knows what CHP is reporting right now and forgets a report
 * once CHP clears it, so until this existed nobody could say afterwards "what was reported today,
 * and did we alert on it?". The owner page shows it.
 *
 * It is a record only. It changes nothing about who is alerted. Everything in it is from CHP's
 * public log: a road, a place, a kind of incident and times. It holds nothing about any person.
 *
 * Written once per scheduled check, after the blockage alerts have run. When CHP is not answering
 * (or the list is a kept copy of the last good answer), nothing is written, so an outage cannot
 * make an incident look longer or shorter than CHP said.
 */

export const INCIDENT_LOG_DAYS = 30;
const RANK: Record<Impact, number> = { info: 0, blocking: 1, closed: 2 };

let ready: Promise<void> | null = null;
export function ensureIncidentLog(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS chp_incident_log (
        key TEXT PRIMARY KEY,
        chp_id TEXT NOT NULL,
        route TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        place TEXT NOT NULL DEFAULT '',
        direction TEXT NOT NULL DEFAULT '',
        plain TEXT NOT NULL DEFAULT '',
        opened_at TIMESTAMPTZ,
        worst TEXT NOT NULL DEFAULT 'info',
        first_seen TIMESTAMPTZ NOT NULL,
        last_seen TIMESTAMPTZ NOT NULL,
        runs INT NOT NULL DEFAULT 1,
        closed_runs INT NOT NULL DEFAULT 0,
        caltrans_closed BOOLEAN NOT NULL DEFAULT false,
        announced_at TIMESTAMPTZ,
        texts_sent INT NOT NULL DEFAULT 0,
        emails_sent INT NOT NULL DEFAULT 0
      )`;
    await sql`CREATE INDEX IF NOT EXISTS chp_incident_log_seen ON chp_incident_log (last_seen DESC)`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
export const resetIncidentLogForTests = () => {
  ready = null;
};

/** CHP reuses its log numbers from day to day, so a report is named by its number and the day it opened. */
export const incidentKey = (i: Pick<Incident, 'id' | 'at'>, now: Date) => `${i.id}:${(i.at || now.toISOString()).slice(0, 10)}`;

export interface LogRun {
  /** Reports written or updated on this check. */
  seen: number;
  /** Old rows deleted. */
  dropped: number;
  note?: string;
}

/**
 * Notes every report CHP has on our roads right now. Roadwork is left out: it is planned, and it
 * never alerts. `closedByCaltrans` is the road ids Caltrans reports closed, where the Caltrans
 * closure alert covers the road and the CHP one steps aside.
 */
export async function recordIncidents(chp: Pick<IncidentData, 'ok' | 'incidents' | 'off' | 'keptFrom' | 'demo'>, closedByCaltrans: string[], blockage: Pick<BlockageRun, 'alerted' | 'texts' | 'email'> | null, now: Date): Promise<LogRun> {
  if (chp.off || chp.demo) return { seen: 0, dropped: 0, note: 'CHP is switched off.' };
  if (!chp.ok || chp.keptFrom) return { seen: 0, dropped: 0, note: 'CHP is not answering: nothing written.' };
  await ensureIncidentLog();
  const sql = getSql();
  const at = now.toISOString();
  const list = chp.incidents.filter((i) => i.kind !== 'roadwork');
  for (const i of list) {
    const shut = i.impact === 'closed' ? 1 : 0;
    await sql`
      INSERT INTO chp_incident_log (key, chp_id, route, kind, title, place, direction, plain, opened_at, worst, first_seen, last_seen, runs, closed_runs, caltrans_closed)
      VALUES (${incidentKey(i, now)}, ${i.id}, ${i.route}, ${i.kind}, ${i.title}, ${i.where}, ${i.direction}, ${i.plain ?? ''}, ${i.at || null}::timestamptz, ${i.impact}, ${at}::timestamptz, ${at}::timestamptz, 1, ${shut}, ${closedByCaltrans.includes(i.route)})
      ON CONFLICT (key) DO UPDATE SET
        last_seen = EXCLUDED.last_seen,
        runs = chp_incident_log.runs + 1,
        closed_runs = chp_incident_log.closed_runs + ${shut},
        title = EXCLUDED.title,
        place = EXCLUDED.place,
        plain = CASE WHEN EXCLUDED.plain <> '' THEN EXCLUDED.plain ELSE chp_incident_log.plain END,
        caltrans_closed = chp_incident_log.caltrans_closed OR EXCLUDED.caltrans_closed,
        worst = CASE
          WHEN chp_incident_log.worst = 'closed' OR EXCLUDED.worst = 'closed' THEN 'closed'
          WHEN chp_incident_log.worst = 'blocking' OR EXCLUDED.worst = 'blocking' THEN 'blocking'
          ELSE 'info' END`;
  }
  // The blockage alert went out for these roads on this check: note it on the report it was about.
  for (const route of blockage?.alerted ?? []) {
    const about = list.find((i) => i.route === route && i.impact === 'closed');
    if (!about) continue;
    await sql`
      UPDATE chp_incident_log SET announced_at = ${at}::timestamptz, texts_sent = ${blockage?.texts?.sent ?? 0}, emails_sent = ${blockage?.email?.sent ?? 0}
      WHERE key = ${incidentKey(about, now)} AND announced_at IS NULL`;
  }
  const dropped = await sql`DELETE FROM chp_incident_log WHERE last_seen < ${at}::timestamptz - make_interval(days => ${INCIDENT_LOG_DAYS}) RETURNING key`;
  return { seen: list.length, dropped: dropped.length };
}

export type Outcome = 'alerted' | 'caltrans' | 'brief' | 'unsent' | 'some' | 'none';

export interface LoggedIncident {
  key: string;
  route: string;
  kind: string;
  title: string;
  place: string;
  plain: string;
  worst: Impact;
  firstSeen: Date;
  lastSeen: Date;
  runs: number;
  closedRuns: number;
  announcedAt: Date | null;
  texts: number;
  emails: number;
  /** Texts to subscribers who asked to hear about smaller crashes. */
  crashTexts: number;
  outcome: Outcome;
}

/** What the app did about a report, from what was written down. */
export function outcomeOf(r: { worst: Impact; closedRuns: number; announced: boolean; caltransClosed: boolean }): Outcome {
  if (r.announced) return 'alerted';
  if (r.worst === 'closed') return r.caltransClosed ? 'caltrans' : r.closedRuns < 2 ? 'brief' : 'unsent';
  return r.worst === 'blocking' ? 'some' : 'none';
}

export const OUTCOME_WORDS: Record<Outcome, string> = {
  alerted: 'Alert sent',
  caltrans: 'Every lane blocked. Left to the Caltrans closure alert, which covers that road',
  brief: 'Every lane blocked, but gone before the second check. No alert',
  unsent: 'Every lane blocked on two checks or more, and no alert went out',
  some: 'Some lanes blocked. Shown on the site. No alert to everyone',
  none: 'No lanes blocked. Shown on the site. No alert to everyone',
};

export async function listIncidentLog(limit = 300): Promise<LoggedIncident[]> {
  await ensureIncidentLog();
  const rows = await getSql()`SELECT * FROM chp_incident_log ORDER BY first_seen DESC, key LIMIT ${limit}`;
  return rows.map((r) => {
    const worst: Impact = RANK[r.worst as Impact] === undefined ? 'info' : (r.worst as Impact);
    return {
      key: String(r.key),
      route: String(r.route),
      kind: String(r.kind),
      title: String(r.title),
      place: String(r.place),
      plain: String(r.plain ?? ''),
      worst,
      firstSeen: new Date(r.first_seen),
      lastSeen: new Date(r.last_seen),
      runs: Number(r.runs),
      closedRuns: Number(r.closed_runs),
      announcedAt: r.announced_at ? new Date(r.announced_at) : null,
      texts: Number(r.texts_sent),
      emails: Number(r.emails_sent),
      crashTexts: Number(r.crash_texts ?? 0),
      outcome: outcomeOf({ worst, closedRuns: Number(r.closed_runs), announced: Boolean(r.announced_at), caltransClosed: r.caltrans_closed === true }),
    };
  });
}
