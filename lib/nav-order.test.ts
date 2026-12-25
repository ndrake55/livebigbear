import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the bottom bar', () => {
  it('lists Roads, Cameras, Map, Explore, Alerts in that order, and nothing else', () => {
    const nav = readFileSync(join('app', 'nav.tsx'), 'utf8');
    const labels = [...nav.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
    expect(labels).toEqual(['Roads', 'Cameras', 'Map', 'Explore', 'Alerts']);
  });
});
