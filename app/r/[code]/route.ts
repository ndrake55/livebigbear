import { NextResponse } from 'next/server';
import { noteVisit, partnerByCode, REF_COOKIE, REF_DAYS } from '@/lib/partners';
import { allow } from '@/lib/subscribers';
import { clientIp } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * A partner's link, e.g. /r/SNOWREPORT. Remembers their code on this device for 30 days and
 * forwards to the text plan on the alerts page. Pages themselves never read the address or cookies (they are built
 * ahead for busy days), so the remembering happens here.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const res = NextResponse.redirect(new URL('/alerts#text', request.url), 302);
  res.headers.set('X-Robots-Tag', 'noindex');
  try {
    const partner = await partnerByCode((await params).code);
    if (!partner) return res;
    // The code is not a secret, and the alerts page reads it to say the code will be applied.
    res.cookies.set(REF_COOKIE, partner.code, { maxAge: REF_DAYS * 86_400, path: '/', sameSite: 'lax', secure: true });
    // One visit per visitor per partner per day, so refreshing does not inflate the count.
    if (await allow(`ref:${partner.code}:${fingerprint(clientIp(request))}`, 1, 24 * 60)) await noteVisit(partner.code);
  } catch {
    // The visitor still lands on the alerts page.
  }
  return res;
}
