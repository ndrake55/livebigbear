import type { Metadata } from 'next';
import { MapPageView } from './map-page';

// Built ahead and refreshed every two minutes. Must not read the address: see app/page.tsx.
export const revalidate = 120;

export const metadata: Metadata = {
  alternates: { canonical: '/map' },
  title: 'Big Bear road map: live chain control, cameras and weather',
  description:
    'Live map of chain control, road cameras and weather on every road into the Big Bear Valley: Hwy 18, 330 and 38.',
};

export default function MapPage() {
  return <MapPageView />;
}
