/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    const demo = [{ type: 'query', key: 'demo', value: 'storm' }];
    return [
      // The sample-data preview used to be ?demo=storm on the real pages. Reading the address made
      // those pages get built again for every visitor, so the preview moved to /demo.
      { source: '/', has: demo, destination: '/demo', permanent: false },
      { source: '/map', has: demo, destination: '/demo/map', permanent: false },
      { source: '/roads/:id', has: demo, destination: '/demo/roads/:id', permanent: false },
      { source: '/', has: [{ type: 'query', key: 'scene' }], destination: '/demo?live=1', permanent: false },
      // Old-style town links, /?c=fawnskin, go to the town's own page.
      { source: '/', has: [{ type: 'query', key: 'c', value: '(?<place>[a-z0-9-]+)' }], destination: '/:place', permanent: true },
      // The town pages. The names are listed in lib/communities.ts; a test keeps the two in step.
      { source: '/:town(big-bear-lake|big-bear-city|sugarloaf|fawnskin|baldwin-lake)', has: demo, destination: '/demo/:town', permanent: false },
    ];
  },
};
export default nextConfig;
