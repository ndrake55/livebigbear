import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { activateHostCheckout, startHostSignup } from './host-billing';
import { fulfilGiftPurchase, giftByToken, giftCheckoutMeta, giftCounts, giftQty, giftToken, giftTotalCents, giftUsable, listGifts, redeemGift, resetGiftTablesForTests, voidGiftsForCustomer } from './host-gifts';
import { hostConfirmMail } from './host-mail';
import { planSentence } from './host-plan';
import { resetHostReferralTablesForTests } from './host-referrals';
import { createHost, hostLive, resetHostTablesForTests } from './hosts';
import { createPartner, resetPartnerTablesForTests } from './partners';
import { createGiftCheckout } from './stripe';
import { resetEmailTablesForTests } from './subscribers';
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
beforeEach(async () => {
  resetHostTablesForTests();
  resetHostReferralTablesForTests();
  resetGiftTablesForTests();
  resetPartnerTablesForTests();
  resetEmailTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_gifts', 'host_referrals', 'host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage', 'partners', 'partner_days', 'referrals', 'email_subscribers', 'email_rate']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
  const made = await createPartner({ name: 'Pine Realty', code: 'PINEREALTY', bountyCents: 500, discountCents: 0 });
  if (!made.ok) throw new Error(made.problem);
});
afterEach(() => vi.unstubAllGlobals());

const NOW = new Date('2026-12-28T20:00:00Z');
const secs = (d: Date) => Math.floor(d.getTime() / 1000);
const purchase = (qty: number, pass: 'winter' | 'yearly' = 'yearly', over: Record<string, unknown> = {}) => ({
  id: `cs_gift_${qty}_${pass}`,
  status: 'complete',
  mode: 'payment',
  payment_status: 'paid',
  customer: 'cus_agent',
  created: secs(NOW),
  amount_total: giftTotalCents('solo', pass, qty),
  metadata: giftCheckoutMeta('PINEREALTY', 'solo', pass, qty),
  ...over,
});
async function giftSignup(giftId: string, email = 'owner@example.com', name = 'Cozy Pine Cabin') {
  const gift = (await listGifts('PINEREALTY')).find((g) => g.id === giftId)!;
  const s = await startHostSignup({ name, email, tier: 'agency', pass: 'summer', color: 'lake', gift }, NOW);
  if (!s.ok || s.kind !== 'confirm') throw new Error('setup');
  return s.signup;
}

describe('buying gift links', () => {
  it('one gift is full price; a pack of five costs the price of four', () => {
    expect(giftTotalCents('solo', 'yearly', 1)).toBe(7900);
    expect(giftTotalCents('solo', 'yearly', 5)).toBe(31600);
    expect(giftTotalCents('agency', 'winter', 5)).toBe(71600);
    expect([1, 5, '5', 2, 0, 50, 'x'].map(giftQty)).toEqual([1, 5, 5, null, null, null, null]);
  });

  it('a paid purchase becomes that many links, once, however many times Stripe tells us', async () => {
    expect(await fulfilGiftPurchase(purchase(5), NOW)).toBe('PINEREALTY');
    expect(await fulfilGiftPurchase(purchase(5), NOW)).toBe('PINEREALTY');
    expect(await giftCounts('PINEREALTY')).toEqual({ bought: 5, used: 0, unused: 5 });
    await fulfilGiftPurchase(purchase(1, 'winter'), NOW);
    expect(await giftCounts('PINEREALTY')).toEqual({ bought: 6, used: 0, unused: 6 });
  });

  it('nothing is made for an unpaid purchase, an unknown partner, or a checkout that is not a gift', async () => {
    expect(await fulfilGiftPurchase(purchase(1, 'yearly', { payment_status: 'unpaid' }), NOW)).toBeNull();
    expect(await fulfilGiftPurchase(purchase(1, 'yearly', { status: 'open' }), NOW)).toBeNull();
    expect(await fulfilGiftPurchase(purchase(1, 'yearly', { metadata: { ...giftCheckoutMeta('NOBODY', 'solo', 'yearly', 1) } }), NOW)).toBeNull();
    expect(await fulfilGiftPurchase(purchase(1, 'yearly', { metadata: { ...giftCheckoutMeta('PINEREALTY', 'solo', 'yearly', 1), qty: '99' } }), NOW)).toBeNull();
    expect(await fulfilGiftPurchase({ id: 'cs_text', status: 'complete', mode: 'subscription', payment_status: 'paid', metadata: { ref: 'PINEREALTY' } }, NOW)).toBeNull();
    expect((await giftCounts('PINEREALTY')).bought).toBe(0);
    // A gift purchase never makes a host account by itself.
    expect(await activateHostCheckout(purchase(1), async () => null, NOW)).toBeNull();
    expect((await pg.query('SELECT count(*)::int AS n FROM host_accounts')).rows[0]).toEqual({ n: 0 });
  });

  it('the checkout is one payment, tagged so neither webhook mistakes it, and never returns to the private page', async () => {
    const calls: Record<string, string>[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => {
      calls.push(Object.fromEntries(new URLSearchParams(init.body as URLSearchParams)));
      return { ok: true, json: async () => ({ url: 'https://checkout.stripe.test/g' }) };
    });
    await createGiftCheckout({ site: 'https://www.livebigbear.com', cents: 31600, label: 'Guest road alerts gift pack of 5: Solo Host, one year', metadata: giftCheckoutMeta('PINEREALTY', 'solo', 'yearly', 5) });
    expect(calls[0]).toMatchObject({ mode: 'payment', 'line_items[0][price_data][unit_amount]': '31600', 'metadata[product]': 'guest_road_alerts', 'metadata[gift]': '1', 'metadata[qty]': '5', customer_creation: 'always' });
    // The partner's private link is never handed to Stripe.
    expect(JSON.stringify(calls[0])).not.toMatch(/livebigbear\.com\/partners\//);
  });
});

describe('redeeming a gift link', () => {
  it('the link names the gift and who it is from, and only works as a gift link', async () => {
    await fulfilGiftPurchase(purchase(1), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const token = giftToken(gift.id, NOW.getTime());
    expect(await giftByToken(token, NOW.getTime())).toMatchObject({ gift: { id: gift.id, tier: 'solo', pass: 'yearly' }, partner: { name: 'Pine Realty' } });
    for (const kind of ['host-confirm', 'host-login', 'host-session', 'guest-manage'] as const) expect(verifyLink(kind, token, NOW.getTime())).toBeNull();
    expect(await giftByToken(`${gift.id}.0.forged`, NOW.getTime())).toBeNull();
    expect(await giftByToken(token, NOW.getTime() + 731 * 86_400_000)).toBeNull();
  });

  it('makes a host account with nothing to pay: the gift’s plan, a year from today, marked as a gift', async () => {
    await fulfilGiftPurchase(purchase(1), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const signup = await giftSignup(gift.id);
    // The size and plan come from the gift, not from what was typed.
    expect(signup).toMatchObject({ tier: 'solo', pass: 'yearly', giftId: gift.id });
    const done = await redeemGift(signup, NOW);
    expect(done.ok && done.host).toMatchObject({ email: 'owner@example.com', name: 'Cozy Pine Cabin', slug: 'cozy-pine-cabin', tier: 'solo', pass: 'yearly', status: 'active', source: 'gift', giftedBy: 'Pine Realty', customer: '', subscription: '' });
    if (!done.ok) return;
    expect(done.host.accessUntil?.toISOString()).toBe('2027-12-28T20:00:00.000Z');
    expect(hostLive(done.host, new Date('2027-12-01T00:00:00Z'))).toBe(true);
    expect(hostLive(done.host, new Date('2027-12-29T00:00:00Z'))).toBe(false);
    expect(planSentence(done.host, NOW)).toBe('Your plan runs through December 28, 2027.');
    expect(await giftCounts('PINEREALTY')).toEqual({ bought: 1, used: 1, unused: 0 });
  });

  it('a link works once, even opened twice at the same moment', async () => {
    await fulfilGiftPurchase(purchase(1), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const a = await giftSignup(gift.id, 'first@example.com', 'First Cabin');
    const b = await giftSignup(gift.id, 'second@example.com', 'Second Cabin');
    const results = await Promise.all([redeemGift(a, NOW), redeemGift(b, NOW)]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, why: 'used' });
    expect((await pg.query('SELECT count(*)::int AS n FROM host_accounts')).rows[0]).toEqual({ n: 1 });
  });

  it('an address that already has a host page leaves the gift unused', async () => {
    await createHost({ name: 'Existing Cabin', email: 'owner@example.com', source: 'owner' }, NOW);
    await fulfilGiftPurchase(purchase(1), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const s = await startHostSignup({ name: 'Cozy Pine Cabin', email: 'owner@example.com', tier: 'solo', pass: 'yearly', color: 'pine', gift }, NOW);
    expect(s.ok && s.kind).toBe('login');
    expect(giftUsable((await listGifts('PINEREALTY'))[0])).toBe(true);
  });

  it('a winter gift redeemed out of season still works, for the coming winter', async () => {
    await fulfilGiftPurchase(purchase(1, 'winter'), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const june = new Date('2027-06-10T20:00:00Z');
    const s = await startHostSignup({ name: 'Cozy Pine Cabin', email: 'owner@example.com', tier: 'solo', pass: 'yearly', color: 'pine', gift }, june);
    expect(s.ok && s.kind).toBe('confirm');
    if (!s.ok || s.kind !== 'confirm') return;
    const done = await redeemGift(s.signup, june);
    expect(done.ok && done.host.accessUntil?.toISOString()).toBe('2028-05-01T06:59:59.000Z');
  });

  it('a refunded purchase switches off its unused links and leaves used ones for the owner to decide', async () => {
    await fulfilGiftPurchase(purchase(5), NOW);
    const gifts = await listGifts('PINEREALTY');
    const used = await redeemGift(await giftSignup(gifts[0].id), NOW);
    expect(used.ok).toBe(true);
    expect(await voidGiftsForCustomer('cus_agent', NOW)).toEqual({ voided: 4, alreadyUsed: 1 });
    expect(await giftCounts('PINEREALTY')).toEqual({ bought: 5, used: 1, unused: 0 });
    const dead = (await listGifts('PINEREALTY')).find((g) => g.voided)!;
    expect(await redeemGift(await giftSignup(dead.id, 'late@example.com', 'Late Cabin'), NOW)).toEqual({ ok: false, why: 'used' });
    expect(await voidGiftsForCustomer('cus_nobody', NOW)).toEqual({ voided: 0, alreadyUsed: 0 });
  });

  it('the email to the owner says it is a gift and already paid for', async () => {
    await fulfilGiftPurchase(purchase(1), NOW);
    const [gift] = await listGifts('PINEREALTY');
    const mail = hostConfirmMail(await giftSignup(gift.id), 'https://x/confirm', 'Pine Realty');
    expect(mail.subject).toBe('Your gift: a guest road page for your cabin');
    expect(mail.text).toContain('Pine Realty has given you guest road alerts for Cozy Pine Cabin');
    expect(mail.text).not.toMatch(/pay and get|Continue here to pay/);
  });
});

describe('gift links in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('buying needs the partner’s private key, and redeeming needs the address confirmed first', () => {
    expect(read('app', 'api', 'partners', 'gift', 'route.ts')).toContain("if (!form || !partner || !partnerKeyOk(partner, form.get('key'))) return go(request, '/partner-program');");
    const redeem = read('app', 'api', 'hosts', 'gift', 'route.ts');
    // The redeem form only sends an email. The account is made after the emailed link is used.
    expect(redeem).not.toMatch(/redeemGift|hostSessionCookie/);
    expect(read('app', 'api', 'hosts', 'checkout', 'route.ts')).toContain('if (signup.giftId) {');
  });

  it('a partner sees which gifts are used, never who used them', () => {
    const page = read('app', 'partners', '[code]', '[key]', 'page.tsx');
    expect(page).toContain('Not used yet.');
    expect(page).not.toMatch(/hostById|hostByEmail|host_id|\.hostId|host\.email/);
    expect(read('lib', 'host-gifts.ts')).toMatch(/export interface Gift \{\s+id: string;\s+code: string;\s+tier: HostTier;\s+pass: HostPass;\s+createdAt: Date;\s+redeemedAt: Date \| null;\s+voided: boolean;\s+\}/);
  });

  it('gift routes and pages are shut while hosts are switched off', () => {
    for (const f of [['app', 'api', 'partners', 'gift', 'route.ts'], ['app', 'api', 'partners', 'gift-return', 'route.ts'], ['app', 'api', 'hosts', 'gift', 'route.ts']]) expect(read(...f)).toContain('if (!hostsOn()) return notFound404();');
    const page = read('app', 'hosts', 'gift', 'page.tsx');
    expect(page).toContain('if (!hostsOn()) notFound();');
    expect(page).toContain('robots: { index: false, follow: false }');
  });
});
