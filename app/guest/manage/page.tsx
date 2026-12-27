import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { stayEndText } from '@/lib/guest-send';
import { guestFromToken, STAY_CHOICES } from '@/lib/guests';
import { hostById, hostsOn } from '@/lib/hosts';
import { maskPhone } from '@/lib/sms';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your road alerts', robots: { index: false, follow: false } };

const SAY: Record<string, { text: string; bad?: boolean }> = {
  on: { text: 'Your road alerts are on.' },
  changed: { text: 'Your dates are changed.' },
  off: { text: 'Your road alerts are off. You will not hear from us again.' },
  error: { text: 'That could not be changed. Please try again.', bad: true },
};

/** A guest's own page: when their alerts end, a way to change that, and a way to stop. */
export default async function GuestManagePage({ searchParams }: { searchParams: Promise<{ token?: string; say?: string }> }) {
  if (!hostsOn()) notFound();
  const { token, say } = await searchParams;
  const guest = await guestFromToken('guest-manage', token);
  const host = guest ? await hostById(guest.hostId).catch(() => null) : null;
  const note = SAY[say ?? ''];
  const on = guest?.status === 'active' && guest.endsAt !== null && guest.endsAt.getTime() > Date.now();
  return (
    <div className="shell">
      <Link href={host ? `/p/${host.slug}` : '/'} className="back">
        <span aria-hidden="true">‹</span> Road conditions
      </Link>
      <div className="title">
        <h1>Your road alerts</h1>
      </div>
      {note && (
        <p className={`host-say${note.bad ? ' host-say-bad' : ''}`} role="status">
          {note.text}
        </p>
      )}
      {!guest ? (
        <section className="card">
          <p className="lede">This link has expired. If you still get alerts you do not want, reply STOP to a text, or use the link at the bottom of any alert email.</p>
        </section>
      ) : !on ? (
        <section className="card">
          <p className="lede">Your alerts are off. To get them again, go back to your host&rsquo;s road page and sign up.</p>
        </section>
      ) : (
        <>
          <section className="card">
            <p className="lede">
              On through <strong>{stayEndText(guest.endsAt)}</strong>, by {guest.channel === 'sms' ? `text to ${maskPhone(guest.phone)}` : `email to ${guest.email}`}.
            </p>
            <p className="note">You hear from us when a road closes or reopens and when chain control starts or ends. {guest.channel === 'sms' ? 'No texts between 9 PM and 5 AM.' : ''}</p>
          </section>
          <section className="card" style={{ marginTop: 14 }}>
            <h2>Staying longer or leaving sooner?</h2>
            <form method="post" action="/api/guest/stay" className="prefs" style={{ marginTop: 10 }}>
              <input type="hidden" name="token" value={token ?? ''} />
              <fieldset className="guest-days">
                <legend>Keep alerts on for this many days from today</legend>
                <div className="guest-day-row">
                  {STAY_CHOICES.map((d, i) => (
                    <label key={d} className="guest-day">
                      <input type="radio" name="days" value={d} defaultChecked={i === 0} />
                      <span>{d} days</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button className="button button-full" type="submit">
                Change my dates
              </button>
              <p className="note">Guest alerts run for 14 days at most from when you signed up.</p>
            </form>
          </section>
          <form method="post" action="/api/guest/stop" style={{ marginTop: 14 }}>
            <input type="hidden" name="token" value={token ?? ''} />
            <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
              Stop my alerts
            </button>
          </form>
        </>
      )}
      <p className="note" style={{ marginTop: 14 }}>
        Want alerts all season? <Link href="/alerts">See the Alerts page</Link>.
      </p>
    </div>
  );
}
