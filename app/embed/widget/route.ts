import { badgeOf, widgetHtml, type BadgeRoad } from '@/lib/badge';
import { SITE } from '@/lib/site';
import { getIncidents } from '@/lib/chp';
import { effectiveRoads } from '@/lib/closure';
import { loadSnapshot, pacificTime } from '@/lib/view';

export const dynamic = 'force-dynamic';

/**
 * The live box other websites show in a frame. A plain page with no script: it reloads itself
 * every three minutes, and every link opens the full site in a new tab.
 */
export async function GET() {
  let ok = false;
  let routes: BadgeRoad[] = [];
  let asOf = pacificTime(new Date().toISOString());
  try {
    const [snap, chp] = await Promise.all([loadSnapshot(undefined), getIncidents()]);
    ok = snap.ok;
    routes = effectiveRoads(snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level })), chp);
    asOf = pacificTime(snap.fetchedAt);
  } catch {
    // The box then says the status is not available.
  }
  return new Response(widgetHtml(badgeOf(ok, routes, asOf), routes, SITE), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=300',
      'X-Robots-Tag': 'noindex',
    },
  });
}
