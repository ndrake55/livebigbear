import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { startHostSignup } from './host-billing';
import { hostPromoConfirmMail } from './host-mail';
import { createPromo, listPromos, PROMO_SPOTS_MAX, promoById, promoByToken, promoClaimers, promoOpen, promoToken, redeemPromo, resetPromoTablesForTests, setPromoOff, setPromoSpots } from './host-promos';
import { createHost, hostLive, listHosts, resetHostTablesForTests } from './hosts';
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
  resetPromoTablesForTests();
  resetEmailTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_promos', 'host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage', 'email_subscribers', 'email_rate']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});

const NOW = new Date('2026-12-31T07:00:00Z');
async function promo(spots = 2, pass: 'winter' | 'yearly' = 'winter', tier: 'solo' | 'agency' = 'solo') {
  const made = await createPromo({ name: 'Facebook giveaway', tier, pass, spots }, NOW);
  if (!made.ok) throw new Error(made.problem);
  return made.promo;
}
async function signup(p: { id: string; tier: 'solo' | 'agency'; pass: 'winter' | 'summer' | 'yearly' }, email: string, name: string) {
  // The form's own tier and pass are ignored: the promotion decides.
  const s = await startHostSignup({ name, email, tier: 'agency', pass: 'yearly', color: 'lake', promo: p }, NOW);
  if (!s.ok || s.kind !== 'confirm') throw new Error('setup');
  return s.signup;
}

describe('making a promo link', () => {
  it('needs a name, a pass on sale now and 1 to 50 spots', async () => {
    expect((await createPromo({ name: '', tier: 'solo', pass: 'winter', spots: 5 }, NOW)).ok).toBe(false);
    expect((await createPromo({ name: 'Giveaway', tier: 'solo', pass: 'summer', spots: 5 }, NOW)).ok).toBe(false);
    for (const spots of [0, -1, 2.5, PROMO_SPOTS_MAX + 1, 'lots']) expect((await createPromo({ name: 'Giveaway', tier: 'solo', pass: 'winter', spots }, NOW)).ok).toBe(false);
    const made = await createPromo({ name: ' <b>Facebook</b>  giveaway ', tier: 'agency', pass: 'yearly', spots: '5' }, NOW);
    expect(made.ok && made.promo).toMatchObject({ name: 'b Facebook /b giveaway', tier: 'agency', pass: 'yearly', spots: 5, claimed: 0, off: false });
    expect((await listPromos()).length).toBe(1);
  });

  it('the link is its own kind, stays the same each time it is shown, and stops after a year', async () => {
    const p = await promo();
    const token = promoToken(p);
    expect(promoToken((await promoById(p.id))!)).toBe(token);
    expect((await promoByToken(token, NOW.getTime()))?.id).toBe(p.id);
    expect(await promoByToken(token, NOW.getTime() + 366 * 86_400_000)).toBeNull();
    expect(await promoByToken(`${token}x`, NOW.getTime())).toBeNull();
    for (const kind of ['host-gift', 'host-confirm', 'host-login', 'host-session'] as const) expect(verifyLink(kind, token, NOW.getTime())).toBeNull();
  });
});

describe('claiming a free spot', () => {
  it('makes a live host with the promotion plan, no Stripe ids, and counts the spot', async () => {
    const p = await promo(2, 'winter');
    const s = await signup(p, 'owner@example.com', 'Cozy Pine Cabin');
    expect(s).toMatchObject({ tier: 'solo', pass: 'winter', promoId: p.id, giftId: '' });
    // Starting uses nothing.
    expect((await promoById(p.id))!.claimed).toBe(0);
    const done = await redeemPromo(s, NOW);
    expect(done.ok && done.host).toMatchObject({ name: 'Cozy Pine Cabin', tier: 'solo', pass: 'winter', status: 'active', source: 'promo', promoId: p.id, customer: '', subscription: '', giftedBy: 'Live Big Bear' });
    if (!done.ok) return;
    expect(hostLive(done.host, NOW)).toBe(true);
    // A winter pass ends April 30 and bills nobody.
    expect(done.host.accessUntil!.toISOString().slice(0, 10)).toBe('2027-05-01');
    expect(hostLive(done.host, new Date('2027-05-02T12:00:00Z'))).toBe(false);
    expect((await promoById(p.id))!.claimed).toBe(1);
    expect(await promoClaimers()).toEqual({ [p.id]: [{ name: 'Cozy Pine Cabin', slug: done.host.slug, email: 'owner@example.com' }] });
  });

  it('a yearly promo runs 365 days from the day it is claimed', async () => {
    const p = await promo(1, 'yearly', 'agency');
    const done = await redeemPromo(await signup(p, 'a@example.com', 'Lake Rentals'), NOW);
    expect(done.ok && done.host.tier).toBe('agency');
    expect(done.ok && done.host.accessUntil!.getTime()).toBe(NOW.getTime() + 365 * 86_400_000);
  });

  it('stops at the limit, even when two people finish at the same moment', async () => {
    const p = await promo(1);
    const a = await signup(p, 'a@example.com', 'Cabin A');
    const b = await signup(p, 'b@example.com', 'Cabin B');
    const both = await Promise.all([redeemPromo(a, NOW), redeemPromo(b, NOW)]);
    expect(both.filter((r) => r.ok).length).toBe(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, why: 'full' });
    expect((await promoById(p.id))!).toMatchObject({ claimed: 1 });
    expect(promoOpen((await promoById(p.id))!)).toBe(false);
    expect((await listHosts()).length).toBe(1);
  });

  it('the same signup pressed twice makes one account and uses one spot', async () => {
    const p = await promo(3);
    const s = await signup(p, 'a@example.com', 'Cabin A');
    expect((await redeemPromo(s, NOW)).ok).toBe(true);
    expect(await redeemPromo(s, NOW)).toEqual({ ok: false, why: 'exists' });
    expect((await promoById(p.id))!.claimed).toBe(1);
  });

  it('an email that already has a host page cannot claim, and no spot is used', async () => {
    const p = await promo(2);
    const s = await signup(p, 'owner@example.com', 'Cozy Pine Cabin');
    await createHost({ name: 'Other Cabin', email: 'owner@example.com', tier: 'solo', pass: 'winter', community: 'Big Bear Lake', note: '', color: 'pine', source: 'owner' });
    expect(await redeemPromo(s, NOW)).toEqual({ ok: false, why: 'exists' });
    expect((await promoById(p.id))!.claimed).toBe(0);
    // And the form sends them to sign in instead of starting a second signup.
    expect(await startHostSignup({ name: 'Third', email: 'owner@example.com', tier: 'solo', pass: 'winter', color: 'pine', promo: p }, NOW)).toMatchObject({ ok: true, kind: 'login' });
  });

  it('switched off, the link stops; hosts who already claimed keep their plan; back on, it works again', async () => {
    const p = await promo(3);
    const first = await redeemPromo(await signup(p, 'a@example.com', 'Cabin A'), NOW);
    expect(await setPromoOff(p.id, true, NOW)).toBe(true);
    expect(promoOpen((await promoById(p.id))!)).toBe(false);
    expect(await redeemPromo(await signup(p, 'b@example.com', 'Cabin B'), NOW)).toEqual({ ok: false, why: 'full' });
    expect(first.ok && hostLive((await listHosts())[0], NOW)).toBe(true);
    await setPromoOff(p.id, false);
    expect((await redeemPromo(await signup(p, 'c@example.com', 'Cabin C'), NOW)).ok).toBe(true);
    expect(await setPromoOff('nope', true)).toBe(false);
  });

  it('more spots can be added to a full promotion, and the same link opens again', async () => {
    const p = await promo(1);
    const token = promoToken(p);
    expect((await redeemPromo(await signup(p, 'a@example.com', 'Cabin A'), NOW)).ok).toBe(true);
    expect(await redeemPromo(await signup(p, 'b@example.com', 'Cabin B'), NOW)).toEqual({ ok: false, why: 'full' });
    const more = await setPromoSpots(p.id, '3');
    expect(more.ok && more.promo).toMatchObject({ spots: 3, claimed: 1 });
    expect(promoOpen((await promoById(p.id))!)).toBe(true);
    // The link did not change.
    expect(promoToken((await promoById(p.id))!)).toBe(token);
    expect((await redeemPromo(await signup(p, 'c@example.com', 'Cabin C'), NOW)).ok).toBe(true);
  });

  it('spots can go down, but never below what is already claimed, and only to a sensible number', async () => {
    const p = await promo(5);
    await redeemPromo(await signup(p, 'a@example.com', 'Cabin A'), NOW);
    await redeemPromo(await signup(p, 'b@example.com', 'Cabin B'), NOW);
    expect(await setPromoSpots(p.id, 1)).toEqual({ ok: false, problem: '2 spots are already claimed, so it cannot go below 2.' });
    expect((await setPromoSpots(p.id, 2)).ok).toBe(true);
    expect(promoOpen((await promoById(p.id))!)).toBe(false);
    for (const bad of [0, -3, 2.5, PROMO_SPOTS_MAX + 1, 'lots', '']) expect((await setPromoSpots(p.id, bad)).ok).toBe(false);
    expect(await setPromoSpots('999', 5)).toEqual({ ok: false, problem: 'No such promotion.' });
    expect(await setPromoSpots('1; DROP TABLE host_promos', 5)).toEqual({ ok: false, problem: 'No such promotion.' });
    expect((await promoById(p.id))!).toMatchObject({ spots: 2, claimed: 2 });
    // Hosts who claimed are untouched.
    expect((await listHosts()).length).toBe(2);
  });

  it('a signup with no promotion cannot be redeemed here', async () => {
    const s = await startHostSignup({ name: 'Paid Cabin', email: 'p@example.com', tier: 'solo', pass: 'winter', color: 'pine' }, NOW);
    if (!s.ok || s.kind !== 'confirm') throw new Error('setup');
    expect(s.signup.promoId).toBe('');
    expect(await redeemPromo(s.signup, NOW)).toEqual({ ok: false, why: 'error' });
  });
});

describe('promo links in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('the confirm email says it is free and never mentions payment', async () => {
    const p = await promo();
    const mail = hostPromoConfirmMail(await signup(p, 'owner@example.com', 'Cozy Pine Cabin'), 'https://x/confirm');
    expect(mail.text).toContain('It is free. No card is asked for and nothing renews.');
    expect(mail.text).not.toMatch(/\bpay\b|Stripe|trial/i);
  });

  it('only the owner can make or switch off a promo link', () => {
    const admin = read('app', 'api', 'hosts', 'admin', 'route.ts');
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'promo-add'"));
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'promo-spots'"));
    for (const f of [['app', 'api', 'hosts', 'promo', 'route.ts'], ['app', 'hosts', 'promo', 'page.tsx']]) expect(read(...f)).not.toMatch(/createPromo|setPromoOff|setPromoSpots/);
  });

  it('a spot is taken only by sending the form, never by opening the link, and no confirm email is sent', () => {
    // The pages never take a spot.
    for (const f of [['app', 'hosts', 'promo', 'page.tsx'], ['app', 'hosts', 'confirm', 'page.tsx']]) expect(read(...f)).not.toMatch(/redeemPromo/);
    const route = read('app', 'api', 'hosts', 'promo', 'route.ts');
    expect(route).toContain('export async function POST');
    expect(route).toContain("export const GET = () => NextResponse.json({ error: 'Use the link you were given.' }, { status: 405 });");
    // Checked before the spot is taken: the link, the limit per visitor, the name and email, and that the address has a mail server.
    for (const guard of ['promoOpen(promo)', 'hostAllow(', 'startHostSignup(', 'canReceiveMail(']) expect(route.indexOf(guard)).toBeLessThan(route.indexOf('redeemPromo('));
    // Straight to the dashboard, signed in, with the note to check the address. No confirm email.
    expect(route).toContain("'/hosts/dashboard?say=welcomefree'");
    expect(route).toContain('hostSessionCookie(done.host.id)');
    expect(route).not.toMatch(/hostPromoConfirmMail|confirmToken/);
    expect(read('app', 'hosts', 'dashboard', 'page.tsx')).toContain('is how you sign in next time, so check it is spelled right');
    // No Stripe on the free path, here or for a claim started before this change.
    expect(route).not.toMatch(/createHostCheckout|hostPriceId|ensureHostCoupon|stripe/i);
    const checkout = read('app', 'api', 'hosts', 'checkout', 'route.ts');
    const branch = checkout.slice(checkout.indexOf('if (signup.promoId)'), checkout.indexOf('if (!hostSignupOpen(now)) return go(request, backTo);'));
    expect(branch).toContain('redeemPromo(signup, now)');
    expect(branch).not.toMatch(/createHostCheckout|hostPriceId|ensureHostCoupon/);
  });

  it('the owner page lists open promotions first and folds switched-off and full ones away', () => {
    const section = read('app', 'partners', 'admin', 'hosts-section.tsx');
    expect(section).toContain('const openPromos = promos.filter((p) => promoOpen(p));');
    expect(section).toContain('const finishedPromos = promos.filter((p) => !promoOpen(p));');
    expect(section.indexOf('{openPromos.map(promoRow)}')).toBeLessThan(section.indexOf('Finished promotions'));
    expect(section.indexOf('Finished promotions')).toBeLessThan(section.indexOf('{finishedPromos.map(promoRow)}'));
  });

  it('the claim page is not indexed and is behind the hosts switch', () => {
    const page = read('app', 'hosts', 'promo', 'page.tsx');
    expect(page).toContain('robots: { index: false, follow: false }');
    expect(page).toContain('if (!hostsOn()) notFound();');
    expect(read('app', 'api', 'hosts', 'promo', 'route.ts')).toContain('if (!hostsOn()) return notFound404();');
    expect(read('app', 'sitemap.ts')).not.toContain('/hosts/promo');
  });
});
