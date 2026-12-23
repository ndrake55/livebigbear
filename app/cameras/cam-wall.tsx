'use client';

import { useEffect, useRef, useState } from 'react';
import { looksReal, REFRESH_SECONDS, stillUrl, upFirst, type OffSiteCam, type WallCam } from '@/lib/cam-wall';
import { tap, TapAnchor } from '../tap';

const timeNow = () => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(new Date());

/**
 * The camera page: one big view on top and every other camera as a fresh picture underneath.
 * Tap a picture and it becomes the big view. Pictures are fetched again once a minute while the
 * page is on screen. A camera that stops answering moves to the bottom, and comes back on its own
 * when it answers again. Live video only starts when asked for, so the page costs little data.
 */
export function CamWall({ cams, offSite }: { cams: WallCam[]; offSite: OffSiteCam[] }) {
  const [tick, setTick] = useState(0);
  const [checked, setChecked] = useState('');
  // Streams the server already found unplayable start at the bottom, and a good-looking still cannot bring them back.
  const off = new Set(cams.filter((c) => c.off).map((c) => c.id));
  const [down, setDown] = useState<ReadonlySet<string>>(off);
  const [pick, setPick] = useState<string>(cams.find((c) => !c.off)?.id ?? '');
  const [playing, setPlaying] = useState(false);
  const viewer = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  // A new picture every minute, but only while the page is actually being looked at.
  useEffect(() => {
    setChecked(timeNow());
    const again = () => {
      if (document.hidden) return;
      setTick((t) => t + 1);
      setChecked(timeNow());
    };
    const timer = window.setInterval(again, REFRESH_SECONDS * 1000);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);

  const mark = (id: string, isDown: boolean) =>
    setDown((was) => {
      if (off.has(id) || was.has(id) === isDown) return was;
      const next = new Set(was);
      if (isDown) next.add(id);
      else next.delete(id);
      return next;
    });

  // A picture that finished loading before this page's code started never reports it, so the
  // ones already done are looked at directly. Later ones report through onLoad and onError.
  useEffect(() => {
    grid.current?.querySelectorAll<HTMLImageElement>('img[data-cam]').forEach((img) => {
      const cam = cams.find((c) => c.id === img.dataset.cam);
      if (cam && img.complete) mark(cam.id, !looksReal(cam.kind, img.naturalWidth));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const { up, down: resting } = upFirst(cams, down);
  // If the camera on show stops answering, show the first one that is.
  const shown = up.find((c) => c.id === pick) ?? up[0] ?? null;
  const at = shown ? up.indexOf(shown) : -1;

  const choose = (cam: WallCam, from: 'tile' | 'arrow') => {
    tap('Camera opened', { camera: cam.name });
    setPick(cam.id);
    // A YouTube stream starts on the tap. Caltrans video waits for its own play button, so the photo shows first.
    setPlaying(cam.kind === 'live' && from === 'tile');
    if (from === 'tile') viewer.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  const step = (by: number) => {
    if (up.length < 2 || at < 0) return;
    choose(up[(at + by + up.length) % up.length], 'arrow');
  };

  return (
    <>
      <div className="cw-viewer" ref={viewer}>
        {shown ? (
          <>
            <div className="cw-stage">
              {shown.kind === 'live' && playing ? (
                <iframe
                  key={shown.id}
                  title={`${shown.name}, live`}
                  src={`https://www.youtube-nocookie.com/embed/${shown.src}?autoplay=1&mute=1&playsinline=1&rel=0`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              ) : shown.kind === 'live' ? (
                <button
                  type="button"
                  className="cw-play"
                  aria-label={`Play the ${shown.name} live camera`}
                  onClick={() => {
                    tap('Camera played', { camera: shown.name });
                    setPlaying(true);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stillUrl(shown, tick)} alt="" />
                  <span className="cam-button" aria-hidden="true">
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="#ffffff">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                </button>
              ) : shown.video && playing ? (
                // Caltrans video, where it publishes one. If this browser cannot play it, the picture comes back.
                <video key={shown.id} src={shown.video} poster={stillUrl(shown, tick)} autoPlay muted playsInline controls onError={() => setPlaying(false)} />
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img key={shown.id} src={stillUrl(shown, tick)} alt={`Camera view: ${shown.name}`} />
                  {shown.video && (
                    <button
                      type="button"
                      className="cw-play cw-play-over"
                      aria-label={`Play live video from ${shown.name}`}
                      onClick={() => {
                        tap('Camera played', { camera: shown.name });
                        setPlaying(true);
                      }}
                    >
                      <span className="cam-button" aria-hidden="true">
                        <svg width="30" height="30" viewBox="0 0 24 24" fill="#ffffff">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </span>
                    </button>
                  )}
                </>
              )}
              {shown.kind === 'still' && !playing && <span className="cam-live cw-photo">PHOTO</span>}
              {shown.kind === 'live' && (
                <span className="cam-live">
                  <span className="cam-dot" aria-hidden="true" />
                  LIVE
                </span>
              )}
              {up.length > 1 && (
                <>
                  <button type="button" className="cw-arrow cw-prev" aria-label="Previous camera" onClick={() => step(-1)}>
                    ‹
                  </button>
                  <button type="button" className="cw-arrow cw-next" aria-label="Next camera" onClick={() => step(1)}>
                    ›
                  </button>
                </>
              )}
            </div>
            <div className="cw-caption">
              <span className="row-text">
                <span className="row-name">{shown.name}</span>
                <span className="row-sub">
                  {shown.where ? `${shown.where}. ` : ''}
                  {shown.kind === 'live' ? (playing ? 'Playing with the sound off. Tap the video for controls.' : 'Live video. Tap to play.') : shown.video ? (playing ? 'Live video from Caltrans.' : `Picture from ${checked || 'just now'}. Tap to play live video.`) : `A still picture, fetched ${checked || 'just now'}. This camera sends photos, not video. A new one every minute.`} Camera: {shown.credit}.
                </span>
              </span>
              <span className="cw-count" aria-hidden="true">
                {at + 1} of {up.length}
              </span>
            </div>
          </>
        ) : (
          <p className="notice">None of the cameras are answering right now. This page checks again every minute.</p>
        )}
      </div>

      {up.length > 1 && (
        <section aria-label="All cameras">
          <h2>All cameras</h2>
          <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>
            Tap a picture to see it big. {checked ? `Pictures from ${checked}.` : ''}
          </p>
          <div className="cw-grid" ref={grid}>
            {up.map((c) => (
              <button key={c.id} type="button" className={`cw-tile${shown?.id === c.id ? ' cw-on' : ''}`} aria-pressed={shown?.id === c.id} onClick={() => choose(c, 'tile')}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stillUrl(c, tick)}
                  alt=""
                  data-cam={c.id}
                  onLoad={(e) => mark(c.id, !looksReal(c.kind, e.currentTarget.naturalWidth))}
                  onError={() => mark(c.id, true)}
                />
                {c.kind === 'live' ? (
                  <span className="cw-badge">
                    <span className="cam-dot" aria-hidden="true" />
                    LIVE
                  </span>
                ) : (
                  <span className="cw-badge">{c.video ? 'PHOTO + VIDEO' : 'PHOTO'}</span>
                )}
                <span className="cw-name">{c.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {offSite.length > 0 && (
        <section>
          <h2>Ski resorts and airport</h2>
          <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>
            These cameras are shown on their owners’ sites. Each opens in a new tab.
          </p>
          <div className="list">
            {offSite.map((c) => (
              <TapAnchor key={c.id} className="row" href={c.url} target="_blank" rel="noopener noreferrer" event="Camera opened" data={{ camera: c.name }}>
                <span className="row-text">
                  <span className="row-name">{c.name}</span>
                  <span className="row-sub">On the {c.credit} site</span>
                </span>
                <span className="temp" aria-hidden="true">
                  ↗
                </span>
              </TapAnchor>
            ))}
          </div>
        </section>
      )}

      {resting.length > 0 && (
        <section>
          <h2>Not answering right now</h2>
          <div className="list">
            {resting.map((c) => (
              <div key={c.id} className="row row-static">
                <span className="row-text">
                  <span className="row-name">{c.name}</span>
                  <span className="row-sub">{c.off === 'stream' ? 'YouTube says this stream cannot be played right now. Checked again every few minutes.' : c.off === 'unavailable' ? 'Caltrans says this camera is temporarily unavailable. Checked again every few minutes.' : c.kind === 'live' ? 'The stream is not live. Checked again every minute.' : 'No picture from this camera. Checked again every minute.'}</span>
                </span>
{!c.off && (
                  <>
                                {/* Asked again each minute, out of sight. When it answers, the camera goes back up. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stillUrl(c, tick)}
                  alt=""
                  hidden
                  onLoad={(e) => {
                    if (looksReal(c.kind, e.currentTarget.naturalWidth)) mark(c.id, false);
                  }}
                />
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
