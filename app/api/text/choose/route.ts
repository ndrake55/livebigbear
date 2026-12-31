import { subscriberForCode } from '@/lib/choose-link';
import { noteProblem } from '@/lib/db';
import { normalizePrefs } from '@/lib/prefs';
import { allow, savePrefs, subscriberById } from '@/lib/subscribers';
import { clientIp, go } from '@/lib/text-http';
import { fingerprint } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/**
 * Saves the text choices from the short link in a text. Only the text choices: everything else
 * in the person's settings (roads, days, email choices) is kept exactly as it was, and nothing
 * here can reach billing or change a phone number.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const code = String(form?.get('code') ?? '').slice(0, 20);
  const back = (say: string) => go(request, `/a/${encodeURIComponent(code)}?say=${say}`);
  try {
    if (!form || !(await allow(`choose:${fingerprint(clientIp(request))}`, 30, 60))) return back('error');
    const id = await subscriberForCode(code);
    const person = id ? await subscriberById(id) : null;
    if (!id || !person) return back('expired');
    const on = (name: string) => form.get(name) === 'on';
    const saved = await savePrefs(
      id,
      normalizePrefs({
        ...normalizePrefs(person.prefs),
        textClosed: on('textClosed'),
        textReopened: on('textReopened'),
        textChainsOn: on('textChainsOn'),
        textChainsOff: on('textChainsOff'),
        textMorning: on('textMorning'),
        textCrash: String(form.get('textCrash') ?? ''),
        textBackup: String(form.get('textBackup') ?? ''),
        quietFrom: String(form.get('quietFrom') ?? ''),
        quietTo: String(form.get('quietTo') ?? ''),
        textCap: String(form.get('textCap') ?? ''),
      }),
    );
    return back(saved ? 'saved' : 'error');
  } catch (e) {
    await noteProblem('text-choose', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
}
