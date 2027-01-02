# Live Big Bear — build plan

livebigbear.com: a mobile-first, installable live conditions dashboard for the whole
Big Bear Valley (Big Bear Lake, Big Bear City, Sugarloaf, Baldwin Lake, Fawnskin).
Stack: Next.js on Vercel, Neon Postgres, GitHub.

## Principles
- The home screen answers one question first: can I get up the hill, and which way?
- Roads, chain control, cameras and alerts are the hook. Weather supports them.
- Runs on free public data. Revenue comes from self-service ad slots (no sales calls).
- Year-round value: winter roads and snow, summer lake, events and fire season.

## Phases
0. Setup — GitHub repo, Vercel project, Neon database, domain. (done)
1. Roads — Caltrans District 8 chain control feed for Hwy 330, Hwy 18 (via Crestline, front side,
   back side) and Hwy 38;
   home screen with verdict and routes; route detail page; status saved to Neon on a schedule.
2. Weather — National Weather Service tiles, per-community picker, airport station readings.
3. Launch — installable to the home screen as a PWA (app manifest, icons, install hint),
   search basics, live on livebigbear.com.
4. Alerts — see the Alerts section below. Built in two steps: free email first, paid text second.
5. Map, cameras and history — interactive road map with status colors and pins;
   Cams tab; seven-day history; per-community pages.
6. Self-service ads — Advertise page, Stripe subscription checkout, one-click approval,
   slots that empty themselves when a subscription ends.
7 to 14. Explore — see "Explore: the Live Big Bear experience" below.
Later — aircraft overhead for fire season.

## Alerts
Two different products, not one product at two prices.

**4a. Free email (build first, to grow the list this winter)**
- Sign up with an email address and confirm it by link.
- A morning summary on storm days, plus major closures. Not instant, not customizable.
- Every email carries an unsubscribe link and can carry one sponsor line (ad space, phase 6).

**4b. Paid alerts, $12 a year, pitched as "$1 a month"**
- Instant alerts by text and email when a chosen road's status changes.
- Subscriber picks the routes, the hours (quiet hours respected) and an optional morning summary.
- Sign in with a phone number and a texted code. No passwords.
- Billed yearly through Stripe: one card fee a year instead of twelve.
- Texts are capped per subscriber so a long storm cannot cost more than the subscription.
- Clear opt-in wording at signup and a working STOP on every text.

**Before 4b can launch**
- Confirm the Twilio number's registration covers Live Big Bear alerts. A number approved for a
  different business or message type should not be reused; register this use if needed and allow
  time for approval.
- Recheck Stripe and Twilio fees, then set the text cap.
- Decide the price only after seeing how many people take the free email.

## Explore: the Live Big Bear experience
Year-round reasons to open the app, built on free public data. The rule for everything here:
**show it live.** Trail guides already exist. What does not exist is each trail, the lake and
each campground shown as it is right now: weather at that spot, daylight left, fire restrictions,
whether it is open. No descriptions are invented: pages use official facts (length, allowed uses,
season) and leave room for local knowledge.

Source status below was checked on 2026-11-11. "Confirmed" means the address and format were seen.
"To verify" means it exists but its Big Bear coverage has not been seen yet; each gets a row on
`/status` when built, as the road and weather feeds did.

| Phase | Feature | What makes it live | Source | Status | Needs from owner |
|---|---|---|---|---|---|
| 7 | Today in Big Bear (home card) | One line per activity: drive, hike, lake, ski. Sunrise, sunset, daylight left | Data already in the app; sun times are calculated | Ready | Nothing |
| 8 | Fire and smoke | Active fires near the valley on the map and in a banner; red flag warnings | CAL FIRE incident feed (JSON and GeoJSON); NWS alerts (already used) | Confirmed | Nothing |
| 9 | Lake | Lake level, water temperature, launch ramps open or closed, wind on the lake | Big Bear Municipal Water District home page (no data feed, so read from the page); NWS wind | Confirmed, fragile | A courtesy email to the district |
| 10 | Trails: hiking, biking, off-road | Weather and daylight at each trailhead; off-road season open or closed; forest alerts | Forest Service trails layer and Motor Vehicle Use Map layer (public, CC BY 4.0); forest alerts page | To verify | Nothing |
| 11 | Fishing | When trout were last stocked | CDFW fish planting schedule (updated in real time; no feed seen) | To verify | Nothing |
| 12 | Air quality | AQI now and tomorrow | AirNow (free; endpoints changed in 2026, use the current ones; 500 requests an hour) | Confirmed | A free AirNow key |
| 13 | Camping | Which campgrounds are open, with alerts | Recreation.gov data service (free) | Confirmed | A free Recreation.gov key |
| 14 | Events | Listed by the businesses themselves | Self-service listings, built with phase 6 (free basic, paid featured) | Design only | Decide pricing |

Notes
- No public events feed exists, and an events calendar without Facebook data failed in Helendale.
  Self-service listings are the only version worth building.
- Ski resort snow reports have no public feed: link to the resort.
- The USGS lake gauge for Big Bear appears to be discontinued, so lake level comes from the water district.
- Sections reorder by season: snow and roads first in winter; lake, trails and fire first in summer.
- Navigation: add an Explore tab holding Trails, Lake, Camping and Fire once two of them exist.
- Each trail and campground gets its own page for search.

Order: 7 and 8 first (no accounts, fast), then 10 (largest, biggest search payoff), then 9 and 11,
then 12 and 13 when the keys exist.

## Cameras
Grouped by decision: Getting there (Caltrans highway cameras; Veterans Park, Big Bear Blvd),
On the mountain (Snow Summit, Bear Mountain, Snow Valley), Around the valley (airport, eagle nest).
Each uses the owner's own player with credit, or links out. The camera list lives in the
database so any camera can be switched off without a code change.

## Data sources
- Caltrans CWWP2: chain control, lane closures, road cameras (https://cwwp2.dot.ca.gov)
- National Weather Service API (https://api.weather.gov), needs a contact in the User-Agent
- Big Bear Municipal Water District lake level (no feed found; later)

## Settings
- DATABASE_URL — provided by the Vercel Neon integration
- NWS_CONTACT_EMAIL — contact address sent with weather requests

Never commit real secrets. `.env.example` must only ever hold blank placeholders.

## Data safety (added Dec 17, 2026)
The owner's rule: nothing may wipe or damage the tables that hold people's data.
- The app only ever ADDS tables and columns (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
  It never drops, empties, renames or removes one. A change that would do any of those to a table
  holding people's data (email_subscribers and its text plan columns, text_log, item_ratings,
  email_sends, route_status_log) is not made without asking the owner first and agreeing how the
  data is kept.
- `scripts/check-no-wipe.mjs` runs before every build, on Vercel too, and stops the build if such a
  command appears in app/, lib/ or scripts/. Its list of exceptions is empty on purpose. Tests are
  left out: they wipe their own throwaway database.
- A delete must always have a WHERE.
- Brought over from Live Cajon Pass (its PR 34). The two apps share no database.

## Nightly backup (added Dec 17, 2026)
lib/backup.ts. Once a day, on the first scheduled check at or after 2 AM Pacific, the tables that
cannot be rebuilt (email_subscribers, which also holds the text plan; email_sends;
route_status_log; text_log; item_ratings) are saved as one compressed file,
`backups/YYYY-MM-DD.json.gz`, in a private Vercel Blob store connected to this project. The store
deletes each file after 30 days. No static token is used: code on Vercel writes with the
short-lived credential Vercel issues (BLOB_STORE_ID must be present). The data check page writes a
small test file at most once an hour and shows the last backup.

To restore: download the night's file from the store in the Vercel dashboard (Storage, the store,
Manage Blobs), then have Claude run `restoreDump(unpack(file))` against the database. It only adds
rows that are missing and never changes or removes a row, so it is safe to run twice or over live
data. Rows keep their ids and the id counters are moved past them. Restore is tested against a
test database with the app's real id columns, not yet against Neon.

Brought over from Live Cajon Pass (its PR 34), with one fix: the restore there would be refused
by the database for tables whose ids the database hands out. The store is this app's own.

## Plain fallback page (added Dec 18, 2026)
When a page cannot be made at all, `app/error.tsx` shows the plain fallback page
(`app/plain-fallback.tsx`): no data, no database, no styles from the rest of the site, and links
to Caltrans QuickMap, Caltrans road conditions, the CHP incident page and the Caltrans phone
line. `app/global-error.tsx` shows the same page when the frame around every page fails. It never
says a road is open or closed. Brought over from Live Cajon Pass (its PR 36).

## Busy days (added Dec 18, 2026)
A storm is the day most people arrive, all at once. The pages they land on (home, each town, the
map, each road) are built ahead and refreshed every two minutes, so Vercel hands each visitor a
ready page and the server, the database and the data sources do the same small amount of work for
ten visitors or ten thousand. If a refresh fails, the last good page keeps being served. Before
this change those four kinds of page were built again for every visitor.

The rule that keeps it that way: a page on the list in `lib/busy-day.test.ts` must not read the
address (`searchParams`), a cookie or a header, and must not be marked `force-dynamic`. The test
fails and names the page. Things that are personal (the alerts pages) or need the address (the
sample pages under `/demo`, the sort and filter choices on trails, camping and off-road) stay off
that list on purpose.

The sample storm preview is at `/demo` (and `/demo/map`, `/demo/roads/330`, `/demo/fawnskin`).
`/demo?scene=dusk-snow&live=1` previews one look of the header picture over real data. The old
`?demo=storm`, `?scene=` and `/?c=town` addresses forward there (next.config.mjs).

A built-ahead page is only made again when somebody asks for it, so after a quiet night the
first visitor would be handed last night's copy. The scheduled job therefore marks these pages
out of date and asks the live site for each one, every ten minutes (`lib/warm.ts`), so no copy
is older than about ten minutes. The "Checked" time on the home page shows the copy's age. Live
Cajon Pass does not do this yet.

Brought over from Live Cajon Pass (its PR 36). Still built per visitor here: Terms and Privacy,
and the trail, camping and off-road pages.

## Scheduled job time limit (added Dec 18, 2026)
The ten-minute job (`/api/cron/poll`) may now run for five minutes instead of one. Alert emails
go five at a time and texts one at a time, and an email send is marked done before it starts, so
a run that was cut off at 60 seconds left everyone not yet reached without the alert. Five
minutes is room, not a fix: the sending queue from Live Cajon Pass (its PR 47) is the fix and
comes over once it has proved itself there.

## Reply address on emails (added Dec 18, 2026)
`EMAIL_REPLY_TO` (optional, set in Vercel) is the inbox that replies to any email from the site
go to. Without it replies go to the sending address. It must be one plain email address;
anything else is ignored, so a typing slip cannot stop emails going out. The data check page
says which case applies without showing the address. Brought over from Live Cajon Pass (its PR 35).

## Counting signups and purchases (added Dec 18, 2026)
Vercel Web Analytics gets a custom event at each of these moments, sent from the server by
`lib/track.ts`: Email signup (a confirmation email went out), Email confirmed, Email
unsubscribed, Text plan checkout started, Text plan paid, Text plan ended. They show under Events
in the analytics dashboard. An event carries no email address, phone number or token, only its
name (and for a signup, the road page it came from). Counting waits at most 1.5 seconds and can
never make a signup or payment fail. What the visitor is told does not change, so the signup
reply still never reveals who is subscribed. These are moments, not totals; the totals stay on
the data check page. Brought over from Live Cajon Pass (its PR 42), where no event had yet been
seen arriving in the dashboard.

## Share button (added Dec 19, 2026)
`app/share-button.tsx` and `lib/share.ts`. Under the roads list on the home and town pages, and
under the status on each road page, a button shares one dated line and a link, for example
"Big Bear roads at 6:05 AM: 1 of 4 routes closed. Hwy 330: Closed." On a phone it opens the
share sheet; elsewhere it copies the line. The line names every road that is closed or under
chain control and never calls a road open without Caltrans data. It is hidden on the sample
pages and when Caltrans is not answering. Nothing is sent by the site. Brought over from Live
Cajon Pass (its PR 24) without the status picture, which can follow.

## Where the data comes from (added Dec 19, 2026)
`lib/sources.ts` is the one list of outside sources: what the site takes from each, how often it
looks, what a reader should keep in mind, and a link to the original. The About page and the new
`/sources` page both read it, so they cannot drift apart. `/sources` also shows whether each
source is answering right now. `lib/sources.test.ts` fails if a refresh time on the page stops
matching the code that fetches that source. Snow on the ground is now on the list. Brought over
from Live Cajon Pass (its PR 20) with this app's own sources.

## Help page (added Dec 19, 2026)
`/help` answers the questions that would otherwise arrive by email: changing alerts, stopping
emails, what is free, why a text did not arrive, what quiet hours do, STOP and START, a new
number, canceling, refunds, the card, a missing email, why the road looks different, and adding
the site to a home screen. Each answer is also given to search engines as plain text. It is
linked from the Alerts page. `lib/help.test.ts` fails if a button or link label quoted on the
page is renamed, or if the price, refund window, default quiet hours or quiet-hours rule change
without the page following. Brought over from Live Cajon Pass (its PR 45), rewritten for this
app: no phone notifications, no discount codes, $12 a year.

## Badge for other websites (added Dec 19, 2026)
`/embed` gives lodges, cabin rentals and shops two things to paste into their own site:
- a picture badge (`/badge.svg`, and `?theme=light`) with the one-line road answer, up to two
  affected roads, and the time it was read. It sits inside an ordinary link back to this site.
- a live box (`/embed/widget`) listing every road with its status, shown in a frame. A plain
  page with no script that reloads itself every three minutes.
Both come from the same Caltrans data and the same one-line answer as the home page
(`lib/badge.ts`), are held for two minutes at Vercel's edge, and never say "open" without
Caltrans data. Neither is listed in search results. The About page links to `/embed`. Brought
over from Live Cajon Pass (its PR 25), with roads in place of drive times.

## CHP incidents (added Dec 19, 2026)
`lib/chp.ts` reads the California Highway Patrol's public statewide incident file once a minute
and keeps the logs on Hwy 330, Hwy 18 and Hwy 38, into and inside the valley. `lib/chp-plain.ts`
turns the dispatcher's shorthand into plain words under the rule "say nothing rather than guess".
- A log is kept only when two things agree: CHP names one of the three highways, and its map
  point is within 400 meters of that road's stored line (`lib/road-lines.json`). So the I-210 ramp
  to Hwy 330 and side streets are left out. Read on Dec 19, 2026: the mountain logs are under the
  Inland center, area "Arrowhead". The Barstow center is read too, for the Lucerne Valley end of
  Hwy 18, but no log from there has been seen yet.
- Shown under the roads list on the home and town pages ("Crashes and hazards"), on each road
  page, on the data check page (with counts) and on "Where the data comes from". A road row says
  "CHP: lanes blocked" when a log on it blocks lanes. An empty list says CHP reports nothing; a
  failed read says CHP is not answering. Neither is ever shown as a clear road.
- Not yet: incidents on the map, the closure banner, and any alert. The one-line answer at the
  top of the home page still comes from Caltrans chain control only.
- `CHP=off` in Vercel hides the feature without a code change.
- The plain-words reading was tuned on Cajon Pass logs and four mountain logs. Expect to tune it
  after the first storm. Brought over from Live Cajon Pass (its PRs 3, 9, 11 and 40) without the
  reopened-lanes guard, which needs drive times.

## When CHP does not answer (added Dec 19, 2026)
On Dec 19, 2026 CHP's file came back empty (an OK answer with nothing in it) for several
minutes, on this site and Live Cajon Pass alike. `lib/chp-keep.ts` now keeps the last good list
in the database (one row in `app_notes`, rewritten at most once a minute) and the pages show it
for up to ten minutes, saying "CHP last answered at 2:05 PM". After ten minutes they say "CHP
crash reports aren't available right now. Road status and chain control above are still
current." That line is never worded as "no crashes": the site does not know. When CHP answers
and has nothing, the pages say "No crashes or hazards reported by CHP on Hwy 330, Hwy 18 or
Hwy 38." The data check page shows "Using kept list" while this is happening. Live Cajon Pass
does not do this yet.

## Closure mode (added Dec 20, 2026)
`lib/closure.ts`. When a road into the valley is closed, the home and town pages say so first,
in a dark red banner right under the header: which road, who reports it and since when, and
the ways up that are not closed (each with its chain control). A road counts as closed when
either source says so: Caltrans reports it closed, or CHP reports every lane blocked on it.
Lanes blocked, roadwork, anything on a ramp and streets inside the valley never count.
- The one-line answer at the top now uses both sources (`roadAnswer`), so it can no longer say
  "All routes open" over a full CHP blockage, and "Easiest way up" avoids a blocked road. Lanes
  blocked on an open road are mentioned in the detail line, never the headline.
- A road CHP reports blocked is titled "is blocked", not "is closed", and its row in the roads
  list keeps Caltrans' own status with "CHP: every lane blocked" under it. The road's own page
  shows the same banner.
- The share line and the badge for other websites use the same reading, so they never say less
  than the home page.
- If CHP is not answering, everything falls back to chain control alone. A list kept from the
  last ten minutes still counts, and the banner says when CHP last answered.
- Not changed: email and text alerts still follow Caltrans chain control only. Nothing is sent
  because of a CHP report.
- The sample pages under /demo now show a full blockage on Hwy 330, so closure mode can be seen.

## Caltrans road signs (added Dec 22, 2026)
`lib/signs.ts` reads Caltrans' District 8 message-sign file every two minutes. Shown as
sign cards under the crashes card on the home and town pages, and on a road's own page for signs standing
on it:
- lit signs on Hwy 18, 330 or 38 (two exist, both on Hwy 18: Lake Gregory Drive and Main Street
  in Big Bear Lake), whatever they say;
- lit freeway signs elsewhere whose words name Big Bear or those roads, which is where Caltrans
  posts closures for the mountain;
- Caltrans' own drive time to Big Bear, when the I-210 sign in Highland is showing it
  ("Big Bear 58 MIN" was read on Dec 19, 2026). It is that sign's estimate, not a full drive-time
  feature, and it disappears whenever the sign shows something else.
Each sign is drawn like the sign itself, as on Live Cajon Pass: amber letters on black, one
row per line of the sign. Words are shown as written. Blank, out-of-service and stale (over 30 minutes) signs are left
out, and the section is not drawn at all when no sign has anything to say. A sign's words do not
feed closure mode or any alert. Checked on the data check page ("Caltrans message signs").
Looked at and left out: Caltrans' District 8 travel-time file (empty), roadside weather stations
(one, at Lake Gregory Drive) and the roadwork file (nothing on the mountain roads on Dec 19).
Brought over from Live Cajon Pass (its sign reader), rewritten for these roads.

## Drive times from TomTom (Dec 22, 2026)

Brought over from Live Cajon Pass and changed to fit four roads and a shared allowance.

- **What it shows.** Minutes right now from the bottom of each way up to Big Bear Lake village, the usual time for that hour, and the time back down. Four ways: Hwy 330 then Hwy 18 (from Highland), Hwy 18 through Crestline (from San Bernardino), Hwy 38 (from Redlands), Hwy 18 from Lucerne Valley. On the home and town pages, and on each road page for the ways that use that road.
- **The budget.** TomTom's free allowance is 20,000 routing requests a month for the whole TomTom project, shared with Live Cajon Pass (about 10,000 a month). Here: every 40 minutes, 5 AM to 11 PM Pacific, eight requests a round = 216 a day, about 6,700 a month. A test runs a whole day of ten-minute jobs and counts exactly 216.
- **Only the scheduled job asks TomTom.** The answer is kept in one `app_notes` row (`drive_times`) and pages read that. Visitors cannot spend the allowance, and the ready-made pages stay ready-made. Requests go one after another, because TomTom also limits requests per second. A failed round is not retried until the next round.
- **Never a wrong time.** A way with a closed or blocked road (as closure mode counts it) shows "Closed or blocked", not a time. Each way has an expected length in miles; a trip outside it means TomTom went another way, and that time is not shown. An answer over 75 minutes old is not shown.
- **Message sign time.** When TomTom times are showing, the "Big Bear 58 MIN" line read from the Caltrans sign is left off the sign card so the page does not show two different numbers. The sign boards themselves still show.
- **Data check page.** A "Drive times (TomTom)" row lists each way's minutes and miles and the requests made today and this month.
- **Setting.** `TOMTOM_API_KEY` in Vercel, Production only. Without it, drive times are simply left off. The key is never written to errors or the database.
- **Not in `/now.json`.** Drive times stay out of the public data feed, the same as on Live Cajon Pass.
- **To check after the first live round:** the miles for each way on the data check page. The expected ranges were set from the road lines, not from a live TomTom answer.

### Drive times: spacing the requests (Dec 22, 2026)

The first live round answered five trips and TomTom turned the last three away with "too many requests" (429): eight in a row is more than its per-second limit. Now there is a 0.6 second gap between requests, and a request that is turned away is tried once more after 2 seconds. A full round takes about 6 seconds. The miles from that first round matched the expected ranges (Hwy 330 31.9 and 33.6, Crestline 44.3 and 42.2, Hwy 38 53.8).

## Public data feed at /now.json (Dec 22, 2026)

The site's current answer as plain data, for AI assistants, other websites and anyone's own tools. Brought over from Live Cajon Pass.

- **Same shape as Live Cajon Pass.** Version 1, same field names: `summary`, `roads`, `incidents`, `weatherAlerts`, `driveTime`, `sources`, `use`. A test pins every field name. Never rename or remove a field without a new version on both sites.
- **What is in it.** The one-line answer, each of the five roads with its status and Caltrans's words, every CHP report on our roads with its plain-words line, and Weather Service alerts in effect.
- **Drive times are not in it.** They come from TomTom for showing on the site. The feed says so (`driveTime.included: false`) and a test checks no minutes appear.
- **Same honesty rules as the pages.** A road CHP reports fully blocked counts as closed, and its `detail` says CHP reports it. When CHP is not answering the list is empty with a note that this does not mean no crashes. When Caltrans is not answering every road is `unknown`.
- **`summary.status`.** One word, worst road first: `closed`, `chains`, `incident`, `open`, `unknown`. With five roads, `closed` means at least one road in is closed; the headline says how many.
- **Differences from Cajon's values (not names).** `weatherAlerts[].ends` is empty here because this app does not read the end time yet. `driveTime.page` is the home page.
- **Ready-made.** Rebuilt once a minute like the pages, and kept fresh by the scheduled job. Linked from /llms.txt and the Sources page.

## Bing change pings (IndexNow) (Dec 22, 2026)

Tells Bing, and the search engines and AI assistants that use its index, to read our pages again when the answer changes. Brought over from Live Cajon Pass.

- **When.** Only when a road's Caltrans status changes, or a full blockage reported by CHP starts or clears. Never on a timer.
- **Which pages.** Home, /now.json, the map, and the page of each road that changed.
- **Own key.** This app has its own IndexNow key, served at /indexnow-key.txt. The key is public by design: that file is how Bing confirms the ping came from this site. It is not Live Cajon Pass's key (a test checks).
- **CHP outages.** When CHP is not answering, blockages are not compared, so an outage never sends a "cleared" ping.
- **Only the live site pings.** `INDEXNOW=off` in Vercel switches it off.
- **Data check page.** A "Bing change pings" row shows the last ping, whether it was accepted, and how many have been sent.
- **Storage.** Two rows in `app_notes` (`chp_blocked_roads`, `indexnow_last`). No new table.

## Crash closure alerts (Dec 22, 2026)

Email and text when the CHP reports every lane blocked on a road into the valley. The other alerts only know what Caltrans reports; a crash that shuts Hwy 330 shows only in the CHP log. Brought over from Live Cajon Pass, simplified to use this app's existing sending.

- **What counts.** The same rule as closure mode: every lane blocked, on the highway itself, not roadwork, not inside the valley. Lanes partly blocked never alert.
- **Two checks.** A blockage is announced only when it is there on two scheduled runs in a row (about ten minutes). A first "all lanes blocked" line is often corrected within minutes.
- **A CHP outage is not a clearing.** While CHP is not answering, nothing is compared, counted or sent. This is the false "reopened" risk raised for Live Cajon Pass; a test covers it here.
- **"No longer blocked", never "open".** When CHP stops reporting it, the people who were texted get one text saying so and to check the site. No "cleared" email is sent; the blocked email says so.
- **Caltrans takes over.** A road Caltrans reports closed is left to the Caltrans closed and reopened alerts.
- **Who gets it.** No new lists or settings. Email: confirmed subscribers with "major closures" on, for their roads and days. Text: paying subscribers with "road closed" on (and "reopened" for the clearing text), inside their quiet hours and daily limit.
- **Overnight.** No email between 9 PM and 5 AM. If the road is still blocked at 5 AM the email goes then.
- **Storage.** One `app_notes` row (`blockage_alerts`). Emails are claimed in `email_sends` by CHP log, so one log can never email twice.
- **Switch.** `BLOCKAGE_ALERTS=off` in Vercel turns it off. `STORM_EMAILS=off` and `TEXT_ALERTS=off` still apply.
- **Data check page.** A "Crash closure alerts" row shows any road being watched.

## Text plan price: $24 a year (Dec 22, 2026)

Raised from $12 to $24 a year to match Live Cajon Pass, before referral partners are built. Stripe showed no active subscriptions on either price at the time.

- **Stripe.** A new $24 yearly price on the same product ("Live Big Bear text alerts"). `STRIPE_PRICE_ID` in Vercel (Production) points at it. The old $12 price is left in Stripe; anyone already on it keeps it until changed there.
- **Wording.** "$24 a year" on the Alerts page, the signup consent line, the home page and alert prompt links, the Help page, the storm emails and the Terms (price and the liability floor). The Terms "last updated" date is now December 22, 2026.
- **Check.** The data check page's "Stripe checkout" row reads the price from Stripe and should say "$24.00 every year, live mode".

## Referral partners (Dec 22, 2026)

Brought over from Live Cajon Pass. Partners (influencers, local businesses) earn a one-time bounty for each new paying text subscriber they send. Code in `lib/partners.ts`. The existing signup and Stripe flows are reused, not copied.

- **The link.** The partner shares `/r/CODE`. That address remembers the code on the visitor's device for 30 days and forwards to `/alerts`. Pages do not read the address or cookies (busy-day rule), so it is done in the route. A small note under the buy button, read in the browser, tells the visitor the code will be applied.
- **Checkout.** Carries the code to Stripe and applies the partner's discount if they have one (a Stripe promotion code, first year only). Without the link, Stripe's page now shows a box where a code can be typed. If Stripe refuses a discount, checkout still opens and the credit is kept.
- **Credit.** When Stripe reports the checkout paid, the code is saved in `referrals`: one row per subscriber, first plan only, with the bounty that applied that day.
- **When it is owed.** After 14 days (the refund window in the Terms) if not refunded or disputed. A refund after 14 days keeps the bounty; a dispute cancels it any time before it is paid out.
- **Owner page.** `/partners/admin`: add partners, set each one's bounty and discount, see private links, mark bounties paid. No accounts: it opens with `PARTNER_ADMIN_KEY` from Vercel (16 or more characters, this app's own, not the one Live Cajon Pass uses). It is shut until that is set.
- **Partner page.** Each partner gets a private address, `/partners/CODE/KEY`, showing counts only, never an email or phone number. Neither page is indexed. The data check page shows totals but never the private links.
- **Payouts** are made by hand, then marked paid on the owner page.
- **Tables.** New `partners`, `partner_days`, `referrals` and a `ref` column on `email_subscribers`. All are in the nightly backup. Nothing is ever removed from them.
- **Separate from Cajon.** Nothing is shared: this app's own database, Stripe account and admin key. A partner on both sites is added on each.

## Signup and purchase counts were not arriving (Dec 22, 2026)

Vercel Analytics showed "No custom events" although signups and a checkout had happened since the counts were added on Dec 18. Vercel's helper posts events to the deployment's generated address (`VERCEL_URL`), and nothing reported the answer. The most likely cause is Vercel's deployment protection answering that address with a sign-in page; this was not confirmed from Vercel's side.

- **Fix.** `lib/track.ts` now posts the event itself to the site's public address (`/_vercel/insights/event` on livebigbear.com, where the page-view script posts too), and only from the live site.
- **So it cannot fail silently again.** The latest event and Vercel's answer are kept in one `app_notes` row and shown on the data check page as "Signup and purchase counts". "Accepted" there with nothing under Events in Vercel would mean the cause is something else.
- Still never an email, phone number or token; still cannot slow or break a signup or payment (1.5 second cap).

## More counts: taps (Dec 22, 2026)

Five taps are now counted in Vercel Web Analytics under Events, next to the six signup and purchase counts. Code in `app/tap.tsx`.

- **Share tapped**: with the kind of page.
- **Camera played**: a live camera started on the home page, with the camera's name. **Camera opened**: a camera that opens on another site, from the Cameras page. Cameras shown as pictures on the Cameras page need no tap, so they are not counted one by one.
- **Text offer tapped**: the "Want texts instead? $24 a year." link, with the kind of page.
- **Sponsor tapped**: with the sponsor's name and the kind of page. A number to show a sponsor.
- **Email signup** now also carries the kind of page it came from (home, town, road, alerts).
- **Not counted:** the drive time card. It has nothing to tap, and counting every time it is seen would double the events without answering a question.
- **Rules.** A short fixed list. Only the event name, the kind of page (never the address, so a settings link cannot leak), and a public name such as a camera or sponsor. Nothing about the person.
- **Cost.** Vercel Pro bills events per thousand across the whole team. At current traffic this is expected to be well under a dollar a month (an estimate, not measured).

### Three more counts: installs and the map (Dec 22, 2026)

- **App installed**: counted once per device, with `on` = android, ios or other. Android and desktop browsers announce an install. An iPhone does not, so there the first time the app is opened from the home screen is counted instead. If the browser blocks storage, nothing is counted (better than counting every visit).
- **Map layer switched**: the Roads, Cameras or Weather switch on the map, with the layer and whether it went on or off. All three start on, so this mostly shows what people turn off.
- **Map pin opened**: the kind of pin opened (road, camera, weather, point, fire), not which one. This is the direct measure of what people use the map for.

### Referral partners: forget a switched-off code (Dec 22, 2026)

A browser remembers a partner's code for 30 days. After the partner was switched off, the Alerts page still said "You came here with the code TEST24", although checkout correctly charged full price and credited nobody. Now, when checkout finds the carried code switched off or gone, it removes it from that browser, so the note stops showing. If the partner list cannot be read at that moment, the code is kept.

The note itself now asks the server first (`/api/partners/check`, which reads only the browser's own remembered code) and shows only for a code that is still switched on. A switched-off code is removed from the browser right then, without waiting for a checkout. Visitors with no code ask nothing.

## Cameras tab in the bottom bar (Dec 22, 2026)

Cameras is now the third of five tabs: Roads, Map, Cameras, Explore, Alerts. It was the second most visited page in the week of Dec 15 (208 visitors, against 46 for the map) while sitting two taps deep under Explore. The tabs now share the width evenly so five fit on a small phone. The Cameras page no longer has a "back to Explore" link; Explore still lists it.

## New Cameras page (Dec 22, 2026)

Rebuilt for phones, because Cameras is the second most visited page and 84% of visitors are on a phone. Code in `app/cameras/cam-wall.tsx` and `lib/cam-wall.ts`.

- **One big view, then every camera as a picture.** Tap a picture and it becomes the big view. Arrows step through the cameras.
- **Fresh pictures.** Every picture is fetched again once a minute while the page is on screen, and the page says what time they are from. Nothing is fetched while the page is in the background.
- **Live video only when asked.** A live stream shows its latest still with a play button, and plays in place with the sound off. Playing every stream at once would be slow and costly on mobile data.
- **A camera that stops answering moves down.** If a picture fails to load, or YouTube answers with its grey "not live" placeholder, the camera moves to "Not answering right now" at the bottom. It is asked again every minute and goes back up by itself.
  - Limit: when Caltrans itself serves a "camera unavailable" picture, the browser cannot tell that from a real view, so that camera stays in the grid.
- **More road cameras.** Caltrans has one camera on the mountain roads. The page now also shows the nearest freeway cameras where each way up begins (within a mile of the bottom of Hwy 330, Hwy 18 and Hwy 38, two at most for each), labelled "Bottom of Hwy 330, Highland" and so on. They also appear on the map.
- **Ski resorts and airport** stay as links to their owners' sites, in one list.
- **Signup.** The page now has the full email signup box, not just a line of text. The sponsor row stays below it, never directly above.
- **Counts.** Tapping a picture or an arrow sends "Camera opened" with the camera's name, and starting a stream sends "Camera played", so the busiest cameras can be found.
- The bald eagle nest still has no position anywhere, and the page says its location is kept private.

### Cameras page: first fixes from a real phone (Dec 22, 2026)

Found within minutes of the page going live.

- **"Video unavailable" on the eagle nest.** Its still picture looked fine, so the picture check missed it. Each YouTube stream is now checked with YouTube's own lookup (oEmbed) when the page is rebuilt, every five minutes. A stream YouTube will not play here is listed under "Not answering right now" and is never offered to play. If YouTube cannot be reached, the stream is left up.
  - The stream id in `lib/cameras.ts` (`B4-L2nfGcuE`) is probably out of date: the nest camera is said to be live. It needs the current YouTube link.
- **Caltrans "temporarily unavailable" pictures.** Caltrans sends a stock picture for a camera that is down. Two different cameras never send identical bytes, so pictures that are byte-for-byte the same across cameras are that stock picture. Those cameras move to "Not answering right now". The stock picture's fingerprint is kept in one `app_notes` row, so a single unavailable camera is caught too once it is known. Code in `lib/cam-check.ts`.
- **Road cameras are photos, and now say so.** Caltrans road cameras send a still picture, not video, which read as broken next to the live streams. Tiles and the big view are now marked PHOTO or LIVE, and the caption says the camera sends photos.
- **Caltrans video where it exists.** If the Caltrans feed gives a camera a secure video address (.m3u8), the big view offers a play button. Most District 8 cameras report none. If the browser cannot play it, the photo comes back.

### Explore page links to the badge page (Dec 24, 2026)

The free badge and widget page (`/embed`) had one link in the whole app, near the bottom of About. Explore now has a "For Big Bear businesses" section with one row, "Put road status on your website", set apart from the visitor links above it.

### Badge and live box links are nofollow (Dec 24, 2026)

The code businesses paste now marks its link nofollow, and the link text is the site's name ("Live Big Bear"), not a search phrase. Google's spam policies name links embedded in widgets handed out to many sites and ask that they not pass ranking credit. The badge is for the visitors it sends and the name it shows. A test checks every link in the pasted code. Sites that pasted the earlier code keep the old link until they paste the new code.

### Press page for reporters (Dec 24, 2026)

`/press` is a one-screen page for reporters: what the site tracks, what it can give a story (status with the time it changed, CHP incidents, drive times, a quote), how to credit it, the data feed, the badge, the logo, the sources and a contact. The contact name and address come from the same settings as the Terms page (`LEGAL_OPERATOR`, `CONTACT_EMAIL`), so nothing personal is in the code.

- **Sent by email only.** No page links to it and it is not in the sitemap. A test checks both. Search engines are not blocked from it, so a reporter who searches for it after getting an email can still find it.
- No screenshots yet: the build machine cannot reach the live data, so any picture made there would show sample data.

### Snow Valley road conditions page (Dec 24, 2026)

Google Search Console showed "snow valley road conditions" at position 9.5 with 32 views in a week and no page written for it. `/snow-valley` answers it from roads the app already watches: Hwy 330, Hwy 18 through Crestline and the Hwy 18 front side, where Snow Valley sits about five miles east of Running Springs. Logic in `lib/snow-valley.ts`.

- **One answer at the top**, from the better of the two ways up. A way is as strict as its strictest road, and a way with a road Caltrans did not report on is never called clear.
- A chain control on the front side can start before or after Snow Valley, so the page lists the chain control points and says so.
- Links only to the resort's own webcam page. Nothing is read from the resort.
- Ready-made, refreshed every two minutes. In the sitemap, the AI guide, Explore and the three road pages. Bing is pinged for it when one of its three roads changes.
- No drive time: TomTom times are to the village, not to Snow Valley.

### Road page titles match how people search (Dec 24, 2026)

Search Console showed the road pages at positions 6 to 14 for searches such as "hwy 38 road conditions" and "is highway 38 open to big bear today", with few clicks. Each road page's title is now "Hwy 38 road conditions: is it open to Big Bear today?" and its description opens with the same question. No live status goes in a title or description, because search engines keep them for hours or days. Wording in `lib/routes.ts`, with a test.

### Home page title leads with "Big Bear road conditions" (Dec 24, 2026)

Search Console showed the home page at position 13.6 for "big bear road conditions", and no clicks on "road conditions big bear ca" or "big bear road open". The home page's title was the site name first. It is now "Big Bear road conditions: open, closed or chains right now | Live Big Bear", and the description opens with "Are the roads to Big Bear open?". Set on the home page only; other pages keep their own titles. The words "open, closed or chains" name what the page answers and are not a live status.

### Bottom bar order: Cameras before Map (Dec 25, 2026)

The bottom bar is now Roads, Cameras, Map, Explore, Alerts. Cameras had 208 visitors and Map 46 in the week of Dec 15, so the busier page sits closer to the thumb's starting point. Still five items. A test fixes the order. Map may be dropped from the bar later, since the Roads page links to it.

### Public partner program, partner terms and privacy update (Dec 25, 2026)

There was no public page about the partner program. `/partner-program` now explains it and `/partner-terms` holds the rules. Neither address starts with `/partners`, so the robots block on `/partners` and `/r/` is untouched and both pages can be found by search. Both are in the sitemap and `/llms.txt`, and About links to the program.

Decided by Neal on Dec 25: partners are paid once a month by PayPal or Venmo, once they are owed $25 or more (less carries over); people apply by email; every partner is approved by hand; the public page says "a set amount, $5 for most partners", because the bounty is set per partner. These live in `lib/partner-offer.ts`.

- **No partner's discount is on the public page.** The discount is set per partner and the page does not know who is reading. A test fails if a dollar amount is typed into either page.
- **The Alerts note gives the real amount**, for example "$4 off: $20 for your first year, then $24 a year." It shows only when Stripe confirms the code works (`checkRef` in `lib/partner-program.ts`). A partner with no discount gets no mention of one. A switched-off code shows nothing and is forgotten.
- **Partner links land on the text plan** (`/alerts#text`). The text card has a "Just want the free emails? Sign up above" link for everyone else.
- **Private numbers page** now says the amount is one time, how and when it is paid, the minimum, that a click counts for 30 days, and links to the terms.
- **Privacy policy**: the cookie section listed two cookies. It now lists all three a visitor can get (settings, ratings, partner code), the owner sign-in cookie, and the notes kept in the browser, and says a signup is recorded against the partner who sent it. The Privacy page has its own "last updated" date so the Terms date does not move.
- Two facts the terms state because the code works that way: typing a code only works for a partner with a discount, and the link a buyer opened wins over a code they typed.
- Not changed: prices, bounties, partner records, the 30-day memory, typed codes, Stripe discounts, credit, the 14-day wait and refund handling.
- For a lawyer or tax person to check before real partners join: taxes and 1099 forms, the "not an employee or agent" wording, paying out what is owed when a link is switched off, and the wording that partners must tell their audience they earn.
- `vitest.config.ts` is new: it lets a test load an address's own code, so the partner link is tested end to end.

### One shared footer with page links (Dec 25, 2026)

The home, road and Snow Valley pages ended with a data disclaimer and no links, and four other pages ended with only "Terms · Privacy". Every ordinary page now ends with the same footer (`app/site-footer.tsx`):

- Row 1: Trails, Off-road, Lake, Camping, Snow Valley
- Row 2: About, Help, Partner program, Free badge
- Row 3, smaller: Data sources, Terms, Privacy

Each page keeps its own disclaimer above the links, and the home page keeps its "Add to home screen" button. The footer is plain links, the same for every visitor: it reads no address, cookies or headers, so the built-ahead pages stay built ahead. It sits inside each page's column, which already leaves room above the fixed bottom bar. It replaces the separate "Terms · Privacy" line on About, Help, Sources and Alerts, so nothing shows twice.

Not on: the map, the sample pages under `/demo`, the badge widget, the partner numbers and owner pages, the status page, the confirm, unsubscribe, settings, text sign-in and sample-email pages, and the press page. The footer does not link to `/press`. A test checks the links, their order, and which pages have it.

### Sledding and snow play page, winter only (Dec 26, 2026)

`/sledding` answers "where can we sled, is there snow, and can we get there". One page, not one per hill: there are about five real places and no live data for any single hill, so separate pages would be thin. If Search Console later shows searches for one hill by name, that hill can get its own page.

- **Live part on top**: snow on the ground in the three towns (the ridge-top readings are left out, since nobody sleds at 8,800 feet) and the same road answer as the home page.
- **Hand-built lists** in `lib/sledding.ts`, each fact read from the source named on the page on Dec 26, 2026: four paid tubing parks (links to their own sites only, no prices or hours), and the one free snow play area the Forest Service names, Aspen Glen.
- **Closed in winter**: Grout Bay Picnic Area and the lower Grays Peak Trail (bald eagle nesting, snow play included) and Meadow's Edge. Some guides still send people there. A test keeps them off the "where to go" lists.
- **Rules** from Visit Big Bear and the Forest Service: away from roads, no turnouts, no lake ice, no private property, park legally, Adventure Pass, take sleds home.
- The Forest Service page showed Aspen Glen as "Site Closed" on Dec 26 with no reason and a July 2025 date, so the page does not say it is open. It says to check or call first.
- Listed on Explore, the sitemap and `/llms.txt`. Not in the footer or the bottom bar.
- **Winter only.** Neal expects to take it off the summer side of the app. Decide how with the summer search prep that starts March 15, 2027: keep the address alive all year so it keeps its ranking, and hide the links to it, is the likely answer.
- Target searches (from what the ranking pages are titled, not from search volumes): "big bear sledding", "sledding in big bear", "big bear snow play", "big bear snow tubing", "free sledding big bear", "where to sled in big bear".

### Wrong "right now" temperature fixed (Dec 27, 2026)

Neal saw 53° on the home page at 7:47 AM when weather apps showed the 20s. The temperature comes from the Big Bear Airport station (KL35) through the National Weather Service. When that station had no fresh temperature, the page fell back to the first forecast period, and in the morning that is "Today", whose figure is the afternoon high. So the day's high was shown as "right now".

- The page now asks for the station's last eight readings and uses the newest one that has a temperature. The newest reading alone often arrives with the temperature blank.
- If no reading under two hours old has a temperature, it shows the Weather Service forecast for the current hour, and says "forecast for this hour" on the home page and on the weather tile.
- If neither exists, the home page shows "--". The day's high or the night's low is never shown as "right now" (`tempNow` in `lib/weather.ts`, with tests that replay the morning of Dec 27).
- One more Weather Service request per town every 30 minutes (the hourly forecast).
- Not done: a second weather station. The airport is the only official station in the valley on the Weather Service feed. Adding the nearest others needs a look at which ones are at valley height, so it is a separate item if the airport proves unreliable.

### Guest road alerts for cabin hosts: step 1, groundwork (Dec 27, 2026)

The full plan is in the Claude doc "Live Big Bear guest road alerts: build plan": six prices (Solo and Agency, each with a Winter, Summer and Yearly pass), tiers that differ by guest texts a month (80 and 400), simple plan switching, and five build steps behind `HOSTS_ENABLED`. Steps 1 and 2 are approved. Steps 3 to 5 wait until hosts have seen the guest page.

Step 1 changes nothing a visitor can see:

- `HOSTS_ENABLED` (blank in `.env.example`). On only when set to exactly `true`.
- `lib/hosts.ts`: three new tables made on first use (`host_accounts`, `host_days`, `host_rate_limits`). The first two are in the nightly backup. Nothing existing is altered.
- `hostAllow`: a rate limit that raises and reads its count in one statement, so requests arriving together cannot both slip under it. The older `allow()` in `lib/subscribers.ts` counts and then inserts, and is left as it is for the consumer flows.
- **Consumer Stripe guards.** Host purchases will be tagged `product=guest_road_alerts`. The consumer webhook (`app/api/text/stripe/route.ts`) now skips any checkout or subscription with that tag, and any refund or dispute whose Stripe customer belongs to a host (refunds carry no tag, so the customer is looked up). The consumer return page skips a host checkout too. Without this, a host's yearly checkout would have read as a paid text plan.
- Other tables in the plan are added by the step that first uses them.

### Guest road alerts for cabin hosts: step 2, the guest page and the hosts page (Dec 27, 2026)

Neal approved building all five steps without a pause (Dec 27). Still behind `HOSTS_ENABLED`, so nothing here is visible on the live site until that is set to `true`.

- **Guest page** at `/p/[name]` (`app/p/[slug]/page.tsx`, drawn by `app/guest-road-view.tsx`): the host's name and optional note, the road answer, each road with its status, the weather right now and a live camera. No sponsor rows, no $24 offer. Kept out of search. When a host's pass has ended or the owner has switched them off, the same address shows the roads with nobody's name on it, so a printed QR code never leads to an error.
- **Hosts page** at `/hosts`: what it is, a try-it box where typing a name updates a phone preview, a sample guest text and a cabin card, prices, and an FAQ. The phone shows today's real roads, never the sample storm. Built ahead, refreshed every two minutes. The Sign up section says "opens soon" until step 3.
- **Prices and seasons** live in `lib/host-rules.ts`: Solo $49 winter, $39 summer, $79 yearly; Agency $179, $149, $279. The page sells winter from September 15 to March 14. The summer pass exists in the code but is switched off (`SUMMER_PASS_ON`) until the summer side of the app is built, so in spring the page offers yearly alone.
- **Names and notes are plain text.** A name is 2 to 40 characters with no web address, and cannot use Caltrans, CHP, Sheriff, Police, Official, Live Big Bear and similar. A note is 280 characters at most with no web address. The same rules run in the browser as the host types and on the server.
- **Page addresses** are made from the name and never change. A second "Cozy Pine Cabin" gets `cozy-pine-cabin-2`.
- **Owner page**: a "Cabin hosts" section under the partners, with each host's page, tier, pass, end date and 30-day counts (visits, QR visits, guest signups), an "Add a host by hand" form, and a switch-off button. Counts only.
- **Moved to step 3**: the "For cabin hosts" footer link and the sitemap and `/llms.txt` entries, so nothing points at the hosts page before a host can sign up.

### Guest road alerts for cabin hosts: step 3, hosts sign up, pay and manage by themselves (Dec 27, 2026)

Still behind `HOSTS_ENABLED`. On top of that, the signup form only appears once the Stripe prices, the host webhook secret and email are all set; until then the page says "Signup opens soon". `/status` has a "Cabin hosts" line that lists what is still missing.

- **Signup**: on `/hosts` a host types a name and email and picks a size and plan. We email a link (48 hours). The link opens a page with one button, "Continue to payment", which goes to Stripe. Nothing is charged or created until Stripe says the checkout is complete. One account per email address, which is also what makes it one free trial per email.
- **Payment**: the same Stripe account as the text plan, as a separate product. Six price ids in Vercel (`HOST_PRICE_SOLO_WINTER` and so on). Yearly is a subscription with 7 days free and a card asked for up front. Winter is one payment. Every host checkout is tagged `product=guest_road_alerts`, never carries a partner's code and has no discount box.
- **Webhook**: `/api/hosts/stripe`, with its own signing secret (`HOST_STRIPE_WEBHOOK_SECRET`). It acts only on host purchases and ignores the text plan's; the text plan's webhook does the reverse. Each notice is handled once (`host_stripe_events`). Events to send it: checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.updated, customer.subscription.deleted, charge.refunded, charge.dispute.created.
- **What ends a plan**: canceling (the name stays until the paid year ends), a full refund, a dispute, or a renewal that keeps failing (the page stays up 7 days while Stripe retries). The guest address then shows the roads without the name.
- **Sign in**: no passwords. `/hosts/login` emails a link (30 minutes) that signs the browser in for 30 days. The reply is the same whether or not the address is a host.
- **Host page** (`/hosts/dashboard`): guest link, words to paste, QR code, printable cabin card, 30-day counts, the plan in one sentence, Billing (Stripe's page: card, receipts, cancel), settings (name, note, area, colour), and "Start a new plan" once a plan has ended. The address never changes.
- **Changing size or moving from a pass to yearly mid-plan** is done by hand for now: the host emails, Neal changes it in Stripe. Stripe's "switch plans" setting is left off on purpose, because it is shared with the text plan's customers.
- **Owner**: an email for each new host (to `HOST_NOTIFY_EMAIL`, or the reply address), and the owner page shows each host's state. Switching a host off now remembers their state, so a plan canceled while off stays canceled when switched back on.
- **Now linked**: "For cabin hosts" in the footer, `/hosts` in the sitemap and `/llms.txt`, and a hosts section in the Terms. All four appear only while `HOSTS_ENABLED` is true.
- **Refunds for hosts** use the same rule as the text plan (14 days, full refund ends the plan). Neal to confirm.
- **Not built yet**: guest alerts (step 5), the preview link by email (step 4).

### Guest road alerts for cabin hosts: step 4, email yourself the preview (Dec 27, 2026)

- Under the try-it box on `/hosts`: "See it full size on your phone: email yourself this preview". One email, to the address typed, with a link that works for 7 days.
- The link opens `/hosts/demo`: a full-size guest page with the typed name, today's real roads, and a "Make it yours" button. Never the sample storm. Kept out of search.
- By email only, never by text. The email is fixed words: the typed name is on the page, not in the message, so the form cannot be used to send someone a message of the sender's choosing.
- Limits: 5 an hour per visitor, 2 a day per address, 100 a day for the whole site.
- A preview is not a host: its own table (`host_previews`), no account, no guest address. The email address is not kept, only a one-way fingerprint for the daily limit. Old previews are cleaned up in step 5.

### Guest road alerts for cabin hosts: step 5, guests get alerts for their stay (Dec 27, 2026)

The last step. With this the whole system works end to end. Still behind `HOSTS_ENABLED`.

- **On a host's guest page**: "Road alerts for your stay". The guest picks 3, 5 or 7 days and gives an email (the default) or a mobile number. Email is confirmed by a link, then a button. Text needs a separate consent box ticked and a 6-digit code (10 minutes, 5 tries). Offered only on the page of a host whose plan is running.
- **What guests get**: a message when a road closes or reopens and when chain control starts or ends, and one summary on a morning (6 to 9 AM) with chains or closures. Sent on every scheduled check, after everyone on the paid plan.
- **When they stop**: by themselves when the stay ends, 14 days from signup at the most, on STOP, or from the guest's own page (`/guest/manage`, linked in every email), where they can also change their dates.
- **Limits on texts**: none between 9 PM and 5 AM; 3 a day and 8 a stay per guest; each host's month (80 Solo, 400 Agency) with an email to the host at 80% and at 100%; 20 or 100 during a free trial, with a "Start my paid plan now" button on the host page; 300 segments a day for the whole site (`HOST_SMS_DAILY_SEGMENT_LIMIT`); and `TEXT_ALERTS=off` stops them at once. When texts are paused, emails go on and new guests are offered email only.
- **Not sent twice**: a guest who already gets the alert from the $24 text plan or the storm emails is left out. That list is read, never changed. An address that bounced is not emailed.
- **Guest texts do not carry the host's name** yet ("Live Big Bear road alert: ..."). `HOST_SMS_SHOW_NAME=true` adds it once the Twilio registration covers texts sent for hosts. Emails do name the host.
- **Privacy**: a host sees counts only, never a guest's email or phone. Guest details are not in the nightly backup and are deleted 30 days after the stay. Numbers that replied STOP are kept on a do-not-text list.
- **Housekeeping** runs at the start of every scheduled check, before the Caltrans check, so it still runs when Caltrans does not answer: ends finished stays; deletes unconfirmed signups after 2 days, guest details after 30, old previews and unpaid host signups after 30.
- **Host page**: guests getting alerts now, texts used this month, trial texts used. Owner page and `/status`: the same per host, plus today's segments against the ceiling.
- **Terms and Privacy** have guest and host parts, shown only while hosts are switched on.
- **Messages on the guest page and host page** are chosen by a short word in the address from a fixed list, so a made-up address cannot put words on a page.
- **Left for later**: crash blockage alerts (CHP) to guests, exact-date picking, 30-day stays, host approval of guests.

### Seasons, the host side (added Dec 27, 2026)

For the summer work that starts with the March 15, 2027 reminder. The season plan so far covered the main app only. The host side needs the same changeover:

- **Guest page in summer**: lead with what a cabin guest cares about then. Neal's direction: the drive (how long it is taking, most of all Sunday going home), the lake (launch ramps, what is open), and smoky air. Camping stays on the main app and off the guest page, since these guests are already in a cabin.
- **Guest alerts in summer**: winter has chains. Summer needs something worth a message. Road closures already work. Fire and evacuation notices are excluded from alerts by an earlier decision, so if smoke or fire closures are wanted as guest alerts, that decision has to be reopened with Neal first.
- **Summer Pass**: priced ($39 Solo, $149 Agency) and in the code, switched off by `SUMMER_PASS_ON` in `lib/host-rules.ts`. Switch it on only when the summer guest page exists. It also needs two Stripe prices and `HOST_PRICE_SOLO_SUMMER` and `HOST_PRICE_AGENCY_SUMMER` in Vercel.
- **Hosts page**: `/hosts` now has "What your guests get, by season" beside the prices, and the price cards show all three passes. Winter lists what works today. Summer lists what works today and, under "Coming by May 2027", the three items above. The Summer Pass is shown with its price and "On sale from May 1, 2027", and cannot be picked in the signup form until `SUMMER_PASS_ON` is switched on. Neal's decision (Dec 27): advertise all three passes now and build the summer side before May. As each summer item is built, move it up into the working list; when all are, switch the Summer Pass on and drop the date wording.
- **Automatic flip**: when the main app's season switch is automated, the guest page and the passes on sale (already date-driven by `passesOnSale`) should follow the same dates.

### Partners can refer cabin hosts (Dec 28, 2026)

Neal's decision on Dec 28, for the outreach to real estate agents. **This reverses the earlier rule that a host checkout never carries a partner's code.** What stays true: it has its own table (`host_referrals`), and the text plan's referrals, its $5 bounty and its Stripe discount codes are not touched.

- **Off until set.** Each partner has two new percentages, a host discount and a host bounty, both 0. The owner page has a "Save host terms" form on each partner (it suggests 25 and 30). Existing partners are unchanged until that is used.
- **The link**: `/hosts?ref=CODE`, which fills in the code box on the host signup form. A cabin owner can also type the code. A typed code that is not a host code is refused, so nobody pays full price thinking a discount applied.
- **The discount** is a percentage off the first pass or first year, shown on the "One more step" page before payment. At Stripe it is one coupon per percentage (`host-first-25`), made automatically the first time it is needed. There is still no box for typing a code on Stripe's page.
- **The bounty** is a percentage of what the host actually pays, once. Owed 14 days after the card is first charged. A yearly plan starts with a free trial, so the 14 days start when the trial ends; a trial canceled before any charge earns nothing. A refund inside 14 days or a dispute cancels it. Nothing on renewals or when a host buys again.
- **An agent can take no payment**: set the bounty to 0 and, if wanted, a bigger discount. The partner terms say broker rules and taxes are the agent's to follow.
- **Paying out**: the owner page's "Mark as paid" button now covers both kinds for that partner.
- **Partner's numbers page**: a "Cabin hosts" section with their host link and counts. Counts only: no host is named.

### Gift links for cabin hosts (Dec 28, 2026)

A partner, most often a real estate agent, pays for a cabin owner's plan and hands them a link. From the Dec 28 call with Neal.

- **Buying**: on the partner's private numbers page, a "Gift links" section. Pick the size, the plan and how many: one, or a pack of five for the price of four. One payment on Stripe's page. No extra Stripe prices are needed; the amount comes from `HOST_PRICES`. Any active partner can buy once hosts are switched on.
- **The link** (`/hosts/gift?token=...`) works once, for two years from purchase. The cabin owner types a cabin name and an email, confirms the email, and presses "Open my guest page". No card.
- **What the owner gets**: a normal host account. A gifted year runs 12 months from the day it is set up and does not renew. A gifted Winter Pass runs to the end of that winter (the coming one, if set up out of season). Their host page says "A gift from" and the partner's name.
- **No discount and no bounty** apply to a gift.
- **The partner sees** each gift as used or not used, with the date, and can copy the unused links. Never who used one.
- **Refunds**: if a gift purchase is refunded or disputed, its unused links stop working. Used ones are left for Neal to decide, and a note is made on `/status`.
- **Not built**: adding a gift to an existing host account (they are told to contact us), and changing the pack price from the owner page (it is `GIFT_PACK_PAYS_FOR` in `lib/host-gifts.ts`).

### Owner page: folded, searchable lists (Dec 28, 2026)

Neal asked for this on Dec 28 so the page stays short as agents, hosts and gifts are added.

- Each partner and each host is one slim row with an arrow on the left. The row shows the name, one line of numbers and badges (owed, active or off; texts used, live or trial or ended). Clicking the arrow opens everything that was there before: links, numbers, forms and buttons.
- Above each list: a search box, filter buttons with counts, and a sort menu.
  - Partners: filter by owed money, active, switched off, refers hosts, has unused gifts. Sort by most owed, link visits, paid signups, hosts referred, or name.
  - Hosts: filter by live, on trial, texts 80% used or more, payment failed, ended or off, gifts. Sort by share of texts used, guest signups, page visits, newest, or name. Search also matches a host's email.
- "Add a partner" and "Add a host by hand" fold away the same way.
- Text usage belongs to hosts, not partners, so an agency running through its texts shows at the top of the host list, not the partner list.
- Only the owner page changed. A partner's own page and a host's own page are as they were.

### The outreach domain redirects to the real site (Dec 29, 2026)

`livebigbearalerts.com` is the separate domain for outreach email, so cold email never touches the sending reputation of `livebigbear.com`. It is attached to this Vercel project. Before this change it showed a full copy of the site.

- On `livebigbearalerts.com` and `www.livebigbearalerts.com` only: `/partners` goes to `/partner-program` on the real site, and every other address goes to the same address on `https://www.livebigbear.com`, keeping anything after a "?".
- Temporary redirects (307), at the marketing agency's request, so they can be changed later.
- Nothing changes for `livebigbear.com`, `www.livebigbear.com` or preview addresses. The rules are in `next.config.mjs`, first in the list.
- The Stripe and Twilio webhooks and the scheduled check all use `www.livebigbear.com`, so they are not affected.

### Explainer videos on the hosts and partner program pages (Dec 29, 2026)

Two 30-second videos from the marketing agency, made from a script checked against the site: "Guest Road Alerts" for `/hosts` and "Partner Program" for `/partner-program`. Each has an upright cut for phones and a wide cut for tablets and laptops.

- The files are in `public/video/` as smaller web copies (about 2 MB each, 720p) with a still image each. The agency's full-size originals are not in the repo.
- The player (`app/explainer-video.tsx`) sits under the page heading. It shows the upright cut below 720 pixels wide and the wide cut above. It never plays by itself and downloads nothing until play is pressed, so page speed is unchanged.
- The hosts video shows the Winter Pass and yearly prices ($49, $79, $179, $279) and "7 days free on yearly plans". **If a price changes, the video needs redoing or removing.**
- The earlier combined video was not used: it told cabin hosts to put a partner link in their booking emails, which is the free partner route, not the paid host plan.

### Partner applications: apply on the site, Neal approves (Dec 29, 2026)

Replaces "email us" on `/partner-program`. Agreed with Neal on a call on Dec 29.

- **The form**: name or business name, email, "Where would you share your link?" (required), phone (optional). No box for the applicant to propose their own rate.
- **Confirm by email first.** The applicant gets a link, which opens a page with one button. Nothing reaches Neal until that button is pressed. That, a hidden trap field and limits (5 an hour per visitor, 2 a day per address, 60 a day for the site) are the spam guards.
- **Neal is told** by email (`PARTNER_APPLY_NOTIFY_EMAIL`, or the reply address) and the application appears at the top of the owner page as "waiting".
- **Approve**: Neal sets the code (one is suggested from the name), bounty and discount, and presses Approve. The partner is made the usual way and emailed their code, share link and private numbers page. Pressing Approve twice makes one partner. A code that is taken leaves the application waiting.
- **Marketing is told only after approval** (`PARTNER_APPROVED_NOTIFY_EMAIL`), with who they are, where they share and how to reach them. Never the private numbers page.
- **Decline** is silent: no email to anyone.
- **Kept**: an approved application stays with the partner record. Unconfirmed and declined ones are deleted after 30 days. The Privacy page says so.
- **Host percentages** for an agent are still set afterwards, on the partner's row ("Save host terms").

### Free promo links for hosts (Dec 30, 2026)

Asked for by Neal on a call: giveaways in the Big Bear Facebook groups, with winners sent a link by direct message.

- **Make one** on the owner page, under "Free promo links": a name (for Neal only), tier, pass and number of spots (1 to 50). Only passes on sale today can be given away, so Winter and Yearly for now.
- **One link per promotion**, shared by everyone it is sent to. Anyone who has it can claim a spot until it is full, so it is sent privately.
- **Claiming** is the real host signup without payment: cabin name and email, confirm by email, one button, then the dashboard. No card, no Stripe.
- **A spot is used only when the host page is made.** Opening the link or starting the form uses nothing. The spot is taken in one statement that refuses at the limit.
- **Full or switched off**: the link says the offer is full. Hosts who already claimed keep their plan.
- **Free time, not a subscription**: Winter ends April 30, Yearly runs 365 days from the claim. Nothing renews or bills. No partner is credited.
- **Counting**: the owner page shows claimed of spots and who claimed. Hosts can be filtered by "Free promo". Analytics event "Host promo claimed" (name only).
- Database: new table `host_promos`; new columns `host_signups.promo_id`, `host_accounts.promo_id`. Additive only.

### CHP incident log on the owner page (Dec 30, 2026)

Neal asked what CHP reported on the roads to Big Bear today and whether we flagged it. Nobody could say: the app only knows what CHP reports right now.

- New table `chp_incident_log`, written once per scheduled check after the blockage alerts have run. One row per CHP report on our roads (roadwork left out): road, kind, place, the worst it ever was (no lanes, some lanes, every lane), first and last seen, how many checks saw it, and whether an alert went out with how many texts and emails.
- When CHP is not answering, nothing is written.
- Kept 30 days. CHP's public log only: nothing about any person.
- Owner page, "CHP incident log": counts, then a folding list with filters (today, alert sent, every lane, some lanes, no lanes).
- A record only. It changes nothing about who is alerted. It is there to decide, from real numbers, which crash choices are worth offering subscribers.

### Crash texts: subscribers choose how much (Dec 30, 2026)

Neal: "we want the user to be able to choose whatever data they want", and "we have to be respectful". Start quiet; let people turn it up.

- New text setting, "Crashes: text me": only when every lane is blocked (the default, and where everyone starts) / when any lane is blocked / every crash on the highways.
- Nobody's texts change unless they change the setting.
- Rules: one text per report per person, no "cleared" follow-up; two checks before a text; never about a report first seen over an hour ago; roads, days, pause, quiet hours and daily limit apply; one text of the daily limit is always left free for a closing; highways only, never streets inside the valley; never fires, roadwork or weather reports; nothing for a road Caltrans has closed; nothing during a CHP outage.
- `CRASH_TEXTS=off` switches it off without a deploy of code. `TEXT_ALERTS=off` does too.
- Cabin guests are not included.
- The incident log shows how many crash texts each report sent.
- Database: new table `crash_text_log` (report, subscriber id, time; kept 30 days), new column `chp_incident_log.crash_texts`.
- Still to do, agreed on the call: "Choose your alerts" with a link on the welcome text; a backup alert for slow drives (design not settled).

### "Choose your alerts" (Dec 30, 2026)

Agreed with Neal on a call. People forget they can tune their alerts and reply STOP instead.

- **Short private link for texts**: `livebigbear.com/a/` and ten characters. Opens one page with the text choices only (what to text, crash level, quiet hours, daily limit). Never billing, the phone number or the email address: those stay behind the full signed link. Works seven days; a new one is made each time a link goes out. It stops working if the person leaves the text plan.
- **On the welcome text**, then **about once a month** on an alert text that was going out anyway, in place of the plain site address. Never a text of its own.
- **On every alert email**: a clear "Choose your alerts" line under the headline, as well as the small print link.
- **One-off announcement**, only when Neal presses "Send the announcement" on the owner page: one text and, for a real confirmed address, one email to each text subscriber. Nobody gets it twice. People inside their quiet hours, or paused, are left for a later press. The text does not count against the daily limit.
- Database: new table `text_choose_links`; new columns `email_subscribers.choose_link_at` and `choose_announced_at`. Additive. Expired links are deleted (with a `WHERE`) when a new one is made.

### Promo links: no confirm email (Dec 31, 2026)

Neal tried a promo link himself: the confirm email landed in junk at Outlook, and the steps felt like too many. For promo links only, the confirm step is gone.

- The winner opens the link, types a cabin name and an email, presses "Open my guest page", and is on their dashboard, signed in.
- The spot is taken when the form is sent. Opening the link still uses nothing.
- In place of the confirm step: the address is checked for spelling and for a mail server; a welcome email goes to it; the dashboard shows the address with a note to check it, because it is how they sign in next time.
- The risk accepted: a mistyped address means they cannot sign in again from another device until Neal fixes it by hand. The link is handed out privately, so this is small.
- Paid signup and gift links still confirm the email first. Nothing about them changed.
- A promo claim started before this change (a confirm email already sent) still works.

### Owner can change a host's sign-in email (Dec 31, 2026)

Neal's case: an employee signed the agency up with a work address, then left, and the address was deleted. Hosts sign in by emailed link only, so they were locked out with no fix.

- Owner page, in each host's row: "Change their sign-in email". Type the new address and press the button.
- The account moves to the new address. The guest page, its address, the plan and the guests are untouched.
- Every browser signed in before the change is signed out (`host_accounts.sessions_after`), so whoever held the old address is no longer in.
- A sign-in link is emailed to the new address.
- Refused: a bad or temporary address, the same address, or one another host already uses.
- It is the owner's job to be sure the person asking really is from that cabin or agency. The page says so.
- For a paid host, Stripe still has the old address for receipts. That is changed in Stripe.
- Partners are different: their private numbers page is a link, not an email sign-in. The owner page shows each partner's link, so it can be sent to someone new. There is no way yet to replace a partner's link with a new one.

### Busy-hour drive time checks, and backup alerts (Dec 31, 2026)

Agreed with Neal on Dec 30 and 31. Live Cajon Pass switched off its Las Vegas leg (9,424 TomTom requests in a 31-day month, down from 12,028) so Live Big Bear could check more often when it matters.

**The schedule**
- Every 40 minutes from 5 AM to 11 PM, as before, and every 20 minutes in the busy hours: Friday 2 PM to 10 PM, Saturday 7 AM to noon, Sunday 11 AM to 8 PM (Pacific).
- Requests a day: 216 ordinary, 312 Friday, 272 Saturday, 320 Sunday. At most about 8,000 a month. With Cajon, about 17,400 of the 20,000.
- `DRIVE_BUSY=on` in Vercel makes every hour a busy hour (432 a day), for a holiday. Not for more than a few days.
- Not done: holidays are not known to the schedule. A holiday Monday is an ordinary day unless `DRIVE_BUSY` is switched on.

**Backup alerts**
- A text when a drive up or down the hill is much slower than usual, from the drive times the site already has.
- Everyone on the text plan starts at "an hour or more slower than usual". They can choose 30 minutes, 15 minutes, or never. The choice is on the full settings page and on the "Choose your alerts" page.
- Two texts at most per backup per person: when it passes their delay, and when it is back to about its usual time. Only a person who was told about it hears that it ended.
- A backup starts being tracked at 15 minutes and ends under 10.
- The text says how much slower and how long the drive is, and names another way on the same side that is at its usual time when there is one and it fits in 160 characters.
- Roads, days, pause, quiet hours and the daily limit apply; one text of the limit is always left free for a closing.
- Nothing for a way with a road Caltrans has closed. A closure ends a backup without a "back to usual" text.
- A backup never seen to end (checks stop at 11 PM) is dropped quietly after 150 minutes without a reading.
- Runs only straight after a new set of drive times. `BACKUP_TEXTS=off` or `TEXT_ALERTS=off` stops it.
- Cabin guests are not included.
- Database: new tables `drive_backups` and `backup_text_log`, kept 30 days.
- It can be 20 to 40 minutes behind the road, and it knows nothing between 11 PM and 5 AM.

### Host plans: one wording everywhere (Jan 1, 2027)

Neal read the Yearly line on the price card, "The trial includes up to 20 guest texts", as $79 a year buying 20 texts. The prices were always in one place in the code; the words around them were not.

- One wording, in `lib/host-rules.ts`, used by every page, the emails and the Stripe payment page:
  - Solo Host: "For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included."
  - Cabin Rental Agency: "For 4 or more cabins. Up to 400 guest texts a month. Guest emails included."
  - Yearly: "7 days free, with up to 20 guest texts during the trial. Then $79 a year, with up to 80 guest texts a month. Cancel any time."
- Cabins lead, because that is how a host sizes themselves up. The cabin numbers are a guide: nothing counts cabins, and nothing stops a five-cabin host buying Solo. The guest texts are the limit, and the "nearly out" email is the nudge to move up. The Terms say so.
- No ceiling on Agency: the page already says to contact us past 400 texts a month.
- Not changed: any price, any limit, what Stripe charges. The Stripe product names are typed in Stripe and are not set by the app.
