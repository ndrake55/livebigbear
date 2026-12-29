import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { money, PAYOUT_MIN_CENTS, PAYOUT_WAYS, PAYOUT_WHEN } from '@/lib/partner-offer';
import { BOUNTY_WAIT_DAYS, partnerByCode, partnerKeyOk, partnerStats, REF_DAYS } from '@/lib/partners';
import { SITE } from '@/lib/site';
import { pacificTime } from '@/lib/view';
import { hostReferralStats } from '@/lib/host-referrals';
import { hostsOn } from '@/lib/hosts';
import { HostStatRows, StatRows } from '../../stat-rows';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Partner numbers', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A partner's own numbers, opened with the private link they were given. No sign-in. */
export default async function PartnerPage({ params }: { params: Promise<{ code: string; key: string }> }) {
  const { code, key } = await params;
  const partner = await partnerByCode(code, true).catch(() => null);
  if (!partner || !partnerKeyOk(partner, key)) notFound();
  const stats = await partnerStats(partner.code);
  // Shown only to a partner the owner has set up to refer cabin hosts.
  const forHosts = hostsOn() && (partner.hostDiscountPct > 0 || partner.hostBountyPct > 0);
  const hostStats = forHosts ? await hostReferralStats(partner.code) : null;
  return (
    <div className="shell">
      <header className="top">
        <Link href="/" className="brand">
          Live Big Bear
        </Link>
      </header>
      <div className="title">
        <h1>{partner.name}</h1>
      </div>
      <p className="note">Your referral numbers for Live Big Bear, as of {pacificTime(new Date().toISOString())} Pacific. This page is private to you: anyone with its address can see it, so keep the link to yourself.</p>
      <section className="bento">
        <div className="bento-head">
          <h2>Your link</h2>
        </div>
        <p style={{ margin: '0 0 6px', fontWeight: 700, wordBreak: 'break-all' }}>
          {SITE.replace(/^https?:\/\/(www\.)?/, '')}/r/{partner.code}
        </p>
        <p className="note">
          {partner.active ? 'Share this link.' : 'This link is switched off for now.'} {partner.discountCents > 0 ? `It takes $${(partner.discountCents / 100).toFixed(0)} off the first year, and the code ${partner.code} does the same typed on the payment page.` : ''} When you mention it, tell your audience you earn from signups.
        </p>
      </section>
      <section className="bento">
        <div className="bento-head">
          <h2>How it pays</h2>
        </div>
        <p className="note" style={{ marginTop: 0 }}>
          You earn {money(partner.bountyCents)}, one time, for each new paid text alert subscriber you send. Nothing on renewals, and nothing for free email signups. A click on your link counts for {REF_DAYS} days.
        </p>
        <p className="note">
          An amount is owed once {BOUNTY_WAIT_DAYS} days pass with no refund or dispute. We pay {PAYOUT_WHEN}, by {PAYOUT_WAYS}, once you are owed {money(PAYOUT_MIN_CENTS)} or more. Less than that carries over to the next month.
        </p>
        <p className="note">
          The full rules are in the <Link href="/partner-terms">partner terms</Link>.
        </p>
      </section>
      <section className="bento">
        <div className="bento-head">
          <h2>Numbers</h2>
        </div>
        <StatRows stats={stats} bountyCents={partner.bountyCents} />
        <p className="note">These are counts only. Subscriber names, emails and phone numbers are never shared.</p>
      </section>
      {hostStats && (
        <section className="bento" id="hosts">
          <div className="bento-head">
            <h2>Cabin hosts</h2>
          </div>
          <p style={{ margin: '0 0 6px', fontWeight: 700, wordBreak: 'break-all' }}>
            {SITE.replace(/^https?:\/\/(www\.)?/, '')}/hosts?ref={partner.code}
          </p>
          <p className="note">
            {partner.active ? 'Your link for cabin owners and rental agencies.' : 'This link is switched off for now.'} They can also type the code {partner.code} when they sign up.
            {partner.hostDiscountPct > 0 ? ` It takes ${partner.hostDiscountPct}% off their first pass or first year of guest road alerts.` : ''}
            {partner.hostBountyPct > 0
              ? ` You earn ${partner.hostBountyPct}% of what they first pay, one time, owed ${BOUNTY_WAIT_DAYS} days after their card is charged. For a yearly plan that is after the 7-day free trial.`
              : ' You have chosen no payment for these: the whole benefit goes to your client.'}
          </p>
          <HostStatRows stats={hostStats} bountyPct={partner.hostBountyPct} />
          <p className="note">Counts only. We do not show you which hosts signed up, and you cannot see into their accounts.</p>
        </section>
      )}
    </div>
  );
}
