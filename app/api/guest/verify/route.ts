import { noteProblem } from '@/lib/db';
import { stayEndText } from '@/lib/guest-send';
import { guestById, guestFromToken, guestWelcomeText, reserveSiteSegments, verifyGuestCode } from '@/lib/guests';
import { notFound404 } from '@/lib/host-http';
import { hostById, hostsOn } from '@/lib/hosts';
import { sendText } from '@/lib/sms';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** The guest types the 6-digit code we texted them. A right code switches their alerts on. */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const token = String(form?.get('g') ?? '');
  const guest = await guestFromToken('guest-manage', token);
  const host = guest ? await hostById(guest.hostId).catch(() => null) : null;
  if (!guest || !host) return go(request, '/');
  const page = (state: string, extra = '') => go(request, `/p/${host.slug}?alerts=${state}${extra}#alerts`);
  try {
    const result = await verifyGuestCode(guest, form?.get('code'));
    if (result === 'wrong') return page('code', `&g=${encodeURIComponent(token)}&bad=1`);
    if (result !== 'ok') return page('expired');
    const on = await guestById(guest.id);
    // One short welcome, as the carriers ask: who it is, how often, and how to stop.
    if (guest.status === 'pending' && on && (await reserveSiteSegments(1, new Date()))) await sendText(on.phone, guestWelcomeText(stayEndText(on.endsAt))).catch(() => undefined);
    return go(request, `/guest/manage?token=${encodeURIComponent(token)}&say=on`);
  } catch (e) {
    await noteProblem('guest-verify', e instanceof Error ? e.message : 'unknown error');
    return page('expired');
  }
}
