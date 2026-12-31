/**
 * Every outside source the site reads, in one place: what we take, how often we look, what to
 * keep in mind, and where to see the original. The About page and the "where the data comes
 * from" page (/sources) both read this list, so they cannot drift apart.
 *
 * "how" must match the code that fetches the source. When a refresh time changes there, change it here.
 */
export interface Source {
  id: string;
  /** What the site shows from it. */
  what: string;
  /** Who publishes it. */
  from: string;
  /** How often the site looks. */
  how: string;
  /** What a reader should keep in mind. */
  limits: string;
  /** The publisher's own public page, for checking the original. */
  url: string;
  urlName: string;
  /** Where it shows on this site. */
  pages: { href: string; name: string }[];
}

export const SOURCES: Source[] = [
  {
    id: 'chains',
    what: 'Road status and chain control',
    from: 'Caltrans',
    how: 'Checked every 2 minutes',
    limits:
      'Caltrans posts chain control and closures by checkpoint, and the post can run behind the road in a fast-moving storm. This site shows a road as open only when Caltrans data says so; when Caltrans is not answering it says "No data", never "Open". Crashes are not in this feed; they come from the CHP log below.',
    url: 'https://quickmap.dot.ca.gov/',
    urlName: 'Caltrans QuickMap',
    pages: [
      { href: '/', name: 'Roads' },
      { href: '/map', name: 'Live map' },
    ],
  },
  {
    id: 'chp',
    what: 'Crashes, hazards and roadwork',
    from: 'California Highway Patrol',
    how: 'Checked every minute',
    limits:
      'These are dispatch logs, typed in shorthand while the incident is happening, and they can run minutes behind the road. CHP often leaves a report open after the road has cleared. The plain-words line under each incident is this site’s reading of the notes; the lines marked "CHP log" are the notes as written. Only Hwy 330, Hwy 18 and Hwy 38 are shown, not side streets.',
    url: 'https://cad.chp.ca.gov/',
    urlName: 'CHP traffic incident page (choose Inland)',
    pages: [{ href: '/#incidents', name: 'Roads' }],
  },
  {
    id: 'drive',
    what: 'Drive times',
    from: 'TomTom',
    how: 'Checked every 20 minutes at busy times and every 40 minutes otherwise, from 5 AM to 11 PM',
    limits:
      'Each time is from the bottom of the road to Big Bear Lake village, with live traffic, compared with TomTom’s usual time for that hour. It can be up to 40 minutes old, so a new crash may not show yet. It does not include chain control stops or putting chains on, and no time is shown for a way with a closed or blocked road.',
    url: 'https://www.tomtom.com/traffic-index/',
    urlName: 'TomTom traffic',
    pages: [{ href: '/#drive', name: 'Roads' }],
  },
  {
    id: 'signs',
    what: 'Electronic road signs',
    from: 'Caltrans',
    how: 'Checked every 2 minutes',
    limits:
      'These are the words on Caltrans’ changeable message signs, as written. Only signs on Hwy 18, 330 and 38, and freeway signs that name Big Bear or those roads, are shown, and only while lit. The drive time to Big Bear is Caltrans’ own estimate from one freeway sign in Highland; it is not from your door and it is missing whenever that sign shows something else.',
    url: 'https://quickmap.dot.ca.gov/',
    urlName: 'Caltrans QuickMap (turn on Message Signs)',
    pages: [{ href: '/#signs', name: 'Roads' }],
  },
  {
    id: 'cameras',
    what: 'Highway cameras',
    from: 'Caltrans',
    how: 'Camera list checked every 5 minutes',
    limits: 'Each picture is a still that Caltrans replaces from time to time, not live video. Cameras go dark in storms and at night some show very little. Resort and airport cameras are links to their own pages.',
    url: 'https://quickmap.dot.ca.gov/',
    urlName: 'Caltrans QuickMap (turn on Cameras)',
    pages: [{ href: '/cameras', name: 'Cameras' }],
  },
  {
    id: 'weather',
    what: 'Forecast, snow forecast and weather alerts',
    from: 'National Weather Service',
    how: 'Forecast checked every 30 minutes, alerts every 5 minutes',
    limits: 'The forecast is for a point in each community. Mountain weather changes quickly and snow totals are estimates. For a warning, the Weather Service text has the final word.',
    url: 'https://www.weather.gov/sgx/',
    urlName: 'National Weather Service, San Diego office',
    pages: [{ href: '/', name: 'Roads' }],
  },
  {
    id: 'now',
    what: 'Current temperature, wind and sky',
    from: 'Big Bear Airport weather station, through the National Weather Service',
    how: 'Latest reading, checked every 10 minutes',
    limits: 'One station at the airport in Big Bear City stands in for the whole valley. The reading is usually under an hour old. If the station goes quiet for two hours, the page shows the forecast for the current hour and says so. Fawnskin, Sugarloaf and the ski slopes can differ.',
    url: 'https://www.weather.gov/sgx/',
    urlName: 'National Weather Service, San Diego office',
    pages: [{ href: '/', name: 'Roads' }],
  },
  {
    id: 'snow',
    what: 'Snow on the ground',
    from: 'National Weather Service snow analysis (NOHRSC)',
    how: 'Checked every 3 hours',
    limits: 'This is a daily computer estimate for an area roughly half a mile across, not a measurement with a ruler. It is not a ski resort snow report: resorts measure their own runs and make snow.',
    url: 'https://www.nohrsc.noaa.gov/nsa/',
    urlName: 'National snow analysis',
    pages: [{ href: '/', name: 'Roads' }],
  },
  {
    id: 'fires',
    what: 'Fires',
    from: 'CAL FIRE',
    how: 'Checked every 5 minutes',
    limits: 'CAL FIRE lists the fires it is tracking, and a new fire can burn for a while before it appears. Acreage and containment are not updated minute by minute. For evacuations, follow the San Bernardino County Sheriff and fire officials, not this site.',
    url: 'https://www.fire.ca.gov/incidents',
    urlName: 'CAL FIRE incidents',
    pages: [{ href: '/', name: 'Roads' }],
  },
  {
    id: 'air',
    what: 'Air quality',
    from: 'AirNow, US Environmental Protection Agency',
    how: 'Checked every 30 minutes',
    limits: 'The nearest reporting area can be down the hill, so smoke in the valley may read differently. When there is no current reading the site shows the forecast and says so.',
    url: 'https://www.airnow.gov/',
    urlName: 'AirNow',
    pages: [{ href: '/', name: 'Roads' }],
  },
  {
    id: 'lake',
    what: 'Lake temperature, level and launch ramps',
    from: 'Big Bear Municipal Water District',
    how: 'Checked hourly',
    limits: 'These are the figures the water district posts on its own website, and they are only as fresh as its last update. Call the district before towing a boat up.',
    url: 'https://www.bbmwd.com/',
    urlName: 'Big Bear Municipal Water District',
    pages: [{ href: '/lake', name: 'Lake' }],
  },
  {
    id: 'trails',
    what: 'Trails and off-road routes',
    from: 'US Forest Service, San Bernardino National Forest',
    how: 'Checked every 6 hours',
    limits: 'Lines, lengths and allowed uses come from Forest Service records, which do not show snow, mud, downed trees or temporary closures. Difficulty and trailheads were checked by hand. Star ratings come only from visitors.',
    url: 'https://www.fs.usda.gov/sbnf',
    urlName: 'San Bernardino National Forest',
    pages: [
      { href: '/trails', name: 'Trails' },
      { href: '/off-road', name: 'Off-road' },
    ],
  },
  {
    id: 'camping',
    what: 'Campgrounds',
    from: 'Recreation.gov',
    how: 'Checked every 6 hours',
    limits: 'The list comes from Recreation.gov. Open dates and available sites are there, not here.',
    url: 'https://www.recreation.gov/',
    urlName: 'Recreation.gov',
    pages: [{ href: '/camping', name: 'Camping' }],
  },
  {
    id: 'maps',
    what: 'Maps',
    from: 'OpenStreetMap contributors, drawn by OpenFreeMap',
    how: 'The background map is not live',
    limits: 'The live parts of the map (road status, cameras, weather) are drawn on top from the sources above.',
    url: 'https://www.openstreetmap.org/copyright',
    urlName: 'OpenStreetMap',
    pages: [{ href: '/map', name: 'Live map' }],
  },
];
