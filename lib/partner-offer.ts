/**
 * What the public partner pages promise, and the wording of a partner's discount. Decided
 * Dec 25, 2026. The bounty and the discount are set for each partner when the owner adds them, so
 * nothing here fixes either one.
 *
 * This file is safe to load in the browser: it reads no database and no settings.
 */
/** What most partners earn per new paid subscriber. Words only: each partner's real amount is on their record. */
export const USUAL_BOUNTY_CENTS = 500;
/** Bounties are paid once a partner is owed at least this much. Less carries over. */
export const PAYOUT_MIN_CENTS = 2_500;
export const PAYOUT_WAYS = 'PayPal or Venmo';
export const PAYOUT_WHEN = 'once a month';
export const PARTNER_TERMS_UPDATED = 'December 25, 2026';

/** The yearly price of the text plan, for working out a first-year price. The charge itself is set at Stripe. */
export const TEXT_PLAN_YEAR_CENTS = 2_400;

export const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

export interface RefOffer {
  code: string;
  /** Only present when the partner has a discount and Stripe confirmed it will come off. */
  discountCents?: number;
}

/** The line about money for the Alerts note, or '' when no discount may be promised. */
export function refOfferLine(offer: RefOffer, priceCents = TEXT_PLAN_YEAR_CENTS): string {
  const off = offer.discountCents;
  if (off === undefined || !Number.isInteger(off) || off <= 0 || off >= priceCents) return '';
  return `${money(off)} off: ${money(priceCents - off)} for your first year, then ${money(priceCents)} a year.`;
}
