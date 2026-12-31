import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Incident } from './chp';
import { setSqlForTests, type Sql } from './db';
import { INCIDENT_LOG_DAYS, incidentKey, listIncidentLog, outcomeOf, recordIncidents, resetIncidentLogForTests } from './incident-log';

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), '');
    return (await pg.query(text, values as unknown[])).rows as Record<string, any>[];
  };
  setSqlForTests(sql);
});
afterAll(async () => {
  setSqlForTests(null);
  await pg.close();
});
beforeEach(async () => {
  resetIncidentLogForTests();
  // Test database only: start each case from nothing.
  await pg.exec('DROP TABLE IF EXISTS chp_incident_log');
});

const T0 = new Date('2026-12-30T18:00:00Z');
const plus = (min: number) => new Date(T0.getTime() + min * 60_000);
const inc = (over: Partial<Incident> = {}): Incident => ({ id: '0412', route: '330', kind: 'crash', impact: 'info', title: 'Crash, no injuries', where: 'Hwy 330 northbound, at Highland Ave', direction: 'northbound', at: '2026-12-30T17:55:00.000Z', time: '9:55 AM', notes: [], lat: 34.2, lon: -117.1, ...over });
const chp = (incidents: Incident[], over: Record<string, unknown> = {}) => ({ ok: true, incidents, ...over });

describe('the CHP incident log', () => {
  it('writes one row per report and keeps the worst it ever was', async () => {
    await recordIncidents(chp([inc()]), [], null, T0);
    await recordIncidents(chp([inc({ impact: 'blocking', plain: 'Lane 1 blocked.' })]), [], null, plus(10));
    await recordIncidents(chp([inc({ impact: 'info' })]), [], null, plus(20));
    const [row, ...rest] = await listIncidentLog();
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ route: '330', title: 'Crash, no injuries', worst: 'blocking', runs: 3, closedRuns: 0, plain: 'Lane 1 blocked.', outcome: 'some' });
    expect(row.firstSeen.toISOString()).toBe(T0.toISOString());
    expect(row.lastSeen.toISOString()).toBe(plus(20).toISOString());
  });

  it('notes the alert on the report it was about, with how many texts and emails went', async () => {
    const shut = inc({ impact: 'closed' });
    await recordIncidents(chp([shut, inc({ id: '0500', route: '18' })]), [], { alerted: [] }, T0);
    await recordIncidents(chp([shut, inc({ id: '0500', route: '18' })]), [], { alerted: ['330'], texts: { sent: 7, failed: 0, capped: 1 }, email: { sent: 40, failed: 0 } }, plus(10));
    // A later check does not overwrite the first count.
    await recordIncidents(chp([shut]), [], { alerted: ['330'], texts: { sent: 0, failed: 0, capped: 0 } }, plus(20));
    const rows = await listIncidentLog();
    expect(rows.find((r) => r.route === '330')).toMatchObject({ outcome: 'alerted', texts: 7, emails: 40, closedRuns: 3 });
    expect(rows.find((r) => r.route === '330')!.announcedAt!.toISOString()).toBe(plus(10).toISOString());
    expect(rows.find((r) => r.route === '18')).toMatchObject({ outcome: 'none', texts: 0 });
  });

  it('says why a full blockage did not alert', () => {
    expect(outcomeOf({ worst: 'closed', closedRuns: 1, announced: false, caltransClosed: false })).toBe('brief');
    expect(outcomeOf({ worst: 'closed', closedRuns: 3, announced: false, caltransClosed: true })).toBe('caltrans');
    expect(outcomeOf({ worst: 'closed', closedRuns: 3, announced: false, caltransClosed: false })).toBe('unsent');
    expect(outcomeOf({ worst: 'closed', closedRuns: 2, announced: true, caltransClosed: false })).toBe('alerted');
    expect(outcomeOf({ worst: 'blocking', closedRuns: 0, announced: false, caltransClosed: false })).toBe('some');
    expect(outcomeOf({ worst: 'info', closedRuns: 0, announced: false, caltransClosed: false })).toBe('none');
  });

  it('remembers that Caltrans had the road closed', async () => {
    await recordIncidents(chp([inc({ impact: 'closed' })]), ['330'], { alerted: [] }, T0);
    await recordIncidents(chp([inc({ impact: 'closed' })]), [], { alerted: [] }, plus(10));
    expect((await listIncidentLog())[0].outcome).toBe('caltrans');
  });

  it('writes nothing when CHP is not answering, is a kept copy, is switched off or is demo data', async () => {
    for (const over of [{ ok: false }, { keptFrom: T0.toISOString() }, { off: true }, { demo: true }]) expect((await recordIncidents(chp([inc()], over), [], null, T0)).seen).toBe(0);
    expect(await listIncidentLog()).toEqual([]);
  });

  it('leaves roadwork out', async () => {
    expect((await recordIncidents(chp([inc({ kind: 'roadwork' }), inc({ id: '0600' })]), [], null, T0)).seen).toBe(1);
    expect((await listIncidentLog()).map((r) => r.key)).toEqual(['0600:2026-12-30']);
  });

  it('the same CHP number on another day is another report', async () => {
    await recordIncidents(chp([inc()]), [], null, T0);
    await recordIncidents(chp([inc({ at: '2026-12-31T17:55:00.000Z' })]), [], null, plus(24 * 60));
    expect((await listIncidentLog()).length).toBe(2);
    expect(incidentKey({ id: '7', at: '' }, T0)).toBe('7:2026-12-30');
  });

  it('drops reports last seen more than 30 days ago, and only those', async () => {
    await recordIncidents(chp([inc({ id: 'old' })]), [], null, T0);
    const later = plus((INCIDENT_LOG_DAYS + 1) * 24 * 60);
    const run = await recordIncidents(chp([inc({ id: 'new', at: later.toISOString() })]), [], null, later);
    expect(run.dropped).toBe(1);
    expect((await listIncidentLog()).map((r) => r.key.split(':')[0])).toEqual(['new']);
  });
});

describe('the incident log in the app', () => {
  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('is written after the alerts have run, and never sends anything itself', () => {
    const cron = read('app', 'api', 'cron', 'poll', 'route.ts');
    expect(cron.indexOf('runBlockageAlerts(')).toBeLessThan(cron.indexOf('recordIncidents('));
    expect(read('lib', 'incident-log.ts')).not.toMatch(/sendText|sendMail|textOnce|deliver\(/);
  });

  it('is shown only on the owner page, which sits behind the owner sign-in', () => {
    const page = read('app', 'partners', 'admin', 'page.tsx');
    expect(page).toContain('<IncidentLogSection />');
    for (const f of [['app', 'status', 'page.tsx'], ['app', 'now.json', 'route.ts']]) expect(read(...f)).not.toMatch(/incident-log|chp_incident_log/);
  });
});
