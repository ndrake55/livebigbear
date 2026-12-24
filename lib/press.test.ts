import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every source file under a folder. */
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx?|md)$/.test(name) ? [path] : [];
  });

describe('the press page', () => {
  it('is not linked from any other page, the sitemap or the feed for AI assistants', () => {
    const linking = [...files('app'), ...files('lib')]
      .filter((f) => !f.startsWith(join('app', 'press')) && !f.endsWith('press.test.ts'))
      .filter((f) => /['"`]\/press['"`/]/.test(readFileSync(f, 'utf8')));
    expect(linking).toEqual([]);
  });

  it('keeps personal contact details out of the code', () => {
    const page = readFileSync(join('app', 'press', 'page.tsx'), 'utf8');
    expect(page).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
    expect(page).toContain('legal()');
  });
});
