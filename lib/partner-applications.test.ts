import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSqlForTests, type Sql } from './db';
import {
  applicationById,
  applicationByToken,
  applicationWaitingMail,
  applyConfirmMail,
  applyToken,
  approveApplication,
  cleanApplications,
  confirmApplication,
  declineApplication,
  partnerApprovedMail,
  partnerWelcomeMail,
  resetApplicationTablesForTests,
  startApplication,
  suggestCode,
  waitingApplications,
} from './partner-applications';
import { listPartners, partnerByCode, resetPartnerTablesForTests } from './partners';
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
  resetApplicationTablesForTests();
  resetPartnerTablesForTests();
  resetEmailTablesForTests();
  // Test database only: start each case from nothing.
  for (const t of ['partner_applications', 'partners', 'partner_days', 'referrals', 'email_subscribers', 'email_rate']) await pg.exec(`DROP TABLE IF EXISTS ${t}`);
});

const NOW = new Date('2026-12-29T20:00:00Z');
const SITE = 'https://www.livebigbear.com';
const good = { name: 'Pine Realty', email: 'agent@example.com', where: 'My real estate clients buying rental cabins in Big Bear', phone: '' };
async function waitingApp(over: Record<string, unknown> = {}, ip = 'ip1') {
  const s = await startApplication({ ...good, ...over }, ip, NOW);
  if (!s.ok || !s.send) throw new Error('setup');
  expect(await confirmApplication(s.send.id, NOW)).toBe(true);
  return (await applicationById(s.send.id))!;
}

describe('applying to the partner program', () => {
  it('is held, unseen by the owner, until the email link is used', async () => {
    const s = await startApplication({ ...good, name: '  Pine   Realty ', email: ' Agent@Example.com ', phone: '(909) 555-1234' }, 'ip1', NOW);
    expect(s.ok && s.send).toMatchObject({ name: 'Pine Realty', email: 'agent@example.com', phone: '+19095551234', status: 'unconfirmed' });
    expect(await waitingApplications()).toEqual([]);
    if (!s.ok || !s.send) return;
    const token = applyToken(s.send.id, NOW.getTime());
    expect((await applicationByToken(token, NOW.getTime()))?.id).toBe(s.send.id);
    expect(await applicationByToken(token, NOW.getTime() + 49 * 3_600_000)).toBeNull();
    for (const kind of ['host-confirm', 'host-login', 'host-session', 'manage'] as const) expect(verifyLink(kind, token, NOW.getTime())).toBeNull();
    // Confirming twice tells the owner once.
    expect(await confirmApplication(s.send.id, NOW)).toBe(true);
    expect(await confirmApplication(s.send.id, NOW)).toBe(false);
    expect((await waitingApplications()).map((a) => a.name)).toEqual(['Pine Realty']);
  });

  it('needs a name, a real email and where the link would be shared; the phone is optional', async () => {
    const tryIt = (over: Record<string, unknown>, ip: string) => startApplication({ ...good, ...over }, ip, NOW);
    expect((await tryIt({ name: 'x' }, 'a')).ok).toBe(false);
    expect((await tryIt({ email: 'nope' }, 'b')).ok).toBe(false);
    expect((await tryIt({ email: 'x@mailinator.com' }, 'c')).ok).toBe(false);
    expect((await tryIt({ where: '' }, 'd')).ok).toBe(false);
    expect((await tryIt({ where: 'IG' }, 'e')).ok).toBe(false);
    expect((await tryIt({ phone: '12345' }, 'f')).ok).toBe(false);
    expect((await tryIt({ phone: '' }, 'g')).ok).toBe(true);
  });

  it('strips markup and line breaks from what was typed', async () => {
    const s = await startApplication({ ...good, name: '<b>Pine</b> Realty', where: 'Line one\nline two <script>alert(1)</script>' }, 'ip1', NOW);
    expect(s.ok && s.send?.name).toBe('b Pine /b Realty');
    expect(s.ok && s.send?.where).not.toMatch(/[<>\n]/);
  });

  it('limits repeats: per visitor, per address, and someone already waiting is not added twice', async () => {
    for (let i = 0; i < 5; i++) expect((await startApplication({ ...good, email: `a${i}@example.com` }, 'same-ip', NOW)).ok).toBe(true);
    expect(await startApplication({ ...good, email: 'a6@example.com' }, 'same-ip', NOW)).toMatchObject({ ok: false });
    // The same address a third time in a day: accepted on screen, nothing sent.
    await startApplication(good, 'x1', NOW);
    await startApplication(good, 'x2', NOW);
    expect(await startApplication(good, 'x3', NOW)).toEqual({ ok: true, send: null });
    await waitingApp({ email: 'waiting@example.com' }, 'y1');
    expect(await startApplication({ ...good, email: 'waiting@example.com' }, 'y2', NOW)).toEqual({ ok: true, send: null });
  });
});

describe('the owner deciding', () => {
  it('approving makes the partner with the terms the owner set, once', async () => {
    const app = await waitingApp();
    const done = await approveApplication(app.id, { code: 'pinerealty', bountyCents: 500, discountCents: 0 });
    expect(done.ok && done.partner).toMatchObject({ name: 'Pine Realty', code: 'PINEREALTY', bountyCents: 500, active: true, hostDiscountPct: 0, hostBountyPct: 0 });
    expect(await waitingApplications()).toEqual([]);
    expect((await applicationById(app.id))!).toMatchObject({ status: 'approved', code: 'PINEREALTY' });
    expect((await pg.query(`SELECT contact_email FROM partners WHERE code = 'PINEREALTY'`)).rows[0]).toEqual({ contact_email: 'agent@example.com' });
    // Pressed again, or in a second tab: no second partner.
    expect(await approveApplication(app.id, { code: 'PINE2', bountyCents: 500, discountCents: 0 })).toEqual({ ok: false, problem: 'That application has already been decided.' });
    expect((await listPartners()).length).toBe(1);
  });

  it('two approvals at the same moment make one partner', async () => {
    const app = await waitingApp();
    const both = await Promise.all([approveApplication(app.id, { code: 'PINEA', bountyCents: 500, discountCents: 0 }), approveApplication(app.id, { code: 'PINEB', bountyCents: 500, discountCents: 0 })]);
    expect(both.filter((r) => r.ok).length).toBe(1);
    expect((await listPartners()).length).toBe(1);
  });

  it('a code that is taken or invalid leaves the application waiting, to try another', async () => {
    const first = await waitingApp();
    await approveApplication(first.id, { code: 'PINE', bountyCents: 500, discountCents: 0 });
    const second = await waitingApp({ email: 'other@example.com', name: 'Pine Lodge' }, 'ip2');
    expect((await approveApplication(second.id, { code: 'PINE', bountyCents: 500, discountCents: 0 })).ok).toBe(false);
    expect((await approveApplication(second.id, { code: '!!', bountyCents: 500, discountCents: 0 })).ok).toBe(false);
    expect((await approveApplication(second.id, { code: 'PINELODGE', bountyCents: 99_999, discountCents: 0 })).ok).toBe(false);
    expect((await waitingApplications()).map((a) => a.id)).toEqual([second.id]);
    expect((await approveApplication(second.id, { code: 'PINELODGE', bountyCents: 500, discountCents: 0 })).ok).toBe(true);
  });

  it('nobody becomes a partner without approval: unconfirmed and declined applications cannot be approved', async () => {
    const s = await startApplication(good, 'ip1', NOW);
    if (!s.ok || !s.send) throw new Error('setup');
    expect((await approveApplication(s.send.id, { code: 'PINE', bountyCents: 500, discountCents: 0 })).ok).toBe(false);
    const app = await waitingApp({ email: 'b@example.com' }, 'ip2');
    expect(await declineApplication(app.id, NOW)).toBe(true);
    expect(await declineApplication(app.id, NOW)).toBe(false);
    expect((await approveApplication(app.id, { code: 'PINE', bountyCents: 500, discountCents: 0 })).ok).toBe(false);
    expect(await partnerByCode('PINE')).toBeNull();
    expect((await approveApplication('999', { code: 'PINE', bountyCents: 500, discountCents: 0 })).ok).toBe(false);
  });

  it('suggests a code from the name', () => {
    expect(suggestCode('Pine Realty')).toBe('PINEREALTY');
    expect(suggestCode("Bear's Den & Lodge of Big Bear")).toBe('BEARSDENLODGEO');
    expect(suggestCode('!!')).toBe('');
  });

  it('old unconfirmed and declined applications are deleted after 30 days; waiting and approved ones are kept', async () => {
    await startApplication({ ...good, email: 'never@example.com' }, 'a', NOW);
    const declined = await waitingApp({ email: 'no@example.com' }, 'b');
    await declineApplication(declined.id, NOW);
    await waitingApp({ email: 'wait@example.com' }, 'c');
    const yes = await waitingApp({ email: 'yes@example.com' }, 'd');
    await approveApplication(yes.id, { code: 'YESCODE', bountyCents: 500, discountCents: 0 });
    expect(await cleanApplications(new Date(NOW.getTime() + 29 * 86_400_000))).toBe(0);
    expect(await cleanApplications(new Date(NOW.getTime() + 31 * 86_400_000))).toBe(2);
    expect((await pg.query('SELECT status FROM partner_applications ORDER BY status')).rows).toEqual([{ status: 'approved' }, { status: 'waiting' }]);
  });
});

describe('the emails', () => {
  it('the confirm email is fixed words: nothing the applicant typed is in it', () => {
    const source = readFileSync(join('lib', 'partner-applications.ts'), 'utf8');
    const fn = source.slice(source.indexOf('export function applyConfirmMail'), source.indexOf('/** To the owner'));
    expect(fn).toContain('applyConfirmMail(to: string, url: string)');
    const mail = applyConfirmMail('agent@example.com', 'https://x/confirm');
    expect(mail.to).toBe('agent@example.com');
    expect(mail.text).not.toContain('Pine');
  });

  it('the owner hears who applied and where to decide', async () => {
    const app = await waitingApp({ phone: '909 555 1234' });
    const mail = applicationWaitingMail('neal@example.com', app, SITE);
    expect(mail.subject).toBe('Partner application: Pine Realty');
    expect(mail.text).toContain('agent@example.com');
    expect(mail.text).toContain('+19095551234');
    expect(mail.text).toContain(`${SITE}/partners/admin#applications`);
  });

  it('the new partner gets their code, link and private page; marketing gets who to follow up with, never the private page', async () => {
    const app = await waitingApp();
    const done = await approveApplication(app.id, { code: 'PINEREALTY', bountyCents: 500, discountCents: 0 });
    if (!done.ok) throw new Error('setup');
    const welcome = partnerWelcomeMail(done.application, done.partner, SITE, false);
    expect(welcome.to).toBe('agent@example.com');
    expect(welcome.text).toContain(`${SITE}/r/PINEREALTY`);
    expect(welcome.text).toContain(`${SITE}/partners/PINEREALTY/${done.partner.key}`);
    expect(welcome.text).toContain('You earn $5 for each new paid text alert subscriber');
    expect(welcome.text).toContain('/partner-terms');
    expect(welcome.text).not.toContain('/hosts?ref=');
    expect(partnerWelcomeMail(done.application, done.partner, SITE, true).text).toContain(`${SITE}/hosts?ref=PINEREALTY`);
    const note = partnerApprovedMail('hello@example.com', done.application, done.partner, SITE);
    expect(note.text).toContain('Where they share: My real estate clients');
    expect(note.text).toContain('agent@example.com');
    // The private numbers page works like a password. It goes to the partner only.
    expect(note.text + note.html).not.toContain(done.partner.key);
  });
});

describe('partner applications in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('only the owner can approve or decline, and marketing is told only after approval', () => {
    const admin = read('app', 'api', 'partners', 'admin', 'route.ts');
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'approve'"));
    expect(admin.indexOf('partnerApprovedMail(')).toBeGreaterThan(admin.indexOf("action === 'approve'"));
    const decline = admin.slice(admin.indexOf("if (action === 'decline')"), admin.indexOf("if (action === 'on'"));
    expect(decline).not.toMatch(/sendMail|Mail\(/);
    // The public routes never send the marketing note or make a partner.
    for (const f of [['app', 'api', 'partners', 'apply', 'route.ts'], ['app', 'api', 'partners', 'apply', 'confirm', 'route.ts']]) expect(read(...f)).not.toMatch(/partnerApprovedMail|approveApplication|createPartner/);
  });

  it('opening the emailed link sends nothing in by itself, and the form has a trap field for scripts', () => {
    const page = read('app', 'partner-program', 'confirm', 'page.tsx');
    expect(page).not.toMatch(/confirmApplication/);
    expect(page).toContain('<form method="post" action="/api/partners/apply/confirm"');
    expect(page).toContain('robots: { index: false, follow: false }');
    expect(read('app', 'partner-program', 'apply-form.tsx')).toContain('name="website"');
    expect(read('app', 'api', 'partners', 'apply', 'route.ts')).toContain("if (String(form.get('website') ?? '') !== '') return say(SENT);");
  });
});
