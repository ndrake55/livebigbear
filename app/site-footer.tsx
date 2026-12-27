import Link from 'next/link';
import type { ReactNode } from 'react';
import { hostsOn } from '@/lib/hosts';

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
/** Shown only once guest road alerts for hosts are switched on (a site setting, the same for every visitor). */
const HOSTS_LINK = { href: '/hosts', label: 'For cabin hosts' };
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
      <Row links={hostsOn() ? [...SITE_LINKS.slice(0, 3), HOSTS_LINK, ...SITE_LINKS.slice(3)] : SITE_LINKS} label="About this site" />
      <Row links={SMALL} label="Sources and legal" small />
    </footer>
  );
}
