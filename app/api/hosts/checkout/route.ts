import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { hostByEmail, hostAllow, hostLive, hostsOn } from '@/lib/hosts';
import { hostCheckoutMeta, hostFromCookies, hostPriceId, hostSessionCookie, hostSignupOpen, hostTrialDays, signupById } from '@/lib/host-billing';
import { redeemGift } from '@/lib/host-gifts';
import { redeemPromo } from '@/lib/host-promos';
import { countHost, notFound404, sendNewHostMails } from '@/lib/host-http';
import { hostTerms } from '@/lib/host-referrals';
import { type HostPass, type HostTier, passesOnSale, hostStripeLine } from '@/lib/host-rules';
import { siteUrl } from '@/lib/mailer';
import { createHostCheckout, ensureHostCoupon } from '@/lib/stripe';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint, verifyLink } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * Sends a host to Stripe's checkout. Two ways in: a new host arriving from the link in their
 * email, or a signed-in host whose plan has ended buying again. A host checkout never reads the
 * partner cookie itself. A new host's checkout carries a partner's code only when their signup
 * did (see lib/host-referrals.ts), and never has a box for typing a discount code.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const now = new Date();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return go(request, '/hosts#start');
  }
  const token = String(form.get('token') ?? '');
  const backTo = token ? `/hosts/confirm?token=${encodeURIComponent(token)}&state=error` : '/hosts/dashboard?say=error';
  try {
    if (!(await hostAllow(`host-checkout:${fingerprint(clientIp(request))}`, 10, 3600, now))) return go(request, backTo);
    const site = siteUrl();

    if (token) {
      const signup = await signupById(verifyLink('host-confirm', token));
      if (!signup) return go(request, '/hosts/confirm');
      // Already an account on this address: they sign in instead. One trial per email follows from this.
      if (signup.used || (await hostByEmail(signup.email))) return go(request, '/hosts/login');
      // A gift is already paid for: no Stripe. The account is made here and the browser signed in.
      if (signup.giftId) {
        const done = await redeemGift(signup, now);
        if (!done.ok) return go(request, done.why === 'exists' ? '/hosts/login' : `/hosts/confirm?token=${encodeURIComponent(token)}&state=${done.why === 'used' ? 'giftused' : 'error'}`);
        await sendNewHostMails({ host: done.host, isNew: true });
        await countHost('Host signed up');
        const res = NextResponse.redirect(new URL('/hosts/dashboard?say=welcome', request.url), 303);
        res.headers.set('Set-Cookie', hostSessionCookie(done.host.id));
        return res;
      }
      // A free promo spot: no Stripe either. The spot is taken here, when the account is made.
      if (signup.promoId) {
        const done = await redeemPromo(signup, now);
        if (!done.ok) return go(request, done.why === 'exists' ? '/hosts/login' : `/hosts/confirm?token=${encodeURIComponent(token)}&state=${done.why === 'full' ? 'promofull' : 'error'}`);
        await sendNewHostMails({ host: done.host, isNew: true });
        await countHost('Host signed up');
        await countHost('Host promo claimed');
        const res = NextResponse.redirect(new URL('/hosts/dashboard?say=welcome', request.url), 303);
        res.headers.set('Set-Cookie', hostSessionCookie(done.host.id));
        return res;
      }
      if (!hostSignupOpen(now)) return go(request, backTo);
      if (!passesOnSale(now).includes(signup.pass)) return go(request, '/hosts#prices');
      // A signup that came with a partner's code gets that partner's discount, and the checkout
      // remembers the code so the partner can be credited once it is paid.
      const terms = signup.ref ? await hostTerms(signup.ref) : null;
      const url = await createHostCheckout({
        site,
        priceId: hostPriceId(signup.tier, signup.pass),
        yearly: signup.pass === 'yearly',
        trialDays: hostTrialDays(signup.pass, true),
        includes: hostStripeLine(signup.tier, signup.pass, true),
        email: signup.email,
        couponId: terms && terms.discountPct > 0 ? await ensureHostCoupon(terms.discountPct) : undefined,
        metadata: { ...hostCheckoutMeta({ signup: signup.id }, signup.tier, signup.pass), ...(terms ? { ref: terms.partner.code } : {}) },
      });
      await countHost('Host checkout started');
      return Response.redirect(url, 303);
    }

    const host = await hostFromCookies(request.headers.get('cookie'));
    if (!host) return go(request, '/hosts/login');
    // A plan that is still running is changed in Stripe's billing page, not bought a second time.
    if (hostLive(host, now) || host.status === 'suspended') return go(request, '/hosts/dashboard');
    if (!hostSignupOpen(now)) return go(request, backTo);
    // The host page posts both choices as one value, "solo:winter".
    const [wantTier, wantPass] = String(form.get('plan') ?? '').split(':');
    const tier: HostTier = wantTier === 'agency' ? 'agency' : 'solo';
    const pass = passesOnSale(now).find((p) => p === wantPass) as HostPass | undefined;
    if (!pass) return go(request, backTo);
    const url = await createHostCheckout({
      site,
      priceId: hostPriceId(tier, pass),
      yearly: pass === 'yearly',
      // The free trial is for a first signup only.
      trialDays: hostTrialDays(pass, false),
      includes: hostStripeLine(tier, pass, false),
      email: host.email,
      customerId: host.customer || undefined,
      metadata: hostCheckoutMeta({ host: host.id }, tier, pass),
    });
    await countHost('Host checkout started');
    return Response.redirect(url, 303);
  } catch (e) {
    await noteProblem('host-checkout', e instanceof Error ? e.message : 'unknown error');
    return go(request, backTo);
  }
}
