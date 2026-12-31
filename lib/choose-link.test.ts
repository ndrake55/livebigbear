import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { announceChoose, announcePending, announceText, CHOOSE_CODE_LENGTH, chooseLink, makeChooseCode, resetChooseTablesForTests, subscriberForCode, welcomeTextFor, withChooseLink } from './choose-link';
import { setSqlForTests, type Sql } from './db';
import type { Mail } from './mailer';
import { DEFAULT_PREFS } from './prefs';
import { ensureEmailTables, resetEmailTablesForTests } from './subscribers';
import { ensureTextTables, resetTextTablesForTests, textOnce, verifyPhone } from './text-plan';

let pg: PGlite;
let sql: Sql;
beforeAll(async () => {
  process.env.EMAIL_TOKEN_SECRET = 'test-secret';
  pg = new PGlite();
  sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  setSqlForTests(sql);
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  // Test database only: start each case from nothing.
  await pg.exec('DROP TABLE IF EXISTS text_choose_links; DROP TABLE IF EXISTS text_log; DROP TABLE IF EXISTS text_codes; DROP TABLE IF EXISTS email_subscribers; DROP TABLE IF EXISTS email_rate;');
  resetEmailTablesForTests();
  resetTextTablesForTests();
  resetChooseTablesForTests();
  await ensureEmailTables();
  await ensureTextTables();
});

// A Saturday, 10 AM Pacific.
const NOW = new Date('2027-01-16T10:00:00-08:00');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
async function person(email: string, phone: string, prefs: Partial<typeof DEFAULT_PREFS> = {}, status = 'confirmed'): Promise<string> {
  const id = String((await sql`INSERT INTO email_subscribers (email, status, confirmed_at, prefs) VALUES (${email}, ${status}, now(), ${JSON.stringify({ ...DEFAULT_PREFS, quietFrom: 0, quietTo: 0, ...prefs })}::jsonb) RETURNING id`)[0].id);
  await sql`UPDATE email_subscribers SET phone = ${phone}, phone_verified_at = now(), text_status = 'active', texts_stopped = false WHERE email = ${email}`;
  return id;
}
const ALERT = 'Live Big Bear: Hwy 330 CLOSED. livebigbear.com Reply STOP to end.';

describe('the short link', () => {
  it('opens for its owner for seven days, then stops', async () => {
    const id = await person('a@example.com', '+19095550001');
    const code = await makeChooseCode(id, NOW);
    expect(code).toMatch(new RegExp(`^[A-HJKMNP-Z2-9]{${CHOOSE_CODE_LENGTH}}$`));
    expect(chooseLink(code)).toBe(`livebigbear.com/a/${code}`);
    expect(await subscriberForCode(code, days(6))).toBe(id);
    expect(await subscriberForCode(code.toLowerCase(), days(6))).toBe(id);
    expect(await subscriberForCode(code, days(8))).toBeNull();
    for (const bad of ['', 'short', `${code}X`, "'; DROP TABLE x;--", code.replace(/.$/, '!')]) expect(await subscriberForCode(bad, NOW)).toBeNull();
  });

  it('stops working when the person is no longer on the text plan', async () => {
    const id = await person('a@example.com', '+19095550001');
    const code = await makeChooseCode(id, NOW);
    await sql`UPDATE email_subscribers SET text_status = 'canceled' WHERE id = ${id}::bigint`;
    expect(await subscriberForCode(code, NOW)).toBeNull();
  });

  it('expired links are cleared out when a new one is made', async () => {
    const id = await person('a@example.com', '+19095550001');
    await makeChooseCode(id, NOW);
    await makeChooseCode(id, days(10));
    expect((await sql`SELECT count(*)::int AS n FROM text_choose_links`)[0].n).toBe(1);
  });
});

describe('where the link goes', () => {
  it('rides on an alert text about once a month, in place of the plain site address', async () => {
    const id = await person('a@example.com', '+19095550001');
    const first = await withChooseLink(id, ALERT, NOW);
    expect(first).toMatch(/^Live Big Bear: Hwy 330 CLOSED\. Choose your alerts: livebigbear\.com\/a\/[A-Z2-9]{10} Reply STOP to end\.$/);
    // The next texts that month are left alone.
    expect(await withChooseLink(id, ALERT, days(1))).toBe(ALERT);
    expect(await withChooseLink(id, ALERT, days(29))).toBe(ALERT);
    expect(await withChooseLink(id, ALERT, days(31))).toContain('Choose your alerts:');
  });

  it('leaves a text alone when it has no site address to swap, or the person is unknown', async () => {
    const id = await person('a@example.com', '+19095550001');
    const code = 'Live Big Bear: your code is 123456.';
    expect(await withChooseLink(id, code, NOW)).toBe(code);
    expect(await withChooseLink('999', ALERT, NOW)).toBe(ALERT);
  });

  it('an alert sent through the usual path carries it, and the alert still goes if the link cannot be made', async () => {
    const id = await person('a@example.com', '+19095550001');
    const sent: string[] = [];
    const run = { sent: 0, failed: 0, capped: 0 };
    await textOnce({ id, phone: '+19095550001', prefs: DEFAULT_PREFS }, 'closed', '2027-01-16', ALERT, async (_to, body) => void sent.push(body), run);
    await textOnce({ id, phone: '+19095550001', prefs: DEFAULT_PREFS }, 'reopened', '2027-01-16', ALERT, async (_to, body) => void sent.push(body), run);
    expect(sent[0]).toContain('Choose your alerts: livebigbear.com/a/');
    expect(sent[1]).toBe(ALERT);
    expect(run.sent).toBe(2);
  });

  it('the welcome text carries it, with the wording carriers expect', async () => {
    const id = await person('a@example.com', '+19095550001');
    const text = await welcomeTextFor(id, NOW);
    expect(text).toMatch(/Choose your alerts: livebigbear\.com\/a\/[A-Z2-9]{10} Msg and data rates may apply\. Reply STOP to end, HELP for help\.$/);
    // Having just had the link, their next alert does not repeat it.
    expect(await withChooseLink(id, ALERT, days(1))).toBe(ALERT);
    expect(readFileSync(join('lib', 'text-plan.ts'), 'utf8')).toContain('welcomeTextFor(id)');
    void verifyPhone;
  });
});

describe('the one-off announcement', () => {
  const run = async (now = NOW) => {
    const texts: { to: string; body: string }[] = [];
    const mails: Mail[] = [];
    const out = await announceChoose(now, { text: async (to, body) => void texts.push({ to, body }), mail: async (m) => void mails.push(m), mailOn: true });
    return { out, texts, mails };
  };

  it('sends one text and one email each, and never twice', async () => {
    await person('a@example.com', '+19095550001');
    await person('text-abc@text.invalid', '+19095550002');
    await person('pending@example.com', '+19095550003', {}, 'pending');
    expect(await announcePending()).toBe(3);
    const first = await run();
    expect(first.out).toEqual({ texts: 3, emails: 1, waiting: 0, failed: 0 });
    expect(first.mails[0].to).toBe('a@example.com');
    expect(first.mails[0].text).toContain('/alerts/manage?token=');
    expect(first.mails[0].text).toContain('/alerts/unsubscribe?token=');
    expect(first.texts[0].body.length).toBeLessThanOrEqual(160);
    expect(announceText('ABCDEFGHJK').length).toBeLessThanOrEqual(160);
    expect(await announcePending()).toBe(0);
    expect((await run()).out).toEqual({ texts: 0, emails: 0, waiting: 0, failed: 0 });
    // It does not count against anyone's daily limit.
    expect((await sql`SELECT count(*)::int AS n FROM text_log`)[0].n).toBe(0);
  });

  it('leaves people inside their quiet hours, or paused, for a later press', async () => {
    await person('night@example.com', '+19095550001', { quietFrom: 9, quietTo: 12 });
    await person('paused@example.com', '+19095550002', { pauseUntil: '2027-02-01' });
    const first = await run();
    expect(first.out).toMatchObject({ texts: 0, emails: 0, waiting: 2 });
    const later = await run(new Date('2027-01-16T14:00:00-08:00'));
    expect(later.out).toMatchObject({ texts: 1, waiting: 1 });
  });

  it('people who stopped texts, or are not on the plan, get nothing', async () => {
    const id = await person('stopped@example.com', '+19095550001');
    await sql`UPDATE email_subscribers SET texts_stopped = true WHERE id = ${id}::bigint`;
    await sql`INSERT INTO email_subscribers (email, status, confirmed_at) VALUES ('emailonly@example.com', 'confirmed', now())`;
    expect((await run()).out).toEqual({ texts: 0, emails: 0, waiting: 0, failed: 0 });
  });
});

describe('"Choose your alerts" in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('the short link page and its save route touch only the text choices', () => {
    const page = read('app', 'a', '[code]', 'page.tsx');
    expect(page).toContain("robots: { index: false, follow: false }");
    expect(page).not.toMatch(/TextPlan|portal|person\.email|person\.phone|textState/);
    const save = read('app', 'api', 'text', 'choose', 'route.ts');
    expect(save).toContain('...normalizePrefs(person.prefs),');
    expect(save).not.toMatch(/\broads:|\bdays:|\bpauseUntil:|\bmorning:|\bclosures:|createPortal|changePhone|verifyLink/);
  });

  it('billing still needs the full signed link, which a short code is not', () => {
    for (const f of ['portal', 'phone', 'verify']) expect(read('app', 'api', 'text', f, 'route.ts')).toContain('formAndOwner(request)');
    expect(read('lib', 'text-http.ts')).toContain("verifyLink('manage', token)");
  });

  it('every alert email has the line, and only the owner can send the announcement', () => {
    const mail = read('lib', 'storm-mail.ts');
    expect(mail).toContain('>Choose your alerts</a>');
    expect(mail).toContain('`Choose your alerts: ${manageUrl}`');
    const admin = read('app', 'api', 'partners', 'admin', 'route.ts');
    expect(admin.indexOf('adminCookieOk(')).toBeLessThan(admin.indexOf("action === 'announce-choose'"));
    // Nothing on a schedule sends it.
    expect(read('app', 'api', 'cron', 'poll', 'route.ts')).not.toContain('announceChoose');
  });
});
