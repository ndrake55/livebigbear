import { describe, expect, it } from 'vitest';
import { ROUTES } from './routes';
import { SNOW_VALLEY_ROADS, SNOW_VALLEY_WAYS, snowValleyAnswer, snowValleyWays } from './snow-valley';
import type { Level } from './status';

const roads = (a: Level, b: Level, c: Level) => [
  { id: '330', level: a },
  { id: '18-crestline', level: b },
  { id: '18-front', level: c },
];

describe('roads to Snow Valley', () => {
  it('only uses roads the app watches, and every way ends on the Hwy 18 front side', () => {
    const ids = ROUTES.map((r) => r.id);
    for (const id of SNOW_VALLEY_ROADS) expect(ids).toContain(id);
    for (const w of SNOW_VALLEY_WAYS) expect(w.legs[w.legs.length - 1]).toBe('18-front');
  });

  it('says there are no chain controls only when every road reported none', () => {
    expect(snowValleyAnswer(roads('open', 'open', 'open')).headline).toBe('No chain controls on the way to Snow Valley');
    const partly = snowValleyAnswer(roads('open', 'unknown', 'open'));
    expect(partly.headline).toBe('One way up has no chain controls');
    expect(partly.detail).toContain('Hwy 330');
  });

  it('a way is as bad as its worst road', () => {
    const ways = snowValleyWays(roads('open', 'r1', 'r2'));
    expect(ways.map((w) => w.level)).toEqual(['r2', 'r2', 'r2']);
    const a = snowValleyAnswer(roads('open', 'r1', 'r2'));
    expect(a.level).toBe('r2');
    expect(a.headline).toBe('Chains required to reach Snow Valley');
  });

  it('points to the clear way when the other needs chains', () => {
    const a = snowValleyAnswer(roads('r2', 'open', 'open'));
    expect(a.level).toBe('open');
    expect(a.detail).toBe('Clear way up right now: Hwy 18 through Crestline.');
  });

  it('never guesses when Caltrans says nothing', () => {
    const a = snowValleyAnswer(roads('unknown', 'unknown', 'unknown'));
    expect(a.level).toBe('unknown');
    expect(a.headline).toBe('Road status unavailable');
    // The front side missing means no way can be called clear.
    expect(snowValleyAnswer(roads('open', 'open', 'unknown')).level).toBe('unknown');
  });

  it('says closed when both ways up are closed', () => {
    expect(snowValleyAnswer(roads('closed', 'closed', 'open')).level).toBe('closed');
    expect(snowValleyAnswer(roads('open', 'open', 'closed')).level).toBe('closed');
  });
});
