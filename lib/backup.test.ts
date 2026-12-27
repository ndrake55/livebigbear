import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_TABLES, lastBackup, lastBackupError, makeDump, pack, restoreDump, runBackup, storeCheck, unpack, type Store } from './backup';
import { setSqlForTests, type Sql } from './db';

const at = (hhmm: string, day = 15) => new Date(`2027-01-${day}T${hhmm}:00-08:00`);

describe('backup', () => {
  let pg: PGlite;
  let sql: Sql;
  const saved: { name: string; bytes: Buffer }[] = [];
  let fail = false;
  const store: Store = {
    async put(name, bytes) {
      if (fail) throw new Error('store is down');
      saved.push({ name, bytes });
    },
  };
  // The id columns are made the way the app makes them, so the restore is tested against the real shape.
  const tables = `
    CREATE TABLE email_subscribers (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email TEXT UNIQUE NOT NULL, status TEXT NOT NULL, prefs JSONB NOT NULL DEFAULT '{}', phone TEXT, text_status TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE text_log (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, subscriber BIGINT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL);
    CREATE TABLE item_ratings (item TEXT NOT NULL, voter TEXT NOT NULL, stars INT NOT NULL, PRIMARY KEY (item, voter));`;
  beforeAll(async () => {
    pg = new PGlite();
    sql = async (strings, ...values) => {
      const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
      return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
    };
    setSqlForTests(sql);
  });
  afterAll(async () => {
    setSqlForTests(null);
    await pg.close();
  });
  beforeEach(async () => {
    await pg.exec('DROP TABLE IF EXISTS email_subscribers; DROP TABLE IF EXISTS text_log; DROP TABLE IF EXISTS item_ratings; DROP TABLE IF EXISTS app_notes;');
    await pg.exec(tables);
    await pg.exec(`
      INSERT INTO email_subscribers (email, status, prefs, phone, text_status, created_at) VALUES ('a@example.com', 'confirmed', '{"days":[1,2],"roads":["330"]}', '+15555550100', 'active', '2027-01-02T03:04:05Z'), ('b@example.com', 'pending', '{}', NULL, NULL, '2027-01-03T00:00:00Z');
      INSERT INTO text_log (subscriber, kind, day) VALUES (1, 'change', '2027-01-14');
      INSERT INTO item_ratings VALUES ('trail:castle-rock', 'v1', 5);`);
    saved.length = 0;
    fail = false;
    process.env.BLOB_STORE_ID = 'store_test';
  });

  it('copies every table that exists and lists the ones that do not yet', async () => {
    const dump = await makeDump(at('02:00'));
    expect(Object.keys(dump.tables).sort()).toEqual(['email_subscribers', 'item_ratings', 'text_log']);
    expect(dump.missing.sort()).toEqual(['email_sends', 'host_accounts', 'host_days', 'partner_days', 'partners', 'referrals', 'route_status_log']);
    expect(dump.tables.email_subscribers).toHaveLength(2);
    expect(new Set([...Object.keys(dump.tables), ...dump.missing])).toEqual(new Set(BACKUP_TABLES));
  });

  it('restores into an emptied database with the same ids, and new rows carry on after them', async () => {
    const dump = unpack(pack(await makeDump(at('02:00'))));
    // The disaster: the tables are there but empty, and the id counters are back at the start.
    await pg.exec('DROP TABLE email_subscribers; DROP TABLE text_log; DROP TABLE item_ratings;');
    await pg.exec(tables);
    expect(await restoreDump(dump)).toEqual({ email_subscribers: 2, text_log: 1, item_ratings: 1 });
    const people = (await pg.query('SELECT id, email, status, prefs, phone, created_at FROM email_subscribers ORDER BY id')).rows as any[];
    expect(people.map((p) => [Number(p.id), p.email, p.status, p.phone])).toEqual([[1, 'a@example.com', 'confirmed', '+15555550100'], [2, 'b@example.com', 'pending', null]]);
    expect(people[0].prefs).toEqual({ days: [1, 2], roads: ['330'] });
    expect(new Date(people[0].created_at).toISOString()).toBe('2027-01-02T03:04:05.000Z');
    // A signup after the restore must get a fresh id, not one a restored person already has.
    await pg.exec(`INSERT INTO email_subscribers (email, status) VALUES ('c@example.com', 'pending')`);
    const next = (await pg.query(`SELECT id FROM email_subscribers WHERE email = 'c@example.com'`)).rows as any[];
    expect(Number(next[0].id)).toBe(3);
  });

  it('never changes or removes a row that is already there', async () => {
    const dump = await makeDump(at('02:00'));
    await pg.exec(`UPDATE email_subscribers SET status = 'unsubscribed' WHERE email = 'a@example.com'`);
    await pg.exec(`INSERT INTO email_subscribers (email, status) VALUES ('new@example.com', 'confirmed')`);
    expect(await restoreDump(dump)).toEqual({ email_subscribers: 0, text_log: 0, item_ratings: 0 });
    const rows = (await pg.query('SELECT email, status FROM email_subscribers ORDER BY id')).rows as any[];
    expect(rows).toEqual([
      { email: 'a@example.com', status: 'unsubscribed' },
      { email: 'b@example.com', status: 'pending' },
      { email: 'new@example.com', status: 'confirmed' },
    ]);
  });

  it('runs once a night, at or after 2 AM, and again only if it failed', async () => {
    expect(await runBackup(at('01:50'), store)).toBe('Not time yet.');
    const first = await runBackup(at('02:00'), store);
    expect(typeof first).toBe('object');
    expect(saved.map((s) => s.name)).toEqual(['backups/2027-01-15.json.gz']);
    expect(unpack(saved[0].bytes).tables.email_subscribers).toHaveLength(2);
    expect(await runBackup(at('02:10'), store)).toBe('Already done today.');
    expect((await lastBackup())?.rows).toBe(4);
    fail = true;
    expect(await runBackup(at('02:00', 16), store)).toBe('Backup failed: store is down');
    expect((await lastBackupError())?.value).toBe('store is down');
    fail = false;
    expect(typeof (await runBackup(at('02:10', 16), store))).toBe('object');
    expect(saved).toHaveLength(2);
  });

  it('does nothing when no store is connected', async () => {
    delete process.env.BLOB_STORE_ID;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect(await runBackup(at('02:00'), store)).toBe('Backup storage is not connected.');
    expect((await storeCheck(at('02:00'), store)).ok).toBe(false);
    expect(saved).toHaveLength(0);
  });

  it('proves the store takes writes, at most once an hour', async () => {
    expect((await storeCheck(at('09:00'), store)).ok).toBe(true);
    expect(saved).toHaveLength(1);
    await storeCheck(new Date(), store);
    expect(saved.length).toBeLessThanOrEqual(2);
  });
});
