import Link from 'next/link';
import { COMMUNITIES, type Community } from '@/lib/communities';
import { APPROACHES } from '@/lib/routes';
import { isChains, LABEL, verdict } from '@/lib/status';
import { EXTRA_CAMERAS } from '@/lib/cameras';
import { getLake } from '@/lib/lake';
import { getSnowReport, RESORT_REPORT_URL, snowLine, STORM_RUNS } from '@/lib/snow-report';
import { getAir } from '@/lib/air';
import { describeFire, getFires, SAMPLE_FIRE } from '@/lib/fires';
import { buildToday, daylightParts } from '@/lib/today';
import { getWeather, STORM_WEATHER } from '@/lib/weather';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { alertsOn } from '@/lib/alerts-on';
import { InstallLink } from './install-hint';
import { SignupForm } from './signup-form';
import { SPONSORS } from '@/lib/sponsors';
import { SponsorRow } from './sponsor-row';
import { paletteFor, parseScene, skyFrom } from '@/lib/scene';
import { HeroArt } from './hero-art';
import { LiveCam } from './live-cam';
import { ForecastList, readNow, WeatherAlerts } from './weather-section';

/** The home screen. With `picked`, the weather and wording are for that community. */
export async function HomeView({ demo, picked, scene }: { demo?: string; picked?: Community; scene?: string }) {
  const community = picked ?? COMMUNITIES[0];
  const [snap, weather, fireData, air, lake, runs] = await Promise.all([
    loadSnapshot(demo),
    demo === 'storm' ? Promise.resolve(STORM_WEATHER) : getWeather(community),
    demo === 'storm' ? Promise.resolve({ ok: true, fires: [SAMPLE_FIRE] }) : getFires(),
    getAir(),
    getLake(),
    demo === 'storm' ? Promise.resolve(STORM_RUNS) : getSnowReport(),
  ]);
  const runsLine = runs.ok ? snowLine(runs) : '';
  const today = buildToday(snap.routes, weather, new Date(), air);
  const fires = fireData.fires;
  const href = (slug?: string) => `/${slug ?? ''}${demo === 'storm' ? '?demo=storm' : ''}`;
  const v = verdict(
    snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level })),
    APPROACHES,
  );
  const q = snap.demo ? '?demo=storm' : '';

  const now = readNow(weather);
  const sun = daylightParts(new Date());
  const levels = snap.routes.map((r) => r.level);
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
            {runsLine && (
              <a href="#runs" className="hero-runs">
                {runsLine}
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
          <Link href={`/map${q}`}>See the map</Link>
        </div>
        <div className="road-rows">
          {snap.routes.map((r) => (
            <Link key={r.def.id} href={`/roads/${r.def.id}${q}`} className="road-row">
              <span className={`road-dot dot-${r.level}`} aria-hidden="true" />
              <span className="row-text">
                <span className="row-name">{r.def.name}</span>
                <span className="row-sub">{r.def.sub}</span>
              </span>
              <span className={`tag tag-${r.level}`}>{LABEL[r.level]}</span>
            </Link>
          ))}
        </div>
      </section>

      {runs.ok && (
        <section id="runs" className="bento">
          <div className="bento-head">
            <h2>On the runs</h2>
            <a href={RESORT_REPORT_URL} target="_blank" rel="noopener noreferrer">
              Resort report
            </a>
          </div>
          <div className="road-rows">
            {runs.mountains.map((m) => (
              <div key={m.name} className="road-row">
                <span className="row-text">
                  <span className="row-name">{m.name}</span>
                  <span className="row-sub">
                    {[
                      m.liftsOpen !== null && m.lifts !== null ? `${m.liftsOpen} of ${m.lifts} lifts` : '',
                      m.trailsOpen !== null && m.trails !== null ? `${m.trailsOpen} of ${m.trails} trails` : '',
                      m.new24In ? `${m.new24In} in new` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No report yet'}
                  </span>
                </span>
                <span className="runs-depth">{m.baseIn === null ? 'n/a' : `${m.baseIn} in`}</span>
              </div>
            ))}
          </div>
          <p className="note">
            Snow depth on the runs, as reported by Big Bear Mountain Resort{runs.updated ? ` (${runs.updated})` : ''}. Much of it is machine-made,
            so it is not the natural snowpack.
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

      <SponsorRow sponsor={SPONSORS.home} />

      {alertsOn() && (
        <section className="card">
          <h2>Free storm-day emails</h2>
          <p className="note" style={{ marginBottom: 12 }}>
            A morning summary when chains or closures are in effect. Nothing on clear days.
          </p>
          <SignupForm />
        </section>
      )}

      <footer className="foot">
        Road status comes from Caltrans and weather from the National Weather Service. Both can lag conditions on
        the road. Always follow posted signs.
        <div style={{ marginTop: 10 }}>
          <InstallLink />
        </div>
      </footer>
    </div>
  );
}
