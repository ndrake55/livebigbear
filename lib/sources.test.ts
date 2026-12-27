import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOURCES } from './sources';

describe('the list of data sources', () => {
  it('gives every source a name, a publisher, a refresh time, a caution and a link to the original', () => {
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
    for (const s of SOURCES) {
      for (const field of [s.what, s.from, s.how, s.limits, s.urlName]) expect(field.length, s.id).toBeGreaterThan(3);
      expect(s.url, s.id).toMatch(/^https:\/\//);
      expect(s.pages.length, s.id).toBeGreaterThan(0);
    }
  });
  // The times on the page must match the code that fetches each source.
  it.each([
    ['chains', 'every 2 minutes', 'lib/caltrans.ts', 'revalidate: 120'],
    ['chp', 'every minute', 'lib/chp.ts', 'revalidate: 60'],
    ['signs', 'every 2 minutes', 'lib/signs.ts', 'revalidate: 120'],
    ['drive', 'every 40 minutes, from 5 AM to 11 PM', 'lib/drivetime.ts', 'REFRESH_MINUTES = 40;\nexport const FIRST_HOUR = 5;\nexport const LAST_HOUR = 23;'],
    ['cameras', 'every 5 minutes', 'lib/cameras.ts', 'revalidate: 300'],
    ['fires', 'every 5 minutes', 'lib/fires.ts', 'revalidate: 300'],
    ['air', 'every 30 minutes', 'lib/air.ts', 'revalidate: 1800'],
    ['lake', 'hourly', 'lib/lake.ts', 'revalidate: 3600'],
    ['snow', 'every 3 hours', 'lib/snowpack.ts', 'revalidate: 3 * 3600'],
    ['trails', 'every 6 hours', 'lib/arcgis.ts', 'revalidate: 21600'],
    ['camping', 'every 6 hours', 'lib/camping.ts', 'revalidate: 21600'],
    ['weather', 'every 30 minutes, alerts every 5 minutes', 'lib/weather.ts', 'get(forecastUrl, 1800)'],
    ['now', 'every 10 minutes', 'lib/weather.ts', 'observations?limit=8`, 600)'],
  ])('%s says "%s", as the code does', (id, said, file, code) => {
    expect(SOURCES.find((s) => s.id === id)?.how).toContain(said);
    expect(readFileSync(file, 'utf8')).toContain(code);
  });
});
