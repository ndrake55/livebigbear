import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail, normalizeEmail } from '@/lib/email-check';
import { confirmToken, hostSignupOpen, loginToken, startHostSignup } from '@/lib/host-billing';
import { countHost, notFound404 } from '@/lib/host-http';
import { hostConfirmMail, hostLoginMail } from '@/lib/host-mail';
import { hostTerms } from '@/lib/host-referrals';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { refFromCookies } from '@/lib/partners';
import { sendMail, siteUrl } from '@/lib/mailer';
import { clientIp } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

const SENT = { ok: true, message: 'Check your email. We sent a link to finish signing up. It works for 48 hours.' };

/**
 * Step one of host signup: name, email, tier and pass. Nothing is charged and no page is made
 * here. We email a link; payment comes after it is clicked. The answer is the same whether or not
 * the address already has a host account, so the form cannot be used to find out who is a host.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const say = (body: { ok: boolean; message: string }, status = 200) => NextResponse.json(body, { status });
  const now = new Date();
  if (!hostSignupOpen(now)) return say({ ok: false, message: 'Signup is not open yet. Please try again soon.' }, 503);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return say({ ok: false, message: 'Please fill in the form and try again.' }, 400);
  }
  // A field people never see. Only a script fills it in.
  if (String(form.get('website') ?? '') !== '') return say(SENT);
  try {
    const ip = fingerprint(clientIp(request));
    if (!(await hostAllow(`host-signup-ip:${ip}`, 6, 3600, now))) return say({ ok: false, message: 'Too many tries from here. Please wait an hour and try again.' }, 429);
    const typed = normalizeEmail(form.get('email'));
    if (typed && !(await hostAllow(`host-signup-email:${fingerprint(typed)}`, 3, 86_400, now))) return say(SENT);
    // A code from a partner (a real estate agent, say): typed in the form, or remembered from
    // their link. It only counts when that partner is set up to refer hosts. A typed code that
    // is not one is said so, so nobody pays full price believing a discount applied.
    const typedCode = String(form.get('code') ?? '').trim();
    const typedTerms = typedCode ? await hostTerms(typedCode) : null;
    if (typedCode && !typedTerms) return say({ ok: false, message: 'That code is not one we know for cabin hosts. Check it, or leave the box empty.' }, 400);
    const terms = typedTerms ?? (await hostTerms(refFromCookies(request.headers.get('cookie'))));
    const started = await startHostSignup({ name: form.get('name'), email: form.get('email'), tier: form.get('tier'), pass: form.get('pass'), color: form.get('color'), ref: terms?.partner.code }, now);
    if (!started.ok) return say({ ok: false, message: started.problem }, 400);
    // A ceiling on signup emails for the whole site, so a flood cannot hurt the sending address.
    if (!(await hostAllow('host-signup-all', 100, 86_400, now))) {
      await noteProblem('host-signup', 'More than 100 host signup emails in a day. New signups are paused until tomorrow.');
      return say({ ok: false, message: 'Signup is busy right now. Please try again tomorrow.' }, 429);
    }
    const site = siteUrl();
    if (started.kind === 'login') {
      await sendMail(hostLoginMail(started.host.email, `${site}/api/hosts/enter?token=${encodeURIComponent(loginToken(started.host.id))}`));
      return say(SENT);
    }
    if (!(await canReceiveMail(started.signup.email).catch(() => true))) return say({ ok: false, message: 'That email address does not look like it can receive mail. Check the spelling.' }, 400);
    await sendMail(hostConfirmMail(started.signup, `${site}/hosts/confirm?token=${encodeURIComponent(confirmToken(started.signup.id))}`));
    await countHost('Host signup started');
    return say(SENT);
  } catch (e) {
    await noteProblem('host-signup', e instanceof Error ? e.message : 'unknown error');
    return say({ ok: false, message: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}
