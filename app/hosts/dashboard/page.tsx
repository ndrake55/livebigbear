import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { hostUsage } from '@/lib/guests';
import { HOST_COOKIE, hostFromCookies, hostSignupOpen } from '@/lib/host-billing';
import { PASS_LABEL } from '@/lib/host-mail';
import { planSentence } from '@/lib/host-plan';
import { HOST_COLORS, HOST_NAME_MAX, HOST_NOTE_MAX, HOST_PRICES, HOST_TEXTS_PER_MONTH, HOST_TIER_NAME, HOST_TRIAL_TEXTS, hostColor, type HostTier, passesOnSale } from '@/lib/host-rules';
import { HOST_COMMUNITIES, hostCounts, hostLive, hostsOn } from '@/lib/hosts';
import { legal } from '@/lib/legal';
import { money } from '@/lib/partner-offer';
import { SITE } from '@/lib/site';
import { CopyBox, PrintButton } from '../host-tools';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your host page', robots: { index: false, follow: false } };

const SAY: Record<string, { text: string; bad?: boolean }> = {
  welcome: { text: 'You are set up. Your guest page is live.' },
  welcomefree: { text: 'You are set up. Your guest page is live. The email address shown above is how you sign in next time, so check it is spelled right. If it is wrong, tell us and we will fix it.' },
  paid: { text: 'Thank you. Your plan is running again.' },
  saved: { text: 'Saved. Your guest page shows the change now.' },
  error: { text: 'Something went wrong on our side. Please try again in a minute.', bad: true },
  started: { text: 'Thank you. Your paid plan is starting now. Guest texts are back on within a minute.' },
  notsaved: { text: 'Not saved. The name must be 2 to 40 characters and the note 280 at most, with no web addresses, and the name cannot use words like Caltrans, CHP, Sheriff or Official.', bad: true },
  nobilling: { text: 'There is no card on file for this account, so there is nothing to show under Billing. Contact us with any question.', bad: true },
};

/** A host's own page: their guest link, QR code, words to paste, counts, plan and settings. */
export default async function HostDashboard({ searchParams }: { searchParams: Promise<{ say?: string }> }) {
  if (!hostsOn()) notFound();
  const jar = await cookies();
  const token = jar.get(HOST_COOKIE)?.value;
  const host = token ? await hostFromCookies(`${HOST_COOKIE}=${token}`).catch(() => null) : null;
  if (!host) redirect('/hosts/login');
  const { say } = await searchParams;
  const now = new Date();
  const live = hostLive(host, now);
  const guestUrl = `${SITE}/p/${host.slug}`;
  const shown = guestUrl.replace(/^https?:\/\/(www\.)?/, '');
  // The QR code carries a marker so scans can be counted apart from taps on the link.
  const qrTarget = `${guestUrl}?src=qr`;
  const [counts, usage, qrSvg, qrPng] = await Promise.all([
    hostCounts(host.id, now),
    hostUsage(host, now),
    QRCode.toString(qrTarget, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
    QRCode.toDataURL(qrTarget, { width: 900, margin: 2, errorCorrectionLevel: 'M' }),
  ]);
  const hex = hostColor(host.color);
  const passes = passesOnSale(now);
  const canBuy = !live && host.status !== 'suspended' && hostSignupOpen(now);
  const note = SAY[say ?? ''];
  const contact = legal().email;

  return (
    <div className="shell">
      <Link href="/hosts" className="back">
        <span aria-hidden="true">‹</span> For cabin hosts
      </Link>
      <div className="title">
        <h1>{host.name}</h1>
        <p>Your host page. Signed in as {host.email}.</p>
      </div>
      {note && (
        <p className={`host-say${note.bad ? ' host-say-bad' : ''}`} role="status">
          {note.text}
        </p>
      )}

      <section className="card">
        <h2>Your guest link</h2>
        <p className="host-link">
          <a href={`/p/${host.slug}`}>{shown}</a>
        </p>
        <p className="note">This address never changes, so anything you print keeps working.{live ? '' : ' Right now it shows the roads without your name.'}</p>
        <div style={{ marginTop: 12 }}>
          <CopyBox label="Link to copy" text={guestUrl} />
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2>Words to paste</h2>
        <div className="prefs" style={{ marginTop: 10 }}>
          <CopyBox label="For your booking message" text={`Driving up to Big Bear? Check the roads before you leave. This page shows chain control and closures on every road into the valley, live:\n${guestUrl}\nYou can also get free road alerts there for the days of your stay.`} />
          <CopyBox label="Short, for a text" text={`Road conditions and chain control for your drive up to Big Bear: ${guestUrl}`} />
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2>QR code and cabin card</h2>
        <p className="note">Print the card for the fridge or the welcome book. Guests point a phone camera at it and the road page opens.</p>
        <div className="host-print-card" style={{ marginTop: 12 }}>
          <div className="host-card-bar" style={{ background: hex }} />
          <div className="host-card-name">{host.name}</div>
          <div className="host-card-line">Scan before you drive. Live road conditions and chain control for Big Bear.</div>
          <div className="host-qr" role="img" aria-label={`QR code for ${shown}`} dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <div className="host-card-url">{shown}</div>
        </div>
        <div className="prefs" style={{ marginTop: 12, gap: 8 }}>
          <PrintButton label="Print the card" />
          <a className="button-quiet" style={{ minHeight: 48, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }} href={qrPng} download={`${host.slug}-qr.png`}>
            Download the QR code (picture)
          </a>
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2>Last 30 days</h2>
        <div className="host-stats" style={{ marginTop: 10 }}>
          <div>
            <strong>{counts.visits}</strong>
            <span>page visits</span>
          </div>
          <div>
            <strong>{counts.qrVisits}</strong>
            <span>from the QR code</span>
          </div>
          <div>
            <strong>{counts.guestSignups}</strong>
            <span>guests signed up for alerts</span>
          </div>
        </div>
        <p className="lede" style={{ marginTop: 12 }}>
          {usage.activeGuests} guest{usage.activeGuests === 1 ? '' : 's'} getting alerts right now. Guest texts this month: {usage.texts} of {usage.cap}.
        </p>
        {usage.texts >= usage.cap && <p className="note">This month&rsquo;s guest texts are used up. They start again on the first of next month. Guest emails and your guest page keep working.</p>}
        <p className="note">Counts only. We never show you a guest&rsquo;s phone number or email.</p>
      </section>

      <section className="card" style={{ marginTop: 14 }} id="plan">
        <h2>Your plan</h2>
        <p className="lede">
          {HOST_TIER_NAME[host.tier]}, {PASS_LABEL[host.pass]}. Up to {HOST_TEXTS_PER_MONTH[host.tier]} guest texts a month.
        </p>
        <p className="lede">{planSentence(host, now)}</p>
        {host.giftedBy && <p className="note">{host.source === 'promo' ? `Free from ${host.giftedBy}.` : `A gift from ${host.giftedBy}.`}</p>}
        {host.status === 'trialing' && host.subscription && !host.cancelAtPeriodEnd && (
          <>
            <p className="note">
              Guest texts used in your trial: {Math.min(host.trialTexts, HOST_TRIAL_TEXTS[host.tier])} of {HOST_TRIAL_TEXTS[host.tier]}.{host.trialTexts >= HOST_TRIAL_TEXTS[host.tier] ? ' Guest texts are paused until your paid plan starts. Guest emails keep going.' : ''}
            </p>
            {/* Only once the trial's texts are used: pressing it charges the card today. */}
            {host.trialTexts >= HOST_TRIAL_TEXTS[host.tier] && (
              <form method="post" action="/api/hosts/start-now" style={{ marginTop: 12 }}>
                <button className="button button-full" type="submit">
                  Start my paid plan now ({money(HOST_PRICES[host.tier].yearly)} charged today)
                </button>
              </form>
            )}
          </>
        )}
        {host.customer && (
          <form method="post" action="/api/hosts/portal" style={{ marginTop: 12 }}>
            <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
              Billing: card, receipts{host.subscription && live ? ' or cancel' : ''}
            </button>
          </form>
        )}
        {canBuy && (
          <form method="post" action="/api/hosts/checkout" className="prefs" style={{ marginTop: 14 }}>
            <fieldset>
              <legend>Start a new plan</legend>
              <div className="host-choices">
                {(['solo', 'agency'] as HostTier[]).flatMap((tier) =>
                  passes.map((pass, i) => (
                    <label key={`${tier}-${pass}`} className="host-choice">
                      {/* One radio group posts both choices: the value is read apart on the server. */}
                      <input type="radio" name="plan" value={`${tier}:${pass}`} defaultChecked={tier === host.tier && i === 0} required />
                      <span>
                        <strong>
                          {HOST_TIER_NAME[tier]}, {PASS_LABEL[pass]}, {money(HOST_PRICES[tier][pass])}
                          {pass === 'yearly' ? ' a year' : ''}
                        </strong>
                        <span className="row-sub">
                          Up to {HOST_TEXTS_PER_MONTH[tier]} guest texts a month. {pass === 'yearly' ? 'Billed today, then once a year until you cancel.' : 'One payment. Does not renew.'}
                        </span>
                      </span>
                    </label>
                  )),
                )}
              </div>
            </fieldset>
            <button className="button button-full" type="submit">
              Continue to payment
            </button>
          </form>
        )}
        {live && <p className="note">Want a different size{host.subscription ? '' : ' or the yearly plan'} before this one ends? {contact ? <a href={`mailto:${contact}`}>Email us</a> : 'Contact us'} and we will switch you over.</p>}
      </section>

      <section className="card" style={{ marginTop: 14 }} id="settings">
        <h2>Settings</h2>
        <form method="post" action="/api/hosts/settings" className="prefs" style={{ marginTop: 10 }}>
          <div>
            <label className="signup-label" htmlFor="set-name">
              Name on your guest page
            </label>
            <input className="signup-input" style={{ width: '100%' }} id="set-name" name="name" defaultValue={host.name} maxLength={HOST_NAME_MAX} required />
            <p className="note">Changing the name does not change your link.</p>
          </div>
          <div>
            <label className="signup-label" htmlFor="set-note">
              A note for your guests (optional, {HOST_NOTE_MAX} characters at most)
            </label>
            <textarea className="signup-input" style={{ width: '100%', minHeight: 96, padding: '10px 14px' }} id="set-note" name="note" defaultValue={host.note} maxLength={HOST_NOTE_MAX} placeholder="The driveway is steep. Park at the top if it has snowed." />
            <p className="note">Plain words only. Web addresses are not allowed.</p>
          </div>
          <div>
            <label className="signup-label" htmlFor="set-community">
              Where the cabin is
            </label>
            <select className="signup-input" style={{ width: '100%' }} id="set-community" name="community" defaultValue={host.community}>
              {HOST_COMMUNITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend>Colour</legend>
            <div className="host-choices" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
              {Object.entries(HOST_COLORS).map(([key, c]) => (
                <label key={key} className="host-choice" style={{ alignItems: 'center' }}>
                  <input type="radio" name="color" value={key} defaultChecked={host.color === key} />
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 9, background: c.hex, display: 'inline-block' }} />
                    {c.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="button button-full" type="submit">
            Save
          </button>
        </form>
      </section>

      <form method="post" action="/api/hosts/logout" style={{ marginTop: 14 }}>
        <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
          Sign out
        </button>
      </form>
      <p className="note" style={{ marginTop: 14 }}>
        Questions? {contact ? <a href={`mailto:${contact}`}>{contact}</a> : 'Contact us from the About page.'}
      </p>
    </div>
  );
}
