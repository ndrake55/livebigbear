import { describe, expect, it } from 'vitest';
import { roadDescription, roadTitle, ROUTES } from './routes';

describe('what search results show for a road page', () => {
  it('leads with the road and "road conditions", and asks the question people type', () => {
    for (const r of ROUTES) {
      const t = roadTitle(r);
      expect(t.startsWith(`${r.name} road conditions`)).toBe(true);
      expect(t).toContain('open to Big Bear');
      expect(t.length).toBeLessThanOrEqual(70);
    }
    expect(roadTitle(ROUTES.find((r) => r.id === '38')!)).toBe('Hwy 38 road conditions: is it open to Big Bear today?');
  });

  it('never states a live status, which a search engine could show long after it changed', () => {
    for (const r of ROUTES) {
      for (const text of [roadTitle(r), roadDescription(r)]) {
        expect(text).not.toMatch(/\b(is open|are open|is closed|no chain controls|chains required)\b/i);
      }
      expect(roadDescription(r).length).toBeLessThanOrEqual(160);
    }
  });
});
