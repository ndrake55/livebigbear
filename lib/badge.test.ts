import { describe, expect, it } from 'vitest';
import { badgeCode, badgeOf, badgeSvg, statusSize, widgetCode, widgetHtml, type BadgeRoad } from './badge';
import { ROUTES } from './routes';
import type { Level } from './status';

const roads = (levels: Partial<Record<string, Level>> = {}): BadgeRoad[] => ROUTES.map((r) => ({ id: r.id, name: r.name, level: levels[r.id] ?? 'open' }));

describe('the badge for other websites', () => {
  it('says all routes are open only when Caltrans data says so', () => {
    expect(badgeOf(true, roads(), '6:05 AM')).toEqual({ tone: 'open', status: 'All routes open', detail: 'Hwy 330, Hwy 18 and Hwy 38', asOf: '6:05 AM' });
  });
  it('never says open without data', () => {
    for (const b of [badgeOf(false, roads(), '6:05 AM'), badgeOf(true, ROUTES.map((r) => ({ id: r.id, name: r.name, level: 'unknown' as Level })), '6:05 AM'), badgeOf(false, [], '6:05 AM')]) {
      expect(b.tone).toBe('unknown');
      expect(`${b.status} ${b.detail}`).not.toMatch(/open/i);
    }
  });
  it('names up to two affected roads, and puts a closure ahead of chains', () => {
    const b = badgeOf(true, roads({ '330': 'closed', '38': 'r2' }), '6:05 AM');
    expect(b.tone).toBe('closed');
    expect(b.detail).toBe('330: Closed  ·  38: Chains R2');
    expect(badgeOf(true, roads({ '38': 'r1' }), '6:05 AM').tone).toBe('chains');
  });
  it('counts the roads instead of cutting off a long list', () => {
    expect(badgeOf(true, roads({ '330': 'r2', '18-crestline': 'r1', '18-front': 'r1' }), '6:05 AM').detail).toBe('3 roads affected. Tap for each one.');
  });
  it('draws a picture that says the same thing in words, in both colours', () => {
    const b = badgeOf(true, roads({ '330': 'closed' }), '6:05 AM');
    for (const theme of ['dark', 'light'] as const) {
      const svg = badgeSvg(b, theme);
      expect(svg).toContain('aria-label="Roads to Big Bear at 6:05 AM: 1 of 5 routes closed. 330: Closed. From Live Big Bear."');
      expect(svg).toContain('livebigbear.com');
    }
  });
  it('escapes anything that could break out of the picture or the box', () => {
    const b = { tone: 'open' as const, status: '<script>"x"&', detail: '', asOf: '' };
    expect(badgeSvg(b)).not.toContain('<script>');
    expect(widgetHtml(b, [{ id: 'x', name: '<img onerror=1>', level: 'open' }], 'https://www.livebigbear.com')).not.toMatch(/<script>|<img/);
  });
  it('lists every road in the live box, with no script', () => {
    const html = widgetHtml(badgeOf(true, roads({ '38': 'r2' }), '6:05 AM'), roads({ '38': 'r2' }), 'https://www.livebigbear.com');
    for (const r of ROUTES) expect(html).toContain(r.name);
    expect(html).toContain('Chains R2');
    expect(html).not.toContain('<script');
  });
  it('gives code with a real link back to the site', () => {
    expect(badgeCode('https://www.livebigbear.com')).toContain('<a href="https://www.livebigbear.com/"');
    expect(badgeCode('https://www.livebigbear.com', 'light')).toContain('badge.svg?theme=light');
    expect(widgetCode('https://www.livebigbear.com')).toContain('<a href="https://www.livebigbear.com/" rel="nofollow">Live Big Bear</a>');
  });
  it('marks every link in the pasted code nofollow, as Google asks for widget links', () => {
    const site = 'https://www.livebigbear.com';
    for (const code of [badgeCode(site), badgeCode(site, 'light'), widgetCode(site)]) {
      const links = code.match(/<a [^>]*>/g) ?? [];
      expect(links.length).toBeGreaterThan(0);
      expect(links.every((l) => l.includes('rel="nofollow"'))).toBe(true);
      // The link names the site. It is not a search phrase.
      expect(code).not.toContain('chain control');
    }
  });
  it('draws a long answer smaller so it fits the badge', () => {
    expect(statusSize('All routes open')).toBe(19);
    // The longest answers the site gives. At 15px a letter is about 8px wide and the badge has 280px for them.
    for (const long of ['1 closed, chains on 1 of 5 routes', 'Chains required on 3 of 5 routes', 'Road status not available']) {
      expect(long.length * statusSize(long) * 0.56).toBeLessThan(280);
    }
  });
});
