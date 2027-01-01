import { TapLink } from './tap';
import Link from 'next/link';
import { COMMUNITIES, type Community } from '@/lib/communities';
import { APPROACHES } from '@/lib/routes';
import { closureBanner, effectiveRoads, roadAnswer } from '@/lib/closure';
import { isChains, LABEL } from '@/lib/status';
import { EXTRA_CAMERAS } from '@/lib/cameras';
import { getLake } from '@/lib/lake';
import { isSkiSeason, RESORT_REPORT_URL, showSnow, snowmaking } from '@/lib/ski';
import { depthText, getSnowpack, SNOWPACK_SOURCE_URL, snowpackLine, STORM_SNOWPACK } from '@/lib/snowpack';
import { getAir } from '@/lib/air';
import { describeFire, getFires, SAMPLE_FIRE } from '@/lib/fires';
import { buildToday, daylightParts } from '@/lib/today';
import { getWeather, STORM_WEATHER } from '@/lib/weather';
import { blockingOn, getIncidents } from '@/lib/chp';
import { shareText } from '@/lib/share';
import { getSigns } from '@/lib/signs';
import { getDriveTimes } from '@/lib/drivetime';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { alertsOn } from '@/lib/alerts-on';
import { InstallLink } from './install-hint';
import { SignupForm } from './signup-form';
import { SPONSORS } from '@/lib/sponsors';
import { ShareButton } from './share-button';
import { SignList } from './sign-list';
import { SponsorRow } from './sponsor-row';
import { paletteFor, parseScene, skyFrom } from '@/lib/scene';
import { HeroArt } from './hero-art';
import { AlertPrompt } from './alert-prompt';
import { DriveTimes } from './drive-times';
import { IncidentList } from './incident-list';
import { LiveCam } from './live-cam';
import { ForecastList, readNow, WeatherAlerts } from './weather-section';
import { SiteFooter } from './site-footer';

/** The home screen. With `picked`, the weather and wording are for that community. */
export async function HomeView({ demo, picked, scene }: { demo?: string; picked?: Community; scene?: string }) {
  const community = picked ?? COMMUNITIES[0];
  const [snap, weather, fireData, air, lake, pack, chp, signs, drive] = await Promise.all([
    loadSnapshot(demo),
    demo === 'storm' ? Promise.resolve(STORM_WEATHER) : getWeather(community),
    demo === 'storm' ? Promise.resolve({ ok: true, fires: [SAMPLE_FIRE] }) : getFires(),
    getAir(),
    getLake(),
    demo === 'storm' ? Promise.resolve(STORM_SNOWPACK) : getSnowpack(),
    getIncidents(demo),
    getSigns(demo),
    getDriveTimes(demo),
  ]);
  const rightNow = new Date();
  // Snow figures show all winter, and outside winter only when there is snow to report.
  const snowOn = showSnow(pack, rightNow);
  const packLine = snowOn ? snowpackLine(pack, community.slug) : '';
  const skiOn = isSkiSeason(rightNow);
  const guns = weather.ok ? snowmaking(weather.periods) : null;
  const ridge = (id: string) => pack.spots.find((p) => p.id === id);
  const today = buildToday(snap.routes, weather, new Date(), air);
  const fires = fireData.fires;
  const href = (slug?: string) => `${demo === 'storm' ? '/demo' : ''}/${slug ?? ''}`.replace(/(.)\/$/, '$1');
  // Chain control and CHP together: a road CHP reports fully blocked counts as closed. See lib/closure.ts.
  const roads = snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level, since: r.since }));
  const v = roadAnswer(roads, chp, APPROACHES);
  const banner = snap.ok ? closureBanner(roads, chp, APPROACHES) : null;
  const base = snap.demo ? '/demo' : '';

  const now = readNow(weather);
  const sun = daylightParts(new Date());
  const levels = effectiveRoads(roads, chp).map((r) => r.level);
  const mood = levels.includes('closed') ? 'closed' : levels.some(isChains) ? 'chains' : levels.every((l) => l === 'unknown') ? 'unknown' : 'open';
  const place = picked ? picked.name : 'Big Bear';
  // The header artwork follows the real hour and weather. `scene` (such as "dusk-snow") previews one look.
  const look = parseScene(scene) ?? { phase: sun.phase, sky: skyFrom(now?.text) };
  const cam = EXTRA_CAMERAS.find((c) => c.id === 'veterans-park' && c.kind === 'youtube');
  // The sun's place on the daylight arc: a half circle from sunrise on the left to sunset on the right.
  const angle = Math.PI * (1 - sun.fraction);
  const sunX = 70 + 62 * Math.cos(angle);
  const sunY = 66 - 62 * Math.sin(angle);
  const airNow = air.ok ? air.now : null;

  return (
    <div className="shell shell-home">
      <header className="hero" style={{ background: paletteFor(look.phase, look.sky).sky }}>
        <HeroArt phase={look.phase} sky={look.sky} />
        <div className="hero-body">
          <div className="top">
            <Link href="/" className="brand">
              Live Big Bear
            </Link>
            <div className="checked">Checked {pacificTime(snap.fetchedAt)}</div>
          </div>

          <nav className="chips" aria-label="Community">
            <Link href={href()} className={`chip${picked ? '' : ' chip-on'}`} aria-current={picked ? undefined : 'page'}>
              Whole valley
            </Link>
            {COMMUNITIES.map((x) => (
              <Link
                key={x.slug}
                href={href(x.slug)}
                className={`chip${picked?.slug === x.slug ? ' chip-on' : ''}`}
                aria-current={picked?.slug === x.slug ? 'page' : undefined}
              >
                {x.name}
              </Link>
            ))}
          </nav>

          <div className="hero-now">
            <span className="hero-label">{picked ? `Right now in ${picked.name}` : 'Right now'}</span>
            <span className="hero-temp">{now?.temp == null ? '--' : `${now.temp}°`}</span>
            <span className="hero-text">
              {now ? [now.text, now.wind].filter(Boolean).join(' · ') || 'Weather on the way' : 'Weather is not responding right now.'}
            </span>
            {packLine && (
              <a href="#snowpack" className="hero-runs">
                {packLine}
              </a>
            )}
          </div>

          <a href="#roads" className={`hero-verdict hero-${mood}`}>
            <div className="hero-verdict-text">
              <div className="eyebrow">{picked ? `Getting up the hill to ${picked.name}` : 'Getting up the hill'}</div>
              <h1>{v.headline}</h1>
              <div>{v.detail}</div>
            </div>
            <span className="hero-chev" aria-hidden="true">
              ›
            </span>
          </a>
        </div>
      </header>

      {snap.demo && <div className="notice">Sample storm data for preview. Not real conditions.</div>}

      {banner && (
        <section className="banner banner-closed closure" role="status">
          <h2>{banner.title}</h2>
          {banner.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
          <p className="closure-ways">{banner.ways}</p>
          <p className="since">
            {banner.roads.map((b, n) => (
              <span key={b.id}>
                {n > 0 && ' · '}
                <Link href={`${base}/roads/${b.id}`}>{b.name} details</Link>
              </span>
            ))}
            {chp.keptFrom ? ` · CHP last answered at ${pacificTime(chp.keptFrom)}` : ''}
          </p>
        </section>
      )}

      {fires.length > 0 && (
        <section className="fire" aria-label="Fire near the valley">
          <div className="eyebrow">Fire near the valley</div>
          {fires.slice(0, 3).map((f) => (
            <div key={f.id} className="fire-item">
              <strong>{f.name}</strong>
              <span>{describeFire(f)}</span>
            </div>
          ))}
          <p className="fire-note">
            From CAL FIRE, and it can lag. For evacuations follow official orders, not this app.{' '}
            <a href={fires[0].url} target="_blank" rel="noopener noreferrer">
              CAL FIRE details
            </a>
          </p>
        </section>
      )}

      <WeatherAlerts weather={weather} />

      <section id="roads" className="bento">
        <div className="bento-head">
          <h2>Roads into the valley</h2>
          <Link href={`${base}/map`}>See the map</Link>
        </div>
        <div className="road-rows">
          {snap.routes.map((r) => {
            // CHP reports every lane blocked on a road Caltrans has not closed. The row must not say
            // "Open" beside that: it shows "Blocked", and says which of the two sources says what.
            const chpShut = Boolean(banner?.roads.some((b) => b.id === r.def.id)) && r.level !== 'closed';
            return (
              <Link key={r.def.id} href={`${base}/roads/${r.def.id}`} className="road-row">
                <span className={`road-dot dot-${chpShut ? 'closed' : r.level}`} aria-hidden="true" />
                <span className="row-text">
                  <span className="row-name">{r.def.name}</span>
                  <span className="row-sub">{r.def.sub}</span>
                  {chpShut ? (
                    <span className="row-flag">CHP reports every lane blocked, see below. Caltrans has not closed it.</span>
                  ) : (
                    chp.ok && blockingOn(chp.incidents, r.def.id) > 0 && <span className="row-flag">CHP: lanes blocked, see below</span>
                  )}
                </span>
                <span className={`tag tag-${chpShut ? 'closed' : r.level}`}>{chpShut ? 'Blocked' : LABEL[r.level]}</span>
              </Link>
            );
          })}
        </div>
        {!snap.demo && snap.ok && <ShareButton text={shareText(v, effectiveRoads(roads, chp), pacificTime(snap.fetchedAt))} path={href(picked?.slug)} label="Share the roads right now" />}
      </section>

      <DriveTimes data={drive} roads={effectiveRoads(roads, chp)} bento />

      {!chp.off && (
        <section id="incidents" className="bento">
          <div className="bento-head">
            <h2>Crashes and hazards</h2>
          </div>
          <IncidentList data={chp} />
        </section>
      )}

      <SignList data={signs} hideTime={drive.ok} />

      <AlertPrompt id="top" />

      {snowOn && (
        <section id="snowpack" className="bento">
          <div className="bento-head">
            <h2>Snow on the ground</h2>
            <a href={SNOWPACK_SOURCE_URL} target="_blank" rel="noopener noreferrer">
              National map
            </a>
          </div>
          <div className="road-rows">
            {pack.spots.map((p) => (
              <div key={p.id} className="road-row">
                <span className="row-text">
                  <span className="row-name">{p.name}</span>
                  <span className="row-sub">{p.note}</span>
                </span>
                <span className="runs-depth">{depthText(p.inches)}</span>
              </div>
            ))}
          </div>
          <p className="note">
            Natural snow depth, estimated by the National Weather Service for the area around each spot and updated through the day. It is
            not the depth on the ski runs, where the resorts also make snow.
          </p>
        </section>
      )}

      {skiOn && (
        <section id="ski" className="bento">
          <div className="bento-head">
            <h2>Ski resorts</h2>
            <Link href="/cameras">Slope cameras</Link>
          </div>
          <div className="road-rows">
            {guns && (
              <div className="road-row">
                <span className="row-text">
                  <span className="row-name">Snowmaking weather</span>
                  <span className="row-sub">{guns.detail}</span>
                </span>
                <span className={`tag today-${guns.rating}`}>{guns.label}</span>
              </div>
            )}
            {pack.ok &&
              [
                ['snow-summit-top', 'Natural snow above Snow Summit'],
                ['bear-mountain-top', 'Natural snow above Bear Mountain'],
              ].map(([id, label]) => (
                <div key={id} className="road-row">
                  <span className="row-text">
                    <span className="row-name">{label}</span>
                    <span className="row-sub">{ridge(id)?.note}</span>
                  </span>
                  <span className="runs-depth">{depthText(ridge(id)?.inches ?? null)}</span>
                </div>
              ))}
          </div>
          <a className="button button-full" href={RESORT_REPORT_URL} target="_blank" rel="noopener noreferrer" style={{ marginTop: 12, textAlign: 'center', padding: '8px 14px' }}>
            Resort snow report: lifts, trails and run depth
          </a>
          <p className="note">
            Snow Summit, Bear Mountain and Snow Valley publish their own report. The snowmaking line is our rule of thumb from the forecast,
            not the resorts’ plans.
          </p>
        </section>
      )}

      <div className="bento-pair">
        <div className="bento">
          <span className="bento-label">Snow</span>
          <span className="bento-value">{now ? now.snow.value : 'n/a'}</span>
          <span className="bento-note">{now ? now.snow.note : 'No forecast right now'}</span>
          <svg className="bento-art" aria-hidden="true" width="120" height="30" viewBox="0 0 120 30" fill="none" stroke="#9db8dc" strokeWidth="2.5" strokeLinecap="round">
            <path d="M12 5v20M3.5 10l17 10M20.5 10l-17 10M52 5v20M43.5 10l17 10M60.5 10l-17 10M92 5v20M83.5 10l17 10M100.5 10l-17 10" />
          </svg>
        </div>
        <Link href="/lake" className="bento">
          <span className="bento-label">Lake</span>
          <span className="bento-value">{lake.tempF === null ? 'n/a' : `${Math.round(lake.tempF)}°`}</span>
          <span className="bento-note">
            {lake.tempF === null ? 'No reading right now' : 'Water temperature'}
            {lake.downFt !== null ? ` · ${lake.downFt} ft below full` : ''}
          </span>
          <svg className="bento-art" aria-hidden="true" width="120" height="26" viewBox="0 0 140 26" fill="none" stroke="#7fb0dc" strokeWidth="3" strokeLinecap="round">
            <path d="M0 8c12-8 23 8 35 0s23 8 35 0 23 8 35 0 23 8 35 0M0 20c12-8 23 8 35 0s23 8 35 0 23 8 35 0 23 8 35 0" />
          </svg>
        </Link>
      </div>

      {/* Below the snow tiles in every season, and never beside a signup. */}
      <SponsorRow sponsor={SPONSORS.home} />

      {cam && <LiveCam videoId={cam.src} name="Veterans Park camera" note="See the weather on Big Bear Boulevard. Tap to play." />}

      <div className="bento-pair">
        <div className="bento">
          <span className="bento-label">Air quality</span>
          <span className="bento-value">{airNow ? (airNow.aqi ?? airNow.category) : 'n/a'}</span>
          <span className="bento-note">{airNow ? `${airNow.category}${air.nowIsForecast ? ', forecast' : ''}` : 'No reading right now'}</span>
        </div>
        <div className="bento">
          <span className="bento-label">Daylight</span>
          <svg aria-hidden="true" width="140" height="72" viewBox="0 0 140 72" fill="none" style={{ maxWidth: '100%' }}>
            <path d="M8 66a62 62 0 0 1 124 0" stroke="#e3e8ee" strokeWidth="4" strokeLinecap="round" />
            <circle cx={sunX.toFixed(1)} cy={sunY.toFixed(1)} r="7" fill="#f2a93b" />
          </svg>
          <span className="bento-note">
            Sunrise {sun.sunrise} · Sunset {sun.sunset}
          </span>
          <span className="bento-strong">{sun.left}</span>
        </div>
      </div>

      <section>
        <h2>{`Today in ${place}`}</h2>
        <div className="list">
          {today.lines.map((l) => (
            <div key={l.activity} className="row row-static">
              <span className="row-text">
                <span className="row-name">{l.activity}</span>
                <span className="row-sub">{l.detail}</span>
              </span>
              <span className={`tag today-${l.rating}`}>{l.label}</span>
            </div>
          ))}
        </div>
      </section>

      <ForecastList weather={weather} place={picked ? picked.name : 'whole valley'} />
      {now?.measured && <p className="note">Temperature and wind measured at Big Bear Airport.</p>}
      {now?.forecast && <p className="note">The airport weather station is not reporting, so the temperature shown is the forecast for this hour.</p>}

      {alertsOn() && (
        <section className="card alert-prompt">
          <h2>Free storm-day emails</h2>
          <p className="note" style={{ marginBottom: 12 }}>
            A morning summary when chains or closures are in effect. Nothing on clear days.
          </p>
          <SignupForm formId="bottom" />
          <p className="alert-prompt-text">
            <TapLink href="/alerts#text" event="Text offer tapped">
          Want texts instead? $24 a year.
        </TapLink>
          </p>
        </section>
      )}

      {demo ? (
        <footer className="foot">
        Road status comes from Caltrans and weather from the National Weather Service. Both can lag conditions on
          the road. Always follow posted signs.
          <div style={{ marginTop: 10 }}>
            <InstallLink />
          </div>
        </footer>
      ) : (
        <SiteFooter>
        Road status comes from Caltrans and weather from the National Weather Service. Both can lag conditions on
          the road. Always follow posted signs.
          <div style={{ marginTop: 10 }}>
            <InstallLink />
          </div>
        </SiteFooter>
      )}
    </div>
  );
}
