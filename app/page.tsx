import type { Metadata } from 'next';
import { SITE } from '@/lib/site';
import { HomeView } from './home-view';

// Built ahead and refreshed every two minutes. The page must not read anything from the address
// (such as ?demo=storm): doing so makes the server build it again for every single visitor, which
// is what hurts on a storm day. The sample-data preview lives at /demo, and old /?c=fawnskin
// links are forwarded in next.config.mjs.
export const revalidate = 120;

// The words people type come first ("big bear road conditions", "big bear road open"), the name last.
// No live status here: search engines keep a title for hours or days.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
  title: { absolute: 'Big Bear road conditions: open, closed or chains right now | Live Big Bear' },
  description:
    'Are the roads to Big Bear open? Live chain control and closures on Hwy 330, Hwy 18 and Hwy 38, checked with Caltrans every few minutes. With weather and cameras.',
};

const site = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Live Big Bear',
  url: `${SITE}/`,
  description: 'Live road conditions, chain control, weather and outdoor conditions for the Big Bear Valley.',
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(site) }} />
      <HomeView />
    </>
  );
}
