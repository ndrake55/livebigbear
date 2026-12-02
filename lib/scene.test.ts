import { describe, expect, it } from 'vitest';
import { paletteFor, parseScene, PHASES, phaseFrom, SKIES, skyFrom } from './scene';

/** Contrast of white text on a colour, by the WCAG formula. */
function whiteContrast(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe('header scene', () => {
  it('reads weather phrases into a kind of sky', () => {
    expect(skyFrom('Light Snow')).toBe('snow');
    expect(skyFrom('Chance Rain And Snow Showers')).toBe('snow');
    expect(skyFrom('Slight Chance Showers And Thunderstorms')).toBe('rain');
    expect(skyFrom('Patchy Fog')).toBe('fog');
    expect(skyFrom('Partly Cloudy')).toBe('partly');
    expect(skyFrom('Mostly Sunny')).toBe('partly');
    expect(skyFrom('Mostly Cloudy')).toBe('cloudy');
    expect(skyFrom('Sunny')).toBe('clear');
    expect(skyFrom('')).toBe('clear');
    expect(skyFrom(null)).toBe('clear');
  });
  it('knows night, dawn, day and dusk', () => {
    const rise = new Date('2026-12-02T14:38:00Z');
    const set = new Date('2026-12-03T00:41:00Z');
    expect(phaseFrom(new Date('2026-12-02T10:00:00Z'), rise, set)).toBe('night');
    expect(phaseFrom(new Date('2026-12-02T14:10:00Z'), rise, set)).toBe('dawn');
    expect(phaseFrom(new Date('2026-12-02T15:10:00Z'), rise, set)).toBe('dawn');
    expect(phaseFrom(new Date('2026-12-02T20:00:00Z'), rise, set)).toBe('day');
    expect(phaseFrom(new Date('2026-12-03T00:20:00Z'), rise, set)).toBe('dusk');
    expect(phaseFrom(new Date('2026-12-03T02:00:00Z'), rise, set)).toBe('night');
  });
  it('keeps every sky dark enough for the white text on top of it', () => {
    for (const phase of PHASES) for (const sky of SKIES) expect(whiteContrast(paletteFor(phase, sky).sky), `${phase}-${sky}`).toBeGreaterThan(4.5);
  });
  it('accepts only real preview names', () => {
    expect(parseScene('dusk-snow')).toEqual({ phase: 'dusk', sky: 'snow' });
    expect(parseScene('noon-snow')).toBeNull();
    expect(parseScene(undefined)).toBeNull();
  });
});
