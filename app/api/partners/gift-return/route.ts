import { noteProblem } from '@/lib/db';
import { fulfilGiftPurchase } from '@/lib/host-gifts';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { partnerByCode } from '@/lib/partners';
import { fetchRawSession } from '@/lib/stripe';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** How long after paying this address still leads back to the partner's private page. */
const WINDOW_MS = 2 * 3600 * 1000;

/** Where Stripe sends a partner after paying for gifts. Makes the gift links and shows them. */
export async function GET(request: Request) {
  if (!hostsOn()) return notFound404();
  try {
    const session = await fetchRawSession(new URL(request.url).searchParams.get('session_id') ?? '');
    const code = session ? await fulfilGiftPurchase(session) : null;
    const partner = code ? await partnerByCode(code, true) : null;
    const age = session ? Date.now() - Number(session.created) * 1000 : Infinity;
    // An old address in a browser's history does not open anyone's private page.
    if (!partner || age < 0 || age > WINDOW_MS) return go(request, '/partner-program');
    return go(request, `/partners/${partner.code}/${partner.key}?gift=ok#gifts`);
  } catch (e) {
    await noteProblem('gift-return', e instanceof Error ? e.message : 'unknown error');
    return go(request, '/partner-program');
  }
}
