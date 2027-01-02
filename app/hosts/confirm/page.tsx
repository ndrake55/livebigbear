import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { signupById } from '@/lib/host-billing';
import { giftById, giftLabel, giftUsable } from '@/lib/host-gifts';
import { planLine } from '@/lib/host-mail';
import { promoById, promoLabel, promoOpen } from '@/lib/host-promos';
import { hostPriceAfter, hostTerms } from '@/lib/host-referrals';
import { HOST_TRIAL_DAYS, HOST_TRIAL_TEXTS, passesOnSale, hostSizeLine, hostYearlyLine } from '@/lib/host-rules';
import { money } from '@/lib/partner-offer';
import { hostByEmail, hostsOn } from '@/lib/hosts';
import { verifyLink } from '@/lib/tokens';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Finish signing up', robots: { index: false, follow: false } };

/**
 * Where the link in the signup email lands. Opening it proves the address is real. It only shows
 * a button: nothing is charged or created by opening the page, so a mail scanner that follows
 * links does no harm.
 */
export default async function HostConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string; state?: string }> }) {
  if (!hostsOn()) notFound();
  const { token, state } = await searchParams;
  let signup = null;
  let already = false;
  try {
    signup = await signupById(verifyLink('host-confirm', token));
    already = Boolean(signup && (signup.used || (await hostByEmail(signup.email))));
  } catch {
    signup = null;
  }
  // A gift is already paid for, so it does not depend on what is on sale today.
  const onSale = signup ? Boolean(signup.giftId || signup.promoId) || passesOnSale(new Date()).includes(signup.pass) : false;
  const terms = signup?.ref ? await hostTerms(signup.ref).catch(() => null) : null;
  const promo = signup?.promoId ? await promoById(signup.promoId).catch(() => null) : null;
  const gift = signup?.giftId ? await giftById(signup.giftId).catch(() => null) : null;

  return (
    <div className="shell">
      <Link href="/hosts" className="back">
        <span aria-hidden="true">‹</span> For cabin hosts
      </Link>
      {!signup ? (
        <>
          <div className="title">
            <h1>This link has expired</h1>
            <p>Signup links work for 48 hours. Start again and we will send a new one.</p>
          </div>
          <Link className="button" href="/hosts#start">
            Start again
          </Link>
        </>
      ) : already ? (
        <>
          <div className="title">
            <h1>You already have a host page</h1>
            <p>Sign in with your email to open it.</p>
          </div>
          <Link className="button" href="/hosts/login">
            Sign in
          </Link>
        </>
      ) : signup.giftId ? (
        !gift || !giftUsable(gift.gift) || state === 'giftused' ? (
          <div className="title">
            <h1>This gift has already been used</h1>
            <p>A gift link works once. If you have a host page already, <Link href="/hosts/login">sign in</Link>.</p>
          </div>
        ) : (
          <>
            <div className="title">
              <h1>One more step</h1>
              <p>Your email is confirmed. There is nothing to pay.</p>
            </div>
            {state === 'error' && <p className="host-say host-say-bad">Your guest page could not be made. Please try again in a minute.</p>}
            <section className="card">
              <p className="lede">
                <strong>{signup.name}</strong>
              </p>
              <p className="lede">{giftLabel(gift.gift.tier, gift.gift.pass)}</p>
              <p className="host-say">A gift from {gift.partner.name}. Already paid for.</p>
              <form method="post" action="/api/hosts/checkout" style={{ marginTop: 14 }}>
                <input type="hidden" name="token" value={token ?? ''} />
                <button className="button button-full" type="submit">
                  Open my guest page
                </button>
              </form>
            </section>
          </>
        )
      ) : signup.promoId ? (
        !promo || !promoOpen(promo) || state === 'promofull' ? (
          <div className="title">
            <h1>This offer is full</h1>
            <p>All the free spots have been taken, or the offer has ended. You can still <Link href="/hosts">see the plans</Link>.</p>
          </div>
        ) : (
          <>
            <div className="title">
              <h1>One more step</h1>
              <p>Your email is confirmed. There is nothing to pay and no card is asked for.</p>
            </div>
            {state === 'error' && <p className="host-say host-say-bad">Your guest page could not be made. Please try again in a minute.</p>}
            <section className="card">
              <p className="lede">
                <strong>{signup.name}</strong>
              </p>
              <p className="lede">{promoLabel(promo.tier, promo.pass)}</p>
              <p className="host-say">Free from Live Big Bear. It does not renew and nothing is billed.</p>
              <form method="post" action="/api/hosts/checkout" style={{ marginTop: 14 }}>
                <input type="hidden" name="token" value={token ?? ''} />
                <button className="button button-full" type="submit">
                  Open my guest page
                </button>
              </form>
            </section>
          </>
        )
      ) : !onSale ? (
        <>
          <div className="title">
            <h1>That plan is no longer on sale</h1>
            <p>The season has changed since you started. Pick one of the plans on the page now.</p>
          </div>
          <Link className="button" href="/hosts#prices">
            See the plans
          </Link>
        </>
      ) : (
        <>
          <div className="title">
            <h1>One more step</h1>
            <p>Your email is confirmed. Pay on Stripe&rsquo;s secure page and your guest page is ready.</p>
          </div>
          {state === 'error' && <p className="host-say host-say-bad">The payment page could not be opened. Please try again in a minute.</p>}
          <section className="card">
            <p className="lede">
              <strong>{signup.name}</strong>
            </p>
            <p className="lede">{planLine(signup.tier, signup.pass)}</p>
            <p className="note">{hostSizeLine(signup.tier)}</p>
            {terms && terms.discountPct > 0 && (
              <p className="host-say">
                {terms.discountPct}% off your first {signup.pass === 'yearly' ? 'year' : 'pass'}, with the code from {terms.partner.name}. You pay {money(hostPriceAfter(signup.tier, signup.pass, terms.discountPct))}
                {signup.pass === 'yearly' ? ' for the first year, then the usual price.' : '.'}
              </p>
            )}
            <p className="note">
              {signup.pass === 'yearly'
                ? `${hostYearlyLine(signup.tier)} Cancel before the ${HOST_TRIAL_DAYS} days end and you pay nothing. After that it renews once a year until you cancel.`
                : 'One payment for this season. It does not renew.'}
            </p>
            <form method="post" action="/api/hosts/checkout" style={{ marginTop: 14 }}>
              <input type="hidden" name="token" value={token ?? ''} />
              <button className="button button-full" type="submit">
                Continue to payment
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
