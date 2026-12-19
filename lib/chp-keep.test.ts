import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAMPLE_INCIDENTS } from './chp';
import { KEEP_MINUTES, readLastGood, saveLastGood } from './chp-keep';
import type { Sql } from './db';

describe('keeping the last good CHP list through a blip', () => {
  let pg: PGlite;
  let sql: Sql;
  const at = (min: number) => new Date(Date.UTC(2027, 0, 16, 1, min));
  beforeAll(async () => {
    pg = new PGlite();
    sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  });
  afterAll(async () => {
    await pg.close();
  });

  it('has nothing to give before the first good read', async () => {
    expect(await readLastGood(at(0), sql)).toBeNull();
  });
  it('gives the list back, with the time CHP last answered, for ten minutes', async () => {
    await saveLastGood(SAMPLE_INCIDENTS, at(0), sql);
    expect(await readLastGood(at(3), sql)).toEqual({ incidents: SAMPLE_INCIDENTS, at: at(0).toISOString() });
    expect((await readLastGood(at(KEEP_MINUTES), sql))?.incidents).toHaveLength(2);
  });
  it('stops after ten minutes, so an old crash is never shown as current', async () => {
    expect(await readLastGood(at(KEEP_MINUTES + 1), sql)).toBeNull();
  });
  it('keeps an empty list too: "nothing reported" is also worth remembering', async () => {
    await saveLastGood([], at(20), sql);
    expect(await readLastGood(at(22), sql)).toEqual({ incidents: [], at: at(20).toISOString() });
  });
  it('replaces the kept list with each good read', async () => {
    await saveLastGood(SAMPLE_INCIDENTS.slice(0, 1), at(30), sql);
    expect((await readLastGood(at(31), sql))?.incidents).toHaveLength(1);
    expect((await pg.query('SELECT count(*)::int AS n FROM app_notes')).rows).toEqual([{ n: 1 }]);
  });
  it('never words a missing answer as "no crashes"', () => {
    const page = readFileSync('app/incident-list.tsx', 'utf8');
    const down = page.slice(page.indexOf('if (!data.ok)'), page.indexOf('const kept'));
    expect(down).toContain('aren&apos;t available right now');
    expect(down).not.toMatch(/no crashes|no reported|none reported/i);
  });
});
