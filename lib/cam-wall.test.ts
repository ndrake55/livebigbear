import { describe, expect, it } from 'vitest';
import { looksReal, stillUrl, upFirst, wallOf } from './cam-wall';
import { EXTRA_CAMERAS, type Camera } from './cameras';

const road: Camera = { id: 'caltrans-1', name: 'Hwy 330 at Live Oak', lon: -117.15, lat: 34.18, kind: 'image', src: 'https://cwwp2.dot.ca.gov/a.jpg', credit: 'Caltrans', group: 'Getting there' };

describe('camera page', () => {
  it('shows live video first, then road pictures, and keeps off-site cameras apart', () => {
    const { wall, offSite } = wallOf([road, ...EXTRA_CAMERAS]);
    expect(wall.map((c) => c.id)).toEqual(['veterans-park', 'eagle-nest', 'caltrans-1']);
    expect(offSite.map((c) => c.id)).toEqual(['snow-summit', 'bear-mountain', 'snow-valley', 'airport']);
    // The ski resort cameras are only ever links to the resort's own pages.
    expect(offSite.every((c) => c.url.startsWith('https://'))).toBe(true);
  });

  it('says the eagle nest location is private, and gives it no position', () => {
    const nest = wallOf(EXTRA_CAMERAS).wall.find((c) => c.id === 'eagle-nest')!;
    expect(nest.where).toBe('Location kept private to protect the birds');
    expect(JSON.stringify(nest)).not.toMatch(/lat|lon/);
  });

  it('asks for a new picture each minute', () => {
    expect(stillUrl({ kind: 'still', src: 'https://cwwp2.dot.ca.gov/a.jpg' }, 3)).toBe('https://cwwp2.dot.ca.gov/a.jpg?t=3');
    expect(stillUrl({ kind: 'still', src: 'https://x.test/a.jpg?size=big' }, 4)).toBe('https://x.test/a.jpg?size=big&t=4');
    expect(stillUrl({ kind: 'live', src: 'abc123' }, 5)).toBe('https://i.ytimg.com/vi/abc123/hqdefault_live.jpg?t=5');
  });

  it('tells a real picture from the grey one YouTube sends when a stream is off', () => {
    expect(looksReal('live', 480)).toBe(true);
    expect(looksReal('live', 120)).toBe(false);
    expect(looksReal('still', 704)).toBe(true);
    expect(looksReal('still', 0)).toBe(false);
  });

  it('moves a camera that stops answering to the end, and back when it answers', () => {
    const cams = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(upFirst(cams, new Set(['b']))).toEqual({ up: [{ id: 'a' }, { id: 'c' }], down: [{ id: 'b' }] });
    expect(upFirst(cams, new Set())).toEqual({ up: cams, down: [] });
  });
});
