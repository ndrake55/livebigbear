import { badgeOf, badgeSvg, type Badge } from '@/lib/badge';
import { getIncidents } from '@/lib/chp';
import { effectiveRoads } from '@/lib/closure';
import { loadSnapshot, pacificTime } from '@/lib/view';

export const dynamic = 'force-dynamic';

/** The status badge as a picture, for other websites. Held for two minutes so a busy host page costs us little. */
export async function GET(request: Request) {
  const theme = new URL(request.url).searchParams.get('theme') === 'light' ? 'light' : 'dark';
  let badge: Badge;
  try {
    const [snap, chp] = await Promise.all([loadSnapshot(undefined), getIncidents()]);
    // The badge must never say less than the home page: a road CHP reports fully blocked counts as closed.
    badge = badgeOf(snap.ok, effectiveRoads(snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level })), chp), pacificTime(snap.fetchedAt));
  } catch {
    badge = badgeOf(false, [], pacificTime(new Date().toISOString()));
  }
  return new Response(badgeSvg(badge, theme), {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=300',
      'Access-Control-Allow-Origin': '*',
      'X-Robots-Tag': 'noindex',
    },
  });
}
