import { hasDb } from '@/lib/db';
import { guestTextsOff, guestTotals } from '@/lib/guests';
import { HOST_PRICE_ENV, HOST_TIERS, hostBillingMissing, hostPriceId } from '@/lib/host-billing';
import { HOST_PRICES, passesOnSale } from '@/lib/host-rules';
import { hostLive, hostsOn, listHosts } from '@/lib/hosts';
import { checkHostPrice } from '@/lib/stripe';

/**
 * The cabin hosts line on the data check page. Counts and settings only: no host's name, email
 * or guest link is shown here.
 */
export async function HostStatusRow() {
  const on = hostsOn();
  const now = new Date();
  const missing = on ? hostBillingMissing(now) : [];
  const hosts = on && hasDb() ? await listHosts().catch(() => null) : null;
  // Ask Stripe about each price on sale today, so a wrong id shows here and not at a host's checkout.
  const prices = on && process.env.STRIPE_SECRET_KEY
    ? await Promise.all(
        HOST_TIERS.flatMap((tier) =>
          passesOnSale(now)
            .filter((pass) => hostPriceId(tier, pass))
            .map(async (pass) => ({ name: HOST_PRICE_ENV[tier][pass], ...(await checkHostPrice(hostPriceId(tier, pass), pass === 'yearly', HOST_PRICES[tier][pass])) })),
        ),
      )
    : [];
  const totals = on && hasDb() ? await guestTotals(now).catch(() => null) : null;
  const badPrices = prices.filter((p) => !p.ok);
  const ready = on && missing.length === 0 && badPrices.length === 0;
  return (
    <div className="row">
      <span className="row-text">
        <span className="row-name">Cabin hosts (guest road alerts)</span>
        <span className="row-sub">
          {!on
            ? 'Switched off. The hosts page, guest pages and host signup answer "page not found" until HOSTS_ENABLED is set to true in Vercel.'
            : missing.length > 0
              ? `Switched on, but hosts cannot sign up yet. Still to set in Vercel: ${missing.join(', ')}.`
              : 'Switched on. Hosts can sign up and pay by themselves.'}
        </span>
        {prices.length > 0 && <span className="row-sub">Prices at Stripe: {prices.map((p) => `${p.name} ${p.ok ? 'OK' : 'PROBLEM'} (${p.summary})`).join('; ')}.</span>}
        {on && (
          <span className="row-sub">
            {hosts === null ? 'Could not read the host list.' : `${hosts.length} host${hosts.length === 1 ? '' : 's'}, ${hosts.filter((h) => hostLive(h, now)).length} with a live guest page. Names are on the owner page, not here.`}
          </span>
        )}
        {totals && (
          <span className="row-sub">
            Guests: {totals.activeGuests} getting alerts now. Guest text segments today: {totals.segmentsToday} of {totals.limit} allowed.{guestTextsOff() ? ' Guest texts are paused by TEXT_ALERTS=off.' : ''} A guest&rsquo;s email or phone is never shown on any page, and is deleted 30 days after the stay.
          </span>
        )}
      </span>
      <span className={`tag ${!on ? 'tag-unknown' : ready ? 'tag-open' : 'tag-closed'}`}>{!on ? 'Off' : ready ? 'Ready' : 'Needs setup'}</span>
    </div>
  );
}
