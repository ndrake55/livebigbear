import type { Metadata } from 'next';
import { MapPageView } from '../../map/map-page';

// Sample storm data, for looking at the layout on a clear day. Never listed in search results.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sample storm day map', robots: { index: false, follow: false } };

export default function DemoMap() {
  return <MapPageView demo="storm" />;
}
