import { createHost, hostsOn, setHostSuspended } from '@/lib/hosts';
import { adminCookieOk } from '@/lib/partners';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

/** The owner's actions for cabin hosts: add one by hand, switch one off or back on. */
export async function POST(request: Request) {
  if (!adminCookieOk(request.headers.get('cookie'))) return go(request, '/partners/admin');
  const back = (say: string) => go(request, `/partners/admin?say=${encodeURIComponent(say)}#hosts`);
  if (!hostsOn()) return back('Cabin hosts are switched off. Set HOSTS_ENABLED to true in Vercel, then redeploy.');
  try {
    const form = await request.formData();
    const action = String(form.get('action') ?? '');
    if (action === 'add') {
      const made = await createHost({
        name: form.get('name'),
        email: form.get('email'),
        tier: form.get('tier'),
        pass: form.get('pass'),
        community: form.get('community'),
        note: form.get('note'),
        color: form.get('color'),
        source: 'owner',
      });
      return back(made.ok ? `Added ${made.host.name}. Their guest page is /p/${made.host.slug}` : made.problem);
    }
    if (action === 'off' || action === 'on') {
      return back((await setHostSuspended(form.get('id'), action === 'off')) ? `Host switched ${action}.` : 'Nothing changed.');
    }
    return back('Nothing changed.');
  } catch (e) {
    return back(`That did not work: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}`);
  }
}
