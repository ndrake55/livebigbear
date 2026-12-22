import { describe, expect, it } from 'vitest';
import { SAMPLE_INCIDENTS } from './chp';
import { buildFeed, FEED_VERSION, summaryStatus } from './feed';
import { APPROACHES, ROUTES } from './routes';
import type { Level } from './status';

const snap = (levels: Partial<Record<string, Level>> = {}, ok = true) => ({
  ok,
  fetchedAt: '2027-01-16T16:00:00.000Z',
  routes: ROUTES.map((def) => ({ def, level: levels[def.id] ?? ('open' as Level), description: levels[def.id] ? 'Chains required' : 'No chain controls', since: levels[def.id] ? '4:12 PM on Jan 15' : '' })),
});
const chp = (incidents = SAMPLE_INCIDENTS.slice(0, 0), ok = true) => ({ ok, incidents, fetchedAt: '2027-01-16T16:00:30.000Z' });
const at = new Date('2027-01-16T16:01:00.000Z');
const keys = (o: object) => Object.keys(o).sort();

describe('public data feed', () => {
  it('keeps the same field names and version as Live Cajon Pass', () => {
    const feed = buildFeed(snap({ '330': 'r2' }), chp(SAMPLE_INCIDENTS), [{ event: 'Winter Storm Warning', headline: 'Until 4 AM' }], APPROACHES, at);
    expect(FEED_VERSION).toBe(1);
    expect(keys(feed)).toEqual(['about', 'driveTime', 'generatedAt', 'incidents', 'roads', 'site', 'sources', 'summary', 'use', 'version', 'weatherAlerts']);
    expect(keys(feed.summary)).toEqual(['detail', 'headline', 'page', 'status']);
    expect(keys(feed.roads[0])).toEqual(['detail', 'id', 'name', 'page', 'since', 'status', 'statusText']);
    expect(keys(feed.incidents)).toEqual(['asOf', 'list', 'ok', 'source']);
    expect(keys(feed.incidents.list[0])).toEqual(['direction', 'id', 'lanes', 'plain', 'road', 'startedAt', 'title', 'type', 'where']);
    expect(keys(feed.weatherAlerts[0])).toEqual(['ends', 'event', 'headline', 'source']);
    expect(keys(feed.driveTime)).toEqual(['included', 'page', 'why']);
    expect(keys(feed.sources)).toEqual(['page', 'roads']);
    expect(feed.roads.map((r) => r.id)).toEqual(ROUTES.map((r) => r.id));
  });

  it('carries no drive time', () => {
    const text = JSON.stringify(buildFeed(snap(), chp(), [], APPROACHES, at));
    expect(text).toContain('"included":false');
    expect(text).not.toMatch(/\d+ min\b|minutes"/);
  });

  it('says all open when it is', () => {
    const feed = buildFeed(snap(), chp(), [], APPROACHES, at);
    expect(feed.summary.status).toBe('open');
    expect(feed.summary.headline).toBe('All routes open');
    expect(feed.roads.every((r) => r.status === 'open')).toBe(true);
  });

  it('counts a road CHP reports fully blocked as closed, and says who reports it', () => {
    const feed = buildFeed(snap(), chp(SAMPLE_INCIDENTS), [], APPROACHES, at);
    const r330 = feed.roads.find((r) => r.id === '330')!;
    expect(feed.summary.status).toBe('closed');
    expect(r330.status).toBe('closed');
    expect(r330.detail).toBe('CHP reports every lane blocked. See incidents.');
    expect(feed.incidents.list.find((i) => i.road === '330')?.lanes).toBe('all-blocked');
  });

  it('never reads as "no crashes" when CHP is not answering', () => {
    const feed = buildFeed(snap(), chp(SAMPLE_INCIDENTS, false), [], APPROACHES, at);
    expect(feed.incidents.ok).toBe(false);
    expect(feed.incidents.list).toEqual([]);
    expect(feed.incidents.note).toContain('does not mean there are no crashes');
    expect(feed.summary.status).toBe('open');
  });

  it('marks a kept CHP list as kept', () => {
    const feed = buildFeed(snap(), { ...chp(SAMPLE_INCIDENTS), keptFrom: '2027-01-16T15:55:00.000Z' }, [], APPROACHES, at);
    expect(feed.incidents.asOf).toBe('2027-01-16T15:55:00.000Z');
    expect(feed.incidents.keptFrom).toBe('2027-01-16T15:55:00.000Z');
  });

  it('never says open when Caltrans is not answering', () => {
    const feed = buildFeed(snap({}, false), chp(), [], APPROACHES, at);
    expect(feed.summary.status).toBe('unknown');
    expect(feed.roads.every((r) => r.status === 'unknown')).toBe(true);
    expect(feed.sources.roads.ok).toBe(false);
  });

  it('picks one word for the summary, worst first', () => {
    expect(summaryStatus(['open', 'r2', 'closed'], true)).toBe('closed');
    expect(summaryStatus(['open', 'r1'], true)).toBe('chains');
    expect(summaryStatus(['open', 'open'], true)).toBe('incident');
    expect(summaryStatus(['open', 'unknown'], false)).toBe('open');
  });
});
