import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { guestFromToken } from '@/lib/guests';
import { hostById, hostsOn } from '@/lib/hosts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Turn on your road alerts', robots: { index: false, follow: false } };

/**
 * Where the link in a guest's confirmation email lands. It only shows a button: opening the page
 * switches nothing on, so a mail scanner that follows links cannot sign anyone up.
 */
export default async function GuestConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  if (!hostsOn()) notFound();
  const { token } = await searchParams;
  const guest = await guestFromToken('guest-confirm', token);
  const host = guest ? await hostById(guest.hostId).catch(() => null) : null;
  return (
    <div className="shell">
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> Live Big Bear
      </Link>
      {!guest || !host || guest.status === 'ended' ? (
        <div className="title">
          <h1>This link has expired</h1>
          <p>Confirmation links work for 48 hours. Go back to your host&rsquo;s road page and sign up again.</p>
        </div>
      ) : guest.status === 'active' ? (
        <div className="title">
          <h1>Your alerts are already on</h1>
          <p>There is nothing more to do.</p>
        </div>
      ) : (
        <>
          <div className="title">
            <h1>One more tap</h1>
            <p>
              Turn on road alerts for your stay, for {guest.stayDays} days starting now. They stop by themselves.
            </p>
          </div>
          <form method="post" action="/api/guest/confirm">
            <input type="hidden" name="token" value={token ?? ''} />
            <button className="button button-full" type="submit">
              Turn on my road alerts
            </button>
          </form>
        </>
      )}
    </div>
  );
}
