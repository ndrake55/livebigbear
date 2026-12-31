import { ROUTES } from './routes';

/** What one subscriber has asked for. Anything missing falls back to "everything". */
export interface Prefs {
  /** Road ids to hear about. Empty means every road. */
  roads: string[];
  /** Days of the week to be emailed, 0 Sunday to 6 Saturday. Empty means every day. */
  days: number[];
  /** The morning summary on days with chains or closures. */
  morning: boolean;
  /** The hour, Pacific time, the morning summary should arrive: 5, 6, 7 or 8. */
  morningHour: number;
  /** An alert when a road closes during the day. */
  closures: boolean;
  /** Email when at least this many inches of snow are forecast in 24 hours. 0 means never. */
  snow: number;
  /** Email when the weather service issues a winter storm, wind or flood warning. */
  warnings: boolean;
  /** Text plan: which road events to text about. */
  textClosed: boolean;
  textReopened: boolean;
  textChainsOn: boolean;
  textChainsOff: boolean;
  /** Text plan: a short morning summary by text as well. */
  textMorning: boolean;
  /** Text plan: how small a crash to text about. "full" is every lane blocked only, and is where everyone starts. */
  textCrash: CrashLevel;
  /** Text plan: text when a drive up or down the hill is this many minutes slower than usual. 0 is never. Everyone starts at 60. */
  textBackup: BackupLevel;
  /** Text plan: no texts from this hour until quietTo, Pacific time. Equal hours means no quiet time. */
  quietFrom: number;
  quietTo: number;
  /** Text plan: the most texts in one day. */
  textCap: number;
  /** No emails until this date (yyyy-mm-dd, Pacific), or "" for not paused. */
  pauseUntil: string;
}

/** How much to hear about crashes by text: every lane blocked only, any lane blocked, or every crash on the highways. */
export type CrashLevel = 'full' | 'lanes' | 'all';
export const CRASH_LEVELS: { key: CrashLevel; name: string; blurb: string }[] = [
  { key: 'full', name: 'Only when every lane is blocked', blurb: 'The fewest texts. This is where everyone starts.' },
  { key: 'lanes', name: 'When any lane is blocked', blurb: 'Crashes and hazards that block part of a highway.' },
  { key: 'all', name: 'Every crash on the highways', blurb: 'Even when no lane is reported blocked. The most texts.' },
];

/** How slow a drive has to be, in minutes over its usual time, before a backup text. 0 turns them off. */
export type BackupLevel = 0 | 15 | 30 | 60;
export const BACKUP_LEVELS: { key: BackupLevel; name: string }[] = [
  { key: 60, name: 'An hour or more slower than usual' },
  { key: 30, name: '30 minutes or more slower than usual' },
  { key: 15, name: '15 minutes or more slower than usual' },
  { key: 0, name: 'Never' },
];

/** The snow amounts people can choose between, in inches. */
export const SNOW_STEPS = [3, 6, 12];

/** The hours people can choose for their morning summary, Pacific time. */
export const MORNING_HOURS = [5, 6, 7, 8];

export const DEFAULT_PREFS: Prefs = { roads: [], days: [], morning: true, morningHour: 6, closures: true, snow: 6, warnings: true,
  textClosed: true, textReopened: true, textChainsOn: true, textChainsOff: true, textMorning: true, textCrash: 'full', textBackup: 60, quietFrom: 21, quietTo: 6, textCap: 10,
  pauseUntil: '' };

/** The daily text limits people can choose between. */
export const TEXT_CAPS = [3, 5, 10];

const ROAD_IDS = ROUTES.map((r) => r.id);
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const flag = (v: unknown) => (v === undefined ? true : v === true || v === 'true' || v === 'on');
const hourOr = (v: unknown, fallback: number) => (v !== undefined && v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : fallback);

/** Reads stored or submitted settings, keeping only values we understand. */
export function normalizePrefs(raw: unknown): Prefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const roads = Array.isArray(r.roads) ? ROAD_IDS.filter((id) => (r.roads as unknown[]).includes(id)) : [];
  const days = Array.isArray(r.days) ? [0, 1, 2, 3, 4, 5, 6].filter((d) => (r.days as unknown[]).map(Number).includes(d)) : [];
  const pause = typeof r.pauseUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.pauseUntil) ? r.pauseUntil : '';
  return {
    // Every road, or every day, is stored as "no restriction".
    roads: roads.length === ROAD_IDS.length ? [] : roads,
    days: days.length === 7 ? [] : days,
    morning: r.morning === undefined ? true : r.morning === true || r.morning === 'true' || r.morning === 'on',
    morningHour: MORNING_HOURS.includes(Number(r.morningHour)) ? Number(r.morningHour) : DEFAULT_PREFS.morningHour,
    closures: r.closures === undefined ? true : r.closures === true || r.closures === 'true' || r.closures === 'on',
    snow: r.snow === undefined ? DEFAULT_PREFS.snow : [0, ...SNOW_STEPS].includes(Number(r.snow)) ? Number(r.snow) : DEFAULT_PREFS.snow,
    warnings: r.warnings === undefined ? true : r.warnings === true || r.warnings === 'true' || r.warnings === 'on',
    textClosed: flag(r.textClosed),
    textReopened: flag(r.textReopened),
    textChainsOn: flag(r.textChainsOn),
    textChainsOff: flag(r.textChainsOff),
    textMorning: flag(r.textMorning),
    textCrash: r.textCrash === 'lanes' || r.textCrash === 'all' ? r.textCrash : 'full',
    // Kept exactly when it is one of the four choices (a saved 0 means they turned it off). Anything else is the starting 60.
    textBackup: ([0, 15, 30, 60] as const).find((n) => String(n) === String(r.textBackup)) ?? 60,
    quietFrom: hourOr(r.quietFrom, DEFAULT_PREFS.quietFrom),
    quietTo: hourOr(r.quietTo, DEFAULT_PREFS.quietTo),
    textCap: TEXT_CAPS.includes(Number(r.textCap)) ? Number(r.textCap) : DEFAULT_PREFS.textCap,
    pauseUntil: pause,
  };
}

/** One-tap starting points. People can adjust anything afterwards. */
export const PRESETS: { key: string; name: string; blurb: string; prefs: Prefs }[] = [
  { key: 'closures', name: 'Just closures', blurb: 'Only when a road shuts.', prefs: { ...DEFAULT_PREFS, morning: false, snow: 0, warnings: false } },
  { key: 'weekend', name: 'Driving up for the weekend', blurb: 'Everything, Thursday through Sunday.', prefs: { ...DEFAULT_PREFS, days: [0, 4, 5, 6] } },
  { key: 'local', name: 'I live here', blurb: 'Everything, every day.', prefs: { ...DEFAULT_PREFS } },
];

/**
 * Should this subscriber get this email today? `affected` is the ids of the roads the email
 * is about: roads with chains or closures for the morning summary, newly closed roads for an alert.
 * `today` is the Pacific date (yyyy-mm-dd), `weekday` the Pacific day of the week, and `hour`
 * the Pacific hour a morning summary is going out.
 */
export function wants(prefs: Prefs, kind: 'morning' | 'closure', affected: string[], today: string, weekday: number, hour?: number): boolean {
  if (prefs.pauseUntil && today < prefs.pauseUntil) return false;
  if (prefs.days.length > 0 && !prefs.days.includes(weekday)) return false;
  if (kind === 'morning' ? !prefs.morning : !prefs.closures) return false;
  // The morning summary goes out hour by hour, to the people who chose that hour.
  if (kind === 'morning' && hour !== undefined && prefs.morningHour !== hour) return false;
  if (prefs.roads.length === 0) return true;
  return affected.some((id) => prefs.roads.includes(id));
}

/**
 * Should this subscriber get a weather email today? For snow, `bucket` is the amount just
 * reached (3, 6 or 12 inches); people are emailed when the forecast reaches the amount they chose.
 */
export function wantsWeather(prefs: Prefs, kind: 'snow' | 'warning', bucket: number, today: string, weekday: number): boolean {
  if (prefs.pauseUntil && today < prefs.pauseUntil) return false;
  if (prefs.days.length > 0 && !prefs.days.includes(weekday)) return false;
  return kind === 'snow' ? prefs.snow > 0 && prefs.snow === bucket : prefs.warnings;
}

/** A one-line summary of the settings, for the page and for tests. */
export function describePrefs(p: Prefs): string {
  const roads = p.roads.length === 0 ? 'all roads' : ROUTES.filter((r) => p.roads.includes(r.id)).map((r) => r.name).join(', ');
  const days = p.days.length === 0 ? 'every day' : p.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ');
  const road = [p.morning && `${p.morningHour} AM summary`, p.closures && 'closure alerts'].filter(Boolean).join(' and ');
  const weather = [p.snow > 0 && `snow forecasts of ${p.snow} inches or more`, p.warnings && 'weather warnings'].filter(Boolean).join(' and ');
  const what = [road && `${road} for ${roads}`, weather].filter(Boolean).join(', plus ') || 'nothing';
  return `${what}, ${days}${p.pauseUntil ? `, paused until ${p.pauseUntil}` : ''}`;
}

/** Is this hour inside the person's quiet time? Quiet time may run past midnight. */
export function isQuiet(prefs: Prefs, hour: number): boolean {
  const { quietFrom: a, quietTo: b } = prefs;
  if (a === b) return false;
  return a < b ? hour >= a && hour < b : hour >= a || hour < b;
}

/** Should this person be texted about this road event right now? */
export function wantsText(prefs: Prefs, event: 'closed' | 'reopened' | 'chainsOn' | 'chainsOff', roadId: string, today: string, weekday: number, hour: number): boolean {
  if (prefs.pauseUntil && today < prefs.pauseUntil) return false;
  if (prefs.days.length > 0 && !prefs.days.includes(weekday)) return false;
  if (isQuiet(prefs, hour)) return false;
  if (prefs.roads.length > 0 && !prefs.roads.includes(roadId)) return false;
  return { closed: prefs.textClosed, reopened: prefs.textReopened, chainsOn: prefs.textChainsOn, chainsOff: prefs.textChainsOff }[event];
}

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
