import { describe, expect, it } from 'vitest';
import { hasSnow, isSkiSeason, showSnow, snowmaking } from './ski';
import { SPOTS } from './snowpack';

const pack = (inches: (number | null)[]) => ({ ok: true, spots: SPOTS.map((s, i) => ({ ...s, inches: inches[i] ?? 0 })) });
const night = (t: number | null, name = 'Tonight') => ({ name, temperature: t, unit: 'F', wind: '', short: '', isDaytime: false });
const day = (t: number) => ({ name: 'Today', temperature: t, unit: 'F', wind: '', short: '', isDaytime: true });

describe('ski season', () => {
  it('runs from mid November to mid April, on the Big Bear calendar', () => {
    expect(isSkiSeason(new Date('2026-12-05T20:00:00Z'))).toBe(true);
    expect(isSkiSeason(new Date('2027-02-10T20:00:00Z'))).toBe(true);
    expect(isSkiSeason(new Date('2026-11-14T20:00:00Z'))).toBe(false);
    expect(isSkiSeason(new Date('2026-11-15T20:00:00Z'))).toBe(true);
    expect(isSkiSeason(new Date('2027-04-15T20:00:00Z'))).toBe(true);
    expect(isSkiSeason(new Date('2027-04-16T20:00:00Z'))).toBe(false);
    expect(isSkiSeason(new Date('2027-07-04T20:00:00Z'))).toBe(false);
    // 11 PM on Nov 14 in Big Bear is already Nov 15 in UTC.
    expect(isSkiSeason(new Date('2026-11-15T07:00:00Z'))).toBe(false);
  });
  it('shows snow figures in season, and out of season only when there is snow', () => {
    const july = new Date('2027-07-04T20:00:00Z');
    const january = new Date('2027-01-04T20:00:00Z');
    expect(hasSnow(pack([0, 0, 0, 0, 0, 0]))).toBe(false);
    expect(hasSnow(pack([0, 0, 0, 0, 0, 0.05]))).toBe(false);
    expect(hasSnow(pack([0, 0, 0, 0, 0, 3]))).toBe(true);
    expect(showSnow(pack([0, 0, 0, 0, 0, 0]), july)).toBe(false);
    expect(showSnow(pack([0, 0, 0, 0, 0, 0]), january)).toBe(true);
    // A late storm in May still shows.
    expect(showSnow(pack([0, 0, 0, 2, 4, 6]), new Date('2027-05-20T20:00:00Z'))).toBe(true);
    expect(showSnow({ ok: false, spots: [] }, january)).toBe(false);
  });
  it('rates the coming night for snowmaking from the forecast low', () => {
    expect(snowmaking([day(40), night(22)])).toMatchObject({ label: 'Good', rating: 'good' });
    expect(snowmaking([night(27)])!.detail).toBe('Low of 27° tonight, cold enough to make snow');
    expect(snowmaking([night(30, 'Overnight')])).toMatchObject({ label: 'Marginal', detail: 'Low of 30° overnight, borderline for making snow' });
    expect(snowmaking([day(55), night(38)])).toMatchObject({ label: 'Too warm', rating: 'info' });
    expect(snowmaking([day(40)])).toBeNull();
    expect(snowmaking([night(null)])).toBeNull();
    expect(snowmaking([])).toBeNull();
  });
});
