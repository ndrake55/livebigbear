import { noteProblem } from '@/lib/db';
import { siteUrl } from '@/lib/mailer';
import { createCheckout } from '@/lib/stripe';
import { allow, ensureEmailTables, subscriberById } from '@/lib/subscribers';
import { clientIp, formAndOwner, go } from '@/lib/text-http';
import { textsOn } from '@/lib/text-plan';
import { fingerprint } from '@/lib/tokens';
import { count } from '@/lib/track';
import { forgetRef, noteCheckout, partnerByCode, refFromCookies } from '@/lib/partners';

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
    const carried = refFromCookies(request.headers.get('cookie'));
    // `undefined` means the partner list could not be read, which is not the same as "no such partner".
    const found = await partnerByCode(carried).catch(() => undefined);
    const partner = found ?? null;
    const url = await createCheckout({ site: siteUrl(), subscriberId: person?.id, email: person?.email, ref: partner?.code, promoId: partner?.promoId || undefined });
    if (partner) await noteCheckout(partner.code).catch(() => undefined);
    await count('Text plan checkout started', {}, request);
    // The code this browser carries is switched off or gone: forget it, so the Alerts page stops
    // saying a code will be applied when it will not.
    if (carried && found === null) {
      return new Response(null, { status: 303, headers: { Location: url, 'Set-Cookie': forgetRef() } });
    }
    return Response.redirect(url, 303);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    console.error('text checkout failed:', message);
    await noteProblem('checkout', message);
    return go(request, '/alerts?text=error');
  }
}
