import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { promoByToken, promoLabel, promoOpen } from '@/lib/host-promos';
import { HOST_NAME_MAX, HOST_TEXTS_PER_MONTH } from '@/lib/host-rules';
import { hostsOn } from '@/lib/hosts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your free guest road page', robots: { index: false, follow: false } };

const SAY: Record<string, { text: string; bad?: boolean }> = {
  sent: { text: 'Check your email. We sent a link to open your guest page. It works for 48 hours. Your spot is held once you open it and press the button.' },
  name: { text: 'That name cannot be used. It needs 2 to 40 characters, no web address, and cannot use words like Caltrans, CHP, Sheriff or Official.', bad: true },
  email: { text: 'That email address does not look right. Check the spelling and use one you keep.', bad: true },
  exists: { text: 'That email address already has a host page. Sign in to it instead. This offer is for new hosts.', bad: true },
  error: { text: 'Something went wrong on our side. Please try again in a minute.', bad: true },
};

/** Where a free promo link lands. The cabin owner types a name and an email. There is nothing to pay. */
export default async function HostPromoPage({ searchParams }: { searchParams: Promise<{ token?: string; say?: string }> }) {
  if (!hostsOn()) notFound();
  const { token, say } = await searchParams;
  const promo = await promoByToken(token).catch(() => null);
  const note = SAY[say ?? ''];
  return (
    <div className="shell">
      <Link href="/hosts" className="back">
        <span aria-hidden="true">‹</span> For cabin hosts
      </Link>
      {!promo || (!promoOpen(promo) && say !== 'sent') ? (
        <div className="title">
          <h1>This offer is full</h1>
          <p>
            All the free spots have been taken, or the offer has ended. If you have a host page already, <Link href="/hosts/login">sign in</Link>. You can still <Link href="/hosts">see how it works and the plans</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className="title">
            <h1>Your free guest road page</h1>
            <p>Guest road alerts for your cabin: {promoLabel(promo.tier, promo.pass)}. Free from Live Big Bear.</p>
          </div>
          {note && (
            <p className={`host-say${note.bad ? ' host-say-bad' : ''}`} role="status">
              {note.text}
            </p>
          )}
          {say !== 'sent' && (
            <>
              <section className="card">
                <p className="lede">Your guests get a live road conditions page with your cabin&rsquo;s name on it, and free road alerts for the days of their stay. You get a link and a QR code to share.</p>
                <p className="note">
                  Includes up to {HOST_TEXTS_PER_MONTH[promo.tier]} guest texts a month. {promo.pass === 'yearly' ? 'Runs for one year from the day you set it up.' : 'Runs through the end of the season.'} It does not renew and nothing is billed. <Link href="/hosts">See how it works</Link>.
                </p>
              </section>
              <section className="card" style={{ marginTop: 14 }}>
                <form method="post" action="/api/hosts/promo" className="prefs">
                  <input type="hidden" name="token" value={token ?? ''} />
                  <div>
                    <label className="signup-label" htmlFor="promo-name">
                      Your cabin or business name, as guests should see it
                    </label>
                    <input className="signup-input" style={{ width: '100%' }} id="promo-name" name="name" maxLength={HOST_NAME_MAX} required placeholder="Cozy Pine Cabin" />
                  </div>
                  <div>
                    <label className="signup-label" htmlFor="promo-email">
                      Your email
                    </label>
                    <input className="signup-input" style={{ width: '100%' }} id="promo-email" name="email" type="email" required autoComplete="email" inputMode="email" />
                  </div>
                  <button className="button button-full" type="submit">
                    Continue
                  </button>
                  <p className="note">We email you a link to confirm your address. No card is asked for. There are a limited number of free spots, and yours is held once you confirm.</p>
                </form>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
