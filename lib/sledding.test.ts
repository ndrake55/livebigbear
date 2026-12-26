import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOREST_SNOW_PLAY, sleddingSnow, SLEDDING_SOURCES, TUBING_PARKS, WINTER_CLOSED } from './sledding';

describe('the sledding page', () => {
  it('never sends anyone to the places closed for eagle nesting', () => {
    const open = [...TUBING_PARKS.map((p) => `${p.name} ${p.where}`), `${FOREST_SNOW_PLAY.name} ${FOREST_SNOW_PLAY.where}`].join(' ');
    for (const word of ['Grout Bay', 'Grays Peak', 'Meadow']) expect(open).not.toContain(word);
    expect(WINTER_CLOSED.map((c) => c.name).join(' ')).toContain('Grout Bay');
  });

  it('gives no prices or opening hours for a park, which change through the season', () => {
    for (const p of TUBING_PARKS) {
      expect(`${p.about} ${p.where}`).not.toMatch(/\$\d|\d\s?(a\.?m|p\.?m)\b/i);
      expect(p.url.startsWith('https://')).toBe(true);
    }
  });

  it('names a source for what it says', () => {
    expect(SLEDDING_SOURCES.length).toBeGreaterThanOrEqual(3);
    for (const s of SLEDDING_SOURCES) expect(s.url.startsWith('https://')).toBe(true);
  });

  it('words the snow honestly at each depth', () => {
    expect(sleddingSnow([null, null])).toContain('could not read');
    expect(sleddingSnow([])).toContain('could not read');
    expect(sleddingSnow([0, 0.5, 0])).toContain('Little or no natural snow');
    expect(sleddingSnow([1, 3, 2])).toContain('thin cover');
    expect(sleddingSnow([2, 9, 5])).toContain('There is natural snow');
    // One reading missing is not treated as zero.
    expect(sleddingSnow([null, 8, null])).toContain('There is natural snow');
  });

  it('is built ahead and reads no address, cookies or headers', () => {
    const page = readFileSync(join('app', 'sledding', 'page.tsx'), 'utf8');
    expect(page).toContain('export const revalidate');
    expect(page).not.toMatch(/searchParams|cookies\(|headers\(|force-dynamic/);
  });
});
