import type { Metadata } from 'next';
import Link from 'next/link';
import { getAir } from '@/lib/air';
import { getCameras } from '@/lib/cameras';
import { getIncidents } from '@/lib/chp';
import { COMMUNITIES } from '@/lib/communities';
import { getFires } from '@/lib/fires';
import { getLake } from '@/lib/lake';
import { crumbs, jsonLd } from '@/lib/site';
import { getDriveTimes } from '@/lib/drivetime';
import { getSigns } from '@/lib/signs';
import { getSnowpack } from '@/lib/snowpack';
import { SOURCES } from '@/lib/sources';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { getWeather } from '@/lib/weather';
import { SiteFooter } from '../site-footer';

// Built ahead and refreshed every five minutes: the "answering now" marks are live.
export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: 'Where Live Big Bear gets its data: Caltrans, the Weather Service, CAL FIRE and more' },
  description:
    'Every source behind Live Big Bear: Caltrans chain control and cameras, National Weather Service forecasts and alerts, CAL FIRE, AirNow, the Forest Service and the water district. How often each is checked and what to keep in mind.',
  alternates: { canonical: '/sources' },
};

const ANSWERS = [
  {
    question: 'Where does Live Big Bear get its road information?',
    answer: 'Chain control and closures on Hwy 330, Hwy 18 and Hwy 38 come from Caltrans, checked every 2 minutes. Crashes and hazards come from the California Highway Patrol’s public log, checked every minute. Highway camera pictures come from Caltrans.',
  },
  {
    question: 'Is Live Big Bear run by Caltrans, the Forest Service or the City of Big Bear Lake?',
    answer:
      'No. It is an independent community app. It gathers what Caltrans, the California Highway Patrol, the National Weather Service, CAL FIRE, the Forest Service, the water district and others publish and puts it on one screen. Each agency has the final word on its own information.',
  },
  {
    question: 'How current is the information?',
    answer:
      'CHP incidents are checked every minute, road status every 2 minutes, weather alerts, cameras and fires every 5 minutes, current conditions every 10 minutes, and the forecast and air quality every 30 minutes. Every source can still lag what is happening on the road, so follow posted signs.',
  },
];

const faq = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: ANSWERS.map((a) => ({ '@type': 'Question', name: a.question, acceptedAnswer: { '@type': 'Answer', text: a.answer } })),
};

export default async function SourcesPage() {
  const [snap, cams, weather, fires, air, lake, pack, chp, signs, drive] = await Promise.all([loadSnapshot(undefined), getCameras(), getWeather(COMMUNITIES[0]), getFires(), getAir(), getLake(), getSnowpack(), getIncidents(), getSigns(), getDriveTimes()]);
  // Is each source answering right now? Undefined where there is nothing live to check.
  const live: Record<string, boolean | undefined> = {
    chains: snap.ok,
    chp: chp.off ? undefined : chp.ok && !chp.keptFrom,
    signs: signs.ok,
    drive: drive.enabled ? drive.ok : undefined,
    cameras: cams.ok,
    weather: weather.ok,
    now: weather.ok && weather.observation !== null,
    snow: pack.ok,
    fires: fires.ok,
    air: air.configured ? air.ok : undefined,
    lake: lake.ok,
  };
  return (
    <div className="shell">
      <Link href="/about" className="back">
        <span aria-hidden="true">‹</span> About
      </Link>
      <div className="title">
        <h1>Where the data comes from</h1>
        <p>Every number on this site comes from a public agency or a named service. This page lists each one, how often it is checked, and what to keep in mind. As of {pacificTime(snap.fetchedAt)}.</p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'About', path: '/about' }, { name: 'Where the data comes from', path: '/sources' }]))} />

      {SOURCES.map((s) => (
        <section key={s.id} id={s.id}>
          <h2>{s.what}</h2>
          <div className="list">
            <div className="row row-static">
              <span className="row-text">
                <span className="row-name">{s.from}</span>
                <span className="row-sub">{s.how}.</span>
              </span>
              {live[s.id] !== undefined && <span className={`state ${live[s.id] ? 'state-open' : 'state-closed'}`}>{live[s.id] ? 'Answering now' : 'Not answering'}</span>}
            </div>
            <div className="row row-static">
              <span className="row-text">
                <span className="row-sub" style={{ color: 'var(--ink)' }}>
                  {s.limits}
                </span>
              </span>
            </div>
            <div className="row row-static">
              <span className="row-text">
                <span className="row-sub">
                  On this site:{' '}
                  {s.pages.map((p, i) => (
                    <span key={p.href}>
                      {i > 0 && ', '}
                      <Link href={p.href}>{p.name}</Link>
                    </span>
                  ))}
                  . The original:{' '}
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.urlName}
                  </a>
                  .
                </span>
              </span>
            </div>
          </div>
        </section>
      ))}

      {ANSWERS.map((a) => (
        <section key={a.question}>
          <h2>{a.question}</h2>
          <p className="lede">{a.answer}</p>
        </section>
      ))}

      <section>
        <h2>What this site adds</h2>
        <p className="lede">
          The site does not measure anything itself. What it adds is putting the sources side by side, saying in one line which way up is clearest, and keeping its own record of when each road&apos;s status changed. Star
          ratings on trails, campgrounds and off-road routes come only from visitors. Where the site has worked something out, the page says so.
        </p>
      </section>

      <section>
        <h2>The same answer as data</h2>
        <p className="lede">
          The current road status, chain control, CHP crash reports and weather alerts are also published as plain data at <a href="/now.json">livebigbear.com/now.json</a>, refreshed about once a minute. It is free to read and
          quote with a link back to this site. Drive times are not in it: they come from TomTom and are shown on the pages only.
        </p>
      </section>

      <p className="note">
        More about who runs the site on the <Link href="/about">About page</Link>.
      </p>
      <SiteFooter />
    </div>
  );
}
