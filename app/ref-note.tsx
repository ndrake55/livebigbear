'use client';
import { useEffect, useState } from 'react';
import { type RefOffer, refOfferLine } from '@/lib/partner-offer';

/**
 * Shown on the alerts page to a visitor who arrived by a partner's link. Read in the browser, so
 * the page itself stays the same for everyone. The note shows only after the server confirms the
 * code is still switched on, so a partner who has been switched off is never named here. A
 * discount is named only when the server says Stripe will apply it; a partner without one gets
 * no mention of a discount at all.
 */
export function RefNote() {
  const [offer, setOffer] = useState<RefOffer | null>(null);
  useEffect(() => {
    // Most visitors carry no code: for them nothing is asked.
    if (!/(?:^|;\s*)ref=[A-Z0-9-]{3,20}(?:;|$)/.test(document.cookie)) return;
    let gone = false;
    fetch('/api/partners/check', { cache: 'no-store' })
      .then((res) => res.json())
      .then((out: { code?: unknown; discountCents?: unknown }) => {
        if (gone || typeof out.code !== 'string' || !out.code) return;
        setOffer({ code: out.code, discountCents: typeof out.discountCents === 'number' ? out.discountCents : undefined });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);
  if (!offer) return null;
  const money = refOfferLine(offer);
  return (
    <p className="note" role="status">
      You came here with the code <strong>{offer.code}</strong>. {money ? <strong>{money}</strong> : 'It is passed along when you start the text plan.'}
      {money ? ' You will see it taken off on the payment page before you pay.' : ''}
    </p>
  );
}
