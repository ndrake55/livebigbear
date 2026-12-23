import { createHash } from 'node:crypto';
import { stockPictures, type WallCam } from './cam-wall';
import { getSql, hasDb } from './db';

const KEY = 'cam_stock_pictures';

async function knownPrints(): Promise<Set<string>> {
  if (!hasDb()) return new Set();
  try {
    const rows = await getSql()`SELECT value FROM app_notes WHERE key = ${KEY}`;
    return new Set(rows[0] ? (JSON.parse(String(rows[0].value)) as string[]) : []);
  } catch {
    return new Set();
  }
}

async function remember(prints: string[]): Promise<void> {
  if (!hasDb() || prints.length === 0) return;
  const sql = getSql();
  await sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  // A short list: Caltrans has only a few stock pictures.
  const value = JSON.stringify(prints.slice(-20));
  await sql`INSERT INTO app_notes (key, value) VALUES (${KEY}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()`;
}

async function print(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store', headers: { 'User-Agent': 'LiveBigBear/0.5 (livebigbear.com)' } });
    if (!res.ok) return null;
    return createHash('sha1').update(Buffer.from(await res.arrayBuffer())).digest('hex');
  } catch {
    return null;
  }
}

/**
 * Marks still cameras that are sending Caltrans's stock "temporarily unavailable" picture, so the
 * page lists them as not answering. Runs when the page is rebuilt, every five minutes. A camera
 * whose picture cannot be fetched here is left alone: the visitor's own browser decides.
 */
export async function checkStills(wall: WallCam[]): Promise<WallCam[]> {
  const stills = wall.filter((c) => c.kind === 'still');
  if (stills.length === 0) return wall;
  const [known, fetched] = await Promise.all([knownPrints(), Promise.all(stills.map(async (c) => [c.id, await print(c.src)] as const))]);
  const prints = new Map(fetched.filter((f): f is readonly [string, string] => f[1] !== null));
  const { off, learned } = stockPictures(prints, known);
  if (learned.length > 0) await remember([...known, ...learned]).catch(() => undefined);
  return wall.map((c) => (off.has(c.id) ? { ...c, off: 'unavailable' as const } : c));
}
