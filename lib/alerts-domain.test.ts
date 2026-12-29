import { describe, expect, it } from 'vitest';
// @ts-expect-error The config is a plain .mjs file with no type declarations.
import config from '../next.config.mjs';

const MAIN = 'https://www.livebigbear.com';
const HOSTS = ['livebigbearalerts.com', 'www.livebigbearalerts.com'];

describe('the outreach domain, livebigbearalerts.com', () => {
  it('sends every address to the real site, and comes before every other redirect', async () => {
    const all = await config.redirects();
    const first = all.slice(0, 4);
    expect(first).toEqual(
      HOSTS.flatMap((value) => [
        { source: '/partners', has: [{ type: 'host', value }], destination: `${MAIN}/partner-program`, permanent: false },
        // One rule covers the home page and every other path. Next keeps the query string.
        { source: '/:path*', has: [{ type: 'host', value }], destination: `${MAIN}/:path*`, permanent: false },
      ]),
    );
  });

  it('applies to that domain only: no other redirect names a host, and none matches the real site or a preview', async () => {
    const all = await config.redirects();
    const withHost = all.filter((r: any) => (r.has ?? []).some((h: any) => h.type === 'host'));
    expect(withHost.length).toBe(4);
    for (const r of withHost) {
      const host = r.has.find((h: any) => h.type === 'host').value;
      expect(HOSTS).toContain(host);
      // Exact names, so "livebigbear.com", "www.livebigbear.com" and "something.vercel.app" never match.
      expect(new RegExp(`^${host}$`).test('www.livebigbear.com')).toBe(false);
      expect(new RegExp(`^${host}$`).test('livebigbear.com')).toBe(false);
      expect(new RegExp(`^${host}$`).test('livebigbear-git-main.vercel.app')).toBe(false);
    }
    // The site's own redirects are still there, unchanged, after the four new ones.
    expect(all[4]).toMatchObject({ source: '/', destination: '/demo' });
    expect(all.length).toBe(10);
  });
});
