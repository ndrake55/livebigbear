import { createHmac } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as consumerWebhook } from '../app/api/text/stripe/route';
import { BACKUP_TABLES } from './backup';
import { setSqlForTests, type Sql } from './db';
import { ensureHostTables, HOST_PRODUCT, hostAllow, hostsOn, isHostCustomer, isHostProduct, resetHostTablesForTests } from './hosts';
import { readSession } from './stripe';
import { resetEmailTablesForTests } from './subscribers';

let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PRICE_ID: 'price_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', TWILIO_ACCOUNT_SID: 'AC_x', TWILIO_AUTH_TOKEN: 'tok', TWILIO_PHONE_NUMBER: '+19095550100' });
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetHostTablesForTests();
  resetEmailTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});

describe('the host switch', () => {
  it('is off unless HOSTS_ENABLED is exactly "true"', () => {
    const was = process.env.HOSTS_ENABLED;
    for (const v of [undefined, '', 'false', '1', 'TRUE']) {
      if (v === undefined) delete process.env.HOSTS_ENABLED;
      else process.env.HOSTS_ENABLED = v;
      expect(hostsOn()).toBe(false);
    }
    process.env.HOSTS_ENABLED = 'true';
    expect(hostsOn()).toBe(true);
    if (was === undefined) delete process.env.HOSTS_ENABLED;
    else process.env.HOSTS_ENABLED = was;
  });
});

describe('the host tables', () => {
  it('are created on first use and the lasting ones are in the nightly backup', async () => {
    await ensureHostTables();
    await ensureHostTables();
    const names = (await pg.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE tablename LIKE 'host_%'`)).rows.map((r) => r.tablename).sort();
    expect(names).toEqual(['host_accounts', 'host_days', 'host_guest_sends', 'host_guests', 'host_previews', 'host_rate_limits', 'host_signups', 'host_sms_days', 'host_stripe_events', 'host_suppressions', 'host_usage']);
    expect(BACKUP_TABLES).toContain('host_accounts');
    expect(BACKUP_TABLES).toContain('host_days');
  });

  it('keep a host name and address unique', async () => {
    await ensureHostTables();
    await pg.query(`INSERT INTO host_accounts (email, display_name, slug) VALUES ('a@example.com', 'Cozy Pine Cabin', 'cozy-pine')`);
    await expect(pg.query(`INSERT INTO host_accounts (email, display_name, slug) VALUES ('b@example.com', 'Other', 'cozy-pine')`)).rejects.toThrow();
    await expect(pg.query(`INSERT INTO host_accounts (email, display_name, slug) VALUES ('a@example.com', 'Other', 'other')`)).rejects.toThrow();
  });
});

describe('the host rate limit', () => {
  const now = new Date('2027-01-05T18:00:00Z');

  it('allows up to the limit, then refuses until the window ends', async () => {
    for (let i = 0; i < 3; i++) expect(await hostAllow('preview:a@example.com', 3, 3600, now)).toBe(true);
    expect(await hostAllow('preview:a@example.com', 3, 3600, now)).toBe(false);
    expect(await hostAllow('preview:a@example.com', 3, 3600, new Date(now.getTime() + 3599_000))).toBe(false);
    expect(await hostAllow('preview:a@example.com', 3, 3600, new Date(now.getTime() + 3601_000))).toBe(true);
    // Another bucket is not affected.
    expect(await hostAllow('preview:b@example.com', 3, 3600, now)).toBe(true);
  });

  it('cannot be raced: ten requests at once against a limit of three let exactly three through', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => hostAllow('burst', 3, 60, now)));
    expect(results.filter(Boolean)).toHaveLength(3);
  });
});

describe('keeping host purchases out of the consumer text plan', () => {
  const send = (event: object) => {
    const body = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac('sha256', 'whsec_test').update(`${t}.${body}`).digest('hex');
    return consumerWebhook(new Request('https://www.livebigbear.com/api/text/stripe', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${v1}` } }));
  };
  const subscribers = async () => {
    const t = await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'email_subscribers'`);
    return t.rows[0].n === 0 ? 0 : (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM email_subscribers`)).rows[0].n;
  };
  const hostCheckout = { id: 'cs_test_host0000000001', status: 'complete', payment_status: 'paid', customer: 'cus_host', subscription: 'sub_host', customer_details: { email: 'host@example.com', phone: '+19095550123' }, created: Math.floor(Date.now() / 1000), metadata: { product: HOST_PRODUCT } };

  it('recognises the tag', () => {
    expect(isHostProduct(hostCheckout)).toBe(true);
    expect(isHostProduct({ metadata: { ref: 'SNOW' } })).toBe(false);
    expect(isHostProduct(null)).toBe(false);
    // The checkout would otherwise read as a paid text plan, which is why the guard exists.
    expect(readSession(hostCheckout)).toMatchObject({ customerId: 'cus_host', product: HOST_PRODUCT });
  });

  it('a host checkout never creates or changes a text subscriber', async () => {
    for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
      const res = await send({ type, data: { object: hostCheckout } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ received: true, skipped: 'host' });
    }
    expect(await subscribers()).toBe(0);
  });

  it('a host subscription change is skipped', async () => {
    const res = await send({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_host', status: 'canceled', metadata: { product: HOST_PRODUCT } } } });
    expect(await res.json()).toEqual({ received: true, skipped: 'host' });
  });

  it('a refund to a host customer is skipped, found by the customer because refunds carry no tag', async () => {
    await ensureHostTables();
    await pg.query(`INSERT INTO host_accounts (email, display_name, slug, stripe_customer) VALUES ('host@example.com', 'Cozy Pine Cabin', 'cozy-pine', 'cus_host')`);
    expect(await isHostCustomer('cus_host')).toBe(true);
    expect(await isHostCustomer('cus_someone_else')).toBe(false);
    expect(await isHostCustomer('')).toBe(false);
    const res = await send({ type: 'charge.refunded', data: { object: { id: 'ch_1', refunded: true, customer: 'cus_host' } } });
    expect(await res.json()).toEqual({ received: true, skipped: 'host' });
  });

  it('a refund to an ordinary customer is still handled as before', async () => {
    const res = await send({ type: 'charge.refunded', data: { object: { id: 'ch_2', refunded: true, customer: 'cus_consumer' } } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
  });
});
