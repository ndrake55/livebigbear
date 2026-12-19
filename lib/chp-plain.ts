/**
 * Turns a CHP dispatcher's notes into plain words: what happened, which lanes, who is there.
 *
 * The rule for this file is "say nothing rather than guess". The notes are typed fast, in
 * shorthand, by people at work, and a wrong translation on a road page is worse than none. So:
 *  - only shorthand the CHP's own glossary defines (cad.chp.ca.gov/htm.net/glossary.htm) or plain
 *    English words are read. "SV" is left alone, for one: it looks like "solo vehicle" but the
 *    glossary says "suspect vehicle".
 *  - a phrase with NEG, NOT, NO, POSS or UNK just before it is skipped, not turned around.
 *  - lines comparing this log with another one ("SAME AS LOG", "DUPE") are skipped.
 *  - lane numbers are passed on as numbers. CHP counts lanes from the left, and how many lanes
 *    there are changes along the road, so "#3" is never called "the right lane" here.
 * The dispatcher's own lines are still shown under the plain words, so a reader can check them.
 */

/** Strips the bracketed tags, phone numbers and call signs a dispatcher's line carries. */
export function tidyDetail(raw: string): string {
  return raw
    .replace(/\[(?:\d+|Shared|Notification|CHP|Appended[^\]]*|Rotation Request Comment|FSP|Caltrans|[A-Za-z ]*Comment)\]-?/gi, ' ')
    .replace(/\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s]+/, '')
    .trim();
}

/** The number a dispatcher's line was given, e.g. 35 for "[35] ...". Higher is newer. */
const seq = (raw: string): number => Number(/^\s*\[(\d+)\]/.exec(raw)?.[1] ?? 0);

const DOUBT = /\b(neg|not|no|non|poss|possible|possibly|unk|unknown|if|maybe|appears?|advised? no)\b[\s\w/]{0,14}$/i;
const OTHER_LOG = /\b(same as|dupe|duplicate|related to|ref(er)? (to )?log|unk if)\b/i;

/** The first match of `re` in a line that is not doubted or denied just before it. */
function sure(line: string, re: RegExp): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  for (let m = g.exec(line); m; m = g.exec(line)) {
    if (!DOUBT.test(line.slice(0, m.index))) return m;
  }
  return null;
}

const BIG_RIG = /\b(semi|semi[- ]?truck|big ?rig|tractor[- ]trailer|18[- ]?wheeler)\b/i;
const OVERTURNED = /\b(overturn(ed)?|over turned|rolled over|roll ?over|on (its|their|his|her) (side|roof)|flipped)\b/i;
const JACKKNIFED = /\bjack ?-?knif(e|ed)\b/i;
const SPUN_OUT = /\b(spun out|spin ?out)\b/i;
const ON_FIRE = /\b(fully engulfed|(veh|vehicle|car|truck|semi|trailer|engine) (is )?on fire|flames (showing|visible|seen))\b/i;
const HIT_DIVIDER = /\b(into|vs\.?|hit|struck) (the )?(cd|center divider?|center median|median)\b/i;
const HIT_RAIL = /\b(into|vs\.?|hit|struck) (the )?guard ?rail\b/i;
const OFF_ROAD = /\b(over the (side|edge|embankment)|down (the |an )?embankment|off (the )?(rdwy|roadway|road) (and )?down)\b/i;
const SPILL = /\b((fuel|diesel|oil|gas) (spill(ed)?|leak(ing)?)|(spill(ed|ing)?|leaking) (fuel|diesel|oil|gas)|lost (its|their|his|her) load|load (is )?(spilled|all over))\b/i;
const FLAT = /\b(flat tire|changing (a |the )?tire|blown tire|blew a tire)\b/i;
const VEHICLE_COUNT = /\b(\d{1,2}|two|three|four|five|six|multi|multiple|mult|several|sev) ?-?(veh|vehs|vehicle|vehicles|car|cars) (tc|t\/c|crash|collision|pile ?up)\b/i;
const THINGS: [RegExp, string][] = [
  [/\bladder\b/i, 'Ladder'],
  [/\bmattress\b/i, 'Mattress'],
  [/\b(couch|sofa)\b/i, 'Couch'],
  [/\bpallets?\b/i, 'Pallet'],
  [/\b(lumber|plywood|2x4s?)\b/i, 'Lumber'],
  [/\b(rock ?slide|mud ?slide)\b/i, 'Slide'],
  [/\b(rocks?|boulders?)\b/i, 'Rocks'],
  [/\btree\b/i, 'Tree'],
  [/\btire( tread| debris)?\b/i, 'Tire'],
];

const NUMBER_WORDS: Record<string, string> = { two: '2', three: '3', four: '4', five: '5', six: '6' };

/** What happened, e.g. "Overturned big rig". Empty when the notes do not say. */
function what(lines: string[], kind: string): string {
  const any = (re: RegExp) => lines.some((l) => sure(l, re));
  const rig = any(BIG_RIG);
  const subject = rig ? 'big rig' : 'vehicle';
  const parts: string[] = [];
  if (any(OVERTURNED)) parts.push(`Overturned ${subject}`);
  else if (any(JACKKNIFED)) parts.push('Jackknifed big rig');
  else if (any(ON_FIRE)) parts.push(rig ? 'Big rig on fire' : 'Vehicle on fire');
  else if (any(SPUN_OUT)) parts.push(rig ? 'Big rig spun out' : 'Vehicle spun out');

  if (kind === 'crash') {
    const count = lines.map((l) => sure(l, VEHICLE_COUNT)).find(Boolean);
    if (count) {
      const n = count[1].toLowerCase();
      const many = /^(multi|multiple|mult|several|sev)$/.test(n);
      parts.push(many ? 'Several vehicles involved' : `${NUMBER_WORDS[n] ?? n} vehicles involved`);
    }
    if (rig && parts.length === 0) parts.push('Involves a big rig');
  }
  if (any(OFF_ROAD)) parts.push('Vehicle went off the road, down an embankment');
  else if (any(HIT_DIVIDER)) parts.push('Hit the center divider');
  else if (any(HIT_RAIL)) parts.push('Hit the guardrail');
  if (any(SPILL)) parts.push('Fuel or load spilled');

  if (kind === 'hazard' && parts.length === 0) {
    if (any(FLAT)) parts.push(rig ? 'Big rig with a flat tire' : 'Vehicle with a flat tire');
    else {
      const thing = THINGS.find(([re]) => any(re));
      if (thing) parts.push(thing[1] === 'Slide' ? 'Slide across the road' : `${thing[1]} on the road`);
      else if (rig) parts.push('Involves a big rig');
    }
  }
  return parts.slice(0, 3).join('. ');
}

const ALL_LANES = /(all|full|both|every)\s*(\w+\s*){0,2}(lns?|lanes?)\s*(\w+\s*){0,2}(blk|blkd|blocked|block|closed|shut|stopped)|(fwy|freeway|rdwy|roadway|hwy|highway)\s*(is\s*)?(fully\s*)?(closed|shut)|hard closure|full (fwy |freeway |rdwy )?closure/i;
// "BLK" alone is usually a colour ("BLK SD" is a black sedan), so it only counts when a lane or direction follows.
const BLOCK_WORD = /\b(blkg|blking|blkd|blocking|blocked|block|holding|closed)\b|\bblk (the |all |both )?(#|\d|slw|slo|slow|fast|hov|lns?\b|lanes?\b|rdwy|roadway|nb\b|sb\b|eb\b|wb\b)/i;
const LANES_CLEAR = /\b(all )?(lns?|lanes?) (are |is |now )?(open|opened|reopened|clr|clear|cleared)\b|\b(rdwy|roadway) (is |now )?(clr|clear|cleared|open)\b|\b(lns?|lanes?) (re)?opened\b/i;
const NOT_BLOCKING = /\b(neg|not|no|non)[- ]?(blkg|blking|blocking|blk)\b|\bout of (the )?(lns?|lanes?|rdwy|roadway|trfc|traffic)\b|\bnot in (the )?(lns?|lanes?|rdwy|roadway)\b/i;
const RIGHT_SHOULDER = /\b(rhs|rs|right (hand )?shoulder|r\/s)\b/i;
const LEFT_SHOULDER = /\b(lhs|left (hand )?shoulder)\b/i;
const DIVIDER = /\b(in|on|at) (the )?(cd|center divider?|center median)\b/i;
const TWO_WAYS = /\b(nb|sb|eb|wb|northbound|southbound|eastbound|westbound)\b.*\b(nb|sb|eb|wb|northbound|southbound|eastbound|westbound)\b/i;

const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** Which lanes, e.g. "Lanes 3 and 4 blocked (CHP counts lanes from the left)". Empty when the notes do not say. */
function where(lines: string[]): string {
  // Lines run newest first. A newer line saying the lanes are clear, or that nothing is blocking,
  // outranks older lines about lanes. Otherwise every line about lanes is added together.
  const named = new Set<string>();
  const numbers = new Set<string>();
  let blocked = false;
  let bothWays = false;
  let side = '';
  for (const l of lines) {
    const spoke = named.size > 0 || numbers.size > 0;
    if (sure(l, LANES_CLEAR)) {
      if (!spoke) return 'A newer line in the CHP log says the lanes are clear';
      continue;
    }
    const all = ALL_LANES.exec(l);
    if (all && !DOUBT.test(l.slice(0, all.index))) return 'All lanes blocked';
    if (NOT_BLOCKING.test(l)) {
      if (spoke) continue;
      return sure(l, RIGHT_SHOULDER) ? 'On the right shoulder, not blocking lanes' : sure(l, LEFT_SHOULDER) ? 'On the left shoulder, not blocking lanes' : 'Not blocking lanes';
    }
    const here: string[] = [];
    if (/\b(slw|slo|slow) ?l(n|ane)s?\b/i.test(l)) here.push('right (slow) lane');
    if (/\bfast ?l(n|ane)s?\b/i.test(l)) here.push('left (fast) lane');
    if (/\b(hov|carpool|car pool) ?l(n|ane)s?\b/i.test(l)) here.push('carpool lane');
    if (/\b(middle|center|ctr) l(n|ane)s?\b/i.test(l)) here.push('middle lane');
    const nums = [...l.matchAll(/#\s?(\d)\b/g)].map((m) => m[1]);
    // Doubted phrases ("POSS BLKG #2") are skipped here exactly as lanesBlocked skips them.
    const blocking = Boolean(sure(l, BLOCK_WORD));
    const inLane = Boolean(sure(l, /\bin (the )?(#|slw|slo|slow|fast|hov|carpool|middle|center|ctr)/i));
    if ((here.length > 0 || nums.length > 0) && (blocking || inLane)) {
      // One line naming two directions gives a lane for each; the numbers cannot be merged.
      if (TWO_WAYS.test(l)) bothWays = true;
      here.forEach((x) => named.add(x));
      nums.forEach((x) => numbers.add(x));
      if (blocking) blocked = true;
      continue;
    }
    if (!side && !blocking) {
      if (sure(l, RIGHT_SHOULDER)) side = 'On the right shoulder';
      else if (sure(l, LEFT_SHOULDER)) side = 'On the left shoulder';
      else if (sure(l, DIVIDER)) side = 'In the center divider';
    }
  }
  if (bothWays) return 'Lanes blocked in both directions';
  const n = [...numbers].sort();
  const w = [...named];
  if (n.length === 0 && w.length === 0) return side;
  const lanes = [n.length ? `lane${n.length > 1 ? 's' : ''} ${list(n)}` : '', w.length ? `the ${list(w)}` : ''].filter(Boolean).join(' and ');
  const counted = n.length ? ' (CHP counts lanes from the left)' : '';
  const text = blocked ? `${lanes} blocked${counted}` : `in ${lanes}${counted}`;
  return text.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
}

const ON_SCENE = '(97|1097|10-97|on scene|o\\/s)';
const TOW_HERE = new RegExp(`\\b(1185|tow|tow truck|hd tow)( is| has)? ${ON_SCENE}\\b`, 'i');
const TOW_CALLED = /\b(1185|tow truck|hd tow|heavy duty tow)\b/i;
const FIRE_HERE = new RegExp(`\\b(fire|fd|cal ?fire|cdf|engine)( dept| department)?( is| are)? ${ON_SCENE}\\b`, 'i');
const CALTRANS_HERE = new RegExp(`\\b(ct|caltrans)( is| are)? ${ON_SCENE}\\b`, 'i');
const SIGALERT_OFF = /\bsig ?-?alert (is |has been )?(cancel\w*|canx|lifted|terminated|ended)\b|\b(cancel\w*|canx|lift\w*|terminat\w*) (the )?sig ?-?alert\b/i;
const SIGALERT_ON = /\bsig ?-?alert\b/i;
const TRAFFIC_BREAK = /\b(traffic|trfc) break\b/i;
const HOW_LONG = /\b(?:for|est\w*|approx\w*|duration|abt|about)(?: of| is| for)?(?: approx\w*| abt| about)? (\d{1,2}(?:\.\d)?) ?(hrs?|hours?|mins?|minutes?)\b/i;

/** Who is there and what has been called, e.g. "Tow truck on scene". */
function response(lines: string[]): string[] {
  const out: string[] = [];
  const any = (re: RegExp) => lines.some((l) => sure(l, re));
  if (any(TOW_HERE)) out.push('Tow truck on scene');
  else if (any(TOW_CALLED)) out.push('Tow truck called');
  if (any(FIRE_HERE)) out.push('Fire crew on scene');
  if (any(CALTRANS_HERE)) out.push('Caltrans on scene');
  // Newest line that mentions a SigAlert decides whether one is on.
  const sig = lines.find((l) => SIGALERT_ON.test(l));
  if (sig) {
    if (SIGALERT_OFF.test(sig)) out.push('SigAlert cancelled');
    else if (sure(sig, SIGALERT_ON)) {
      const t = HOW_LONG.exec(sig);
      out.push(t ? `SigAlert issued, CHP's estimate ${t[1]} ${/^h/i.test(t[2]) ? (t[1] === '1' ? 'hour' : 'hours') : 'minutes'}` : 'SigAlert issued');
    }
  }
  if (any(TRAFFIC_BREAK)) out.push('CHP is slowing traffic (a traffic break)');
  return out;
}

/** The notes newest first, tidied, without lines about other logs. */
const prepared = (details: string[]): string[] =>
  [...details]
    .sort((a, b) => seq(b) - seq(a))
    .map(tidyDetail)
    .filter((l) => l && !OTHER_LOG.test(l));

/**
 * The dispatcher's line saying the lanes are clear ("ALL LNS OPEN"), when it is the newest thing
 * the notes say about lanes. Empty when there is no such line, or when a newer line talks about a
 * lane or a blockage again.
 */
export function clearLineOf(details: string[]): string {
  for (const l of prepared(details)) {
    if (sure(l, LANES_CLEAR)) return l;
    if (ALL_LANES.test(l) || BLOCK_WORD.test(l) || NOT_BLOCKING.test(l) || /#\s?\d\b/.test(l) || /\b(slw|slo|slow|fast|hov|carpool|middle|center|ctr) ?l(n|ane)s?\b/i.test(l)) return '';
  }
  return '';
}

/**
 * Whether the notes say something is in or blocking a lane right now. This is the one reading the
 * whole site uses, so the headline, the "Lanes blocked" mark and the plain line cannot disagree.
 * Lines are read newest first and the newest one about lanes decides: "NOT BLKG", "OUT OF LNS" or
 * "LNS CLEAR" above an older "IN #1 LN" means not blocked. A colour ("BLK SD", a black sedan) or a
 * doubted phrase ("POSS BLKG") is not a blockage.
 */
export function lanesBlocked(details: string[]): boolean {
  for (const l of prepared(details)) {
    if (sure(l, LANES_CLEAR)) return false;
    const all = ALL_LANES.exec(l);
    if (all && !DOUBT.test(l.slice(0, all.index))) return true;
    if (NOT_BLOCKING.test(l)) return false;
    if (sure(l, BLOCK_WORD)) return true;
    const lane = /#\s?\d\b/.test(l) || /\b(slw|slo|slow|fast|hov|carpool|car pool|middle|center|ctr) ?l(n|ane)s?\b/i.test(l);
    if (lane && sure(l, /\bin (the )?(#|\d|slw|slo|slow|fast|hov|carpool|middle|center|ctr)|#\s?\d ?l(n|ane)s?\b/i)) return true;
  }
  return false;
}

/**
 * The dispatcher's notes in plain words, as one short line, e.g.
 * "Overturned big rig. Lanes 3 and 4 blocked (CHP counts lanes from the left). Tow truck on scene."
 * Returns "" when the notes say nothing this file is sure of.
 */
export function plainCause(details: string[], kind: string): string {
  if (kind === 'roadwork') return '';
  const lines = prepared(details);
  if (lines.length === 0) return '';
  const parts = [what(lines, kind), where(lines), ...response(lines)].filter(Boolean);
  return parts.length ? `${parts.join('. ')}.` : '';
}
