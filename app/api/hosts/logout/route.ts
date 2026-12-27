import { NextResponse } from 'next/server';
import { clearHostCookie } from '@/lib/host-billing';

export const dynamic = 'force-dynamic';

/** Signs this browser out of the host page. */
export async function POST(request: Request) {
  const res = NextResponse.redirect(new URL('/hosts/login', request.url), 303);
  res.headers.set('Set-Cookie', clearHostCookie());
  return res;
}
