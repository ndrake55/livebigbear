import type { Metadata } from 'next';
import Link from 'next/link';
import { badgeCode, BADGE_SIZE, WIDGET_SIZE, widgetCode } from '@/lib/badge';
import { crumbs, jsonLd, SITE } from '@/lib/site';
import { CopyBox } from './copy-box';
import { SiteFooter } from '../site-footer';

export const metadata: Metadata = {
  alternates: { canonical: '/embed' },
  title: 'Big Bear road conditions badge for your website',
  description: 'Show live Big Bear road conditions on your own website: a free badge with chain control and closures on Hwy 330, Hwy 18 and Hwy 38. Copy one line of code.',
};

/** For lodges, cabin rentals, shops and community pages: put the live road status on your own site. */
export default function EmbedPage() {
  return (
    <div className="shell">
      <Link href="/about" className="back">
        <span aria-hidden="true">‹</span> About
      </Link>
      <div className="title">
        <h1>Put Big Bear road conditions on your website</h1>
        <p>A free live badge for lodges, cabin rentals, shops and community pages.</p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Badge for your website', path: '/embed' }]))} />

      <section className="card">
        <h2>The badge</h2>
        <p className="note" style={{ marginTop: 4, marginBottom: 12 }}>
          A small picture that says whether the roads into the valley are open, closed or under chain control. It updates by itself every couple of minutes and links to this site. It works anywhere a picture works,
          including WordPress, Wix and Squarespace.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badge.svg" alt="The badge as it looks right now" width={BADGE_SIZE.width} height={BADGE_SIZE.height} style={{ maxWidth: '100%', height: 'auto' }} />
        <CopyBox code={badgeCode(SITE)} label="Code for the badge" />
        <details style={{ marginTop: 12 }}>
          <summary>A light version for dark pages</summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/badge.svg?theme=light" alt="The light badge as it looks right now" width={BADGE_SIZE.width} height={BADGE_SIZE.height} style={{ maxWidth: '100%', height: 'auto', marginTop: 8 }} />
          <CopyBox code={badgeCode(SITE, 'light')} label="Code for the light badge" />
        </details>
      </section>

      <section className="card">
        <h2>The live box</h2>
        <p className="note" style={{ marginTop: 4, marginBottom: 12 }}>
          A little more detail: every road into the valley with its own status. It sits in a frame, so your page needs to allow frames.
        </p>
        <iframe src="/embed/widget" title="The live box as it looks right now" width={WIDGET_SIZE.width} height={WIDGET_SIZE.height} style={{ border: 0, maxWidth: '100%' }} loading="lazy" />
        <CopyBox code={widgetCode(SITE)} label="Code for the live box" />
      </section>

      <section>
        <h2>How do I add it?</h2>
        <p className="lede">
          Copy the code and paste it where you want the badge to show. In WordPress, add a Custom HTML block and paste it there. In Wix or Squarespace, use the Embed or Code block.
        </p>
      </section>
      <section>
        <h2>What does it cost?</h2>
        <p className="lede">
          Nothing. Please leave the link to Live Big Bear in place and do not change the code so the badge says something else. The badge may change or be withdrawn, and it carries the same limits as the rest of this
          site: Caltrans data can lag the road, so always follow posted signs.
        </p>
      </section>
      <p className="note">
        Chain control and closures come from Caltrans. <Link href="/sources">Where the data comes from</Link>
      </p>
      <SiteFooter />
    </div>
  );
}
