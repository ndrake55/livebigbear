import { describe, expect, it } from 'vitest';
import { COMMUNITIES } from './communities';
import { ROUTES } from './routes';
import { readyPaths, warmPages } from './warm';

describe('keeping the built-ahead pages fresh', () => {
  it('covers home, the map, every road and every town', () => {
    const paths = readyPaths();
    expect(paths).toContain('/');
    expect(paths).toContain('/map');
    for (const r of ROUTES) expect(paths).toContain(`/roads/${r.id}`);
    for (const c of COMMUNITIES) expect(paths).toContain(`/${c.slug}`);
    expect(new Set(paths).size).toBe(paths.length);
  });
  it('asks for every page and counts the ones that answered, without failing on a bad one', async () => {
    const asked: string[] = [];
    const result = await warmPages(async (url) => {
      asked.push(url);
      if (url.endsWith('/map')) throw new Error('timed out');
      return { ok: !url.endsWith('/roads/330') };
    });
    expect(asked).toHaveLength(readyPaths().length);
    expect(asked.every((u) => u.startsWith('https://'))).toBe(true);
    expect(result).toEqual({ asked: readyPaths().length, ok: readyPaths().length - 2 });
  });
});
