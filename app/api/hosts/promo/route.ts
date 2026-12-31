import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail } from '@/lib/email-check';
import { confirmToken, startHostSignup } from '@/lib/host-billing';
import { promoByToken, promoOpen } from '@/lib/host-promos';
import { notFound404 } from '@/lib/host-http';
import { hostPromoConfirmMail } from '@/lib/host-mail';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * A cabin owner starts claiming a free promo spot: their cabin name and email. We email a link to
 * confirm the address, the same as a paid signup. No spot is used here. It is used only once that
 * link is opened and the button pressed.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const token = String(form?.get('token') ?? '');
  const back = (say: string) => go(request, `/hosts/promo?token=${encodeURIComponent(token)}&say=${say}`);
  try {
    const promo = await promoByToken(token);
    if (!form || !promo || !promoOpen(promo)) return back('full');
    if (!isMailConfigured()) return back('error');
    const now = new Date();
    if (!(await hostAllow(`promo-claim-ip:${fingerprint(clientIp(request))}`, 10, 3600, now))) return back('error');
    const started = await startHostSignup({ name: form.get('name'), email: form.get('email'), tier: promo.tier, pass: promo.pass, color: form.get('color'), promo }, now);
    if (!started.ok) return back(/name/i.test(started.problem) ? 'name' : 'email');
    // This address already has a host page: a free spot is for a new host.
    if (started.kind === 'login') return back('exists');
    if (!(await canReceiveMail(started.signup.email).catch(() => true))) return back('email');
    await sendMail(hostPromoConfirmMail(started.signup, `${siteUrl()}/hosts/confirm?token=${encodeURIComponent(confirmToken(started.signup.id))}`));
    return back('sent');
  } catch (e) {
    await noteProblem('promo-claim', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
}

export const GET = () => NextResponse.json({ error: 'Use the link you were given.' }, { status: 405 });
