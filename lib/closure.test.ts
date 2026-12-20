import { describe, expect, it } from 'vitest';
import { badgeOf } from './badge';
import type { Incident } from './chp';
import { closureBanner, closuresOf, effectiveRoads, roadAnswer, type Road } from './closure';
import { APPROACHES, ROUTES } from './routes';
import { shareText } from './share';
import type { Level } from './status';

const roads = (levels: Partial<Record<string, Level>> = {}, since = ''): Road[] => ROUTES.map((r) => ({ id: r.id, name: r.name, level: levels[r.id] ?? 'open', since: levels[r.id] ? since : '' }));
const log = (route: string, impact: Incident['impact'], more: Partial<Incident> = {}): Incident => ({
  id: `${route}-${impact}`, route, kind: 'crash', impact, title: 'Crash, injuries unknown', where: `Hwy ${route.split('-')[0]} southbound, at Live Oak Dr`, direction: 'southbound', at: '', time: '9:05 PM', notes: [], lat: 0, lon: 0, ...more,
});
const chp = (...incidents: Incident[]) => ({ ok: true, incidents });
const DOWN = { ok: false, incidents: [] };

describe('closure mode', () => {
  it('has no banner and the usual answer when nothing is closed', () => {
    expect(closureBanner(roads(), chp(), APPROACHES)).toBeNull();
    expect(roadAnswer(roads(), chp(), APPROACHES).headline).toBe('All routes open');
  });

  it('names a road Caltrans has closed and the ways up that are not closed', () => {
    const b = closureBanner(roads({ '330': 'closed', '18-crestline': 'r2' }, '4:12 PM on Jan 15'), chp(), APPROACHES)!;
    expect(b.title).toBe('Hwy 330 is closed');
    expect(b.lines).toEqual(['Caltrans reports Hwy 330 closed, since 4:12 PM on Jan 15.']);
    expect(b.ways).toBe('Not closed right now: Hwy 18 through Crestline (Chains R2); Hwy 38 from Redlands (no chain control); Hwy 18 from Lucerne Valley (no chain control).');
  });

  it('counts a road as closed when CHP reports every lane blocked, and says CHP said so', () => {
    const data = chp(log('330', 'closed'));
    const b = closureBanner(roads(), data, APPROACHES)!;
    expect(b.title).toBe('Hwy 330 is blocked');
    expect(b.lines).toEqual(['CHP reports every lane blocked by a crash on Hwy 330 southbound, at Live Oak Dr, reported 9:05 PM.']);
    // Caltrans still reads open, but the answer at the top no longer says "All routes open".
    const v = roadAnswer(roads(), data, APPROACHES);
    expect(v.headline).toBe('1 of 5 routes closed');
    expect(v.detail).toBe('Easiest way up right now: Hwy 18 through Crestline.');
  });

  it('does not treat lanes blocked, roadwork or a street in the valley as a closure', () => {
    for (const i of [log('330', 'blocking'), log('330', 'closed', { kind: 'roadwork' }), log('valley', 'closed'), log('330', 'info')]) {
      expect(closureBanner(roads(), chp(i), APPROACHES), i.id).toBeNull();
    }
    expect(roadAnswer(roads(), chp(log('330', 'blocking')), APPROACHES)).toEqual({ headline: 'All routes open', detail: 'No chain controls on the roads into the valley. CHP reports lanes blocked on Hwy 330.' });
  });

  it('knows a blocked Hwy 18 front side cuts off both Hwy 330 and Crestline', () => {
    const b = closureBanner(roads(), chp(log('18-front', 'closed')), APPROACHES)!;
    expect(b.ways).toBe('Not closed right now: Hwy 38 from Redlands (no chain control); Hwy 18 from Lucerne Valley (no chain control).');
  });

  it('says so when every way up is closed', () => {
    const all = closureBanner(roads({ '18-front': 'closed', '38': 'closed' }), chp(log('18-back', 'closed')), APPROACHES)!;
    expect(all.title).toBe('Hwy 18 front side, Hwy 38 and Hwy 18 back side are closed or blocked');
    expect(all.ways).toBe('No way into the valley is reported clear of closures right now. Check with Caltrans before you drive.');
  });

  it('names a road once when both Caltrans and CHP report it', () => {
    expect(closuresOf(roads({ '330': 'closed' }), chp(log('330', 'closed')))).toHaveLength(1);
  });

  it('falls back to chain control alone when CHP is not answering', () => {
    expect(closureBanner(roads(), DOWN, APPROACHES)).toBeNull();
    expect(roadAnswer(roads({ '38': 'r1' }), DOWN, APPROACHES).headline).toBe('Chains required on 1 of 5 routes');
    expect(effectiveRoads(roads(), DOWN).every((r) => r.level === 'open')).toBe(true);
  });

  it('keeps the share line and the badge in step with the home page', () => {
    const data = chp(log('330', 'closed'));
    const now = effectiveRoads(roads(), data);
    expect(shareText(roadAnswer(roads(), data, APPROACHES), now, '9:10 PM')).toBe('Big Bear roads at 9:10 PM: 1 of 5 routes closed. Hwy 330: Closed.');
    expect(badgeOf(true, now, '9:10 PM')).toMatchObject({ tone: 'closed', status: '1 of 5 routes closed', detail: '330: Closed' });
  });
});
