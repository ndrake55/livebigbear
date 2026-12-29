import { noteProblem } from '@/lib/db';
import { giftCheckoutMeta, giftLabel, giftQty, giftTotalCents, GIFT_PACK_SIZE } from '@/lib/host-gifts';
import { notFound404 } from '@/lib/host-http';
import { type HostTier, passesOnSale } from '@/lib/host-rules';
import { hostAllow, hostsOn } from '@/lib/hosts';
import { siteUrl } from '@/lib/mailer';
import { partnerByCode, partnerKeyOk } from '@/lib/partners';
import { createGiftCheckout, isStripeConfigured } from '@/lib/stripe';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/**
 * A partner buys gift links from their private numbers page: one, or a pack of five for the
 * price of four. The page's private key proves who is asking. Payment is on Stripe's page.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const partner = form ? await partnerByCode(form.get('code')).catch(() => null) : null;
  if (!form || !partner || !partnerKeyOk(partner, form.get('key'))) return go(request, '/partner-program');
  const back = (say: string) => go(request, `/partners/${partner.code}/${partner.key}?gift=${say}#gifts`);
  try {
    const now = new Date();
    const tier: HostTier = form.get('tier') === 'agency' ? 'agency' : 'solo';
    const pass = passesOnSale(now).find((p) => p === form.get('pass'));
    const qty = giftQty(form.get('qty'));
    if (!pass || !qty || !isStripeConfigured()) return back('error');
    if (!(await hostAllow(`gift-buy:${partner.code}`, 20, 3600, now))) return back('error');
    const url = await createGiftCheckout({
      site: siteUrl(),
      cents: giftTotalCents(tier, pass, qty),
      label: `Guest road alerts gift${qty === GIFT_PACK_SIZE ? ` pack of ${GIFT_PACK_SIZE}` : ''}: ${giftLabel(tier, pass)}`,
      metadata: giftCheckoutMeta(partner.code, tier, pass, qty),
    });
    return Response.redirect(url, 303);
  } catch (e) {
    await noteProblem('gift-buy', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
}
