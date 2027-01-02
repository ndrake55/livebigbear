import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import {
  activateHostCheckout,
  applyHostSubscription,
  beginHostEvent,
  confirmToken,
  endHostForCustomer,
  finishHostEvent,
  HOST_COOKIE,
  hostBillingMissing,
  hostCheckoutMeta,
  hostFromCookies,
  hostSessionCookie,
  hostTrialDays,
  loginToken,
  saveHostSettings,
  startHostSignup,
  tierPassForPrice,
} from './host-billing';
import { hostConfirmMail, ownerNewHostMail } from './host-mail';
import { planSentence } from './host-plan';
import { createHost, hostByEmail, hostById, hostLive, HOST_PRODUCT, resetHostTablesForTests, setHostSuspended } from './hosts';
import { createHostCheckout } from './stripe';
import { verifyLink } from './tokens';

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
const PRICE_ENV = { HOST_PRICE_SOLO_WINTER: 'price_sw', HOST_PRICE_SOLO_YEARLY: 'price_sy', HOST_PRICE_AGENCY_WINTER: 'price_aw', HOST_PRICE_AGENCY_YEARLY: 'price_ay' };
beforeEach(async () => {
  resetHostTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
  Object.assign(process.env, PRICE_ENV);
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of [...Object.keys(PRICE_ENV), 'HOST_STRIPE_WEBHOOK_SECRET', 'HOSTS_ENABLED', 'STRIPE_SECRET_KEY']) delete process.env[k];
});

const NOW = new Date('2026-12-27T20:00:00Z');
const secs = (d: Date) => Math.floor(d.getTime() / 1000);

async function signup(over: Record<string, unknown> = {}) {
  const s = await startHostSignup({ name: 'Cozy Pine Cabin', email: 'host@example.com', tier: 'solo', pass: 'winter', color: 'lake', ...over }, NOW);
  if (!s.ok || s.kind !== 'confirm') throw new Error('setup');
  return s.signup;
}
const passSession = (signupId: string, over: Record<string, unknown> = {}) => ({
  id: 'cs_test_pass',
  status: 'complete',
  mode: 'payment',
  payment_status: 'paid',
  customer: 'cus_pass',
  created: secs(NOW),
  metadata: hostCheckoutMeta({ signup: signupId }, 'solo', 'winter'),
  ...over,
});
const sub = (over: Record<string, unknown> = {}) => ({
  id: 'sub_year1',
  customer: 'cus_year',
  status: 'trialing',
  trial_end: secs(new Date('2027-01-03T20:00:00Z')),
  cancel_at_period_end: false,
  metadata: { product: HOST_PRODUCT },
  items: { data: [{ current_period_end: secs(new Date('2027-01-03T20:00:00Z')), price: { id: 'price_sy' } }] },
  ...over,
});
const yearSession = (signupId: string, tier: 'solo' | 'agency' = 'solo') => ({
  id: 'cs_test_year',
  status: 'complete',
  mode: 'subscription',
  payment_status: 'no_payment_required',
  customer: 'cus_year',
  subscription: 'sub_year1',
  created: secs(NOW),
  metadata: hostCheckoutMeta({ signup: signupId }, tier, 'yearly'),
});
const noSub = async () => {
  throw new Error('should not ask Stripe');
};

describe('host signup, step one', () => {
  it('holds what was typed and changes nothing else', async () => {
    const s = await signup({ email: ' Host@Example.COM ' });
    expect(s).toMatchObject({ email: 'host@example.com', name: 'Cozy Pine Cabin', tier: 'solo', pass: 'winter', color: 'lake', used: false });
    expect(await hostByEmail('host@example.com')).toBeNull();
  });

  it('refuses a bad name, a bad or throwaway email, and a plan that is not on sale', async () => {
    const tryIt = (over: Record<string, unknown>) => startHostSignup({ name: 'Cozy Pine Cabin', email: 'host@example.com', tier: 'solo', pass: 'winter', color: 'pine', ...over }, NOW);
    expect((await tryIt({ name: 'Caltrans Road Desk' })).ok).toBe(false);
    expect((await tryIt({ name: '!!' })).ok).toBe(false);
    expect((await tryIt({ email: 'nope' })).ok).toBe(false);
    expect((await tryIt({ email: 'x@mailinator.com' })).ok).toBe(false);
    // The summer pass is not sold in December, and not at all yet.
    expect(await tryIt({ pass: 'summer' })).toEqual({ ok: false, problem: 'Choose one of the plans shown on the page.' });
    expect((await tryIt({ pass: 'lifetime' })).ok).toBe(false);
  });

  it('an address that already has a host account gets a login link, not a second account', async () => {
    await createHost({ name: 'Cozy Pine Cabin', email: 'host@example.com', source: 'owner' }, NOW);
    const again = await startHostSignup({ name: 'Another Cabin', email: 'host@example.com', tier: 'agency', pass: 'yearly', color: 'pine' }, NOW);
    expect(again.ok && again.kind).toBe('login');
    expect((await pg.query('SELECT count(*)::int AS n FROM host_signups')).rows[0]).toEqual({ n: 0 });
  });

  it('the free trial is for a first yearly signup only', () => {
    expect(hostTrialDays('yearly', true)).toBe(7);
    expect(hostTrialDays('yearly', false)).toBe(0);
    expect(hostTrialDays('winter', true)).toBe(0);
  });
});

describe('host links and the login cookie', () => {
  it('a link of one kind is never accepted as another', () => {
    const confirm = confirmToken('12', NOW.getTime());
    expect(verifyLink('host-confirm', confirm, NOW.getTime())).toBe('12');
    for (const kind of ['host-login', 'host-session', 'manage', 'confirm', 'unsub'] as const) expect(verifyLink(kind, confirm, NOW.getTime())).toBeNull();
    const login = loginToken('12', NOW.getTime());
    expect(verifyLink('host-session', login, NOW.getTime())).toBeNull();
    // 30 minutes for a login link, 48 hours for a signup link.
    expect(verifyLink('host-login', login, NOW.getTime() + 29 * 60_000)).toBe('12');
    expect(verifyLink('host-login', login, NOW.getTime() + 31 * 60_000)).toBeNull();
    expect(verifyLink('host-confirm', confirm, NOW.getTime() + 49 * 3_600_000)).toBeNull();
  });

  it('the cookie signs a host in for 30 days, is hidden from page scripts, and cannot be forged', async () => {
    const made = await createHost({ name: 'Cozy Pine Cabin', email: 'host@example.com', source: 'owner' }, NOW);
    if (!made.ok) throw new Error('setup');
    const cookie = hostSessionCookie(made.host.id, NOW.getTime());
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax; Secure$/);
    const value = cookie.split(';')[0];
    expect((await hostFromCookies(`ref=ABC; ${value}`, NOW.getTime()))?.email).toBe('host@example.com');
    expect(await hostFromCookies(`${value}`, NOW.getTime() + 31 * 86_400_000)).toBeNull();
    expect(await hostFromCookies(`${HOST_COOKIE}=${made.host.id}.0.forged`, NOW.getTime())).toBeNull();
    expect(await hostFromCookies(`${HOST_COOKIE}=${loginToken(made.host.id, NOW.getTime())}`, NOW.getTime())).toBeNull();
    expect(await hostFromCookies(null)).toBeNull();
  });
});

describe('a finished checkout becomes a host account', () => {
  it('a paid Winter Pass: live at once, through April 30, with the address made from the name', async () => {
    const s = await signup();
    const done = await activateHostCheckout(passSession(s.id), noSub, NOW);
    expect(done?.isNew).toBe(true);
    expect(done?.host).toMatchObject({ email: 'host@example.com', name: 'Cozy Pine Cabin', slug: 'cozy-pine-cabin', color: 'lake', tier: 'solo', pass: 'winter', status: 'active', customer: 'cus_pass', subscription: '', source: 'signup' });
    expect(done?.host.accessUntil?.toISOString()).toBe('2027-05-01T06:59:59.000Z');
    expect(hostLive(done!.host, NOW)).toBe(true);
    expect(hostLive(done!.host, new Date('2027-05-02T00:00:00Z'))).toBe(false);
  });

  it('the webhook and the return page can both arrive: one account, one welcome', async () => {
    const s = await signup();
    const [a, b] = await Promise.all([activateHostCheckout(passSession(s.id), noSub, NOW), activateHostCheckout(passSession(s.id), noSub, NOW)]);
    expect([a?.isNew, b?.isNew].filter(Boolean).length).toBe(1);
    expect((await pg.query('SELECT count(*)::int AS n FROM host_accounts')).rows[0]).toEqual({ n: 1 });
    expect((await activateHostCheckout(passSession(s.id), noSub, NOW))?.isNew).toBe(false);
  });

  it('nothing is made for a checkout that is unpaid, unfinished, not a host purchase, or mislabeled', async () => {
    const s = await signup();
    expect(await activateHostCheckout(passSession(s.id, { payment_status: 'unpaid' }), noSub, NOW)).toBeNull();
    expect(await activateHostCheckout(passSession(s.id, { status: 'open' }), noSub, NOW)).toBeNull();
    // A season pass is never "nothing to pay".
    expect(await activateHostCheckout(passSession(s.id, { payment_status: 'no_payment_required' }), noSub, NOW)).toBeNull();
    // The $24 text plan's checkout carries no host tag.
    expect(await activateHostCheckout(passSession(s.id, { metadata: { ref: 'ABC' } }), noSub, NOW)).toBeNull();
    // A one-time payment cannot buy the yearly plan.
    expect(await activateHostCheckout(passSession(s.id, { metadata: hostCheckoutMeta({ signup: s.id }, 'solo', 'yearly') }), noSub, NOW)).toBeNull();
    expect(await hostByEmail('host@example.com')).toBeNull();
  });

  it('a yearly plan starts on its free trial and follows what Stripe says afterwards', async () => {
    const s = await signup({ pass: 'yearly' });
    const done = await activateHostCheckout(yearSession(s.id), async () => sub(), NOW);
    expect(done?.host).toMatchObject({ status: 'trialing', pass: 'yearly', subscription: 'sub_year1', customer: 'cus_year', accessUntil: null });
    expect(done?.host.trialEnd?.toISOString()).toBe('2027-01-03T20:00:00.000Z');
    expect(hostLive(done!.host, NOW)).toBe(true);
    const id = done!.host.id;

    // The trial ends and the card is charged.
    const paidUntil = secs(new Date('2028-01-03T20:00:00Z'));
    expect(await applyHostSubscription(sub({ status: 'active', items: { data: [{ current_period_end: paidUntil, price: { id: 'price_sy' } }] } }), false, NOW)).toBe(true);
    let h = (await hostById(id))!;
    expect(h).toMatchObject({ status: 'active', tier: 'solo' });
    expect(h.periodEnd?.toISOString()).toBe('2028-01-03T20:00:00.000Z');

    // They switch to Agency in Stripe's billing page: the price changes, and so does the tier.
    await applyHostSubscription(sub({ status: 'active', items: { data: [{ current_period_end: paidUntil, price: { id: 'price_ay' } }] } }), false, NOW);
    expect((await hostById(id))!.tier).toBe('agency');

    // A renewal fails: the page stays up for 7 days while Stripe retries, then comes down.
    await applyHostSubscription(sub({ status: 'past_due' }), false, NOW);
    h = (await hostById(id))!;
    expect(h.status).toBe('past_due');
    expect(hostLive(h, new Date(NOW.getTime() + 6 * 86_400_000))).toBe(true);
    expect(hostLive(h, new Date(NOW.getTime() + 8 * 86_400_000))).toBe(false);
    // A second failed-payment notice does not push the deadline out.
    await applyHostSubscription(sub({ status: 'past_due' }), false, new Date(NOW.getTime() + 5 * 86_400_000));
    expect(hostLive((await hostById(id))!, new Date(NOW.getTime() + 8 * 86_400_000))).toBe(false);

    // The card works again.
    await applyHostSubscription(sub({ status: 'active' }), false, NOW);
    h = (await hostById(id))!;
    expect(h).toMatchObject({ status: 'active', graceUntil: null });

    // Canceled at Stripe, or the subscription is deleted: the name comes off the page.
    await applyHostSubscription(sub({ status: 'active' }), true, NOW);
    h = (await hostById(id))!;
    expect(h.status).toBe('canceled');
    expect(hostLive(h, new Date(NOW.getTime() + 1000))).toBe(false);
    // The address still exists for the neutral page.
    expect(h.slug).toBe('cozy-pine-cabin');
  });

  it('a subscription that is not a host’s is left alone', async () => {
    expect(await applyHostSubscription(sub({ id: 'sub_textplan' }), false, NOW)).toBe(false);
    expect(await applyHostSubscription({ id: 'nonsense' }, false, NOW)).toBe(false);
  });

  it('a host whose plan ended can buy again: same account, same address, no second trial', async () => {
    const s = await signup();
    const first = await activateHostCheckout(passSession(s.id), noSub, NOW);
    const later = new Date('2027-10-01T20:00:00Z');
    expect(hostLive(first!.host, later)).toBe(false);
    const again = await activateHostCheckout(
      { id: 'cs_again', status: 'complete', mode: 'payment', payment_status: 'paid', customer: 'cus_pass', created: secs(later), metadata: hostCheckoutMeta({ host: first!.host.id }, 'agency', 'winter') },
      noSub,
      later,
    );
    expect(again).toMatchObject({ isNew: false, host: { id: first!.host.id, slug: 'cozy-pine-cabin', tier: 'agency', status: 'active' } });
    expect(again?.host.accessUntil?.toISOString()).toBe('2028-05-01T06:59:59.000Z');
  });

  it('a host the owner switched off stays off whatever Stripe says, and comes back as they then are', async () => {
    const s = await signup({ pass: 'yearly' });
    const done = await activateHostCheckout(yearSession(s.id), async () => sub(), NOW);
    const id = done!.host.id;
    await setHostSuspended(id, true);
    await applyHostSubscription(sub({ status: 'active' }), false, NOW);
    expect((await hostById(id))!.status).toBe('suspended');
    await setHostSuspended(id, false);
    expect((await hostById(id))!.status).toBe('active');

    // Switched off, then canceled at Stripe: switching back on must not bring a dead plan to life.
    await setHostSuspended(id, true);
    await applyHostSubscription(sub(), true, NOW);
    await setHostSuspended(id, false);
    const h = (await hostById(id))!;
    expect(h.status).toBe('canceled');
    expect(hostLive(h, new Date(NOW.getTime() + 1000))).toBe(false);
  });

  it('a full refund or a dispute ends the plan and names the subscription to cancel', async () => {
    const s = await signup({ pass: 'yearly' });
    const done = await activateHostCheckout(yearSession(s.id), async () => sub({ status: 'active' }), NOW);
    expect(await endHostForCustomer('cus_year', NOW)).toEqual({ found: true, subscription: 'sub_year1' });
    expect(hostLive((await hostById(done!.host.id))!, new Date(NOW.getTime() + 1000))).toBe(false);
    expect(await endHostForCustomer('cus_textplan', NOW)).toEqual({ found: false, subscription: '' });
    expect(await endHostForCustomer('', NOW)).toEqual({ found: false, subscription: '' });
  });

  it('a notice Stripe sends twice is handled once, and one that failed is tried again', async () => {
    expect(await beginHostEvent('evt_1', 'checkout.session.completed')).toBe(true);
    // It failed before finishing: Stripe sends it again and it runs again.
    expect(await beginHostEvent('evt_1', 'checkout.session.completed')).toBe(true);
    await finishHostEvent('evt_1');
    expect(await beginHostEvent('evt_1', 'checkout.session.completed')).toBe(false);
    expect(await beginHostEvent('evt_2', 'x')).toBe(true);
  });
});

describe('what a host can change', () => {
  it('name, note, colour and area change; the address does not', async () => {
    const made = await createHost({ name: 'Cozy Pine Cabin', email: 'host@example.com', source: 'owner' }, NOW);
    if (!made.ok) throw new Error('setup');
    expect(await saveHostSettings(made.host.id, { name: 'Pine Ridge Lodge', note: 'Steep driveway.', color: 'berry', community: 'Fawnskin' })).toEqual({ ok: true });
    expect(await hostById(made.host.id)).toMatchObject({ name: 'Pine Ridge Lodge', note: 'Steep driveway.', color: 'berry', community: 'Fawnskin', slug: 'cozy-pine-cabin' });
    expect((await saveHostSettings(made.host.id, { name: 'CHP Updates', note: '', color: 'pine', community: 'Fawnskin' })).ok).toBe(false);
    expect((await saveHostSettings(made.host.id, { name: 'Pine Ridge Lodge', note: 'Book at www.example.com', color: 'pine', community: 'Fawnskin' })).ok).toBe(false);
    expect((await hostById(made.host.id))!.name).toBe('Pine Ridge Lodge');
  });
});

describe('what the host sees about their plan', () => {
  const base = { id: '1', email: 'h@example.com', name: 'Cozy', slug: 'cozy', community: 'Big Bear Lake', note: '', color: 'pine', source: 'signup', createdAt: NOW, customer: 'cus_1', subscription: '', trialEnd: null, periodEnd: null, cancelAtPeriodEnd: false, graceUntil: null, trialTexts: 0, giftedBy: '', promoId: '', sessionsAfter: null } as const;
  it('says it in one plain sentence', () => {
    expect(planSentence({ ...base, tier: 'solo', pass: 'winter', status: 'active', accessUntil: new Date('2027-05-01T06:59:59Z') }, NOW)).toBe('Paid through April 30, 2027. It does not renew.');
    expect(planSentence({ ...base, tier: 'solo', pass: 'yearly', status: 'trialing', accessUntil: null, subscription: 'sub_1', trialEnd: new Date('2027-01-03T20:00:00Z') }, NOW)).toBe('Free trial until January 3, 2027, then $79 a year. Cancel before then under Billing and you pay nothing.');
    expect(planSentence({ ...base, tier: 'agency', pass: 'yearly', status: 'active', accessUntil: null, subscription: 'sub_1', periodEnd: new Date('2028-01-03T20:00:00Z') }, NOW)).toBe('Renews on January 3, 2028 at $279 a year.');
    expect(planSentence({ ...base, tier: 'agency', pass: 'yearly', status: 'active', accessUntil: null, subscription: 'sub_1', periodEnd: new Date('2028-01-03T20:00:00Z'), cancelAtPeriodEnd: true }, NOW)).toBe('Canceled. Your name stays on the page until January 3, 2028.');
    expect(planSentence({ ...base, tier: 'solo', pass: 'winter', status: 'canceled', accessUntil: NOW }, new Date(NOW.getTime() + 1000))).toMatch(/^Your plan has ended\. Your guest link still works/);
    expect(planSentence({ ...base, tier: 'solo', pass: 'yearly', status: 'past_due', accessUntil: null, subscription: 'sub_1', graceUntil: new Date('2027-01-03T20:00:00Z') }, NOW)).toMatch(/Update your card under Billing by January 3, 2027/);
  });
});

describe('host settings in Vercel', () => {
  it('lists exactly what is still missing for the plans on sale today', () => {
    for (const k of Object.keys(PRICE_ENV)) delete process.env[k];
    const missing = hostBillingMissing(NOW);
    expect(missing).toEqual(expect.arrayContaining(['STRIPE_SECRET_KEY', 'HOST_STRIPE_WEBHOOK_SECRET', 'HOST_PRICE_SOLO_WINTER', 'HOST_PRICE_SOLO_YEARLY', 'HOST_PRICE_AGENCY_WINTER', 'HOST_PRICE_AGENCY_YEARLY']));
    // Summer is not sold, so its two prices are not asked for.
    expect(missing.join(' ')).not.toMatch(/SUMMER/);
  });

  it('knows which tier and plan a Stripe price stands for', () => {
    expect(tierPassForPrice('price_ay')).toEqual({ tier: 'agency', pass: 'yearly' });
    expect(tierPassForPrice('price_sw')).toEqual({ tier: 'solo', pass: 'winter' });
    expect(tierPassForPrice('price_textplan')).toBeNull();
    expect(tierPassForPrice('')).toBeNull();
  });
});

describe('the host checkout at Stripe', () => {
  const capture = () => {
    const calls: URLSearchParams[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(new URLSearchParams(init.body as URLSearchParams));
      return { ok: true, json: async () => ({ url: 'https://checkout.stripe.test/x' }) };
    });
    return calls;
  };

  it('yearly: a subscription with a 7-day trial, a card asked for up front, tagged as a host purchase', async () => {
    const calls = capture();
    await createHostCheckout({ site: 'https://www.livebigbear.com', priceId: 'price_sy', yearly: true, trialDays: 7, includes: 'For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included.', email: 'host@example.com', metadata: hostCheckoutMeta({ signup: '5' }, 'solo', 'yearly') });
    const p = Object.fromEntries(calls[0]);
    expect(p).toMatchObject({
      mode: 'subscription',
      'line_items[0][price]': 'price_sy',
      customer_email: 'host@example.com',
      'metadata[product]': HOST_PRODUCT,
      'subscription_data[metadata][product]': HOST_PRODUCT,
      'metadata[signup]': '5',
      'subscription_data[trial_period_days]': '7',
      payment_method_collection: 'always',
      success_url: 'https://www.livebigbear.com/api/hosts/return?session_id={CHECKOUT_SESSION_ID}',
    });
    expect(p['custom_text[submit][message]']).toContain('Renews yearly until canceled');
  });

  it('a season pass: one payment, no trial, a customer kept for refunds', async () => {
    const calls = capture();
    await createHostCheckout({ site: 'https://www.livebigbear.com', priceId: 'price_sw', yearly: false, trialDays: 0, includes: 'For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included.', email: 'host@example.com', metadata: hostCheckoutMeta({ signup: '5' }, 'solo', 'winter') });
    const p = Object.fromEntries(calls[0]);
    expect(p).toMatchObject({ mode: 'payment', customer_creation: 'always', 'payment_intent_data[metadata][product]': HOST_PRODUCT });
    expect(p['subscription_data[trial_period_days]']).toBeUndefined();
    expect(p['custom_text[submit][message]']).toContain('does not renew');
  });

  it('has no partner code or discount unless one is passed in, never a discount box, and never the text plan’s consent wording', async () => {
    const calls = capture();
    await createHostCheckout({ site: 'https://x', priceId: 'price_sy', yearly: true, trialDays: 0, includes: 'For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included.', email: 'h@example.com', customerId: 'cus_1', metadata: hostCheckoutMeta({ host: '9' }, 'agency', 'yearly') });
    const p = Object.fromEntries(calls[0]);
    expect(Object.keys(p).join(' ')).not.toMatch(/\bref\b|promotion|discount|phone_number_collection/);
    expect(p.customer).toBe('cus_1');
    expect(p.customer_email).toBeUndefined();
    expect(p['subscription_data[trial_period_days]']).toBeUndefined();
    expect(p['custom_text[submit][message]']).not.toMatch(/alert texts|STOP/);
  });
});

describe('the host webhook', () => {
  const SECRET = 'whsec_hosts_test';
  const post = async (event: unknown, secret = SECRET) => {
    const { POST } = await import('../app/api/hosts/stripe/route');
    const body = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    return POST(new Request('https://www.livebigbear.com/api/hosts/stripe', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${sig}` } }));
  };
  beforeEach(() => {
    process.env.HOSTS_ENABLED = 'true';
    process.env.HOST_STRIPE_WEBHOOK_SECRET = SECRET;
  });

  it('is shut while hosts are switched off, and refuses a notice signed with the text plan’s secret', async () => {
    const s = await signup();
    const event = { id: 'evt_a', type: 'checkout.session.completed', data: { object: passSession(s.id) } };
    expect((await post(event, 'whsec_text_plan')).status).toBe(400);
    delete process.env.HOSTS_ENABLED;
    expect((await post(event)).status).toBe(503);
    expect(await hostByEmail('host@example.com')).toBeNull();
  });

  it('makes the account from a paid host checkout, once', async () => {
    const s = await signup();
    const event = { id: 'evt_b', type: 'checkout.session.completed', data: { object: passSession(s.id) } };
    expect(await (await post(event)).json()).toEqual({ received: true });
    expect(await (await post(event)).json()).toEqual({ received: true, repeat: true });
    expect((await hostByEmail('host@example.com'))?.status).toBe('active');
  });

  it('ignores the text plan’s checkouts, subscriptions and refunds', async () => {
    const skipped = { received: true, skipped: 'not a host' };
    expect(await (await post({ id: 'evt_c', type: 'checkout.session.completed', data: { object: { status: 'complete', payment_status: 'paid', customer: 'cus_text', subscription: 'sub_text', metadata: { ref: 'ABC' } } } })).json()).toEqual(skipped);
    expect(await (await post({ id: 'evt_d', type: 'customer.subscription.deleted', data: { object: { id: 'sub_text', metadata: {} } } })).json()).toEqual(skipped);
    expect(await (await post({ id: 'evt_e', type: 'charge.refunded', data: { object: { refunded: true, customer: 'cus_text' } } })).json()).toEqual(skipped);
    expect(await (await post({ id: 'evt_f', type: 'invoice.paid', data: { object: {} } })).json()).toEqual(skipped);
    expect((await pg.query('SELECT count(*)::int AS n FROM host_stripe_events')).rows[0]).toEqual({ n: 0 });
  });

  it('a full refund ends a host’s plan; a partial refund does not', async () => {
    const s = await signup();
    await post({ id: 'evt_g', type: 'checkout.session.completed', data: { object: passSession(s.id) } });
    await post({ id: 'evt_h', type: 'charge.refunded', data: { object: { refunded: false, customer: 'cus_pass' } } });
    expect((await hostByEmail('host@example.com'))?.status).toBe('active');
    await post({ id: 'evt_i', type: 'charge.refunded', data: { object: { refunded: true, customer: 'cus_pass' } } });
    expect((await hostByEmail('host@example.com'))?.status).toBe('canceled');
  });
});

describe('host emails', () => {
  it('keep a name with an ampersand or apostrophe as plain text', async () => {
    const s = await signup({ name: "Bear's Den & Lodge" });
    const mail = hostConfirmMail(s, 'https://www.livebigbear.com/hosts/confirm?token=x');
    expect(mail.html).toContain("Bear's Den &amp; Lodge");
    expect(mail.text).toContain('Solo Host, Winter Pass, $49');
    expect(mail.to).toBe('host@example.com');
  });

  it('the note to the owner says who signed up and how to switch them off', async () => {
    const s = await signup();
    const done = await activateHostCheckout(passSession(s.id), noSub, NOW);
    const mail = ownerNewHostMail('owner@example.com', done!.host, 'https://www.livebigbear.com');
    expect(mail.subject).toBe('New cabin host: Cozy Pine Cabin');
    expect(mail.text).toContain('https://www.livebigbear.com/p/cozy-pine-cabin');
    expect(mail.text).toContain('/partners/admin#hosts');
  });
});

describe('the host routes and pages', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
  const routes = ['signup', 'checkout', 'return', 'login', 'enter', 'settings', 'portal'].map((r) => read('app', 'api', 'hosts', r, 'route.ts'));

  it('answer "not found" while hosts are switched off', () => {
    for (const text of routes) expect(text).toContain('if (!hostsOn()) return notFound404();');
    for (const page of ['dashboard', 'login', 'confirm', 'check-email']) expect(read('app', 'hosts', page, 'page.tsx')).toContain('if (!hostsOn()) notFound();');
  });

  it('never touch the text plan, its subscribers or its referrals', () => {
    const all = [...routes, read('app', 'api', 'hosts', 'stripe', 'route.ts'), read('lib', 'host-billing.ts'), read('lib', 'host-http.ts')].join('\n');
    // Since Dec 28 a host signup may carry a partner's code (lib/host-referrals.ts, its own table).
    // It still never writes to the text plan's subscribers or its referrals.
    expect(all).not.toMatch(/email_subscribers|text-plan|subscribers'|creditReferral|voidReferral\(|linkCheckout|STRIPE_WEBHOOK_SECRET\b(?<!HOST_STRIPE_WEBHOOK_SECRET)/);
  });

  it('host events are counted with nothing from the visitor attached', () => {
    for (const text of routes) expect(text).not.toMatch(/count\('Host/);
    expect(read('lib', 'host-http.ts')).toContain('count(event, {}, new Request(`${SITE}/hosts`))');
  });

  it('signing in and signing up say the same thing whether or not the address is a host', () => {
    const login = read('app', 'api', 'hosts', 'login', 'route.ts');
    // One way out, whatever happened.
    expect(login.match(/return go\(request, '\/hosts\/check-email'\)/g)?.length).toBe(1);
    const signupRoute = read('app', 'api', 'hosts', 'signup', 'route.ts');
    expect(signupRoute).toMatch(/if \(started\.kind === 'login'\) \{[\s\S]*?return say\(SENT\);/);
  });

  it('host pages are kept out of search, and the dashboard needs the login cookie', () => {
    for (const page of ['dashboard', 'login', 'confirm', 'check-email']) expect(read('app', 'hosts', page, 'page.tsx')).toContain('robots: { index: false, follow: false }');
    expect(read('app', 'hosts', 'dashboard', 'page.tsx')).toContain("if (!host) redirect('/hosts/login');");
  });

  it('the hosts page, sitemap and AI guide only mention hosts once they are switched on', () => {
    expect(read('app', 'sitemap.ts')).toContain("...(hostsOn() ? [page('/hosts', 0.6, 'weekly')] : [])");
    expect(read('app', 'llms.txt', 'route.ts')).toContain('${hostsOn() ? `- [Guest road alerts for cabin hosts]');
    expect(read('app', 'terms', 'page.tsx')).toContain('{hostsOn() && (');
  });
});

describe('a preview emailed from the hosts page', () => {
  it('keeps the name and colour, and only a fingerprint of the address', async () => {
    const { startHostPreview, previewByToken, previewToken } = await import('./host-preview');
    const started = await startHostPreview({ name: '  Cozy   Pine Cabin ', email: 'Me@Example.com', color: 'berry' }, NOW);
    expect(started).toMatchObject({ ok: true, email: 'me@example.com', preview: { name: 'Cozy Pine Cabin', color: 'berry' } });
    if (!started.ok) return;
    const stored = (await pg.query('SELECT * FROM host_previews')).rows[0] as Record<string, string>;
    expect(JSON.stringify(stored)).not.toContain('example.com');
    expect(stored.email_fp).toHaveLength(32);
    const token = previewToken(started.preview.id, NOW.getTime());
    expect(await previewByToken(token, NOW.getTime())).toEqual({ id: started.preview.id, name: 'Cozy Pine Cabin', color: 'berry' });
    // Seven days, and only as a preview link.
    expect(await previewByToken(token, NOW.getTime() + 8 * 86_400_000)).toBeNull();
    expect(verifyLink('host-login', token, NOW.getTime())).toBeNull();
    expect(verifyLink('host-session', token, NOW.getTime())).toBeNull();
    expect(await previewByToken('1.0.forged', NOW.getTime())).toBeNull();
    expect(await previewByToken(undefined)).toBeNull();
    // A preview is not a host.
    expect((await pg.query('SELECT count(*)::int AS n FROM host_accounts')).rows[0]).toEqual({ n: 0 });
  });

  it('applies the same name rules as a real host', async () => {
    const { startHostPreview } = await import('./host-preview');
    for (const name of ['Caltrans Alerts', 'Visit www.spam.com', '<b>x</b>', '']) expect((await startHostPreview({ name, email: 'me@example.com', color: 'pine' }, NOW)).ok, name).toBe(false);
    expect((await startHostPreview({ name: 'Cozy Pine Cabin', email: 'nope', color: 'pine' }, NOW)).ok).toBe(false);
    expect((await startHostPreview({ name: 'Cozy Pine Cabin', email: 'x@mailinator.com', color: 'pine' }, NOW)).ok).toBe(false);
  });

  it('the email is fixed words: nothing the sender typed is in it', async () => {
    const { hostPreviewMail } = await import('./host-preview');
    const source = readFileSync(join('lib', 'host-preview.ts'), 'utf8');
    const fn = source.slice(source.indexOf('export function hostPreviewMail'));
    expect(fn).toContain('hostPreviewMail(to: string, url: string)');
    expect([...new Set([...fn.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]))].sort()).toEqual(['PREVIEW_DAYS', 'url']);
    const mail = hostPreviewMail('me@example.com', 'https://www.livebigbear.com/hosts/demo?token=x');
    expect(mail.to).toBe('me@example.com');
    expect(mail.subject).toBe('Your guest road page preview');
  });

  it('is limited per visitor, per address and for the whole site, shows real roads, and is hidden while switched off', () => {
    const route = readFileSync(join('app', 'api', 'hosts', 'preview', 'route.ts'), 'utf8');
    for (const bucket of ['host-preview-ip:', 'host-preview-email:', "'host-preview-all'"]) expect(route).toContain(bucket);
    expect(route).toContain('if (!hostsOn()) return notFound404();');
    // Email only: the preview never goes out by text.
    expect(route).not.toMatch(/sms|twilio|sendText/i);
    const page = readFileSync(join('app', 'hosts', 'demo', 'page.tsx'), 'utf8');
    expect(page).toContain('if (!hostsOn()) notFound();');
    expect(page).toContain("loadGuestData('Big Bear Lake', new Date())");
    expect(page).not.toMatch(/STORM_|lib\/sample|demo=/);
    expect(page).toContain('robots: { index: false, follow: false }');
  });
});
