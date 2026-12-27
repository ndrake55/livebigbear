import { noteProblem } from '@/lib/db';
import { hostFromCookies } from '@/lib/host-billing';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { endTrialNow } from '@/lib/stripe';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/**
 * "Start my plan now": a host on the free trial ends it early, which charges their card and
 * lifts the trial's limit on guest texts. Stripe then tells the host webhook, which marks the
 * plan as running.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const host = await hostFromCookies(request.headers.get('cookie')).catch(() => null);
  if (!host) return go(request, '/hosts/login');
  if (host.status !== 'trialing' || !host.subscription) return go(request, '/hosts/dashboard#plan');
  try {
    await endTrialNow(host.subscription);
    return go(request, '/hosts/dashboard?say=started#plan');
  } catch (e) {
    await noteProblem('host-start-now', e instanceof Error ? e.message : 'unknown error');
    return go(request, '/hosts/dashboard?say=error#plan');
  }
}
