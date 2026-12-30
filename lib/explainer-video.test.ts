import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the explainer videos', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('each page has its own video, in an upright and a wide cut, with a still image for each', () => {
    expect(read('app', 'hosts', 'page.tsx')).toContain('<ExplainerVideo name="hosts"');
    expect(read('app', 'partner-program', 'page.tsx')).toContain('<ExplainerVideo name="partners"');
    for (const name of ['hosts', 'partners']) {
      for (const cut of ['tall', 'wide']) {
        expect(existsSync(join('public', 'video', `${name}-${cut}.jpg`)), `${name}-${cut}.jpg`).toBe(true);
        // Small enough to start quickly on a phone connection.
        expect(statSync(join('public', 'video', `${name}-${cut}.mp4`)).size).toBeLessThan(3_000_000);
      }
    }
  });

  it('never plays by itself and downloads nothing until play is pressed', () => {
    const player = read('app', 'explainer-video.tsx');
    expect(player).not.toMatch(/autoPlay|autoplay|muted|loop/);
    expect(player.match(/preload="none"/g)?.length).toBe(2);
    expect(player.match(/controls/g)?.length).toBe(2);
    // No script is needed to show it.
    expect(player).not.toContain("'use client'");
  });
});
