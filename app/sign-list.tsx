import { bigBearTime, signWarnings, type SignData } from '@/lib/signs';
import { pacificTime } from '@/lib/view';

/** One sign, drawn like the sign itself: amber letters on black, one row per line of the sign. */
function Board({ label, lines, text }: { label: string; lines: string[]; text: string }) {
  return (
    <div className="sign-card">
      <span className="sign-dots" aria-hidden="true" />
      <div className="sign-body">
        <span className="sign-label">{label}</span>
        <strong className="sign-board">
          {lines.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </strong>
        <span className="sign-text">{text}</span>
      </div>
    </div>
  );
}

/**
 * What Caltrans' electronic road signs say right now: warnings and closure notices first, then
 * Caltrans' own drive time to Big Bear when a freeway sign is showing it. `route` limits it to
 * signs standing on one road. Renders nothing when no sign has anything to say, or the sign
 * file is not answering: a blank sign is not news.
 */
export function SignList({ data, route, hideTime }: { data: SignData; route?: string; hideTime?: boolean }) {
  if (!data.ok) return null;
  const now = new Date(data.fetchedAt);
  const warnings = signWarnings(data.signs, now).filter((s) => !route || s.route === route);
  // `hideTime`: the page already shows TomTom's drive times, and two different numbers would only confuse.
  const time = route || hideTime ? null : bigBearTime(data.signs, now);
  if (warnings.length === 0 && !time) return null;
  return (
    <section id="signs" aria-label="Caltrans road signs">
      <div className="sign-stack">
        {warnings.map((s) => (
          <Board key={s.id} label="Caltrans sign" lines={s.lines} text={`${s.where}${s.at ? ` · as of ${pacificTime(s.at)}` : ''}${data.demo ? ' · sample data' : ''}`} />
        ))}
        {time && <Board label="Caltrans drive time" lines={[`BIG BEAR ${time.minutes} MIN`]} text={`As shown on the sign on ${time.from}. From that sign, not from your door.`} />}
      </div>
    </section>
  );
}
