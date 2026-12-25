import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The links at the bottom of every ordinary page. Plain links, the same for every visitor: it
 * reads no address, cookies or headers, so the built-ahead pages stay built ahead in a storm.
 * Each page adds it by hand inside its own column, which already leaves room for the fixed
 * bottom bar. The press page is sent by email only and is deliberately not linked here.
 */
const PLACES = [
  { href: '/trails', label: 'Trails' },
  { href: '/off-road', label: 'Off-road' },
  { href: '/lake', label: 'Lake' },
  { href: '/camping', label: 'Camping' },
  { href: '/snow-valley', label: 'Snow Valley' },
];
const SITE_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/help', label: 'Help' },
  { href: '/partner-program', label: 'Partner program' },
  { href: '/embed', label: 'Free badge' },
];
const SMALL = [
  { href: '/sources', label: 'Data sources' },
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
];

const Row = ({ links, label, small = false }: { links: { href: string; label: string }[]; label: string; small?: boolean }) => (
  <nav className={small ? 'foot-row foot-small' : 'foot-row'} aria-label={label}>
    {links.map((l) => (
      <Link key={l.href} href={l.href}>
        {l.label}
      </Link>
    ))}
  </nav>
);

/** `children` is the page's own line above the links: a data disclaimer, the install button. */
export function SiteFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="foot site-foot">
      {children && <div className="foot-note">{children}</div>}
      <Row links={PLACES} label="Things to do" />
      <Row links={SITE_LINKS} label="About this site" />
      <Row links={SMALL} label="Sources and legal" small />
    </footer>
  );
}
