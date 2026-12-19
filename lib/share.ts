import { LABEL, type Level } from './status';

/**
 * The short line a visitor shares: what the roads are doing and when it was checked. It carries
 * its own time, so it stays honest after it has been forwarded. No road is called open unless
 * Caltrans data says so.
 */
export function shareText(verdict: { headline: string }, routes: { name: string; level: Level }[], asOf: string): string {
  const headline = verdict.headline.replace(/\.$/, '');
  const affected = routes.filter((r) => r.level !== 'open' && r.level !== 'unknown').map((r) => `${r.name}: ${LABEL[r.level]}`);
  return [`Big Bear roads at ${asOf}: ${headline}.`, affected.length ? `${affected.join(', ')}.` : ''].filter(Boolean).join(' ');
}

/** The same for one road. */
export function shareRoadText(road: { name: string; level: Level }, asOf: string): string {
  return `${road.name} to Big Bear at ${asOf}: ${road.level === 'unknown' ? 'no Caltrans data right now' : LABEL[road.level]}.`;
}
