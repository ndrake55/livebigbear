import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { communityBySlug } from '@/lib/communities';
import { HomeView } from '../../home-view';

// Sample storm data, for looking at the layout on a clear day. Never listed in search results.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sample storm day', robots: { index: false, follow: false } };

export default async function DemoCommunity({ params }: { params: Promise<{ community: string }> }) {
  const picked = communityBySlug((await params).community);
  if (!picked) notFound();
  return <HomeView demo="storm" picked={picked} />;
}
