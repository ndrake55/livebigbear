import { ADMIN_COOKIE, adminCookieValue, adminKeyOk, adminOn } from '@/lib/partners';
import { allow, ensureEmailTables } from '@/lib/subscribers';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/** The owner types the key kept in Vercel. A right key is remembered on this device for 12 hours. */
export async function POST(request: Request) {
  if (!adminOn()) return go(request, '/partners/admin?say=off');
  try {
    await ensureEmailTables();
    if (!(await allow(`padmin:${fingerprint(clientIp(request))}`, 5, 15))) return go(request, '/partners/admin?say=slow');
    const form = await request.formData();
    if (!adminKeyOk(form.get('key'))) return go(request, '/partners/admin?say=wrong');
    const res = go(request, '/partners/admin');
    res.cookies.set(ADMIN_COOKIE, adminCookieValue(), { maxAge: 12 * 3600, path: '/', sameSite: 'strict', secure: true, httpOnly: true });
    return res;
  } catch {
    return go(request, '/partners/admin?say=error');
  }
}
