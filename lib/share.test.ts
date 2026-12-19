import { describe, expect, it } from 'vitest';
import { shareRoadText, shareText } from './share';

describe('the line people share', () => {
  it('says the time and the headline on a clear day', () => {
    expect(shareText({ headline: 'All routes open' }, [{ name: 'Hwy 330', level: 'open' }, { name: 'Hwy 38', level: 'open' }], '12:15 PM')).toBe('Big Bear roads at 12:15 PM: All routes open.');
  });
  it('names each road that is closed or needs chains', () => {
    expect(
      shareText({ headline: '1 closed, chains on 1 of 4 routes' }, [{ name: 'Hwy 330', level: 'closed' }, { name: 'Hwy 18 via Crestline', level: 'r2' }, { name: 'Hwy 38', level: 'open' }], '6:05 AM'),
    ).toBe('Big Bear roads at 6:05 AM: 1 closed, chains on 1 of 4 routes. Hwy 330: Closed, Hwy 18 via Crestline: Chains R2.');
  });
  it('never calls a road open when there is no data', () => {
    const line = shareText({ headline: 'Road status unavailable' }, [{ name: 'Hwy 330', level: 'unknown' }], '6:05 AM');
    expect(line).toBe('Big Bear roads at 6:05 AM: Road status unavailable.');
    expect(shareRoadText({ name: 'Hwy 330', level: 'unknown' }, '6:05 AM')).toBe('Hwy 330 to Big Bear at 6:05 AM: no Caltrans data right now.');
  });
  it('has a line for one road', () => {
    expect(shareRoadText({ name: 'Hwy 38', level: 'r1' }, '6:05 AM')).toBe('Hwy 38 to Big Bear at 6:05 AM: Chains R1.');
  });
});
