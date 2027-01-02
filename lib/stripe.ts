import { createHmac, timingSafeEqual } from 'node:crypto';

const key = () => process.env.STRIPE_SECRET_KEY ?? '';
export const isStripeConfigured = () => Boolean(key() && process.env.STRIPE_PRICE_ID && process.env.STRIPE_WEBHOOK_SECRET);

/**
 * The Stripe API version this code was written against. Sending it with every request means a
 * later change on Stripe's side cannot alter the answers until this line is updated on purpose.
 */
export const STRIPE_API_VERSION = '2026-10-28.endive';

async function stripe(method: 'GET' | 'POST' | 'DELETE', path: string, params?: Record<string, string>, pinned = true): Promise<any> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key()}`,
      ...(pinned ? { 'Stripe-Version': STRIPE_API_VERSION } : {}),
      ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: params ? new URLSearchParams(params) : undefined,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (res.ok) return json;
  const message = String(json?.error?.message ?? '');
  // If Stripe does not accept the pinned version, fall back to the account's own default
  // rather than failing every request.
  if (pinned && /api version/i.test(message)) return stripe(method, path, params, false);
  throw new Error(`Stripe answered ${res.status}: ${message.slice(0, 200)}`);
}

/** Starts Stripe's own checkout page for the yearly text plan and returns its address. */
export async function createCheckout(opts: { site: string; subscriberId?: string; email?: string; ref?: string; promoId?: string }): Promise<string> {
  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': process.env.STRIPE_PRICE_ID ?? '',
    'line_items[0][quantity]': '1',
    success_url: `${opts.site}/api/text/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${opts.site}/alerts`,
    // A label for this checkout flow, so it can be told apart in Stripe's dashboard later.
    integration_identifier: 'lbb_text_plan_qkzvwmtr',
    'phone_number_collection[enabled]': 'true',
    'custom_text[submit][message]':
      'By subscribing you agree to receive recurring road and weather alert texts from Live Big Bear at the mobile number above. Message frequency varies. Message and data rates may apply. Reply STOP to cancel, HELP for help. Renews yearly until canceled. Terms: livebigbear.com/terms Privacy: livebigbear.com/privacy',
  };
  // A referral: the partner's code rides along so the paid checkout can be credited to them.
  if (opts.ref) {
    params['metadata[ref]'] = opts.ref;
    params['subscription_data[metadata][ref]'] = opts.ref;
  }
  // Stripe takes either a discount applied here or a box for the customer to type one, not both.
  if (opts.promoId) params['discounts[0][promotion_code]'] = opts.promoId;
  else params.allow_promotion_codes = 'true';
  if (opts.subscriberId) params.client_reference_id = opts.subscriberId;
  if (opts.email) params.customer_email = opts.email;
  let session: any;
  try {
    session = await stripe('POST', '/checkout/sessions', params);
  } catch (e) {
    // The label and the discount are optional. If Stripe rejects either, the checkout must still work.
    const message = e instanceof Error ? e.message : '';
    const label = message.includes('integration_identifier');
    const discount = Boolean(opts.promoId) && /promotion|discount|coupon/i.test(message);
    if (!label && !discount) throw e;
    if (label) delete params.integration_identifier;
    if (discount) {
      delete params['discounts[0][promotion_code]'];
      params.allow_promotion_codes = 'true';
    }
    session = await stripe('POST', '/checkout/sessions', params);
  }
  return String(session.url);
}

export interface PaidSession {
  customerId: string;
  subscriptionId: string;
  email: string;
  phone: string;
  subscriberId: string;
  /** When the checkout was started, in seconds since 1970. */
  created: number;
  /** The referral code the checkout carried, if any. Not yet checked against the partner list. */
  ref: string;
  /** Stripe ids of discount codes used on this checkout. */
  promoIds: string[];
  /** The product tag on the checkout. Empty or absent for the consumer text plan; set for a host purchase. */
  product?: string;
}

/** Reads a finished checkout. Returns null unless it was completed and paid. */
export function readSession(s: any): PaidSession | null {
  if (!s || s.status !== 'complete' || (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required')) return null;
  const customerId = typeof s.customer === 'string' ? s.customer : String(s.customer?.id ?? '');
  const subscriptionId = typeof s.subscription === 'string' ? s.subscription : String(s.subscription?.id ?? '');
  if (!customerId || !subscriptionId) return null;
  return {
    customerId,
    subscriptionId,
    email: String(s.customer_details?.email ?? s.customer_email ?? '').trim().toLowerCase(),
    phone: String(s.customer_details?.phone ?? ''),
    subscriberId: /^\d{1,18}$/.test(String(s.client_reference_id ?? '')) ? String(s.client_reference_id) : '',
    created: Number(s.created) || 0,
    ref: String(s.metadata?.ref ?? '').slice(0, 20),
    product: String(s.metadata?.product ?? '').slice(0, 40),
    promoIds: (Array.isArray(s.discounts) ? s.discounts : [])
      .map((d: any) => (typeof d?.promotion_code === 'string' ? d.promotion_code : String(d?.promotion_code?.id ?? '')))
      .filter(Boolean),
  };
}

export const fetchSession = async (id: string): Promise<PaidSession | null> =>
  /^cs_[A-Za-z0-9_]{10,200}$/.test(id) ? readSession(await stripe('GET', `/checkout/sessions/${id}`)) : null;

/**
 * Creates a discount at Stripe: an amount off the first year only, and a code customers can type.
 * Returns the code's Stripe id (starts promo_).
 */
export async function createPromo(code: string, amountOffCents: number, partnerName: string): Promise<string> {
  const coupon = await stripe('POST', '/coupons', { amount_off: String(amountOffCents), currency: 'usd', duration: 'once', name: `${partnerName} referral`.slice(0, 40) });
  const promo = await stripe('POST', '/promotion_codes', { 'promotion[type]': 'coupon', 'promotion[coupon]': String(coupon.id), code, 'metadata[partner]': code });
  return String(promo.id);
}

/**
 * Does this discount code exist at Stripe, in the mode the current key is for? A code made with
 * test keys is unknown once the site uses live keys, and the other way round.
 */
export async function promoWorks(promoId: string): Promise<boolean> {
  if (!promoId) return false;
  try {
    const promo = await stripe('GET', `/promotion_codes/${encodeURIComponent(promoId)}`);
    return promo?.active === true;
  } catch {
    return false;
  }
}

/** The Stripe id of an active discount code with this word, or '' when there is none. */
export async function findPromo(code: string): Promise<string> {
  const found = await stripe('GET', `/promotion_codes?code=${encodeURIComponent(code)}&active=true&limit=1`);
  return String(found?.data?.[0]?.id ?? '');
}

/** Switches a discount code on or off at Stripe. */
export async function setPromoActive(promoId: string, active: boolean): Promise<void> {
  await stripe('POST', `/promotion_codes/${encodeURIComponent(promoId)}`, { active: String(active) });
}

/** Stripe's page where a customer updates their card or cancels. */
export async function createPortal(customerId: string, returnUrl: string): Promise<string> {
  const session = await stripe('POST', '/billing_portal/sessions', { customer: customerId, return_url: returnUrl });
  return String(session.url);
}

/** Checks Stripe's signature on a notification: "t=timestamp,v1=signature" over "timestamp.body". */
export function validStripeSignature(body: string, header: string | null, secret = process.env.STRIPE_WEBHOOK_SECRET ?? '', now = Date.now()): boolean {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${parts.t}.${body}`).digest('hex');
  // A header can carry several v1 signatures while a secret is being rotated.
  return header
    .split(',')
    .filter((p) => p.startsWith('v1='))
    .some((p) => {
      const a = Buffer.from(p.slice(3));
      const b = Buffer.from(expected);
      return a.length === b.length && timingSafeEqual(a, b);
    });
}

/** For the status page: asks Stripe about the configured price and says, in plain words, whether it will work. */
export async function checkPrice(): Promise<{ ok: boolean; summary: string }> {
  const id = process.env.STRIPE_PRICE_ID ?? '';
  if (!key() || !id) return { ok: false, summary: 'Not set up yet.' };
  if (!id.startsWith('price_')) {
    return { ok: false, summary: `STRIPE_PRICE_ID should start with "price_" but starts with "${id.slice(0, 5)}". Open the product in Stripe and copy the ID shown beside its price, not the product ID.` };
  }
  try {
    const p = await stripe('GET', `/prices/${encodeURIComponent(id)}`);
    const amount = `$${(Number(p.unit_amount ?? 0) / 100).toFixed(2)}`;
    const mode = p.livemode ? 'live mode' : 'sandbox (test cards only)';
    if (!p.active) return { ok: false, summary: `The price is archived in Stripe (${mode}).` };
    if (p.type !== 'recurring') return { ok: false, summary: `The price is ${amount} one time, but the plan needs a recurring yearly price (${mode}).` };
    return { ok: true, summary: `Price found: ${amount} every ${p.recurring?.interval_count > 1 ? `${p.recurring.interval_count} ` : ''}${p.recurring?.interval ?? '?'}, ${mode}.` };
  } catch (e) {
    return { ok: false, summary: e instanceof Error ? e.message : 'Could not reach Stripe.' };
  }
}

/**
 * The customer a charge belongs to. Dispute and fraud notices name only the charge, so the
 * customer is looked up at Stripe. Needs "Charges: Read" on a restricted key.
 */
export async function chargeCustomer(chargeId: string): Promise<string> {
  if (!/^(ch|py)_[A-Za-z0-9]{6,200}$/.test(chargeId)) return '';
  const c = await stripe('GET', `/charges/${chargeId}`);
  return typeof c.customer === 'string' ? c.customer : String(c.customer?.id ?? '');
}

/** Ends a subscription at once so it never renews. Needs "Subscriptions: Write" on a restricted key. */
export async function cancelSubscription(subscriptionId: string): Promise<void> {
  if (!/^sub_[A-Za-z0-9]{6,200}$/.test(subscriptionId)) return;
  await stripe('DELETE', `/subscriptions/${subscriptionId}`);
}

// ───────────────────────── Cabin hosts (a separate product) ─────────────────────────

/**
 * Starts Stripe's checkout for a cabin host. Kept apart from the text plan's checkout on purpose:
 * it never carries a partner's referral code, never offers a discount box (partner codes are for
 * the text plan), and tags everything it creates so the two webhooks can tell the products apart.
 */
export async function createHostCheckout(opts: {
  site: string;
  priceId: string;
  /** True for the yearly plan (a subscription). False for a season pass (one payment). */
  yearly: boolean;
  /** Free days before the first yearly charge. 0 for none. */
  trialDays: number;
  /** What the size includes, in the site's own words, shown above the pay button. */
  includes: string;
  email: string;
  /** An existing Stripe customer, when a host buys again. */
  customerId?: string;
  /** A percent-off coupon for a host referred by a partner. Never a code the buyer types. */
  couponId?: string;
  metadata: Record<string, string>;
}): Promise<string> {
  const params: Record<string, string> = {
    mode: opts.yearly ? 'subscription' : 'payment',
    'line_items[0][price]': opts.priceId,
    'line_items[0][quantity]': '1',
    success_url: `${opts.site}/api/hosts/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${opts.site}/hosts#start`,
    'custom_text[submit][message]': opts.yearly
      ? `Guest road alerts for cabin hosts. ${opts.includes}${opts.trialDays > 0 ? ` Free for ${opts.trialDays} days, then billed once a year.` : ' Billed once a year.'} Renews yearly until canceled. Cancel any time from your host page. Terms: livebigbear.com/terms`
      : `Guest road alerts for cabin hosts. ${opts.includes} One payment for this season. It does not renew. Terms: livebigbear.com/terms`,
  };
  const under = opts.yearly ? 'subscription_data' : 'payment_intent_data';
  for (const [k, v] of Object.entries(opts.metadata)) {
    params[`metadata[${k}]`] = v;
    params[`${under}[metadata][${k}]`] = v;
  }
  if (opts.yearly && opts.trialDays > 0) {
    params['subscription_data[trial_period_days]'] = String(opts.trialDays);
    // A card is asked for up front, and a trial that somehow has none ends instead of running on.
    params.payment_method_collection = 'always';
    params['subscription_data[trial_settings][end_behavior][missing_payment_method]'] = 'cancel';
  }
  if (opts.couponId) params['discounts[0][coupon]'] = opts.couponId;
  if (opts.customerId) params.customer = opts.customerId;
  else {
    params.customer_email = opts.email;
    // A season pass is one payment. Ask Stripe to keep a customer for it so refunds can be matched.
    if (!opts.yearly) params.customer_creation = 'always';
  }
  const session = await stripe('POST', '/checkout/sessions', params);
  return String(session.url);
}

/** A checkout exactly as Stripe describes it, for the host code to read. Null for a malformed id. */
export const fetchRawSession = async (id: string): Promise<any | null> => (/^cs_[A-Za-z0-9_]{10,200}$/.test(id) ? stripe('GET', `/checkout/sessions/${id}`) : null);

/** A subscription exactly as Stripe describes it. Null for a malformed id. */
export const fetchSubscription = async (id: string): Promise<any | null> => (/^sub_[A-Za-z0-9]{6,200}$/.test(id) ? stripe('GET', `/subscriptions/${id}`) : null);

/** For the status page: does this price exist, and is it the kind (yearly or one payment) it should be? */
export async function checkHostPrice(id: string, yearly: boolean, cents: number): Promise<{ ok: boolean; summary: string }> {
  if (!key() || !id) return { ok: false, summary: 'not set' };
  if (!id.startsWith('price_')) return { ok: false, summary: 'should start with "price_"' };
  try {
    const p = await stripe('GET', `/prices/${encodeURIComponent(id)}`);
    const amount = `$${(Number(p.unit_amount ?? 0) / 100).toFixed(2)}`;
    if (!p.active) return { ok: false, summary: 'archived in Stripe' };
    if (yearly && (p.type !== 'recurring' || p.recurring?.interval !== 'year')) return { ok: false, summary: `${amount}, but it must repeat every year` };
    if (!yearly && p.type !== 'one_time') return { ok: false, summary: `${amount}, but it must be a one-time price` };
    if (Number(p.unit_amount) !== cents) return { ok: false, summary: `${amount} at Stripe, but the hosts page says $${(cents / 100).toFixed(2)}` };
    return { ok: true, summary: `${amount}${p.livemode ? '' : ' (sandbox)'}` };
  } catch (e) {
    return { ok: false, summary: e instanceof Error ? e.message.slice(0, 80) : 'could not reach Stripe' };
  }
}

/** Ends a host's free trial now, which charges the card and starts the paid year. */
export async function endTrialNow(subscriptionId: string): Promise<void> {
  if (!/^sub_[A-Za-z0-9]{6,200}$/.test(subscriptionId)) throw new Error('No subscription to start.');
  await stripe('POST', `/subscriptions/${subscriptionId}`, { trial_end: 'now' });
}

/**
 * The coupon that takes a percentage off a referred host's first payment. One coupon per
 * percentage, made the first time it is needed. It lasts one month, which covers a season pass
 * (one payment) and a yearly plan's first charge after the 7-day trial, and nothing after that.
 */
export async function ensureHostCoupon(pct: number): Promise<string> {
  if (!Number.isInteger(pct) || pct < 1 || pct > 100) throw new Error('The discount must be a whole percentage.');
  const id = `host-first-${pct}`;
  try {
    const found = await stripe('GET', `/coupons/${id}`);
    if (found?.id === id && found.valid !== false) return id;
  } catch {
    // Not there yet: make it below.
  }
  await stripe('POST', '/coupons', { id, percent_off: String(pct), duration: 'repeating', duration_in_months: '1', name: `${pct}% off your first payment` });
  return id;
}

/**
 * Checkout for a partner buying prepaid host plans to give away. One payment for the whole lot,
 * with the amount worked out by us (no Stripe price is needed). Tagged as a host product so the
 * text plan's webhook leaves it alone, and as a gift so no host account is made from it.
 */
export async function createGiftCheckout(opts: { site: string; cents: number; label: string; metadata: Record<string, string> }): Promise<string> {
  const params: Record<string, string> = {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(opts.cents),
    'line_items[0][price_data][product_data][name]': opts.label,
    customer_creation: 'always',
    success_url: `${opts.site}/api/partners/gift-return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${opts.site}/partner-program`,
    'custom_text[submit][message]': 'Prepaid guest road alerts to give to cabin owners. One payment. Each gift link can be used once. Terms: livebigbear.com/partner-terms',
  };
  for (const [k, v] of Object.entries(opts.metadata)) {
    params[`metadata[${k}]`] = v;
    params[`payment_intent_data[metadata][${k}]`] = v;
  }
  const session = await stripe('POST', '/checkout/sessions', params);
  return String(session.url);
}
