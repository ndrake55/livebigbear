import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail, normalizeEmail } from '@/lib/email-check';
import { notFound404 } from '@/lib/host-http';
import { hostPreviewMail, previewToken, startHostPreview } from '@/lib/host-preview';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { clientIp } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

const SENT = { ok: true, message: 'Sent. Check your email for the link to your preview.' };

/**
 * "Email me this preview." Sends one email, to the address typed, with a link to a preview page.
 * Limited three ways: per visitor, per address and for the whole site in a day.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const say = (body: { ok: boolean; message: string }, status = 200) => NextResponse.json(body, { status });
  if (!isMailConfigured()) return say({ ok: false, message: 'Email is not set up yet. Please try again soon.' }, 503);
  const now = new Date();
  try {
    const form = await request.formData();
    if (String(form.get('website') ?? '') !== '') return say(SENT);
    if (!(await hostAllow(`host-preview-ip:${fingerprint(clientIp(request))}`, 5, 3600, now))) return say({ ok: false, message: 'Too many previews from here. Please wait an hour and try again.' }, 429);
    const typed = normalizeEmail(form.get('email'));
    // Over the limit for this address: say the same thing, send nothing.
    if (typed && !(await hostAllow(`host-preview-email:${fingerprint(typed)}`, 2, 86_400, now))) return say(SENT);
    const started = await startHostPreview({ name: form.get('name'), email: form.get('email'), color: form.get('color') }, now);
    if (!started.ok) return say({ ok: false, message: started.problem }, 400);
    if (!(await hostAllow('host-preview-all', 100, 86_400, now))) {
      await noteProblem('host-preview', 'More than 100 preview emails in a day. Previews are paused until tomorrow.');
      return say({ ok: false, message: 'Previews are busy right now. Please try again tomorrow.' }, 429);
    }
    if (!(await canReceiveMail(started.email).catch(() => true))) return say({ ok: false, message: 'That email address does not look like it can receive mail. Check the spelling.' }, 400);
    await sendMail(hostPreviewMail(started.email, `${siteUrl()}/hosts/demo?token=${encodeURIComponent(previewToken(started.preview.id))}`));
    return say(SENT);
  } catch (e) {
    await noteProblem('host-preview', e instanceof Error ? e.message : 'unknown error');
    return say({ ok: false, message: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}
