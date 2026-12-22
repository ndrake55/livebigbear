import { COMMUNITIES } from './communities';
import { ROUTES } from './routes';
import { SITE } from './site';

/**
 * The pages that are built ahead (see "Busy days" in PLAN.md). A built-ahead page is only made
 * again when somebody asks for it, so after a quiet night the first visitor would be handed last
 * night's copy while a new one is made. The scheduled job therefore marks these pages as out of
 * date and asks for each one itself, every run, so nobody is shown a copy older than about ten
 * minutes.
 */
export const readyPaths = (): string[] => ['/', '/now.json', '/map', ...ROUTES.map((r) => `/roads/${r.id}`), ...COMMUNITIES.map((c) => `/${c.slug}`)];

export interface WarmResult {
  asked: number;
  ok: number;
}

/** Asks the live site for each built-ahead page. Best effort: a slow or failed page is only counted. */
export async function warmPages(get: (url: string) => Promise<{ ok: boolean }> = (url) => fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'LiveBigBear-refresh' } })): Promise<WarmResult> {
  const paths = readyPaths();
  const done = await Promise.allSettled(paths.map((p) => get(`${SITE}${p}`)));
  return { asked: paths.length, ok: done.filter((d) => d.status === 'fulfilled' && d.value.ok).length };
}
