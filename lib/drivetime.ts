import { getSql, hasDb, type Sql } from './db';

/**
 * Drive times up and down the hill, from TomTom's Routing service.
 *
 * The budget decides the design. TomTom's free allowance is 20,000 routing requests a month for
 * the whole TomTom project, and Live Cajon Pass shares it (about 10,000 a month, seen Dec 22,
 * 2026). So here:
 *  - only the ten-minute scheduled job ever asks TomTom. Pages read the answer from the database,
 *    so no number of visitors can spend the allowance;
 *  - it asks at most every REFRESH_MINUTES, between FIRST_HOUR and LAST_HOUR Pacific;
 *  - eight requests a time (four ways, up and down), one after another, never side by side,
 *    because TomTom also limits requests per second.
 * That is 27 rounds x 8 = 216 requests on an ordinary day. A request TomTom turns away for
 * coming too fast is tried once more, so a bad day can cost a few extra.
 *
 * Busy times get checked twice as often (Dec 31, 2026). Live Cajon Pass gave up its Las Vegas
 * leg (9,424 requests in a 31-day month, down from 12,028), and that room is spent here on the
 * hours when the hill backs up: Friday 2 PM to 10 PM, Saturday 7 AM to noon, Sunday 11 AM to
 * 8 PM. In those hours a round runs every BUSY_MINUTES. That adds 32 rounds a week:
 *   Friday 312, Saturday 272, Sunday 320, other days 216 requests. At most about 8,000 a month.
 * With Cajon's 9,424 that is about 17,400 of the 20,000.
 * Setting DRIVE_BUSY=on in Vercel makes every hour a busy hour (432 a day), for a holiday; it
 * should not stay on for more than a few days.
 */
export const REFRESH_MINUTES = 40;
/** The wait between rounds in the busy hours. The scheduled job runs every ten minutes, so this must be a multiple of ten. */
export const BUSY_MINUTES = 20;
/** Pacific busy hours by day of the week (0 is Sunday): from the first hour up to, not including, the second. */
export const BUSY_HOURS: Record<number, [number, number]> = { 5: [14, 22], 6: [7, 12], 0: [11, 20] };
export const FIRST_HOUR = 5;
export const LAST_HOUR = 23;
/** A time older than this is not shown as current. */
export const SHOW_MINUTES = 75;

interface Point {
  lat: number;
  lon: number;
}

export interface Way {
  id: string;
  /** "Hwy 330, then Hwy 18" */
  name: string;
  /** Where the trip starts, at the bottom of the hill. */
  from: string;
  start: Point;
  /** A point on the road itself, so TomTom takes this way and not whichever is fastest. Taken from lib/road-lines.json. */
  via: Point;
  /** Our road ids along this way, as in APPROACHES. */
  legs: string[];
  /** The trip should be about this long. Outside it, TomTom went another way and the time is not shown. */
  miles: { min: number; max: number };
}

/** Every trip ends here, so the ways can be compared. */
export const VILLAGE = { name: 'Big Bear Lake village', lat: 34.2439, lon: -116.9114 };

export const WAYS: Way[] = [
  { id: '330', name: 'Hwy 330, then Hwy 18', from: 'Highland', start: { lat: 34.13116, lon: -117.20037 }, via: { lat: 34.15745, lon: -117.18471 }, legs: ['330', '18-front'], miles: { min: 26, max: 40 } },
  { id: 'crestline', name: 'Hwy 18 through Crestline', from: 'San Bernardino', start: { lat: 34.14466, lon: -117.27868 }, via: { lat: 34.227958, lon: -117.252484 }, legs: ['18-crestline', '18-front'], miles: { min: 32, max: 48 } },
  { id: '38', name: 'Hwy 38', from: 'Redlands', start: { lat: 34.06133, lon: -117.18251 }, via: { lat: 34.17971, lon: -116.71401 }, legs: ['38'], miles: { min: 42, max: 64 } },
  { id: 'back', name: 'Hwy 18 from Lucerne Valley', from: 'Lucerne Valley', start: { lat: 34.44907, lon: -117.00148 }, via: { lat: 34.32672, lon: -116.82416 }, legs: ['18-back'], miles: { min: 18, max: 34 } },
];

export type Pace = 'normal' | 'slow' | 'jammed';

export interface Trip {
  way: string;
  dir: 'up' | 'down';
  /** Minutes right now, with live traffic. */
  minutes: number;
  /** TomTom's typical minutes for this hour and day of the week. */
  usual: number;
  /** Minutes slower than usual, never below zero. */
  delay: number;
  miles: number;
  pace: Pace;
  /** False when the trip is not the length of this way: TomTom is going another way, so the time is not shown. */
  onWay: boolean;
}

const mins = (seconds: unknown) => (typeof seconds === 'number' && Number.isFinite(seconds) ? Math.round(seconds / 60) : null);

/** Slow is 10 minutes or half again over usual. Jammed is 25 minutes or double. */
export function paceOf(minutes: number, usual: number): Pace {
  const delay = minutes - usual;
  if (delay >= 25 || (delay >= 12 && minutes >= usual * 2)) return 'jammed';
  if (delay >= 10 || (delay >= 6 && minutes >= usual * 1.5)) return 'slow';
  return 'normal';
}

/** Reads one TomTom answer. Null when it has no usable route. */
export function parseTrip(json: unknown, way: Way, dir: Trip['dir']): Trip | null {
  const summary = (json as { routes?: { summary?: Record<string, unknown> }[] } | null)?.routes?.[0]?.summary;
  if (!summary) return null;
  const minutes = mins(summary.travelTimeInSeconds);
  const meters = typeof summary.lengthInMeters === 'number' ? summary.lengthInMeters : null;
  if (minutes === null || meters === null || minutes <= 0) return null;
  // If TomTom leaves out the typical time, fall back to the empty-road time, which only makes delays look larger, never smaller.
  const usual = mins(summary.historicTrafficTravelTimeInSeconds) ?? mins(summary.noTrafficTravelTimeInSeconds) ?? minutes;
  const miles = Math.round((meters / 1609.344) * 10) / 10;
  return { way: way.id, dir, minutes, usual, delay: Math.max(0, minutes - usual), miles, pace: paceOf(minutes, usual), onWay: miles >= way.miles.min && miles <= way.miles.max };
}

/** The address for one trip. The middle point is a waypoint on the road, so the trip goes this way. */
export function tripUrl(way: Way, dir: Trip['dir'], key: string): string {
  const p = (x: Point) => `${x.lat},${x.lon}`;
  const stops = dir === 'up' ? [way.start, way.via, VILLAGE] : [VILLAGE, way.via, way.start];
  return `https://api.tomtom.com/routing/1/calculateRoute/${stops.map(p).join(':')}/json?traffic=true&computeTravelTimeFor=all&routeType=fastest&travelMode=car&routeRepresentation=summaryOnly&key=${encodeURIComponent(key)}`;
}

export const driveTimeOn = () => Boolean(process.env.TOMTOM_API_KEY);

export interface DriveData {
  /** False when there is no key: the pages then leave drive times out without an error. */
  enabled: boolean;
  /** True when there are times fresh enough to show. */
  ok: boolean;
  /** Why there is nothing to show, in plain words, when ok is false. */
  why?: string;
  /** When TomTom was last asked, ISO, or "". */
  at: string;
  trips: Trip[];
  demo?: boolean;
}

interface Kept {
  at: string;
  trips: Trip[];
  /** Requests that failed in the last round, with the reason. The key is never in here. */
  errors: string[];
}

const KEY = 'drive_times';
const table = (sql: Sql) => sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
const pacific = (now: Date) => new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
/** True in the hours when the hill usually backs up, or all day when DRIVE_BUSY is on. */
export const isBusy = (now: Date) => {
  if (process.env.DRIVE_BUSY === 'on') return true;
  const d = pacific(now);
  const span = BUSY_HOURS[d.getDay()];
  return Boolean(span) && d.getHours() >= span[0] && d.getHours() < span[1];
};
/** How long to wait between rounds right now. */
export const refreshMinutes = (now: Date) => (isBusy(now) ? BUSY_MINUTES : REFRESH_MINUTES);
export const inHours = (now: Date) => {
  const h = pacific(now).getHours();
  return h >= FIRST_HOUR && h < LAST_HOUR;
};
const stamp = (now: Date) => {
  const d = pacific(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function readKept(sql: Sql): Promise<Kept | null> {
  const rows = await sql`SELECT value FROM app_notes WHERE key = ${KEY}`;
  if (!rows[0]) return null;
  const v = JSON.parse(String(rows[0].value)) as Kept;
  return v && typeof v.at === 'string' && Array.isArray(v.trips) ? v : null;
}

/** How many requests went to TomTom today and this month (Pacific), for the data check page. */
export async function requestCounts(now: Date, sql?: Sql): Promise<{ today: number; month: number }> {
  if (!sql && !hasDb()) return { today: 0, month: 0 };
  try {
    const day = stamp(now);
    const rows = await (sql ?? getSql())`SELECT key, value FROM app_notes WHERE key IN (${`tomtom_day_${day}`}, ${`tomtom_month_${day.slice(0, 7)}`})`;
    const of = (k: string) => Number(rows.find((r) => r.key === k)?.value ?? 0) || 0;
    return { today: of(`tomtom_day_${day}`), month: of(`tomtom_month_${day.slice(0, 7)}`) };
  } catch {
    return { today: 0, month: 0 };
  }
}

type Ask = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const askTomTom: Ask = (url) => fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });

/**
 * Called by the scheduled job. Asks TomTom only when the last answer is REFRESH_MINUTES old and
 * the hour is between FIRST_HOUR and LAST_HOUR. Returns a short line saying what it did.
 */
/** The wait between requests. TomTom's free plan allows about five a second, and Live Cajon Pass can be asking in the same second. */
export const GAP_MS = 600;
/** The wait before the one second try after TomTom says "too many requests" (429). */
export const RETRY_MS = 2000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export async function refreshDriveTimes(now: Date, sql?: Sql, ask: Ask = askTomTom, wait: (ms: number) => Promise<void> = pause): Promise<string> {
  const key = process.env.TOMTOM_API_KEY ?? '';
  if (!key) return 'No TomTom key.';
  if (!sql && !hasDb()) return 'No database.';
  if (!inHours(now)) return 'Outside the hours drive times are checked.';
  const run = sql ?? getSql();
  await table(run);
  const last = await readKept(run).catch(() => null);
  // A minute of slack, so a job that starts a few seconds early does not wait a whole extra round.
  if (last && now.getTime() - Date.parse(last.at) < (refreshMinutes(now) - 1) * 60_000) return 'Still fresh.';

  const trips: Trip[] = [];
  const errors: string[] = [];
  let asked = 0;
  for (const way of WAYS) {
    for (const dir of ['up', 'down'] as const) {
      try {
        // One at a time with a gap, on purpose: TomTom limits requests per second.
        if (asked > 0) await wait(GAP_MS);
        asked += 1;
        let res = await ask(tripUrl(way, dir, key));
        if (res.status === 429) {
          // Too many in one second. Try this one once more after a pause, then give up until the next round.
          await wait(RETRY_MS);
          asked += 1;
          res = await ask(tripUrl(way, dir, key));
        }
        if (!res.ok) throw new Error(`TomTom answered ${res.status}`);
        const trip = parseTrip(await res.json(), way, dir);
        if (!trip) throw new Error('no route');
        trips.push(trip);
      } catch (e) {
        // Never keep the address in an error: it holds the key.
        errors.push(`${way.id} ${dir}: ${(e instanceof Error ? e.message : 'failed').replace(/key=[^&\s]+/g, 'key=…').slice(0, 80)}`);
      }
    }
  }
  const kept: Kept = { at: now.toISOString(), trips, errors };
  const day = stamp(now);
  await run`INSERT INTO app_notes (key, value, at) VALUES (${KEY}, ${JSON.stringify(kept)}, ${kept.at}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = EXCLUDED.at`;
  for (const k of [`tomtom_day_${day}`, `tomtom_month_${day.slice(0, 7)}`]) {
    await run`INSERT INTO app_notes (key, value) VALUES (${k}, ${String(asked)}) ON CONFLICT (key) DO UPDATE SET value = (app_notes.value::int + ${asked})::text, at = now()`;
  }
  return `Asked TomTom ${asked} times: ${trips.length} answered${errors.length ? `, ${errors.length} failed` : ''}.`;
}

/** A made-up storm evening for the sample pages under /demo. */
export const SAMPLE_TRIPS: Trip[] = [
  { way: '330', dir: 'up', minutes: 71, usual: 49, delay: 22, miles: 31.2, pace: 'slow', onWay: true },
  { way: '330', dir: 'down', minutes: 50, usual: 48, delay: 2, miles: 31.4, pace: 'normal', onWay: true },
  { way: 'crestline', dir: 'up', minutes: 78, usual: 66, delay: 12, miles: 40.1, pace: 'slow', onWay: true },
  { way: 'crestline', dir: 'down', minutes: 67, usual: 65, delay: 2, miles: 40.3, pace: 'normal', onWay: true },
  { way: '38', dir: 'up', minutes: 84, usual: 80, delay: 4, miles: 52.6, pace: 'normal', onWay: true },
  { way: '38', dir: 'down', minutes: 79, usual: 79, delay: 0, miles: 52.8, pace: 'normal', onWay: true },
  { way: 'back', dir: 'up', minutes: 38, usual: 37, delay: 1, miles: 24.9, pace: 'normal', onWay: true },
  { way: 'back', dir: 'down', minutes: 37, usual: 37, delay: 0, miles: 25.0, pace: 'normal', onWay: true },
];

/** What the pages show. Reads the database only: a page never asks TomTom. `demo` is only ever "storm". */
export async function getDriveTimes(demo?: string, now = new Date(), sql?: Sql): Promise<DriveData & { errors?: string[] }> {
  if (demo === 'storm') return { enabled: true, ok: true, at: now.toISOString(), trips: SAMPLE_TRIPS, demo: true };
  if (!driveTimeOn()) return { enabled: false, ok: false, at: '', trips: [] };
  if (!sql && !hasDb()) return { enabled: true, ok: false, why: 'Drive times are not available right now.', at: '', trips: [] };
  try {
    const kept = await readKept(sql ?? getSql());
    if (!kept) return { enabled: true, ok: false, why: 'Drive times have not been checked yet.', at: '', trips: [] };
    const age = now.getTime() - Date.parse(kept.at);
    if (!(age >= 0 && age <= SHOW_MINUTES * 60_000)) {
      return { enabled: true, ok: false, why: inHours(now) ? 'Drive times are not available right now.' : `Drive times are checked from ${FIRST_HOUR} AM to ${LAST_HOUR - 12} PM.`, at: kept.at, trips: [], errors: kept.errors };
    }
    const trips = kept.trips.filter((t) => t.onWay);
    return { enabled: true, ok: trips.length > 0, why: trips.length ? undefined : 'Drive times are not available right now.', at: kept.at, trips: kept.trips, errors: kept.errors };
  } catch {
    return { enabled: true, ok: false, why: 'Drive times are not available right now.', at: '', trips: [] };
  }
}
