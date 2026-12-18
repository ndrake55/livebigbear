import { track } from '@vercel/analytics/server';

/**
 * The things worth counting besides page views. They show in Vercel Web Analytics under Events.
 * These count moments ("someone confirmed their email"), not totals: a person who signs up and
 * later leaves is one of each. The running totals are on the data check page.
 */
export type SiteEvent =
  | 'Email signup'
  | 'Email confirmed'
  | 'Email unsubscribed'
  | 'Text plan checkout started'
  | 'Text plan paid'
  | 'Text plan ended';

/**
 * Record one event. Rules:
 *  - never an email address, phone number, token or anything else about a person. Only the event
 *    name and, at most, a plain word such as a road.
 *  - never in the way: it waits at most a second and a half, and a failure is swallowed, so a
 *    signup or a payment can never fail because counting did.
 * Pass the visitor's request when there is one, so Vercel can tie the event to the page it came
 * from. Leave it out for calls from Stripe, which are not a visitor.
 */
export async function count(event: SiteEvent, data: Record<string, string | number | boolean> = {}, request?: Request): Promise<void> {
  try {
    await Promise.race([track(event, data, request ? { request } : undefined), new Promise<void>((done) => setTimeout(done, 1500))]);
  } catch {
    // Counting is never allowed to break the thing being counted.
  }
}
