import { noteProblem } from '@/lib/db';
import { hostFromCookies } from '@/lib/host-billing';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { siteUrl } from '@/lib/mailer';
import { createPortal } from '@/lib/stripe';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** "Billing": Stripe's own page, where a host updates a card, switches tier, cancels or finds receipts. */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const host = await hostFromCookies(request.headers.get('cookie')).catch(() => null);
  if (!host) return go(request, '/hosts/login');
  if (!host.customer) return go(request, '/hosts/dashboard?say=nobilling');
  try {
    return Response.redirect(await createPortal(host.customer, `${siteUrl()}/hosts/dashboard`), 303);
  } catch (e) {
    await noteProblem('host-portal', e instanceof Error ? e.message : 'unknown error');
    return go(request, '/hosts/dashboard?say=error');
  }
}
