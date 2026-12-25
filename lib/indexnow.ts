import type { IncidentData } from './chp';
import { closuresOf, type Road } from './closure';
import { getSql, hasDb, type Sql } from './db';
import { SITE } from './site';
import { SNOW_VALLEY_ROADS } from './snow-valley';

/**
 * IndexNow: a way to tell Bing (and the search engines and AI assistants that draw on its index)
 * that pages have changed, so they are read again now instead of on the crawler's own schedule.
 * This site's value is being current, so it pings when a road's status changes or a full
 * blockage starts or clears, and at no other time.
 *
 * The key is not a secret. The protocol requires it to be readable at a public address on the
 * site (/indexnow-key.txt), which is how the search engine knows the ping came from the owner.
 * This is Live Big Bear's own key, not the one Live Cajon Pass uses.
 */
export const INDEXNOW_KEY = 'c9bb474272f20a43f15c2e6c861849f6';
export const INDEXNOW_KEY_PATH = '/indexnow-key.txt';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

/** Only the real site pings. A preview or a local copy never does. */
export const indexNowOn = () => process.env.VERCEL_ENV === 'production' && process.env.INDEXNOW !== 'off';

/** The pages whose answer changes when a road's status does. */
export function pagesFor(roadIds: string[]): string[] {
  if (roadIds.length === 0) return [];
  const ids = [...new Set(roadIds)];
  const snowValley = ids.some((id) => (SNOW_VALLEY_ROADS as readonly string[]).includes(id)) ? ['/snow-valley'] : [];
  return ['/', '/now.json', '/map', ...ids.map((id) => `/roads/${id}`), ...snowValley];
}

const table = (sql: Sql) => sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
const put = (sql: Sql, key: string, value: string) => sql`INSERT INTO app_notes (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()`;

/**
 * Roads where a full blockage reported by CHP has started or cleared since the last run.
 * Caltrans status changes are tracked elsewhere; this covers the closures only CHP shows.
 * When CHP is not answering, nothing is compared and nothing is forgotten, so an outage never
 * reads as "cleared".
 */
export async function blockageChanges(roads: Road[], chp: Pick<IncidentData, 'ok' | 'incidents' | 'off'>, sql?: Sql): Promise<string[]> {
  if (!chp.ok || chp.off || (!sql && !hasDb())) return [];
  const run = sql ?? getSql();
  await table(run);
  const now = closuresOf(roads, chp).filter((c) => c.by === 'chp').map((c) => c.id).sort();
  const rows = await run`SELECT value FROM app_notes WHERE key = 'chp_blocked_roads'`;
  const before: string[] = rows[0] ? JSON.parse(String(rows[0].value)) : [];
  const changed = [...now.filter((id) => !before.includes(id)), ...before.filter((id) => !now.includes(id))];
  if (changed.length > 0 || !rows[0]) await put(run, 'chp_blocked_roads', JSON.stringify(now));
  return changed;
}

export interface PingResult {
  ok: boolean;
  urls: number;
  note: string;
}

/** Sends one ping listing the changed pages. Never throws: a failed ping must not disturb the alerts. */
export async function pingIndexNow(paths: string[], send: typeof fetch = fetch): Promise<PingResult> {
  if (paths.length === 0) return { ok: true, urls: 0, note: 'Nothing changed.' };
  const host = new URL(SITE).host;
  try {
    const res = await send(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${SITE}${INDEXNOW_KEY_PATH}`, urlList: paths.map((p) => `${SITE}${p}`) }),
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    // 200 and 202 both mean accepted. 202 is "received, key still being checked", usual on the first pings.
    const ok = res.status === 200 || res.status === 202;
    return { ok, urls: paths.length, note: ok ? `Accepted (${res.status}).` : `Refused (${res.status}).` };
  } catch (e) {
    return { ok: false, urls: paths.length, note: `Could not reach IndexNow: ${e instanceof Error ? e.message.slice(0, 80) : 'error'}` };
  }
}

export type LastPing = PingResult & { at: string; total: number };

/** Remembers the latest ping and a running count, for the data check page. */
export async function notePing(result: PingResult, now = new Date(), sql?: Sql): Promise<void> {
  if (result.urls === 0 || (!sql && !hasDb())) return;
  const run = sql ?? getSql();
  await table(run);
  const last = await lastPing(run);
  await put(run, 'indexnow_last', JSON.stringify({ ...result, at: now.toISOString(), total: (last?.total ?? 0) + 1 }));
}

export async function lastPing(sql?: Sql): Promise<LastPing | null> {
  if (!sql && !hasDb()) return null;
  try {
    const rows = await (sql ?? getSql())`SELECT value FROM app_notes WHERE key = 'indexnow_last'`;
    return rows[0] ? (JSON.parse(String(rows[0].value)) as LastPing) : null;
  } catch {
    return null;
  }
}
