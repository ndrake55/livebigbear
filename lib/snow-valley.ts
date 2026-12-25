import { HEADLINE, isChains, LABEL, SEVERITY, worst, type Level } from './status';

/**
 * Snow Valley sits on the Hwy 18 front side, about five miles east of Running Springs. It is
 * outside the Big Bear Valley, but people search for its road conditions and the answer comes
 * from roads this app already watches.
 */
export const SNOW_VALLEY_ROADS = ['330', '18-crestline', '18-front'] as const;

/** Complete ways to drive there. Every one ends on the Hwy 18 front side. */
export const SNOW_VALLEY_WAYS: { via: string; from: string; legs: string[] }[] = [
  { via: 'Hwy 330 from Highland, then Hwy 18', from: 'From Highland and the 210', legs: ['330', '18-front'] },
  { via: 'Hwy 18 through Crestline', from: 'From San Bernardino', legs: ['18-crestline', '18-front'] },
  { via: 'Hwy 18 from Big Bear Lake', from: 'From Big Bear', legs: ['18-front'] },
];

export interface WayStatus {
  via: string;
  from: string;
  level: Level;
}

/** Each way with the worst status along it. A way with a road nobody reported on is "unknown". */
export function snowValleyWays(roads: { id: string; level: Level }[]): WayStatus[] {
  const levelOf = new Map(roads.map((r) => [r.id, r.level]));
  return SNOW_VALLEY_WAYS.map((w) => {
    const levels = w.legs.map((id) => levelOf.get(id) ?? 'unknown');
    return { via: w.via, from: w.from, level: levels.includes('unknown') ? 'unknown' : worst(levels) };
  });
}

/**
 * The one-line answer for the drive to Snow Valley. Never says a road is open unless every
 * road on that way was reported on.
 */
export function snowValleyAnswer(roads: { id: string; level: Level }[]): { level: Level; headline: string; detail: string } {
  const ways = snowValleyWays(roads).filter((w) => w.from !== 'From Big Bear');
  const known = ways.filter((w) => w.level !== 'unknown');
  if (known.length === 0) {
    return { level: 'unknown', headline: 'Road status unavailable', detail: 'Caltrans is not reporting on the roads to Snow Valley right now. Check with Caltrans before you drive.' };
  }
  const best = known.reduce((a, b) => (SEVERITY[b.level] < SEVERITY[a.level] ? b : a));
  const all = known.length === ways.length;
  if (best.level === 'open') {
    const clear = known.every((w) => w.level === 'open');
    return {
      level: 'open',
      headline: clear && all ? 'No chain controls on the way to Snow Valley' : 'One way up has no chain controls',
      detail: clear && all ? 'No chain controls on Hwy 330, Hwy 18 through Crestline or Hwy 18 past Running Springs. In winter, carry chains anyway.' : `Clear way up right now: ${best.via}.`,
    };
  }
  if (best.level === 'closed') {
    return { level: 'closed', headline: 'The roads to Snow Valley are reported closed', detail: all ? 'Both ways up from the valley floor are reported closed.' : 'The roads Caltrans is reporting on are closed.' };
  }
  return {
    level: best.level,
    headline: `${HEADLINE[best.level]} to reach Snow Valley`,
    detail: isChains(best.level) ? `Lightest restriction: ${best.via} (${LABEL[best.level]}). The chain control may start before or after Snow Valley, so check the points below.` : '',
  };
}
