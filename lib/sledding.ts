/**
 * Sledding and snow play around Big Bear. A hand-built list: there is no live feed for sledding
 * hills, so everything here was read from the source named beside it on the date below, and the
 * page tells people to check before they go. No prices or hours: they change through the season.
 *
 * Winter only. To review each spring with the summer plan (see PLAN.md).
 */
export const SLEDDING_CHECKED = 'December 26, 2026';

export interface TubingPark {
  name: string;
  where: string;
  about: string;
  url: string;
  /** A page on this site with live conditions for getting there. */
  road?: { href: string; label: string };
}

/** Paid snow parks: a ticket, a groomed hill, a lift back up, and the tube is provided. */
export const TUBING_PARKS: TubingPark[] = [
  {
    name: 'Big Bear Snow Play',
    where: '42825 Big Bear Blvd, Big Bear Lake, on the east side of town',
    about: 'Snow tubing with a lift back to the top. Night tubing on some evenings.',
    url: 'https://www.bigbearsnowplay.com/',
  },
  {
    name: 'Alpine Slide at Magic Mountain',
    where: '800 Wildrose Lane, Big Bear Lake, near the Village',
    about: 'Snow tubing with a lift back to the top. Night tubing on some evenings.',
    url: 'https://alpineslidebigbear.com/',
  },
  {
    name: 'Grizzly Ridge Tube Park',
    where: '880 Summit Blvd, Big Bear Lake, at the base of Snow Summit',
    about: 'The resort’s tubing hill, with a lift back to the top.',
    url: 'https://www.bigbearmountainresort.com/things-to-do/snow-play',
  },
  {
    name: 'Snow Valley snow play',
    where: '35100 Hwy 18, Running Springs, on the way up and well before Big Bear',
    about: 'A snow play area at the resort, on the way up. You do not need to drive all the way to Big Bear.',
    url: 'https://www.bigbearmountainresort.com/things-to-do/snow-play',
    road: { href: '/snow-valley', label: 'Roads to Snow Valley right now' },
  },
];

/** Where the Forest Service says snow play is welcome. Only places an agency names are listed. */
export const FOREST_SNOW_PLAY = {
  name: 'Aspen Glen Snow Play Area',
  where: 'Around the Aspen Glen picnic area, on Mill Creek Road and Tulip Lane, just west of the Village',
  facts: [
    'Bring your own sled. There are no rentals and no lift.',
    'Parking is limited and fills early after a storm.',
    'A pass is needed to park when there is snow on the ground.',
    'The Forest Service lists no restrooms and no drinking water here.',
  ],
  url: 'https://www.fs.usda.gov/r05/sanbernardino/recreation/aspen-glen-snow-play-area',
  phone: '(909) 382-2790',
};

/** Closed every winter, snow play included. Listed so nobody is sent there by an older guide. */
export const WINTER_CLOSED: { name: string; why: string }[] = [
  { name: 'Grout Bay Picnic Area and the lower Grays Peak Trail, near Fawnskin', why: 'Closed each winter and spring for bald eagle nesting. No entry, including for snow play.' },
  { name: 'Meadow’s Edge Picnic Area', why: 'Closed from December 1 to April 1 for eagle habitat.' },
];

/** From Visit Big Bear's snow play safety page and the Forest Service. */
export const SLEDDING_RULES: { rule: string; why: string }[] = [
  { rule: 'Stay away from roads', why: 'Sledding near or into a street is how people get hurt. Cars use every road all winter.' },
  { rule: 'Do not use road turnouts', why: 'Drivers need them to put on chains, let others pass and pull over in an emergency.' },
  { rule: 'Stay off the lake', why: 'Sledding or playing on lake ice is illegal and can kill you.' },
  { rule: 'Stay off private property', why: 'Yards, driveways and empty lots are not public. Trespassing is illegal at any time.' },
  { rule: 'Park legally', why: 'Not in a travel lane and not across a driveway. On National Forest land, show an Adventure Pass.' },
  { rule: 'Take your sled home', why: 'Broken sleds and trash left behind are why snow play areas get closed.' },
];

export const ADVENTURE_PASS = {
  line: 'An Adventure Pass is $5 for a day or $30 for a year. Interagency passes, such as America the Beautiful, are accepted too.',
  url: 'https://www.fs.usda.gov/r05/passes/adventure-pass',
};

export const SLEDDING_SOURCES: { name: string; url: string }[] = [
  { name: 'Visit Big Bear: snow play and snow tubing', url: 'https://www.bigbear.com/things-to-do/recreation/snowplay/' },
  { name: 'Forest Service: Aspen Glen Snow Play Area', url: FOREST_SNOW_PLAY.url },
  { name: 'Forest Service: Grout Bay Picnic Area', url: 'https://www.fs.usda.gov/r05/sanbernardino/recreation/grout-bay-picnic-area' },
  { name: 'Forest Service: Adventure Pass', url: ADVENTURE_PASS.url },
];

/**
 * Enough natural snow to sled on, in plain words, from the deepest reading in the three towns.
 * The ridge-top readings are left out: nobody sleds at 8,800 feet, and snow up there says little
 * about a picnic area by the lake. Never a promise: the figure is a daily estimate.
 */
export function sleddingSnow(townInches: (number | null)[]): string {
  const known = townInches.filter((n): n is number => n !== null);
  if (known.length === 0) return 'We could not read the snow depth right now.';
  const best = Math.max(...known);
  if (best < 1) return 'Little or no natural snow on the ground in town. The tubing parks make their own snow, so check with them. Free snow play needs natural snow.';
  if (best < 4) return 'A thin cover of natural snow in town. Rocks and stumps will show through, so the tubing parks are the safer bet.';
  return 'There is natural snow on the ground in town for sledding. It melts fastest on sunny slopes, so look for shade.';
}
