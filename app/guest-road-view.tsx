import type { ReactNode } from 'react';
import type { GuestData } from '@/lib/guest-data';
import { LiveCam } from './live-cam';

/**
 * The road page a cabin host gives their guests. Plain presentation, filled from data handed in,
 * so the same component draws a host's real page and the live preview on the hosts page.
 *
 * `host` is null for the neutral page shown when a host's plan has ended: road information with
 * nobody's name on it. No sponsor rows and no text plan offer, ever.
 */
export function GuestRoadView({
  host,
  data,
  preview = false,
  alerts,
}: {
  host: { name: string; note: string; colorHex: string } | null;
  data: GuestData;
  /** Inside the phone mock-up on the hosts page: links go nowhere and the camera is left out. */
  preview?: boolean;
  /** The "alerts for your stay" box, on a real guest page whose host's plan is running. */
  alerts?: ReactNode;
}) {
  const href = (path: string) => (preview ? undefined : path);
  return (
    <div className="guest">
      <header className="guest-head" style={{ background: host?.colorHex ?? '#12202e' }}>
        <div className="eyebrow">{host ? 'Road conditions for guests of' : 'Road conditions for'}</div>
        <div className="guest-name">{host ? host.name : 'Big Bear'}</div>
      </header>

      {host?.note && (
        <section className="guest-note">
          <div className="eyebrow">From your host</div>
          <p>{host.note}</p>
        </section>
      )}

      <section className={`hero-verdict hero-${data.mood}`} aria-label="Getting up the hill">
        <div className="hero-verdict-text">
          <div className="eyebrow">Getting up the hill</div>
          <h1>{data.headline}</h1>
          {data.detail && <div>{data.detail}</div>}
          {data.checkedAt && <div className="since">Checked with Caltrans at {data.checkedAt}</div>}
        </div>
      </section>

      {data.alerts.map((a) => (
        <div key={a.event + a.headline} className="alert">
          <strong>{a.event}</strong>
          {a.headline && <span>{a.headline}</span>}
        </div>
      ))}

      <section className="bento">
        <div className="bento-head">
          <h2>Roads into the valley</h2>
        </div>
        <div className="road-rows">
          {data.roads.map((r) => (
            <a key={r.id} href={href(`/roads/${r.id}`)} className="road-row">
              <span className={`road-dot dot-${r.level}`} aria-hidden="true" />
              <span className="row-text">
                <span className="row-name">{r.name}</span>
                <span className="row-sub">{r.sub}</span>
              </span>
              <span className={`tag tag-${r.level}`}>{r.label}</span>
            </a>
          ))}
        </div>
      </section>

      {alerts}

      {data.weather && (
        <section className="bento">
          <div className="bento-head">
            <h2>Right now in {data.weather.place}</h2>
          </div>
          <div className="guest-now">
            <span className="bento-value">{data.weather.temp === null ? '--' : `${data.weather.temp}°`}</span>
            <span className="bento-strong">{data.weather.text}</span>
          </div>
          {data.weather.forecast && <p className="bento-note">The weather station is not reporting, so this is the forecast for this hour.</p>}
        </section>
      )}

      {!preview && data.camera && <LiveCam videoId={data.camera.videoId} name={data.camera.name} note="Live from the Village" />}

      <section className="guest-more">
        <a className="button" href={href('/')}>
          Full conditions, cameras and map
        </a>
      </section>

      <footer className="foot">
        Road status comes from Caltrans and can lag conditions on the road. Always follow posted signs. This page is made by Live Big Bear, an independent site that is not run by Caltrans, the CHP or{' '}
        {host ? 'your host' : 'any agency'}.
      </footer>
    </div>
  );
}
