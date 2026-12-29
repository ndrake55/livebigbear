import { markHostPaidOut, setHostTerms } from '@/lib/host-referrals';
import { adminCookieOk, createPartner, dollars, markPaidOut, repairDiscount, setPartnerActive } from '@/lib/partners';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

const cents = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? '').replace(/[$\s]/g, '')) * 100);

/** The owner's actions: add a partner, switch one on or off, mark what is owed as paid. */
export async function POST(request: Request) {
  if (!adminCookieOk(request.headers.get('cookie'))) return go(request, '/partners/admin');
  const back = (say: string) => go(request, `/partners/admin?say=${encodeURIComponent(say)}`);
  try {
    const form = await request.formData();
    const action = String(form.get('action') ?? '');
    if (action === 'add') {
      const made = await createPartner({ name: String(form.get('name') ?? ''), code: form.get('code'), bountyCents: cents(form.get('bounty')), discountCents: cents(form.get('discount')) });
      return back(made.ok ? `Added ${made.partner.name}.` : made.problem);
    }
    if (action === 'on' || action === 'off') {
      return back((await setPartnerActive(form.get('code'), action === 'on')) ? `Switched ${action}.` : 'No such partner.');
    }
    if (action === 'repair') return back((await repairDiscount(form.get('code'))).say);
    if (action === 'paid') {
      // One button pays everything owed to the partner: text plan signups and cabin hosts.
      const text = await markPaidOut(form.get('code'));
      const hosts = await markHostPaidOut(form.get('code'));
      const done = { count: text.count + hosts.count, cents: text.cents + hosts.cents };
      return back(done.count ? `Marked ${done.count} signup${done.count === 1 ? '' : 's'} (${dollars(done.cents)}) as paid.` : 'Nothing was owed.');
    }
    if (action === 'hostterms') {
      const set = await setHostTerms(form.get('code'), form.get('hostDiscount'), form.get('hostBounty'));
      return back(set.ok ? set.say : set.problem);
    }
    return back('Nothing changed.');
  } catch (e) {
    return back(`That did not work: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}`);
  }
}
