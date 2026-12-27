import { gunzipSync, gzipSync } from 'node:zlib';
import { getSql, noteProblem, readProblem, type Sql } from './db';
import { pacificParts } from './storm-mail';

/**
 * A nightly copy of everything that cannot be rebuilt, kept outside the database in a private
 * Vercel Blob store. The database's own restore history is only a few hours on the free plan,
 * so this is the copy that survives a deleted branch or a bad change noticed the next day.
 *
 * Each night's file is deleted by the store after KEEP_DAYS days.
 */
export const BACKUP_TABLES = ['email_subscribers', 'email_sends', 'route_status_log', 'text_log', 'item_ratings', 'partners', 'partner_days', 'referrals', 'host_accounts', 'host_days'] as const;
export const KEEP_DAYS = 30;
/** Runs once a day, on the first scheduled check at or after this hour, Pacific. */
export const BACKUP_HOUR = 2;

export const backupOn = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

export interface Dump {
  version: 1;
  madeAt: string;
  /** Rows per table. A table that does not exist yet is left out and listed in `missing`. */
  tables: Record<string, Record<string, unknown>[]>;
  missing: string[];
}

/** The database driver only accepts the form a template literal makes, so build that form by hand. */
const tpl = (parts: string[]) => Object.assign([...parts], { raw: [...parts] }) as unknown as TemplateStringsArray;

/** Reads every backed-up table. A table the app has not created yet is not an error. */
export async function makeDump(now: Date, sql: Sql = getSql()): Promise<Dump> {
  const dump: Dump = { version: 1, madeAt: now.toISOString(), tables: {}, missing: [] };
  for (const table of BACKUP_TABLES) {
    try {
      // The table names are the fixed list above, never anything a visitor sent.
      dump.tables[table] = await sql(tpl([`SELECT * FROM ${table}`]));
    } catch {
      dump.missing.push(table);
    }
  }
  return dump;
}

export const pack = (dump: Dump): Buffer => gzipSync(Buffer.from(JSON.stringify(dump)));
export function unpack(bytes: Buffer | Uint8Array): Dump {
  const dump = JSON.parse(gunzipSync(bytes).toString('utf8')) as Dump;
  if (dump.version !== 1 || typeof dump.tables !== 'object') throw new Error('Not a backup file this version can read.');
  return dump;
}

/**
 * Puts a backup's rows back. It only adds rows that are missing: a row already there is left
 * as it is, and nothing is ever removed, so restoring twice or over live data is harmless.
 * The tables must already exist (the app creates them as it runs).
 */
export async function restoreDump(dump: Dump, sql: Sql = getSql()): Promise<Record<string, number>> {
  const added: Record<string, number> = {};
  for (const table of BACKUP_TABLES) {
    const rows = dump.tables[table];
    if (!rows || rows.length === 0) continue;
    added[table] = 0;
    for (const row of rows) {
      const cols = Object.keys(row);
      // OVERRIDING SYSTEM VALUE lets a row keep its own id in a table whose ids the database
      // normally hands out. Without it the database refuses the row.
      const text = `INSERT INTO ${table} (${cols.join(', ')}) OVERRIDING SYSTEM VALUE VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) ON CONFLICT DO NOTHING RETURNING 1`;
      const parts = text.split(/\$\d+/);
      const values = cols.map((c) => {
        const v = row[c];
        return v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
      });
      const done = await sql(tpl(parts), ...values);
      added[table] += done.length;
    }
    // Move the id counter past the restored rows, so the next new row does not reuse an id.
    if ('id' in rows[0]) {
      await sql(tpl([`SELECT setval(pg_get_serial_sequence('${table}', 'id'), GREATEST((SELECT max(id) FROM ${table}), 1)) WHERE pg_get_serial_sequence('${table}', 'id') IS NOT NULL`]));
    }
  }
  return added;
}

export interface Store {
  put: (name: string, bytes: Buffer) => Promise<void>;
}

const blobStore: Store = {
  async put(name, bytes) {
    const { put } = await import('@vercel/blob');
    await put(name, bytes, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/gzip', ttlDays: KEEP_DAYS });
  },
};

export interface BackupNote {
  date: string;
  at: string;
  bytes: number;
  rows: number;
  missing: string[];
}

const NOTE = 'backup';
const NOTE_ERROR = 'backup-error';

export async function lastBackup(): Promise<BackupNote | null> {
  const note = await readProblem(NOTE);
  try {
    return note ? (JSON.parse(note.value) as BackupNote) : null;
  } catch {
    return null;
  }
}
export const lastBackupError = () => readProblem(NOTE_ERROR);

/**
 * Called on every scheduled check. Does the day's backup once, on the first check at or after
 * BACKUP_HOUR, and again later the same day only if that one failed.
 */
export async function runBackup(now: Date, store: Store = blobStore): Promise<BackupNote | string> {
  if (!backupOn()) return 'Backup storage is not connected.';
  const { date, hour } = pacificParts(now);
  if (hour < BACKUP_HOUR) return 'Not time yet.';
  const last = await lastBackup();
  if (last?.date === date) return 'Already done today.';
  try {
    const dump = await makeDump(now);
    const bytes = pack(dump);
    await store.put(`backups/${date}.json.gz`, bytes);
    const note: BackupNote = { date, at: now.toISOString(), bytes: bytes.length, rows: Object.values(dump.tables).reduce((n, r) => n + r.length, 0), missing: dump.missing };
    await noteProblem(NOTE, JSON.stringify(note));
    return note;
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    await noteProblem(NOTE_ERROR, message);
    return `Backup failed: ${message}`;
  }
}

/**
 * Writes one tiny file to prove the store accepts writes from this deployment. Used by the data
 * check page, at most once an hour, so a problem shows up before a backup is ever needed.
 */
export async function storeCheck(now: Date, store: Store = blobStore): Promise<{ ok: boolean; detail: string }> {
  if (!backupOn()) return { ok: false, detail: 'Backup storage is not connected to this project.' };
  const held = await readProblem('backup-check');
  if (held && now.getTime() - held.at.getTime() < 3_600_000) return { ok: held.value === 'ok', detail: held.value === 'ok' ? 'The store accepted a test file within the last hour.' : held.value };
  try {
    await store.put('checks/last-write-test.txt', Buffer.from(`Write test at ${now.toISOString()}`));
    await noteProblem('backup-check', 'ok');
    return { ok: true, detail: 'The store accepted a test file just now.' };
  } catch (e) {
    const detail = `The store refused a test file: ${e instanceof Error ? e.message : 'unknown error'}`;
    await noteProblem('backup-check', detail);
    return { ok: false, detail };
  }
}
