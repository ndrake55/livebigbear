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
    else wall.push({ id: c.id, name: c.name, kind: c.kind === 'youtube' ? 'live' : 'still', src: c.src, credit: c.credit, where: c.where ?? (c.lat === null ? 'Location kept private to protect the birds' : '') });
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
