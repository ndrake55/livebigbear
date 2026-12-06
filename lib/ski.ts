import type { Period } from './weather';
import type { Snowpack } from './snowpack';

const ZONE = 'America/Los_Angeles';
/** The resorts' own snow report page, where their run depths, lifts and trails are. */
export const RESORT_REPORT_URL = 'https://www.bigbearmountainresort.com/mountain-information';

/** The local ski season, give or take: mid November to mid April, by the calendar in Big Bear. */
export function isSkiSeason(now: Date): boolean {
  const [m, d] = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, month: 'numeric', day: 'numeric' }).format(now).split('/').map(Number);
  return m === 12 || m <= 3 || (m === 11 && d >= 15) || (m === 4 && d <= 15);
}

/** True when there is any natural snow worth mentioning at any spot. */
export const hasSnow = (pack: Snowpack) => pack.ok && pack.spots.some((s) => (s.inches ?? 0) >= 0.1);

/** Snow figures are shown in season, and out of season only when there is actually snow. */
export const showSnow = (pack: Snowpack, now: Date) => pack.ok && (isSkiSeason(now) || hasSnow(pack));

export interface Snowmaking {
  label: 'Good' | 'Marginal' | 'Too warm';
  /** today-good / today-fair / today-info style names, reused for the tag colour. */
  rating: 'good' | 'fair' | 'info';
  detail: string;
}

/**
 * Whether the coming night is cold enough for the resorts to make snow. Snow guns need it to be
 * at or below roughly 28°F, colder when the air is humid, so this is a rule of thumb from the
 * forecast low, not a statement of what the resorts will do.
 */
export function snowmaking(periods: Period[]): Snowmaking | null {
  const night = periods.slice(0, 3).find((p) => !p.isDaytime && p.temperature !== null);
  if (!night || night.temperature === null) return null;
  const low = night.temperature;
  const when = night.name.toLowerCase();
  if (low <= 27) return { label: 'Good', rating: 'good', detail: `Low of ${low}° ${when}, cold enough to make snow` };
  if (low <= 31) return { label: 'Marginal', rating: 'fair', detail: `Low of ${low}° ${when}, borderline for making snow` };
  return { label: 'Too warm', rating: 'info', detail: `Low of ${low}° ${when}, too warm to make snow` };
}
