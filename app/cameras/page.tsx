import type { Metadata } from 'next';
import Link from 'next/link';
import { checkStreams, wallOf } from '@/lib/cam-wall';
import { getCameras } from '@/lib/cameras';
import { checkStills } from '@/lib/cam-check';
import { CamWall } from './cam-wall';
import { SPONSORS } from '@/lib/sponsors';
import { SponsorRow } from '../sponsor-row';
import { AlertPrompt } from '../alert-prompt';
import { SiteFooter } from '../site-footer';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Big Bear webcams: live cameras for the roads, ski resorts and village',
  description:
    'Live Big Bear webcams in one place: Caltrans highway cameras, Snow Summit, Bear Mountain and Snow Valley, Big Bear Boulevard, the airport and the bald eagle nest.',
  alternates: { canonical: '/cameras' },
};

export default async function CamerasPage() {
  const data = await getCameras();
  const { wall: listed, offSite } = wallOf(data.cameras);
  // Streams YouTube will not play here are listed as not answering from the start.
  const wall = await checkStills(await checkStreams(listed));

  return (
    <div className="shell">
      <div className="title">
        <h1>Live cameras</h1>
        <p>Every Big Bear webcam in one place, with a new picture every minute.</p>
      </div>

      {!data.ok && <div className="notice">The Caltrans highway cameras are not available right now. The others still work.</div>}

      <CamWall cams={wall} offSite={offSite} />

      <AlertPrompt variant="block" />

      <SponsorRow sponsor={SPONSORS.pages} />

      <p className="note">
        Cameras belong to their owners and can go offline without notice. A camera that stops answering moves to the bottom of this page and comes back by itself. See where each one is on the{' '}
        <Link href="/map">live map</Link>.
      </p>
      <SiteFooter />
    </div>
  );
}
