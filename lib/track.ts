import { getSql, hasDb } from './db';
import { SITE } from './site';

/**
 * The things worth counting besides page views. They show in Vercel Web Analytics under Events.
 * These count moments ("someone confirmed their email"), not totals: a person who signs up and
 * later leaves is one of each. The running totals are on the data check page.
 */
export type SiteEvent =
  | 'Email signup'
  | 'Email confirmed'
  | 'Email unsubscribed'
  | 'Text plan checkout started'
  | 'Text plan paid'
  | 'Text plan ended'
  | 'Host signup started'
  | 'Host checkout started'
  | 'Host signed up'
  | 'Host promo claimed';

/**
 * Where events are sent. Vercel's own helper posts to the deployment's generated address
 * (VERCEL_URL), which Vercel's deployment protection answers with a sign-in page, so every event
 * was dropped without a trace (seen Dec 22, 2026: signups happened and Events stayed empty).
 * The site's public address is never behind that protection, and it is where the page-view
 * script posts too.
 */
export const eventsUrl = () => `${SITE}/_vercel/insights/event`;

/** What goes to Vercel for one event. No address, cookie value or anything about a person beyond what a page view already sends. */
export function eventBody(event: SiteEvent, data: Record<string, string | number | boolean>, referer: string | null, at: number) {
  return { o: referer || SITE, ts: at, sdkn: '@vercel/analytics/server', sdkv: '2.0.1', r: '', en: event, ed: Object.keys(data).length > 0 ? data : undefined };
}

type Send = (url: string, init: RequestInit) => Promise<{ status: number }>;

/** The headers of the request being served, when Vercel provides them and none were passed in. */
function contextHeaders(): Headers | null {
  try {
    const h = (globalThis as any)[Symbol.for('@vercel/request-context')]?.get?.()?.headers;
    return h ? new Headers(h) : null;
  } catch {
    return null;
  }
}

/**
 * Record one event. Rules:
 *  - never an email address, phone number, token or anything else about a person. Only the event
 *    name and, at most, a plain word such as a road.
 *  - never in the way: it waits at most a second and a half, and a failure is swallowed, so a
 *    signup or a payment can never fail because counting did.
 *  - only the live site sends. A preview or a local copy never does.
 * Pass the visitor's request when there is one, so Vercel can tie the event to the visit.
 * The outcome of the latest send is kept for the data check page, so a silent failure shows.
 */
export async function count(event: SiteEvent, data: Record<string, string | number | boolean> = {}, request?: Request, send: Send = fetch, live = process.env.VERCEL_ENV === 'production'): Promise<void> {
  if (!live) return;
  const at = Date.now();
  let outcome = 'No answer within 1.5 seconds.';
  try {
    const headers = request?.headers ?? contextHeaders();
    const sent = send(eventsUrl(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': headers?.get('user-agent') ?? 'livebigbear-server',
        'x-vercel-ip': headers?.get('x-forwarded-for') ?? '',
        'x-va-server': '1',
        ...(headers?.get('cookie') ? { cookie: headers.get('cookie') as string } : {}),
      },
      body: JSON.stringify(eventBody(event, data, headers?.get('referer') ?? null, at)),
      cache: 'no-store',
    }).then((res) => {
      outcome = res.status >= 200 && res.status < 300 ? `Accepted (${res.status}).` : `Refused (${res.status}).`;
    });
    await Promise.race([sent, new Promise<void>((done) => setTimeout(done, 1500))]);
  } catch (e) {
    outcome = `Could not send: ${e instanceof Error ? e.message.slice(0, 80) : 'error'}`;
  }
  await noteEvent(event, outcome, at).catch(() => undefined);
}

export interface LastEvent {
  event: string;
  outcome: string;
  at: string;
  total: number;
}

async function noteEvent(event: string, outcome: string, at: number): Promise<void> {
  if (!hasDb()) return;
  const sql = getSql();
  await sql`CREATE TABLE IF NOT EXISTS app_notes (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  const last = await lastEvent();
  const value = JSON.stringify({ event, outcome, at: new Date(at).toISOString(), total: (last?.total ?? 0) + 1 } satisfies LastEvent);
  await sql`INSERT INTO app_notes (key, value) VALUES ('events_last', ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()`;
}

/** The latest event sent and what Vercel answered, for the data check page. */
export async function lastEvent(): Promise<LastEvent | null> {
  if (!hasDb()) return null;
  try {
    const rows = await getSql()`SELECT value FROM app_notes WHERE key = 'events_last'`;
    return rows[0] ? (JSON.parse(String(rows[0].value)) as LastEvent) : null;
  } catch {
    return null;
  }
}
