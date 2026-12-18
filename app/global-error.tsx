'use client';

import { PlainFallback } from './plain-fallback';

/** Shown when the frame around every page fails, so there is no site left to draw the error inside. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#eef2f6' }}>
        <title>Live Big Bear: this page could not load</title>
        <PlainFallback onRetry={() => window.location.reload()} />
      </body>
    </html>
  );
}
