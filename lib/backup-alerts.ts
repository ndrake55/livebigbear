import { getSql } from './db';
import { type Trip, WAYS } from './drivetime';
import { type BackupLevel, isQuiet, type Prefs } from './prefs';
import { sendText } from './sms';
import { pacificParts } from './storm-mail';
import { ensureTextTables, type Reader, readers, type TextRun, textsOn } from './text-plan';

/**
 * Backup alerts (Dec 31, 2026): a text when the drive up or down the hill is running much slower
 * than usual, so nobody finds out in the queue. The times are TomTom's, already fetched for the
 * site (lib/drivetime.ts). Nothing here asks TomTom.
 *
 * Who gets one:
 *  - Everyone on the text plan starts at "an hour or more slower than usual". That is rare and is
 *    news on the scale of a closure. They can turn it down to 30 or 15 minutes, or off.
 *
 * The rules that keep it respectful:
 *  - Two texts at most per backup, per person: one when it passes the delay they chose, and one
 *    when the drive is back to about its usual time. Nothing in between, however it moves.
 *  - Only a person who was told about a backup is told when it ends.
 *  - Their roads, days, pause, quiet hours and daily limit apply. One text of the daily limit is
 *    always left free for a road closing.
 *  - A way with a road Caltrans has closed gets no backup text: the closure alert covers it.
 *  - It runs only straight after a new set of drive times, so it never speaks from an old number.
 *  - A backup that is never seen to end (the checks stop overnight) is dropped quietly. No
 *    "back to usual" text is sent from a guess.
 *
 * A text says how much slower than usual and how long the whole drive is, as TomTom reports it.
 * It never says a road is open or clear.
 */
type Texter = (to: string, body: string) => Promise<void>;

/** A backup begins being tracked at the smallest delay anyone can choose. */
export const BACKUP_START = 15;
/** It has ended when the delay is back under this. Lower than the start, so it does not flap. */
export const BACKUP_END = 10;
/** With no reading for this long, a backup is dropped without a text. */
export const BACKUP_STALE_MINUTES = 150;

const SHORT: Record<string, string> = { '330': 'Hwy 330', crestline: 'Hwy 18 through Crestline', '38': 'Hwy 38', back: 'Hwy 18 from Lucerne Valley' };
/** The three ways up from the valley side can stand in for each other. The desert side cannot. */
const FRONT = ['330', 'crestline', '38'];

let ready: Promise<void> | null = null;
export function ensureBackupTables(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    await ensureTextTables();
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS drive_backups (
        way TEXT NOT NULL,
        dir TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        seen_at TIMESTAMPTZ NOT NULL,
        worst INT NOT NULL,
        ended_at TIMESTAMPTZ,
        PRIMARY KEY (way, dir, started_at)
      )`;
    await sql`
      CREATE TABLE IF NOT EXISTS backup_text_log (
        way TEXT NOT NULL,
        dir TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        subscriber BIGINT NOT NULL,
        stage TEXT NOT NULL,
        at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (way, dir, started_at, subscriber, stage)
      )`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
export const resetBackupTablesForTests = () => {
  ready = null;
};

const span = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} hr` : `${h} hr ${m} min`;
};
const hill = (dir: Trip['dir']) => (dir === 'up' ? 'up the hill' : 'down the hill');
const TAIL = ' livebigbear.com Reply STOP to end.';

/** "Hwy 330 up the hill is about 45 min slower than usual: 1 hr 35 min from Highland. Hwy 38: usual time." */
export function backupText(trip: Trip, others: Trip[]): string {
  const way = WAYS.find((w) => w.id === trip.way);
  const ends = trip.dir === 'up' ? `from ${way?.from ?? 'the bottom'}` : `to ${way?.from ?? 'the bottom'}`;
  let body = `Live Big Bear: ${SHORT[trip.way] ?? trip.way} ${hill(trip.dir)} is about ${span(trip.delay)} slower than usual: ${span(trip.minutes)} ${ends}.`;
  // Another way up or down on the same side that is at its usual time, if there is one and it fits.
  const other = FRONT.includes(trip.way) ? others.find((t) => t.dir === trip.dir && t.way !== trip.way && FRONT.includes(t.way) && t.onWay && t.pace === 'normal' && t.delay < BACKUP_END) : undefined;
  const more = other ? ` ${SHORT[other.way]}: usual time.` : '';
  if (other && (body + more + TAIL).length <= 160) body += more;
  return body + TAIL;
}
export const backupOverText = (trip: Trip) => {
  const way = WAYS.find((w) => w.id === trip.way);
  return `Live Big Bear: ${SHORT[trip.way] ?? trip.way} ${hill(trip.dir)} is back to about its usual time: ${span(trip.minutes)} ${trip.dir === 'up' ? 'from' : 'to'} ${way?.from ?? 'the bottom'}.${TAIL}`;
};

/** Does this person hear about backups on this way today, at this hour? The delay is checked separately. */
export function backupFor(prefs: Prefs, wayId: string, today: string, weekday: number, hour: number): boolean {
  if (prefs.textBackup === 0) return false;
  if (prefs.pauseUntil && today < prefs.pauseUntil) return false;
  if (prefs.days.length > 0 && !prefs.days.includes(weekday)) return false;
  if (isQuiet(prefs, hour)) return false;
  const legs = WAYS.find((w) => w.id === wayId)?.legs ?? [];
  return prefs.roads.length === 0 || legs.some((l) => prefs.roads.includes(l));
}

export interface BackupRun extends TextRun {
  /** Backups being tracked after this check. */
  open: number;
  note?: string;
}

/**
 * Runs once after each new set of drive times. `trips` is that set; `closed` is the road ids
 * Caltrans reports closed.
 */
export async function runBackupAlerts(trips: Trip[], closed: string[], now: Date, o: { send?: Texter; on?: boolean } = {}): Promise<BackupRun> {
  const run: BackupRun = { sent: 0, failed: 0, capped: 0, open: 0 };
  if (process.env.BACKUP_TEXTS === 'off' || process.env.TEXT_ALERTS === 'off') return { ...run, note: 'Switched off.' };
  if (!(o.on ?? textsOn())) return { ...run, note: 'Text alerts are not set up.' };
  await ensureBackupTables();
  const sql = getSql();
  const at = now.toISOString();
  const send = o.send ?? sendText;
  const { date, hour } = pacificParts(now);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const people = (await readers()).filter((r) => r.prefs.textBackup !== 0);

  // Backups nobody has had a reading for in a long while (the checks stop overnight) end quietly.
  await sql`UPDATE drive_backups SET ended_at = ${at}::timestamptz WHERE ended_at IS NULL AND seen_at < ${at}::timestamptz - make_interval(mins => ${BACKUP_STALE_MINUTES})`;

  for (const trip of trips) {
    // A trip TomTom routed another way says nothing about this way: leave any backup as it is.
    if (!trip.onWay) continue;
    const way = WAYS.find((w) => w.id === trip.way);
    if (!way) continue;
    const shut = way.legs.some((l) => closed.includes(l));
    const open = (await sql`SELECT started_at FROM drive_backups WHERE way = ${trip.way} AND dir = ${trip.dir} AND ended_at IS NULL`)[0];
    const started: string | null = open ? new Date(open.started_at).toISOString() : null;

    if (started && (trip.delay < BACKUP_END || shut)) {
      await sql`UPDATE drive_backups SET ended_at = ${at}::timestamptz WHERE way = ${trip.way} AND dir = ${trip.dir} AND started_at = ${started}::timestamptz`;
      // A closed road is the closure alert's news, not "back to usual".
      if (shut) continue;
      const told = await sql`SELECT subscriber FROM backup_text_log WHERE way = ${trip.way} AND dir = ${trip.dir} AND started_at = ${started}::timestamptz AND stage = 'start'`;
      for (const r of people.filter((p) => told.some((t) => String(t.subscriber) === p.id))) {
        if (!backupFor(r.prefs, trip.way, date, weekday, hour)) continue;
        await backupTextOnce(r, trip, started, 'over', date, backupOverText(trip), send, run, 0);
      }
      continue;
    }
    if (shut || trip.delay < BACKUP_START) continue;

    const key = started ?? at;
    if (started) await sql`UPDATE drive_backups SET seen_at = ${at}::timestamptz, worst = GREATEST(worst, ${trip.delay}) WHERE way = ${trip.way} AND dir = ${trip.dir} AND started_at = ${started}::timestamptz`;
    else await sql`INSERT INTO drive_backups (way, dir, started_at, seen_at, worst) VALUES (${trip.way}, ${trip.dir}, ${at}::timestamptz, ${at}::timestamptz, ${trip.delay})`;
    for (const r of people) {
      if (trip.delay < r.prefs.textBackup) continue;
      if (!backupFor(r.prefs, trip.way, date, weekday, hour)) continue;
      await backupTextOnce(r, trip, key, 'start', date, backupText(trip, trips), send, run, 1);
    }
  }
  run.open = Number((await sql`SELECT count(*)::int AS n FROM drive_backups WHERE ended_at IS NULL`)[0].n);
  // Housekeeping: 30 days of history is plenty.
  await sql`DELETE FROM backup_text_log WHERE at < ${at}::timestamptz - interval '30 days'`;
  await sql`DELETE FROM drive_backups WHERE ended_at IS NOT NULL AND ended_at < ${at}::timestamptz - interval '30 days'`;
  return run;
}

/** One text per stage of one backup per person. `keepFree` texts of the daily limit are left unused. */
async function backupTextOnce(r: Reader, trip: Trip, started: string, stage: 'start' | 'over', day: string, body: string, send: Texter, run: TextRun, keepFree: number): Promise<void> {
  const sql = getSql();
  if ((await sql`SELECT 1 FROM backup_text_log WHERE way = ${trip.way} AND dir = ${trip.dir} AND started_at = ${started}::timestamptz AND subscriber = ${r.id}::bigint AND stage = ${stage}`).length > 0) return;
  const used = await sql`SELECT count(*)::int AS n FROM text_log WHERE subscriber = ${r.id}::bigint AND day = ${day}`;
  if (used[0].n >= r.prefs.textCap - keepFree) {
    run.capped++;
    return;
  }
  // Claimed before sending, so a check that is cut off cannot text the same thing twice.
  const claimed = await sql`INSERT INTO backup_text_log (way, dir, started_at, subscriber, stage) VALUES (${trip.way}, ${trip.dir}, ${started}::timestamptz, ${r.id}::bigint, ${stage}) ON CONFLICT DO NOTHING RETURNING way`;
  if (claimed.length === 0) return;
  await sql`INSERT INTO text_log (subscriber, kind, day) VALUES (${r.id}::bigint, ${`backup-${stage}`}, ${day})`;
  try {
    await send(r.phone, body);
    run.sent++;
  } catch {
    run.failed++;
  }
}

export type { BackupLevel };
