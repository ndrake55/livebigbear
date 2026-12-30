import type { Metadata } from 'next';
import { isMailConfigured } from '@/lib/mailer';
import { APPLY_NAME_MAX, APPLY_WHERE_MAX } from '@/lib/partner-applications';
import { ApplyForm } from './apply-form';
import { ExplainerVideo } from '../explainer-video';
import Link from 'next/link';
import { legal } from '@/lib/legal';
import { money, PAYOUT_MIN_CENTS, PAYOUT_WAYS, PAYOUT_WHEN, USUAL_BOUNTY_CENTS } from '@/lib/partner-offer';
import { BOUNTY_WAIT_DAYS, REF_DAYS } from '@/lib/partners';
import { crumbs, jsonLd, SITE } from '@/lib/site';
import { SiteFooter } from '../site-footer';

/**
 * The public page about the partner program. Plain text, the same for every visitor: it does not
 * know which partner is reading, so it names no partner's discount. Each partner's own amounts
 * are on their private numbers page.
 */
export const metadata: Metadata = {
  title: 'Partner program: earn when your audience gets Big Bear road alerts by text',
  description:
    'Run a local page, newsletter, shop or rental? Share your Live Big Bear link and earn a one-time amount for each new paid text alert subscriber you send. How it works, when you are paid and how to apply.',
  alternates: { canonical: '/partner-program' },
};

const host = SITE.replace(/^https?:\/\/(www\.)?/, '');
const bounty = money(USUAL_BOUNTY_CENTS);
const minimum = money(PAYOUT_MIN_CENTS);

const FAQ: { q: string; a: string }[] = [
  { q: 'Do I earn anything when a subscriber renews?', a: 'No. You earn once, for the first year of a new paid text alert subscriber. Renewals pay nothing.' },
  { q: 'Do free email signups count?', a: 'No. Free storm-day emails stay free and earn nothing. Your numbers page still shows how many came from your link.' },
  { q: 'What if someone asks for a refund?', a: `A payment refunded in its first ${BOUNTY_WAIT_DAYS} days earns nothing. So does a payment the customer disputes with their card company before we have paid you for it.` },
  { q: 'Does my audience get a discount?', a: 'Only if we set one up with you. The amount is set for each partner and comes off the first year. Your numbers page shows yours.' },
  { q: 'Can someone type my code without using my link?', a: 'Yes, if your link comes with a discount. The same code typed on the payment page takes the discount off and credits you. A link with no discount has no code to type, so it only works as a link.' },
  { q: 'What if someone opened another partner’s link first?', a: `The link a person opened most recently, within the last ${REF_DAYS} days, gets the credit, even if they type a different code on the payment page.` },
  { q: 'Do I need a website?', a: 'No. A social page, a newsletter, a text to your guests or a sign in your shop all work, as long as people can open your link.' },
  { q: 'Can I see who signed up?', a: 'No. Your numbers page shows counts only. Names, email addresses and phone numbers are never shared.' },
];

export default function PartnerProgramPage() {
  const l = legal();
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
  const subject = encodeURIComponent('Live Big Bear partner program');
  return (
    <div className="shell">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'About', path: '/about' }, { name: 'Partner program', path: '/partner-program' }]))} />
      <Link href="/about" className="back">
        <span aria-hidden="true">‹</span> About
      </Link>
      <div className="title">
        <h1>Live Big Bear partner program</h1>
        <p>Earn when the people you send here sign up for text alerts.</p>
      </div>

      <ExplainerVideo name="partners" label="A 30-second video: how the Live Big Bear partner program works" />

      <section>
        <p className="lede">
          If you run a local page, a newsletter, a shop or a cabin rental, your people already ask you whether the roads
          are open. Send them to Live Big Bear with your own link. When one of them buys the{' '}
          <Link href="/alerts">text alert plan</Link>, you earn.
        </p>
      </section>

      <section>
        <h2>What you earn</h2>
        <p className="lede">
          A set amount, one time, for each new paid text alert subscriber you send. For most partners that is {bounty}.
          Your amount is agreed when you join and shown on your numbers page. You earn nothing on renewals and nothing
          for free email signups.
        </p>
      </section>

      <section>
        <h2>What your audience gets</h2>
        <p className="lede">
          The same alerts as everyone else, and a discount on their first year if we set one up with you. The discount
          is set for each partner, so it is not listed here. If you have one, your numbers page shows the amount.
        </p>
      </section>

      <section>
        <h2>How it works</h2>
        <div className="list">
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">1. You get a link</span>
              <span className="row-sub">It looks like {host}/r/YOURCODE. Share it wherever your audience is.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">2. Someone opens it</span>
              <span className="row-sub">Their browser remembers your code for {REF_DAYS} days, so they do not have to sign up that day.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">3. They buy the text plan</span>
              <span className="row-sub">The signup is credited to you. If your link has a discount, it comes off on the payment page.</span>
            </span>
          </div>
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">4. You are paid</span>
              <span className="row-sub">
                The amount is owed once {BOUNTY_WAIT_DAYS} days pass with no refund or dispute.
              </span>
            </span>
          </div>
        </div>
        <p className="note">
          If your link comes with a discount, people can also type your code on the payment page and you are still
          credited.
        </p>
      </section>

      <section>
        <h2>How and when you are paid</h2>
        <p className="lede">
          We pay {PAYOUT_WHEN}, by {PAYOUT_WAYS}, once you are owed {minimum} or more. Anything under {minimum} carries
          over to the next month. Only amounts past the {BOUNTY_WAIT_DAYS}-day wait are paid.
        </p>
      </section>

      <section>
        <h2>Your numbers page</h2>
        <p className="lede">
          Every partner gets a private page with their link, their amounts and their counts: link visits, free email
          signups, checkouts started, paid signups, and what is waiting, owed and paid. There is no sign-in. The page
          opens with a private address, so keep that address to yourself.
        </p>
      </section>

      <section>
        <h2>The rules, in short</h2>
        <p className="lede">
          Tell your audience you earn from signups. Do not send spam, do not buy ads that use the Live Big Bear name,
          and do not sign up through your own link. The full rules are in the{' '}
          <Link href="/partner-terms">partner terms</Link>.
        </p>
      </section>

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

      <section id="apply">
        <h2>How to apply</h2>
        <p className="lede">
          Tell us who you are and where you would share your link. A person reads every application, and we add partners by hand, so not
          everyone who applies is accepted. If you are, we email you your code, your link and your numbers page.
        </p>
        {isMailConfigured() ? (
          <div className="card">
            <ApplyForm nameMax={APPLY_NAME_MAX} whereMax={APPLY_WHERE_MAX} />
          </div>
        ) : (
          <p className="lede">Applications open soon.</p>
        )}
      </section>
      <SiteFooter />
    </div>
  );
}
