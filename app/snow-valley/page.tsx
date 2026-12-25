import type { Metadata } from 'next';
import Link from 'next/link';
import { getIncidents } from '@/lib/chp';
import { effectiveRoads } from '@/lib/closure';
import { crumbs, jsonLd } from '@/lib/site';
import { SNOW_VALLEY_ROADS, snowValleyAnswer, snowValleyWays } from '@/lib/snow-valley';
import { LABEL, parseLevel } from '@/lib/status';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { AlertPrompt } from '../alert-prompt';
import { IncidentList } from '../incident-list';
import { SiteFooter } from '../site-footer';

// Built ahead and refreshed every two minutes. Must not read the address, cookies or headers.
export const revalidate = 120;

export const metadata: Metadata = {
  title: 'Snow Valley road conditions right now: chains and closures on Hwy 18 and Hwy 330',
  description:
    'Live road conditions for the drive to Snow Valley: chain control and closures on Hwy 330 from Highland, Hwy 18 through Crestline and Hwy 18 past Running Springs. Checked with Caltrans every few minutes.',
  alternates: { canonical: '/snow-valley' },
};

const question = 'Are chains required to get to Snow Valley right now?';

/** The drive to Snow Valley, answered from the roads the app already watches. */
export default async function SnowValleyPage() {
  const [snap, chp] = await Promise.all([loadSnapshot(undefined), getIncidents(undefined)]);
  const all = snap.routes.map((x) => ({ id: x.def.id, name: x.def.name, level: x.level, since: x.since }));
  const roads = effectiveRoads(all, chp).filter((r) => (SNOW_VALLEY_ROADS as readonly string[]).includes(r.id));
  const answer = snowValleyAnswer(roads);
  const ways = snowValleyWays(roads);
  const front = snap.routes.find((x) => x.def.id === '18-front');
  const said = answer.level === 'unknown' ? answer.detail : `As of ${pacificTime(snap.fetchedAt)} Pacific time: ${answer.headline.toLowerCase()}. ${answer.detail}`.trim();
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: said } }],
  };

  return (
    <div className="shell">
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> All roads
      </Link>
      <div className="title">
        <h1>Snow Valley road conditions</h1>
        <p>Chains and closures on the drive up, right now.</p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Roads', path: '/' }, { name: 'Snow Valley', path: '/snow-valley' }]))} />

      <section className={`banner banner-${answer.level}`}>
        <div className="eyebrow">{LABEL[answer.level]}</div>
        <h2>{answer.headline}</h2>
        {answer.detail && <p>{answer.detail}</p>}
        {snap.ok && <div className="since">Checked with Caltrans at {pacificTime(snap.fetchedAt)}</div>}
      </section>

      <section>
        <h2>Each way to Snow Valley</h2>
        <div className="list">
          {ways.map((w) => (
            <div key={w.via} className="row row-static">
              <span className="row-text">
                <span className="row-name">{w.from}</span>
                <span className="row-sub">{w.via}</span>
              </span>
              <span className={`state state-${w.level}`}>{LABEL[w.level]}</span>
            </div>
          ))}
        </div>
        <p className="note">Each way shows the strictest status along it. Snow Valley is on Hwy 18, about five miles east of Running Springs.</p>
      </section>

      <section>
        <h2>The roads, one by one</h2>
        <div className="list">
          {roads.map((r) => (
            <Link key={r.id} href={`/roads/${r.id}`} className="row">
              <span className="row-text">
                <span className="row-name">{r.name}</span>
                <span className="row-sub">{snap.routes.find((x) => x.def.id === r.id)?.def.sub}</span>
              </span>
              <span className={`state state-${r.level}`}>{LABEL[r.level]}</span>
            </Link>
          ))}
        </div>
      </section>

      {front && front.points.length > 0 && (
        <section>
          <h2>Chain control points on Hwy 18 past Running Springs</h2>
          <div className="list">
            {front.points.map((p, i) => {
              const level = parseLevel(p.status, p.description);
              return (
                <div key={i} className="row row-static">
                  <span className="row-text">
                    <span className="row-name">{p.locationName || p.nearbyPlace || 'Unnamed point'}</span>
                    {p.description && <span className="row-sub">{p.description}</span>}
                  </span>
                  <span className={`state state-${level}`}>{LABEL[level]}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!chp.off && (
        <section>
          <h2>Crashes and hazards on Hwy 18 past Running Springs</h2>
          <IncidentList data={chp} route="18-front" />
          <p className="note">
            For the climb itself, see crashes on <Link href="/roads/330#incidents">Hwy 330</Link> and <Link href="/roads/18-crestline#incidents">Hwy 18 through Crestline</Link>.
          </p>
        </section>
      )}

      <section>
        <h2>{question}</h2>
        <p className="lede">{said}</p>
      </section>

      <section>
        <h2>See the mountain</h2>
        <p className="lede">
          Snow Valley&rsquo;s own webcams and snow report are on the{' '}
          <a href="https://www.bigbearmountainresort.com/webcams/snow-valley" rel="noopener">
            resort&rsquo;s website
          </a>
          . Road and highway cameras are on our <Link href="/cameras">cameras page</Link>.
        </p>
      </section>

      <AlertPrompt road={{ id: '18-front', name: 'Hwy 18 front side' }} />

      <SiteFooter>
        Road status comes from Caltrans and can lag conditions on the road. Always follow posted signs. Live Big Bear is not run by Snow Valley or Big Bear Mountain Resort.
      </SiteFooter>
    </div>
  );
}
