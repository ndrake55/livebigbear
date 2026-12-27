import { describe, expect, it } from 'vitest';
import { compass, durationHours, hourAt, isFresh, parseAlerts, parseHourly, parseObservation, parseRecentObservations, parsePeriods, snowNext24h, tempNow } from './weather';

describe('weather parsing', () => {
  it('reads forecast periods', () => {
    const p = parsePeriods({
      properties: {
        periods: [
          { name: 'Today', temperature: 41, temperatureUnit: 'F', windSpeed: '5 to 10 mph', windDirection: 'SW', shortForecast: 'Sunny', isDaytime: true },
        ],
      },
    });
    expect(p[0]).toMatchObject({ name: 'Today', temperature: 41, wind: '5 to 10 mph SW', short: 'Sunny' });
    expect(parsePeriods(null)).toEqual([]);
  });

  it('adds up snowfall over the next 24 hours', () => {
    const now = new Date('2026-01-15T12:00:00Z');
    const grid = {
      properties: {
        snowfallAmount: {
          uom: 'wmoUnit:mm',
          values: [
            { validTime: '2026-01-15T06:00:00+00:00/PT6H', value: 50 }, // before the window
            { validTime: '2026-01-15T12:00:00+00:00/PT6H', value: 25.4 }, // all in
            { validTime: '2026-01-16T06:00:00+00:00/PT12H', value: 50.8 }, // half in
            { validTime: '2026-01-17T00:00:00+00:00/PT6H', value: 100 }, // after
          ],
        },
      },
    };
    expect(snowNext24h(grid, now)).toBe(2);
    expect(snowNext24h({}, now)).toBeNull();
    expect(durationHours('P1DT6H')).toBe(30);
  });

  it('converts a station observation', () => {
    const o = parseObservation({
      properties: {
        timestamp: '2026-01-15T11:50:00+00:00',
        textDescription: 'Light Snow',
        temperature: { value: -2, unitCode: 'wmoUnit:degC' },
        windSpeed: { value: 20, unitCode: 'wmoUnit:km_h-1' },
        windDirection: { value: 265 },
      },
    });
    expect(o).toMatchObject({ tempF: 28, windMph: 12, windFrom: 'west', text: 'Light Snow' });
    expect(isFresh(o, new Date('2026-01-15T12:30:00Z'))).toBe(true);
    expect(isFresh(o, new Date('2026-01-15T16:00:00Z'))).toBe(false);
    expect(parseObservation({ properties: { temperature: { value: null } } })).toBeNull();
    expect(compass(0)).toBe('north');
    expect(compass(350)).toBe('north');
  });

  it('reads alerts', () => {
    expect(
      parseAlerts({ features: [{ properties: { event: 'Winter Storm Warning', headline: 'Until 4 AM' } }, {}] }),
    ).toEqual([{ event: 'Winter Storm Warning', headline: 'Until 4 AM' }]);
  });
});

describe('the temperature right now', () => {
  const now = new Date('2026-12-27T15:47:00Z'); // 7:47 AM Pacific
  const reading = (at: string, c: number | null, text = 'Clear') => ({ properties: { timestamp: at, textDescription: text, temperature: { value: c, unitCode: 'wmoUnit:degC' }, windSpeed: { value: 5, unitCode: 'wmoUnit:km_h-1' }, windDirection: { value: 90 } } });
  const hourly = { properties: { periods: [
    { startTime: '2026-12-27T06:00:00-08:00', endTime: '2026-12-27T07:00:00-08:00', temperature: 24, temperatureUnit: 'F', shortForecast: 'Clear' },
    { startTime: '2026-12-27T07:00:00-08:00', endTime: '2026-12-27T08:00:00-08:00', temperature: 26, temperatureUnit: 'F', shortForecast: 'Sunny' },
    { startTime: '2026-12-27T08:00:00-08:00', endTime: '2026-12-27T09:00:00-08:00', temperature: 31, temperatureUnit: 'F', shortForecast: 'Sunny' },
  ] } };
  const today = [{ name: 'Today', temperature: 53, unit: 'F', wind: '5 mph W', short: 'Sunny', isDaytime: true }];
  const weather = (observation: any, hours = parseHourly(hourly)) => ({ ok: true, periods: today, snow24hIn: 0, observation, hourly: hours, alerts: [] });

  it('uses the newest station reading that has a temperature', () => {
    const obs = parseRecentObservations({ features: [reading('2026-12-27T15:35:00Z', null), reading('2026-12-27T15:15:00Z', -4), reading('2026-12-27T14:55:00Z', -5)] });
    expect(obs).toMatchObject({ tempF: 25, at: '2026-12-27T15:15:00Z' });
    expect(tempNow(weather(obs), now)).toEqual({ tempF: 25, from: 'station' });
    // Out of order, and with rubbish mixed in.
    expect(parseRecentObservations({ features: [reading('2026-12-27T14:55:00Z', -5), {}, reading('2026-12-27T15:15:00Z', -4)] })?.tempF).toBe(25);
    expect(parseRecentObservations({})).toBeNull();
  });

  it('falls back to the forecast for this hour, never to the day\'s high', () => {
    // The bug of Dec 27: station silent at 7:47 AM, and the page showed the day's high of 53.
    expect(tempNow(weather(null), now)).toEqual({ tempF: 26, from: 'hourly' });
    const noTemp = parseRecentObservations({ features: [reading('2026-12-27T15:35:00Z', null)] });
    expect(tempNow(weather(noTemp), now)).toEqual({ tempF: 26, from: 'hourly' });
    // A reading more than two hours old is not "now".
    const stale = parseRecentObservations({ features: [reading('2026-12-27T12:00:00Z', 10)] });
    expect(tempNow(weather(stale), now)).toEqual({ tempF: 26, from: 'hourly' });
  });

  it('shows nothing when there is neither a reading nor an hour to quote', () => {
    expect(tempNow(weather(null, []), now)).toEqual({ tempF: null, from: null });
    expect(tempNow(weather(null, parseHourly(hourly)), new Date('2026-12-28T15:00:00Z'))).toEqual({ tempF: null, from: null });
    expect(tempNow({ ok: false, periods: [], snow24hIn: null, observation: null, alerts: [] }, now)).toEqual({ tempF: null, from: null });
  });

  it('reads the hourly forecast, converting Celsius if it ever arrives that way', () => {
    expect(hourAt(parseHourly(hourly), now)).toMatchObject({ tempF: 26, short: 'Sunny' });
    expect(parseHourly({ properties: { periods: [{ startTime: '2026-12-27T07:00:00-08:00', endTime: '2026-12-27T08:00:00-08:00', temperature: -3, temperatureUnit: 'C' }] } })[0].tempF).toBe(27);
    expect(parseHourly({})).toEqual([]);
  });
});
