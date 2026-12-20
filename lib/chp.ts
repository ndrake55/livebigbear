import { readLastGood, saveLastGood } from './chp-keep';
import { clearLineOf, lanesBlocked, plainCause } from './chp-plain';
import lines from './road-lines.json';

/**
 * Crashes, hazards and closures from the California Highway Patrol's public incident feed.
 * One file covers the whole state and is rewritten about once a minute. It is grouped by
 * dispatch center. The mountain roads are the Arrowhead office's, under the Inland center
 * (seen in the feed on Dec 19, 2026). The Barstow center is read too, for the Lucerne Valley
 * end of Hwy 18; no log from there had been seen when this was written.
 */
export const CHP_URL = 'https://media.chp.ca.gov/sa_xml/sa.xml';
const CENTERS = ['INCC', 'BSCC'];

/** How bad it is for someone about to drive: closed beats lanes blocked beats everything else. */
export type Impact = 'closed' | 'blocking' | 'info';
export type IncidentKind = 'closure' | 'crash' | 'fire' | 'hazard' | 'weather' | 'roadwork' | 'other';

export interface Incident {
  id: string;
  /** Our route id, e.g. "330", or "valley" for the highways inside the valley. */
  route: string;
  kind: IncidentKind;
  impact: Impact;
  /** Short plain name, e.g. "Crash, injuries unknown". */
  title: string;
  /** Plain place, e.g. "Hwy 38 eastbound, at Forest Road 2N01". */
  where: string;
  /** "northbound", "southbound", "eastbound", "westbound" or "" when CHP did not say. */
  direction: string;
  /** When CHP opened the log, as an ISO time, or "" if it could not be read. */
  at: string;
  /** The same time in plain words, e.g. "10:08 PM". */
  time: string;
  /** Dispatcher notes about lanes, cleaned up. Their shorthand is left as written. */
  notes: string[];
  /** The dispatcher's notes in plain words, e.g. "Overturned big rig. Lanes 3 and 4 blocked." Empty or missing when they say nothing we are sure of. */
  plain?: string;
  /** The dispatcher's line saying the lanes are clear again, when it is the newest word on lanes in a report still marked blocked. */
  clearLine?: string;
  lat: number;
  lon: number;
}

export interface IncidentData {
  ok: boolean;
  error?: string;
  fetchedAt: string;
  incidents: Incident[];
  /** For the setup page: how many logs each center had, and how many were in the area. */
  tally?: { inland: number; barstow: number; inArea: number };
  demo?: boolean;
  /** Set when CHP did not answer and this is the last good list, kept for a few minutes: the time CHP last answered. */
  keptFrom?: string;
  /** Switched off on purpose (CHP=off), so pages say nothing about CHP at all. */
  off?: boolean;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
/** The feed wraps every value in quote marks inside the tag. */
const clean = (s: string | undefined) =>
  (s ?? '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m])
    .trim()
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/\s+/g, ' ')
    .trim();
const tag = (xml: string, name: string) => clean(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]);
const tags = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => clean(m[1]));

/** "34307719:117469770" is latitude and longitude in millionths of a degree, with west written as positive. */
export function parseLatLon(s: string): { lat: number; lon: number } | null {
  const m = /^(\d{7,9}):(\d{7,10})$/.exec(s.trim());
  if (!m) return null;
  const lat = Number(m[1]) / 1e6;
  const lon = -Number(m[2]) / 1e6;
  return lat > 32 && lat < 43 && lon < -114 && lon > -125 ? { lat, lon } : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Dec 10 2026 10:08PM", which is Pacific time. Returns the clock time as written and the instant. */
export function parseLogTime(s: string, offsetHours: number): { at: string; time: string } {
  const m = /^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(s.trim());
  if (!m) return { at: '', time: '' };
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return { at: '', time: '' };
  const h12 = Number(m[4]) % 12;
  const hour = h12 + (m[6].toUpperCase() === 'PM' ? 12 : 0);
  const at = new Date(Date.UTC(Number(m[3]), month, Number(m[2]), hour - offsetHours, Number(m[5]))).toISOString();
  return { at, time: `${Number(m[4])}:${m[5]} ${m[6].toUpperCase()}` };
}

const roadName = (kind: string, n: string) => (/^i$/i.test(kind) ? `I-${n}` : /^us$/i.test(kind) ? `US-${n}` : `Hwy ${n}`);
const DIRECTIONS: Record<string, string> = { N: 'northbound', S: 'southbound', E: 'eastbound', W: 'westbound' };
const SIDES: Record<string, string> = { so: 'south of', no: 'north of', eo: 'east of', wo: 'west of', jso: 'just south of', jno: 'just north of', jeo: 'just east of', jwo: 'just west of', at: 'at' };
const SMALL = new Set(['of', 'the', 'and', 'at', 'to']);

/** "CLEGHORN RD OFR" becomes "Cleghorn Rd off-ramp"; "Sr138" becomes "Hwy 138". */
export function tidyPlace(s: string): string {
  return s
    .trim()
    .split(/\s+/)
    .map((w, i) => {
      const road = /^(I|SR|US|HWY|CA)-?(\d{1,3})$/i.exec(w);
      if (road) return roadName(road[1], road[2]);
      // Forest Service road numbers, such as 2N01, are written in capitals on the signs.
      if (/^\d[ns]\d{2}[a-z]?$/i.test(w)) return `Forest Road ${w.toUpperCase()}`;
      if (/^ofr$/i.test(w)) return 'off-ramp';
      if (/^onr$/i.test(w)) return 'on-ramp';
      if (/^con$/i.test(w)) return 'connector';
      const lower = w.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      return /^\d/.test(w) ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/** Reads CHP's location line. "Sr38 E / 2n01" is Hwy 38 eastbound, at Forest Road 2N01. */
export function readLocation(location: string): { road: string; direction: string; where: string } | null {
  const text = location.trim().replace(/^(HIGHWAY|HWY|STATE ROUTE|STATE HWY)\s*-?\s*(\d{1,3})\b/i, 'SR$2');
  const m = /^(I|SR|US|CA)-?(\d{1,3})\s*(?:([NSEW])\b)?\s*(?:(JSO|JNO|JEO|JWO|SO|NO|EO|WO|AT)\b)?\s*(?:\/\s*(.*))?$/i.exec(text);
  if (!m) return null;
  const name = roadName(m[1], m[2]);
  const direction = m[3] ? DIRECTIONS[m[3].toUpperCase()] : '';
  const cross = m[5] ? tidyPlace(m[5]) : '';
  const side = m[4] ? SIDES[m[4].toLowerCase()] : 'at';
  const where = `${name}${direction ? ` ${direction}` : ''}${cross ? `${direction ? ',' : ''} ${side} ${cross}` : ''}`;
  return { road: m[2], direction, where };
}

/** CHP's type line, e.g. "1183-Trfc Collision-Unkn Inj", in plain words. */
export function readType(type: string): { kind: IncidentKind; title: string } {
  const t = type.toLowerCase();
  if (/closure|sig ?alert/.test(t)) return { kind: 'closure', title: /sig ?alert/.test(t) ? 'SigAlert' : 'Road closure' };
  if (/fatal|1144/.test(t)) return { kind: 'crash', title: 'Fatal crash' };
  if (/collision|^118\d|^1179/.test(t)) {
    if (/1141|ambulance/.test(t)) return { kind: 'crash', title: 'Crash, ambulance on the way' };
    if (/major/.test(t)) return { kind: 'crash', title: 'Crash, major injuries' };
    if (/minor/.test(t)) return { kind: 'crash', title: 'Crash, minor injuries' };
    if (/no inj/.test(t)) return { kind: 'crash', title: 'Crash, no injuries' };
    return { kind: 'crash', title: 'Crash, injuries unknown' };
  }
  if (/hit and run|2000[12]/.test(t)) return { kind: 'crash', title: 'Hit and run' };
  if (/fire/.test(t)) return { kind: 'fire', title: /car|veh/.test(t) ? 'Vehicle fire' : 'Fire reported' };
  if (/snow|chain|flood|fog|wind|mud|rock|slide|weather/.test(t)) {
    const what = /chain/.test(t) ? 'Chain control' : /snow/.test(t) ? 'Snow' : /flood/.test(t) ? 'Flooding' : /fog/.test(t) ? 'Fog' : /wind/.test(t) ? 'High wind' : /mud|rock|slide/.test(t) ? 'Slide on the road' : 'Weather';
    return { kind: 'weather', title: what };
  }
  if (/construction|maintenance|^czp|^mzp/.test(t)) return { kind: 'roadwork', title: 'Roadwork' };
  if (/wrong way/.test(t)) return { kind: 'hazard', title: 'Wrong-way driver' };
  if (/animal/.test(t)) return { kind: 'hazard', title: 'Animal on the road' };
  if (/disabled|1126/.test(t)) return { kind: 'hazard', title: 'Stalled vehicle' };
  if (/hazard|1125|object|debris/.test(t)) return { kind: 'hazard', title: 'Hazard on the road' };
  if (/traffic break/.test(t)) return { kind: 'hazard', title: 'Traffic break' };
  // Unknown type: show CHP's own words after the code.
  const rest = type.replace(/^[\w]+-/, '').trim();
  return { kind: 'other', title: rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : 'Incident' };
}

const CLOSED = /(all|full|both|every)\s*(\w+\s*){0,2}(lns?|lanes?)\s*(\w+\s*){0,2}(blk|block|closed|shut|stopped)|(fwy|freeway|rdwy|roadway|hwy|highway)\s*(is\s*)?(fully\s*)?(closed|shut)|hard closure|full (fwy |freeway |rdwy )?closure|trfc (is )?(stopped|blocked)|blocking (nb|sb|eb|wb) and (nb|sb|eb|wb)/i;
const BLOCKING = /\b(blk|blkg|blking|blocking|blocked|block)\b|\bin (the )?(slw|slow|fast|#?\d|hov|middle|center) ?l(n|ane)s?\b|#\d ?l(n|ane)s?\b|\blns? (closed|blocked)/i;

/** Dispatcher lines that tell a driver something: lanes, blocking, closures. Everything else is left out. */
export function laneNotes(details: string[]): string[] {
  const out: string[] = [];
  for (const raw of details) {
    const line = raw
      .replace(/\[(?:\d+|Shared|Notification|CHP|Appended[^\]]*|Rotation Request Comment|FSP|Caltrans|[A-Za-z ]*Comment)\]-?/gi, ' ')
      .replace(/\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g, '') // phone numbers
      .replace(/\s+/g, ' ')
      .replace(/^[-\s]+/, '')
      .replace(/^[A-Z]?\d{2,3}-[A-Z0-9]+\s+(?:-\s*)?/, '') // the unit's call sign
      .trim();
    if (!line || line.length > 110) continue;
    if (!(CLOSED.test(line) || BLOCKING.test(line))) continue;
    // Tow and radio chatter mention lanes too, but is not for the public.
    if (/\b(1039|1185|rotation|tow|eta|req|copies|cpys|dupe|unk if)\b/i.test(line)) continue;
    if (!out.includes(line)) out.push(line);
    if (out.length === 2) break;
  }
  return out;
}

/** "off-ramp" or "on-ramp" when the incident is on a ramp, not the highway itself. */
export const rampOf = (where: string): 'off-ramp' | 'on-ramp' | null => (/\boff-ramp\b/i.test(where) ? 'off-ramp' : /\bon-ramp\b/i.test(where) ? 'on-ramp' : null);

/**
 * A closed ramp is not a closed highway: through traffic keeps moving. So nothing on a ramp
 * is ever counted as every lane of the road, and a ramp closure alone is only information.
 */
function impactOf(kind: IncidentKind, details: string[], onRamp = false): Impact {
  if (kind === 'roadwork') return 'info';
  const text = details.join(' \n ');
  // Lanes are read by lanesBlocked, the same reading the plain line uses, so the two always agree.
  if (onRamp) return kind !== 'closure' && (CLOSED.test(text) || lanesBlocked(details)) ? 'blocking' : 'info';
  if (kind === 'closure' || CLOSED.test(text)) return 'closed';
  return lanesBlocked(details) ? 'blocking' : 'info';
}

type Line = [number, number][];
const LINES = lines as unknown as Record<string, Line[]>;
/** Which of our road lines carry each highway number. "valley" is Hwy 18 and Hwy 38 inside the valley. */
const LINES_FOR: Record<string, string[]> = { '330': ['330'], '38': ['38', 'valley'], '18': ['18-crestline', '18-front', '18-back', 'valley'] };
/** A log's point must be this close to the road's line. Wide enough for a rough pin, too narrow for the next road over. */
export const NEAR_METERS = 400;

/** Distance in meters from a point to the nearest part of a line. Flat-earth math, which is exact enough over a few hundred meters. */
function metersToLine(lat: number, lon: number, line: Line): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_540;
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = [(line[i][0] - lon) * kx, (line[i][1] - lat) * ky];
    if (i === line.length - 1) {
      best = Math.min(best, Math.hypot(ax, ay));
      break;
    }
    const [bx, by] = [(line[i + 1][0] - lon) * kx, (line[i + 1][1] - lat) * ky];
    const [dx, dy] = [bx - ax, by - ay];
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * Which of our roads an incident is on, or null when it is not on one. Two things must agree:
 * CHP names Hwy 330, 18 or 38, and the pin is on that road's line. The name alone is not
 * enough (a log at the I-210 ramp names Hwy 330), and the pin alone is not either (a side
 * street can run beside the highway).
 */
export function routeFor(road: string, lat: number, lon: number): string | null {
  const ids = LINES_FOR[road];
  if (!ids || lat < 34.02 || lat > 34.5 || lon < -117.36 || lon > -116.55) return null;
  let best: { id: string; meters: number } | null = null;
  for (const id of ids) {
    for (const line of LINES[id] ?? []) {
      const meters = metersToLine(lat, lon, line);
      if (meters <= NEAR_METERS && (!best || meters < best.meters)) best = { id, meters };
    }
  }
  return best?.id ?? null;
}

const RANK: Record<Impact, number> = { closed: 0, blocking: 1, info: 2 };
const KIND_RANK: Record<IncidentKind, number> = { closure: 0, crash: 1, fire: 2, hazard: 3, weather: 4, other: 5, roadwork: 6 };

/** Worst first, then newest first. */
export function sortIncidents(list: Incident[]): Incident[] {
  return [...list].sort(
    (a, b) => RANK[a.impact] - RANK[b.impact] || KIND_RANK[a.kind] - KIND_RANK[b.kind] || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0),
  );
}

/** Reads the statewide file and keeps what is on Hwy 330, Hwy 18 and Hwy 38 into and inside the valley. */
export function parseIncidents(xml: unknown, offsetHours = -8, tally?: IncidentData['tally']): Incident[] {
  if (typeof xml !== 'string') return [];
  const out: Incident[] = [];
  for (const d of xml.matchAll(/<Dispatch ID\s*=\s*"([^"]+)"\s*>([\s\S]*?)<\/Dispatch>/g)) {
    if (!CENTERS.includes(d[1])) continue;
    for (const l of d[2].matchAll(/<Log ID\s*=\s*"([^"]+)"\s*>([\s\S]*?)<\/Log>/g)) {
      if (tally) tally[d[1] === 'INCC' ? 'inland' : 'barstow']++;
      const body = l[2];
      const at = parseLatLon(tag(body, 'LATLON'));
      const location = tag(body, 'Location');
      // CHP sometimes puts a street address first and the highway in the description.
      const loc = readLocation(location) ?? readLocation(tag(body, 'LocationDesc').replace(/^(OCCD |OCCURRED )?ON /i, ''));
      if (!at || !loc) continue;
      // The mountain office often writes the direction in the description: "EB".
      if (!loc.direction) {
        const d = /^([NSEW])B\b/i.exec(tag(body, 'LocationDesc'));
        if (d) {
          loc.direction = DIRECTIONS[d[1].toUpperCase()];
          loc.where = loc.where.replace(/^(\S+ \d+)(?: at )?/, (_, name) => `${name} ${loc.direction}, at `).replace(/, at $/, '');
        }
      }
      const route = routeFor(loc.road, at.lat, at.lon);
      if (!route) continue;
      if (tally) tally.inArea++;
      const details = tags(body, 'IncidentDetail');
      const type = readType(tag(body, 'LogType'));
      const kind = type.kind;
      const ramp = rampOf(loc.where);
      const title = ramp && kind === 'closure' ? `${ramp.charAt(0).toUpperCase()}${ramp.slice(1)} closed` : type.title;
      const when = parseLogTime(tag(body, 'LogTime'), offsetHours);
      const impact = impactOf(kind, details, Boolean(ramp));
      const clearLine = impact === 'info' ? '' : clearLineOf(details);
      let plain = plainCause(details, kind);
      // The mountain office's usual line for something in the road: "1125 EB LNS" is CHP's code for a
      // traffic hazard, then where. Said only when the notes gave nothing else, and never as "blocked".
      if (!plain) {
        const lanes = details.map((x) => /\b1125\s+(?:IN\s+)?(?:THE\s+)?([NSEW])B\s+LNS?\b/i.exec(x)).find(Boolean);
        if (lanes) plain = `Reported in the ${DIRECTIONS[lanes[1].toUpperCase()]} lanes.`;
      }
      out.push({ id: l[1], route, kind, impact, ...(clearLine ? { clearLine } : {}), title, where: loc.where, direction: loc.direction, at: when.at, time: when.time, notes: laneNotes(details), plain, lat: at.lat, lon: at.lon });
    }
  }
  // Callers often report the same thing twice and CHP opens a log for each. Same kind of incident
  // at the same place and direction is shown once, keeping the worse and then the newer log.
  const seen = new Set<string>();
  return sortIncidents(out).filter((i) => {
    const key = `${i.route}|${i.title}|${i.where}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const IMPACT_LABEL: Record<Impact, string> = { closed: 'All lanes', blocking: 'Lanes blocked', info: '' };

/** Our road's name for an incident, for headings. */
export const ROUTE_LABEL: Record<string, string> = { '330': 'Hwy 330', '18-crestline': 'Hwy 18 via Crestline', '18-front': 'Hwy 18 front side', '38': 'Hwy 38', '18-back': 'Hwy 18 back side', valley: 'In the valley' };

/** How many incidents on a road block lanes or close it. Roadwork is never counted. */
export const blockingOn = (list: Incident[], route: string) => list.filter((i) => i.route === route && i.impact !== 'info' && i.kind !== 'roadwork').length;

/** A made-up storm evening for the sample pages under /demo. */
export const SAMPLE_INCIDENTS: Incident[] = [
  { id: 'sample-1', route: '330', kind: 'crash', impact: 'closed', title: 'Crash, injuries unknown', plain: 'Overturned bus. All lanes blocked. Tow truck called.', where: 'Hwy 330 southbound, at Live Oak Dr', direction: 'southbound', at: '2027-01-16T00:25:00.000Z', time: '4:25 PM', notes: ['ALL LNS BLOCKED'], lat: 34.15745, lon: -117.18471 },
  { id: 'sample-2', route: '38', kind: 'hazard', impact: 'blocking', plain: 'Rocks in the road. Lane 1 blocked (CHP counts lanes from the left).', title: 'Hazard on the road', where: 'Hwy 38 at Forest Road 2N01', direction: '', at: '2027-01-15T23:40:00.000Z', time: '3:40 PM', notes: [], lat: 34.207246, lon: -116.737757 },
];

async function loadFeed(): Promise<{ xml: string; offset: number }> {
  const contact = process.env.NWS_CONTACT_EMAIL ?? 'livebigbear.com';
  const res = await fetch(CHP_URL, {
    headers: { 'User-Agent': `LiveBigBear/0.1 (${contact})`, Accept: 'application/xml,text/xml' },
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 60 },
  });
  if (!res.ok) throw new Error(`CHP answered ${res.status}`);
  const xml = await res.text();
  if (!/<Dispatch ID/.test(xml)) throw new Error('CHP feed had no dispatch centers');
  // CHP writes Pacific clock times. Work out today's offset from UTC, which changes with daylight saving.
  const local = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const utc = new Date(new Date().toLocaleString('en-US', { timeZone: 'UTC' }));
  return { xml, offset: Math.round((local.getTime() - utc.getTime()) / 3_600_000) };
}

let lastKept = 0;

/** `demo` is only ever "storm", from the sample pages. CHP=off in Vercel switches the feature off without a new build of the code. */
export async function getIncidents(demo?: string): Promise<IncidentData> {
  const fetchedAt = new Date().toISOString();
  if (demo === 'storm') return { ok: true, fetchedAt, incidents: SAMPLE_INCIDENTS, demo: true };
  if (process.env.CHP === 'off') return { ok: false, off: true, error: 'Switched off (CHP=off).', fetchedAt, incidents: [] };
  try {
    const { xml, offset } = await loadFeed();
    const tally = { inland: 0, barstow: 0, inArea: 0 };
    const incidents = parseIncidents(xml, offset, tally);
    // Kept at most once a minute, so a blip at CHP does not wipe the list. See chp-keep.ts.
    if (Date.now() - lastKept > 55_000) {
      lastKept = Date.now();
      await saveLastGood(incidents, new Date(fetchedAt));
    }
    return { ok: true, fetchedAt, incidents, tally };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Unknown error';
    const kept = await readLastGood(new Date(fetchedAt));
    if (kept) return { ok: true, fetchedAt, incidents: kept.incidents, keptFrom: kept.at, error };
    return { ok: false, error, fetchedAt, incidents: [] };
  }
}
