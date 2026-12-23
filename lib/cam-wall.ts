import type { Camera } from './cameras';

/** How often the still pictures are fetched again while the page is open and on screen. */
export const REFRESH_SECONDS = 60;

/** What the camera page needs to know about one camera. */
export interface WallCam {
  id: string;
  name: string;
  /** still: a picture that refreshes. live: a YouTube stream. */
  kind: 'still' | 'live';
  src: string;
  credit: string;
  where: string;
  /** Why it is listed as not answering from the start: YouTube will not play the stream, or Caltrans is sending its "temporarily unavailable" picture. */
  off?: 'stream' | 'unavailable';
  /** Live video for a still camera, where Caltrans publishes it. */
  video?: string;
}
export interface OffSiteCam {
  id: string;
  name: string;
  url: string;
  credit: string;
}

/** Splits the cameras into the ones shown here and the ones that only open on their owner's site. */
export function wallOf(cameras: Camera[]): { wall: WallCam[]; offSite: OffSiteCam[] } {
  const wall: WallCam[] = [];
  const offSite: OffSiteCam[] = [];
  for (const c of cameras) {
    if (c.kind === 'link') offSite.push({ id: c.id, name: c.name, url: c.src, credit: c.credit });
    else wall.push({ id: c.id, name: c.name, kind: c.kind === 'youtube' ? 'live' : 'still', src: c.src, credit: c.credit, where: c.where ?? (c.lat === null ? 'Location kept private to protect the birds' : ''), ...(c.video ? { video: c.video } : {}) });
  }
  // Live video first: it is what people come for. Then the road pictures in the order given.
  wall.sort((a, b) => Number(b.kind === 'live') - Number(a.kind === 'live'));
  return { wall, offSite };
}

/** The picture for a camera's tile. `tick` changes once a minute so the browser fetches a new one. */
export function stillUrl(cam: Pick<WallCam, 'kind' | 'src'>, tick: number): string {
  const base = cam.kind === 'live' ? `https://i.ytimg.com/vi/${cam.src}/hqdefault_live.jpg` : cam.src;
  return `${base}${base.includes('?') ? '&' : '?'}t=${tick}`;
}

/**
 * Is a loaded picture a real view? YouTube answers with a tiny grey placeholder (120 px wide)
 * when a stream is not live, and that still counts as "loaded" to a browser.
 */
export const looksReal = (kind: WallCam['kind'], naturalWidth: number) => (kind === 'live' ? naturalWidth > 120 : naturalWidth > 1);

/** Cameras that are answering first, in their usual order. The rest go to the end. */
export function upFirst<T extends { id: string }>(cams: T[], down: ReadonlySet<string>): { up: T[]; down: T[] } {
  return { up: cams.filter((c) => !down.has(c.id)), down: cams.filter((c) => down.has(c.id)) };
}

type Ask = (url: string) => Promise<{ status: number }>;
const askYouTube: Ask = (url) => fetch(url, { signal: AbortSignal.timeout(5000), next: { revalidate: 300 } });

/**
 * Can this YouTube stream be played inside our page? A stream that has ended, gone private, been
 * replaced by a new one, or had embedding switched off shows "Video unavailable" when tapped, and
 * its still picture can look fine, so the picture check alone misses it (seen Dec 22, 2026 with
 * the eagle nest). YouTube's own lookup answers 200 only for a video that can be embedded.
 * If YouTube cannot be reached at all, the stream is given the benefit of the doubt.
 */
export async function streamPlays(videoId: string, ask: Ask = askYouTube): Promise<boolean> {
  try {
    const res = await ask(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`);
    // 401: embedding not allowed. 400, 403, 404: gone, private or never existed.
    return ![400, 401, 403, 404].includes(res.status);
  } catch {
    return true;
  }
}

/** Marks live streams YouTube will not play here, so the page lists them as not answering. */
export async function checkStreams(wall: WallCam[], ask: Ask = askYouTube): Promise<WallCam[]> {
  return Promise.all(wall.map(async (c) => (c.kind === 'live' && !(await streamPlays(c.src, ask)) ? { ...c, off: 'stream' as const } : c)));
}

/**
 * Caltrans answers for a camera that is down with a stock "temporarily unavailable" picture. To a
 * browser that is a picture like any other. But two different cameras never send the very same
 * bytes, so pictures that are identical across cameras are that stock picture. Their fingerprints
 * are remembered, so a single unavailable camera is caught too once the stock picture is known.
 */
export function stockPictures(prints: Map<string, string>, known: ReadonlySet<string>): { off: Set<string>; learned: string[] } {
  const seen = new Map<string, number>();
  for (const p of prints.values()) seen.set(p, (seen.get(p) ?? 0) + 1);
  const learned = [...seen].filter(([p, n]) => n > 1 && !known.has(p)).map(([p]) => p);
  const off = new Set([...prints].filter(([, p]) => known.has(p) || (seen.get(p) ?? 0) > 1).map(([id]) => id));
  return { off, learned };
}
