import type { Metadata } from 'next';
import { ExplainerVideo } from '../explainer-video';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadGuestData } from '@/lib/guest-data';
import { HOST_PRICES, HOST_TEXTS_PER_MONTH, HOST_TIER_NAME, HOST_TRIAL_DAYS, HOST_TRIAL_TEXTS, type HostPass, type HostTier, passesOnSale } from '@/lib/host-rules';
import { hostSignupOpen } from '@/lib/host-billing';
import { hostsOn } from '@/lib/hosts';
import { isMailConfigured } from '@/lib/mailer';
import { money } from '@/lib/partner-offer';
import { crumbs, jsonLd, SITE } from '@/lib/site';
import { SiteFooter } from '../site-footer';
import { HostPreview } from './host-preview';

// Built ahead and refreshed every two minutes. Must not read the address, cookies or headers.
export const revalidate = 120;

export const metadata: Metadata = {
  title: { absolute: 'Big Bear Airbnb & Cabin Host Road Alerts | Live Big Bear' },
  description: 'Give your Big Bear guests live road conditions, chain control and cameras on a page with your name. For Airbnb and Vrbo hosts and cabin rental agencies.',
  alternates: { canonical: '/hosts' },
};

const host = SITE.replace(/^https?:\/\/(www\.)?/, '');
const PASS_NAME: Record<HostPass, string> = { winter: 'Winter Pass', summer: 'Summer Pass', yearly: 'Yearly' };
const PASS_NOTE: Record<HostPass, string> = {
  winter: 'One payment. Runs through April 30. Does not renew.',
  summer: 'One payment. Runs through October 31. Does not renew.',
  yearly: `${HOST_TRIAL_DAYS} days free, then billed once a year. Cancel any time.`,
};
const TIERS: HostTier[] = ['solo', 'agency'];

const FAQ: { q: string; a: string }[] = [
  { q: 'What do my guests get?', a: 'A page with your cabin or agency name on it that shows whether the roads to Big Bear are open, closed or under chain control right now, with the weather and a live camera. They can also get free road alerts by email or text for the days of their stay.' },
  { q: 'Do guests need an app or an account?', a: 'No. They open your link or scan your QR code. Alerts stop by themselves when their stay ends.' },
  { q: 'Does it work with Airbnb, Vrbo or my booking software?', a: 'Yes, because it does not connect to any of them. You paste your link into your booking message or print the QR code for the cabin.' },
  { q: 'What is the difference between Solo and Agency?', a: `How many guest texts are included each month: up to ${HOST_TEXTS_PER_MONTH.solo} for Solo and up to ${HOST_TEXTS_PER_MONTH.agency} for Agency. Guest emails are included on both. Most hosts with one to three cabins fit Solo.` },
  { q: 'What happens if I use all my texts in a month?', a: 'Guest texts pause until the next month and new guests are offered email alerts. You are never charged extra, and your guest page keeps working.' },
  { q: 'Is this run by Caltrans?', a: 'No. Live Big Bear is an independent site. It reads the public Caltrans and CHP feeds every few minutes and puts the answer in one place.' },
  { q: 'What if I stop paying?', a: 'Your page address keeps working and shows road conditions without your name. Your printed QR code never leads to an error, and paying again restores your page.' },
];

/**
 * All three passes are shown with their prices, so a host sees the whole offer. Only the ones on
 * sale today can be picked in the signup form. The Summer Pass is shown with the date it starts.
 */
const SHOWN_PASSES: HostPass[] = ['winter', 'summer', 'yearly'];
const SUMMER_SOON = 'One payment. Covers May 1 through October 31. On sale from May 1, 2027.';

/**
 * What a host's guests get in each season, shown beside the plans. `now` is only what the guest
 * page and guest alerts do today. `planned` is the summer side that does not exist yet, and the
 * page dates it ("Coming by May 2027"): it must never read as something a guest gets today.
 * Fire and evacuation notices are left out on purpose: the site does not send those as alerts.
 */
const SEASONS: { name: string; when: string; now: string[]; planned: string[] }[] = [
  {
    name: 'Winter',
    when: 'Storm season, when chains and closures decide the drive.',
    now: [
      'Chain control on every road up the mountain, as it starts and ends',
      'Road closures and reopenings',
      'One morning summary on days with chains or closures',
      'The weather right now and a live camera in the Village',
      'Alerts by email or text, only for the days of the stay',
    ],
    planned: [],
  },
  {
    name: 'Summer',
    when: 'Spring to fall, when the roads are usually clear.',
    now: ['Road closures and reopenings', 'The weather right now and a live camera in the Village', 'Alerts by email or text, only for the days of the stay'],
    planned: ['How long the drive down the hill is taking, for the Sunday trip home', 'Lake conditions and which launch ramps are open', 'Smoky air days'],
  },
];

/** The public page for cabin hosts and rental agencies. */
export default async function HostsPage() {
  if (!hostsOn()) notFound();
  const now = new Date();
  const [data] = await Promise.all([loadGuestData('Big Bear Lake', now)]);
  const passes = passesOnSale(now);
  const app = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Live Big Bear guest road alerts',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: `${SITE}/hosts`,
    description: 'A road conditions page with a cabin host’s name on it, and free road alerts for their guests during a stay in Big Bear.',
    offers: TIERS.flatMap((tier) => passes.map((pass) => ({ '@type': 'Offer', name: `${HOST_TIER_NAME[tier]}, ${PASS_NAME[pass]}`, price: (HOST_PRICES[tier][pass] / 100).toFixed(2), priceCurrency: 'USD' }))),
  };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };

  return (
    <div className="shell shell-wide">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(app)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Live Big Bear', path: '/' }, { name: 'For cabin hosts', path: '/hosts' }]))} />
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> Live Big Bear
      </Link>
      <div className="title">
        <h1>Road alerts for your Big Bear cabin guests</h1>
        <p>Your name on a live road page. Free alerts for their stay. No booking software to connect.</p>
      </div>

      <ExplainerVideo name="hosts" label="A 30-second video: how guest road alerts work for cabin hosts" />

      <section>
        <p className="lede">
          Every winter guest asks the same thing before they drive up: are the roads open, and do I need chains? Give them one link that answers it, with your cabin or agency name at the top. It shows chain control and closures on Hwy 330, Hwy 18 and Hwy 38 as they are right now.
        </p>
      </section>

      <HostPreview data={data} host={host} passes={hostSignupOpen(now) ? passes : null} canEmail={isMailConfigured()}>
      <section>
        <h2>How it works</h2>
        <div className="list">
          {[
            ['1. Get your link and QR code', `A page at ${host}/p/your-name that never changes, so a printed card keeps working.`],
            ['2. Share it', 'Paste it into your Airbnb or Vrbo booking message, or print the QR code for the cabin.'],
            ['3. Guests check before they drive', 'They see chain control, closures, the weather and a live camera. No app and no account.'],
            ['4. Alerts for their stay', 'A guest taps 3, 5 or 7 days and gets road alerts by email or text. They stop by themselves.'],
          ].map(([name, sub]) => (
            <div key={name} className="row row-static">
              <span className="row-text">
                <span className="row-name">{name}</span>
                <span className="row-sub">{sub}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section id="seasons">
        <h2>What your guests get, by season</h2>
        <div className="host-prices">
          {SEASONS.map((season) => (
            <div key={season.name} className="host-price">
              <h3>{season.name}</h3>
              <p className="note" style={{ margin: 0 }}>
                {season.when}
              </p>
              <ul className="host-season-list">
                {season.now.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {season.planned.length > 0 && (
                <>
                  <p className="host-season-planned">Coming by May 2027</p>
                  <ul className="host-season-list host-season-later">
                    {season.planned.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
        <p className="note">The Winter Pass covers winter, the Summer Pass covers summer, and the yearly plan covers both, so your guest page and QR code work all year.</p>
      </section>

      <section id="prices">
        <h2>Prices</h2>
        <div className="host-prices">
          {TIERS.map((tier) => (
            <div key={tier} className="host-price">
              <h3>{HOST_TIER_NAME[tier]}</h3>
              <p className="note" style={{ margin: 0 }}>
                Up to {HOST_TEXTS_PER_MONTH[tier]} guest texts a month. Guest emails included.{tier === 'solo' ? ' Fits most hosts with one to three cabins.' : ' For agencies and hosts with many cabins.'}
              </p>
              {SHOWN_PASSES.map((pass) => (
                <div key={pass} className="host-price-row">
                  <span className="row-text">
                    <span className="row-name">{PASS_NAME[pass]}</span>
                    <span className="row-sub">
                      {passes.includes(pass) ? PASS_NOTE[pass] : SUMMER_SOON}
                      {pass === 'yearly' ? ` The trial includes up to ${HOST_TRIAL_TEXTS[tier]} guest texts.` : ''}
                    </span>
                  </span>
                  <span className="host-price-amount">
                    {money(HOST_PRICES[tier][pass])}
                    {pass === 'yearly' ? ' a year' : ''}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="note">Need more than {HOST_TEXTS_PER_MONTH.agency} guest texts a month? <Link href="/about">Contact us</Link>.</p>
      </section>

      </HostPreview>

      <section>
        <h2>Questions</h2>
        {FAQ.map((f) => (
          <div key={f.q} style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 16, margin: '0 0 4px' }}>{f.q}</h3>
            <p className="note" style={{ margin: 0 }}>
              {f.a}
            </p>
          </div>
        ))}
      </section>

      <SiteFooter>Road status comes from Caltrans and can lag conditions on the road. Live Big Bear is not run by Caltrans, the CHP or any agency.</SiteFooter>
    </div>
  );
}
