import { randomBytes } from 'node:crypto';
import { getSql } from './db';
import { isMailConfigured, type Mail, sendMail, siteUrl } from './mailer';
import { isQuiet } from './prefs';
import { sendText } from './sms';
import { pacificParts } from './storm-mail';
import { ensureEmailTables } from './subscribers';
import { ensureTextTables, isTextOnly, readers } from './text-plan';
import { signLink } from './tokens';

/**
 * "Choose your alerts" (Dec 30, 2026). A text subscriber's settings sit behind a long signed
 * link, which is too long to put in a text. So a text carries a short private link instead:
 * livebigbear.com/a/ and ten characters. It opens one small page with that person's text choices
 * (what to text, how small a crash, quiet hours, daily limit) and nothing else.
 *
 * What keeps it safe:
 *  - It opens the text choices only. No billing, no phone number, no email address, no way to
 *    change who gets the texts.
 *  - It stops working after seven days. A new one is made each time a link goes out.
 *  - Ten characters from 32 is over a million billion possibilities, and only a handful are ever
 *    live, so guessing one is not practical.
 *
 * Where the link goes: on the welcome text, and then on about one text a month, riding along on a
 * text that was going out anyway. Never a text of its own, except the one announcement the owner
 * sends by hand (see announceChoose).
 */

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CHOOSE_CODE_LENGTH = 10;
export const CHOOSE_LINK_DAYS = 7;
export const CHOOSE_EVERY_DAYS = 30;
const DAY = 86_400_000;

let ready: Promise<void> | null = null;
export function ensureChooseTables(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    await ensureEmailTables();
    await ensureTextTables();
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS text_choose_links (
        code TEXT PRIMARY KEY,
        subscriber BIGINT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at TIMESTAMPTZ NOT NULL
      )`;
    // When this person was last sent a link by text, and when they were sent the one-off announcement.
    await sql`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS choose_link_at TIMESTAMPTZ`;
    await sql`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS choose_announced_at TIMESTAMPTZ`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
export const resetChooseTablesForTests = () => {
  ready = null;
};

const newCode = () => Array.from(randomBytes(CHOOSE_CODE_LENGTH), (b) => ALPHABET[b % ALPHABET.length]).join('');
export const chooseLink = (code: string) => `livebigbear.com/a/${code}`;

/** Makes a fresh short link for one subscriber and notes that they were sent one. Old links are cleared out. */
export async function makeChooseCode(subscriberId: string, now = new Date()): Promise<string> {
  await ensureChooseTables();
  const sql = getSql();
  await sql`DELETE FROM text_choose_links WHERE expires_at < ${now.toISOString()}::timestamptz`;
  const code = newCode();
  await sql`INSERT INTO text_choose_links (code, subscriber, created_at, expires_at) VALUES (${code}, ${subscriberId}::bigint, ${now.toISOString()}::timestamptz, ${new Date(now.getTime() + CHOOSE_LINK_DAYS * DAY).toISOString()}::timestamptz)`;
  await sql`UPDATE email_subscribers SET choose_link_at = ${now.toISOString()}::timestamptz WHERE id = ${subscriberId}::bigint`;
  return code;
}

/** Who a short link belongs to, if it is real, not expired, and they are still on the text plan. */
export async function subscriberForCode(code: unknown, now = new Date()): Promise<string | null> {
  const c = String(code ?? '').toUpperCase();
  if (c.length !== CHOOSE_CODE_LENGTH || [...c].some((ch) => !ALPHABET.includes(ch))) return null;
  await ensureChooseTables();
  const rows = await getSql()`
    SELECT l.subscriber FROM text_choose_links l JOIN email_subscribers s ON s.id = l.subscriber
    WHERE l.code = ${c} AND l.expires_at > ${now.toISOString()}::timestamptz AND s.text_status IN ('active', 'past_due')`;
  return rows[0] ? String(rows[0].subscriber) : null;
}

const SITE_TAIL = ' livebigbear.com Reply STOP to end.';
/**
 * About once a month, an alert text that was going out anyway carries the link in place of the
 * plain site address. Returns the text unchanged when it is not time, when the text has no site
 * address to swap, or when anything goes wrong: the alert itself always goes.
 */
export async function withChooseLink(subscriberId: string, body: string, now = new Date()): Promise<string> {
  try {
    if (!body.endsWith(SITE_TAIL)) return body;
    await ensureChooseTables();
    const rows = await getSql()`SELECT choose_link_at FROM email_subscribers WHERE id = ${subscriberId}::bigint`;
    if (!rows[0]) return body;
    const last = rows[0].choose_link_at ? new Date(rows[0].choose_link_at).getTime() : 0;
    if (now.getTime() - last < CHOOSE_EVERY_DAYS * DAY) return body;
    const code = await makeChooseCode(subscriberId, now);
    return `${body.slice(0, -SITE_TAIL.length)} Choose your alerts: ${chooseLink(code)} Reply STOP to end.`;
  } catch {
    return body;
  }
}

/** The welcome text carriers expect, with the link. Falls back to no link if one cannot be made. */
export async function welcomeTextFor(subscriberId: string, now = new Date()): Promise<string> {
  const tail = 'Msg and data rates may apply. Reply STOP to end, HELP for help.';
  try {
    const code = await makeChooseCode(subscriberId, now);
    return `Live Big Bear: text alerts are on for road closures, chain controls and your morning summary. Choose your alerts: ${chooseLink(code)} ${tail}`;
  } catch {
    return `Live Big Bear: text alerts are on. You will get road closures, chain control changes and your morning summary. ${tail}`;
  }
}

export const announceText = (code: string) => `Live Big Bear: new. You can now choose which alerts you get by text, including crashes. Choose your alerts: ${chooseLink(code)} Reply STOP to end.`;

export function announceMail(to: string, manageUrl: string, unsubscribeUrl: string): Mail {
  const text = [
    'You can now choose exactly which Live Big Bear alerts you get by text.',
    '',
    'New: crashes. You start on the quietest setting, a text only when every lane of a road is blocked. You can turn that up to any lane blocked, or every crash on the highways. Your quiet hours and daily limit still apply.',
    '',
    'New: backups. You get a text when a drive up or down the hill is running an hour or more slower than usual. You can make that 30 or 15 minutes, or turn it off.',
    '',
    `Choose your alerts: ${manageUrl}`,
    '',
    'Nothing changes unless you change it.',
    '',
    `Stop these emails: ${unsubscribeUrl}`,
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F2F5F8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12202E">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:24px">
<p style="margin:0 0 6px;font-size:20px;font-weight:800">Live Big Bear</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5">You can now choose exactly which alerts you get by text.</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5"><strong>New: crashes.</strong> You start on the quietest setting, a text only when every lane of a road is blocked. You can turn that up to any lane blocked, or every crash on the highways. Your quiet hours and daily limit still apply.</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5"><strong>New: backups.</strong> You get a text when a drive up or down the hill is running an hour or more slower than usual. You can make that 30 or 15 minutes, or turn it off.</p>
<p style="margin:0 0 18px"><a href="${manageUrl}" style="display:inline-block;background:#1F4E9C;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">Choose your alerts</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#4A5B6C">Nothing changes unless you change it. <a href="${unsubscribeUrl}" style="color:#4A5B6C">Unsubscribe from emails</a></p>
</div></body></html>`;
  return { to, subject: 'Choose your Live Big Bear text alerts', text, html };
}

export interface AnnounceRun {
  texts: number;
  emails: number;
  /** Left for another press: inside their quiet hours, or paused. */
  waiting: number;
  failed: number;
}

/** How many text subscribers have not had the announcement yet. */
export async function announcePending(): Promise<number> {
  await ensureChooseTables();
  return Number((await getSql()`SELECT count(*)::int AS n FROM email_subscribers WHERE text_status = 'active' AND phone_verified_at IS NOT NULL AND texts_stopped = false AND phone IS NOT NULL AND choose_announced_at IS NULL`)[0].n);
}

/**
 * The one-off announcement, sent only when the owner presses the button. Each text subscriber
 * gets one text and, if they have a real, confirmed email address, one email. Nobody gets it
 * twice: pressing again only reaches people who were skipped (quiet hours, or paused). The text
 * does not count against their daily limit.
 */
export async function announceChoose(now = new Date(), o: { text?: (to: string, body: string) => Promise<void>; mail?: (m: Mail) => Promise<void>; mailOn?: boolean } = {}): Promise<AnnounceRun> {
  await ensureChooseTables();
  const sql = getSql();
  const run: AnnounceRun = { texts: 0, emails: 0, waiting: 0, failed: 0 };
  const { date, hour } = pacificParts(now);
  const mailOn = o.mailOn ?? isMailConfigured();
  const site = siteUrl();
  for (const r of await readers()) {
    // Claimed first, so a second press, or a run that is cut off, cannot send it twice.
    if ((r.prefs.pauseUntil && date < r.prefs.pauseUntil) || isQuiet(r.prefs, hour)) {
      const left = await sql`SELECT 1 FROM email_subscribers WHERE id = ${r.id}::bigint AND choose_announced_at IS NULL`;
      if (left.length > 0) run.waiting++;
      continue;
    }
    const claimed = await sql`UPDATE email_subscribers SET choose_announced_at = ${now.toISOString()}::timestamptz WHERE id = ${r.id}::bigint AND choose_announced_at IS NULL RETURNING email, status`;
    if (claimed.length === 0) continue;
    try {
      await (o.text ?? sendText)(r.phone, announceText(await makeChooseCode(r.id, now)));
      run.texts++;
    } catch {
      run.failed++;
    }
    const email = String(claimed[0].email);
    if (mailOn && claimed[0].status === 'confirmed' && !isTextOnly(email)) {
      const year = 365 * 86_400;
      const manage = `${site}/alerts/manage?token=${encodeURIComponent(signLink('manage', r.id, year, now.getTime()))}`;
      const unsub = `${site}/alerts/unsubscribe?token=${encodeURIComponent(signLink('unsub', r.id, year, now.getTime()))}`;
      try {
        await (o.mail ?? sendMail)(announceMail(email, manage, unsub));
        run.emails++;
      } catch {
        run.failed++;
      }
    }
  }
  return run;
}
