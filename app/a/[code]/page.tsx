import type { Metadata } from 'next';
import Link from 'next/link';
import { TextSettings } from '@/app/alerts/text-section';
import { subscriberForCode } from '@/lib/choose-link';
import { normalizePrefs } from '@/lib/prefs';
import { subscriberById } from '@/lib/subscribers';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Choose your alerts', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/**
 * Where the short link in a text lands. It shows that subscriber's text choices and nothing
 * else: no billing, no phone number, no email address. See lib/choose-link.ts.
 */
export default async function ChooseAlertsPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ say?: string }> }) {
  const { code } = await params;
  const { say } = await searchParams;
  const id = await subscriberForCode(code).catch(() => null);
  const person = id ? await subscriberById(id).catch(() => null) : null;
  return (
    <div className="shell">
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> Live Big Bear
      </Link>
      {!person ? (
        <div className="title">
          <h1>This link has expired</h1>
          <p>
            Links in our texts work for seven days. Your alerts have not changed. To change them, open the settings link in any of our emails, or go to <Link href="/alerts">the alerts page</Link> and ask for a new link.
          </p>
        </div>
      ) : (
        <>
          <div className="title">
            <h1>Choose your alerts</h1>
            <p>Pick what we text you about. You can change it any time.</p>
          </div>
          {say === 'saved' && (
            <p className="host-say" role="status">
              Saved. Your texts follow these choices from now on.
            </p>
          )}
          {say === 'error' && (
            <p className="host-say host-say-bad" role="alert">
              That did not save. Please try again in a minute.
            </p>
          )}
          <form method="post" action="/api/text/choose" className="prefs">
            <input type="hidden" name="code" value={code} />
            <TextSettings p={normalizePrefs(person.prefs)} />
            <button className="button button-full" type="submit">
              Save
            </button>
          </form>
          <p className="note">Roads, days, email choices and billing are on your full settings page. Open it from the link in any of our emails.</p>
        </>
      )}
    </div>
  );
}
