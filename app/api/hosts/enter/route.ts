import { NextResponse } from 'next/server';
import { hostSessionCookie } from '@/lib/host-billing';
import { notFound404 } from '@/lib/host-http';
import { hostById, hostsOn } from '@/lib/hosts';
import { go } from '@/lib/text-http';
import { verifyLink } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/** The link in a host's login email. Signs this browser in for 30 days and opens the host page. */
export async function GET(request: Request) {
  if (!hostsOn()) return notFound404();
  try {
    const id = verifyLink('host-login', new URL(request.url).searchParams.get('token'));
    const host = id ? await hostById(id) : null;
    if (!host) return go(request, '/hosts/login?say=expired');
    const res = NextResponse.redirect(new URL('/hosts/dashboard', request.url), 303);
    res.headers.set('Set-Cookie', hostSessionCookie(host.id));
    return res;
  } catch {
    return go(request, '/hosts/login?say=expired');
  }
}
