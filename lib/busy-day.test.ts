import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMUNITIES } from './communities';

/**
 * The pages a storm sends a rush of people to must be built ahead and served ready. One line that
 * reads the address, a cookie or a header quietly turns a page into one the server builds again for
 * every visitor. This test fails when that happens, with the page named.
 */
const READY_PAGES = ['app/page.tsx', 'app/[community]/page.tsx', 'app/map/page.tsx', 'app/roads/[id]/page.tsx', 'app/cameras/page.tsx', 'app/lake/page.tsx', 'app/explore/page.tsx', 'app/about/page.tsx', 'app/sources/page.tsx', 'app/help/page.tsx', 'app/now.json/route.ts'];
// Parts those pages are made of.
const SHARED = ['app/home-view.tsx', 'app/map/map-page.tsx', 'app/roads/[id]/road-page.tsx', 'app/layout.tsx', 'app/alert-prompt.tsx', 'app/share-button.tsx', 'app/incident-list.tsx', 'app/sign-list.tsx', 'app/drive-times.tsx', 'app/sponsor-row.tsx', 'app/weather-section.tsx'];
const PER_VISITOR = [/searchParams/, /\bcookies\(/, /\bheaders\(\)/, /force-dynamic/, /\bconnection\(/, /noStore/];

describe('busy-day pages', () => {
  it.each([...READY_PAGES, ...SHARED])('%s is not built again for each visitor', (file) => {
    const text = readFileSync(file, 'utf8');
    for (const p of PER_VISITOR) expect(text, `${file} uses ${p}`).not.toMatch(p);
  });

  it('forwards the old sample address for every town', () => {
    const config = readFileSync('next.config.mjs', 'utf8');
    expect(config).toContain(`/:town(${COMMUNITIES.map((c) => c.slug).join('|')})`);
  });
});
