import { markHostPaidOut, setHostTerms } from '@/lib/host-referrals';
import { adminCookieOk, createPartner, dollars, markPaidOut, repairDiscount, setPartnerActive, newPartnerKey } from '@/lib/partners';
import { isMailConfigured, sendMail, siteUrl } from '@/lib/mailer';
import { approvedNotifyEmail, approveApplication, declineApplication, partnerApprovedMail, partnerWelcomeMail } from '@/lib/partner-applications';
import { announceChoose } from '@/lib/choose-link';
import { go } from '@/lib/text-http';

export const dynamic = 'force-dynamic';

const cents = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? '').replace(/[$\s]/g, '')) * 100);

/** The owner's actions: approve or decline an application, add a partner, switch one on or off, mark what is owed as paid. */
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
    if (action === 'approve') {
      const done = await approveApplication(form.get('id'), { code: form.get('code'), bountyCents: cents(form.get('bounty')), discountCents: cents(form.get('discount')) });
      if (!done.ok) return back(done.problem);
      const site = siteUrl();
      let mailed = 'They could not be emailed, because email is not set up.';
      if (isMailConfigured()) {
        const forHosts = done.partner.hostDiscountPct > 0 || done.partner.hostBountyPct > 0;
        mailed = await sendMail(partnerWelcomeMail(done.application, done.partner, site, forHosts))
          .then(() => 'Their code and links have been emailed to them.')
          .catch(() => 'The partner was added, but the welcome email failed. Send them their links from their row below.');
        // The marketing inbox hears only now, after approval, so it can follow up.
        const marketing = approvedNotifyEmail();
        if (marketing) await sendMail(partnerApprovedMail(marketing, done.application, done.partner, site)).catch(() => undefined);
      }
      return back(`Approved ${done.partner.name} as ${done.partner.code}. ${mailed}`);
    }
    if (action === 'decline') return back((await declineApplication(form.get('id'))) ? 'Declined. Nothing was sent to them.' : 'That application has already been decided.');
    if (action === 'announce-choose') {
      const run = await announceChoose();
      return back(`Announcement sent: ${run.texts} text${run.texts === 1 ? '' : 's'}, ${run.emails} email${run.emails === 1 ? '' : 's'}.${run.waiting > 0 ? ` ${run.waiting} left for later: inside their quiet hours, or paused. Press again in the daytime.` : ''}${run.failed > 0 ? ` ${run.failed} could not be sent.` : ''}`);
    }
    if (action === 'on' || action === 'off') {
      return back((await setPartnerActive(form.get('code'), action === 'on')) ? `Switched ${action}.` : 'No such partner.');
    }
    if (action === 'newkey') {
      const p = await newPartnerKey(form.get('code'));
      return back(p ? `${p.name} has a new private link. The old one no longer works. Open their row to copy the new one and send it to them.` : 'No such partner.');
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
