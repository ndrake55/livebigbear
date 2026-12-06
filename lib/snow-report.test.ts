import { describe, expect, it } from 'vitest';
import { figure, findFeedUrls, parseFeed, readSettings, snowLine } from './snow-report';

const area = (base: unknown, new24: unknown) => ({ BaseIn: base, BaseCm: '0', Last24HoursIn: new24 });
const feed = {
  Resorts: [
    {
      Name: 'Big Bear Mountain Resort',
      MountainAreas: [
        { Name: 'Bear Mountain', SnowReport: { BaseArea: area('--', '--'), SummitArea: area('30', '2'), PreferredBaseReporting: 'Summit', TotalOpenLifts: 3, TotalLifts: 7, TotalOpenTrails: '9', TotalTrails: '26', LastUpdate: '2026-12-05 06:10' } },
        { Name: 'Snow Summit', SnowReport: { BaseArea: area('24', '0'), MidMountainArea: area('36', '0'), TotalOpenLifts: 4, TotalLifts: 11, TotalOpenTrails: 8, TotalTrails: 31 } },
        { Name: 'Snow Valley Mountain Resort', SnowReport: { BaseArea: area('--', '--'), TotalOpenLifts: '--', TotalLifts: 6 } },
        { Name: 'Somewhere Else', SnowReport: { BaseArea: area('80', '5') } },
      ],
    },
  ],
};

describe('resort snow report', () => {
  it('treats dashes and blanks as not reported, never as zero', () => {
    expect(figure('--')).toBeNull();
    expect(figure('')).toBeNull();
    expect(figure('0')).toBe(0);
    expect(figure('24.5')).toBe(24.5);
    expect(figure(18)).toBe(18);
    expect(figure(undefined)).toBeNull();
  });
  it('reads the three local mountains from a nested feed, using the area the resort leads with', () => {
    const { mountains, updated } = parseFeed(feed);
    expect(mountains.map((m) => m.name)).toEqual(['Snow Summit', 'Bear Mountain', 'Snow Valley']);
    expect(mountains[0]).toMatchObject({ baseIn: 24, new24In: 0, liftsOpen: 4, lifts: 11, trailsOpen: 8, trails: 31 });
    expect(mountains[1]).toMatchObject({ baseIn: 30, new24In: 2, liftsOpen: 3, trailsOpen: 9 });
    expect(mountains[2]).toMatchObject({ baseIn: null, new24In: null, liftsOpen: null, lifts: 6 });
    expect(updated).toBe('2026-12-05 06:10');
  });
  it('copes with a flat list and with nothing useful', () => {
    expect(parseFeed([{ Name: 'Snow Summit', SnowReport: { BaseArea: area(12, 1) } }]).mountains).toEqual([
      { name: 'Snow Summit', baseIn: 12, new24In: 1, liftsOpen: null, lifts: null, trailsOpen: null, trails: null },
    ]);
    expect(parseFeed({ error: 'nope' }).mountains).toEqual([]);
    expect(parseFeed(null).mountains).toEqual([]);
  });
  it('finds feed and settings addresses in a page', () => {
    const html = '<script>var a="https:\\/\\/mtnpowder.com\\/feed\\/v3.json?bearer_token=abc123&amp;resortId%5B%5D=5";</script><div data-src="//v4.mtnfeed.com/resorts/big-bear.json"></div>';
    const out = findFeedUrls(html);
    expect(out.feeds).toEqual(['https://mtnpowder.com/feed/v3.json?bearer_token=abc123&resortId%5B%5D=5']);
    expect(out.settings).toEqual(['https://v4.mtnfeed.com/resorts/big-bear.json']);
    expect(findFeedUrls('<p>nothing</p>')).toEqual({ feeds: [], settings: [] });
  });
  it('reads ids and a key from a settings file of unknown layout', () => {
    expect(readSettings({ widget: { bearerToken: 'abcdefgh1234', resortIds: [5, '6'] }, other: { id: 99 } })).toEqual({ ids: [5, 6], key: 'abcdefgh1234' });
    expect(readSettings({ resortId: 7 })).toEqual({ ids: [7], key: '' });
  });
  it('writes one line for the header, led by the deepest base', () => {
    const { mountains } = parseFeed(feed);
    expect(snowLine({ ok: true, mountains, updated: '', steps: [] })).toBe('Bear Mountain: 30 in on the runs, 2 in new');
    expect(snowLine({ ok: true, mountains: [mountains[2]], updated: '', steps: [] })).toBe('');
  });
});
