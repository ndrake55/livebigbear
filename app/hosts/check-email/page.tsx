import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hostsOn } from '@/lib/hosts';

export const metadata: Metadata = { title: 'Check your email', robots: { index: false, follow: false } };

/** Shown after asking for a login link. It says the same thing to everyone, host or not. */
export default function CheckEmailPage() {
  if (!hostsOn()) notFound();
  return (
    <div className="shell">
      <Link href="/hosts" className="back">
        <span aria-hidden="true">‹</span> For cabin hosts
      </Link>
      <div className="title">
        <h1>Check your email</h1>
      </div>
      <section className="card">
        <p className="lede">If that address has a host account, we have sent it a link. Open it on this device to sign in. The link works for 30 minutes.</p>
        <p className="note">Nothing after a few minutes? Check your spam folder, or go back and make sure the address is the one you signed up with.</p>
      </section>
      <p className="note" style={{ marginTop: 14 }}>
        <Link href="/hosts/login">Back to sign in</Link>
      </p>
    </div>
  );
}
