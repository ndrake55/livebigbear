import { COMMUNITIES } from './communities';

export const PAGE_KINDS = ['home', 'town', 'road', 'map', 'cameras', 'alerts', 'other'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/**
 * The kind of page an address is, for counting. A kind, never the full address, so nothing
 * private (a settings link, a phone sign-in) can end up in a count.
 */
export function pageKind(pathname: string): PageKind {
  const path = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/') return 'home';
  if (path === '/map') return 'map';
  if (path === '/cameras') return 'cameras';
  if (path.startsWith('/roads/')) return 'road';
  if (path === '/alerts' || path.startsWith('/alerts/')) return 'alerts';
  if (COMMUNITIES.some((c) => path === `/${c.slug}`)) return 'town';
  return 'other';
}

/** A page kind sent by a browser, checked against the list. Anything else is dropped. */
export const cleanPageKind = (raw: unknown): PageKind | null => (PAGE_KINDS as readonly string[]).includes(String(raw)) ? (raw as PageKind) : null;
