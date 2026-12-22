import { bigBearTime, signWarnings, type SignData } from '@/lib/signs';
import { pacificTime } from '@/lib/view';

/**
 * What Caltrans' electronic road signs say right now: warnings and closure notices first, then
 * Caltrans' own drive time to Big Bear when a freeway sign is showing it. `route` limits it to
 * signs standing on one road. Renders nothing when no sign has anything to say, or the sign
 * file is not answering: a blank sign is not news.
 */
export function SignList({ data, route, heading }: { data: SignData; route?: string; heading: 'h2' | 'bento' }) {
  if (!data.ok) return null;
  const now = new Date(data.fetchedAt);
  const warnings = signWarnings(data.signs, now).filter((s) => !route || s.route === route);
  const time = route ? null : bigBearTime(data.signs, now);
  if (warnings.length === 0 && !time) return null;
  const title = <h2>On Caltrans road signs</h2>;
  return (
    <section id="signs" className={heading === 'bento' ? 'bento' : undefined}>
      {heading === 'bento' ? <div className="bento-head">{title}</div> : title}
      <div className="list">
        {warnings.map((s) => (
          <div key={s.id} className="row row-static">
            <span className="row-text">
              <span className="row-name sign-words">{s.lines.join(' / ')}</span>
              <span className="row-sub">
                Sign on {s.where}
                {s.at && ` · as of ${pacificTime(s.at)}`}
              </span>
            </span>
          </div>
        ))}
        {time && (
          <div className="row row-static">
            <span className="row-text">
              <span className="row-name">Big Bear: {time.minutes} minutes</span>
              <span className="row-sub">Caltrans&apos; drive time, as shown on its sign on {time.from}</span>
            </span>
          </div>
        )}
      </div>
      <p className="note">
        The words on Caltrans&apos; electronic signs, as written{data.demo ? ' (sample data here)' : ''}, checked every 2 minutes. A blank sign is not shown.{time ? ' The drive time is from that sign, not from your door.' : ''}
      </p>
    </section>
  );
}
