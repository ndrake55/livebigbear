import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getIncidents } from './chp';
import { setSqlForTests, type Sql } from './db';

const GOOD = `<State><Center ID = "INCC"><Dispatch ID = "INCC"><Log ID = "a"><LogTime>"Dec 19 2026 12:05PM"</LogTime><LogType>"1182-Trfc Collision-No Inj"</LogType><Location>"Sr38 / 2n01"</Location><LocationDesc>"EB"</LocationDesc><Area>"Arrowhead"</Area><LATLON>"34207246:116737757"</LATLON><LogDetails></LogDetails></Log></Dispatch></Center></State>`;

/** What happened on Dec 19, 2026: CHP answered 200 with an empty file for several minutes. */
describe('a blip at CHP', () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = new PGlite();
    const sql: Sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
    setSqlForTests(sql);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    setSqlForTests(null);
    await pg.close();
  });

  it('shows the last good list with its time, then gives up after ten minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T20:06:00Z'));
    let body = GOOD;
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }));

    const good = await getIncidents();
    expect(good.ok).toBe(true);
    expect(good.keptFrom).toBeUndefined();
    expect(good.incidents).toHaveLength(1);

    body = '';
    vi.setSystemTime(new Date('2026-12-19T20:10:00Z'));
    const blip = await getIncidents();
    expect(blip.ok).toBe(true);
    expect(blip.keptFrom).toBe('2026-12-19T20:06:00.000Z');
    expect(blip.incidents.map((i) => i.where)).toEqual(['Hwy 38 eastbound, at Forest Road 2N01']);
    expect(blip.error).toBe('CHP feed had no dispatch centers');

    vi.setSystemTime(new Date('2026-12-19T20:17:00Z'));
    const gone = await getIncidents();
    expect(gone.ok).toBe(false);
    expect(gone.incidents).toEqual([]);

    // CHP comes back: the fresh list replaces the kept one at once.
    body = GOOD;
    const back = await getIncidents();
    expect(back.ok).toBe(true);
    expect(back.keptFrom).toBeUndefined();
  });
});
