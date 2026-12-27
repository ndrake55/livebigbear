import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadGuestData } from '@/lib/guest-data';
import { hostBySlug, hostColor, hostLive, hostsOn, noteHostVisit } from '@/lib/hosts';
import { GuestRoadView } from '../../guest-road-view';

// Looked up for each visit: the host may have just changed their note, or been switched off.
export const dynamic = 'force-dynamic';

// A guest page is for one host's guests. It is kept out of search results.
export const metadata: Metadata = {
  title: 'Road conditions for your stay in Big Bear',
  description: 'Live road conditions and chain control for the drive to Big Bear, from Live Big Bear.',
  robots: { index: false, follow: false },
};

/**
 * A host's guest page. When the host's plan has ended or the owner has switched them off, the
 * same address shows road information with nobody's name on it, so a printed QR code never
 * leads to an error.
 */
export default async function GuestPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> }) {
  if (!hostsOn()) notFound();
  const { slug } = await params;
  const host = await hostBySlug(slug).catch(() => null);
  if (!host) notFound();
  const now = new Date();
  const live = hostLive(host, now);
  const [data] = await Promise.all([loadGuestData(live ? host.community : undefined, now), live ? noteHostVisit(host.id, (await searchParams).src === 'qr', now) : Promise.resolve()]);
  return (
    <div className="shell">
      <GuestRoadView host={live ? { name: host.name, note: host.note, colorHex: hostColor(host.color) } : null} data={data} />
    </div>
  );
}
