import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { partnerByCode, partnerKeyOk, partnerStats } from '@/lib/partners';
import { SITE } from '@/lib/site';
import { pacificTime } from '@/lib/view';
import { StatRows } from '../../stat-rows';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Partner numbers', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A partner's own numbers, opened with the private link they were given. No sign-in. */
export default async function PartnerPage({ params }: { params: Promise<{ code: string; key: string }> }) {
  const { code, key } = await params;
  const partner = await partnerByCode(code, true).catch(() => null);
  if (!partner || !partnerKeyOk(partner, key)) notFound();
  const stats = await partnerStats(partner.code);
  return (
    <div className="shell">
      <header className="top">
        <Link href="/" className="brand">
          Live Big Bear
        </Link>
      </header>
      <div className="title">
        <h1>{partner.name}</h1>
      </div>
      <p className="note">Your referral numbers for Live Big Bear, as of {pacificTime(new Date().toISOString())} Pacific. This page is private to you: anyone with its address can see it, so keep the link to yourself.</p>
      <section className="bento">
        <div className="bento-head">
          <h2>Your link</h2>
        </div>
        <p style={{ margin: '0 0 6px', fontWeight: 700, wordBreak: 'break-all' }}>
          {SITE.replace(/^https?:\/\/(www\.)?/, '')}/r/{partner.code}
        </p>
        <p className="note">
          {partner.active ? 'Share this link.' : 'This link is switched off for now.'} {partner.discountCents > 0 ? `It takes $${(partner.discountCents / 100).toFixed(0)} off the first year, and the code ${partner.code} does the same typed on the payment page.` : ''} When you mention it, tell your audience you earn from signups.
        </p>
      </section>
      <section className="bento">
        <div className="bento-head">
          <h2>Numbers</h2>
        </div>
        <StatRows stats={stats} bountyCents={partner.bountyCents} />
        <p className="note">These are counts only. Subscriber names, emails and phone numbers are never shared.</p>
      </section>
    </div>
  );
}
