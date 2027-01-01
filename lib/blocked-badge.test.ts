import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Incident } from './chp';
import { closuresOf, effectiveRoads } from './closure';

/**
 * Jan 1, 2027: CHP reported every lane of Hwy 18 via Crestline blocked by a slide. The red banner
 * said "blocked" while the same road's row in the list still showed a green dot and "Open",
 * because the row read Caltrans chain control only. Two sources, one row: it must not contradict
 * itself.
 */
describe('a road CHP reports fully blocked, in the home page list', () => {
  const home = readFileSync(join('app', 'home-view.tsx'), 'utf8');
  const rows = home.slice(home.indexOf('<div className="road-rows">'), home.indexOf('<ShareButton'));

  it('shows a red dot and "Blocked", never "Open", and says which source says what', () => {
    expect(rows).toContain("const chpShut = Boolean(banner?.roads.some((b) => b.id === r.def.id)) && r.level !== 'closed';");
    expect(rows).toContain("<span className={`road-dot dot-${chpShut ? 'closed' : r.level}`}");
    expect(rows).toContain("<span className={`tag tag-${chpShut ? 'closed' : r.level}`}>{chpShut ? 'Blocked' : LABEL[r.level]}</span>");
    expect(rows).toContain('CHP reports every lane blocked, see below. Caltrans has not closed it.');
  });

  it('a road Caltrans itself has closed still says "Closed", and lanes partly blocked still says what Caltrans says', () => {
    // chpShut is false for a Caltrans closure, so the usual label is used.
    expect(rows).toContain("r.level !== 'closed'");
    expect(rows).toContain('CHP: lanes blocked, see below');
  });

  it('the rule behind it: a full CHP blockage counts as closed everywhere else too', () => {
    const roads = [{ id: '18-crestline', name: 'Hwy 18 via Crestline', level: 'open' as const }, { id: '330', name: 'Hwy 330', level: 'open' as const }];
    const slide: Incident = { id: '1', route: '18-crestline', kind: 'hazard', impact: 'closed', title: 'Slide on the road', where: 'Hwy 18 at Mormon Springs', direction: '', at: '2027-01-01T19:22:00.000Z', time: '11:22 AM', notes: [], lat: 34.2, lon: -117.27 };
    const chp = { ok: true, incidents: [slide] };
    expect(closuresOf(roads, chp).map((c) => c.id)).toEqual(['18-crestline']);
    expect(effectiveRoads(roads, chp).map((r) => r.level)).toEqual(['closed', 'open']);
  });
});
