'use client';
import { useEffect, useState } from 'react';

/**
 * Shown on the alerts page to a visitor who arrived by a partner's link. Read in the browser, so
 * the page itself stays the same for everyone. The note shows only after the server confirms the
 * code is still switched on, so a partner who has been switched off is never named here.
 */
export function RefNote() {
  const [code, setCode] = useState('');
  useEffect(() => {
    // Most visitors carry no code: for them nothing is asked.
    if (!/(?:^|;\s*)ref=[A-Z0-9-]{3,20}(?:;|$)/.test(document.cookie)) return;
    let gone = false;
    fetch('/api/partners/check', { cache: 'no-store' })
      .then((res) => res.json())
      .then((out: { code?: string }) => {
        if (!gone && typeof out.code === 'string') setCode(out.code);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);
  if (!code) return null;
  return (
    <p className="note" role="status">
      You came here with the code <strong>{code}</strong>. It is passed along when you start the text plan, and any discount that goes with it shows on the payment page.
    </p>
  );
}
