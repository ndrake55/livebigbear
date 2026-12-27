import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hostsOn } from '@/lib/hosts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Host sign in', robots: { index: false, follow: false } };

/** How a host gets back to their host page: type the email, get a link. No password. */
export default async function HostLoginPage({ searchParams }: { searchParams: Promise<{ say?: string }> }) {
  if (!hostsOn()) notFound();
  const { say } = await searchParams;
  return (
    <div className="shell">
      <Link href="/hosts" className="back">
        <span aria-hidden="true">‹</span> For cabin hosts
      </Link>
      <div className="title">
        <h1>Host sign in</h1>
        <p>Enter the email you signed up with and we send you a link. There is no password.</p>
      </div>
      {say === 'expired' && <p className="host-say host-say-bad">That link has expired or was already replaced. Ask for a new one below.</p>}
      <section className="card">
        <form className="prefs" method="post" action="/api/hosts/login">
          <div>
            <label className="signup-label" htmlFor="login-email">
              Your email
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="login-email" name="email" type="email" required autoComplete="email" inputMode="email" />
          </div>
          <button className="button button-full" type="submit">
            Email me a link
          </button>
        </form>
      </section>
      <p className="note" style={{ marginTop: 14 }}>
        Not a host yet? <Link href="/hosts#start">See how it works and sign up</Link>.
      </p>
    </div>
  );
}
