import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { HOST_COOKIE, hostFromCookies, hostSessionCookie } from './host-billing';
import { changeHostEmail, createHost, hostByEmail, hostById, resetHostTablesForTests } from './hosts';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  setSqlForTests(sql);
  process.env.EMAIL_TOKEN_SECRET = 'test-secret-for-links';
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetHostTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});

const NOW = new Date('2026-12-31T21:00:00Z');
async function host(email: string, name = 'Lake Rentals') {
  const made = await createHost({ name, email, tier: 'agency', pass: 'yearly', community: 'Big Bear Lake', note: '', color: 'pine', source: 'owner' });
  if (!made.ok) throw new Error(made.problem);
  return made.host;
}
const cookieOf = (id: string, at: Date) => hostSessionCookie(id, at.getTime()).split(';')[0];

describe('the owner changing a host sign-in email', () => {
  it('moves the account to the new address and keeps everything else', async () => {
    const h = await host('former.employee@example.com');
    const done = await changeHostEmail(h.id, ' Office@Example.com ', NOW);
    expect(done).toMatchObject({ ok: true, from: 'former.employee@example.com' });
    const after = (await hostById(h.id))!;
    expect(after).toMatchObject({ email: 'office@example.com', slug: h.slug, name: h.name, tier: h.tier, pass: h.pass, status: h.status });
    expect(await hostByEmail('former.employee@example.com')).toBeNull();
    expect((await hostByEmail('office@example.com'))?.id).toBe(h.id);
  });

  it('signs out every browser that signed in before the change, and lets new sign-ins through', async () => {
    const h = await host('former.employee@example.com');
    const old = cookieOf(h.id, new Date(NOW.getTime() - 86_400_000));
    expect((await hostFromCookies(old, NOW.getTime()))?.id).toBe(h.id);
    await changeHostEmail(h.id, 'office@example.com', NOW);
    expect(await hostFromCookies(old, NOW.getTime() + 60_000)).toBeNull();
    const fresh = cookieOf(h.id, new Date(NOW.getTime() + 60_000));
    expect(fresh.startsWith(`${HOST_COOKIE}=`)).toBe(true);
    expect((await hostFromCookies(fresh, NOW.getTime() + 120_000))?.email).toBe('office@example.com');
  });

  it('refuses a bad address, a temporary one, the same one, or one another host uses', async () => {
    const h = await host('a@example.com');
    await host('b@example.com', 'Pine Cabin');
    expect(await changeHostEmail(h.id, 'nope', NOW)).toMatchObject({ ok: false });
    expect(await changeHostEmail(h.id, 'x@mailinator.com', NOW)).toMatchObject({ ok: false });
    expect(await changeHostEmail(h.id, 'a@example.com', NOW)).toEqual({ ok: false, problem: 'That is already their sign-in email.' });
    expect(await changeHostEmail(h.id, 'B@example.com', NOW)).toEqual({ ok: false, problem: 'Another host already signs in with that email address.' });
    expect(await changeHostEmail('999', 'c@example.com', NOW)).toEqual({ ok: false, problem: 'No such host.' });
    expect(await changeHostEmail("1; DROP TABLE host_accounts", 'c@example.com', NOW)).toEqual({ ok: false, problem: 'No such host.' });
    expect((await hostById(h.id))!.email).toBe('a@example.com');
  });

  it('only the owner can do it, and the host cannot do it to themselves from the dashboard', () => {
    const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
    const admin = read('app', 'api', 'hosts', 'admin', 'route.ts');
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'email'"));
    for (const f of [['app', 'api', 'hosts', 'settings', 'route.ts'], ['app', 'hosts', 'dashboard', 'page.tsx']]) expect(read(...f)).not.toContain('changeHostEmail');
  });
});
