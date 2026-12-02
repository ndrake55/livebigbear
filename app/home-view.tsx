import Link from 'next/link';
import { COMMUNITIES, type Community } from '@/lib/communities';
import { APPROACHES } from '@/lib/routes';
import { isChains, LABEL, verdict } from '@/lib/status';
import { EXTRA_CAMERAS } from '@/lib/cameras';
import { getLake } from '@/lib/lake';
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
import { LiveCam } from './live-cam';
import { ForecastList, readNow, WeatherAlerts } from './weather-section';

/** The home screen. With `picked`, the weather and wording are for that community. */
export async function HomeView({ demo, picked }: { demo?: string; picked?: Community }) {
  const community = picked ?? COMMUNITIES[0];
  const [snap, weather, fireData, air, lake] = await Promise.all([
    loadSnapshot(demo),
    demo === 'storm' ? Promise.resolve(STORM_WEATHER) : getWeather(community),
    demo === 'storm' ? Promise.resolve({ ok: true, fires: [SAMPLE_FIRE] }) : getFires(),
    getAir(),
    getLake(),
  ]);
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
  const cam = EXTRA_CAMERAS.find((c) => c.id === 'veterans-park' && c.kind === 'youtube');
  // The sun's place on the daylight arc: a half circle from sunrise on the left to sunset on the right.
  const angle = Math.PI * (1 - sun.fraction);
  const sunX = 70 + 62 * Math.cos(angle);
  const sunY = 66 - 62 * Math.sin(angle);
  const airNow = air.ok ? air.now : null;

  return (
    <div className="shell shell-home">
      <header className="hero">
        <svg className="hero-art" aria-hidden="true" viewBox="0 0 390 230" preserveAspectRatio="xMidYMax slice">
          <circle cx="40" cy="20" r="2" fill="#dfe8f0" />
          <circle cx="120" cy="50" r="1.5" fill="#dfe8f0" />
          <circle cx="300" cy="14" r="2" fill="#dfe8f0" />
          <circle cx="350" cy="60" r="1.5" fill="#dfe8f0" />
          <circle cx="210" cy="30" r="1.5" fill="#dfe8f0" />
          <path d="M0 150 70 80l50 46 60-86 70 90 50-44 90 70v114H0z" fill="#1a2f47" />
          <path d="M180 40l22 28-12-6-10 10-11-12zM70 80l18 17-11-3-9 8-9-9z" fill="#e8eef4" />
          <path d="M0 190 90 130l70 50 80-70 150 90v30H0z" fill="#24405e" />
          <path d="M0 230v-22l24-34 22 34 20-30 22 30 26-38 24 38 22-28 22 28 24-36 26 36 22-30 22 30 24-34 24 34 26-30 20 30v22z" fill="#0f2233" />
        </svg>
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
