import { noteProblem } from '@/lib/db';
import { normalizeEmail } from '@/lib/email-check';
import { loginToken } from '@/lib/host-billing';
import { notFound404 } from '@/lib/host-http';
import { hostLoginMail } from '@/lib/host-mail';
import { hostAllow, hostByEmail, hostsOn } from '@/lib/hosts';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * "Email me a link": how a host signs in. The next page says the same thing whether or not the
 * address belongs to a host, so it cannot be used to find out who is one.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const now = new Date();
  try {
    const email = normalizeEmail((await request.formData()).get('email'));
    const ipOk = await hostAllow(`host-login-ip:${fingerprint(clientIp(request))}`, 10, 3600, now);
    if (email && ipOk && isMailConfigured() && (await hostAllow(`host-login-email:${fingerprint(email)}`, 5, 3600, now))) {
      const host = await hostByEmail(email);
      if (host) await sendMail(hostLoginMail(host.email, `${siteUrl()}/api/hosts/enter?token=${encodeURIComponent(loginToken(host.id))}`));
    }
  } catch (e) {
    await noteProblem('host-login', e instanceof Error ? e.message : 'unknown error');
  }
  return go(request, '/hosts/check-email');
}
