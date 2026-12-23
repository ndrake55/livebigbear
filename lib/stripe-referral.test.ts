import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCheckout, createPromo } from './stripe';

/** Stands in for Stripe: records what was sent and answers from a list. */
function fakeStripe(answers: (body: URLSearchParams, url: string) => { status: number; json: unknown }) {
  const sent: { url: string; body: URLSearchParams }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body?: string }) => {
    const body = new URLSearchParams(init?.body ?? '');
    sent.push({ url: String(url), body });
    const a = answers(body, String(url));
    return new Response(JSON.stringify(a.json), { status: a.status });
  });
  return sent;
}
afterEach(() => vi.unstubAllGlobals());
process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.STRIPE_PRICE_ID = 'price_x';

describe('checkout with a referral', () => {
  it('carries the code and applies the partner discount, with no code box', async () => {
    const sent = fakeStripe(() => ({ status: 200, json: { url: 'https://checkout.stripe.test/1' } }));
    expect(await createCheckout({ site: 'https://x.test', ref: 'AAA', promoId: 'promo_1' })).toBe('https://checkout.stripe.test/1');
    const b = sent[0].body;
    expect(b.get('metadata[ref]')).toBe('AAA');
    expect(b.get('subscription_data[metadata][ref]')).toBe('AAA');
    expect(b.get('discounts[0][promotion_code]')).toBe('promo_1');
    expect(b.has('allow_promotion_codes')).toBe(false);
  });
  it('shows the code box when no discount is applied', async () => {
    const sent = fakeStripe(() => ({ status: 200, json: { url: 'u' } }));
    await createCheckout({ site: 'https://x.test' });
    expect(sent[0].body.get('allow_promotion_codes')).toBe('true');
    expect(sent[0].body.has('metadata[ref]')).toBe(false);
    expect(sent[0].body.has('discounts[0][promotion_code]')).toBe(false);
  });
  it('still reaches checkout, and keeps the credit, when Stripe refuses the discount', async () => {
    const sent = fakeStripe((body) => (body.has('discounts[0][promotion_code]') ? { status: 400, json: { error: { message: 'This promotion code is inactive.' } } } : { status: 200, json: { url: 'ok' } }));
    expect(await createCheckout({ site: 'https://x.test', ref: 'AAA', promoId: 'promo_dead' })).toBe('ok');
    const last = sent[sent.length - 1].body;
    expect(last.get('allow_promotion_codes')).toBe('true');
    expect(last.get('metadata[ref]')).toBe('AAA');
  });
  it('does not hide an unrelated Stripe error', async () => {
    fakeStripe(() => ({ status: 400, json: { error: { message: 'No such price' } } }));
    await expect(createCheckout({ site: 'https://x.test', ref: 'AAA', promoId: 'promo_1' })).rejects.toThrow(/No such price/);
  });
});

describe('creating a discount code', () => {
  it('makes a first-year-only amount off and a code with the same word', async () => {
    const sent = fakeStripe((_b, url) => ({ status: 200, json: { id: url.endsWith('/coupons') ? 'co_1' : 'promo_9' } }));
    expect(await createPromo('SNOWREPORT', 400, 'Big Bear Snow Report')).toBe('promo_9');
    expect(Object.fromEntries(sent[0].body)).toMatchObject({ amount_off: '400', currency: 'usd', duration: 'once' });
    expect(Object.fromEntries(sent[1].body)).toMatchObject({ 'promotion[type]': 'coupon', 'promotion[coupon]': 'co_1', code: 'SNOWREPORT' });
  });
});
