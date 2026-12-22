import { describe, expect, it } from 'vitest';
import { bigBearTime, parseSigns, readSignTime, signPlace, signWarnings } from './signs';

const sign = (index: number, route: string, direction: string, name: string, nearby: string, lat: number, lon: number, lines: string[], more: Record<string, unknown> = {}) => ({
  cms: {
    index: String(index),
    recordTimestamp: { recordDate: '2026-12-19', recordTime: '12:19:38' },
    location: { route, direction, locationName: name, nearbyPlace: nearby, latitude: String(lat), longitude: String(lon) },
    inService: 'true',
    message: { display: lines.length ? '1 Page' : 'Blank', phase1: { phase1Line1: lines[0] ?? '', phase1Line2: lines[1] ?? '', phase1Line3: lines[2] ?? '' }, phase2: { phase2Line1: lines[3] ?? '', phase2Line2: '', phase2Line3: '' } },
    ...more,
  },
});
// The three signs read on Dec 19, 2026, as written, plus one that has nothing to do with us.
const REAL = {
  data: [
    sign(27, 'I-210', 'West', 'SBD 210 WB [030.22] FIFTH STR UC (27)', 'HIGHLAND', 34.128, -117.2, ['Big Bear 58 MIN', 'I-15 20 MIN']),
    sign(62, 'SR-18', 'South', 'SBD 18 SB [049.44] MAIN STR (62)', 'BIG BEAR LAKE', 34.243706, -116.905749, []),
    sign(78, 'SR-18', 'South', 'SBD 18 SB [020.53] Lake Gregory Dr. (78)', 'SAN BERNARDINO CO', 34.227958, -117.252484, []),
    sign(5, 'I-15', 'North', 'SBD 15 NB [010.00] SIERRA AVE (5)', 'FONTANA', 34.15, -117.45, ['SR-39519 MIN', 'SR-13812 MIN']),
  ],
};
const now = new Date('2026-12-19T20:25:00Z');

describe('Caltrans message signs', () => {
  it('reads Caltrans’ drive time to Big Bear off the Highland freeway sign, and skips blank signs and other roads', () => {
    const tally = { all: 0, onOurRoads: 0 };
    const signs = parseSigns(REAL, -8, tally);
    expect(tally).toEqual({ all: 4, onOurRoads: 2 });
    expect(signs).toHaveLength(1);
    expect(signs[0]).toMatchObject({ where: 'I-210 westbound at Fifth St, Highland', kind: 'times', route: '', at: '2026-12-19T20:19:38.000Z' });
    expect(bigBearTime(signs, now)).toEqual({ minutes: 58, from: 'I-210 westbound at Fifth St, Highland' });
    expect(signWarnings(signs, now)).toEqual([]);
  });

  it('shows a lit sign on one of our roads, whatever it says, as a warning', () => {
    const signs = parseSigns({ data: [sign(62, 'SR-18', 'South', 'SBD 18 SB [049.44] MAIN STR (62)', 'BIG BEAR LAKE', 34.243706, -116.905749, ['CHAINS REQUIRED', 'AHEAD'])] });
    expect(signs[0]).toMatchObject({ where: 'Hwy 18 southbound at Main St, Big Bear Lake', route: 'valley', kind: 'message', lines: ['CHAINS REQUIRED', 'AHEAD'] });
    const gregory = parseSigns({ data: [sign(78, 'SR-18', 'South', 'SBD 18 SB [020.53] Lake Gregory Dr. (78)', 'SAN BERNARDINO CO', 34.227958, -117.252484, ['ICY ROAD'])] });
    expect(gregory[0]).toMatchObject({ where: 'Hwy 18 southbound at Lake Gregory Dr', route: '18-crestline' });
  });

  it('shows a freeway sign that names our roads, and puts warnings ahead of drive times', () => {
    const signs = parseSigns({
      data: [REAL.data[0], sign(30, 'I-210', 'East', 'SBD 210 EB [025.00] WATERMAN AVE (30)', 'SAN BERNARDINO', 34.13, -117.28, ['SR-330 CLOSED', 'USE SR-18', 'TO BIG BEAR'])],
    });
    expect(signs.map((s) => s.kind)).toEqual(['message', 'times']);
    expect(signWarnings(signs, now)[0].lines).toEqual(['SR-330 CLOSED', 'USE SR-18', 'TO BIG BEAR']);
    // A warning mixed with a time is shown as written, not read as a drive time.
    expect(parseSigns({ data: [sign(27, 'I-210', 'West', 'x', 'HIGHLAND', 34.128, -117.2, ['SR-330 CLOSED', 'Big Bear 90 MIN'])] })[0].times).toEqual([]);
  });

  it('leaves out a sign that is out of service or stale', () => {
    expect(parseSigns({ data: [sign(27, 'I-210', 'West', 'x', 'HIGHLAND', 34.128, -117.2, ['Big Bear 58 MIN'], { inService: 'false' })] })).toEqual([]);
    const signs = parseSigns(REAL);
    const later = new Date('2026-12-19T21:30:00Z');
    expect(bigBearTime(signs, later)).toBeNull();
  });

  it('reads travel times only when they read cleanly', () => {
    expect(readSignTime('Big Bear 58 MIN')).toEqual({ to: 'Big Bear', minutes: 58 });
    expect(readSignTime('BIG BEAR 58 MIN')).toEqual({ to: 'Big Bear', minutes: 58 });
    expect(readSignTime('I-15 20 MIN')).toEqual({ to: 'I-15', minutes: 20 });
    expect(readSignTime('SR-33025 MIN')).toEqual({ to: 'Hwy 330', minutes: 25 });
    expect(readSignTime('SR-330 CLOSED')).toBeNull();
    expect(readSignTime('CHAINS REQUIRED')).toBeNull();
  });

  it('writes a sign’s place in plain words', () => {
    expect(signPlace('I-210', 'West', 'SBD 210 WB [030.22] FIFTH STR UC (27)', 'HIGHLAND')).toBe('I-210 westbound at Fifth St, Highland');
    expect(signPlace('SR-18', 'South', 'SBD 18 SB [020.53] Lake Gregory Dr. (78)', 'SAN BERNARDINO CO')).toBe('Hwy 18 southbound at Lake Gregory Dr');
  });
});
