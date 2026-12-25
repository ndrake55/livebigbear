import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_INCIDENTS } from './chp';
import type { Sql } from './db';
import { blockageChanges, INDEXNOW_KEY, lastPing, notePing, pagesFor, pingIndexNow } from './indexnow';
import { ROUTES } from './routes';

const roads = ROUTES.map((r) => ({ id: r.id, name: r.name, level: 'open' as const }));

describe('Bing change pings', () => {
  let pg: PGlite;
  let sql: Sql;
  beforeAll(async () => {
    pg = new PGlite();
    sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  });
  afterAll(() => pg.close());
  beforeEach(() => pg.exec('DROP TABLE IF EXISTS app_notes'));

  it('lists the pages for the roads that changed, and nothing when nothing changed', () => {
    expect(pagesFor([])).toEqual([]);
    expect(pagesFor(['38', '38', '18-back'])).toEqual(['/', '/now.json', '/map', '/roads/38', '/roads/18-back']);
    // Snow Valley's answer comes from the three roads on the way to it.
    expect(pagesFor(['330', '38'])).toEqual(['/', '/now.json', '/map', '/roads/330', '/roads/38', '/snow-valley']);
  });

  it('sends this site and its own key, not the Cajon one', async () => {
    let body: any;
    const result = await pingIndexNow(['/', '/roads/330'], (async (_url: any, init: any) => {
      body = JSON.parse(init.body);
      return { status: 202 };
    }) as any);
    expect(result).toEqual({ ok: true, urls: 2, note: 'Accepted (202).' });
    expect(body.host).toBe('www.livebigbear.com');
    expect(body.keyLocation).toBe('https://www.livebigbear.com/indexnow-key.txt');
    expect(body.urlList).toEqual(['https://www.livebigbear.com/', 'https://www.livebigbear.com/roads/330']);
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(INDEXNOW_KEY).not.toBe('b5d28ae4087c6ef23088ea85c632140a');
  });

  it('never throws when the ping fails', async () => {
    const result = await pingIndexNow(['/'], (async () => {
      throw new Error('offline');
    }) as any);
    expect(result.ok).toBe(false);
  });

  it('notices a full blockage starting and clearing, once each', async () => {
    const quiet = { ok: true, incidents: [] };
    const blocked = { ok: true, incidents: SAMPLE_INCIDENTS };
    expect(await blockageChanges(roads, quiet, sql)).toEqual([]);
    expect(await blockageChanges(roads, blocked, sql)).toEqual(['330']);
    expect(await blockageChanges(roads, blocked, sql)).toEqual([]);
    expect(await blockageChanges(roads, quiet, sql)).toEqual(['330']);
  });

  it('does not read a CHP outage as a blockage clearing', async () => {
    const blocked = { ok: true, incidents: SAMPLE_INCIDENTS };
    await blockageChanges(roads, blocked, sql);
    expect(await blockageChanges(roads, { ok: false, incidents: [] }, sql)).toEqual([]);
    // CHP comes back with the road still blocked: nothing changed.
    expect(await blockageChanges(roads, blocked, sql)).toEqual([]);
  });

  it('keeps the last ping and a count for the data check page', async () => {
    await notePing({ ok: true, urls: 4, note: 'Accepted (200).' }, new Date('2027-01-16T16:00:00Z'), sql);
    await notePing({ ok: false, urls: 5, note: 'Refused (403).' }, new Date('2027-01-16T17:00:00Z'), sql);
    expect(await lastPing(sql)).toEqual({ ok: false, urls: 5, note: 'Refused (403).', at: '2027-01-16T17:00:00.000Z', total: 2 });
  });
});
