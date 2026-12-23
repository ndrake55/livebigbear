'use client';

import Link from 'next/link';
import { useState } from 'react';
import { tap } from './tap';

/**
 * A live YouTube camera that costs nothing until someone asks for it. It shows a still with a
 * play button; a tap swaps in the real player, in place, so the page stays fast for everyone else.
 */
export function LiveCam({ videoId, name, note }: { videoId: string; name: string; note: string }) {
  const [playing, setPlaying] = useState(false);
  // YouTube keeps a recent frame of a live stream here. If it is missing, fall back to the plain still.
  const [still, setStill] = useState(`https://i.ytimg.com/vi/${videoId}/hqdefault_live.jpg`);

  return (
    <section className="cam" aria-label={name}>
      <div className="cam-frame">
        {playing ? (
          <iframe
            title={`${name}, live`}
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&rel=0`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="cam-play" onClick={() => {
              tap('Camera played', { camera: name });
              setPlaying(true);
            }} aria-label={`Play the ${name} live camera`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={still || undefined}
              alt=""
              loading="lazy"
              style={still ? undefined : { display: 'none' }}
              onError={() => {
                // Try the plain still once, then show the dark panel with no picture.
                const plain = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
                setStill(still && still !== plain ? plain : '');
              }}
            />
            <span className="cam-button" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="#ffffff">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </button>
        )}
        <span className="cam-live">
          <span className="cam-dot" aria-hidden="true" />
          LIVE
        </span>
      </div>
      <div className="cam-text">
        <span className="row-text">
          <span className="row-name">{name}</span>
          <span className="row-sub">{playing ? 'Playing with the sound off. Tap the video for controls.' : note}</span>
        </span>
        <Link href="/cameras" className="cam-more">
          All cameras
        </Link>
      </div>
    </section>
  );
}
