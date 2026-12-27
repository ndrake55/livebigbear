import type { MetadataRoute } from 'next';
import { hostsOn } from '@/lib/hosts';
import { getCampgrounds } from '@/lib/camping';
import { COMMUNITIES } from '@/lib/communities';
import { getOffRoad } from '@/lib/offroad';
import { ROUTES } from '@/lib/routes';
import { getTrails } from '@/lib/trails';

export const revalidate = 86400;

import { SITE as BASE } from '@/lib/site';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // If the Forest Service is not answering, the sitemap simply lists fewer pages.
  const [trails, offroad, camps] = await Promise.all([getTrails(), getOffRoad(), getCampgrounds()]);
  const page = (path: string, priority: number, changeFrequency: 'hourly' | 'daily' | 'weekly' = 'hourly') => ({
    url: `${BASE}${path}`,
    changeFrequency,
    priority,
  });
  return [
    page('/', 1),
    page('/map', 0.9),
    ...ROUTES.map((r) => page(`/roads/${r.id}`, 0.9)),
    ...COMMUNITIES.map((c) => page(`/${c.slug}`, 0.8)),
    page('/snow-valley', 0.8),
    page('/sledding', 0.7),
    page('/explore', 0.7, 'daily'),
    page('/trails', 0.8, 'daily'),
    page('/off-road', 0.8, 'daily'),
    page('/lake', 0.8, 'daily'),
    ...trails.trails.map((t) => page(`/trails/${t.slug}`, 0.6, 'weekly')),
    ...offroad.routes.map((r) => page(`/off-road/${r.slug}`, 0.6, 'weekly')),
    page('/cameras', 0.9),
    page('/camping', 0.7, 'daily'),
    page('/about', 0.4, 'weekly'),
    page('/sources', 0.4, 'weekly'),
    page('/help', 0.4, 'weekly'),
    page('/embed', 0.4, 'weekly'),
    page('/partner-program', 0.4, 'weekly'),
    page('/partner-terms', 0.2, 'weekly'),
    page('/terms', 0.2, 'weekly'),
    page('/privacy', 0.2, 'weekly'),
    ...camps.campgrounds.map((c) => page(`/camping/${c.slug}`, 0.6, 'weekly')),
    page('/alerts', 0.5, 'weekly'),
    // Only once guest road alerts for hosts are switched on.
    ...(hostsOn() ? [page('/hosts', 0.6, 'weekly')] : []),
  ];
}
