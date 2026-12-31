import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { runBackup } from '@/lib/backup';
import { runBackupAlerts } from '@/lib/backup-alerts';
import { getDriveTimes, refreshDriveTimes } from '@/lib/drivetime';
import { getIncidents } from '@/lib/chp';
import { type BlockageRun, runBlockageAlerts } from '@/lib/blockage-alerts';
import { cleanCrashTextLog, runCrashTexts } from '@/lib/crash-texts';
import { recordIncidents } from '@/lib/incident-log';
import { blockageChanges, indexNowOn, notePing, pagesFor, pingIndexNow } from '@/lib/indexnow';
import { getSnapshot } from '@/lib/caltrans';
import { hasDb, recordStatusChanges } from '@/lib/db';
import { liveGuestDeps } from '@/lib/guest-send';
import { runGuestAlerts, runGuestCleanup } from '@/lib/guests';
import { hostsOn } from '@/lib/hosts';
import { cleanApplications } from '@/lib/partner-applications';
import { COMMUNITIES } from '@/lib/communities';
import { isMailConfigured } from '@/lib/mailer';
import { runStormEmails } from '@/lib/storm-mail';
import { ensureEmailTables, purgeStale } from '@/lib/subscribers';
import { runMorningTexts, runTextAlerts, textsOn } from '@/lib/text-plan';
import { readyPaths, warmPages } from '@/lib/warm';
import { getWeather } from '@/lib/weather';
import { showSnow } from '@/lib/ski';
import { getSnowpack, snowpackLine } from '@/lib/snowpack';

// Five minutes, the most Vercel allows this job. Alerts go out one subscriber after another, so a
// large list needs the room: at 60 seconds, anyone not reached by then never got the alert.
export const maxDuration = 300;

export const dynamic = 'force-dynamic';

/** Runs on a schedule (see vercel.json). Saves each route's status so history builds up over time. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  // Cabin hosts' guests: stays that are over are ended, and old guest details deleted. This runs
  // first so it still happens on a check where Caltrans does not answer.
  let guestCleanup: unknown = 'Cabin hosts are switched off.';
  if (hostsOn() && hasDb()) guestCleanup = await runGuestCleanup(new Date()).catch((e) => ({ error: e instanceof Error ? e.message : 'cleanup error' }));
  // Partner applications never confirmed, and declined ones, go after 30 days.
  if (hasDb()) await cleanApplications(new Date()).catch(() => 0);
  const snap = await getSnapshot();
  if (!snap.ok) return NextResponse.json({ ok: false, error: snap.error }, { status: 502 });
  if (!hasDb()) return NextResponse.json({ ok: false, error: 'DATABASE_URL is not set' }, { status: 500 });
  try {
    const changes = await recordStatusChanges(snap.routes);
    const changed = changes.map((c) => c.id);
    // Housekeeping for email signups: drop week-old unconfirmed ones and old rate-limit rows.
    await ensureEmailTables();
    await purgeStale();
    // Storm-day emails: a morning summary when chains or closures are in effect, and an alert
    // when a road newly closes. A failure here must not break the status history above.
    let email: unknown = 'Email is not set up.';
    if (isMailConfigured()) {
      try {
        const weather = await getWeather(COMMUNITIES[0]).catch(() => null);
        // Snow on the ground goes in the morning summary when there is something to say. It is
        // an extra, so a failure here never holds up the email.
        const rightNow = new Date();
        const pack = await getSnowpack().catch(() => null);
        const ground = pack && showSnow(pack, rightNow) ? snowpackLine(pack) : '';
        email = await runStormEmails(snap.routes, changed, weather, rightNow, undefined, ground);
      } catch (e) {
        email = { error: e instanceof Error ? e.message : 'email error' };
      }
    }
    // Paid text alerts: road changes as they happen, and the morning summary by text.
    let texts: unknown = 'Text alerts are not set up.';
    if (textsOn()) {
      try {
        const now = new Date();
        texts = { changes: await runTextAlerts(snap.routes, changes, now), morning: await runMorningTexts(snap.routes, now) };
      } catch (e) {
        texts = { error: e instanceof Error ? e.message : 'text error' };
      }
    }
    // Crashes that block every lane of a road: CHP shows these, Caltrans does not. Email and text,
    // through the same lists and switches as the alerts above. See lib/blockage-alerts.ts.
    const chp = await getIncidents().catch(() => null);
    let blockages: unknown = 'CHP could not be read.';
    let blockageRun: BlockageRun | null = null;
    if (chp) {
      try {
        blockageRun = await runBlockageAlerts(snap.routes, chp, await getWeather(COMMUNITIES[0]).catch(() => null), new Date());
        blockages = blockageRun;
      } catch (e) {
        blockages = { error: e instanceof Error ? e.message : 'blockage alert error' };
      }
    }
    // A record of what CHP reported and what was done about it, for the owner page. It only
    // writes things down: a failure here changes nothing above.
    let incidentLog: unknown = 'CHP could not be read.';
    let crashTexts: unknown = 'CHP could not be read.';
    if (chp) incidentLog = await recordIncidents(chp, snap.routes.filter((r) => r.level === 'closed').map((r) => r.def.id), blockageRun, new Date()).catch((e) => ({ error: e instanceof Error ? e.message : 'incident log error' }));
    // Crash texts for subscribers who turned the crash setting up from its default. Off unless
    // chosen. It reads the incident log just written, so it runs after it. See lib/crash-texts.ts.
    if (chp) {
      const closedNow = snap.routes.filter((r) => r.level === 'closed').map((r) => r.def.id);
      crashTexts = await runCrashTexts(chp, closedNow, new Date()).catch((e) => ({ error: e instanceof Error ? e.message : 'crash text error' }));
      await cleanCrashTextLog(new Date()).catch(() => 0);
    }
    // Free alerts for cabin hosts' guests, after everyone on the paid plan has been told. A
    // failure here never holds up anything above.
    let guests: unknown = 'Cabin hosts are switched off.';
    if (hostsOn()) {
      try {
        guests = await runGuestAlerts(snap.routes, changes, new Date(), liveGuestDeps());
      } catch (e) {
        guests = { error: e instanceof Error ? e.message : 'guest alert error' };
      }
    }
    // Once a night, a copy of the tables that cannot be rebuilt goes to the private backup store.
    const backup = await runBackup(new Date()).catch((e) => `Backup error: ${e instanceof Error ? e.message : 'unknown'}`);
    // Drive times: asks TomTom only when the last answer is 40 minutes old, and never overnight.
    const drive = await refreshDriveTimes(new Date()).catch((e) => `Drive time error: ${e instanceof Error ? e.message.replace(/key=[^&\s]+/g, 'key=…') : 'unknown'}`);
    // Backup texts, only straight after a new set of drive times, so they never speak from an old number. See lib/backup-alerts.ts.
    let backups: unknown = 'No new drive times on this check.';
    if (drive.startsWith('Asked TomTom')) {
      backups = await getDriveTimes(undefined, new Date())
        .then((d): unknown => (d.ok ? runBackupAlerts(d.trips, snap.routes.filter((r) => r.level === 'closed').map((r) => r.def.id), new Date()) : 'Drive times could not be read.'))
        .catch((e) => ({ error: e instanceof Error ? e.message : 'backup alert error' }));
    }
    // Tell Bing which pages just changed, so search engines and assistants read the new answer now.
    // Only when a road's status changed, or a full blockage reported by CHP started or cleared.
    let indexNow: unknown = 'Nothing changed.';
    try {
      const blocked = !chp ? [] : await blockageChanges(snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level, since: r.since })), chp);
      const changedPages = pagesFor([...changed, ...blocked]);
      if (changedPages.length > 0) {
        if (indexNowOn()) {
          const ping = await pingIndexNow(changedPages);
          await notePing(ping).catch(() => undefined);
          indexNow = ping;
        } else indexNow = 'Off outside the live site.';
      }
    } catch (e) {
      indexNow = { error: e instanceof Error ? e.message : 'ping error' };
    }
    // The built-ahead pages are marked out of date and asked for here, so the first visitor after a
    // quiet stretch is not handed an old copy. Only the live site asks itself.
    let pages: unknown = 'Not the live site.';
    try {
      for (const path of readyPaths()) revalidatePath(path);
      if (process.env.VERCEL_ENV === 'production') pages = await warmPages();
    } catch (e) {
      pages = { error: e instanceof Error ? e.message : 'refresh error' };
    }
    return NextResponse.json({ ok: true, changed, email, texts, blockages, incidentLog, crashTexts, backups, guestCleanup, guests, backup, drive, indexNow, pages });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'database error' },
      { status: 500 },
    );
  }
}
