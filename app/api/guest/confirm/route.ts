import { noteProblem } from '@/lib/db';
import { confirmGuestEmail, guestFromToken, guestManageToken } from '@/lib/guests';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** The button on the page the confirmation email leads to. Switches the guest's email alerts on. */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const guest = await guestFromToken('guest-confirm', String(form?.get('token') ?? ''));
  if (!guest) return go(request, '/guest/confirm');
  try {
    const on = await confirmGuestEmail(guest);
    return go(request, `/guest/manage?token=${encodeURIComponent(guestManageToken(on.id))}&say=${on.status === 'active' ? 'on' : 'off'}`);
  } catch (e) {
    await noteProblem('guest-confirm', e instanceof Error ? e.message : 'unknown error');
    return go(request, '/guest/confirm');
  }
}
