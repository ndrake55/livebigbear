import type { Metadata } from 'next';
import { RoadPage } from '../../../roads/[id]/road-page';

// Sample storm data, for looking at the layout on a clear day. Never listed in search results.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sample storm day road', robots: { index: false, follow: false } };

export default async function DemoRoad({ params }: { params: Promise<{ id: string }> }) {
  return <RoadPage id={(await params).id} demo="storm" />;
}
