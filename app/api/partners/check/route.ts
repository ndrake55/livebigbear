import { NextResponse } from 'next/server';
import { forgetRef, partnerByCode, refFromCookies } from '@/lib/partners';

export const dynamic = 'force-dynamic';

/**
 * Is the partner code this browser remembers still switched on? The Alerts page asks before it
 * says "you came here with the code...", so a switched-off code is never shown as if it applied.
 * It reads only the browser's own remembered code, so it cannot be used to try out codes.
 * A switched-off or unknown code is removed from the browser in the same answer.
 */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  const code = refFromCookies(request.headers.get('cookie'));
  if (!code) return NextResponse.json({ code: '' }, { headers });
  try {
    const partner = await partnerByCode(code);
    if (partner) return NextResponse.json({ code: partner.code }, { headers });
    return NextResponse.json({ code: '' }, { headers: { ...headers, 'Set-Cookie': forgetRef() } });
  } catch {
    // The partner list could not be read. Say nothing and keep the code: checkout decides.
    return NextResponse.json({ code: '' }, { headers });
  }
}
