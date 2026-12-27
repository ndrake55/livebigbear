import { getSql } from './db';
import { isDisposable, normalizeEmail } from './email-check';
import { cleanHostName, DEFAULT_HOST_COLOR, HOST_COLORS } from './host-rules';
import { ensureHostTables } from './hosts';
import type { Mail } from './mailer';
import { fingerprint, signLink, verifyLink } from './tokens';

/**
 * "Email me this preview" on the hosts page (step 4, Dec 27, 2026). Someone trying the page out
 * can send themselves a link to a full-size guest page with their name on it, to open on their
 * phone or show a partner. It is by email only, and only to the address they type.
 *
 * A preview is not a host: no account, no guest address, no alerts. The typed name appears on the
 * preview page and nowhere in the email, so the form cannot be used to send someone else a
 * message of the sender's choosing.
 */
export const PREVIEW_DAYS = 7;

export interface HostPreviewRow {
  id: string;
  name: string;
  color: string;
}

export type PreviewStart = { ok: true; preview: HostPreviewRow; email: string } | { ok: false; problem: string };

export async function startHostPreview(input: { name: unknown; email: unknown; color: unknown }, now = new Date()): Promise<PreviewStart> {
  const named = cleanHostName(input.name);
  if (!named.ok) return named;
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, problem: 'Enter a valid email address.' };
  if (isDisposable(email)) return { ok: false, problem: 'Please use an email address you keep, not a temporary one.' };
  const color = typeof input.color === 'string' && HOST_COLORS[input.color] ? input.color : DEFAULT_HOST_COLOR;
  await ensureHostTables();
  const rows = await getSql()`
    INSERT INTO host_previews (display_name, brand_color, email_fp, created_at)
    VALUES (${named.name}, ${color}, ${fingerprint(email)}, ${now.toISOString()}::timestamptz)
    RETURNING id`;
  return { ok: true, preview: { id: String(rows[0].id), name: named.name, color }, email };
}

export const previewToken = (id: string, now = Date.now()) => signLink('host-preview', id, PREVIEW_DAYS * 86_400, now);

/** The preview a link points at, or null when the link is forged, expired or cleaned up. */
export async function previewByToken(token: string | null | undefined, now = Date.now()): Promise<HostPreviewRow | null> {
  let id: string | null = null;
  try {
    id = verifyLink('host-preview', token, now);
  } catch {
    return null;
  }
  if (!id) return null;
  await ensureHostTables();
  const rows = await getSql()`SELECT id, display_name, brand_color FROM host_previews WHERE id = ${id}::bigint`;
  return rows[0] ? { id: String(rows[0].id), name: String(rows[0].display_name), color: String(rows[0].brand_color || DEFAULT_HOST_COLOR) } : null;
}

/** Fixed words only. Nothing the sender typed is in this email. */
export function hostPreviewMail(to: string, url: string): Mail {
  const text = [
    'Here is the guest road page preview you asked for on Live Big Bear:',
    url,
    '',
    `It shows the roads into Big Bear as they are right now, with the name you typed at the top. The link works for ${PREVIEW_DAYS} days.`,
    '',
    'If you did not ask for this, ignore this email. You will not hear from us again.',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F2F5F8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12202E">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:24px">
<p style="margin:0 0 6px;font-size:20px;font-weight:800">Live Big Bear</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5">Here is the guest road page preview you asked for. It shows the roads into Big Bear as they are right now, with the name you typed at the top.</p>
<p style="margin:0 0 18px"><a href="${url}" style="display:inline-block;background:#1F4E9C;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">Open my preview</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#4A5B6C">The link works for ${PREVIEW_DAYS} days. If you did not ask for this, ignore this email. You will not hear from us again.</p>
</div></body></html>`;
  return { to, subject: 'Your guest road page preview', text, html };
}
