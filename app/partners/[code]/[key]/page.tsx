import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { money, PAYOUT_MIN_CENTS, PAYOUT_WAYS, PAYOUT_WHEN } from '@/lib/partner-offer';
import { BOUNTY_WAIT_DAYS, partnerByCode, partnerKeyOk, partnerStats, REF_DAYS } from '@/lib/partners';
import { SITE } from '@/lib/site';
import { pacificTime } from '@/lib/view';
import { GIFT_PACK_PAYS_FOR, GIFT_PACK_SIZE, giftLabel, giftToken, giftUsable, listGifts } from '@/lib/host-gifts';
import { hostReferralStats } from '@/lib/host-referrals';
import { HOST_PRICES, HOST_TIER_NAME, passesOnSale, HOST_CABINS, HOST_TEXTS_PER_MONTH } from '@/lib/host-rules';
import { isStripeConfigured } from '@/lib/stripe';
import { CopyBox } from '../../../hosts/host-tools';
import { hostsOn } from '@/lib/hosts';
import { HostStatRows, StatRows } from '../../stat-rows';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Partner numbers', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A partner's own numbers, opened with the private link they were given. No sign-in. */
const pacificDate = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(d);

export default async function PartnerPage({ params, searchParams }: { params: Promise<{ code: string; key: string }>; searchParams: Promise<{ gift?: string }> }) {
  const { code, key } = await params;
  const { gift: giftSay } = await searchParams;
  const partner = await partnerByCode(code, true).catch(() => null);
  if (!partner || !partnerKeyOk(partner, key)) notFound();
  const stats = await partnerStats(partner.code);
  // Shown only to a partner the owner has set up to refer cabin hosts.
  const forHosts = hostsOn() && (partner.hostDiscountPct > 0 || partner.hostBountyPct > 0);
  const hostStats = forHosts ? await hostReferralStats(partner.code) : null;
  // Gift links: any active partner can buy them once hosts are switched on.
  const now = new Date();
  const gifts = hostsOn() ? await listGifts(partner.code) : [];
  const canBuyGifts = hostsOn() && partner.active && isStripeConfigured();
  const passes = passesOnSale(now);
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
      {(canBuyGifts || gifts.length > 0) && (
        <section className="bento" id="gifts">
          <div className="bento-head">
            <h2>Gift links</h2>
          </div>
          {giftSay === 'ok' && <p className="host-say">Thank you. Your gift links are below.</p>}
          {giftSay === 'error' && <p className="host-say host-say-bad">The payment page could not be opened. Please try again in a minute.</p>}
          <p className="note" style={{ marginTop: 0 }}>
            Give a cabin owner guest road alerts as a gift. You pay, they get a link, and they set up their guest page with nothing to pay. Their host page says it is a gift from {partner.name}. Each link works once.
          </p>
          {gifts.length > 0 && (
            <>
              <p className="note">
                <strong>{gifts.filter(giftUsable).length} unused</strong>, {gifts.filter((g) => g.redeemedAt).length} used.
              </p>
              <div className="prefs">
                {gifts.map((g) =>
                  giftUsable(g) ? (
                    <CopyBox key={g.id} label={`${giftLabel(g.tier, g.pass)}. Bought ${pacificDate(g.createdAt)}. Not used yet.`} text={`${SITE}/hosts/gift?token=${giftToken(g.id)}`} />
                  ) : (
                    <p key={g.id} className="note" style={{ margin: 0 }}>
                      {giftLabel(g.tier, g.pass)}. Bought {pacificDate(g.createdAt)}. {g.redeemedAt ? `Used ${pacificDate(g.redeemedAt)}.` : 'Switched off after a refund.'}
                    </p>
                  ),
                )}
              </div>
            </>
          )}
          {canBuyGifts && (
            <form method="post" action="/api/partners/gift" className="prefs" style={{ marginTop: 14 }}>
              <input type="hidden" name="code" value={partner.code} />
              <input type="hidden" name="key" value={partner.key} />
              <div>
                <label className="signup-label" htmlFor="gift-tier">
                  For
                </label>
                <select className="signup-input" style={{ width: '100%' }} id="gift-tier" name="tier" defaultValue="solo">
                  <option value="solo">{HOST_TIER_NAME.solo}: {HOST_CABINS.solo.toLowerCase()}, up to {HOST_TEXTS_PER_MONTH.solo} guest texts a month</option>
                  <option value="agency">{HOST_TIER_NAME.agency}: {HOST_CABINS.agency.toLowerCase()}, up to {HOST_TEXTS_PER_MONTH.agency} guest texts a month</option>
                </select>
              </div>
              <div>
                <label className="signup-label" htmlFor="gift-pass">
                  Plan
                </label>
                <select className="signup-input" style={{ width: '100%' }} id="gift-pass" name="pass" defaultValue={passes.includes('yearly') ? 'yearly' : passes[0]}>
                  {passes.map((p) => (
                    <option key={p} value={p}>
                      {p === 'yearly' ? 'One year' : p === 'winter' ? 'Winter Pass' : 'Summer Pass'}: {money(HOST_PRICES.solo[p])} solo, {money(HOST_PRICES.agency[p])} agency
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="signup-label" htmlFor="gift-qty">
                  How many
                </label>
                <select className="signup-input" style={{ width: '100%' }} id="gift-qty" name="qty" defaultValue="1">
                  <option value="1">One gift link</option>
                  <option value={GIFT_PACK_SIZE}>
                    A pack of {GIFT_PACK_SIZE} for the price of {GIFT_PACK_PAYS_FOR}
                  </option>
                </select>
              </div>
              <button className="button button-full" type="submit">
                Continue to payment
              </button>
              <p className="note">One payment on Stripe&rsquo;s secure page. A gifted year runs for 12 months from the day the owner sets it up and does not renew. Gift links work for two years.</p>
            </form>
          )}
        </section>
      )}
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
