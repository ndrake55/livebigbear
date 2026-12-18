'use client';

import { PlainFallback } from './plain-fallback';

/** Shown in place of any page that fails while being made or shown. */
export default function PageError() {
  return <PlainFallback onRetry={() => window.location.reload()} />;
}
