import type { RouteSummary } from './caltrans';
import type { Incident, IncidentData } from './chp';
import { effectiveRoads, roadAnswer, type Approach } from './closure';
import { SITE } from './site';
import { isChains, type Level } from './status';
import type { WeatherAlert } from './weather';

/**
 * The public data feed at /now.json: the site's current answer as plain data, for AI assistants,
 * other websites and anyone's own tools. It carries what the public agencies publish (Caltrans
 * road status and chain control, CHP incidents, Weather Service alerts) and the site's one-line
 * answer. Drive times are left out on purpose: they are licensed from TomTom for showing on this
 * site, not for handing on as data. The feed says so and links to the page that shows them.
 *
 * The field names and the version number are the same as Live Cajon Pass's feed, so one reader
 * works for both sites. Add fields freely; never rename or remove one without a new version on
 * both sites, because others may be reading it.
 */
export const FEED_VERSION = 1;

const STATUS: Record<Level, string> = { open: 'open', r1: 'chains-r1', r2: 'chains-r2', r3: 'chains-r3', closed: 'closed', unknown: 'unknown' };
const STATUS_WORDS: Record<Level, string> = {
  open: 'Open, no chain control',
  r1: 'Open with R1 chain control',
  r2: 'Open with R2 chain control',
  r3: 'Open with R3 chain control',
  closed: 'Closed',
  unknown: 'Not reported',
};

export interface Feed {
  version: number;
  site: string;
  about: string;
  generatedAt: string;
  summary: { status: 'open' | 'closed' | 'chains' | 'incident' | 'unknown'; headline: string; detail: string; page: string };
  roads: { id: string; name: string; status: string; statusText: string; detail: string; since: string; page: string }[];
  incidents: { ok: boolean; asOf: string; keptFrom?: string; note?: string; source: string; list: { id: string; road: string; type: string; title: string; where: string; direction: string; startedAt: string; lanes: 'all-blocked' | 'blocked' | 'not-blocked'; plain: string }[] };
  weatherAlerts: { event: string; headline: string; ends: string; source: string }[];
  driveTime: { included: false; why: string; page: string };
  sources: { roads: { name: string; asOf: string; ok: boolean }; page: string };
  use: string;
}

const lanes = (i: Incident): 'all-blocked' | 'blocked' | 'not-blocked' => (i.impact === 'closed' ? 'all-blocked' : i.impact === 'blocking' ? 'blocked' : 'not-blocked');

type Snap = { ok: boolean; fetchedAt: string; routes: Pick<RouteSummary, 'def' | 'level' | 'description' | 'since'>[] };
type Chp = Pick<IncidentData, 'ok' | 'incidents' | 'fetchedAt' | 'keptFrom' | 'off'>;

/**
 * The summary's one word. There are five roads here, so the worst one decides:
 * "closed" when any road in is closed (by Caltrans, or every lane blocked per CHP), "chains" when
 * chain control is in effect on any road, "incident" when CHP reports lanes blocked and neither
 * of those, "unknown" when Caltrans is not answering. The headline says how many roads.
 */
export function summaryStatus(levels: Level[], lanesBlocked: boolean): Feed['summary']['status'] {
  if (levels.every((l) => l === 'unknown')) return 'unknown';
  if (levels.includes('closed')) return 'closed';
  if (levels.some(isChains)) return 'chains';
  return lanesBlocked ? 'incident' : 'open';
}

/** Builds the feed from what the pages already show. Pure, so the shape can be tested. */
export function buildFeed(snap: Snap, chp: Chp, alerts: WeatherAlert[], approaches: Approach[], at = new Date()): Feed {
  // With CHP switched off or not answering, the answer is worked out from Caltrans alone, as on the pages.
  const seen = { ok: chp.ok && !chp.off, incidents: chp.ok && !chp.off ? chp.incidents : [] };
  const roads = snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: snap.ok ? r.level : ('unknown' as Level), since: r.since }));
  const now = effectiveRoads(roads, seen);
  const answer = roadAnswer(roads, seen, approaches);
  const lanesBlocked = seen.incidents.some((i) => i.impact !== 'info' && i.kind !== 'roadwork' && i.route !== 'valley');
  return {
    version: FEED_VERSION,
    site: SITE,
    about: 'Live conditions for the roads into the Big Bear Valley in Southern California: Hwy 330, Hwy 18 and Hwy 38. Independent: not run by Caltrans, the CHP or any government agency.',
    generatedAt: at.toISOString(),
    summary: { status: summaryStatus(now.map((r) => r.level), lanesBlocked), headline: answer.headline, detail: answer.detail, page: `${SITE}/` },
    roads: snap.routes.map((r, i) => ({
      id: r.def.id,
      name: r.def.name,
      status: STATUS[now[i].level],
      statusText: STATUS_WORDS[now[i].level],
      // Caltrans's own words. When the road counts as closed only because CHP reports every lane blocked, say so.
      detail: now[i].level === 'closed' && r.level !== 'closed' ? 'CHP reports every lane blocked. See incidents.' : snap.ok ? r.description : '',
      since: snap.ok ? r.since : '',
      page: `${SITE}/roads/${r.def.id}`,
    })),
    incidents: {
      ok: seen.ok,
      asOf: chp.keptFrom ?? chp.fetchedAt,
      ...(seen.ok && chp.keptFrom ? { keptFrom: chp.keptFrom, note: 'CHP is not answering. This is the list it last gave, shown for up to ten minutes.' } : {}),
      ...(!seen.ok ? { note: 'CHP crash reports are not available right now. An empty list here does not mean there are no crashes.' } : {}),
      source: 'California Highway Patrol incident log',
      list: seen.incidents.map((i) => ({ id: i.id, road: i.route, type: i.kind, title: i.title, where: i.where, direction: i.direction, startedAt: i.at, lanes: lanes(i), plain: i.plain ?? '' })),
    },
    weatherAlerts: alerts.map((a) => ({ event: a.event, headline: a.headline, ends: '', source: 'National Weather Service' })),
    driveTime: { included: false, why: 'Live drive times come from TomTom and are shown on the site only.', page: `${SITE}/` },
    sources: { roads: { name: 'Caltrans', asOf: snap.fetchedAt, ok: snap.ok }, page: `${SITE}/sources` },
    use: 'Free to read and quote with a link to livebigbear.com. Refreshed about once a minute. Conditions can change faster than the sources report them: always follow posted signs and officers.',
  };
}
