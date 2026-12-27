import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { loadGuestData } from '@/lib/guest-data';
import { previewByToken } from '@/lib/host-preview';
import { hostColor, hostsOn } from '@/lib/hosts';
import { GuestRoadView } from '../../guest-road-view';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your guest road page preview', robots: { index: false, follow: false } };

/**
 * The preview someone emailed to themselves. The road status is today's real status, the same as
 * a real guest page: the sample storm is never used here. Without a good link it goes to the hosts page.
 */
export default async function HostDemoPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  if (!hostsOn()) notFound();
  const { token } = await searchParams;
  const preview = await previewByToken(token).catch(() => null);
  if (!preview) redirect('/hosts');
  const data = await loadGuestData('Big Bear Lake', new Date());
  return (
    <div className="shell">
      <div className="host-demo-bar">
        <span>
          <strong>Preview.</strong> This is how your guests would see it.
        </span>
        <Link href="/hosts#start">Make it yours</Link>
      </div>
      <GuestRoadView host={{ name: preview.name, note: '', colorHex: hostColor(preview.color) }} data={data} />
      <Link className="button" href="/hosts#start" style={{ marginTop: 14 }}>
        Sign up to make this page yours
      </Link>
    </div>
  );
}
