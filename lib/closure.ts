import type { Incident, IncidentData } from './chp';
import { LABEL, verdict, type Level, type Verdict } from './status';

/**
 * Closure mode: when a road into the valley is closed, the home page says so first, says who
 * reports it, and names the ways up that are not closed.
 *
 * A road counts as closed here when either source says so:
 *  - Caltrans reports it closed (chain control feed), or
 *  - CHP reports every lane blocked on it (a crash, a slide), which Caltrans' feed does not show.
 * Lanes blocked, roadwork and anything on a ramp never count as a closure.
 */
export interface Road {
  id: string;
  name: string;
  level: Level;
  /** "since 4:12 PM on Jan 15", from Caltrans, or "". */
  since?: string;
}

export interface Closure {
  id: string;
  name: string;
  by: 'caltrans' | 'chp';
  /** One plain sentence saying who reports it and why. */
  line: string;
}

export interface Approach {
  via: string;
  legs: string[];
}

type Chp = Pick<IncidentData, 'ok' | 'incidents'>;

/** A CHP log that shuts the whole road: every lane, on the highway itself, and not roadwork. */
const shuts = (i: Incident) => i.impact === 'closed' && i.kind !== 'roadwork' && i.route !== 'valley';

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Every road that is closed, Caltrans closures first, each named once. */
export function closuresOf(roads: Road[], chp: Chp): Closure[] {
  const out: Closure[] = [];
  for (const r of roads) {
    if (r.level === 'closed') {
      out.push({ id: r.id, name: r.name, by: 'caltrans', line: `Caltrans reports ${r.name} closed${r.since ? `, since ${r.since}` : ''}.` });
      continue;
    }
    const log = chp.ok ? chp.incidents.find((i) => i.route === r.id && shuts(i)) : undefined;
    if (log) {
      const what = log.kind === 'closure' ? 'a closure' : `every lane blocked by a ${lower(log.title.split(',')[0])}`;
      out.push({ id: r.id, name: r.name, by: 'chp', line: `CHP reports ${what} on ${log.where}${log.time ? `, reported ${log.time}` : ''}.` });
    }
  }
  return out;
}

/** The roads as the one-line answer should count them: a road CHP reports fully blocked counts as closed. */
export function effectiveRoads<T extends Road>(roads: T[], chp: Chp): T[] {
  const shut = new Set(closuresOf(roads, chp).map((c) => c.id));
  return roads.map((r) => (shut.has(r.id) ? { ...r, level: 'closed' as Level } : r));
}

/** The one-line answer, from chain control and CHP together. */
export function roadAnswer(roads: Road[], chp: Chp, approaches: Approach[]): Verdict {
  const v = verdict(effectiveRoads(roads, chp), approaches);
  if (!chp.ok) return v;
  const closed = new Set(closuresOf(roads, chp).map((c) => c.id));
  // Lanes blocked on a road that is not closed: worth a mention, never the headline.
  const blocked = roads.filter((r) => !closed.has(r.id) && chp.incidents.some((i) => i.route === r.id && i.impact === 'blocking' && i.kind !== 'roadwork'));
  if (blocked.length === 0) return v;
  return { ...v, detail: `${v.detail} CHP reports lanes blocked on ${listOf(blocked.map((r) => r.name))}.` };
}

export const listOf = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export interface Banner {
  title: string;
  lines: string[];
  /** What is still possible, or that nothing is. */
  ways: string;
  /** Road ids named in the title, for links. */
  roads: { id: string; name: string }[];
}

/** The closure banner, or null when no road is closed. */
export function closureBanner(roads: Road[], chp: Chp, approaches: Approach[]): Banner | null {
  const closed = closuresOf(roads, chp);
  if (closed.length === 0) return null;
  const now = effectiveRoads(roads, chp);
  const levelOf = new Map(now.map((r) => [r.id, r.level]));
  const usable = approaches
    .map((a) => ({ via: a.via, levels: a.legs.map((id) => levelOf.get(id) ?? 'unknown') }))
    // A way up with a closed leg is out. One with a leg we have no data for is not offered either.
    .filter((a) => !a.levels.includes('closed') && !a.levels.includes('unknown'))
    .map((a) => {
      const chains = a.levels.filter((l) => l !== 'open');
      // "r1" < "r2" < "r3" in plain sorting, so the last one is the strictest.
      return `${a.via} (${chains.length ? LABEL[[...chains].sort()[chains.length - 1]] : 'no chain control'})`;
    });
  const allCaltrans = closed.every((c) => c.by === 'caltrans');
  const names = listOf(closed.map((c) => c.name));
  const title = closed.length === 1 ? `${names} is ${closed[0].by === 'caltrans' ? 'closed' : 'blocked'}` : `${names} are ${allCaltrans ? 'closed' : 'closed or blocked'}`;
  const ways = usable.length ? `Not closed right now: ${usable.join('; ')}.` : 'No way into the valley is reported clear of closures right now. Check with Caltrans before you drive.';
  return { title, lines: closed.map((c) => c.line), ways, roads: closed.map((c) => ({ id: c.id, name: c.name })) };
}
