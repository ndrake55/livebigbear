import { type RefOffer, TEXT_PLAN_YEAR_CENTS } from './partner-offer';
import { type DiscountState, discountState, type Partner, partnerByCode, refFromCookies } from './partners';

/**
 * What the Alerts page may say to a visitor carrying a partner's code. The discount is named only
 * when Stripe has confirmed the code works, so the page never promises money off that checkout
 * will not give. A discount as large as the price is never named either.
 */
export function refOffer(partner: Pick<Partner, 'code' | 'discountCents'>, state: DiscountState, priceCents = TEXT_PLAN_YEAR_CENTS): RefOffer {
  if (state !== 'working' || partner.discountCents <= 0 || partner.discountCents >= priceCents) return { code: partner.code };
  return { code: partner.code, discountCents: partner.discountCents };
}

export type RefCheck = { offer: RefOffer | null; forget: boolean };

/**
 * Looks up the partner code a browser carries. `forget` is true when the code is switched off or
 * unknown, so the browser can drop it. If the partner list or Stripe cannot be read, nothing is
 * promised and nothing is forgotten: checkout decides.
 */
export async function checkRef(cookieHeader: string | null, state: (p: Partner) => Promise<DiscountState> = (p) => discountState(p)): Promise<RefCheck> {
  const code = refFromCookies(cookieHeader);
  if (!code) return { offer: null, forget: false };
  let partner: Partner | null;
  try {
    partner = await partnerByCode(code);
  } catch {
    return { offer: null, forget: false };
  }
  if (!partner) return { offer: null, forget: true };
  const found = partner.discountCents > 0 ? await state(partner).catch(() => 'unknown' as const) : 'none';
  return { offer: refOffer(partner, found), forget: false };
}
