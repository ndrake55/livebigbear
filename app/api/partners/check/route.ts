import { NextResponse } from 'next/server';
import { checkRef } from '@/lib/partner-program';
import { forgetRef } from '@/lib/partners';

export const dynamic = 'force-dynamic';

/**
 * Is the partner code this browser remembers still switched on, and does it carry a discount that
 * Stripe will really apply? The Alerts page asks before it says "you came here with the code...",
 * so a switched-off code is never shown as if it applied and a discount is never promised unless
 * it will come off at checkout.
 * It reads only the browser's own remembered code, so it cannot be used to try out codes.
 * A switched-off or unknown code is removed from the browser in the same answer.
 */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  const { offer, forget } = await checkRef(request.headers.get('cookie'));
  if (forget) return NextResponse.json({ code: '' }, { headers: { ...headers, 'Set-Cookie': forgetRef() } });
  return NextResponse.json(offer ?? { code: '' }, { headers });
}
