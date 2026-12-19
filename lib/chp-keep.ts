import type { Incident } from './chp';
import { getSql, hasDb, type Sql } from './db';

/**
 * CHP's file sometimes comes back empty for a few minutes (seen Dec 19, 2026). Without this, a
 * crash that was blocking a road a minute earlier would vanish from the page during the blip.
 * So the last good list is kept in the database and shown, with its time, for up to
 * KEEP_MINUTES. After that the pages say CHP's reports are not available.
 */
export const KEEP_MINUTES = 10;
const KEY = 'chp_last_good';

const table = (sql: Sql) => sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;

/** Remembers a good read. Never throws: keeping a copy must not break the read itself. */
export async function saveLastGood(incidents: Incident[], at: Date, sql?: Sql): Promise<void> {
  if (!sql && !hasDb()) return;
  try {
    const run = sql ?? getSql();
    await table(run);
    await run`
      INSERT INTO app_notes (key, value, at) VALUES (${KEY}, ${JSON.stringify(incidents)}, ${at.toISOString()})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = EXCLUDED.at`;
  } catch {
    // Shown on the data check page only through its effect: no kept list when CHP is down.
  }
}

/** The last good list, if it is no older than KEEP_MINUTES. */
export async function readLastGood(now: Date, sql?: Sql): Promise<{ incidents: Incident[]; at: string } | null> {
  if (!sql && !hasDb()) return null;
  try {
    const rows = await (sql ?? getSql())`SELECT value, at FROM app_notes WHERE key = ${KEY}`;
    if (!rows[0]) return null;
    const at = new Date(rows[0].at);
    const age = now.getTime() - at.getTime();
    if (!(age >= 0 && age <= KEEP_MINUTES * 60_000)) return null;
    const incidents = JSON.parse(String(rows[0].value));
    return Array.isArray(incidents) ? { incidents, at: at.toISOString() } : null;
  } catch {
    return null;
  }
}
