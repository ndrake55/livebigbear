import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import { cleanHostName, cleanHostNote, HOST_COLORS, HOST_PRICES, passesOnSale, slugFor } from './host-rules';
import { createHost, freeSlug, hostBySlug, hostCounts, hostLive, listHosts, noteHostVisit, passEnd, resetHostTablesForTests, setHostSuspended } from './hosts';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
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

describe('a host name', () => {
  it('is tidied and kept as plain text', () => {
    expect(cleanHostName('  Cozy   Pine\tCabin ')).toEqual({ ok: true, name: 'Cozy Pine Cabin' });
    expect(cleanHostName("Bear's Den & Lodge #2")).toEqual({ ok: true, name: "Bear's Den & Lodge #2" });
  });

  it('is refused when empty, too long, a link, markup, or official-sounding', () => {
    for (const bad of ['', ' ', 'x', 'A'.repeat(41), 'Visit www.example.com', 'cabin.com', 'http://x.co', '<b>Cabin</b>', 'Caltrans Road Desk', 'CHP Big Bear', 'Big Bear Sheriff Cabin', 'Official Road Page', 'Live Big Bear', 'Call 911 Cabin']) {
      expect(cleanHostName(bad).ok, bad).toBe(false);
    }
    // Not fooled by invisible characters, and not tripped by a word that only contains a reserved one.
    expect(cleanHostName('Cal\u200btrans Desk').ok).toBe(false);
    expect(cleanHostName('Cal Trans Updates').ok).toBe(false);
    expect(cleanHostName('Chipmunk Hideaway').ok).toBe(true);
    expect(cleanHostName('Officially Cozy').ok).toBe(true);
  });
});

describe('a welcome note', () => {
  it('is plain text with no links and a length limit', () => {
    expect(cleanHostNote(' The driveway is steep.\nPark at the top. ')).toEqual({ ok: true, note: 'The driveway is steep. Park at the top.' });
    expect(cleanHostNote('')).toEqual({ ok: true, note: '' });
    for (const bad of ['See www.example.com', 'Click https://bit.ly/x', '<script>', 'x'.repeat(281)]) expect(cleanHostNote(bad).ok, bad).toBe(false);
  });
});

describe('a page address', () => {
  it('is made from the name', () => {
    expect(slugFor('Cozy Pine Cabin')).toBe('cozy-pine-cabin');
    expect(slugFor("Bear's Den & Lodge #2")).toBe('bear-s-den-and-lodge-2');
    expect(slugFor('Café Montaña')).toBe('cafe-montana');
    expect(slugFor('!!')).toBe('');
    expect(slugFor('Admin')).toBe('');
    expect(slugFor('A'.repeat(60)).length).toBeLessThanOrEqual(40);
  });

  it('gets a number when the plain one is taken, and never changes afterwards', async () => {
    const a = await createHost({ name: 'Cozy Pine Cabin', email: 'a@example.com', source: 'owner' });
    const b = await createHost({ name: 'Cozy Pine Cabin', email: 'b@example.com', source: 'owner' });
    expect(a.ok && a.host.slug).toBe('cozy-pine-cabin');
    expect(b.ok && b.host.slug).toBe('cozy-pine-cabin-2');
    expect(await freeSlug('Cozy Pine Cabin')).toBe('cozy-pine-cabin-3');
    expect((await hostBySlug('cozy-pine-cabin'))?.email).toBe('a@example.com');
    expect(await hostBySlug('../etc')).toBeNull();
    expect(await hostBySlug('nobody-here')).toBeNull();
  });
});

describe('when a pass ends', () => {
  it('winter runs to the end of April 30 in California, summer to the end of October 31', () => {
    expect(passEnd('winter', new Date('2026-12-27T20:00:00Z')).toISOString()).toBe('2027-05-01T06:59:59.000Z');
    expect(passEnd('summer', new Date('2027-05-10T20:00:00Z')).toISOString()).toBe('2027-11-01T06:59:59.000Z');
    // Bought after its own season: it is for the next one.
    expect(passEnd('winter', new Date('2027-06-01T00:00:00Z')).toISOString()).toBe('2028-05-01T06:59:59.000Z');
    expect(passEnd('yearly', new Date('2027-01-01T00:00:00Z')).toISOString()).toBe('2028-01-01T00:00:00.000Z');
  });

  it('the page sells winter from mid-September and stops in mid-March', () => {
    expect(passesOnSale(new Date('2026-12-27T20:00:00Z'))).toEqual(['winter', 'yearly']);
    expect(passesOnSale(new Date('2027-03-14T20:00:00Z'))).toEqual(['winter', 'yearly']);
    // Summer is not sold until the summer side exists, so spring shows yearly alone.
    expect(passesOnSale(new Date('2027-03-15T20:00:00Z'))).toEqual(['yearly']);
    expect(passesOnSale(new Date('2027-03-15T20:00:00Z'), true)).toEqual(['summer', 'yearly']);
    expect(passesOnSale(new Date('2027-09-15T20:00:00Z'), true)).toEqual(['winter', 'yearly']);
  });

  it('yearly is cheaper than buying both seasons, on both tiers', () => {
    for (const tier of ['solo', 'agency'] as const) expect(HOST_PRICES[tier].yearly).toBeLessThan(HOST_PRICES[tier].winter + HOST_PRICES[tier].summer);
    expect(HOST_PRICES).toEqual({ solo: { winter: 4900, summer: 3900, yearly: 7900 }, agency: { winter: 17900, summer: 14900, yearly: 27900 } });
  });
});

describe('hosts on the owner page', () => {
  const now = new Date('2026-12-27T20:00:00Z');

  it('adds a host with a live page until the pass ends', async () => {
    const made = await createHost({ name: 'Cozy Pine Cabin', email: ' Host@Example.com ', tier: 'solo', pass: 'winter', note: 'Steep driveway.', color: 'lake', community: 'Fawnskin', source: 'owner' }, now);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.host).toMatchObject({ email: 'host@example.com', name: 'Cozy Pine Cabin', tier: 'solo', pass: 'winter', status: 'active', color: 'lake', community: 'Fawnskin', note: 'Steep driveway.', source: 'owner' });
    expect(hostLive(made.host, now)).toBe(true);
    expect(hostLive(made.host, new Date('2027-05-01T07:00:00Z'))).toBe(false);
    expect((await listHosts()).length).toBe(1);
  });

  it('refuses a bad name, a bad email, a second host on one email, and unknown choices fall back', async () => {
    expect((await createHost({ name: 'Caltrans', email: 'a@example.com', source: 'owner' })).ok).toBe(false);
    expect((await createHost({ name: 'Good Cabin', email: 'nope', source: 'owner' })).ok).toBe(false);
    expect((await createHost({ name: 'Good Cabin', email: 'a@example.com', note: 'www.spam.com', source: 'owner' })).ok).toBe(false);
    const ok = await createHost({ name: 'Good Cabin', email: 'a@example.com', tier: 'platinum', pass: 'forever', color: '#ff0000', community: 'Mars', source: 'owner' });
    expect(ok.ok && ok.host).toMatchObject({ tier: 'solo', pass: 'winter', color: 'pine', community: 'Big Bear Lake' });
    expect(await createHost({ name: 'Other Cabin', email: 'a@example.com', source: 'owner' })).toEqual({ ok: false, problem: 'A host with that email address already exists.' });
    expect(Object.keys(HOST_COLORS)).toContain('pine');
  });

  it('switching a host off takes their name off the page at once, and on restores it', async () => {
    const made = await createHost({ name: 'Cozy Pine Cabin', email: 'a@example.com', source: 'owner' }, now);
    if (!made.ok) throw new Error('setup');
    expect(await setHostSuspended(made.host.id, true)).toBe(true);
    expect(hostLive((await hostBySlug('cozy-pine-cabin'))!, now)).toBe(false);
    expect(await setHostSuspended(made.host.id, true)).toBe(false);
    expect(await setHostSuspended(made.host.id, false)).toBe(true);
    expect(hostLive((await hostBySlug('cozy-pine-cabin'))!, now)).toBe(true);
    expect(await setHostSuspended('1; DROP', true)).toBe(false);
  });

  it('counts visits by day, and QR visits separately', async () => {
    const made = await createHost({ name: 'Cozy Pine Cabin', email: 'a@example.com', source: 'owner' }, now);
    if (!made.ok) throw new Error('setup');
    await noteHostVisit(made.host.id, false, now);
    await noteHostVisit(made.host.id, true, now);
    await noteHostVisit(made.host.id, true, new Date(now.getTime() + 86_400_000));
    await noteHostVisit(made.host.id, false, new Date(now.getTime() - 40 * 86_400_000)); // older than 30 days
    expect(await hostCounts(made.host.id, new Date(now.getTime() + 86_400_000))).toEqual({ visits: 3, qrVisits: 2, guestSignups: 0 });
  });
});

describe('the guest page and the hosts page', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
  const view = read('app', 'guest-road-view.tsx');
  const guest = read('app', 'p', '[slug]', 'page.tsx');
  const hosts = read('app', 'hosts', 'page.tsx');
  const data = read('lib', 'guest-data.ts');

  it('show real conditions, never the sample storm', () => {
    expect(data).toContain('loadSnapshot(undefined)');
    expect(data).toContain('getIncidents(undefined)');
    for (const text of [view, guest, hosts, data, read('app', 'hosts', 'host-preview.tsx')]) expect(text).not.toMatch(/STORM_|demo=|'storm'/);
  });

  it('the guest page has no sponsor row, no $24 offer and no signup prompt for the paid plan', () => {
    for (const text of [view, guest]) expect(text).not.toMatch(/SponsorRow|AlertPrompt|TEXT_PRICE|\$24/);
  });

  it('are hidden while the switch is off', () => {
    expect(guest).toContain('if (!hostsOn()) notFound();');
    expect(hosts).toContain('if (!hostsOn()) notFound();');
    expect(read('app', 'api', 'hosts', 'admin', 'route.ts')).toContain('adminCookieOk');
  });

  it('the guest page is kept out of search, and the hosts page is built ahead', () => {
    expect(guest).toContain('robots: { index: false, follow: false }');
    expect(hosts).toContain('export const revalidate');
    expect(hosts).not.toMatch(/searchParams|cookies\(|headers\(|force-dynamic/);
    expect(hosts).toContain("canonical: '/hosts'");
  });
});

describe('the seasons section on the hosts page', () => {
  const hosts = readFileSync(join('app', 'hosts', 'page.tsx'), 'utf8');
  it('dates the summer extras as coming, shows the Summer Pass with its start date, and never offers fire or evacuation alerts', () => {
    expect(hosts).toContain('Coming by May 2027');
    expect(hosts).toContain('On sale from May 1, 2027.');
    // Shown, but only the passes on sale today can be picked in the signup form.
    expect(hosts).toContain('passes={hostSignupOpen(now) ? passes : null}');
    const seasons = hosts.slice(hosts.indexOf('const SEASONS'), hosts.indexOf('/** The public page'));
    // Winter lists only what works today.
    expect(seasons).toMatch(/name: 'Winter',[\s\S]*?planned: \[\],/);
    expect(seasons.replace(/\/\*\*[\s\S]*?\*\//, '')).not.toMatch(/fire|evacuat/i);
  });
});

describe('the owner page lists', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
  it('partners and hosts are folded rows that can be searched, filtered and sorted', () => {
    const partners = read('app', 'partners', 'admin', 'page.tsx');
    const hosts = read('app', 'partners', 'admin', 'hosts-section.tsx');
    for (const key of ["key: 'owed', label: 'Owed money'", "key: 'active'", "key: 'off'", "key: 'visits'", "key: 'paid'"]) expect(partners, key).toContain(key);
    for (const key of ["key: 'near', label: 'Texts 80% used or more'", "key: 'live'", "key: 'ended'", "key: 'texts'", "key: 'guests'"]) expect(hosts, key).toContain(key);
    // What is owed counts both kinds: text plan signups and cabin hosts.
    expect(partners).toContain('const owedCents = stats.owedCents + hostStats.owedCents;');
  });

  it('the details are drawn on the server: the browser part is handed them ready-made and holds no secrets of its own', () => {
    const fold = read('app', 'partners', 'admin', 'fold-list.tsx');
    expect(fold.startsWith("'use client';")).toBe(true);
    expect(fold).not.toMatch(/fetch\(|@\/lib\/|cookie/);
    // The page still refuses everyone without the owner cookie before any list is built.
    const page = read('app', 'partners', 'admin', 'page.tsx');
    expect(page.indexOf('adminCookieOk(')).toBeLessThan(page.indexOf('listPartners()'));
    expect(page.indexOf('adminCookieOk(')).toBeGreaterThan(-1);
  });
});
