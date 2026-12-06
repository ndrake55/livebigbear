/**
 * The ski resorts' own snow report: base depth and new snow on the runs, lifts and trails open.
 * Snow Summit, Bear Mountain and Snow Valley are one company (Big Bear Mountain Resort, part of
 * Alterra) and share one feed, the same one behind the report on the resort's website.
 *
 * The feed's address is not documented for outsiders, so this finds it: first from SNOW_FEED_URL
 * if that is set, then by looking for it on the resort's site. Every step is reported on the
 * status page, with any key removed.
 */
export interface Mountain {
  name: string;
  /** Inches of snow on the runs, at the area the resort leads with. */
  baseIn: number | null;
  new24In: number | null;
  liftsOpen: number | null;
  lifts: number | null;
  trailsOpen: number | null;
  trails: number | null;
}

export interface SnowReport {
  ok: boolean;
  mountains: Mountain[];
  /** As the resort gives it, when it does. */
  updated: string;
  /** What each step did, for the status page. Never contains a key. */
  steps: string[];
}

export const RESORT_SITE = 'https://www.bigbearmountainresort.com';
/** Where a visitor is sent for the full report. */
export const RESORT_REPORT_URL = `${RESORT_SITE}/`;
const UA = { 'User-Agent': 'LiveBigBear/0.9 (livebigbear.com)' };
const WANTED = ['Snow Summit', 'Bear Mountain', 'Snow Valley'];

/** A figure from the feed. "--", "" and other non-numbers mean "not reported", not zero. */
export function figure(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || !/\d/.test(v)) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

const hide = (url: string) => url.replace(/(token|key|secret)=[^&]+/gi, '$1=(hidden)');

/** Every object in a feed answer that carries a snow report, however deeply it is nested. */
function reportHolders(node: unknown, found: Record<string, any>[] = [], depth = 0): Record<string, any>[] {
  if (!node || typeof node !== 'object' || depth > 6) return found;
  if (Array.isArray(node)) {
    for (const x of node) reportHolders(x, found, depth + 1);
    return found;
  }
  const o = node as Record<string, any>;
  if (o.SnowReport && typeof o.SnowReport === 'object') found.push(o);
  for (const [k, v] of Object.entries(o)) if (k !== 'SnowReport' && v && typeof v === 'object') reportHolders(v, found, depth + 1);
  return found;
}

/** Turns the feed's answer into the few figures shown. Kept separate so it can be tested. */
export function parseFeed(json: unknown): { mountains: Mountain[]; updated: string } {
  const mountains: Mountain[] = [];
  let updated = '';
  for (const h of reportHolders(json)) {
    const r = h.SnowReport;
    const areas = [r.BaseArea, r.MidMountainArea, r.SummitArea].filter((a) => a && typeof a === 'object');
    // The resort names the area it leads with; otherwise use the first one that has a depth.
    const lead = { base: r.BaseArea, mid: r.MidMountainArea, summit: r.SummitArea }[String(r.PreferredBaseReporting ?? '').toLowerCase()] as Record<string, any> | undefined;
    const pick = [lead, ...areas].find((a) => a && figure(a.BaseIn) !== null) ?? lead ?? areas[0] ?? {};
    const name = String(h.Name ?? h.MountainAreaName ?? h.ResortName ?? '').trim();
    if (!name) continue;
    mountains.push({
      name,
      baseIn: figure(pick.BaseIn),
      new24In: figure(pick.Last24HoursIn),
      liftsOpen: figure(r.TotalOpenLifts),
      lifts: figure(r.TotalLifts),
      trailsOpen: figure(r.TotalOpenTrails),
      trails: figure(r.TotalTrails),
    });
    updated ||= String(r.LastUpdate ?? h.LastUpdate ?? '');
  }
  // The three local mountains first, in a fixed order; anything else the feed lists is dropped.
  const local: Mountain[] = [];
  for (const w of WANTED) {
    const m = mountains.find((x) => x.name.toLowerCase().includes(w.toLowerCase()));
    if (m) local.push({ ...m, name: w });
  }
  return { mountains: local.length ? local : mountains.slice(0, 3), updated };
}

/** Feed and settings addresses mentioned anywhere in a page's source. */
export function findFeedUrls(html: string): { feeds: string[]; settings: string[] } {
  const clean = html.replace(/\\u0026/g, '&').replace(/&amp;/g, '&').replace(/\\\//g, '/');
  const grab = (re: RegExp) => [...new Set([...clean.matchAll(re)].map((m) => (m[0].startsWith('//') ? `https:${m[0]}` : m[0])))];
  return {
    feeds: grab(/(?:https?:)?\/\/(?:www\.)?mtnpowder\.com\/feed[^"'\s<>\\)]*/gi),
    settings: grab(/(?:https?:)?\/\/v4\.mtnfeed\.com\/[^"'\s<>\\)]*\.json/gi),
  };
}

/** A widget settings file names the resort ids and the widget's key. This finds both without knowing the exact layout. */
export function readSettings(json: unknown): { ids: number[]; key: string } {
  const ids = new Set<number>();
  let key = '';
  const walk = (node: unknown, name: string, depth: number) => {
    if (depth > 6 || node == null) return;
    if (Array.isArray(node)) return node.forEach((x) => walk(x, name, depth + 1));
    if (typeof node === 'object') return Object.entries(node as object).forEach(([k, v]) => walk(v, k, depth + 1));
    if (/resort.?ids?$/i.test(name) && figure(node) !== null) ids.add(Number(figure(node)));
    if (!key && typeof node === 'string' && /(bearer|token|api.?key|widget.?key)/i.test(name) && node.length >= 8) key = node;
  };
  walk(json, '', 0);
  return { ids: [...ids], key };
}

async function get(url: string, steps: string[], label: string): Promise<{ text: string; json: unknown } | null> {
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(7000), next: { revalidate: 1800 } });
    const text = await res.text();
    steps.push(`${label}: ${hide(url)} answered ${res.status}, ${text.length} characters`);
    if (!res.ok) return null;
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // A web page, not data.
    }
    return { text, json };
  } catch (e) {
    steps.push(`${label}: ${hide(url)} failed (${e instanceof Error ? e.message : 'error'})`);
    return null;
  }
}

const SETTINGS_GUESSES = ['big-bear-mountain-resort', 'big-bear', 'bigbear', 'bbmr', 'snow-summit'].map((p) => `https://v4.mtnfeed.com/resorts/${p}.json`);
const PAGE_GUESSES = [`${RESORT_SITE}/`, `${RESORT_SITE}/mountain-information`, `${RESORT_SITE}/winter/mountain-information/mountain-report`];

async function tryFeed(url: string, steps: string[]): Promise<SnowReport | null> {
  const got = await get(url, steps, 'Feed');
  if (!got?.json) return null;
  const parsed = parseFeed(got.json);
  const top = got.json && typeof got.json === 'object' ? Object.keys(got.json as object).slice(0, 12).join(', ') : typeof got.json;
  steps.push(`Feed layout: ${Array.isArray(got.json) ? `a list of ${got.json.length}` : `fields ${top}`}. Mountains read: ${parsed.mountains.map((m) => `${m.name} base ${m.baseIn ?? '?'} in, new ${m.new24In ?? '?'} in, lifts ${m.liftsOpen ?? '?'}/${m.lifts ?? '?'}`).join('; ') || 'none'}`);
  return parsed.mountains.length ? { ok: true, mountains: parsed.mountains, updated: parsed.updated, steps } : null;
}

export async function getSnowReport(): Promise<SnowReport> {
  const steps: string[] = [];
  const fail = (): SnowReport => ({ ok: false, mountains: [], updated: '', steps });
  if (process.env.SNOW_REPORT === 'off') {
    steps.push('Switched off (SNOW_REPORT=off).');
    return fail();
  }
  try {
    // 1. An address set by hand always wins.
    const fixed = (process.env.SNOW_FEED_URL ?? '').trim();
    if (fixed) return (await tryFeed(fixed, steps)) ?? fail();

    // 2. Look for the feed on the resort's own pages, and try the likely settings files, all at once.
    const [pages, settings] = await Promise.all([
      Promise.all(PAGE_GUESSES.map((u) => get(u, steps, 'Resort page'))),
      Promise.all(SETTINGS_GUESSES.map((u) => get(u, steps, 'Settings guess'))),
    ]);
    const found = pages.filter(Boolean).map((p) => findFeedUrls(p!.text));
    const feeds = [...new Set(found.flatMap((f) => f.feeds))];
    const moreSettings = [...new Set(found.flatMap((f) => f.settings))];
    steps.push(`Found on the resort's pages: ${feeds.length} feed address(es), ${moreSettings.length} settings file(s)`);

    for (const f of feeds.slice(0, 3)) {
      const out = await tryFeed(f, steps);
      if (out) return out;
    }
    const extra = await Promise.all(moreSettings.slice(0, 3).map((u) => get(u, steps, 'Settings file')));
    for (const s of [...extra, ...settings]) {
      if (!s?.json) continue;
      const { ids, key } = readSettings(s.json);
      steps.push(`Settings read: fields ${Object.keys(s.json as object).slice(0, 12).join(', ')}; resort ids ${ids.join(', ') || 'none'}; key ${key ? 'found' : 'not found'}`);
      if (!ids.length) continue;
      const q = [key && `bearer_token=${encodeURIComponent(key)}`, ...ids.map((id) => `resortId%5B%5D=${id}`)].filter(Boolean).join('&');
      const out = await tryFeed(`https://mtnpowder.com/feed/v3.json?${q}`, steps);
      if (out) return out;
    }
    return fail();
  } catch (e) {
    steps.push(`Stopped: ${e instanceof Error ? e.message : 'error'}`);
    return fail();
  }
}

/** One short line for the header, led by the mountain with the deepest base. */
export function snowLine(report: SnowReport): string {
  const best = report.mountains.filter((m) => m.baseIn !== null).sort((a, b) => (b.baseIn ?? 0) - (a.baseIn ?? 0))[0];
  if (!best) return '';
  return `${best.name}: ${best.baseIn} in on the runs${best.new24In ? `, ${best.new24In} in new` : ''}`;
}

/** Sample figures for the storm preview (?demo=storm). Not real. */
export const STORM_RUNS: SnowReport = {
  ok: true,
  updated: 'sample',
  steps: [],
  mountains: [
    { name: 'Snow Summit', baseIn: 24, new24In: 6, liftsOpen: 8, lifts: 11, trailsOpen: 20, trails: 31 },
    { name: 'Bear Mountain', baseIn: 30, new24In: 7, liftsOpen: 5, lifts: 7, trailsOpen: 18, trails: 26 },
    { name: 'Snow Valley', baseIn: 18, new24In: 5, liftsOpen: 3, lifts: 6, trailsOpen: 10, trails: 30 },
  ],
};
