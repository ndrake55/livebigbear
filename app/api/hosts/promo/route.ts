import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { canReceiveMail } from '@/lib/email-check';
import { hostSessionCookie, startHostSignup } from '@/lib/host-billing';
import { promoByToken, promoOpen, redeemPromo } from '@/lib/host-promos';
import { countHost, notFound404, sendNewHostMails } from '@/lib/host-http';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { isMailConfigured } from '@/lib/mailer';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * A cabin owner claims a free promo spot: their cabin name and email, and they land on their host
 * page. There is no confirm-your-email step here (Dec 31, 2026, Neal's call after trying it: the
 * confirm email landed in junk and the extra steps were not worth it for a link he hands out
 * himself). The spot is taken in this request, so only a posted form can use one, never just
 * opening the link.
 *
 * What stands in for the confirm step: the address is checked for spelling and for a mail server,
 * a welcome email goes to it, and the dashboard shows it with a note to check it, because that
 * address is how they sign in next time.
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
    const done = await redeemPromo(started.signup, now);
    if (!done.ok) return back(done.why === 'full' ? 'full' : done.why === 'exists' ? 'exists' : 'error');
    // The welcome email carries their guest link and how to sign in again. If it fails, they are still in.
    await sendNewHostMails({ host: done.host, isNew: true }).catch(() => undefined);
    await countHost('Host signed up');
    await countHost('Host promo claimed');
    const res = NextResponse.redirect(new URL('/hosts/dashboard?say=welcomefree', request.url), 303);
    res.headers.set('Set-Cookie', hostSessionCookie(done.host.id));
    return res;
  } catch (e) {
    await noteProblem('promo-claim', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
}

export const GET = () => NextResponse.json({ error: 'Use the link you were given.' }, { status: 405 });
