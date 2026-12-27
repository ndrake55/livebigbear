'use client';

import { useState } from 'react';
import type { GuestData } from '@/lib/guest-data';
import { cleanHostName, DEFAULT_HOST_COLOR, HOST_COLORS, HOST_NAME_MAX, slugFor } from '@/lib/host-rules';
import { GuestRoadView } from '../guest-road-view';

const SAMPLE_NAME = 'Cozy Pine Cabin';

/**
 * The try-it part of the hosts page: type a cabin or agency name, pick a colour, and see the
 * guest page, a guest text and the cabin card with that name on them. The road status in the
 * phone is today's real status. The text is a labelled sample, since most days there is no alert.
 */
export function HostPreview({ data, host }: { data: GuestData; host: string }) {
  const [typed, setTyped] = useState('');
  const [color, setColor] = useState(DEFAULT_HOST_COLOR);
  const checked = typed.trim() ? cleanHostName(typed) : null;
  const name = checked?.ok ? checked.name : SAMPLE_NAME;
  const slug = slugFor(name) || 'your-cabin';
  const hex = HOST_COLORS[color].hex;

  return (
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
          Live Big Bear for {name}: Chains required (R2) on Hwy 330 and Hwy 18. Hwy 38 has no chain control. Reply STOP to end.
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
    </div>
  );
}
