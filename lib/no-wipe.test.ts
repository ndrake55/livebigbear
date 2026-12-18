import { describe, expect, it } from 'vitest';
// @ts-expect-error A plain script with no type file.
import { findWipes, scan } from '../scripts/check-no-wipe.mjs';

describe('the data safety check', () => {
  it('catches every way of wiping or reshaping a table', () => {
    expect(findWipes('await sql`DROP TABLE email_subscribers`')).toEqual(['DROP TABLE']);
    expect(findWipes('await sql`drop table if exists push_subs`')).toEqual(['DROP TABLE']);
    expect(findWipes('await sql`TRUNCATE text_plans`')).toEqual(['TRUNCATE']);
    expect(findWipes('await sql`ALTER TABLE email_subscribers DROP COLUMN prefs`')).toEqual(['DROP COLUMN']);
    expect(findWipes('await sql`ALTER TABLE email_subscribers RENAME TO old_subscribers`')).toEqual(['RENAME (table or column)']);
    expect(findWipes('await sql`ALTER TABLE push_subs RENAME COLUMN auth TO secret`')).toEqual(['RENAME (table or column)']);
    expect(findWipes('await sql`DELETE FROM email_subscribers`')).toEqual(['DELETE without WHERE']);
    expect(findWipes('await sql`DROP SCHEMA public CASCADE`')).toEqual(['DROP SCHEMA']);
  });
  it('lets the ordinary commands through', () => {
    expect(findWipes('await sql`CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY)`')).toEqual([]);
    expect(findWipes('await sql`ALTER TABLE chp_blockages ADD COLUMN IF NOT EXISTS pushed_at TIMESTAMPTZ`')).toEqual([]);
    expect(findWipes('await sql`DELETE FROM push_subs WHERE endpoint = ${endpoint}`')).toEqual([]);
    expect(findWipes("await sql`DELETE FROM email_rate WHERE at < now() - interval '1 day'`")).toEqual([]);
    expect(findWipes('const dropdown = "truncated text"; // drop the table of contents')).toEqual([]);
  });
  it('finds nothing in the app as it stands', () => {
    expect(scan(process.cwd())).toEqual([]);
  });
});
