'use client';

import { type FormEvent, useState } from 'react';

/** The partner application form. Four boxes, one of them optional. The answer comes back in place. */
export function ApplyForm({ nameMax, whereMax }: { nameMax: number; whereMax: number }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/partners/apply', { method: 'POST', body: new FormData(e.currentTarget) });
      const body = await res.json().catch(() => null);
      setResult(body && typeof body.message === 'string' ? { ok: body.ok === true, message: body.message } : { ok: false, message: 'Something went wrong. Please try again in a minute.' });
    } catch {
      setResult({ ok: false, message: 'Could not reach the site. Check your connection and try again.' });
    }
    setBusy(false);
  }

  if (result?.ok) {
    return (
      <p className="host-say" role="status">
        {result.message}
      </p>
    );
  }
  return (
    <form className="prefs" onSubmit={submit}>
      <div>
        <label className="signup-label" htmlFor="apply-name">
          Your name or business name
        </label>
        <input className="signup-input" style={{ width: '100%' }} id="apply-name" name="name" maxLength={nameMax} required autoComplete="organization" />
      </div>
      <div>
        <label className="signup-label" htmlFor="apply-email">
          Your email
        </label>
        <input className="signup-input" style={{ width: '100%' }} id="apply-email" name="email" type="email" required autoComplete="email" inputMode="email" />
      </div>
      <div>
        <label className="signup-label" htmlFor="apply-where">
          Where would you share your link?
        </label>
        <textarea className="signup-input" style={{ width: '100%', minHeight: 88, padding: '10px 14px' }} id="apply-where" name="where" maxLength={whereMax} required placeholder="For example: a Facebook group, a newsletter, my shop, my real estate clients" />
      </div>
      <div>
        <label className="signup-label" htmlFor="apply-phone">
          Phone (optional)
        </label>
        <input className="signup-input" style={{ width: '100%' }} id="apply-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" />
      </div>
      <div className="signup-trap" aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <button className="button button-full" type="submit" disabled={busy}>
        {busy ? 'Sending…' : 'Apply'}
      </button>
      {result && !result.ok && (
        <p className="signup-status signup-error" role="alert">
          {result.message}
        </p>
      )}
      <p className="note">We email you a link to confirm your address before your application is sent in.</p>
    </form>
  );
}
