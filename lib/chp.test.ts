import { describe, expect, it } from 'vitest';
import { blockingOn, parseIncidents, parseLatLon, parseLogTime, readLocation, readType, routeFor, SAMPLE_INCIDENTS, tidyPlace } from './chp';

const log = (id: string, time: string, type: string, loc: string, desc: string, ll: string, details: string[], area = 'Arrowhead') =>
  `<Log ID = "${id}"><LogTime>"${time}"</LogTime><LogType>"${type}"</LogType><Location>"${loc}"</Location><LocationDesc>"${desc}"</LocationDesc><Area>"${area}"</Area><ThomasBrothers>""</ThomasBrothers><LATLON>"${ll}"</LATLON><LogDetails>${details
    .map((d) => `<details><DetailTime>"Dec 19 2026 12:05PM"</DetailTime><IncidentDetail>"${d}"</IncidentDetail></details>`)
    .join('')}</LogDetails></Log>`;
const feed = (center: string, logs: string[]) => `<State><Center ID = "${center}"><Dispatch ID = "${center}">${logs.join('')}</Dispatch></Center></State>`;

// The four logs the Inland center had open for the mountains at 12:15 PM on Dec 19, 2026, as written.
const REAL = [
  log('261219IN0351', 'Dec 19 2026 12:05PM', '1182-Trfc Collision-No Inj', 'Sr38 / 2n01', 'EB', '34207246:116737757', ['[9] [Rotation Request Comment] 1039 A PERFORMANCE 909 878 0655', '[3] 1125 EB LNS', '[2] WHI BMW SD VS MOUNTAIN SIDE']),
  log('261219IN0347', 'Dec 19 2026 11:58AM', '1125-Traffic Hazard', 'I210 W At / Sr330', 'I210 W AT SR330', '34128000:117202000', ['[2] LARGE TRASH BAG IN #1 LN'], 'San Bernardino'),
  log('261219IN0330', 'Dec 19 2026 11:02AM', '1184-Provide Traffic Control', 'Kuffel Canyon Rd / Stonehill Dr', '', '34244000:117181000', ['[10] 21 BOTH LANES BLOCKED ON KUFFEL FOR FEW']),
  log('261219IN0101', 'Dec 19 2026  3:57AM', 'MZP-Assist CT with Maintenance', 'SR38 / 7 Oaks Rd', '', '34171000:116830000', ['[1] 75-MZP1 POSS RD REPAIR / CLOSURE -- TIL APPROX 1400HRS']),
];

describe('reading the CHP feed for the mountain roads', () => {
  it('keeps the logs on our highways and drops the freeway ramp and the side street', () => {
    const tally = { inland: 0, barstow: 0, inArea: 0 };
    const list = parseIncidents(feed('INCC', REAL), -8, tally);
    expect(tally).toEqual({ inland: 4, barstow: 0, inArea: 2 });
    expect(list.map((i) => [i.route, i.title, i.where, i.time])).toEqual([
      ['38', 'Crash, no injuries', 'Hwy 38 eastbound, at Forest Road 2N01', '12:05 PM'],
      ['38', 'Roadwork', 'Hwy 38 at 7 Oaks Rd', '3:57 AM'],
    ]);
  });
  it('says only what the notes support', () => {
    const [crash, work] = parseIncidents(feed('INCC', REAL), -8);
    // "1125 EB LNS": in the eastbound lanes. Not called blocked, and the tow line is left out.
    expect(crash.plain).toBe('Reported in the eastbound lanes.');
    expect(crash.impact).toBe('info');
    expect(crash.notes).toEqual([]);
    // "POSS RD REPAIR / CLOSURE" is a maybe, so it is not passed on as a closure.
    expect(work.plain).toBe('');
    expect(work.impact).toBe('info');
  });
  it('reads a full blockage and a lane blockage', () => {
    const list = parseIncidents(
      feed('INCC', [
        log('a', 'Jan 15 2027  9:05PM', '1183-Trfc Collision-Unkn Inj', 'Sr330 S / Live Oak Dr', '', '34157450:117184710', ['[4] ALL LNS BLOCKED', '[2] BUS OVERTURNED']),
        log('b', 'Jan 15 2027  9:20PM', '1125-Traffic Hazard', 'Sr18 E / Snow Valley', '', '34248200:116989670', ['[1] BLKG #1 LN']),
      ]),
    );
    expect(list.map((i) => [i.route, i.impact])).toEqual([
      ['330', 'closed'],
      ['18-front', 'blocking'],
    ]);
    expect(blockingOn(list, '330')).toBe(1);
    expect(blockingOn(list, '38')).toBe(0);
  });
  it('reads the Barstow center too, and ignores every other center', () => {
    const one = log('c', 'Jan 15 2027  9:20PM', '1125-Traffic Hazard', 'Sr18 / Camp Rock Rd', '', '34326720:116824160', []);
    expect(parseIncidents(feed('BSCC', [one]))).toHaveLength(1);
    expect(parseIncidents(feed('LACC', [one]))).toHaveLength(0);
  });
  it('shows one report when callers make CHP open two for the same thing', () => {
    const twice = [log('d', 'Jan 15 2027  9:20PM', '1125-Traffic Hazard', 'Sr38 / 2n01', '', '34207246:116737757', []), log('e', 'Jan 15 2027  9:22PM', '1125-Traffic Hazard', 'Sr38 / 2n01', '', '34207246:116737757', [])];
    expect(parseIncidents(feed('INCC', twice))).toHaveLength(1);
  });
});

describe('which road a log is on', () => {
  it('needs the road name and the pin to agree', () => {
    expect(routeFor('330', 34.15745, -117.18471)).toBe('330');
    expect(routeFor('38', 34.17583, -116.74395)).toBe('38');
    expect(routeFor('18', 34.2482, -116.98967)).toBe('18-front');
    expect(routeFor('18', 34.32672, -116.82416)).toBe('18-back');
    expect(routeFor('18', 34.2437, -116.9057)).toBe('valley');
    // Right pin, wrong road name.
    expect(routeFor('210', 34.15745, -117.18471)).toBeNull();
    // Right road name, pin somewhere else: Hwy 18 also runs through Victorville.
    expect(routeFor('18', 34.498, -117.29)).toBeNull();
    expect(routeFor('38', 34.128, -117.202)).toBeNull();
  });
  it('puts the sample incidents on real points of their roads', () => {
    for (const i of SAMPLE_INCIDENTS) expect(routeFor(i.route === '330' ? '330' : '38', i.lat, i.lon), i.id).toBe(i.route);
  });
});

describe('the small readers', () => {
  it('reads places the way the mountain office writes them', () => {
    expect(readLocation('Sr38 / 2n01')).toEqual({ road: '38', direction: '', where: 'Hwy 38 at Forest Road 2N01' });
    expect(readLocation('Sr330 N / Live Oak Dr')).toEqual({ road: '330', direction: 'northbound', where: 'Hwy 330 northbound, at Live Oak Dr' });
    expect(readLocation('HIGHWAY 18 / Lakeview Point')?.where).toBe('Hwy 18 at Lakeview Point');
    expect(readLocation('Kuffel Canyon Rd / Stonehill Dr')).toBeNull();
    expect(tidyPlace('SR330 OFR')).toBe('Hwy 330 off-ramp');
  });
  it('reads types, times and map points', () => {
    expect(readType('1182-Trfc Collision-No Inj')).toEqual({ kind: 'crash', title: 'Crash, no injuries' });
    expect(readType('MZP-Assist CT with Maintenance').kind).toBe('roadwork');
    expect(readType('Slide on Roadway').title).toBe('Slide on the road');
    expect(parseLogTime('Dec 19 2026 12:05PM', -8)).toEqual({ at: '2026-12-19T20:05:00.000Z', time: '12:05 PM' });
    expect(parseLatLon('34207246:116737757')).toEqual({ lat: 34.207246, lon: -116.737757 });
    expect(parseLatLon('0:0')).toBeNull();
  });
});
