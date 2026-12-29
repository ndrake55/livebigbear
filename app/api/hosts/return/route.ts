import { NextResponse } from 'next/server';
import { noteProblem } from '@/lib/db';
import { activateHostCheckout, hostSessionCookie } from '@/lib/host-billing';
import { countHost, notFound404, sendNewHostMails } from '@/lib/host-http';
import { creditHostCheckout } from '@/lib/host-referrals';
import { hostsOn, isHostProduct } from '@/lib/hosts';
import { fetchRawSession, fetchSubscription } from '@/lib/stripe';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** How long after paying the return address still signs the host in. An old address in a browser's history does not. */
const SIGN_IN_WINDOW_MS = 2 * 3600 * 1000;

/**
 * Where Stripe sends a host after paying. Makes the account straight away (the webhook does the
 * same; whichever arrives first wins) and signs them in on this browser.
 */
export async function GET(request: Request) {
  if (!hostsOn()) return notFound404();
  const id = new URL(request.url).searchParams.get('session_id') ?? '';
  try {
    const session = await fetchRawSession(id);
    // Not a host's checkout: this address is not for it.
    if (!session || !isHostProduct(session) || session.metadata?.gift) return go(request, '/hosts');
    const done = await activateHostCheckout(session, fetchSubscription);
    if (!done) return go(request, '/hosts#start');
    await creditHostCheckout(session, done.host).catch((e) => noteProblem('host-referral', e instanceof Error ? e.message : 'error'));
    await sendNewHostMails(done);
    if (done.isNew) await countHost('Host signed up');
    const res = NextResponse.redirect(new URL(`/hosts/dashboard?say=${done.isNew ? 'welcome' : 'paid'}`, request.url), 303);
    const age = Date.now() - Number(session.created) * 1000;
    if (age >= 0 && age < SIGN_IN_WINDOW_MS) res.headers.set('Set-Cookie', hostSessionCookie(done.host.id));
    return res;
  } catch (e) {
    await noteProblem('host-return', e instanceof Error ? e.message : 'unknown error');
    // The webhook finishes the job. They can sign in with their email in a minute.
    return go(request, '/hosts/login');
  }
}
