import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import {
  adminCookieOk, forgetRef, adminCookieValue, adminKeyOk, cleanCode, createPartner, creditReferral, dollars, listPartners, markPaidOut, noteCheckout, noteVisit,
  discountState, partnerByCode, partnerKeyOk, partnerStats, refFromCookies, repairDiscount, resetPartnerTablesForTests, setPartnerActive, tagEmailSignup, voidReferral,
} from './partners';
import { readSession } from './stripe';
import { resetEmailTablesForTests } from './subscribers';

let pg: PGlite;
const DAY = 86_400_000;
const t0 = new Date('2027-01-10T18:00:00Z');
const later = (days: number) => new Date(t0.getTime() + days * DAY);
const promo = async (code: string) => `promo_${code}`;
let nextId = 0;
const subscriber = async (email = `p${++nextId}@example.com`, status = 'confirmed') => String((await pg.query<{ id: string }>(`INSERT INTO email_subscribers (email, status, prefs) VALUES ($1, $2, '{}') RETURNING id`, [email, status])).rows[0].id);
const paid = (over: Partial<{ ref: string; promoIds: string[]; customerId: string }> = {}) => ({ ref: '', promoIds: [] as string[], customerId: `cus_${++nextId}`, ...over });

beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
  process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  process.env.STRIPE_PRICE_ID = 'price_x';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_x';
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetPartnerTablesForTests();
  resetEmailTablesForTests();
  await pg.exec('DROP TABLE IF EXISTS referrals; DROP TABLE IF EXISTS partner_days; DROP TABLE IF EXISTS partners; DROP TABLE IF EXISTS email_subscribers CASCADE;');
});

describe('codes', () => {
  it('accepts plain codes and nothing else', () => {
    expect(cleanCode(' snowreport ')).toBe('SNOWREPORT');
    expect(cleanCode('HWY-18')).toBe('HWY-18');
    expect(['ab', '', 'has space', 'x'.repeat(21), '-LEAD', "A';DROP", null].map(cleanCode)).toEqual([null, null, null, null, null, null, null]);
  });
  it('reads the code from a request\'s cookies', () => {
    expect(refFromCookies('lbb_remember=abc; ref=SNOWREPORT; other=1')).toBe('SNOWREPORT');
    expect(refFromCookies('ref=%3Cscript%3E')).toBeNull();
    expect(refFromCookies('pref=SNOWREPORT')).toBeNull();
    // The value that makes a browser forget a switched-off code.
    expect(forgetRef()).toBe('ref=; Max-Age=0; Path=/; SameSite=Lax; Secure');
    expect(refFromCookies(null)).toBeNull();
  });
});

describe('partners', () => {
  it('adds a partner with a Stripe discount code and a private key', async () => {
    const made = await createPartner({ name: 'Big Bear Snow Report', code: 'snowreport', bountyCents: 500, discountCents: 400 }, promo);
    expect(made).toMatchObject({ ok: true, partner: { code: 'SNOWREPORT', bountyCents: 500, discountCents: 400, promoId: 'promo_SNOWREPORT', active: true } });
    if (!made.ok) return;
    expect(made.partner.key.length).toBeGreaterThanOrEqual(20);
    expect(partnerKeyOk(made.partner, made.partner.key)).toBe(true);
    expect(partnerKeyOk(made.partner, 'guess')).toBe(false);
    expect((await createPartner({ name: 'Other', code: 'SNOWREPORT', bountyCents: 500, discountCents: 0 }, promo)).ok).toBe(false);
    expect(await createPartner({ name: 'X', code: 'no', bountyCents: 500, discountCents: 0 }, promo)).toMatchObject({ ok: false });
    expect(await createPartner({ name: 'X', code: 'GOOD', bountyCents: 50_000, discountCents: 0 }, promo)).toMatchObject({ ok: false });
  });
  it('adds nothing when Stripe refuses the discount', async () => {
    const out = await createPartner({ name: 'A', code: 'AAA', bountyCents: 500, discountCents: 400 }, async () => {
      throw new Error('code already exists');
    });
    expect(out).toMatchObject({ ok: false });
    expect(await listPartners()).toHaveLength(0);
  });
  it('a switched-off partner stops being credited and the Stripe code is switched off too', async () => {
    await createPartner({ name: 'A', code: 'AAA', bountyCents: 500, discountCents: 400 }, promo);
    const calls: [string, boolean][] = [];
    expect(await setPartnerActive('aaa', false, async (id, on) => void calls.push([id, on]))).toBe(true);
    expect(calls).toEqual([['promo_AAA', false]]);
    expect(await partnerByCode('AAA')).toBeNull();
    expect((await partnerByCode('AAA', true))?.active).toBe(false);
    expect(await creditReferral(paid({ ref: 'AAA' }), { id: await subscriber(), firstPlan: true }, t0)).toBeNull();
  });
});

describe('a discount made in test mode, after the switch to live keys', () => {
  const live = (known: string[]) => ({
    works: async (id: string) => known.includes(id),
    find: async () => '',
    make: async (code: string) => `promo_live_${code}`,
  });
  it('is reported missing and can be re-created without touching the partner', async () => {
    const made = await createPartner({ name: 'A', code: 'AAA', bountyCents: 500, discountCents: 400 }, promo);
    if (!made.ok) throw new Error('setup');
    await creditReferral(paid({ ref: 'AAA' }), { id: await subscriber(), firstPlan: true }, t0);
    expect(await discountState(made.partner, async () => false)).toBe('missing');
    expect(await discountState(made.partner, async () => true)).toBe('working');
    const fixed = await repairDiscount('aaa', live([]));
    expect(fixed).toMatchObject({ ok: true });
    const after = await partnerByCode('AAA');
    expect(after).toMatchObject({ promoId: 'promo_live_AAA', key: made.partner.key, bountyCents: 500, discountCents: 400 });
    expect((await partnerStats('AAA', t0)).paid).toBe(1);
    // A second press changes nothing.
    expect((await repairDiscount('AAA', live(['promo_live_AAA']))).say).toMatch(/already working/);
  });
  it('uses a code Stripe already has instead of making a second one', async () => {
    await createPartner({ name: 'A', code: 'AAA', bountyCents: 500, discountCents: 400 }, promo);
    let makes = 0;
    await repairDiscount('AAA', { works: async () => false, find: async () => 'promo_existing', make: async () => `x${++makes}` });
    expect((await partnerByCode('AAA'))?.promoId).toBe('promo_existing');
    expect(makes).toBe(0);
  });
  it('says so when there is nothing to re-create or Stripe refuses', async () => {
    await createPartner({ name: 'B', code: 'BBB', bountyCents: 500, discountCents: 0 }, promo);
    await createPartner({ name: 'C', code: 'CCC', bountyCents: 500, discountCents: 400 }, promo);
    expect(await repairDiscount('BBB', live([]))).toMatchObject({ ok: false });
    expect(await discountState((await partnerByCode('BBB'))!)).toBe('none');
    expect(await repairDiscount('NOPE', live([]))).toMatchObject({ ok: false, say: 'No such partner.' });
    const refused = await repairDiscount('CCC', { works: async () => false, find: async () => '', make: async () => { throw new Error('nope'); } });
    expect(refused).toMatchObject({ ok: false });
    expect((await partnerByCode('CCC'))?.promoId).toBe('promo_CCC');
  });
});

describe('crediting a paid signup', () => {
  beforeEach(async () => {
    await createPartner({ name: 'A', code: 'AAA', bountyCents: 500, discountCents: 400 }, promo);
    await createPartner({ name: 'B', code: 'BBB', bountyCents: 700, discountCents: 0 }, promo);
  });
  it('credits by the link, or by the code typed at Stripe, once per subscriber', async () => {
    const one = await subscriber();
    expect(await creditReferral(paid({ ref: 'AAA' }), { id: one, firstPlan: true }, t0)).toBe('AAA');
    // Stripe repeating the notification, or a second partner's code later, changes nothing.
    expect(await creditReferral(paid({ ref: 'AAA' }), { id: one, firstPlan: true }, t0)).toBeNull();
    expect(await creditReferral(paid({ ref: 'BBB' }), { id: one, firstPlan: true }, t0)).toBeNull();
    expect(await creditReferral(paid({ promoIds: ['promo_AAA'] }), { id: await subscriber(), firstPlan: true }, t0)).toBe('AAA');
    expect((await partnerStats('AAA', t0)).paid).toBe(2);
    expect((await partnerStats('BBB', t0)).paid).toBe(0);
  });
  it('credits nobody without a known code, and never a returning subscriber', async () => {
    expect(await creditReferral(paid(), { id: await subscriber(), firstPlan: true }, t0)).toBeNull();
    expect(await creditReferral(paid({ ref: 'NOPE' }), { id: await subscriber(), firstPlan: true }, t0)).toBeNull();
    expect(await creditReferral(paid({ promoIds: ['promo_other'] }), { id: await subscriber(), firstPlan: true }, t0)).toBeNull();
    expect(await creditReferral(paid({ ref: 'AAA' }), { id: await subscriber(), firstPlan: false }, t0)).toBeNull();
  });
  it('owes the bounty only after 14 days without a refund', async () => {
    const kept = paid({ ref: 'AAA' });
    const refunded = paid({ ref: 'AAA' });
    await creditReferral(kept, { id: await subscriber(), firstPlan: true }, t0);
    await creditReferral(refunded, { id: await subscriber(), firstPlan: true }, t0);
    expect(await partnerStats('AAA', later(3))).toMatchObject({ paid: 2, pending: 2, owed: 0, owedCents: 0 });
    expect(await voidReferral(refunded.customerId, 'refund', later(5))).toBe(true);
    expect(await voidReferral('cus_unknown', 'refund', later(5))).toBe(false);
    expect(await partnerStats('AAA', later(13))).toMatchObject({ paid: 2, refunded: 1, pending: 1, owed: 0 });
    expect(await partnerStats('AAA', later(15))).toMatchObject({ paid: 2, refunded: 1, pending: 0, owed: 1, owedCents: 500 });
  });
  it('a refund after the window keeps the bounty, a dispute before payout does not', async () => {
    const a = paid({ ref: 'AAA' });
    const b = paid({ ref: 'AAA' });
    await creditReferral(a, { id: await subscriber(), firstPlan: true }, t0);
    await creditReferral(b, { id: await subscriber(), firstPlan: true }, t0);
    expect(await voidReferral(a.customerId, 'refund', later(20))).toBe(false);
    expect(await voidReferral(b.customerId, 'dispute', later(20))).toBe(true);
    expect(await partnerStats('AAA', later(21))).toMatchObject({ owed: 1, refunded: 1 });
  });
  it('marks what is owed as paid, once, at the bounty that applied when they signed up', async () => {
    await creditReferral(paid({ ref: 'BBB' }), { id: await subscriber(), firstPlan: true }, t0);
    await creditReferral(paid({ ref: 'BBB' }), { id: await subscriber(), firstPlan: true }, later(10));
    expect(await markPaidOut('BBB', later(15))).toEqual({ count: 1, cents: 700 });
    expect(await markPaidOut('BBB', later(15))).toEqual({ count: 0, cents: 0 });
    expect(await partnerStats('BBB', later(15))).toMatchObject({ paid: 2, pending: 1, owed: 0, paidOut: 1, paidOutCents: 700 });
    // Paid out is final: a late dispute does not claw it back here.
    expect(await partnerStats('BBB', later(30))).toMatchObject({ owed: 1, owedCents: 700, paidOut: 1 });
  });
  it('counts visits, checkouts and confirmed free signups', async () => {
    await noteVisit('AAA', t0);
    await noteVisit('AAA', t0);
    await noteVisit('AAA', later(1));
    await noteCheckout('AAA', t0);
    await subscriber('yes@example.com');
    await subscriber('notyet@example.com', 'pending');
    await subscriber('mine@example.com');
    await tagEmailSignup('Yes@Example.com', 'AAA');
    await tagEmailSignup('notyet@example.com', 'AAA');
    await tagEmailSignup('yes@example.com', 'BBB'); // the first partner keeps it
    expect(await partnerStats('AAA', t0)).toMatchObject({ visits: 3, checkouts: 1, emailSignups: 1 });
    expect((await partnerStats('BBB', t0)).emailSignups).toBe(0);
  });
});

describe('what Stripe is told and what it tells back', () => {
  it('reads the code and any discount code off a paid checkout', () => {
    const s = { status: 'complete', payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1', metadata: { ref: 'AAA' }, discounts: [{ coupon: 'co_1', promotion_code: 'promo_1' }, { coupon: 'co_2', promotion_code: null }] };
    expect(readSession(s)).toMatchObject({ ref: 'AAA', promoIds: ['promo_1'] });
    expect(readSession({ ...s, metadata: null, discounts: undefined })).toMatchObject({ ref: '', promoIds: [] });
  });
});

describe('the owner key', () => {
  it('opens only with the exact key, and only when one of real length is set', () => {
    process.env.PARTNER_ADMIN_KEY = 'short';
    expect(adminKeyOk('short')).toBe(false);
    process.env.PARTNER_ADMIN_KEY = 'a-long-enough-owner-key';
    expect(adminKeyOk('a-long-enough-owner-key')).toBe(true);
    expect(adminKeyOk('a-long-enough-owner-kez')).toBe(false);
    expect(adminCookieOk(`x=1; partner_admin=${adminCookieValue()}`)).toBe(true);
    expect(adminCookieOk('partner_admin=a-long-enough-owner-key')).toBe(false);
    expect(adminCookieValue()).not.toContain('owner');
    delete process.env.PARTNER_ADMIN_KEY;
    expect(adminCookieOk(`partner_admin=${adminCookieValue()}`)).toBe(false);
  });
  it('writes money plainly', () => {
    expect([500, 1250, 0].map(dollars)).toEqual(['$5', '$12.50', '$0']);
  });
});
