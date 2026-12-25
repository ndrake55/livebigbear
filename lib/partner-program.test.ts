import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as openPartnerLink } from '../app/r/[code]/route';
import { setSqlForTests, type Sql } from './db';
import { money, PAYOUT_MIN_CENTS, refOfferLine, TEXT_PLAN_YEAR_CENTS, USUAL_BOUNTY_CENTS } from './partner-offer';
import { checkRef, refOffer } from './partner-program';
import { createPartner, creditReferral, resetPartnerTablesForTests, setPartnerActive } from './partners';
import { resetEmailTablesForTests } from './subscribers';

let pg: PGlite;
const promo = async (code: string) => `promo_${code}`;
const working = async () => 'working' as const;
let nextId = 0;
const subscriber = async () => String((await pg.query<{ id: string }>(`INSERT INTO email_subscribers (email, status, prefs) VALUES ($1, 'confirmed', '{}') RETURNING id`, [`q${++nextId}@example.com`])).rows[0].id);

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
  await pg.exec('DROP TABLE IF EXISTS referrals; DROP TABLE IF EXISTS partner_days; DROP TABLE IF EXISTS partners; DROP TABLE IF EXISTS email_subscribers CASCADE; DROP TABLE IF EXISTS rate_limits CASCADE;');
});

describe('the discount line on the Alerts page', () => {
  it('gives the real first-year price for a working discount', () => {
    expect(refOfferLine({ code: 'SNOW', discountCents: 400 })).toBe('$4 off: $20 for your first year, then $24 a year.');
    expect(refOfferLine({ code: 'SNOW', discountCents: 650 })).toBe('$6.50 off: $17.50 for your first year, then $24 a year.');
  });

  it('says nothing about money when there is no discount to promise', () => {
    expect(refOfferLine({ code: 'SNOW' })).toBe('');
    expect(refOfferLine({ code: 'SNOW', discountCents: 0 })).toBe('');
    // A discount as large as the price is never worded as "$0 for your first year".
    expect(refOfferLine({ code: 'SNOW', discountCents: TEXT_PLAN_YEAR_CENTS })).toBe('');
  });

  it('names a discount only when Stripe has confirmed the code works', () => {
    const p = { code: 'SNOW', discountCents: 400 };
    expect(refOffer(p, 'working')).toEqual({ code: 'SNOW', discountCents: 400 });
    for (const state of ['missing', 'unknown', 'none'] as const) expect(refOffer(p, state)).toEqual({ code: 'SNOW' });
    expect(refOffer({ code: 'PLAIN', discountCents: 0 }, 'working')).toEqual({ code: 'PLAIN' });
  });

  it('the price used here matches the price the site shows', () => {
    const shown = readFileSync(join('app', 'alerts', 'text-section.tsx'), 'utf8');
    expect(shown).toContain(`export const TEXT_PRICE = '${money(TEXT_PLAN_YEAR_CENTS)} a year';`);
  });
});

describe('what a browser carrying a code is told', () => {
  it('a visitor with no code is told nothing, and the partner list is not even read', async () => {
    expect(await checkRef(null, working)).toEqual({ offer: null, forget: false });
    expect(await checkRef('lbb_m=abc; other=1', working)).toEqual({ offer: null, forget: false });
  });

  it('a partner with a working discount gets the amount', async () => {
    await createPartner({ name: 'Snow Report', code: 'SNOW', bountyCents: 500, discountCents: 400 }, promo);
    expect(await checkRef('ref=SNOW', working)).toEqual({ offer: { code: 'SNOW', discountCents: 400 }, forget: false });
  });

  it('a partner with no discount is named with no amount, and Stripe is not asked', async () => {
    await createPartner({ name: 'Plain', code: 'PLAIN', bountyCents: 500, discountCents: 0 }, promo);
    const neverAsked = async () => {
      throw new Error('Stripe should not be asked about a partner with no discount');
    };
    expect(await checkRef('ref=PLAIN', neverAsked)).toEqual({ offer: { code: 'PLAIN' }, forget: false });
  });

  it('a discount Stripe does not have, or cannot be checked, is never promised', async () => {
    await createPartner({ name: 'Snow Report', code: 'SNOW', bountyCents: 500, discountCents: 400 }, promo);
    expect(await checkRef('ref=SNOW', async () => 'missing')).toEqual({ offer: { code: 'SNOW' }, forget: false });
    expect(await checkRef('ref=SNOW', async () => { throw new Error('Stripe is down'); })).toEqual({ offer: { code: 'SNOW' }, forget: false });
  });

  it('a switched-off or unknown code is told nothing and is forgotten', async () => {
    await createPartner({ name: 'Snow Report', code: 'SNOW', bountyCents: 500, discountCents: 400 }, promo);
    await setPartnerActive('SNOW', false, async () => undefined);
    expect(await checkRef('ref=SNOW', working)).toEqual({ offer: null, forget: true });
    expect(await checkRef('ref=NOBODY', working)).toEqual({ offer: null, forget: true });
  });
});

describe('a partner link', () => {
  const open = (code: string) => openPartnerLink(new Request(`https://www.livebigbear.com/r/${code}`, { headers: { 'x-forwarded-for': '203.0.113.9' } }), { params: Promise.resolve({ code }) });

  it('remembers the code for 30 days and lands on the text plan', async () => {
    await createPartner({ name: 'Snow Report', code: 'SNOW', bountyCents: 500, discountCents: 400 }, promo);
    const res = await open('snow');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://www.livebigbear.com/alerts#text');
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('ref=SNOW');
    expect(cookie).toContain(`Max-Age=${30 * 86_400}`);
  });

  it('an unknown or switched-off code still lands on the text plan, with nothing remembered', async () => {
    await createPartner({ name: 'Snow Report', code: 'SNOW', bountyCents: 500, discountCents: 400 }, promo);
    await setPartnerActive('SNOW', false, async () => undefined);
    for (const code of ['SNOW', 'NOBODY']) {
      const res = await open(code);
      expect(res.headers.get('location')).toBe('https://www.livebigbear.com/alerts#text');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });
});

describe('typed codes', () => {
  it('a typed code credits its partner, but the link a buyer opened wins over a code they typed', async () => {
    await createPartner({ name: 'Linked', code: 'LINKED', bountyCents: 500, discountCents: 0 }, promo);
    await createPartner({ name: 'Typed', code: 'TYPED', bountyCents: 700, discountCents: 400 }, promo);
    const at = new Date('2027-01-10T18:00:00Z');
    expect(await creditReferral({ ref: '', promoIds: ['promo_TYPED'], customerId: 'cus_a' }, { id: await subscriber(), firstPlan: true }, at)).toBe('TYPED');
    expect(await creditReferral({ ref: 'LINKED', promoIds: ['promo_TYPED'], customerId: 'cus_b' }, { id: await subscriber(), firstPlan: true }, at)).toBe('LINKED');
  });
});

describe('what the public partner pages promise', () => {
  const page = readFileSync(join('app', 'partner-program', 'page.tsx'), 'utf8');
  const terms = readFileSync(join('app', 'partner-terms', 'page.tsx'), 'utf8');

  it('names no partner discount, and takes every amount from the settings', () => {
    for (const text of [page, terms]) expect(text).not.toMatch(/\$\d/);
    expect(money(USUAL_BOUNTY_CENTS)).toBe('$5');
    expect(money(PAYOUT_MIN_CENTS)).toBe('$25');
  });

  it('is not under an address the robots file blocks', () => {
    const robots = readFileSync(join('app', 'robots.ts'), 'utf8');
    const blocked = [...robots.matchAll(/'(\/[^']*)'/g)].map((m) => m[1]).filter((p) => p !== '/');
    expect(blocked).toContain('/partners');
    expect(blocked).toContain('/r/');
    for (const path of ['/partner-program', '/partner-terms']) expect(blocked.some((b) => path.startsWith(b))).toBe(false);
  });

  it('is in the sitemap and the guide for AI assistants', () => {
    const sitemap = readFileSync(join('app', 'sitemap.ts'), 'utf8');
    const llms = readFileSync(join('app', 'llms.txt', 'route.ts'), 'utf8');
    for (const path of ['/partner-program', '/partner-terms']) {
      expect(sitemap).toContain(`page('${path}'`);
      expect(llms).toContain(`\${SITE}${path})`);
    }
  });
});
