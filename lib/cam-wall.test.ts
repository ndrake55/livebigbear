import { describe, expect, it } from 'vitest';
import { checkStreams, looksReal, stillUrl, stockPictures, streamPlays, upFirst, wallOf } from './cam-wall';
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

  it('finds a stream YouTube will not play, even when its picture looks fine', async () => {
    const answers: Record<string, number> = { good: 200, noembed: 401, gone: 404 };
    const ask = async (url: string) => ({ status: answers[/v%3D(\w+)/.exec(url)![1]] });
    expect(await streamPlays('good', ask)).toBe(true);
    expect(await streamPlays('noembed', ask)).toBe(false);
    expect(await streamPlays('gone', ask)).toBe(false);
    // YouTube unreachable: the stream stays up. A network blip must not empty the page.
    expect(await streamPlays('good', async () => { throw new Error('offline'); })).toBe(true);
    const wall = await checkStreams(
      [
        { id: 'a', name: 'A', kind: 'live', src: 'good', credit: '', where: '' },
        { id: 'b', name: 'B', kind: 'live', src: 'gone', credit: '', where: '' },
        { id: 'c', name: 'C', kind: 'still', src: 'https://x.test/c.jpg', credit: '', where: '' },
      ],
      ask,
    );
    expect(wall.map((c) => c.off)).toEqual([undefined, 'stream', undefined]);
  });

  it('spots the stock "temporarily unavailable" picture: the same bytes from different cameras', () => {
    const first = stockPictures(new Map([['a', 'real1'], ['b', 'stock'], ['c', 'stock'], ['d', 'real2']]), new Set());
    expect([...first.off]).toEqual(['b', 'c']);
    expect(first.learned).toEqual(['stock']);
    // Later only one camera is unavailable: it is still caught, because the stock picture is known.
    const later = stockPictures(new Map([['a', 'real3'], ['b', 'stock'], ['c', 'real4']]), new Set(['stock']));
    expect([...later.off]).toEqual(['b']);
    expect(later.learned).toEqual([]);
    // Nothing alike and nothing known: every camera stays up.
    expect([...stockPictures(new Map([['a', 'x'], ['b', 'y']]), new Set()).off]).toEqual([]);
  });

  it('carries Caltrans video through only when the feed gives a secure address', () => {
    const base = { lon: -117.2, lat: 34.13, kind: 'image' as const, src: 'https://cwwp2.dot.ca.gov/a.jpg', credit: 'Caltrans', group: 'Getting there' as const };
    const { wall } = wallOf([{ ...base, id: 'v', name: 'With video', video: 'https://wzmedia.dot.ca.gov/D8/a.stream/playlist.m3u8' }, { ...base, id: 'p', name: 'Photo only' }]);
    expect(wall.map((c) => c.video)).toEqual(['https://wzmedia.dot.ca.gov/D8/a.stream/playlist.m3u8', undefined]);
  });
});
