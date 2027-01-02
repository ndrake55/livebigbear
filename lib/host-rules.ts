/**
 * The rules for a cabin host's name, note, colour and page address, and what each tier and pass
 * costs. Safe to load in the browser: no database and no settings, so the hosts page can check a
 * name as it is typed with the same rules the server applies.
 */
export type HostTier = 'solo' | 'agency';
export type HostPass = 'winter' | 'summer' | 'yearly';

/** Guest texts included each month. The tiers differ by this, not by a cabin count. */
export const HOST_TEXTS_PER_MONTH: Record<HostTier, number> = { solo: 80, agency: 400 };
/** Guest texts a yearly plan may send during its 7-day free trial. */
export const HOST_TRIAL_TEXTS: Record<HostTier, number> = { solo: 20, agency: 100 };
export const HOST_TRIAL_DAYS = 7;

/** Prices in cents. Decided Dec 27, 2026. The charge itself is set at Stripe. */
export const HOST_PRICES: Record<HostTier, Record<HostPass, number>> = {
  solo: { winter: 4_900, summer: 3_900, yearly: 7_900 },
  agency: { winter: 17_900, summer: 14_900, yearly: 27_900 },
};
export const HOST_TIER_NAME: Record<HostTier, string> = { solo: 'Solo Host', agency: 'Cabin Rental Agency' };

/**
 * The one wording for what each size and the yearly plan include (Jan 1, 2027). Every page, email
 * and the Stripe payment page uses these, so they cannot drift apart. Cabins lead, because that is
 * how a host sizes themselves up. The cabin numbers are a guide: nothing counts cabins. The guest
 * texts are the real limit.
 */
export const HOST_CABINS: Record<HostTier, string> = { solo: 'For 1 to 3 cabins', agency: 'For 4 or more cabins' };
/** "For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included." */
export const hostSizeLine = (tier: HostTier) => `${HOST_CABINS[tier]}. Up to ${HOST_TEXTS_PER_MONTH[tier]} guest texts a month. Guest emails included.`;
const dollars = (cents: number) => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
/**
 * The yearly plan in one sentence. With the free trial it says what the trial holds and, so
 * nobody reads the trial's texts as the whole year, what follows it.
 */
export const hostYearlyLine = (tier: HostTier, trial = true) =>
  trial
    ? `${HOST_TRIAL_DAYS} days free, with up to ${HOST_TRIAL_TEXTS[tier]} guest texts during the trial. Then ${dollars(HOST_PRICES[tier].yearly)} a year, with up to ${HOST_TEXTS_PER_MONTH[tier]} guest texts a month. Cancel any time.`
    : `${dollars(HOST_PRICES[tier].yearly)} a year, with up to ${HOST_TEXTS_PER_MONTH[tier]} guest texts a month. Billed once a year until you cancel.`;
/** For the Stripe payment page, which has little room: the size, and the trial's texts when there is a trial. */
export const hostStripeLine = (tier: HostTier, pass: HostPass, trial: boolean) =>
  `${hostSizeLine(tier)}${pass === 'yearly' && trial ? ` The free trial includes up to ${HOST_TRIAL_TEXTS[tier]} guest texts.` : ''}`;
/** A season pass in one sentence. */
export const hostSeasonLine = (tier: HostTier) => `One payment. Up to ${HOST_TEXTS_PER_MONTH[tier]} guest texts a month. Does not renew.`;

/** The summer pass is built in but not sold until the summer side of the app exists. */
export const SUMMER_PASS_ON = false;

/**
 * Which passes the hosts page offers today. Winter is sold from mid-September to mid-March and
 * summer the rest of the year, so nobody buys a season with two weeks left. Yearly is always sold.
 */
export function passesOnSale(now: Date, summerOn = SUMMER_PASS_ON): HostPass[] {
  const [month, day] = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'numeric', day: 'numeric' }).format(now).split('/').map(Number);
  const md = month * 100 + day;
  const winter = md >= 915 || md < 315;
  if (winter) return ['winter', 'yearly'];
  return summerOn ? ['summer', 'yearly'] : ['yearly'];
}

/** Accent colours a host may pick. Each is dark enough for white text on top. */
export const HOST_COLORS: Record<string, { name: string; hex: string }> = {
  pine: { name: 'Pine', hex: '#1f6f4a' },
  lake: { name: 'Lake', hex: '#1d5fa8' },
  sunset: { name: 'Sunset', hex: '#a8481f' },
  slate: { name: 'Slate', hex: '#3b4a5a' },
  berry: { name: 'Berry', hex: '#8a2d5c' },
};
export const DEFAULT_HOST_COLOR = 'pine';
export const hostColor = (key: string) => (HOST_COLORS[key] ?? HOST_COLORS[DEFAULT_HOST_COLOR]).hex;

export const HOST_NAME_MAX = 40;
export const HOST_NOTE_MAX = 280;

/** Words a host name may not use: they would make a private page look official, or like ours. */
const RESERVED_WORDS = ['caltrans', 'chp', 'highway patrol', 'sheriff', 'police', 'cal fire', 'calfire', 'forest service', 'official', 'government', 'live big bear', 'livebigbear', '911'];
/** Addresses that must stay free for the site itself. */
const RESERVED_SLUGS = new Set(['admin', 'api', 'demo', 'test', 'hosts', 'host', 'login', 'dashboard', 'preview', 'sample', 'help', 'about', 'new']);

const tidy = (raw: unknown) =>
  String(raw ?? '')
    // Control characters and the invisible characters used to disguise text.
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const looksLikeLink = (s: string) => /https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|ly|me|info|biz|us|app|link|xyz)\b/i.test(s);

/**
 * A host's display name, as plain text. Refused if it is empty, too long, contains a web address,
 * or uses a word that would make the page look official or like Live Big Bear itself.
 */
export function cleanHostName(raw: unknown): { ok: true; name: string } | { ok: false; problem: string } {
  const name = tidy(raw);
  if (name.length < 2) return { ok: false, problem: 'Enter a name for your cabin or agency.' };
  if (name.length > HOST_NAME_MAX) return { ok: false, problem: `Keep the name to ${HOST_NAME_MAX} characters or fewer.` };
  if (/[<>{}\\]/.test(name)) return { ok: false, problem: 'The name can use letters, numbers and ordinary punctuation only.' };
  if (looksLikeLink(name)) return { ok: false, problem: 'The name cannot contain a web address.' };
  const lower = ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  // The agency names are also caught when split by spaces or invisible characters ("Cal trans").
  const squeezed = lower.replace(/ /g, '');
  const hit = RESERVED_WORDS.find((w) => lower.includes(` ${w} `)) ?? ['caltrans', 'calfire', 'livebigbear', 'highwaypatrol'].find((w) => squeezed.includes(w));
  if (hit) return { ok: false, problem: `The name cannot include "${hit}". Guest pages must not look official.` };
  return { ok: true, name };
}

/** The welcome or driveway note: plain text, capped, with nothing that could act as a link. */
export function cleanHostNote(raw: unknown): { ok: true; note: string } | { ok: false; problem: string } {
  const note = tidy(raw);
  if (note.length > HOST_NOTE_MAX) return { ok: false, problem: `Keep the note to ${HOST_NOTE_MAX} characters or fewer.` };
  if (/[<>]/.test(note)) return { ok: false, problem: 'The note is plain text. Remove the < and > characters.' };
  if (looksLikeLink(note)) return { ok: false, problem: 'The note cannot contain a web address. Put links in your booking message instead.' };
  return { ok: true, note };
}

/** "Cozy Pine Cabin" becomes "cozy-pine-cabin". Empty when nothing usable is left. */
export function slugFor(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug.length >= 3 && !RESERVED_SLUGS.has(slug) ? slug : '';
}

export const isHostSlug = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(s);

