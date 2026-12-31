import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from './db';
import { BUSY_MINUTES, FIRST_HOUR, GAP_MS, isBusy, refreshMinutes, getDriveTimes, inHours, LAST_HOUR, paceOf, parseTrip, refreshDriveTimes, REFRESH_MINUTES, requestCounts, RETRY_MS, tripUrl, WAYS } from './drivetime';
import { APPROACHES } from './routes';

// Jan 13, 2027 is a Wednesday: an ordinary day, with no busy hours.
const at = (hhmm: string, day = 13) => new Date(`2027-01-${day}T${hhmm}:00-08:00`);
const answer = (seconds: number, usual: number, meters: number) => ({ routes: [{ summary: { travelTimeInSeconds: seconds, historicTrafficTravelTimeInSeconds: usual, noTrafficTravelTimeInSeconds: usual - 120, lengthInMeters: meters } }] });
const METERS: Record<string, number> = { '330': 50_000, crestline: 64_000, '38': 84_000, back: 40_000 };

describe('drive times', () => {
  let pg: PGlite;
  let sql: Sql;
  let asked: string[] = [];
  let failing = false;
  let busyOnce = new Set<number>();
  let waits: number[] = [];
  const wait = async (ms: number) => void waits.push(ms);
  const ask = async (url: string) => {
    asked.push(url);
    if (busyOnce.has(asked.length)) return { ok: false, status: 429, json: async () => ({}) };
    if (failing) return { ok: false, status: 429, json: async () => ({}) };
    const way = WAYS.find((w) => url.includes(`${w.via.lat},${w.via.lon}`))!;
    return { ok: true, status: 200, json: async () => answer(3120, 2880, METERS[way.id]) };
  };
  beforeAll(async () => {
    pg = new PGlite();
    sql = async (strings, ...values) => (await pg.query(strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), ''), values as unknown[])).rows as Record<string, any>[];
  });
  afterAll(async () => {
    delete process.env.TOMTOM_API_KEY;
    await pg.close();
  });
  beforeEach(async () => {
    await pg.exec('DROP TABLE IF EXISTS app_notes');
    asked = [];
    failing = false;
    busyOnce = new Set();
    waits = [];
    process.env.TOMTOM_API_KEY = 'test-key-123';
  });

  it('covers the same four ways up as the rest of the site', () => {
    expect(WAYS.map((w) => w.legs)).toEqual(APPROACHES.map((a) => a.legs));
  });

  it('asks eight times, one way and direction each, through a point on that road', async () => {
    expect(await refreshDriveTimes(at('08:00'), sql, ask, wait)).toBe('Asked TomTom 8 times: 8 answered.');
    expect(asked).toHaveLength(8);
    expect(asked[0]).toContain('/34.13116,-117.20037:34.15745,-117.18471:34.2439,-116.9114/json');
    expect(asked[1]).toContain('/34.2439,-116.9114:34.15745,-117.18471:34.13116,-117.20037/json');
    const data = await getDriveTimes(undefined, at('08:05'), sql);
    expect(data.ok).toBe(true);
    expect(data.trips.find((t) => t.way === '330' && t.dir === 'up')).toEqual({ way: '330', dir: 'up', minutes: 52, usual: 48, delay: 4, miles: 31.1, pace: 'normal', onWay: true });
  });

  it('stays inside the budget: once every 40 minutes, never overnight, however often the job runs', async () => {
    let day = 0;
    for (let minute = 0; minute < 24 * 60; minute += 10) {
      const hh = String(Math.floor(minute / 60)).padStart(2, '0');
      const mm = String(minute % 60).padStart(2, '0');
      await refreshDriveTimes(at(`${hh}:${mm}`), sql, ask, wait);
      day = asked.length;
    }
    // 5 AM to 11 PM is 18 hours: 27 rounds of 8.
    expect(day).toBe(216);
    expect(await requestCounts(at('23:30'), sql)).toEqual({ today: 216, month: 216 });
    expect(await refreshDriveTimes(at('02:00', 17), sql, ask, wait)).toBe('Outside the hours drive times are checked.');
    expect(inHours(at(`0${FIRST_HOUR}:00`))).toBe(true);
    expect(inHours(at(`${LAST_HOUR}:00`))).toBe(false);
    expect(REFRESH_MINUTES).toBe(40);
  });

  it('checks twice as often in the busy hours, and the week stays inside the budget', async () => {
    const dayTotal = async (day: number) => {
      await pg.exec('DROP TABLE IF EXISTS app_notes');
      asked = [];
      for (let minute = 0; minute < 24 * 60; minute += 10) {
        await refreshDriveTimes(at(`${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`, day), sql, ask, wait);
      }
      return asked.length;
    };
    // Jan 15 is a Friday, 16 a Saturday, 17 a Sunday, 18 a Monday.
    const week = { fri: await dayTotal(15), sat: await dayTotal(16), sun: await dayTotal(17), mon: await dayTotal(18) };
    expect(week).toEqual({ fri: 312, sat: 272, sun: 320, mon: 216 });
    // A 31-day month with five of each weekend day, the worst case, plus Live Cajon Pass's 9,424.
    const month = 5 * (week.fri + week.sat + week.sun) + 16 * 216;
    expect(month).toBeLessThan(8_100);
    expect(month + 9_424).toBeLessThan(18_000);
    expect(BUSY_MINUTES % 10).toBe(0);
    expect([isBusy(at('13:59', 15)), isBusy(at('14:00', 15)), isBusy(at('21:59', 15)), isBusy(at('22:00', 15))]).toEqual([false, true, true, false]);
    expect([isBusy(at('06:59', 16)), isBusy(at('07:00', 16)), isBusy(at('12:00', 16))]).toEqual([false, true, false]);
    expect([isBusy(at('10:59', 17)), isBusy(at('11:00', 17)), isBusy(at('20:00', 17))]).toEqual([false, true, false]);
    expect(refreshMinutes(at('09:00', 13))).toBe(40);
    expect(refreshMinutes(at('15:00', 15))).toBe(20);
  });

  it('DRIVE_BUSY=on makes every hour a busy hour, for a holiday', async () => {
    process.env.DRIVE_BUSY = 'on';
    try {
      expect(isBusy(at('09:00', 13))).toBe(true);
      expect(refreshMinutes(at('09:00', 13))).toBe(20);
      // Still never overnight.
      expect(await refreshDriveTimes(at('02:00', 13), sql, ask, wait)).toBe('Outside the hours drive times are checked.');
    } finally {
      delete process.env.DRIVE_BUSY;
    }
  });

  it('a page never asks TomTom', async () => {
    await getDriveTimes(undefined, at('08:00'), sql).catch(() => null);
    expect(asked).toHaveLength(0);
  });

  it('shows nothing once the answer is too old, and says when times are checked overnight', async () => {
    await refreshDriveTimes(at('22:40'), sql, ask, wait);
    expect((await getDriveTimes(undefined, at('22:50'), sql)).ok).toBe(true);
    const night = await getDriveTimes(undefined, at('02:00', 17), sql);
    expect(night.ok).toBe(false);
    expect(night.why).toBe('Drive times are checked from 5 AM to 11 PM.');
  });

  it('does not keep trying when TomTom refuses, and never keeps the key', async () => {
    failing = true;
    expect(await refreshDriveTimes(at('08:00'), sql, ask, wait)).toBe('Asked TomTom 16 times: 0 answered, 8 failed.');
    expect(await refreshDriveTimes(at('08:10'), sql, ask, wait)).toBe('Still fresh.');
    const data = await getDriveTimes(undefined, at('08:12'), sql);
    expect(data.ok).toBe(false);
    expect(data.errors).toHaveLength(8);
    const stored = JSON.stringify((await pg.query('SELECT value FROM app_notes')).rows);
    expect(stored).not.toContain('test-key-123');
  });

  it('spaces the requests out, and tries once more when TomTom says too many', async () => {
    // What happened on the first live round: the sixth, seventh and eighth were turned away.
    busyOnce = new Set([6, 8, 10]);
    expect(await refreshDriveTimes(at('08:00'), sql, ask, wait)).toBe('Asked TomTom 11 times: 8 answered.');
    expect(waits.filter((ms) => ms === GAP_MS)).toHaveLength(7);
    expect(waits.filter((ms) => ms === RETRY_MS)).toHaveLength(3);
    expect(GAP_MS).toBeGreaterThanOrEqual(500);
    expect((await getDriveTimes(undefined, at('08:01'), sql)).trips).toHaveLength(8);
  });

  it('does not show a time when TomTom went another way', () => {
    const way = WAYS[0];
    expect(parseTrip(answer(3000, 2900, 50_000), way, 'up')?.onWay).toBe(true);
    // 60 miles for a 31 mile trip: TomTom is routing around something.
    expect(parseTrip(answer(6000, 2900, 97_000), way, 'up')?.onWay).toBe(false);
    expect(parseTrip({ routes: [] }, way, 'up')).toBeNull();
  });

  it('calls a trip slow at 10 minutes over usual and jammed at 25', () => {
    expect(paceOf(52, 48)).toBe('normal');
    expect(paceOf(60, 48)).toBe('slow');
    expect(paceOf(75, 48)).toBe('jammed');
  });

  it('is off without a key', async () => {
    delete process.env.TOMTOM_API_KEY;
    expect(await refreshDriveTimes(at('08:00'), sql, ask, wait)).toBe('No TomTom key.');
    expect((await getDriveTimes(undefined, at('08:00'), sql)).enabled).toBe(false);
    expect(tripUrl(WAYS[0], 'up', 'abc')).toContain('key=abc');
  });
});
