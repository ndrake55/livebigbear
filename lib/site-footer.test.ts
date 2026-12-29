import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const footer = readFileSync(join('app', 'site-footer.tsx'), 'utf8');
const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? pages(path) : name.endsWith('.tsx') ? [path] : [];
  });

describe('the shared footer', () => {
  it('links, in order, to the places, the site pages and the small print', () => {
    const hrefs = [...footer.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/trails', '/off-road', '/lake', '/camping', '/snow-valley', '/about', '/help', '/partner-program', '/embed', '/hosts', '/sources', '/terms', '/privacy']);
    // The hosts link is drawn after the partner program, and only while hosts are switched on.
    expect(footer).toContain('hostsOn() ? [...SITE_LINKS.slice(0, 3), HOSTS_LINK, ...SITE_LINKS.slice(3)] : SITE_LINKS');
  });

  it('never links to the press page or to a private partner address', () => {
    expect(footer).not.toMatch(/'\/press/);
    expect(footer).not.toMatch(/'\/partners/);
    expect(footer).not.toMatch(/'\/r\//);
  });

  it('is the same for every visitor: no address, cookies, headers or browser code', () => {
    expect(footer).not.toMatch(/use client|usePathname|useSearchParams|cookies\(|headers\(|searchParams/);
  });

  it('is on every ordinary page, and on none of the pages that should not have it', () => {
    const uses = (file: string) => readFileSync(file, 'utf8').includes('<SiteFooter');
    const withIt = ['home-view.tsx', 'roads/[id]/road-page.tsx', 'snow-valley/page.tsx', 'explore/page.tsx', 'cameras/page.tsx', 'trails/page.tsx', 'off-road/page.tsx', 'lake/page.tsx', 'camping/page.tsx', 'about/page.tsx', 'help/page.tsx', 'sources/page.tsx', 'alerts/page.tsx', 'embed/page.tsx', 'terms/page.tsx', 'privacy/page.tsx', 'partner-program/page.tsx', 'partner-terms/page.tsx', 'hosts/page.tsx'];
    for (const f of withIt) expect(uses(join('app', f)), f).toBe(true);
    const without = ['map', 'demo', 'press', 'partners', 'status', 'alerts/confirm', 'alerts/unsubscribe', 'alerts/manage', 'alerts/text', 'alerts/sample', 'hosts/dashboard', 'hosts/login', 'hosts/confirm', 'hosts/check-email', 'hosts/demo', 'hosts/gift', 'p'];
    for (const dir of without) for (const f of pages(join('app', dir))) expect(uses(f), f).toBe(false);
  });

  it('no page shows the legal links twice', () => {
    for (const f of pages('app')) expect(readFileSync(f, 'utf8').includes('<LegalLinks'), f).toBe(false);
  });
});
