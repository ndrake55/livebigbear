import { describe, expect, it } from 'vitest';
import { depthText, depthUrl, parseDepth, snowpackLine, SPOTS, STORM_SNOWPACK } from './snowpack';

const answer = (value: unknown) => ({ results: [{ layerId: 3, layerName: 'Image', attributes: { 'Service Pixel Value': value, 'Classify.Pixel Value': '0.140000' } }] });

describe('snow on the ground', () => {
  it('turns the service answer (metres) into inches', () => {
    // Real answers seen on 5 Dec 2026: 0.14 m above Bear Mountain, 0 in the village.
    expect(parseDepth(answer('0.14'))).toBe(5.5);
    expect(parseDepth(answer('0'))).toBe(0);
    expect(parseDepth(answer(0.62))).toBe(24.4);
  });
  it('treats NoData and nonsense as no figure, never as zero', () => {
    expect(parseDepth(answer('NoData'))).toBeNull();
    expect(parseDepth(answer(''))).toBeNull();
    expect(parseDepth(answer('-1'))).toBeNull();
    expect(parseDepth({ results: [] })).toBeNull();
    expect(parseDepth({ error: { code: 400 } })).toBeNull();
    expect(parseDepth(null)).toBeNull();
  });
  it('asks about one point with a small map window around it', () => {
    const u = new URL(depthUrl({ lat: 34.2205, lon: -116.893 }));
    expect(u.pathname.endsWith('/NOHRSC_Snow_Analysis/MapServer/identify')).toBe(true);
    expect(u.searchParams.get('geometry')).toBe('-116.893,34.2205');
    expect(u.searchParams.get('layers')).toBe('all:3');
    expect(u.searchParams.get('mapExtent')).toBe('-116.9530,34.1755,-116.8330,34.2655');
  });
  it('says depths in plain words', () => {
    expect(depthText(0)).toBe('None');
    expect(depthText(0.4)).toBe('A dusting');
    expect(depthText(5.5)).toBe('6 in');
    expect(depthText(null)).toBe('n/a');
  });
  it('writes the header line for the town picked and the deepest high spot', () => {
    const real = { ok: true, spots: SPOTS.map((s, i) => ({ ...s, inches: [0, 0.4, 1.6, 2.8, 5.5, 9.8][i] })) };
    expect(snowpackLine(real)).toBe('Snow on the ground: in town none, up high 10 in');
    expect(snowpackLine(real, 'fawnskin')).toBe('Snow on the ground: in town 2 in, up high 10 in');
    // A community with no spot of its own falls back to the first town with a figure.
    expect(snowpackLine(real, 'sugarloaf')).toBe('Snow on the ground: in town none, up high 10 in');
    expect(snowpackLine(STORM_SNOWPACK)).toBe('Snow on the ground: in town 8 in, up high 31 in');
    expect(snowpackLine({ ok: false, spots: [] })).toBe('');
  });
});
