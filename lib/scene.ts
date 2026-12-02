/** What the sky is doing, in the few kinds the header artwork can draw. */
export type Sky = 'clear' | 'partly' | 'cloudy' | 'snow' | 'rain' | 'fog';
/** Where the sun is. Dawn and dusk are the 40 minutes either side of sunrise and sunset. */
export type Phase = 'night' | 'dawn' | 'day' | 'dusk';

export const SKIES: Sky[] = ['clear', 'partly', 'cloudy', 'snow', 'rain', 'fog'];
export const PHASES: Phase[] = ['night', 'dawn', 'day', 'dusk'];

/** Reads a weather phrase such as "Light Snow" or "Mostly Cloudy" into a kind of sky. */
export function skyFrom(text: string | null | undefined): Sky {
  const t = (text ?? '').toLowerCase();
  if (/snow|flurr|blizzard|sleet|wintry|ice pellets|freezing/.test(t)) return 'snow';
  if (/rain|shower|drizzle|thunder|storm/.test(t)) return 'rain';
  if (/fog|haze|smoke|mist/.test(t)) return 'fog';
  if (/partly|mostly sunny|mostly clear|few clouds|scattered/.test(t)) return 'partly';
  if (/cloud|overcast/.test(t)) return 'cloudy';
  return 'clear';
}

const EDGE_MS = 40 * 60_000;

export function phaseFrom(now: Date, sunrise: Date, sunset: Date): Phase {
  const t = now.getTime();
  if (Math.abs(t - sunrise.getTime()) <= EDGE_MS) return 'dawn';
  if (Math.abs(t - sunset.getTime()) <= EDGE_MS) return 'dusk';
  return t > sunrise.getTime() && t < sunset.getTime() ? 'day' : 'night';
}

export interface Palette {
  sky: string;
  far: string;
  near: string;
  trees: string;
  cloud: string;
}

/**
 * Colours for each time of day. Every sky is dark enough for white text on top of it, and an
 * overcast sky (cloud, snow, rain, fog) is a greyer version of the same hour.
 */
export function paletteFor(phase: Phase, sky: Sky): Palette {
  const grey = sky === 'cloudy' || sky === 'snow' || sky === 'rain' || sky === 'fog';
  if (phase === 'night') return { sky: '#0d1b2a', far: '#1a2f47', near: '#24405e', trees: '#0f2233', cloud: '#2c4159' };
  if (phase === 'day') {
    return grey
      ? { sky: '#44586b', far: '#596d81', near: '#4b6076', trees: '#293a4b', cloud: '#6a7d91' }
      : { sky: '#1f5590', far: '#3a73ad', near: '#2a6096', trees: '#143a61', cloud: '#5f8fc2' };
  }
  // Dawn and dusk share a palette; the low sun sits on opposite sides.
  return grey
    ? { sky: '#463f5c', far: '#5a5273', near: '#4a4363', trees: '#272238', cloud: '#6b6385' }
    : { sky: '#4a3763', far: '#6b4a78', near: '#523d6b', trees: '#261c3a', cloud: '#8a628c' };
}

/** A preview name such as "dusk-snow", for looking at one scene without waiting for the weather. */
export function parseScene(name: string | undefined): { phase: Phase; sky: Sky } | null {
  const [p, s] = (name ?? '').split('-');
  return PHASES.includes(p as Phase) && SKIES.includes(s as Sky) ? { phase: p as Phase, sky: s as Sky } : null;
}
