import { guestFromToken, updateStay } from '@/lib/guests';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** A guest changes how many more days they want alerts for. */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const form = await request.formData().catch(() => null);
  const token = String(form?.get('token') ?? '');
  const guest = await guestFromToken('guest-manage', token);
  if (!guest) return go(request, '/guest/manage');
  const changed = await updateStay(guest, form?.get('days')).catch(() => null);
  return go(request, `/guest/manage?token=${encodeURIComponent(token)}&say=${changed ? 'changed' : 'error'}`);
}
