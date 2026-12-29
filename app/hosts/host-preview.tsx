'use client';

import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import type { GuestData } from '@/lib/guest-data';
import { cleanHostName, DEFAULT_HOST_COLOR, HOST_COLORS, HOST_NAME_MAX, HOST_PRICES, HOST_TEXTS_PER_MONTH, HOST_TIER_NAME, HOST_TRIAL_DAYS, type HostPass, type HostTier, slugFor } from '@/lib/host-rules';
import { GuestRoadView } from '../guest-road-view';

const SAMPLE_NAME = 'Cozy Pine Cabin';
const PASS_NAME: Record<HostPass, string> = { winter: 'Winter Pass', summer: 'Summer Pass', yearly: 'Yearly' };
const price = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

/**
 * The try-it part of the hosts page: type a cabin or agency name, pick a colour, and see the
 * guest page, a guest text and the cabin card with that name on them. The road status in the
 * phone is today's real status. The text is a labelled sample, since most days there is no alert.
 *
 * The signup form at the bottom shares the name and colour, so what a host tried is what they
 * sign up with. `children` is the part of the page between the two (how it works, prices), drawn
 * on the server. `passes` is null until signup is switched on.
 */
export function HostPreview({ data, host, passes, canEmail, children }: { data: GuestData; host: string; passes: HostPass[] | null; canEmail: boolean; children?: ReactNode }) {
  const [typed, setTyped] = useState('');
  const [color, setColor] = useState(DEFAULT_HOST_COLOR);
  const [tier, setTier] = useState<HostTier>('solo');
  const [pass, setPass] = useState<HostPass>(passes?.[0] ?? 'yearly');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  // A partner's link looks like /hosts?ref=CODE. The page itself is built ahead, so the code is read here.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[A-Za-z0-9-]{3,20}$/.test(ref)) setCode(ref.toUpperCase());
  }, []);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [sendTo, setSendTo] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ ok: boolean; message: string } | null>(null);

  async function sendPreview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setSent(null);
    try {
      const res = await fetch('/api/hosts/preview', { method: 'POST', body: new FormData(e.currentTarget) });
      const body = await res.json().catch(() => null);
      setSent(body && typeof body.message === 'string' ? { ok: body.ok === true, message: body.message } : { ok: false, message: 'Something went wrong. Please try again in a minute.' });
    } catch {
      setSent({ ok: false, message: 'Could not reach the site. Check your connection and try again.' });
    }
    setSending(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/hosts/signup', { method: 'POST', body: new FormData(e.currentTarget) });
      const body = await res.json().catch(() => null);
      setResult(body && typeof body.message === 'string' ? { ok: body.ok === true, message: body.message } : { ok: false, message: 'Something went wrong. Please try again in a minute.' });
    } catch {
      setResult({ ok: false, message: 'Could not reach the site. Check your connection and try again.' });
    }
    setBusy(false);
  }

  const checked = typed.trim() ? cleanHostName(typed) : null;
  const name = checked?.ok ? checked.name : SAMPLE_NAME;
  const slug = slugFor(name) || 'your-cabin';
  const hex = HOST_COLORS[color].hex;

  return (
    <>
    <section>
    <h2>Try it with your name</h2>
    <div className="host-try">
      <div className="card prefs">
        <label className="signup-label" htmlFor="try-name">
          Your cabin or agency name
        </label>
        <input className="signup-input" style={{ width: '100%' }} id="try-name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={HOST_NAME_MAX} placeholder={SAMPLE_NAME} autoComplete="organization" />
        {checked && !checked.ok && (
          <p className="note" role="status" style={{ margin: 0 }}>
            {checked.problem}
          </p>
        )}
        <div className="signup-label" id="try-color-label" style={{ marginTop: 6 }}>
          Colour
        </div>
        <div className="host-swatches" role="radiogroup" aria-labelledby="try-color-label">
          {Object.entries(HOST_COLORS).map(([key, c]) => (
            <button key={key} type="button" role="radio" aria-checked={color === key} aria-label={c.name} className={`host-swatch${color === key ? ' host-swatch-on' : ''}`} style={{ background: c.hex }} onClick={() => setColor(key)} />
          ))}
        </div>
      </div>

      <figure className="host-phone" aria-label={`How the guest page looks for ${name}`}>
        <div className="host-phone-screen">
          <GuestRoadView host={{ name, note: '', colorHex: hex }} data={data} preview />
        </div>
        <figcaption>Your guest page, with the roads as they are right now.</figcaption>
      </figure>

      <figure className="host-sms" aria-label="A sample guest text">
        <div className="host-bubble">
          Live Big Bear road alert: Hwy 330 chains required (R2). Hwy 18 via Crestline chains required (R2). {host}/p/{slug} Reply STOP to end.
        </div>
        <figcaption>A sample of the text a guest gets when chain control starts during their stay.</figcaption>
      </figure>

      <figure className="host-card" aria-label="A sample cabin card">
        <div className="host-card-face">
          <div className="host-card-bar" style={{ background: hex }} />
          <div className="host-card-name">{name}</div>
          <div className="host-card-line">Scan before you drive up. Live road conditions and chain control for Big Bear.</div>
          <div className="host-card-qr" aria-hidden="true">
            QR code
          </div>
          <div className="host-card-url">
            {host}/p/{slug}
          </div>
        </div>
        <figcaption>A card to print for the cabin or send with the booking message.</figcaption>
      </figure>
      {canEmail && (
        <form className="card host-send" onSubmit={sendPreview}>
          <label className="signup-label" htmlFor="send-email" style={{ margin: 0 }}>
            See it full size on your phone: email yourself this preview
          </label>
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="color" value={color} />
          <div className="signup-trap" aria-hidden="true">
            <label>
              Website
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <div className="signup-row signup-row-stack">
            <input className="signup-input" id="send-email" name="email" type="email" value={sendTo} onChange={(e) => setSendTo(e.target.value)} required autoComplete="email" inputMode="email" placeholder="you@example.com" />
            <button className="signup-button" type="submit" disabled={sending || !sendTo || Boolean(checked && !checked.ok)}>
              {sending ? 'Sending…' : 'Email me the preview'}
            </button>
          </div>
          {sent && (
            <p className={`signup-status ${sent.ok ? 'signup-done' : 'signup-error'}`} role="status" style={{ margin: 0 }}>
              {sent.message}
            </p>
          )}
          <p className="note" style={{ margin: 0 }}>
            One email with a link, to this address only. We do not keep the address or add it to any list.
          </p>
        </form>
      )}
    </div>
    </section>
    {children}
    <section id="start" className="card">
      <h2>Sign up</h2>
      {!passes ? (
        <p className="lede" style={{ marginBottom: 0 }}>
          Signup opens soon. It takes a name, an email address and a card, and your guest page is ready the moment you pay.
        </p>
      ) : result?.ok ? (
        <p className="lede signup-done" role="status">
          {result.message}
        </p>
      ) : (
        <form className="prefs" onSubmit={submit} action="/api/hosts/signup" method="post">
          <div>
            <label className="signup-label" htmlFor="start-name">
              Name on your guest page
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="start-name" name="name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={HOST_NAME_MAX} placeholder={SAMPLE_NAME} required autoComplete="organization" />
            {checked && !checked.ok && (
              <p className="note" role="status">
                {checked.problem}
              </p>
            )}
          </div>
          <div>
            <label className="signup-label" htmlFor="start-email">
              Your email
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="start-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" />
          </div>
          <fieldset>
            <legend>Size</legend>
            <div className="host-choices">
              {(['solo', 'agency'] as HostTier[]).map((t) => (
                <label key={t} className={`host-choice${tier === t ? ' host-choice-on' : ''}`}>
                  <input type="radio" name="tier" value={t} checked={tier === t} onChange={() => setTier(t)} />
                  <span>
                    <strong>{HOST_TIER_NAME[t]}</strong>
                    <span className="row-sub">Up to {HOST_TEXTS_PER_MONTH[t]} guest texts a month</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Plan</legend>
            <div className="host-choices">
              {passes.map((p) => (
                <label key={p} className={`host-choice${pass === p ? ' host-choice-on' : ''}`}>
                  <input type="radio" name="pass" value={p} checked={pass === p} onChange={() => setPass(p)} />
                  <span>
                    <strong>
                      {PASS_NAME[p]}, {price(HOST_PRICES[tier][p])}
                      {p === 'yearly' ? ' a year' : ''}
                    </strong>
                    <span className="row-sub">{p === 'yearly' ? `${HOST_TRIAL_DAYS} days free, then billed once a year. Cancel any time.` : 'One payment. Does not renew.'}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="signup-label" htmlFor="start-code">
              Code from your agent or a partner (optional)
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="start-code" name="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" autoComplete="off" />
            {code && <p className="note">Any discount shows on the next step, before you pay.</p>}
          </div>
          <input type="hidden" name="color" value={color} />
          <div className="signup-trap" aria-hidden="true">
            <label>
              Website
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <button className="button button-full" type="submit" disabled={busy || !checked?.ok || !email}>
            {busy ? 'Sending…' : 'Continue'}
          </button>
          {result && !result.ok && (
            <p className="signup-status signup-error" role="alert">
              {result.message}
            </p>
          )}
          <p className="note">
            We email you a link to confirm your address. Then you pay on Stripe&rsquo;s secure page and your guest page is ready. Already a host? <a href="/hosts/login">Sign in</a>.
          </p>
        </form>
      )}
    </section>
    </>
  );
}
