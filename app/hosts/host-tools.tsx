'use client';

import { useState } from 'react';

/** A block of words to paste somewhere else, with a button that copies them. */
export function CopyBox({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="host-copy">
      <div className="signup-label" style={{ margin: 0 }}>
        {label}
      </div>
      <p className="host-copy-text">{text}</p>
      <button type="button" className="button-quiet" style={{ minHeight: 48, borderRadius: 14 }} onClick={copy} aria-live="polite">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="button-quiet" style={{ minHeight: 48, borderRadius: 14 }} onClick={() => window.print()}>
      {label}
    </button>
  );
}
