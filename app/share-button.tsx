'use client';

import { useState } from 'react';
import { tap } from './tap';

/**
 * Shares the current status as a short dated line with a link back. On a phone this opens the
 * system share sheet (Messages, Facebook, WhatsApp). Where that is missing, it copies the line
 * so it can be pasted. Nothing is sent anywhere by this site.
 */
export function ShareButton({ text, path = '/', label = 'Share this' }: { text: string; path?: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function share() {
    tap('Share tapped');
    const url = `${window.location.origin}${path}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Live Big Bear', text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setState('copied');
    } catch (e) {
      // Closing the share sheet is not a failure.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 4000);
  }

  return (
    <div className="share">
      <button type="button" className="btn btn-quiet share-btn" onClick={share}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
        {label}
      </button>
      <span className="share-note" role="status" aria-live="polite">
        {state === 'copied' ? 'Copied. Paste it into a message or post.' : state === 'failed' ? 'Could not share from this browser. Copy the address bar instead.' : ''}
      </span>
    </div>
  );
}
