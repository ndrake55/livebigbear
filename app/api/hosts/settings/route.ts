import { noteProblem } from '@/lib/db';
import { hostFromCookies, saveHostSettings } from '@/lib/host-billing';
import { notFound404 } from '@/lib/host-http';
import { hostsOn } from '@/lib/hosts';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** Saves a host's name, note, colour and area. The page address never changes. */
export async function POST(request: Request) {
  if (!hostsOn()) return notFound404();
  const host = await hostFromCookies(request.headers.get('cookie')).catch(() => null);
  if (!host) return go(request, '/hosts/login');
  try {
    const form = await request.formData();
    const saved = await saveHostSettings(host.id, { name: form.get('name'), note: form.get('note'), color: form.get('color'), community: form.get('community') });
    // The page is told which message to show by a short word, never by text carried in the address.
    return go(request, `/hosts/dashboard?say=${saved.ok ? 'saved' : 'notsaved'}#settings`);
  } catch (e) {
    await noteProblem('host-settings', e instanceof Error ? e.message : 'unknown error');
    return go(request, '/hosts/dashboard?say=error#settings');
  }
}
