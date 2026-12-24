import type { Metadata } from 'next';
import Link from 'next/link';
import { legal } from '@/lib/legal';
import { SITE } from '@/lib/site';
import { SOURCES } from '@/lib/sources';

/**
 * For reporters. This page is sent by email and is deliberately not linked from any page or
 * listed in the sitemap, so it stays out of visitors' way.
 */
export const metadata: Metadata = {
  title: 'Live Big Bear for reporters: road closures, chain control and contact',
  description:
    'Facts for news stories about the roads into the Big Bear Valley: what Live Big Bear tracks, where the data comes from, how to credit it and who to contact.',
  alternates: { canonical: '/press' },
};

const host = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');

export default function PressPage() {
  const l = legal();
  return (
    <div className="shell">
      <div className="title">
        <h1>Live Big Bear for reporters</h1>
        <p>Road closures and chain control on the way to Big Bear, with the times they changed.</p>
      </div>

      <section>
        <p className="lede">
          Live Big Bear ({host}) is a free, independent site that shows live conditions on the three roads into the
          Big Bear Valley: Hwy 330, Hwy 18 and Hwy 38. It is not run by Caltrans, the CHP or any other agency. It
          reads what those agencies publish and puts the answer on one screen.
        </p>
      </section>

      <section>
        <h2>What we can give you for a story</h2>
        <div className="list">
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">Road status right now</span>
              <span className="row-sub">Open, closed or chain control on each road, and when it last changed. Checked with Caltrans every 10 minutes.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">Crashes and hazards</span>
              <span className="row-sub">CHP incident reports on those roads, in plain words.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">Drive times</span>
              <span className="row-sub">How long each way up the hill is taking, shown on the site during the day.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">A quote or a number</span>
              <span className="row-sub">On short notice during a storm. Use the contact below.</span>
            </span>
          </div>
        </div>
      </section>

      <section>
        <h2>Contact</h2>
        <p className="lede">
          {l.email ? (
            <>
              {l.operator} runs the site. Email <a href={`mailto:${l.email}`}>{l.email}</a>.
            </>
          ) : (
            <>{l.operator} runs the site. Reply to the email that sent you here.</>
          )}
        </p>
      </section>

      <section>
        <h2>How to credit it</h2>
        <p className="lede">
          &ldquo;Live Big Bear ({host})&rdquo;. A link to <a href={`${SITE}/`}>{host}</a> is welcome and not required. The road status
          itself comes from Caltrans and the CHP, so please name them as the source of a closure.
        </p>
      </section>

      <section>
        <h2>Things you can use</h2>
        <div className="list">
          <a className="row" href="/now.json">
            <span className="row-text">
              <span className="row-name">Live data feed</span>
              <span className="row-sub">Every road&rsquo;s status and the current incidents as one file, free to use with credit.</span>
            </span>
            <span className="temp" aria-hidden="true">›</span>
          </a>
          <Link className="row" href="/embed">
            <span className="row-text">
              <span className="row-name">Live badge for a story</span>
              <span className="row-sub">A small picture of the road status that updates by itself. Copy one line of code.</span>
            </span>
            <span className="temp" aria-hidden="true">›</span>
          </Link>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">Logo</span>
              <span className="row-sub">
                Download it as a{' '}
                <a href="/icons/icon-512.png" download="live-big-bear-logo.png">
                  PNG picture
                </a>{' '}
                (512 by 512) or a{' '}
                <a href="/icons/icon.svg" download="live-big-bear-logo.svg">
                  scalable SVG
                </a>
                .
              </span>
            </span>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badge.svg" alt="The live road status badge as it looks right now" width={320} height={96} style={{ maxWidth: '100%', height: 'auto', marginTop: 12 }} />
      </section>

      <section>
        <h2>Where the data comes from</h2>
        <div className="list">
          {SOURCES.map((s) => (
            <div key={s.id} className="row row-static">
              <span className="row-text">
                <span className="row-name">{s.what}</span>
                <span className="row-sub">{s.from}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="note">
          <Link href="/sources">More about each source</Link>, including how often it is checked.
        </p>
      </section>

      <section>
        <h2>What to keep in mind</h2>
        <p className="lede">
          Every source can lag behind what is happening on the road. For closures and evacuations, the agency in
          charge has the final word. The site never says a road is open unless Caltrans data says so.
        </p>
      </section>
    </div>
  );
}
