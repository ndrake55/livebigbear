import type { Metadata } from 'next';
import Link from 'next/link';
import { applicationByToken } from '@/lib/partner-applications';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Confirm your partner application', robots: { index: false, follow: false } };

/**
 * Where the link in the application email lands. It only shows a button: opening the page sends
 * nothing in, so a mail scanner that follows links cannot submit an application.
 */
export default async function PartnerApplyConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string; say?: string }> }) {
  const { token, say } = await searchParams;
  const app = say === 'done' ? null : await applicationByToken(token);
  return (
    <div className="shell">
      <Link href="/partner-program" className="back">
        <span aria-hidden="true">‹</span> Partner program
      </Link>
      {say === 'done' ? (
        <div className="title">
          <h1>Thank you. Your application is in.</h1>
          <p>A person reads every one. If you are accepted, we email you your code, your link and your numbers page. Not everyone who applies is accepted.</p>
        </div>
      ) : !app ? (
        <>
          <div className="title">
            <h1>This link has expired</h1>
            <p>Application links work for 48 hours. Apply again and we will send a new one.</p>
          </div>
          <Link className="button" href="/partner-program#apply">
            Apply again
          </Link>
        </>
      ) : app.status !== 'unconfirmed' ? (
        <div className="title">
          <h1>Your application is already in</h1>
          <p>There is nothing more to do. We will email you if you are accepted.</p>
        </div>
      ) : (
        <>
          <div className="title">
            <h1>One more tap</h1>
            <p>Your email is confirmed. Send your application in.</p>
          </div>
          {say === 'error' && <p className="host-say host-say-bad">That did not go through. Please try again in a minute.</p>}
          <section className="card">
            <p className="lede">
              <strong>{app.name}</strong>
            </p>
            <p className="note">Where you would share your link: {app.where}</p>
            <form method="post" action="/api/partners/apply/confirm" style={{ marginTop: 14 }}>
              <input type="hidden" name="token" value={token ?? ''} />
              <button className="button button-full" type="submit">
                Send my application
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
