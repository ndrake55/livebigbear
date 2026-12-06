import { COMMUNITIES } from './communities';

/**
 * Natural snow on the ground, from the National Weather Service's daily snow analysis
 * (NOHRSC). It is a model on a grid of about one kilometre, blended with ground and satellite
 * measurements, so a figure is an estimate for the area around a point, not a ruler in the snow.
 * It is public data and needs no key.
 */
const SERVICE = 'https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer';
/** The snow depth picture layer. Values come back in metres. */
const DEPTH_LAYER = 3;
export const SNOWPACK_SOURCE_URL = 'https://www.nohrsc.noaa.gov/nsa/';

export interface Spot {
  id: string;
  name: string;
  note: string;
  lat: number;
  lon: number;
  /** In a town, as opposed to up on a ridge or pass. */
  town: boolean;
}

const town = (slug: string, note: string): Spot => {
  const c = COMMUNITIES.find((x) => x.slug === slug)!;
  return { id: slug, name: c.name, note, lat: c.lat, lon: c.lon, town: true };
};

export const SPOTS: Spot[] = [
  town('big-bear-lake', 'In town, 6,750 ft'),
  town('big-bear-city', 'In town, 6,770 ft'),
  town('fawnskin', 'North shore, 6,830 ft'),
  { id: 'snow-summit-top', name: 'Above Snow Summit', note: 'Ridge top, 8,200 ft', lat: 34.2205, lon: -116.893, town: false },
  { id: 'bear-mountain-top', name: 'Above Bear Mountain', note: 'Ridge top, 8,800 ft', lat: 34.212, lon: -116.861, town: false },
  { id: 'onyx-summit', name: 'Onyx Summit', note: 'Highway 38 pass, 8,440 ft', lat: 34.19, lon: -116.71, town: false },
];

export interface SpotDepth extends Spot {
  /** Inches, or null when the service had no figure. */
  inches: number | null;
}

export interface Snowpack {
  ok: boolean;
  spots: SpotDepth[];
  error?: string;
}

/** Reads the depth in inches out of one answer from the map service. */
export function parseDepth(json: unknown): number | null {
  const results = (json as { results?: { layerId?: number; attributes?: Record<string, unknown> }[] })?.results;
  if (!Array.isArray(results)) return null;
  const hit = results.find((r) => r.layerId === DEPTH_LAYER) ?? results[0];
  const raw = hit?.attributes?.['Service Pixel Value'];
  const metres = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  // "NoData" and anything else that is not a sensible depth means no figure, never zero.
  if (!Number.isFinite(metres) || metres < 0 || metres > 20) return null;
  return Math.round(metres * 39.3701 * 10) / 10;
}

export function depthUrl(spot: { lat: number; lon: number }): string {
  // The service works out which grid square to read from a small map window around the point.
  const box = [spot.lon - 0.06, spot.lat - 0.045, spot.lon + 0.06, spot.lat + 0.045].map((n) => n.toFixed(4)).join(',');
  const q = new URLSearchParams({
    geometry: `${spot.lon},${spot.lat}`,
    geometryType: 'esriGeometryPoint',
    sr: '4326',
    layers: `all:${DEPTH_LAYER}`,
    tolerance: '2',
    mapExtent: box,
    imageDisplay: '400,400,96',
    returnGeometry: 'false',
    f: 'json',
  });
  return `${SERVICE}/identify?${q}`;
}

export async function getSnowpack(): Promise<Snowpack> {
  if (process.env.SNOWPACK === 'off') return { ok: false, spots: [], error: 'Switched off (SNOWPACK=off).' };
  let error = '';
  const spots = await Promise.all(
    SPOTS.map(async (spot): Promise<SpotDepth> => {
      try {
        const res = await fetch(depthUrl(spot), {
          headers: { 'User-Agent': 'LiveBigBear/0.9 (livebigbear.com)' },
          signal: AbortSignal.timeout(9000),
          // The analysis is refreshed four times a day.
          next: { revalidate: 3 * 3600 },
        });
        if (!res.ok) throw new Error(`The snow analysis answered ${res.status}`);
        return { ...spot, inches: parseDepth(await res.json()) };
      } catch (e) {
        error ||= e instanceof Error ? e.message : 'error';
        return { ...spot, inches: null };
      }
    }),
  );
  const ok = spots.some((s) => s.inches !== null);
  return { ok, spots, error: ok ? undefined : error || 'No figures came back' };
}

/** A depth in plain words: "None", "A dusting", "3 in". */
export function depthText(inches: number | null): string {
  if (inches === null) return 'n/a';
  if (inches < 0.1) return 'None';
  if (inches < 1) return 'A dusting';
  return `${Math.round(inches)} in`;
}

/**
 * One line for the header: the town the visitor picked (or Big Bear Lake), and the deepest of
 * the high spots, e.g. "Snow on the ground: in town none, up high 6 in".
 */
export function snowpackLine(pack: Snowpack, townId = 'big-bear-lake'): string {
  if (!pack.ok) return '';
  const inTown = pack.spots.find((s) => s.id === townId && s.inches !== null) ?? pack.spots.find((s) => s.town && s.inches !== null);
  const high = pack.spots.filter((s) => !s.town && s.inches !== null).sort((a, b) => (b.inches ?? 0) - (a.inches ?? 0))[0];
  const parts = [inTown && `in town ${depthText(inTown.inches).toLowerCase()}`, high && `up high ${depthText(high.inches).toLowerCase()}`].filter(Boolean);
  return parts.length ? `Snow on the ground: ${parts.join(', ')}` : '';
}

/** Sample figures for the storm preview (?demo=storm). Not real. */
export const STORM_SNOWPACK: Snowpack = {
  ok: true,
  spots: SPOTS.map((s, i) => ({ ...s, inches: [8, 7, 10, 22, 27, 31][i] })),
};
