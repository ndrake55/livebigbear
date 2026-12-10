'use client';

import { useEffect } from 'react';
import { ALERTS_CHECKED, ALERTS_FLAG, clearSignedUp, hidePromptsNow } from '@/lib/alerts-flag';

/**
 * Once per visit, asks the site whether this device is remembered as a subscriber's (the
 * "remember this device" cookie is hidden from page scripts on purpose). If so, the signup
 * prompts are hidden from here on.
 */
export function AlertsKnownCheck() {
  useEffect(() => {
    try {
      if (localStorage.getItem(ALERTS_FLAG) === '1' || sessionStorage.getItem(ALERTS_CHECKED) === '1') return;
      sessionStorage.setItem(ALERTS_CHECKED, '1');
    } catch {
      return;
    }
    fetch('/api/subscribe/known', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { known?: boolean } | null) => {
        if (d?.known) hidePromptsNow();
      })
      .catch(() => {});
  }, []);
  return null;
}

/** Placed on pages that prove the visitor is signed up (confirmed, or looking at their settings). */
export function MarkSignedUp() {
  useEffect(() => hidePromptsNow(), []);
  return null;
}

/** Placed where the visitor has just unsubscribed, so the prompts come back. */
export function ClearSignedUp() {
  useEffect(() => clearSignedUp(), []);
  return null;
}
