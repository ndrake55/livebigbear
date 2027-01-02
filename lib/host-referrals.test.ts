import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { activateHostCheckout, hostCheckoutMeta, startHostSignup } from './host-billing';
import { creditHostCheckout, hostPriceAfter, hostReferralStats, hostTerms, markHostPaidOut, resetHostReferralTablesForTests, setHostTerms, syncHostReferral, voidHostReferral } from './host-referrals';
import { resetHostTablesForTests } from './hosts';
import { createPartner, markPaidOut, partnerByCode, partnerStats, resetPartnerTablesForTests, setPartnerActive } from './partners';
import { createHostCheckout, ensureHostCoupon } from './stripe';
import { resetEmailTablesForTests } from './subscribers';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
  process.env.EMAIL_TOKEN_SECRET = 'test-secret-for-links';
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetHostTablesForTests();
  resetHostReferralTablesForTests();
  resetPartnerTablesForTests();
  resetEmailTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_referrals', 'host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage', 'partners', 'partner_days', 'referrals', 'email_subscribers', 'email_rate']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});
afterEach(() => vi.unstubAllGlobals());

const NOW = new Date('2026-12-28T20:00:00Z');
const DAY = 86_400_000;
const secs = (d: Date) => Math.floor(d.getTime() / 1000);

async function agent(discount = 25, bounty = 30, code = 'PINEREALTY') {
  const made = await createPartner({ name: 'Pine Realty', code, bountyCents: 500, discountCents: 0 });
  if (!made.ok) throw new Error(made.problem);
  const set = await setHostTerms(code, discount, bounty);
  if (!set.ok) throw new Error(set.problem);
  return (await partnerByCode(code))!;
}
async function referredSignup(pass: 'winter' | 'yearly', ref: string | null = 'PINEREALTY', email = 'owner@example.com') {
  const s = await startHostSignup({ name: 'Cozy Pine Cabin', email, tier: 'solo', pass, color: 'pine', ref }, NOW);
  if (!s.ok || s.kind !== 'confirm') throw new Error('setup');
  return s.signup;
}
const passSession = (signupId: string, ref: string | null, amount: number) => ({
  id: 'cs_pass',
  status: 'complete',
  mode: 'payment',
  payment_status: 'paid',
  customer: 'cus_owner',
  created: secs(NOW),
  amount_total: amount,
  metadata: { ...hostCheckoutMeta({ signup: signupId }, 'solo', 'winter'), ...(ref ? { ref } : {}) },
});
const yearSession = (signupId: string, ref: string) => ({
  id: 'cs_year',
  status: 'complete',
  mode: 'subscription',
  payment_status: 'no_payment_required',
  customer: 'cus_owner',
  subscription: 'sub_owner1',
  created: secs(NOW),
  amount_total: 0,
  metadata: { ...hostCheckoutMeta({ signup: signupId }, 'solo', 'yearly'), ref },
});
const trialSub = async () => ({ id: 'sub_owner1', customer: 'cus_owner', status: 'trialing', trial_end: secs(new Date(NOW.getTime() + 7 * DAY)), items: { data: [{ current_period_end: secs(new Date(NOW.getTime() + 7 * DAY)), price: { id: 'price_sy' } }] } });
const noSub = async () => {
  throw new Error('should not ask Stripe');
};

describe('setting a partner up to refer cabin hosts', () => {
  it('is off for every partner until the owner sets the two percentages', async () => {
    const made = await createPartner({ name: 'Snow Report', code: 'SNOWREPORT', bountyCents: 500, discountCents: 0 });
    expect(made.ok && made.partner).toMatchObject({ hostDiscountPct: 0, hostBountyPct: 0, bountyCents: 500 });
    expect(await hostTerms('SNOWREPORT')).toBeNull();
    expect(await setHostTerms('SNOWREPORT', '25', '30%')).toEqual({ ok: true, say: 'Snow Report: hosts get 25% off, and the bounty is 30% of what they pay.' });
    expect(await hostTerms('snowreport')).toMatchObject({ discountPct: 25, bountyPct: 30 });
    // The text plan's bounty is not touched.
    expect((await partnerByCode('SNOWREPORT'))!.bountyCents).toBe(500);
    expect(await setHostTerms('SNOWREPORT', 0, 0)).toEqual({ ok: true, say: 'Snow Report no longer refers cabin hosts.' });
    expect(await hostTerms('SNOWREPORT')).toBeNull();
  });

  it('refuses percentages that are not whole or are out of range, and unknown or switched-off codes', async () => {
    await agent();
    for (const [d, b] of [[51, 30], [25, 51], [-1, 30], [2.5, 30], ['lots', 30]] as const) expect((await setHostTerms('PINEREALTY', d, b)).ok, `${d}/${b}`).toBe(false);
    expect((await setHostTerms('NOBODY', 25, 30)).ok).toBe(false);
    await setPartnerActive('PINEREALTY', false);
    expect(await hostTerms('PINEREALTY')).toBeNull();
  });

  it('an agent can take no payment and pass the whole benefit to the client', async () => {
    await agent(40, 0);
    expect(await hostTerms('PINEREALTY')).toMatchObject({ discountPct: 40, bountyPct: 0 });
    const s = await referredSignup('winter');
    const done = await activateHostCheckout(passSession(s.id, 'PINEREALTY', 2940), noSub, NOW);
    expect(await creditHostCheckout(passSession(s.id, 'PINEREALTY', 2940), done!.host, NOW)).toBe(true);
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).toMatchObject({ hosts: 1, owed: 1, owedCents: 0 });
  });

  it('works out what the referred host pays', () => {
    expect(hostPriceAfter('solo', 'yearly', 25)).toBe(5925);
    expect(hostPriceAfter('agency', 'yearly', 25)).toBe(20925);
    expect(hostPriceAfter('solo', 'winter', 0)).toBe(4900);
  });
});

describe('crediting a partner for a host', () => {
  it('a season pass: 30% of what was actually paid, owed after 14 days, once', async () => {
    await agent();
    const s = await referredSignup('winter');
    expect(s.ref).toBe('PINEREALTY');
    const session = passSession(s.id, 'PINEREALTY', 3675);
    const done = await activateHostCheckout(session, noSub, NOW);
    expect(await creditHostCheckout(session, done!.host, NOW)).toBe(true);
    // The return page and the webhook both arrive: still one referral.
    expect(await creditHostCheckout(session, done!.host, NOW)).toBe(false);
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 13 * DAY))).toMatchObject({ hosts: 1, pending: 1, owed: 0, owedCents: 0 });
    // 30% of $36.75 is $11.03 (rounded to the cent).
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).toMatchObject({ hosts: 1, pending: 0, owed: 1, owedCents: 1103 });
    expect(await markHostPaidOut('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).toEqual({ count: 1, cents: 1103 });
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 16 * DAY))).toMatchObject({ owed: 0, paidOut: 1, paidOutCents: 1103 });
    expect(await markHostPaidOut('PINEREALTY', new Date(NOW.getTime() + 16 * DAY))).toEqual({ count: 0, cents: 0 });
  });

  it('a yearly plan: nothing is owed during the free trial; the 14 days start at the first real charge', async () => {
    await agent();
    const s = await referredSignup('yearly');
    const session = yearSession(s.id, 'PINEREALTY');
    const done = await activateHostCheckout(session, trialSub, NOW);
    expect(await creditHostCheckout(session, done!.host, NOW)).toBe(true);
    // A month on, still on "trial" as far as we were told: nothing owed.
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 30 * DAY))).toMatchObject({ hosts: 1, pending: 1, owed: 0 });
    // Day 7: the trial ends and the card is charged $59.25.
    const charged = new Date(NOW.getTime() + 7 * DAY);
    await syncHostReferral('sub_owner1', 'active', false, charged);
    expect(await hostReferralStats('PINEREALTY', new Date(charged.getTime() + 13 * DAY))).toMatchObject({ pending: 1, owed: 0 });
    // 30% of $59.25 is $17.78.
    expect(await hostReferralStats('PINEREALTY', new Date(charged.getTime() + 15 * DAY))).toMatchObject({ pending: 0, owed: 1, owedCents: 1778 });
    // A later renewal notice does not move the date or add a second bounty.
    await syncHostReferral('sub_owner1', 'active', false, new Date(charged.getTime() + 365 * DAY));
    expect(await hostReferralStats('PINEREALTY', new Date(charged.getTime() + 15 * DAY))).toMatchObject({ hosts: 1, owed: 1, owedCents: 1778 });
  });

  it('a trial canceled before any charge earns nothing', async () => {
    await agent();
    const s = await referredSignup('yearly');
    const done = await activateHostCheckout(yearSession(s.id, 'PINEREALTY'), trialSub, NOW);
    await creditHostCheckout(yearSession(s.id, 'PINEREALTY'), done!.host, NOW);
    await syncHostReferral('sub_owner1', 'canceled', true, new Date(NOW.getTime() + 3 * DAY));
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 60 * DAY))).toMatchObject({ hosts: 1, canceled: 1, pending: 0, owed: 0, owedCents: 0 });
  });

  it('a refund inside 14 days or a dispute cancels it; a refund after 14 days does not; nothing paid out is taken back', async () => {
    await agent();
    const a = await referredSignup('winter');
    const doneA = await activateHostCheckout(passSession(a.id, 'PINEREALTY', 3675), noSub, NOW);
    await creditHostCheckout(passSession(a.id, 'PINEREALTY', 3675), doneA!.host, NOW);
    expect(await voidHostReferral('cus_owner', 'refund', new Date(NOW.getTime() + 20 * DAY))).toBe(false);
    expect(await voidHostReferral('cus_owner', 'refund', new Date(NOW.getTime() + 5 * DAY))).toBe(true);
    expect(await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 30 * DAY))).toMatchObject({ canceled: 1, owed: 0 });
    expect(await voidHostReferral('cus_owner', 'dispute', NOW)).toBe(false);
    expect(await voidHostReferral('cus_nobody', 'dispute', NOW)).toBe(false);
    expect(await voidHostReferral('', 'refund', NOW)).toBe(false);
  });

  it('no code, an unknown code, or a host buying again: no referral', async () => {
    await agent();
    const plain = await referredSignup('winter', null);
    expect(plain.ref).toBe('');
    const done = await activateHostCheckout(passSession(plain.id, null, 4900), noSub, NOW);
    expect(await creditHostCheckout(passSession(plain.id, null, 4900), done!.host, NOW)).toBe(false);
    expect(await creditHostCheckout(passSession(plain.id, 'NOBODY', 4900), done!.host, NOW)).toBe(false);
    const rebuy = { ...passSession(plain.id, 'PINEREALTY', 4900), metadata: { ...hostCheckoutMeta({ host: done!.host.id }, 'solo', 'winter'), ref: 'PINEREALTY' } };
    expect(await creditHostCheckout(rebuy, done!.host, NOW)).toBe(false);
    expect((await hostReferralStats('PINEREALTY', NOW)).hosts).toBe(0);
  });

  it('is kept apart from the text plan: its referrals, its counts and its payouts do not move', async () => {
    await agent();
    const s = await referredSignup('winter');
    const done = await activateHostCheckout(passSession(s.id, 'PINEREALTY', 3675), noSub, NOW);
    await creditHostCheckout(passSession(s.id, 'PINEREALTY', 3675), done!.host, NOW);
    expect((await pg.query('SELECT count(*)::int AS n FROM referrals')).rows[0]).toEqual({ n: 0 });
    expect(await partnerStats('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).toMatchObject({ paid: 0, owed: 0, owedCents: 0 });
    // Paying out the text plan side leaves the host bounty owed.
    expect(await markPaidOut('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).toEqual({ count: 0, cents: 0 });
    expect((await hostReferralStats('PINEREALTY', new Date(NOW.getTime() + 15 * DAY))).owed).toBe(1);
  });
});

describe('the discount at Stripe', () => {
  it('uses one coupon per percentage, made the first time it is needed, covering the first payment only', async () => {
    const calls: { method: string; url: string; body: Record<string, string> }[] = [];
    let exists = false;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const method = String(init.method ?? 'GET');
      calls.push({ method, url, body: Object.fromEntries(new URLSearchParams((init.body as URLSearchParams) ?? '')) });
      if (method === 'GET') return exists ? { ok: true, json: async () => ({ id: 'host-first-25', valid: true }) } : { ok: false, status: 404, json: async () => ({ error: { message: 'No such coupon' } }) };
      exists = true;
      return { ok: true, json: async () => ({ id: 'host-first-25', url: 'https://checkout.stripe.test/x' }) };
    });
    process.env.STRIPE_SECRET_KEY = 'sk_test_x';
    expect(await ensureHostCoupon(25)).toBe('host-first-25');
    expect(calls[1]).toMatchObject({ method: 'POST', body: { id: 'host-first-25', percent_off: '25', duration: 'repeating', duration_in_months: '1' } });
    expect(await ensureHostCoupon(25)).toBe('host-first-25');
    expect(calls.filter((c) => c.method === 'POST').length).toBe(1);
    await expect(ensureHostCoupon(0)).rejects.toThrow();
    await expect(ensureHostCoupon(2.5)).rejects.toThrow();

    calls.length = 0;
    await createHostCheckout({ site: 'https://x', priceId: 'price_sy', yearly: true, trialDays: 7, includes: 'For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included.', email: 'o@example.com', couponId: 'host-first-25', metadata: { ...hostCheckoutMeta({ signup: '5' }, 'solo', 'yearly'), ref: 'PINEREALTY' } });
    expect(calls[0].body).toMatchObject({ 'discounts[0][coupon]': 'host-first-25', 'metadata[ref]': 'PINEREALTY', 'subscription_data[metadata][ref]': 'PINEREALTY' });
    // The buyer is never given a box to type some other code into.
    expect(Object.keys(calls[0].body).join(' ')).not.toMatch(/allow_promotion_codes/);
    delete process.env.STRIPE_SECRET_KEY;
  });
});

describe('host referrals in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('a typed code that is not a host code is refused, so nobody pays full price thinking a discount applied', () => {
    const route = read('app', 'api', 'hosts', 'signup', 'route.ts');
    expect(route).toContain("if (typedCode && !typedTerms) return say({ ok: false, message: 'That code is not one we know for cabin hosts. Check it, or leave the box empty.' }, 400);");
    expect(route).toContain('ref: terms?.partner.code');
  });

  it('the discount is shown before payment, and the checkout takes the code from the signup, not from the visitor', () => {
    expect(read('app', 'hosts', 'confirm', 'page.tsx')).toContain('hostPriceAfter(signup.tier, signup.pass, terms.discountPct)');
    const checkout = read('app', 'api', 'hosts', 'checkout', 'route.ts');
    expect(checkout).toContain('const terms = signup.ref ? await hostTerms(signup.ref) : null;');
    // A host buying again from their host page gets no code and no discount.
    const rebuy = checkout.slice(checkout.indexOf('const host = await hostFromCookies'));
    expect(rebuy).not.toMatch(/hostTerms|couponId|ref:/);
  });

  it('a partner sees counts for the hosts they referred and never which hosts', () => {
    const page = read('app', 'partners', '[code]', '[key]', 'page.tsx');
    expect(page).toContain('<HostStatRows stats={hostStats} bountyPct={partner.hostBountyPct} />');
    expect(page).not.toMatch(/listHosts|hostById|hostByEmail|host\.email|host\.name|slug/);
    expect(read('lib', 'host-referrals.ts')).toMatch(/export interface HostReferralStats \{[^}]*\}/);
  });

  it('the terms tell licensed professionals that their broker rules are theirs to follow', () => {
    const terms = read('app', 'partner-terms', 'page.tsx');
    expect(terms).toContain('whether it has to go through your broker, is for you to check and follow');
    expect(terms).toContain('{hostsOn() && (');
  });
});
