import { getIncidents } from './chp';
import { EXTRA_CAMERAS } from './cameras';
import { effectiveRoads, roadAnswer } from './closure';
import { COMMUNITIES } from './communities';
import { APPROACHES } from './routes';
import { isChains, LABEL, type Level } from './status';
import { loadSnapshot, pacificTime } from './view';
import { getWeather, hourAt, isFresh, tempNow } from './weather';

/**
 * Everything a guest road page shows, as plain data. The same data fills a host's real guest page
 * and the live preview on the hosts page, so the preview is never made-up: it is today's roads.
 */
export interface GuestRoad {
  id: string;
  name: string;
  sub: string;
  level: Level;
  label: string;
}

export interface GuestData {
  mood: 'open' | 'chains' | 'closed' | 'unknown';
  headline: string;
  detail: string;
  /** "8:36 AM", or '' when Caltrans did not answer. */
  checkedAt: string;
  roads: GuestRoad[];
  weather: { temp: number | null; text: string; forecast: boolean; place: string } | null;
  alerts: { event: string; headline: string }[];
  camera: { videoId: string; name: string } | null;
}

/** Real conditions only. This never reads the sample storm. */
export async function loadGuestData(community = 'Big Bear Lake', now = new Date()): Promise<GuestData> {
  const place = COMMUNITIES.find((c) => c.name === community) ?? COMMUNITIES[0];
  const [snap, chp, weather] = await Promise.all([loadSnapshot(undefined), getIncidents(undefined), getWeather(place)]);
  const roads = effectiveRoads(
    snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, sub: r.def.sub, level: r.level, since: r.since })),
    chp,
  );
  const v = roadAnswer(roads, chp, APPROACHES);
  const levels = roads.map((r) => r.level);
  const cam = EXTRA_CAMERAS.find((c) => c.id === 'veterans-park' && c.kind === 'youtube');
  const t = tempNow(weather, now);
  const obs = isFresh(weather.observation, now) ? weather.observation : null;
  return {
    mood: levels.includes('closed') ? 'closed' : levels.some(isChains) ? 'chains' : levels.every((l) => l === 'unknown') ? 'unknown' : 'open',
    headline: v.headline,
    detail: v.detail,
    checkedAt: snap.ok ? pacificTime(snap.fetchedAt) : '',
    roads: roads.map((r) => ({ id: r.id, name: r.name, sub: r.sub, level: r.level, label: LABEL[r.level] })),
    weather: weather.ok ? { temp: t.tempF, text: obs?.text || hourAt(weather.hourly, now)?.short || weather.periods[0]?.short || '', forecast: t.from === 'hourly', place: place.name } : null,
    alerts: weather.ok ? weather.alerts.slice(0, 2) : [],
    camera: cam ? { videoId: cam.src, name: cam.name } : null,
  };
}
