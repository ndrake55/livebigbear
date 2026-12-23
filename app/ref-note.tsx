'use client';
import { useEffect, useState } from 'react';

/** Shown on the alerts page to a visitor who arrived by a partner's link. Read in the browser, so the page itself stays the same for everyone. */
export function RefNote() {
  const [code, setCode] = useState('');
  useEffect(() => {
    const m = /(?:^|;\s*)ref=([A-Z0-9-]{3,20})(?:;|$)/.exec(document.cookie);
    if (m) setCode(m[1]);
  }, []);
  if (!code) return null;
  return (
    <p className="note" role="status">
      You came here with the code <strong>{code}</strong>. It is passed along when you start the text plan, and any discount that goes with it shows on the payment page.
    </p>
  );
}
