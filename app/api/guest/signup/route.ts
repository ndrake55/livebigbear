import { noteProblem } from '@/lib/db';
import { canReceiveMail } from '@/lib/email-check';
import { guestConfirmMail } from '@/lib/guest-send';
import { guestCodeText, guestConfirmToken, guestManageToken, reserveSiteSegments, startGuestEmail, startGuestSms, textsOfferedFor } from '@/lib/guests';
import { notFound404 } from '@/lib/host-http';
import { hostAllow, hostBySlug, hostLive, hostsOn } from '@/lib/hosts';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { isSmsConfigured, normalizePhone, sendText } from '@/lib/sms';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * A guest asks for road alerts for their stay, from a host's guest page. Email: we send a link to
 * confirm. Text: the consent box must be ticked, and we text a code to prove the number is theirs.
 * Free alerts are only given on the page of a host whose plan is running.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const now = new Date();
  const form = await request.formData().catch(() => null);
  const host = form ? await hostBySlug(form.get('slug')).catch(() => null) : null;
  if (!form || !host) return go(request, '/');
  const back = (state: string, extra = '') => go(request, `/p/${host.slug}?alerts=${state}${extra}#alerts`);
  const problem = (text: string) => back('problem', `&why=${encodeURIComponent(text)}`);
  // A field people never see. Only a script fills it in.
  if (String(form.get('website') ?? '') !== '') return back('check-email');
  try {
    if (!hostLive(host, now)) return problem('Alerts are not available on this page right now.');
    if (!(await hostAllow(`guest-signup-ip:${fingerprint(clientIp(request))}`, 10, 3600, now))) return problem('Too many tries from here. Please wait an hour and try again.');
    if (!(await hostAllow(`guest-signup-host:${host.id}`, 60, 86_400, now))) return problem('Alerts are busy on this page today. Please try again tomorrow.');

    if (form.get('channel') === 'sms') {
      if (!isSmsConfigured() || !(await textsOfferedFor(host, now))) return problem('Texts are not available on this page right now. Please use email instead.');
      const phone = normalizePhone(form.get('phone'));
      // Codes cost money and land on someone's phone, so they are limited per number, per page and for the site.
      if (phone && !(await hostAllow(`guest-code-phone:${fingerprint(phone)}`, 3, 3600, now))) return problem('Too many codes sent to this number. Please wait an hour and try again.');
      if (!(await hostAllow(`guest-code-host:${host.id}`, 30, 86_400, now))) return problem('Texts are busy on this page today. Please use email instead.');
      const started = await startGuestSms(host, { phone: form.get('phone'), days: form.get('days'), consent: form.get('consent') }, now);
      if (!started.ok) return problem(started.problem);
      if (!(await reserveSiteSegments(1, now))) return problem('Texts are busy today. Please use email instead.');
      await sendText(started.guest.phone, guestCodeText(started.code ?? ''));
      return back('code', `&g=${encodeURIComponent(guestManageToken(started.guest.id))}`);
    }

    if (!isMailConfigured()) return problem('Email alerts are not available right now.');
    const started = await startGuestEmail(host, { email: form.get('email'), days: form.get('days') }, now);
    if (!started.ok) return problem(started.problem);
    if (!(await hostAllow('guest-confirm-all', 300, 86_400, now))) return problem('Alerts are busy today. Please try again tomorrow.');
    if (!(await canReceiveMail(started.guest.email).catch(() => true))) return problem('That email address does not look like it can receive mail. Check the spelling.');
    await sendMail(guestConfirmMail(started.guest, host, `${siteUrl()}/guest/confirm?token=${encodeURIComponent(guestConfirmToken(started.guest.id))}`));
    return back('check-email');
  } catch (e) {
    await noteProblem('guest-signup', e instanceof Error ? e.message : 'unknown error');
    return problem('Something went wrong on our side. Please try again in a minute.');
  }
}
