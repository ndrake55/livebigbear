/** One advertisement. For now these are written here by hand; later they will come from paying advertisers. */
export interface Sponsor {
  id: string;
  name: string;
  /** One short line under the name. */
  line: string;
  /** Where a tap goes. */
  url: string;
}

const somebody = (line: string, campaign: string): Sponsor => ({
  id: 'somebody-cards',
  name: 'Somebody.Cards',
  line,
  url: `https://somebody.cards/?utm_source=livebigbear&utm_medium=sponsor&utm_campaign=${campaign}`,
});

/**
 * The ad shown in each spot. An empty spot shows nothing at all.
 * - home: the home screen and community pages
 * - explore: the Explore page, aimed at local businesses
 * - pages: every other public page (roads, trails, off-road, lake, cameras, camping)
 * The Alerts pages, the map, and the Terms and Privacy pages carry no ads.
 */
export const SPONSORS: Record<'home' | 'explore' | 'pages', Sponsor | null> = {
  home: somebody('One tap shares your number, site and socials.', 'home'),
  explore: somebody('Run a business in Big Bear? Share it with one tap of a card.', 'explore'),
  pages: somebody('One tap shares your number, site and socials.', 'pages'),
};
