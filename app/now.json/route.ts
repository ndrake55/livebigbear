import { getIncidents } from '@/lib/chp';
import { COMMUNITIES } from '@/lib/communities';
import { buildFeed } from '@/lib/feed';
import { APPROACHES } from '@/lib/routes';
import { loadSnapshot } from '@/lib/view';
import { getWeather } from '@/lib/weather';

// Built ahead and refreshed once a minute, like the pages, so any number of readers cost the same.
export const revalidate = 60;

/** The current answer as plain data. See lib/feed.ts for what is in it and why drive times are not. */
export async function GET() {
  const [snap, chp, weather] = await Promise.all([loadSnapshot(undefined), getIncidents(), getWeather(COMMUNITIES[0])]);
  return new Response(JSON.stringify(buildFeed(snap, chp, weather.ok ? weather.alerts : [], APPROACHES), null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Any website may read it from the browser.
      'Access-Control-Allow-Origin': '*',
    },
  });
}
