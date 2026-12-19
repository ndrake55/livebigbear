import { badgeOf, badgeSvg, type Badge } from '@/lib/badge';
import { loadSnapshot, pacificTime } from '@/lib/view';

export const dynamic = 'force-dynamic';

/** The status badge as a picture, for other websites. Held for two minutes so a busy host page costs us little. */
export async function GET(request: Request) {
  const theme = new URL(request.url).searchParams.get('theme') === 'light' ? 'light' : 'dark';
  let badge: Badge;
  try {
    const snap = await loadSnapshot(undefined);
    badge = badgeOf(snap.ok, snap.routes.map((r) => ({ id: r.def.id, name: r.def.name, level: r.level })), pacificTime(snap.fetchedAt));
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
