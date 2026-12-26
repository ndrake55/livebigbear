import type { Metadata } from 'next';
import Link from 'next/link';
import { getIncidents } from '@/lib/chp';
import { roadAnswer } from '@/lib/closure';
import { APPROACHES } from '@/lib/routes';
import { crumbs, jsonLd } from '@/lib/site';
import { ADVENTURE_PASS, FOREST_SNOW_PLAY, SLEDDING_CHECKED, SLEDDING_RULES, SLEDDING_SOURCES, sleddingSnow, TUBING_PARKS, WINTER_CLOSED } from '@/lib/sledding';
import { depthText, getSnowpack, SNOWPACK_SOURCE_URL } from '@/lib/snowpack';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { AlertPrompt } from '../alert-prompt';
import { SiteFooter } from '../site-footer';

// Built ahead and refreshed every two minutes. Must not read the address, cookies or headers.
export const revalidate = 120;

export const metadata: Metadata = {
  title: 'Big Bear sledding and snow play: where to go, snow on the ground and roads right now',
  description:
    'Where to sled in Big Bear: the snow tubing parks and free snow play on forest land, with how much snow is on the ground today, whether you need chains to get there, and the rules that get people ticketed.',
  alternates: { canonical: '/sledding' },
};

const FAQ = (snow: string): { q: string; a: string }[] => [
  { q: 'Is there enough snow to sled in Big Bear right now?', a: snow },
  { q: 'Where can you sled for free in Big Bear?', a: `On public land, such as the National Forest, city parks and picnic areas, away from roads. The Forest Service names the ${FOREST_SNOW_PLAY.name}, ${FOREST_SNOW_PLAY.where.charAt(0).toLowerCase()}${FOREST_SNOW_PLAY.where.slice(1)}. You bring your own sled and need a pass to park when there is snow.` },
  { q: 'Do I need an Adventure Pass to sled in Big Bear?', a: `Yes, to park on National Forest land when there is snow on the ground. ${ADVENTURE_PASS.line} You do not need one at the paid tubing parks.` },
  { q: 'Can you sled on the side of the highway or in a turnout?', a: 'No. Sledding near a road is dangerous, and turnouts are for putting on chains, letting drivers pass and emergencies.' },
];

/** Where to sled, with today's snow and roads on top. A winter page. */
export default async function SleddingPage() {
  const [snap, chp, pack] = await Promise.all([loadSnapshot(undefined), getIncidents(undefined), getSnowpack()]);
  const roads = snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level, since: r.since }));
  const v = roadAnswer(roads, chp, APPROACHES);
  const towns = pack.ok ? pack.spots.filter((p) => p.town) : [];
  const snow = sleddingSnow(towns.map((p) => p.inches));
  const faq = FAQ(snow);
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };

  return (
    <div className="shell">
      <Link href="/explore" className="back">
        <span aria-hidden="true">‹</span> Explore
      </Link>
      <div className="title">
        <h1>Sledding and snow play in Big Bear</h1>
        <p>Where to go, how much snow there is, and whether you can get there.</p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Explore', path: '/explore' }, { name: 'Sledding', path: '/sledding' }]))} />

      <section className="bento">
        <div className="bento-head">
          <h2>Snow on the ground today</h2>
          <a href={SNOWPACK_SOURCE_URL} target="_blank" rel="noopener noreferrer">
            National map
          </a>
        </div>
        <p className="lede" style={{ marginTop: 0 }}>
          {snow}
        </p>
        {towns.length > 0 && (
          <div className="road-rows">
            {towns.map((p) => (
              <div key={p.id} className="road-row">
                <span className="row-text">
                  <span className="row-name">{p.name}</span>
                  <span className="row-sub">{p.note}</span>
                </span>
                <span className="runs-depth">{depthText(p.inches)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="note">A daily estimate from the National Weather Service, not a measurement on any one hill.</p>
      </section>

      <section className="bento">
        <div className="bento-head">
          <h2>Getting there right now</h2>
          <Link href="/">Every road</Link>
        </div>
        <p className="lede" style={{ marginTop: 0 }}>
          <strong>{v.headline}</strong>
        </p>
        {v.detail && <p className="note">{v.detail}</p>}
        {snap.ok && <p className="note">Checked with Caltrans at {pacificTime(snap.fetchedAt)}.</p>}
      </section>

      <section>
        <h2>Snow tubing parks</h2>
        <p className="note" style={{ marginTop: 0 }}>
          You buy a ticket, they give you the tube, and a lift takes you back up. They make their own snow, so they can run when there is none in town. Prices, hours and whether they are open today are on each park’s own site.
        </p>
        <div className="list">
          {TUBING_PARKS.map((p) => (
            <div key={p.name} className="row row-static">
              <span className="row-text">
                <span className="row-name">{p.name}</span>
                <span className="row-sub">{p.where}</span>
                <span className="row-sub">{p.about}</span>
                <span className="row-sub">
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    Tickets and hours
                  </a>
                  {p.road && (
                    <>
                      {' · '}
                      <Link href={p.road.href}>{p.road.label}</Link>
                    </>
                  )}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Free snow play on forest land</h2>
        <p className="lede">
          You can sled for free on public land, such as the National Forest, city parks and picnic areas, as long as you are away from roads. The Forest Service names one snow play area in Big Bear:
        </p>
        <div className="list">
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">{FOREST_SNOW_PLAY.name}</span>
              <span className="row-sub">{FOREST_SNOW_PLAY.where}</span>
              {FOREST_SNOW_PLAY.facts.map((f) => (
                <span key={f} className="row-sub">
                  {f}
                </span>
              ))}
              <span className="row-sub">
                Whether it is open changes. Check the{' '}
                <a href={FOREST_SNOW_PLAY.url} target="_blank" rel="noopener noreferrer">
                  Forest Service page
                </a>{' '}
                or call the Big Bear Discovery Center at <a href="tel:+19093822790">{FOREST_SNOW_PLAY.phone}</a> before you go.
              </span>
            </span>
          </div>
        </div>
        <p className="note">
          {ADVENTURE_PASS.line}{' '}
          <a href={ADVENTURE_PASS.url} target="_blank" rel="noopener noreferrer">
            Where to buy one
          </a>
          .
        </p>
      </section>

      <section>
        <h2>Closed in winter</h2>
        <div className="list">
          {WINTER_CLOSED.map((c) => (
            <div key={c.name} className="row row-static">
              <span className="row-text">
                <span className="row-name">{c.name}</span>
                <span className="row-sub">{c.why}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="note">Some older sledding guides still list these. Please do not go there for snow play.</p>
      </section>

      <section>
        <h2>The rules that get people hurt or ticketed</h2>
        <div className="list">
          {SLEDDING_RULES.map((r) => (
            <div key={r.rule} className="row row-static">
              <span className="row-text">
                <span className="row-name">{r.rule}</span>
                <span className="row-sub">{r.why}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="note">Walk the hill before you sled it. Snow hides rocks, stumps and fences.</p>
      </section>

      <section>
        <h2>Questions</h2>
        {faq.map((f) => (
          <div key={f.q} style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 16, margin: '0 0 4px' }}>{f.q}</h3>
            <p className="note" style={{ margin: 0 }}>
              {f.a}
            </p>
          </div>
        ))}
      </section>

      <AlertPrompt variant="line" />

      <SiteFooter>
        Places and rules were checked on {SLEDDING_CHECKED} against{' '}
        {SLEDDING_SOURCES.map((s, i) => (
          <span key={s.url}>
            {i > 0 && ', '}
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.name}
            </a>
          </span>
        ))}
        . They can change. Road status comes from Caltrans and can lag conditions on the road. Live Big Bear is not run by any of the parks or the Forest Service.
      </SiteFooter>
    </div>
  );
}
