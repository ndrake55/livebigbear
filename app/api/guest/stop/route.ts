import { NextResponse } from 'next/server';
import { guestFromToken, stopGuest } from '@/lib/guests';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/**
 * Stops a guest's alerts. Reached two ways: the "Stop my alerts" button on the guest's own page,
 * and a mail app's one-tap unsubscribe, which posts here with the token in the address.
 */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const inAddress = new URL(request.url).searchParams.get('token');
  const form = inAddress ? null : await request.formData().catch(() => null);
  const token = inAddress ?? String(form?.get('token') ?? '');
  const guest = await guestFromToken('guest-manage', token);
  if (guest) await stopGuest(guest.id).catch(() => false);
  // The mail app only needs to hear that it worked.
  if (inAddress) return NextResponse.json({ ok: true });
  return go(request, guest ? `/guest/manage?token=${encodeURIComponent(token)}&say=off` : '/guest/manage');
}
