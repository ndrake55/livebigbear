import type { Metadata } from 'next';
import { HomeView } from '../home-view';

// Sample storm data, for looking at the layout on a clear day. Never listed in search results.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sample storm day', robots: { index: false, follow: false } };

/** /demo shows the home page with made-up storm data. Add ?scene=dusk-snow to preview one look of the header picture, and ?live=1 to keep the real data under it. */
export default async function DemoHome({ searchParams }: { searchParams: Promise<{ scene?: string; live?: string }> }) {
  const { scene, live } = await searchParams;
  return <HomeView demo={live === '1' ? undefined : 'storm'} scene={scene} />;
}
