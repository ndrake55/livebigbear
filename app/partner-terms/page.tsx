import type { Metadata } from 'next';
import Link from 'next/link';
import { hostsOn } from '@/lib/hosts';
import { legal } from '@/lib/legal';
import { money, PARTNER_TERMS_UPDATED, PAYOUT_MIN_CENTS, PAYOUT_WAYS, PAYOUT_WHEN } from '@/lib/partner-offer';
import { BOUNTY_WAIT_DAYS, REF_DAYS } from '@/lib/partners';
import { ContactLine, LegalSection as S } from '../legal-bits';
import { SiteFooter } from '../site-footer';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Partner terms',
  description: 'The terms for Live Big Bear referral partners: what earns the one-time amount, when and how it is paid, and what partners agree to.',
  alternates: { canonical: '/partner-terms' },
};

const minimum = money(PAYOUT_MIN_CENTS);

export default function PartnerTermsPage() {
  const l = legal();
  return (
    <div className="shell">
      <Link href="/partner-program" className="back">
        <span aria-hidden="true">‹</span> Partner program
      </Link>
      <div className="title">
        <h1>Partner terms</h1>
        <p>Last updated {PARTNER_TERMS_UPDATED}</p>
      </div>

      <S title="The short version">
        <p className="lede">
          You share your link. When someone you sent buys the text alert plan for the first time, you earn a set amount, once. We pay{' '}
          {PAYOUT_WHEN} after a {BOUNTY_WAIT_DAYS}-day wait. Be honest with your audience, and do not spam.
        </p>
      </S>

      <S title="Who this is between">
        <p className="lede">
          These terms are between you, the partner, and {l.operator}, which runs Live Big Bear (livebigbear.com). “We” and “us” mean{' '}
          {l.operator}. They apply once we have accepted you and given you a link. The site’s <Link href="/terms">Terms of use</Link> and{' '}
          <Link href="/privacy">Privacy policy</Link> apply too.
        </p>
      </S>

      <S title="Joining">
        <p className="lede">
          We review every application and add partners by hand. We may say no. Your code, the amount you earn for each signup and any
          discount for your audience are agreed when you join and shown on your numbers page. They are fixed once set. To change one, we
          switch the old code off and set up a new one.
        </p>
      </S>

      <S title="What earns the amount">
        <p className="lede">
          You earn your amount one time for each person who buys the paid text alert plan for the first time and is credited to you. A
          signup is credited to you when the buyer opened your link in the {REF_DAYS} days before buying, on the same browser, or typed
          your code on the payment page. Typing a code only works if your link comes with a discount.
        </p>
        <p className="lede">
          If a buyer opened one partner’s link and typed another partner’s code, the link they opened gets the credit. Each subscriber is
          credited once, to one partner. You earn nothing for renewals, for free email signups, or for someone who has had the text plan
          before.
        </p>
      </S>

      {hostsOn() && (
        <S title="Referring cabin hosts">
          <p className="lede">
            If we have set your code up for cabin hosts, a cabin owner or rental agency who signs up for guest road alerts with your link or
            code gets the discount shown on your numbers page, off their first pass or first year. You earn the percentage shown there of
            what they actually pay for that first pass or year, one time. Nothing on renewals, and nothing when a host buys again.
          </p>
          <p className="lede">
            The amount is owed {BOUNTY_WAIT_DAYS} days after the host&rsquo;s card is first charged. A yearly plan starts with a free
            trial, so the wait starts when the trial ends and the card is charged. A trial canceled before any charge earns nothing.
          </p>
          <p className="lede">
            <strong>Gift links.</strong> You can also pay for a cabin owner&rsquo;s plan yourself, from your numbers page, and give them the
            link. A gift link works once, for two years from purchase. A gifted year runs for 12 months from the day the owner sets it up
            and does not renew. No discount or payment to you applies to a gift. If a gift purchase is refunded, its unused links stop
            working.
          </p>
          <p className="lede">
            <strong>If you are a real estate agent or other licensed professional,</strong> whether you may accept a referral payment, and
            whether it has to go through your broker, is for you to check and follow. You can ask us to set your payment to nothing and
            give your clients the discount only.
          </p>
        </S>
      )}

      <S title="The wait, refunds and disputes">
        <p className="lede">
          An amount is owed to you once {BOUNTY_WAIT_DAYS} days have passed since the buyer paid. If the payment is refunded in those{' '}
          {BOUNTY_WAIT_DAYS} days, nothing is owed for it. If the buyer disputes the payment with their card company at any time before we
          have paid you for it, nothing is owed for it.
        </p>
      </S>

      <S title="When and how we pay">
        <p className="lede">
          We pay {PAYOUT_WHEN}, by {PAYOUT_WAYS}, to the account you give us. We pay when you are owed {minimum} or more. A smaller
          amount carries over to the next month. It is up to you to give us correct payment details. You are responsible for any taxes on
          what you earn, and we may ask you for tax details before we can pay you.
        </p>
      </S>

      <S title="What you agree to do">
        <p className="lede">
          Whenever you share your link or code, tell your audience plainly that you earn from signups. Describe Live Big Bear honestly: it
          is an independent site, not run by Caltrans, the CHP or any agency, and it cannot promise that a road is open or safe.
        </p>
      </S>

      <S title="What is not allowed">
        <div className="list">
          {[
            ['Signing up yourself', 'No amount is earned when you, or someone acting for you, buy through your own link or code.'],
            ['Spam', 'No unwanted emails, texts, comments or messages, and nothing sent to people who have not agreed to hear from you.'],
            ['Ads using our name', 'Do not buy search or social ads that use “Live Big Bear”, livebigbear.com or close copies of them.'],
            ['Posing as us', 'Do not say or suggest that you are Live Big Bear or speak for it.'],
            ['Tricks to get credit', 'No hidden links, forced clicks, fake signups, or paying people to sign up.'],
          ].map(([name, sub]) => (
            <div key={name} className="row row-static">
              <span className="row-text">
                <span className="row-name">{name}</span>
                <span className="row-sub">{sub}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="lede">Amounts earned by breaking these rules are not owed.</p>
      </S>

      <S title="Your numbers and privacy">
        <p className="lede">
          Your numbers page shows counts only. We never share a subscriber’s name, email address or phone number with a partner. The page
          opens with a private address and no sign-in, so anyone who has the address can see it. Keep it to yourself, and tell us if it
          gets out so we can switch it off and set you up again.
        </p>
      </S>

      <S title="Switching off a link, and ending the program">
        <p className="lede">
          You can stop at any time by telling us. We can switch off your link or end the program at any time, and we will tell you when we
          do. Amounts already owed to you when that happens are still paid, including an amount under {minimum}, unless they were earned
          by breaking these terms.
        </p>
      </S>

      <S title="Not an employee or agent">
        <p className="lede">
          Being a partner does not make you our employee, agent or business partner in the legal sense. You may not make promises or sign
          anything on our behalf.
        </p>
      </S>

      <S title="Changes">
        <p className="lede">
          If we change these terms, we will update the date at the top and tell partners by email. A change does not reduce an amount you
          had already earned.
        </p>
      </S>

      <S title="Contact">
        <ContactLine />
      </S>
      <SiteFooter />
    </div>
  );
}
