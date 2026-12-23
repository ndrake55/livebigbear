import { TapLink } from './tap';
import Link from 'next/link';
import { alertsOn } from '@/lib/alerts-on';
import { SignupForm } from './signup-form';

/**
 * The one signup prompt used across the site, so it reads the same everywhere.
 *
 * - "block": the compact email signup with a line about the paid text plan.
 * - "line": a single quiet link to the Alerts page, for pages where people are browsing.
 *
 * Both carry the class `alert-prompt`, which is hidden for visitors who already get alerts
 * (see lib/alerts-flag.ts). Nothing renders until email alerts are switched on.
 */
export function AlertPrompt({
  variant = 'block',
  road,
  id,
}: {
  variant?: 'block' | 'line';
  /** On a road page: sign the visitor up for this road, and say so. */
  road?: { id: string; name: string };
  /** Tells two prompts on one page apart. */
  id?: string;
}) {
  if (!alertsOn()) return null;

  if (variant === 'line') {
    return (
      <p className="note alert-prompt">
        <Link href="/alerts">Get road and weather alerts by email or text</Link>
      </p>
    );
  }

  return (
    <section className="card alert-prompt" aria-label="Sign up for alerts">
      <h2>{road ? `Get alerts when ${road.name} changes` : 'Get road alerts by email'}</h2>
      <p className="note" style={{ marginTop: 4, marginBottom: 10 }}>
        {road
          ? `Free. An email when ${road.name} closes or needs chains, and nothing on clear days. Add other roads any time.`
          : 'Free. Only when conditions change: chains, closures and snow. Nothing on clear days.'}
      </p>
      <SignupForm road={road?.id} formId={id} />
      <p className="alert-prompt-text">
        <TapLink href="/alerts#text" event="Text offer tapped">
          Want texts instead? $24 a year.
        </TapLink>
      </p>
    </section>
  );
}
