'use client';

import { useState } from 'react';

/** A block of code with a Copy button. The code can also be selected and copied by hand. */
export function CopyBox({ code, label }: { code: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setState('copied');
    } catch {
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 4000);
  }
  return (
    <div className="copy-box">
      <textarea readOnly aria-label={label} value={code} rows={5} onFocus={(e) => e.currentTarget.select()} />
      <div className="share">
        <button type="button" className="btn btn-quiet share-btn" onClick={copy}>
          Copy the code
        </button>
        <span className="share-note" role="status" aria-live="polite">
          {state === 'copied' ? 'Copied. Paste it into your page.' : state === 'failed' ? 'Could not copy. Select the code and copy it by hand.' : ''}
        </span>
      </div>
    </div>
  );
}
