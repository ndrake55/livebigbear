import { HOST_PRICES } from './host-rules';
import { type Host, hostLive } from './hosts';
import { money } from './partner-offer';

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', year: 'numeric' }).format(d) : '');

/** One plain sentence about where the plan stands. */
export function planSentence(h: Host, now: Date): string {
  const price = `${money(HOST_PRICES[h.tier][h.pass])}${h.pass === 'yearly' ? ' a year' : ''}`;
  if (h.status === 'suspended') return 'Your guest page is switched off. Contact us to sort it out.';
  if (!hostLive(h, now)) return 'Your plan has ended. Your guest link still works, and shows the roads without your name until you start a new plan.';
  if (h.status === 'past_due') return `Your last payment did not go through. Update your card under Billing by ${day(h.graceUntil)} to keep your name on the page.`;
  if (h.status === 'trialing') return h.cancelAtPeriodEnd ? `Your free trial ends on ${day(h.trialEnd)} and will not be charged.` : `Free trial until ${day(h.trialEnd)}, then ${price}. Cancel before then under Billing and you pay nothing.`;
  if (h.pass === 'yearly') {
    if (!h.subscription) return h.accessUntil ? `Your plan runs through ${day(h.accessUntil)}.` : 'Your plan is active.';
    return h.cancelAtPeriodEnd ? `Canceled. Your name stays on the page until ${day(h.periodEnd)}.` : `Renews on ${day(h.periodEnd)} at ${price}.`;
  }
  return `Paid through ${day(h.accessUntil)}. It does not renew.`;
}
