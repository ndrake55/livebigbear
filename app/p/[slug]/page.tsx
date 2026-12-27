import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadGuestData } from '@/lib/guest-data';
import { textsOfferedFor } from '@/lib/guests';
import { hostBySlug, hostColor, hostLive, hostsOn, noteHostVisit } from '@/lib/hosts';
import { isMailConfigured } from '@/lib/mailer';
import { isSmsConfigured } from '@/lib/sms';
import { GuestRoadView } from '../../guest-road-view';
import { GuestAlerts } from './guest-alerts';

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
export default async function GuestPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string; alerts?: string; why?: string; g?: string; bad?: string }> }) {
  if (!hostsOn()) notFound();
  const { slug } = await params;
  const host = await hostBySlug(slug).catch(() => null);
  if (!host) notFound();
  const now = new Date();
  const live = hostLive(host, now);
  const q = await searchParams;
  const [data, textsOffered] = await Promise.all([
    loadGuestData(live ? host.community : undefined, now),
    // Texts are offered only when they can actually be sent: set up, not paused, allowance left.
    live && isSmsConfigured() ? textsOfferedFor(host, now).catch(() => false) : Promise.resolve(false),
    // A return from the signup form is not a new visit.
    live && !q.alerts ? noteHostVisit(host.id, q.src === 'qr', now) : Promise.resolve(),
  ]);
  // Free alerts are only offered on the page of a host whose plan is running.
  const alerts = live && isMailConfigured() ? <GuestAlerts slug={host.slug} state={q.alerts} why={q.why} token={q.g} badCode={q.bad === '1'} textsOffered={textsOffered} /> : undefined;
  return (
    <div className="shell">
      <GuestRoadView host={live ? { name: host.name, note: host.note, colorHex: hostColor(host.color) } : null} data={data} alerts={alerts} />
    </div>
  );
}
