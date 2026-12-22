import { routeFor } from './chp';

// Caltrans changeable message signs, District 8. Docs: https://cwwp2.dot.ca.gov/documentation/cms/cms.htm
export const CMS_URL = process.env.CALTRANS_CMS_URL ?? 'https://cwwp2.dot.ca.gov/data/d8/cms/cmsStatusD08.json';

export interface SignTime {
  /** "Big Bear", "I-15" */
  to: string;
  minutes: number;
}

/** One electronic road sign and what it shows right now. */
export interface Sign {
  id: string;
  /** "I-210 westbound at Fifth St, Highland" */
  where: string;
  /** Our road id when the sign stands on one of our roads, else "". */
  route: string;
  lat: number;
  lon: number;
  /** times: Caltrans travel times only. message: anything else, such as a warning or a closure notice. */
  kind: 'times' | 'message';
  /** The words on the sign, one entry per line, pages run together. */
  lines: string[];
  /** Travel times read off the sign, when that is all it shows. */
  times: SignTime[];
  /** When Caltrans last updated this sign's record, ISO, or "". */
  at: string;
}

/** Highways a sign near the mountain can name, longest first so "330" is tried before "33". */
const HIGHWAYS = ['330', '210', '215', '138', '173', '189', '247', '18', '38', '15', '10', '60', '91'];

/**
 * Reads one line as a travel time: "Big Bear 58 MIN", "I-15 20 MIN". Signs sometimes squeeze the
 * road and the minutes together ("SR-33025 MIN" is Hwy 330 in 25 minutes). Returns null for
 * anything that does not read cleanly as a travel time, so it is shown as written instead.
 */
export function readSignTime(line: string): SignTime | null {
  const text = line.trim();
  const named = (kind: string, num: string) => (/^I$/i.test(kind) ? `I-${num}` : `Hwy ${num}`);
  const spaced = text.match(/^(SR|CA|I|US|HWY)-?\s?(\d+)\s+(\d{1,3})\s*MIN$/i);
  if (spaced) {
    const minutes = Number(spaced[3]);
    return minutes >= 1 && minutes <= 240 ? { to: named(spaced[1], spaced[2]), minutes } : null;
  }
  const road = text.match(/^(SR|CA|I|US|HWY)-?\s?(\d+)\s*MIN$/i);
  if (road) {
    for (const hwy of HIGHWAYS) {
      if (!road[2].startsWith(hwy)) continue;
      const rest = road[2].slice(hwy.length);
      const minutes = Number(rest);
      if (!/^\d{1,3}$/.test(rest) || rest.startsWith('0') || minutes < 1 || minutes > 240) continue;
      return { to: named(road[1], hwy), minutes };
    }
    return null;
  }
  const place = text.match(/^([A-Za-z][A-Za-z .']*?)\s*(\d{1,3})\s*MIN$/);
  if (place) {
    const minutes = Number(place[2]);
    if (minutes < 1 || minutes > 240) return null;
    return { to: titleCase(place[1].trim()), minutes };
  }
  return null;
}

const SMALL: Record<string, string> = { str: 'St', st: 'St', ave: 'Ave', av: 'Ave', rd: 'Rd', dr: 'Dr', blvd: 'Blvd', hwy: 'Hwy', co: 'County' };
function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SMALL[w.replace(/\./g, '')] ?? w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const FACING: Record<string, string> = { n: 'northbound', s: 'southbound', e: 'eastbound', w: 'westbound' };

/** "SBD 210 WB [030.22] FIFTH STR UC (27)" in HIGHLAND, on I-210 West: "I-210 westbound at Fifth St, Highland". */
export function signPlace(route: string, direction: string, locationName: string, nearby: string): string {
  const num = route.replace(/\D/g, '');
  const road = /^I/i.test(route) ? `I-${num}` : `Hwy ${num}`;
  const facing = FACING[direction.trim().charAt(0).toLowerCase()] ?? '';
  const cross = titleCase(
    locationName
      .replace(/^\s*[A-Z]{2,3}\s+\d+\s+[NSEW]B\s*/i, '')
      .replace(/\[[\d.]+\]\s*/, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      // "UC" and "OC" are Caltrans' marks for an undercrossing or overcrossing, not part of the name.
      .replace(/\b(UC|OC|OH|UP)\b\.?/gi, ''),
  );
  const town = /\bco$/i.test(nearby.trim()) ? '' : titleCase(nearby);
  return `${road}${facing ? ` ${facing}` : ''}${cross ? ` at ${cross}` : ''}${town ? `, ${town}` : ''}`;
}

/** A sign anywhere in the district is about our roads when its words name them. */
const ABOUT_US = /\bBIG BEAR\b|\b(SR|HWY|HIGHWAY|RTE|ROUTE|CA)[ -]?(18|330|38)\b|RUNNING SPRINGS|LAKE ARROWHEAD|ARROWBEAR|CRESTLINE|SNOW VALLEY/i;

/** Signs change every minute or two while live. One whose record is older than this is not shown as current. */
export const SIGN_FRESH_MINUTES = 30;
export const signFresh = (s: Pick<Sign, 'at'>, now: Date) => {
  const t = Date.parse(s.at);
  return Number.isFinite(t) && Math.abs(now.getTime() - t) < SIGN_FRESH_MINUTES * 60_000;
};

/**
 * Keeps the signs worth showing: lit signs that stand on Hwy 18, 330 or 38, and lit signs
 * elsewhere whose words name Big Bear or those roads (the freeway signs below the mountain are
 * where Caltrans posts closures and its own drive time). Blank signs are dropped. `tally`
 * counts what was seen, for the data check page. Feed times are Pacific clock times.
 */
export function parseSigns(json: unknown, offsetHours = -8, tally?: { all: number; onOurRoads: number }): Sign[] {
  const rows = (json as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(rows)) return [];
  const out: Sign[] = [];
  rows.forEach((row, i) => {
    const c = (row as { cms?: Record<string, any> } | null)?.cms;
    if (!c) return;
    if (tally) tally.all += 1;
    const loc = c.location ?? {};
    const lat = Number(loc.latitude);
    const lon = Number(loc.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const route = /^SR/i.test(String(loc.route ?? '')) ? (routeFor(String(loc.route).replace(/\D/g, ''), lat, lon) ?? '') : '';
    if (route && tally) tally.onOurRoads += 1;
    if (String(c.inService ?? 'true').toLowerCase() === 'false') return;
    const msg = c.message ?? {};
    const lines = [msg.phase1?.phase1Line1, msg.phase1?.phase1Line2, msg.phase1?.phase1Line3, msg.phase2?.phase2Line1, msg.phase2?.phase2Line2, msg.phase2?.phase2Line3]
      .map((l) => String(l ?? '').replace(/\s+/g, ' ').trim())
      .filter((l) => l && !/^not reported$/i.test(l));
    if (lines.length === 0 || /^blank$/i.test(String(msg.display ?? ''))) return;
    if (!route && !ABOUT_US.test(lines.join(' '))) return;
    const read = lines.map(readSignTime);
    const allTimes = read.every(Boolean);
    const rec = String(c.recordTimestamp?.recordDate ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const recT = String(c.recordTimestamp?.recordTime ?? '').match(/^(\d{1,2}):(\d{2}):(\d{2})/);
    out.push({
      id: `cms-${String(c.index ?? i)}`,
      where: signPlace(String(loc.route ?? ''), String(loc.direction ?? ''), String(loc.locationName ?? ''), String(loc.nearbyPlace ?? '')),
      route,
      lat,
      lon,
      kind: allTimes ? 'times' : 'message',
      lines,
      times: allTimes ? (read as SignTime[]) : [],
      at: rec && recT ? new Date(Date.UTC(+rec[1], +rec[2] - 1, +rec[3], +recT[1] - offsetHours, +recT[2], +recT[3])).toISOString() : '',
    });
  });
  // Warnings before drive times, then signs on our own roads first.
  return out.sort((a, b) => Number(b.kind === 'message') - Number(a.kind === 'message') || Number(Boolean(b.route)) - Number(Boolean(a.route)));
}

/** Caltrans' own drive time to Big Bear, read off a freeway sign, when one is showing it. The shortest wins: it is the sign nearest the mountain. */
export function bigBearTime(signs: Sign[], now: Date): { minutes: number; from: string } | null {
  const found = signs
    .filter((s) => signFresh(s, now))
    .flatMap((s) => s.times.filter((t) => /^big bear$/i.test(t.to)).map((t) => ({ minutes: t.minutes, from: s.where })));
  return found.length ? found.reduce((a, b) => (b.minutes < a.minutes ? b : a)) : null;
}

/** Signs carrying something other than travel times: warnings, closures, advisories. Fresh ones only. */
export const signWarnings = (signs: Sign[], now: Date) => signs.filter((s) => s.kind === 'message' && signFresh(s, now));

export interface SignData {
  ok: boolean;
  error?: string;
  fetchedAt: string;
  signs: Sign[];
  tally?: { all: number; onOurRoads: number };
  demo?: boolean;
}

/** Made-up signs for the sample pages under /demo. */
const sample = (at: string): Sign[] => [
  { id: 'sample-s1', where: 'I-210 westbound at Fifth St, Highland', route: '', lat: 34.128, lon: -117.2, kind: 'message', lines: ['SR-330 CLOSED', 'USE SR-18 OR SR-38', 'TO BIG BEAR'], times: [], at },
  { id: 'sample-s2', where: 'Hwy 18 southbound at Main St, Big Bear Lake', route: 'valley', lat: 34.2437, lon: -116.9057, kind: 'message', lines: ['CHAINS REQUIRED', 'AHEAD'], times: [], at },
];

export async function getSigns(demo?: string): Promise<SignData> {
  const fetchedAt = new Date().toISOString();
  if (demo === 'storm') return { ok: true, fetchedAt, signs: sample(fetchedAt), demo: true };
  try {
    const res = await fetch(CMS_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000), next: { revalidate: 120 } });
    if (!res.ok) throw new Error(`Caltrans answered ${res.status}`);
    const local = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
    const utc = new Date(new Date().toLocaleString('en-US', { timeZone: 'UTC' }));
    const tally = { all: 0, onOurRoads: 0 };
    const signs = parseSigns(await res.json(), Math.round((local.getTime() - utc.getTime()) / 3_600_000), tally);
    if (tally.all === 0) throw new Error('Caltrans sign file had no signs');
    return { ok: true, fetchedAt, signs, tally };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error', fetchedAt, signs: [] };
  }
}
