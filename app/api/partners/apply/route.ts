import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail } from '@/lib/email-check';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { applyConfirmMail, applyToken, startApplication } from '@/lib/partner-applications';
import { clientIp } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

const SENT = { ok: true, message: 'Check your email. Open the link we sent to send your application in. It works for 48 hours.' };

/**
 * The partner application form. Nothing reaches the owner from here: we email the applicant a
 * link, and the application only counts once that link is used. The answer is the same whether
 * or not the address has applied before.
 */
export async function POST(request: Request) {
  const say = (body: { ok: boolean; message: string }, status = 200) => NextResponse.json(body, { status });
  if (!isMailConfigured()) return say({ ok: false, message: 'Applications are not open yet. Please try again soon.' }, 503);
  try {
    const form = await request.formData();
    // A field people never see. Only a script fills it in.
    if (String(form.get('website') ?? '') !== '') return say(SENT);
    const started = await startApplication({ name: form.get('name'), email: form.get('email'), where: form.get('where'), phone: form.get('phone') }, fingerprint(clientIp(request)));
    if (!started.ok) return say({ ok: false, message: started.problem }, 400);
    if (!started.send) return say(SENT);
    if (!(await canReceiveMail(started.send.email).catch(() => true))) return say({ ok: false, message: 'That email address does not look like it can receive mail. Check the spelling.' }, 400);
    await sendMail(applyConfirmMail(started.send.email, `${siteUrl()}/partner-program/confirm?token=${encodeURIComponent(applyToken(started.send.id))}`));
    return say(SENT);
  } catch (e) {
    await noteProblem('partner-apply', e instanceof Error ? e.message : 'unknown error');
    return say({ ok: false, message: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}
