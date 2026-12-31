import { getSql } from './db';
import { isDisposable, normalizeEmail } from './email-check';
import { cleanHostName, cleanHostNote, DEFAULT_HOST_COLOR, HOST_COLORS, HOST_TRIAL_DAYS, type HostPass, type HostTier, passesOnSale, slugFor } from './host-rules';
import { ensureHostTables, freeSlug, HOST_COMMUNITIES, type Host, hostByEmail, hostById, hostsOn, type HostStatus, isHostProduct, passEnd, toHost, HOST_PRODUCT } from './hosts';
import { isMailConfigured } from './mailer';
import { signLink, verifyLink } from './tokens';

/**
 * Host signup, payment and login (step 3 of the hosts build, Dec 27, 2026).
 *
 * A host types a name and an email, clicks the link we email them, and pays at Stripe. The
 * account and its guest page are made the moment Stripe says the checkout is complete: by the
 * webhook, and by the page Stripe sends the host back to, whichever gets there first. Both run
 * the same code and it is safe to run twice.
 *
 * Nothing here reads or writes the text plan's tables, and no host checkout carries a partner's code.
 */

// ───────────────────────── Settings ─────────────────────────

/** The Vercel setting that holds each Stripe price id. Six prices: two tiers, three passes. */
export const HOST_PRICE_ENV: Record<HostTier, Record<HostPass, string>> = {
  solo: { winter: 'HOST_PRICE_SOLO_WINTER', summer: 'HOST_PRICE_SOLO_SUMMER', yearly: 'HOST_PRICE_SOLO_YEARLY' },
  agency: { winter: 'HOST_PRICE_AGENCY_WINTER', summer: 'HOST_PRICE_AGENCY_SUMMER', yearly: 'HOST_PRICE_AGENCY_YEARLY' },
};
export const HOST_TIERS: HostTier[] = ['solo', 'agency'];
export const hostPriceId = (tier: HostTier, pass: HostPass) => (process.env[HOST_PRICE_ENV[tier][pass]] ?? '').trim();
/** The signing secret of the webhook that points at /api/hosts/stripe. Not the text plan's. */
export const hostWebhookSecret = () => (process.env.HOST_STRIPE_WEBHOOK_SECRET ?? '').trim();

/** Which tier and pass a Stripe price id stands for, or null when it is not one of the six. */
export function tierPassForPrice(priceId: string): { tier: HostTier; pass: HostPass } | null {
  if (!priceId) return null;
  for (const tier of HOST_TIERS) for (const pass of ['winter', 'summer', 'yearly'] as HostPass[]) if (hostPriceId(tier, pass) === priceId) return { tier, pass };
  return null;
}

/** The settings still missing before a host can sign up today. Empty when everything is in place. */
export function hostBillingMissing(now: Date): string[] {
  const missing: string[] = [];
  if (!process.env.STRIPE_SECRET_KEY) missing.push('STRIPE_SECRET_KEY');
  if (!hostWebhookSecret()) missing.push('HOST_STRIPE_WEBHOOK_SECRET');
  for (const tier of HOST_TIERS) for (const pass of passesOnSale(now)) if (!hostPriceId(tier, pass)) missing.push(HOST_PRICE_ENV[tier][pass]);
  if (!isMailConfigured()) missing.push('email (Amazon SES)');
  return missing;
}
export const hostSignupOpen = (now: Date) => hostsOn() && hostBillingMissing(now).length === 0;

/** Where "a new host signed up" is sent. Falls back to the inbox that already gets replies. */
export const hostNotifyEmail = () => (process.env.HOST_NOTIFY_EMAIL ?? process.env.EMAIL_REPLY_TO ?? '').trim();

// ───────────────────────── Signup ─────────────────────────

export interface HostSignup {
  id: string;
  email: string;
  name: string;
  tier: HostTier;
  pass: HostPass;
  color: string;
  createdAt: Date;
  used: boolean;
  /** The partner code this signup came with. Empty for none. */
  ref: string;
  /** The prepaid gift this signup redeems. Empty for none: then it is paid for at Stripe. */
  giftId: string;
  /** The free promotion this signup claims a spot in. Empty for none. */
  promoId: string;
}

const toSignup = (r: Record<string, any>): HostSignup => ({
  id: String(r.id),
  email: String(r.email),
  name: String(r.display_name),
  tier: r.tier === 'agency' ? 'agency' : 'solo',
  pass: r.pass === 'summer' ? 'summer' : r.pass === 'yearly' ? 'yearly' : 'winter',
  color: String(r.brand_color || DEFAULT_HOST_COLOR),
  createdAt: new Date(r.created_at),
  used: Boolean(r.used_at),
  ref: String(r.ref ?? ''),
  giftId: r.gift_id ? String(r.gift_id) : '',
  promoId: r.promo_id ? String(r.promo_id) : '',
});

export async function signupById(id: unknown): Promise<HostSignup | null> {
  if (!/^\d{1,18}$/.test(String(id))) return null;
  await ensureHostTables();
  const rows = await getSql()`SELECT * FROM host_signups WHERE id = ${String(id)}::bigint`;
  return rows[0] ? toSignup(rows[0]) : null;
}

export type SignupStart =
  /** A new signup: email them the link that leads to payment. */
  | { ok: true; kind: 'confirm'; signup: HostSignup }
  /** This email already has a host account: email them a login link instead. The page says the same thing either way. */
  | { ok: true; kind: 'login'; host: Host }
  | { ok: false; problem: string };

/** The first step of signup. Checks what was typed and holds it until the email link is clicked. */
export async function startHostSignup(input: { name: unknown; email: unknown; tier: unknown; pass: unknown; color: unknown; ref?: string | null; gift?: { id: string; tier: HostTier; pass: HostPass }; promo?: { id: string; tier: HostTier; pass: HostPass } }, now = new Date()): Promise<SignupStart> {
  const named = cleanHostName(input.name);
  if (!named.ok) return named;
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, problem: 'Enter a valid email address.' };
  if (isDisposable(email)) return { ok: false, problem: 'Please use an email address you keep, not a temporary one.' };
  // A gift is already paid for, so its size and plan come from the gift, whatever is on sale today.
  // A free promo spot works the same way: its size and plan come from the promotion.
  const fixed = input.gift ?? input.promo;
  const tier: HostTier = fixed ? fixed.tier : input.tier === 'agency' ? 'agency' : 'solo';
  const pass = fixed ? fixed.pass : passesOnSale(now).find((p) => p === input.pass);
  if (!pass) return { ok: false, problem: 'Choose one of the plans shown on the page.' };
  if (!slugFor(named.name)) return { ok: false, problem: 'That name cannot be turned into a page address. Try a longer or different name.' };
  const color = typeof input.color === 'string' && HOST_COLORS[input.color] ? input.color : DEFAULT_HOST_COLOR;
  const existing = await hostByEmail(email);
  if (existing) return { ok: true, kind: 'login', host: existing };
  const rows = await getSql()`
    INSERT INTO host_signups (email, display_name, tier, pass, brand_color, created_at, ref, gift_id, promo_id)
    VALUES (${email}, ${named.name}, ${tier}, ${pass}, ${color}, ${now.toISOString()}::timestamptz, ${input.ref || null}, ${input.gift ? input.gift.id : null}::bigint, ${input.promo && !input.gift ? input.promo.id : null}::bigint)
    RETURNING *`;
  return { ok: true, kind: 'confirm', signup: toSignup(rows[0]) };
}

// ───────────────────────── Links and the login cookie ─────────────────────────

export const HOST_CONFIRM_TTL = 48 * 3600;
export const HOST_LOGIN_TTL = 30 * 60;
export const HOST_SESSION_DAYS = 30;
export const HOST_COOKIE = 'host_session';

export const confirmToken = (signupId: string, now = Date.now()) => signLink('host-confirm', signupId, HOST_CONFIRM_TTL, now);
export const loginToken = (hostId: string, now = Date.now()) => signLink('host-login', hostId, HOST_LOGIN_TTL, now);

/** Keeps a host signed in on this browser for 30 days. Scripts on the page cannot read it. */
export const hostSessionCookie = (hostId: string, now = Date.now()) =>
  `${HOST_COOKIE}=${signLink('host-session', hostId, HOST_SESSION_DAYS * 86_400, now)}; Max-Age=${HOST_SESSION_DAYS * 86_400}; Path=/; HttpOnly; SameSite=Lax; Secure`;
export const clearHostCookie = () => `${HOST_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure`;

/** The signed-in host, from the request's Cookie header. Null when not signed in. */
export async function hostFromCookies(header: string | null | undefined, now = Date.now()): Promise<Host | null> {
  const found = String(header ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${HOST_COOKIE}=`));
  if (!found) return null;
  let id: string | null = null;
  try {
    id = verifyLink('host-session', found.slice(HOST_COOKIE.length + 1), now);
  } catch {
    return null;
  }
  if (!id) return null;
  const host = await hostById(id);
  // Signed in before the owner changed this account's sign-in email: no longer in.
  if (host?.sessionsAfter) {
    const expires = Number(found.slice(HOST_COOKIE.length + 1).split('.')[1]);
    const issued = (expires - HOST_SESSION_DAYS * 86_400) * 1000;
    if (!(issued >= host.sessionsAfter.getTime())) return null;
  }
  return host;
}

// ───────────────────────── What Stripe tells us ─────────────────────────

const idOf = (v: any) => (typeof v === 'string' ? v : String(v?.id ?? ''));
const at = (seconds: unknown) => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000) : null);

export interface SubInfo {
  id: string;
  customerId: string;
  status: HostStatus;
  trialEnd: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  priceId: string;
}

/** Stripe has more states than we need: anything that is not running, on trial or behind on a payment counts as ended. */
export const statusFor = (stripeStatus: string): HostStatus => (stripeStatus === 'trialing' ? 'trialing' : stripeStatus === 'active' ? 'active' : stripeStatus === 'past_due' ? 'past_due' : 'canceled');

export function readSubscription(sub: any): SubInfo | null {
  const id = idOf(sub);
  if (!id.startsWith('sub_')) return null;
  const item = sub?.items?.data?.[0];
  return {
    id,
    customerId: idOf(sub.customer),
    status: statusFor(String(sub.status ?? '')),
    trialEnd: at(sub.trial_end),
    // Newer Stripe versions keep the period on the item; older ones on the subscription.
    periodEnd: at(item?.current_period_end ?? sub.current_period_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end === true,
    priceId: idOf(item?.price),
  };
}

const GRACE_DAYS = 7;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * Writes what a purchase or a subscription change means onto a host's row. A host the owner has
 * switched off stays off: the new state is remembered and applies when they are switched back on.
 */
async function writeBilling(
  hostId: string,
  b: { tier?: HostTier; pass?: HostPass; status: HostStatus; customer?: string; subscription?: string | null; trialEnd: Date | null; periodEnd: Date | null; cancelAtPeriodEnd: boolean; accessUntil: Date | null },
  now: Date,
): Promise<Host | null> {
  const grace = b.status === 'past_due' ? new Date(now.getTime() + GRACE_DAYS * 86_400_000).toISOString() : null;
  const rows = await getSql()`
    UPDATE host_accounts SET
      tier = coalesce(${b.tier ?? null}, tier),
      pass = coalesce(${b.pass ?? null}, pass),
      status = CASE WHEN status = 'suspended' THEN status ELSE ${b.status} END,
      status_before = CASE WHEN status = 'suspended' THEN ${b.status} ELSE NULL END,
      stripe_customer = coalesce(${b.customer ?? null}, stripe_customer),
      stripe_subscription = CASE WHEN ${b.subscription === undefined} THEN stripe_subscription ELSE ${b.subscription ?? null} END,
      trial_end = ${iso(b.trialEnd)}::timestamptz,
      current_period_end = ${iso(b.periodEnd)}::timestamptz,
      cancel_at_period_end = ${b.cancelAtPeriodEnd},
      access_until = ${iso(b.accessUntil)}::timestamptz,
      grace_until = CASE WHEN ${b.status} = 'past_due' THEN coalesce(grace_until, ${grace}::timestamptz) ELSE NULL END,
      updated_at = ${now.toISOString()}::timestamptz
    WHERE id = ${hostId}::bigint
    RETURNING *`;
  return rows[0] ? toHost(rows[0]) : null;
}

export interface Activated {
  host: Host;
  /** True the first time this signup turns into an account. The welcome emails go out on this. */
  isNew: boolean;
}

/**
 * A finished host checkout becomes a host account with a live guest page. Returns null when the
 * checkout is not a host's, or is not actually complete and paid. Safe to call twice for the same
 * checkout: the second call changes nothing and reports isNew false.
 */
export async function activateHostCheckout(session: any, getSub: (id: string) => Promise<any>, now = new Date()): Promise<Activated | null> {
  if (!isHostProduct(session) || session.status !== 'complete') return null;
  // A partner buying gifts is not a host signing up. That purchase is handled in lib/host-gifts.ts.
  if (session.metadata?.gift) return null;
  const yearly = session.mode === 'subscription';
  // A trial has nothing to pay yet. A season pass must be paid.
  const paid = session.payment_status === 'paid' || (yearly && session.payment_status === 'no_payment_required');
  if (!paid) return null;
  const meta = session.metadata ?? {};
  const tier: HostTier = meta.tier === 'agency' ? 'agency' : 'solo';
  const pass: HostPass | null = meta.pass === 'winter' || meta.pass === 'summer' || meta.pass === 'yearly' ? meta.pass : null;
  const customer = idOf(session.customer);
  if (!pass || !customer || yearly !== (pass === 'yearly')) return null;

  let sub: SubInfo | null = null;
  if (yearly) {
    sub = readSubscription(await getSub(idOf(session.subscription)));
    if (!sub) throw new Error('The checkout has no subscription to read.');
  }
  const started = at(session.created) ?? now;
  const billing = {
    tier,
    pass,
    status: sub ? sub.status : ('active' as HostStatus),
    customer,
    subscription: sub ? sub.id : null,
    trialEnd: sub?.trialEnd ?? null,
    periodEnd: sub?.periodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    // A yearly plan lasts as long as Stripe says it is running. A pass ends on its season's last day.
    accessUntil: sub ? (sub.status === 'canceled' ? now : null) : passEnd(pass, started),
  };

  await ensureHostTables();
  const sql = getSql();

  // An existing host buying again from their host page.
  if (/^\d{1,18}$/.test(String(meta.host ?? ''))) {
    const host = await writeBilling(String(meta.host), billing, now);
    return host ? { host, isNew: false } : null;
  }

  const signup = await signupById(meta.signup);
  if (!signup) throw new Error('The checkout does not name a signup we know.');
  let host = await hostByEmail(signup.email);
  if (!host) {
    const slug = await freeSlug(signup.name);
    if (!slug) throw new Error('No page address could be made for this host name.');
    // Two notices can arrive together. The second insert does nothing and the row is read back.
    await sql`
      INSERT INTO host_accounts (email, display_name, slug, brand_color, tier, pass, status, source)
      VALUES (${signup.email}, ${signup.name}, ${slug}, ${signup.color}, ${tier}, ${pass}, 'canceled', 'signup')
      ON CONFLICT (email) DO NOTHING`;
    host = await hostByEmail(signup.email);
    if (!host) throw new Error('The host account could not be created.');
  }
  const written = await writeBilling(host.id, billing, now);
  if (!written) throw new Error('The host account could not be updated.');
  // Whoever marks the signup as used first sends the welcome emails. Everyone after does not.
  const claimed = await sql`UPDATE host_signups SET used_at = ${now.toISOString()}::timestamptz WHERE id = ${signup.id}::bigint AND used_at IS NULL RETURNING id`;
  return { host: written, isNew: claimed.length > 0 };
}

/** A yearly plan renewed, failed a payment, changed tier or ended. False when it is not a host's. */
export async function applyHostSubscription(sub: any, ended: boolean, now = new Date()): Promise<boolean> {
  const info = readSubscription(sub);
  if (!info) return false;
  await ensureHostTables();
  const rows = await getSql()`SELECT id FROM host_accounts WHERE stripe_subscription = ${info.id}`;
  if (!rows[0]) return false;
  const status: HostStatus = ended ? 'canceled' : info.status;
  // A tier switched in Stripe's billing page shows up as a different price.
  const switched = tierPassForPrice(info.priceId);
  await writeBilling(
    String(rows[0].id),
    {
      tier: switched?.pass === 'yearly' ? switched.tier : undefined,
      status,
      trialEnd: info.trialEnd,
      periodEnd: info.periodEnd,
      cancelAtPeriodEnd: info.cancelAtPeriodEnd,
      accessUntil: status === 'canceled' ? now : null,
    },
    now,
  );
  return true;
}

/** A full refund or a dispute: the host's page goes back to the neutral one. Returns the subscription to cancel, if any. */
export async function endHostForCustomer(customerId: string, now = new Date()): Promise<{ found: boolean; subscription: string }> {
  if (!customerId) return { found: false, subscription: '' };
  await ensureHostTables();
  const rows = await getSql()`SELECT id, stripe_subscription FROM host_accounts WHERE stripe_customer = ${customerId}`;
  if (!rows[0]) return { found: false, subscription: '' };
  await writeBilling(String(rows[0].id), { status: 'canceled', trialEnd: null, periodEnd: null, cancelAtPeriodEnd: false, accessUntil: now }, now);
  return { found: true, subscription: String(rows[0].stripe_subscription ?? '') };
}

/**
 * Marks a Stripe notice as being handled. Returns false when it has already been handled, so a
 * notice Stripe sends twice does its work once. A notice that failed part-way is tried again.
 */
export async function beginHostEvent(eventId: string, type: string): Promise<boolean> {
  if (!eventId) return true;
  await ensureHostTables();
  const sql = getSql();
  const fresh = await sql`INSERT INTO host_stripe_events (event_id, type) VALUES (${eventId}, ${type.slice(0, 80)}) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
  if (fresh.length > 0) return true;
  const seen = await sql`SELECT done FROM host_stripe_events WHERE event_id = ${eventId}`;
  return seen[0]?.done !== true;
}
export async function finishHostEvent(eventId: string): Promise<void> {
  if (eventId) await getSql()`UPDATE host_stripe_events SET done = true WHERE event_id = ${eventId}`;
}

/** Saves the settings a host can change. The page address is not one of them. */
export async function saveHostSettings(hostId: string, input: { name: unknown; note: unknown; color: unknown; community: unknown }): Promise<{ ok: true } | { ok: false; problem: string }> {
  const named = cleanHostName(input.name);
  if (!named.ok) return named;
  const noted = cleanHostNote(input.note);
  if (!noted.ok) return noted;
  const color = typeof input.color === 'string' && HOST_COLORS[input.color] ? input.color : DEFAULT_HOST_COLOR;
  const community = HOST_COMMUNITIES.includes(String(input.community)) ? String(input.community) : 'Big Bear Lake';
  await getSql()`UPDATE host_accounts SET display_name = ${named.name}, welcome_note = ${noted.note}, brand_color = ${color}, community = ${community}, updated_at = now() WHERE id = ${hostId}::bigint`;
  return { ok: true };
}

/** The tag and ids every host checkout carries. Never a partner's referral code. */
export const hostCheckoutMeta = (who: { signup: string } | { host: string }, tier: HostTier, pass: HostPass): Record<string, string> => ({ product: HOST_PRODUCT, tier, pass, ...who });
export const hostTrialDays = (pass: HostPass, firstTime: boolean) => (pass === 'yearly' && firstTime ? HOST_TRIAL_DAYS : 0);
