import { guestTotals, hostUsage } from '@/lib/guests';
import { type FoldItem, FoldList } from './fold-list';
import { HOST_COLORS, HOST_TEXTS_PER_MONTH, hostCounts, hostLive, listHosts } from '@/lib/hosts';
import { SITE } from '@/lib/site';

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(d) : 'no end date');

/**
 * Cabin hosts, on the owner page. Counts only: nothing here names a guest. Hosts sign up by
 * themselves once billing exists; "Add a host" is for making a page by hand.
 */
export async function HostsSection() {
  const now = new Date();
  const hosts = await listHosts();
  const all = await Promise.all(hosts.map(async (h) => ({ h, counts: await hostCounts(h.id, now), usage: await hostUsage(h, now) })));
  const totals = await guestTotals(now);
  return (
    <>
      <div className="title" id="hosts">
        <h1>Cabin hosts</h1>
      </div>
      <p className="note">
        {hosts.length} host{hosts.length === 1 ? '' : 's'}, {hosts.filter((h) => hostLive(h, now)).length} with a live guest page. {totals.activeGuests} guest{totals.activeGuests === 1 ? '' : 's'} getting alerts right now. Guest text segments sent today: {totals.segmentsToday} of {totals.limit} allowed (HOST_SMS_DAILY_SEGMENT_LIMIT).
      </p>
      <FoldList
        noun="host"
        filters={[
          { key: 'live', label: 'Live' },
          { key: 'trial', label: 'On trial' },
          { key: 'near', label: 'Texts 80% used or more' },
          { key: 'failed', label: 'Payment failed' },
          { key: 'ended', label: 'Ended or off' },
          { key: 'gift', label: 'Gifts' },
        ]}
        sorts={[
          { key: 'texts', label: 'Most texts used (share of limit)' },
          { key: 'guests', label: 'Most guest signups' },
          { key: 'visits', label: 'Most page visits' },
          { key: 'newest', label: 'Newest' },
        ]}
        items={all.map(({ h, counts, usage }): FoldItem => {
          const live = hostLive(h, now);
          const share = usage.cap > 0 ? Math.round((usage.texts / usage.cap) * 100) : 0;
          return {
            id: h.id,
            title: h.name,
            sub: `${h.tier === 'agency' ? 'Agency' : 'Solo'}, ${h.pass}. ${usage.activeGuests} guest${usage.activeGuests === 1 ? '' : 's'} now, ${counts.guestSignups} signup${counts.guestSignups === 1 ? '' : 's'} and ${counts.visits} visit${counts.visits === 1 ? '' : 's'} in 30 days`,
            badges: [
              { text: `Texts ${usage.texts} of ${usage.cap}`, tone: share >= 100 ? ('bad' as const) : share >= 80 ? ('warn' as const) : ('quiet' as const) },
              h.status === 'past_due'
                ? { text: 'Payment failed', tone: 'bad' as const }
                : h.status === 'suspended'
                  ? { text: 'Off', tone: 'quiet' as const }
                  : !live
                    ? { text: 'Ended', tone: 'quiet' as const }
                    : h.status === 'trialing'
                      ? { text: 'Trial', tone: 'warn' as const }
                      : { text: 'Live', tone: 'good' as const },
            ],
            search: `${h.name} ${h.email} ${h.slug} ${h.giftedBy}`.toLowerCase(),
            flags: { live, trial: h.status === 'trialing', near: share >= 80, failed: h.status === 'past_due', ended: !live, gift: h.source === 'gift' },
            nums: { texts: share, guests: counts.guestSignups, visits: counts.visits, newest: h.createdAt.getTime() },
            body: (
              <>
          <p className="note" style={{ wordBreak: 'break-all' }}>
            Guest page:{' '}
            <a href={`/p/${h.slug}`}>
              {SITE}/p/{h.slug}
            </a>
            <br />
            {h.email}
            <br />
            {h.tier === 'agency' ? 'Agency' : 'Solo'}, {h.pass}, up to {HOST_TEXTS_PER_MONTH[h.tier]} guest texts a month. {h.source === 'owner' ? 'Added by hand.' : h.source === 'gift' ? `A gift from ${h.giftedBy}.` : 'Signed up by themselves.'}
            <br />
            {h.status === 'trialing'
              ? `On the free trial until ${day(h.trialEnd)}.`
              : h.status === 'past_due'
                ? `A payment failed. The page stays up until ${day(h.graceUntil)} while Stripe retries the card.`
                : h.status === 'canceled'
                  ? 'Plan ended.'
                  : h.status === 'suspended'
                    ? 'Switched off by you.'
                    : h.subscription
                      ? `${h.cancelAtPeriodEnd ? 'Canceled, runs until' : 'Renews'} ${day(h.periodEnd)}.`
                      : `Paid through ${day(h.accessUntil)}.`}
          </p>
          <p className="note">
            Guest texts this month: {usage.texts} of {usage.cap}{h.status === 'trialing' ? ` (trial: ${h.trialTexts} used)` : ''}. Guests getting alerts now: {usage.activeGuests}.
            <br />
            Last 30 days: {counts.visits} page visit{counts.visits === 1 ? '' : 's'}, {counts.qrVisits} from the QR code, {counts.guestSignups} guest signup{counts.guestSignups === 1 ? '' : 's'}.
          </p>
          <form method="post" action="/api/hosts/admin" style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={h.id} />
            <input type="hidden" name="action" value={h.status === 'suspended' ? 'on' : 'off'} />
            <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
              Switch {h.status === 'suspended' ? 'back on' : 'off'}
            </button>
          </form>
              </>
            ),
          };
        })}
      />
      <details className="fold" style={{ marginTop: 14 }}>
        <summary>
          <span className="fold-arrow" aria-hidden="true" />
          <span className="fold-main">
            <span className="fold-title">Add a host by hand</span>
          </span>
        </summary>
        <div className="fold-body" style={{ paddingTop: 14 }}>
        <form method="post" action="/api/hosts/admin" className="prefs">
          <input type="hidden" name="action" value="add" />
          <label className="signup-label" htmlFor="host-name">Cabin or agency name (40 characters at most)</label>
          <input className="signup-input" style={{ width: '100%' }} id="host-name" name="name" required maxLength={40} placeholder="Cozy Pine Cabin" />
          <label className="signup-label" htmlFor="host-email">Their email</label>
          <input className="signup-input" style={{ width: '100%' }} id="host-email" name="email" type="email" required maxLength={200} />
          <label className="signup-label" htmlFor="host-tier">Tier</label>
          <select className="signup-input" style={{ width: '100%' }} id="host-tier" name="tier" defaultValue="solo">
            <option value="solo">Solo, up to {HOST_TEXTS_PER_MONTH.solo} guest texts a month</option>
            <option value="agency">Agency, up to {HOST_TEXTS_PER_MONTH.agency} guest texts a month</option>
          </select>
          <label className="signup-label" htmlFor="host-pass">Pass</label>
          <select className="signup-input" style={{ width: '100%' }} id="host-pass" name="pass" defaultValue="winter">
            <option value="winter">Winter, to April 30</option>
            <option value="summer">Summer, to October 31</option>
            <option value="yearly">Yearly, 12 months</option>
          </select>
          <label className="signup-label" htmlFor="host-community">Town</label>
          <select className="signup-input" style={{ width: '100%' }} id="host-community" name="community" defaultValue="Big Bear Lake">
            {['Big Bear Lake', 'Big Bear City', 'Sugarloaf', 'Fawnskin', 'Baldwin Lake'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="signup-label" htmlFor="host-color">Colour</label>
          <select className="signup-input" style={{ width: '100%' }} id="host-color" name="color" defaultValue="pine">
            {Object.entries(HOST_COLORS).map(([key, c]) => (
              <option key={key} value={key}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="signup-label" htmlFor="host-note">Welcome or driveway note (optional, plain text, 280 characters at most)</label>
          <textarea className="signup-input" style={{ width: '100%', minHeight: 96, padding: 12 }} id="host-note" name="note" maxLength={280} placeholder="The driveway is steep. Park at the top if it has snowed." />
          <button className="button button-full" type="submit">
            Add host
          </button>
        </form>
        <p className="note">A host added by hand pays nothing here and gets no login yet. The page address is made from the name and never changes.</p>
        </div>
      </details>
    </>
  );
}
