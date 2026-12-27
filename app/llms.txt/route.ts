import { COMMUNITIES } from '@/lib/communities';
import { hostsOn } from '@/lib/hosts';
import { ROUTES } from '@/lib/routes';
import { SITE } from '@/lib/site';

export const revalidate = 86400;

/** A plain-text guide to the site for AI assistants, following the llms.txt convention. */
export function GET() {
  const text = `# Live Big Bear

> Live conditions for the Big Bear Valley in the San Bernardino Mountains of Southern California: chain control and road status on every highway up the mountain, weather for each community, cameras, trails, off-road routes, the lake and campgrounds. Free, with no account needed. Pages are refreshed every few minutes from official sources.

Live Big Bear covers Big Bear Lake, Big Bear City, Sugarloaf, Fawnskin and Baldwin Lake. It is an independent community app and is not run by Caltrans, the Forest Service or any government agency. For anything safety-critical, such as evacuations or road closures, the official agency has the final word.

## Roads and chain control
- [All roads into Big Bear](${SITE}/): which roads are open, where chains are required, and the easiest way up right now
${ROUTES.map((r) => `- [${r.name}](${SITE}/roads/${r.id}): ${r.sub}`).join('\n')}
- [Snow Valley road conditions](${SITE}/snow-valley): chain control and closures on the drive to Snow Valley, on Hwy 18 east of Running Springs
- [Sledding and snow play](${SITE}/sledding): the snow tubing parks and free snow play on forest land, with today's snow on the ground in town and whether chains are needed to get there (winter)
- [Current road status as JSON](${SITE}/now.json): the one-line answer, each road's status and chain control, every CHP incident with a plain-words cause, and weather alerts in effect. Refreshed about once a minute. Free to read and quote with a link back. Drive times are on the pages, not in the feed.
- [Live cameras](${SITE}/cameras): webcams for the highways, the ski resorts, Big Bear Boulevard, the airport and the bald eagle nest
- [Live road map](${SITE}/map): road status, highway and resort cameras, weather and any nearby fires

## Weather by community
${COMMUNITIES.map((c) => `- [${c.name}](${SITE}/${c.slug}): current weather, forecast and expected snow`).join('\n')}

## Getting outside
- [Trails](${SITE}/trails): hiking, mountain biking and horse trails with difficulty, length, trailhead directions, a map and visitor ratings
- [Off-road routes](${SITE}/off-road): 4x4, ATV and dirt bike routes with allowed vehicles and open season
- [The lake](${SITE}/lake): water temperature, lake level and which public launch ramps are open
- [Camping](${SITE}/camping): nearby campgrounds with tonight's forecast low at each, a map, directions and visitor ratings
- [About](${SITE}/about): who runs Live Big Bear and how often each source is checked

## Where the data comes from
- Road status and chain control: Caltrans
- Weather, snow forecasts and alerts: National Weather Service
- Fires: CAL FIRE
- Air quality: AirNow (US EPA)
- Trails and off-road routes: US Forest Service, San Bernardino National Forest
- Lake figures: Big Bear Municipal Water District
- Campgrounds: Recreation.gov

## For local businesses and partners
- [Partner program](${SITE}/partner-program): local pages, newsletters, shops and rentals earn a one-time amount for each new paid text alert subscriber they send. How it works, when partners are paid and how to apply
- [Partner terms](${SITE}/partner-terms): the rules partners agree to
${hostsOn() ? `- [Guest road alerts for cabin hosts](${SITE}/hosts): Big Bear cabin hosts and rental agencies get a live road conditions page with their own name on it, a QR code for the cabin, and free road alerts for their guests during a stay. Prices and how to sign up\n` : ''}`;
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
