import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { createPartner, newPartnerKey, partnerByCode, partnerKeyOk, resetPartnerTablesForTests } from './partners';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  setSqlForTests(sql);
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetPartnerTablesForTests();
  // Test database only: start each case from nothing.
  await pg.exec('DROP TABLE IF EXISTS referrals; DROP TABLE IF EXISTS partner_days; DROP TABLE IF EXISTS partners;');
});

const noPromo = async () => ({ couponId: '', promoId: '' });

describe('a new private link for a partner', () => {
  it('replaces the link, stops the old one, and changes nothing else', async () => {
    const made = await createPartner({ name: 'Pine Realty', code: 'PINE', bountyCents: 500, discountCents: 0 }, noPromo as never);
    if (!made.ok) throw new Error(made.problem);
    const before = made.partner;
    const after = await newPartnerKey('pine');
    expect(after).not.toBeNull();
    expect(after!.key).not.toBe(before.key);
    expect(after!.key.length).toBeGreaterThanOrEqual(20);
    expect(partnerKeyOk(after!, before.key)).toBe(false);
    expect(partnerKeyOk(after!, after!.key)).toBe(true);
    expect(after).toMatchObject({ code: 'PINE', name: 'Pine Realty', bountyCents: 500, discountCents: 0, active: before.active });
    expect((await partnerByCode('PINE'))!.key).toBe(after!.key);
  });

  it('does nothing for a code that does not exist or is not a code', async () => {
    expect(await newPartnerKey('NOBODY')).toBeNull();
    expect(await newPartnerKey("x'; DROP TABLE partners;--")).toBeNull();
  });

  it('only the owner can do it, and the new link is never emailed or shown on the status page', () => {
    const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
    const admin = read('app', 'api', 'partners', 'admin', 'route.ts');
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'newkey'"));
    const branch = admin.slice(admin.indexOf("if (action === 'newkey')"), admin.indexOf("if (action === 'repair')"));
    expect(branch).not.toMatch(/sendMail|p\.key/);
    expect(read('app', 'status', 'page.tsx')).not.toContain('newPartnerKey');
  });
});
