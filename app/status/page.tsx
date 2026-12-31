import type { Metadata } from 'next';
import Link from 'next/link';
import { CC_URL, getSnapshot } from '@/lib/caltrans';
import { ROUTES } from '@/lib/routes';
import { hasDb, readProblem } from '@/lib/db';
import { COMMUNITIES } from '@/lib/communities';
import { getWeather, isFresh } from '@/lib/weather';
import { getCameras } from '@/lib/cameras';
import { FIRE_RADIUS_MILES, getFires } from '@/lib/fires';
import { runProbes } from '@/lib/probes';
import { getTrails } from '@/lib/trails';
import { getOffRoad } from '@/lib/offroad';
import { getLake } from '@/lib/lake';
import { depthText, getSnowpack } from '@/lib/snowpack';
import { getListed } from '@/lib/trailheads';
import storedLines from '@/lib/road-lines.json';
import { plan, recentSends, weatherPlans } from '@/lib/storm-mail';
import { getAir } from '@/lib/air';
import { getCampgrounds } from '@/lib/camping';
import { isMailConfigured, replyToList } from '@/lib/mailer';
import { ensureEmailTables, subscriberCounts } from '@/lib/subscribers';
import { legalMissing } from '@/lib/legal';
import { isSmsConfigured } from '@/lib/sms';
import { checkPrice, isStripeConfigured } from '@/lib/stripe';
import { textCounts, textsOn } from '@/lib/text-plan';

import { backupOn, KEEP_DAYS, lastBackup, lastBackupError, storeCheck } from '@/lib/backup';

import { CHP_URL, getIncidents } from '@/lib/chp';
import { KEEP_MINUTES } from '@/lib/chp-keep';
import { lastEvent } from '@/lib/track';
import { adminOn, dollars, listPartners, partnerStats } from '@/lib/partners';
import { blockageWatch, RUNS_TO_CONFIRM } from '@/lib/blockage-alerts';
import { indexNowOn, INDEXNOW_KEY_PATH, lastPing } from '@/lib/indexnow';
import { getDriveTimes, REFRESH_MINUTES, requestCounts, WAYS } from '@/lib/drivetime';
import { bigBearTime, CMS_URL, getSigns } from '@/lib/signs';
import { HostStatusRow } from './host-status-row';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Data check', robots: { index: false } };

/** Plain diagnostic page: is the Caltrans feed answering, and which points land on which route? */
export default async function StatusPage() {
  const [snap, weather, cams, fireData, probes, air, camps, trails, offroad, lake, pack, listed, roadLines, chp, signs, drive, tomtom, ping, watch] = await Promise.all([
    getSnapshot(),
    getWeather(COMMUNITIES[0]),
    getCameras(),
    getFires(),
    runProbes(),
    getAir(),
    getCampgrounds(),
    getTrails(),
    getOffRoad(),
    getLake(),
    getSnowpack(),
    getListed(),
    Promise.resolve({ ok: Object.keys(storedLines).length > 0, text: `Stored in the app: ${Object.entries(storedLines).map(([k, v]) => `${k} ${(v as unknown[]).length} pieces`).join(', ')}` }),
    getIncidents(),
    getSigns(),
    getDriveTimes(),
    requestCounts(new Date()),
    lastPing(),
    blockageWatch(),
  ]);
  const caltransCams = cams.cameras.filter((c) => c.credit === 'Caltrans');
  let subs: Record<string, number> | null = null;
  let subsError = '';
  if (hasDb()) {
    try {
      await ensureEmailTables();
      subs = await subscriberCounts();
    } catch (e) {
      subsError = e instanceof Error ? e.message : 'database error';
    }
  }
  let texts: { active: number; verified: number; stopped: number; today: number } | null = null;
  if (textsOn()) texts = await textCounts().catch(() => null);
  const price = isStripeConfigured() ? await checkPrice() : null;
  // Referral partners: totals only. Their private links are never shown here, because this page has no lock.
  const partnerRows = hasDb()
    ? await listPartners()
        .then((list) => Promise.all(list.map(async (p) => ({ p, stats: await partnerStats(p.code) }))))
        .catch(() => null)
    : null;
  const event = await lastEvent();
  const problems = hasDb()
    ? (await Promise.all(['checkout', 'return', 'portal', 'webhook', 'ended', 'fraud'].map(async (k) => ({ k, p: await readProblem(k) })))).filter((x) => x.p)
    : [];
  const [backup, backupError, check] = hasDb()
    ? await Promise.all([lastBackup(), lastBackupError(), storeCheck(new Date())]).catch(() => [null, null, { ok: false, detail: 'Could not read the backup notes.' }] as const)
    : ([null, null, { ok: false, detail: '' }] as const);
  const eventsKey = process.env.SES_EVENTS_KEY ?? '';
  const stormPlan = plan(snap.routes, [], new Date());
  const sends = hasDb() ? await recentSends().catch(() => []) : [];
  const obsFresh = isFresh(weather.observation, new Date());
  const valley = snap.points.filter((p) => ['18', '330', '38'].includes(p.route));
  const routeFor = (p: (typeof valley)[number]) => ROUTES.find((r) => r.match(p))?.name ?? 'not assigned';

  return (
    <div className="shell" style={{ maxWidth: 900 }}>
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> Home
      </Link>
      <div className="title">
        <h1>Data check</h1>
        <p>For setting up the app. Not linked from the public pages.</p>
      </div>
      <div className="list">
        <div className="row">
          <span className="row-text">
            <span className="row-name">Caltrans chain control feed</span>
            <span className="row-sub">{snap.ok ? CC_URL : `${snap.error} (${CC_URL})`}</span>
          </span>
          <span className={`tag ${snap.ok ? 'tag-open' : 'tag-closed'}`}>{snap.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">CHP incident feed</span>
            <span className="row-sub">
              {chp.off
                ? 'Switched off (CHP=off).'
                : chp.keptFrom
                  ? `Not answering now (${chp.error}). Pages are showing the list kept from ${chp.keptFrom}: ${chp.incidents.length} on our roads. It is kept for ${KEEP_MINUTES} minutes.`
                  : chp.ok
                  ? `Inland center ${chp.tally?.inland ?? '?'} logs, Barstow center ${chp.tally?.barstow ?? '?'} logs; ${chp.tally?.inArea ?? '?'} on our roads${chp.incidents.length ? `: ${chp.incidents.map((i) => `${i.title} (${i.where}; ${i.impact}${i.plain ? `; ${i.plain}` : ''})`).join(' · ')}` : '.'}`
                  : `Not answering: ${chp.error}`}
            </span>
            <span className="row-sub">{CHP_URL}</span>
          </span>
          <span className={`tag ${chp.off ? 'tag-unknown' : chp.ok && !chp.keptFrom ? 'tag-open' : 'tag-closed'}`}>{chp.off ? 'Off' : chp.keptFrom ? 'Using kept list' : chp.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Caltrans message signs</span>
            <span className="row-sub">
              {signs.ok
                ? `${signs.tally?.all ?? '?'} signs in District 8, ${signs.tally?.onOurRoads ?? '?'} on our roads. Lit and about our roads right now: ${signs.signs.length ? signs.signs.map((s) => `${s.where}: ${s.lines.join(' / ')} (${s.kind})`).join(' · ') : 'none'}. Caltrans drive time to Big Bear: ${bigBearTime(signs.signs, new Date())?.minutes ?? 'not shown on any sign'}.`
                : `Not answering: ${signs.error}`}
            </span>
            <span className="row-sub">{CMS_URL}</span>
          </span>
          <span className={`tag ${signs.ok ? 'tag-open' : 'tag-closed'}`}>{signs.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Drive times (TomTom)</span>
            <span className="row-sub">
              {!drive.enabled
                ? 'Off. Add TOMTOM_API_KEY in Vercel (Production) to switch it on.'
                : `${drive.at ? `Last asked ${drive.at}.` : 'Not asked yet: the next scheduled check asks.'} ${drive.why ?? ''} ${WAYS.map((w) => {
                    const up = drive.trips.find((t) => t.way === w.id && t.dir === 'up');
                    const down = drive.trips.find((t) => t.way === w.id && t.dir === 'down');
                    const say = (t?: (typeof drive.trips)[number]) => (t ? `${t.minutes} min, usual ${t.usual}, ${t.miles} mi${t.onWay ? '' : ` (NOT SHOWN: expected ${w.miles.min} to ${w.miles.max} mi)`}` : 'none');
                    return `${w.name}: up ${say(up)}; down ${say(down)}.`;
                  }).join(' ')}${drive.errors?.length ? ` Failed last round: ${drive.errors.join('; ')}.` : ''}`}
            </span>
            <span className="row-sub">
              Requests to TomTom: {tomtom.today} today, {tomtom.month} this month. Plan: 216 on an ordinary day, 312 on a Friday, 272 on a Saturday and 320 on a Sunday, at most about 8,000 a month. Asked every {REFRESH_MINUTES} minutes from 5 AM to 11 PM, and every 20 minutes in the busy hours (Friday 2 PM to 10 PM, Saturday 7 AM to noon, Sunday 11 AM to 8 PM). The free allowance of 20,000 a month is shared with Live Cajon Pass.
            </span>
          </span>
          <span className={`tag ${!drive.enabled ? 'tag-unknown' : drive.ok ? 'tag-open' : 'tag-closed'}`}>{!drive.enabled ? 'Off' : drive.ok ? 'Working' : 'Nothing to show'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Points in feed</span>
            <span className="row-sub">
              {snap.points.length} in District 8, {valley.length} on Hwy 18, 330 or 38
            </span>
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Weather service forecast</span>
            <span className="row-sub">
              {weather.ok
                ? `${weather.periods.length} forecast periods, ${weather.alerts.length} active alerts, snow next 24 hr: ${weather.snow24hIn ?? 'no data'}`
                : weather.error}
            </span>
          </span>
          <span className={`tag ${weather.ok ? 'tag-open' : 'tag-closed'}`}>{weather.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Airport weather station</span>
            <span className="row-sub">
              {weather.observation
                ? `${weather.observation.tempF ?? '?'}°F, wind ${weather.observation.windMph ?? '?'} mph, read at ${weather.observation.at}`
                : 'No reading returned'}
            </span>
          </span>
          <span className={`tag ${obsFresh ? 'tag-open' : 'tag-unknown'}`}>{obsFresh ? 'Fresh' : 'Stale or missing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Caltrans camera feed</span>
            <span className="row-sub">
              {cams.ok
                ? `${caltransCams.length} Caltrans cameras shown: ${cams.tally?.withImage ?? "?"} on Hwy 18, 330 or 38 and ${cams.tally?.atBottoms ?? 0} freeway cameras at the bottom of the hill. Feed has ${cams.tally?.inFeed ?? '?'}; ${cams.tally?.inArea ?? '?'} in the area on roads ${cams.tally?.roadsInArea || 'none'}; ${cams.tally?.onOurRoads ?? '?'} on our roads; ${cams.tally?.inService ?? '?'} in service; ${cams.tally?.withImage ?? '?'} with an image.`
                : cams.error}
            </span>
          </span>
          <span className={`tag ${cams.ok && caltransCams.length > 0 ? 'tag-open' : 'tag-closed'}`}>
            {cams.ok ? (caltransCams.length > 0 ? 'Working' : 'No cameras found') : 'Failing'}
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">CAL FIRE incident feed</span>
            <span className="row-sub">
              {fireData.ok
                ? `${fireData.fires.length} active within ${FIRE_RADIUS_MILES} miles${fireData.fires.length ? `: ${fireData.fires.map((f) => f.name).join(', ')}` : ''}`
                : fireData.error}
            </span>
          </span>
          <span className={`tag ${fireData.ok ? 'tag-open' : 'tag-closed'}`}>{fireData.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Air quality (AirNow)</span>
            <span className="row-sub">
              {!air.configured
                ? 'Needs AIRNOW_API_KEY.'
                : air.ok
                  ? `Now: ${air.now ? `${air.now.category}${air.now.aqi !== null ? `, AQI ${air.now.aqi}` : ''}${air.nowIsForecast ? ' (from today\'s forecast, no measured reading)' : ''}` : 'no reading'}. Tomorrow: ${air.tomorrow?.category ?? 'no forecast'}. Requests: ${air.note}`
                  : air.error}
            </span>
          </span>
          <span className={`tag ${air.ok ? 'tag-open' : air.configured ? 'tag-closed' : 'tag-unknown'}`}>
            {air.ok ? 'Working' : air.configured ? 'Failing' : 'Not set up'}
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Campgrounds (Recreation.gov)</span>
            <span className="row-sub">
              {!camps.configured
                ? 'Needs RIDB_API_KEY.'
                : camps.ok
                  ? `${camps.campgrounds.length} within 20 miles, ${camps.campgrounds.filter((c) => c.tonight).length} with a forecast: ${camps.campgrounds.slice(0, 6).map((c) => c.name).join(', ')}`
                  : camps.error}
            </span>
          </span>
          <span className={`tag ${camps.ok && camps.campgrounds.length > 0 ? 'tag-open' : camps.configured ? 'tag-closed' : 'tag-unknown'}`}>
            {camps.ok ? (camps.campgrounds.length > 0 ? 'Working' : 'None found') : camps.configured ? 'Failing' : 'Not set up'}
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Trails (Forest Service)</span>
            <span className="row-sub">{trails.ok ? `${trails.trails.length} trails from ${trails.segments} segments. Uses checked: ${trails.trails.filter((t) => t.usesChecked).length}; bikes: ${trails.trails.filter((t) => t.uses.includes('bike')).length}; horses: ${trails.trails.filter((t) => t.uses.includes('horse')).length}; moved to off-road: ${trails.trails.filter((t) => t.motorized).length}. First: ${trails.trails.slice(0, 5).map((t) => `${t.name} (${t.miles ?? '?'} mi, ${t.uses.join('/') || 'no use listed'})`).join('; ')}. Allowed-use values: ${trails.allowedSeen}. Raw record: ${trails.sample.slice(0, 160)}` : trails.error}</span>
          </span>
          <span className={`tag ${trails.ok ? 'tag-open' : 'tag-closed'}`}>{trails.ok ? 'Working' : 'Problem'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Off-road routes (Forest Service)</span>
            <span className="row-sub">{`${offroad.routes.length} routes. ${offroad.note}. First: ${offroad.routes.slice(0, 5).map((r) => `${r.number} ${r.name} (${r.miles ?? '?'} mi, ${r.season || 'no season'})`).join('; ')}. Raw record: ${offroad.sample}`}</span>
          </span>
          <span className={`tag ${offroad.ok ? 'tag-open' : 'tag-closed'}`}>{offroad.ok ? 'Working' : 'Problem'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Lake figures (water district)</span>
            <span className="row-sub">{lake.ok ? `Water ${lake.tempF ?? '?'}°F, ${lake.downFt ?? '?'} ft down, ${lake.ramps.map((r) => `${r.name} ${r.open ? 'open' : 'closed'}`).join(', ') || 'no ramps found'}` : lake.error}</span>
          </span>
          <span className={`tag ${lake.ok ? 'tag-open' : 'tag-closed'}`}>{lake.ok ? 'Working' : 'Problem'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Snow on the ground (Weather Service snow analysis)</span>
            <span className="row-sub">{pack.ok ? pack.spots.map((p) => `${p.name} ${depthText(p.inches)}${p.inches === null ? '' : ` (${p.inches} in)`}`).join('; ') : pack.error}</span>
          </span>
          <span className={`tag ${pack.ok ? 'tag-open' : 'tag-closed'}`}>{pack.ok ? 'Working' : 'Problem'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Trailheads</span>
            <span className="row-sub">
              {`Trails with a checked trailhead: ${trails.trails.filter((t) => t.start?.kind === 'checked').length}; from the Forest Service site list: ${trails.trails.filter((t) => t.start?.kind === 'listed').length}; best guess: ${trails.trails.filter((t) => t.start?.kind === 'guess').length}. Best-guess trails: ${trails.trails.filter((t) => t.start?.kind === 'guess').map((t) => `${t.name} ${t.number}`).join('; ')}. Site list: ${listed.note}`}
            </span>
          </span>
          <span className={`tag ${listed.ok ? 'tag-open' : 'tag-unknown'}`}>{listed.ok ? 'Working' : 'List not read'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Road shapes for map lines</span>
            <span className="row-sub">{roadLines.text}</span>
          </span>
          <span className={`tag ${roadLines.ok ? 'tag-open' : 'tag-closed'}`}>{roadLines.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Bounce and complaint reporting</span>
            <span className="row-sub">
              {eventsKey === ''
                ? 'SES_EVENTS_KEY is not set in this deployment. Add it in Vercel and redeploy, then ask Amazon to send the confirmation again.'
                : `SES_EVENTS_KEY is set (${eventsKey.length} characters). ${
                    /^[A-Za-z0-9_-]+$/.test(eventsKey)
                      ? 'It is safe to put in a web address.'
                      : 'It contains symbols that break inside a web address. Use only letters, numbers, dashes and underscores.'
                  } Addresses stopped so far: ${subs?.suppressed ?? 0}.`}
            </span>
          </span>
          <span className={`tag ${eventsKey && /^[A-Za-z0-9_-]+$/.test(eventsKey) ? 'tag-open' : 'tag-unknown'}`}>
            {eventsKey && /^[A-Za-z0-9_-]+$/.test(eventsKey) ? 'Ready' : 'Needs attention'}
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Storm-day emails</span>
            <span className="row-sub">
              {!isMailConfigured()
                ? 'Waiting for email to be set up.'
                : `Right now: ${stormPlan.kind === 'none' ? `nothing to send. ${stormPlan.why}` : `a ${stormPlan.kind} email is due.`} Weather emails due: ${weatherPlans(weather, new Date()).map((w) => w.key).join(', ') || 'none'}. Recent sends: ${sends.length ? sends.map((x) => `${x.key} (${x.sent} sent, ${x.failed} failed)`).join('; ') : 'none yet'}`}
            </span>
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Text alerts (Twilio and Stripe)</span>
            <span className="row-sub">
              {`Twilio: ${isSmsConfigured() ? 'set up' : 'missing TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN or TWILIO_PHONE_NUMBER'}. Stripe: ${
                isStripeConfigured()
                  ? 'set up'
                  : `missing ${['STRIPE_SECRET_KEY', 'STRIPE_PRICE_ID', 'STRIPE_WEBHOOK_SECRET'].filter((k) => !process.env[k]).join(', ')}`
              }.${process.env.TEXT_ALERTS === 'off' ? ' Alert texts are switched off (TEXT_ALERTS=off).' : ''}${
                texts ? ` Paying: ${texts.active}. Number confirmed: ${texts.verified}. Replied STOP: ${texts.stopped}. Texts in the last day: ${texts.today}.` : ''
              }`}
            </span>
          </span>
          <span className={`tag ${textsOn() ? 'tag-open' : 'tag-unknown'}`}>{textsOn() ? 'On' : 'Not yet'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Terms and privacy pages</span>
            <span className="row-sub">
              {legalMissing().length === 0
                ? 'Operator name, contact email and postal address are all set.'
                : `Missing in Vercel: ${legalMissing().join(', ')}. The pages work without them but should name who runs the site and how to reach you.`}
            </span>
          </span>
          <span className={`tag ${legalMissing().length === 0 ? 'tag-open' : 'tag-unknown'}`}>{legalMissing().length === 0 ? 'Set' : 'Needs attention'}</span>
        </div>
        {price && (
          <div className="row">
            <span className="row-text">
              <span className="row-name">Stripe checkout</span>
              <span className="row-sub">
                {price.summary}
                {problems.length > 0 &&
                  ` Most recent notes: ${problems
                    .map((x) => `${x.k}, ${x.p!.at.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}: ${x.p!.value}`)
                    .join(' | ')}`}
              </span>
            </span>
            <span className={`tag ${price.ok ? 'tag-open' : 'tag-unknown'}`}>{price.ok ? 'Ready' : 'Needs attention'}</span>
          </div>
        )}
        <div className="row">
          <span className="row-text">
            <span className="row-name">Email sending (Amazon SES)</span>
            <span className="row-sub">
              {isMailConfigured()
                ? `All four settings found. Signup is switched on. ${replyToList((process.env.EMAIL_REPLY_TO ?? '').trim()) ? 'Replies go to the reply address set in Vercel.' : process.env.EMAIL_REPLY_TO ? 'The reply address (EMAIL_REPLY_TO) is not one plain email address, so it is ignored.' : 'No reply address set (EMAIL_REPLY_TO), so replies go to the sending address.'}`
                : 'Needs SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY, SES_REGION and EMAIL_FROM. Signup stays hidden until then.'}
            </span>
          </span>
          <span className={`tag ${isMailConfigured() ? 'tag-open' : 'tag-unknown'}`}>
            {isMailConfigured() ? 'Set' : 'Not set up'}
          </span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Subscribers</span>
            <span className="row-sub">
              {subs
                ? `Free email: ${subs.confirmed ?? 0} confirmed, ${subs.pending ?? 0} waiting to confirm, ${subs.unsubscribed ?? 0} unsubscribed, ${subs.suppressed ?? 0} blocked. Paid text: ${texts ? `${texts.active} paying, ${texts.verified} with a confirmed number` : 'not switched on'}.`
                : subsError || 'No database'}
            </span>
          </span>
          {subsError && <span className="tag tag-closed">Failing</span>}
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Signup and purchase counts (Vercel Analytics events)</span>
            <span className="row-sub">
              {event
                ? `Last event: "${event.event}" at ${event.at}. ${event.outcome} ${event.total} sent so far.`
                : 'None sent since this check was added. One is sent on an email signup, a confirmation, an unsubscribe, and when a text plan checkout starts, is paid or ends.'}
            </span>
          </span>
          <span className={`tag ${!event ? 'tag-unknown' : event.outcome.startsWith('Accepted') ? 'tag-open' : 'tag-closed'}`}>{!event ? 'Waiting' : event.outcome.startsWith('Accepted') ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Referral partners</span>
            <span className="row-sub">
              {adminOn() ? 'The owner page is at /partners/admin and opens with PARTNER_ADMIN_KEY.' : 'The owner page is shut until PARTNER_ADMIN_KEY (16 characters or more) is set in Vercel.'}
            </span>
            {partnerRows === null ? (
              <span className="row-sub">Could not read the record.</span>
            ) : partnerRows.length === 0 ? (
              <span className="row-sub">No partners yet.</span>
            ) : (
              partnerRows.map(({ p, stats }) => (
                <span key={p.code} className="row-sub">
                  {p.name} ({p.code}){p.active ? '' : ', off'}: {stats.visits} visits, {stats.emailSignups} email signups, {stats.checkouts} checkouts, {stats.paid} paid, {stats.refunded} refunded, {stats.pending} waiting, owed {dollars(stats.owedCents)}, paid out {dollars(stats.paidOutCents)}.
                </span>
              ))
            )}
          </span>
          <span className={`tag ${partnerRows && partnerRows.length > 0 ? 'tag-open' : 'tag-unknown'}`}>{partnerRows && partnerRows.length > 0 ? 'Running' : 'None'}</span>
        </div>
        <HostStatusRow />
        <div className="row">
          <span className="row-text">
            <span className="row-name">Crash closure alerts</span>
            <span className="row-sub">
              {process.env.BLOCKAGE_ALERTS === 'off'
                ? 'Switched off with BLOCKAGE_ALERTS=off.'
                : watch.length === 0
                  ? `No road is reported fully blocked by CHP. An alert goes out when one is, on ${RUNS_TO_CONFIRM} checks in a row.`
                  : watch.map((w) => `${w.id}: seen on ${w.seen} check${w.seen === 1 ? '' : 's'}, ${w.told ? 'announced' : 'waiting for the next check'}`).join('. ') + '.'}
            </span>
          </span>
          <span className={`tag ${process.env.BLOCKAGE_ALERTS === 'off' ? 'tag-unknown' : 'tag-open'}`}>{process.env.BLOCKAGE_ALERTS === 'off' ? 'Off' : watch.some((w) => w.told) ? 'Active' : 'Watching'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Bing change pings (IndexNow)</span>
            <span className="row-sub">
              {ping
                ? `Last ping ${ping.at}: ${ping.urls} pages. ${ping.note} ${ping.total} sent so far.`
                : 'None sent yet. One is sent when a road status changes, or a full blockage starts or clears.'}{' '}
              Key file: {INDEXNOW_KEY_PATH}. {indexNowOn() ? '' : 'Off here: only the live site pings.'}
            </span>
          </span>
          <span className={`tag ${!ping ? 'tag-unknown' : ping.ok ? 'tag-open' : 'tag-closed'}`}>{!ping ? 'Waiting' : ping.ok ? 'Working' : 'Refused'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Nightly backup</span>
            <span className="row-sub">
              {!backupOn()
                ? 'Off. Connect a private Vercel Blob store to this project to switch it on.'
                : `${backup ? `Last backup ${backup.date}: ${backup.rows.toLocaleString('en-US')} rows, ${Math.max(1, Math.round(backup.bytes / 1024))} KB.` : 'No backup yet. The first runs after 2 AM.'} Kept for ${KEEP_DAYS} days in the private store. ${check.detail}${backupError && (!backup || backupError.at.getTime() > Date.parse(backup.at)) ? ` Last error: ${backupError.value}` : ''}`}
            </span>
          </span>
          <span className={`tag ${!backupOn() ? 'tag-unknown' : check.ok ? 'tag-open' : 'tag-closed'}`}>{!backupOn() ? 'Off' : check.ok ? 'Working' : 'Failing'}</span>
        </div>
        <div className="row">
          <span className="row-text">
            <span className="row-name">Database</span>
            <span className="row-sub">{hasDb() ? 'Connection setting found' : 'No DATABASE_URL setting'}</span>
          </span>
          <span className={`tag ${hasDb() ? 'tag-open' : 'tag-unknown'}`}>{hasDb() ? 'Set' : 'Missing'}</span>
        </div>
      </div>
      <section>
        <h2>Sources being tested for upcoming features</h2>
        <div className="list">
          {probes.map((p) => (
            <div key={p.name} className="row">
              <span className="row-text">
                <span className="row-name">{p.name}</span>
                <span className="row-sub">{p.summary}</span>
                <span className="row-sub" style={{ wordBreak: 'break-word' }}>
                  {p.detail}
                </span>
              </span>
              <span className={`tag ${p.ok ? 'tag-open' : 'tag-closed'}`}>{p.ok ? 'Working' : 'Failing'}</span>
            </div>
          ))}
        </div>
      </section>

      {valley.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Hwy</th>
                <th>Location</th>
                <th>Lat, lon</th>
                <th>Status</th>
                <th>Counted as</th>
              </tr>
            </thead>
            <tbody>
              {valley.map((p, i) => (
                <tr key={i}>
                  <td>{p.route}</td>
                  <td>
                    {p.locationName}
                    {p.nearbyPlace ? ` (${p.nearbyPlace})` : ''}
                  </td>
                  <td>
                    {p.lat ?? '?'}, {p.lon ?? '?'}
                  </td>
                  <td>{p.status || 'none'}</td>
                  <td>{routeFor(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
