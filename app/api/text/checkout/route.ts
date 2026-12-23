import { noteProblem } from '@/lib/db';
import { siteUrl } from '@/lib/mailer';
import { createCheckout } from '@/lib/stripe';
import { allow, ensureEmailTables, subscriberById } from '@/lib/subscribers';
import { clientIp, formAndOwner, go } from '@/lib/text-http';
import { textsOn } from '@/lib/text-plan';
import { fingerprint } from '@/lib/tokens';
import { count } from '@/lib/track';
import { noteCheckout, partnerByCode, refFromCookies } from '@/lib/partners';

export const dynamic = 'force-dynamic';

/** "Get text alerts": sends the visitor to Stripe's checkout page. Payment comes before any text is sent. */
export async function POST(request: Request) {
  if (!textsOn()) return go(request, '/alerts?text=off');
  const { id } = await formAndOwner(request);
  try {
    await ensureEmailTables();
    if (!(await allow(`checkout:${fingerprint(clientIp(request))}`, 10, 60))) return go(request, '/alerts?text=busy');
    const person = id ? await subscriberById(id) : null;
    // Sent here by a partner's link? Carry their code, and their discount if they have one.
    const partner = await partnerByCode(refFromCookies(request.headers.get('cookie'))).catch(() => null);
    const url = await createCheckout({ site: siteUrl(), subscriberId: person?.id, email: person?.email, ref: partner?.code, promoId: partner?.promoId || undefined });
    if (partner) await noteCheckout(partner.code).catch(() => undefined);
    await count('Text plan checkout started', {}, request);
    return Response.redirect(url, 303);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    console.error('text checkout failed:', message);
    await noteProblem('checkout', message);
    return go(request, '/alerts?text=error');
  }
}
