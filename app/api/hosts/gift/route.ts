import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail } from '@/lib/email-check';
import { confirmToken, startHostSignup } from '@/lib/host-billing';
import { giftByToken, giftUsable } from '@/lib/host-gifts';
import { notFound404 } from '@/lib/host-http';
import { hostConfirmMail } from '@/lib/host-mail';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * A cabin owner starts redeeming a gift link: their cabin name and email. We email a link to
 * confirm the address, the same as a paid signup, and the gift is only used up once that link is
 * opened and the button pressed.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const token = String(form?.get('token') ?? '');
  const back = (say: string) => go(request, `/hosts/gift?token=${encodeURIComponent(token)}&say=${say}`);
  try {
    const found = await giftByToken(token);
    if (!form || !found || !giftUsable(found.gift)) return back('used');
    if (!isMailConfigured()) return back('error');
    const now = new Date();
    if (!(await hostAllow(`gift-redeem-ip:${fingerprint(clientIp(request))}`, 10, 3600, now))) return back('error');
    const started = await startHostSignup({ name: form.get('name'), email: form.get('email'), tier: found.gift.tier, pass: found.gift.pass, color: form.get('color'), gift: found.gift }, now);
    if (!started.ok) return back(/name/i.test(started.problem) ? 'name' : 'email');
    // This address already has a host page: a gift cannot be added to it from here.
    if (started.kind === 'login') return back('exists');
    if (!(await canReceiveMail(started.signup.email).catch(() => true))) return back('email');
    await sendMail(hostConfirmMail(started.signup, `${siteUrl()}/hosts/confirm?token=${encodeURIComponent(confirmToken(started.signup.id))}`, found.partner.name));
    return back('sent');
  } catch (e) {
    await noteProblem('gift-redeem', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
}

export const GET = () => NextResponse.json({ error: 'Use the gift link you were given.' }, { status: 405 });
