import Link from 'next/link';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { adminCookieOk, adminOn, discountState, dollars, listPartners, partnerStats } from '@/lib/partners';
import { isStripeConfigured } from '@/lib/stripe';
import { SITE } from '@/lib/site';
import { hostsOn } from '@/lib/hosts';
import { giftCounts } from '@/lib/host-gifts';
import { hostReferralStats } from '@/lib/host-referrals';
import { HostStatRows, StatRows } from '../stat-rows';
import { suggestCode, waitingApplications } from '@/lib/partner-applications';
import { type FoldItem, FoldList } from './fold-list';
import { HostsSection } from './hosts-section';
import { IncidentLogSection } from './incident-log-section';
import { announcePending } from '@/lib/choose-link';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Partners', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const SAY: Record<string, string> = {
  off: 'This page is switched off. Add PARTNER_ADMIN_KEY (16 characters or more) in Vercel, then redeploy.',
  wrong: 'That key is not right.',
  slow: 'Too many tries. Wait 15 minutes.',
  error: 'Something went wrong. Try again.',
};

/** The owner's page: add partners, see every partner's numbers and private link, mark bounties paid. */
export default async function PartnerAdmin({ searchParams }: { searchParams: Promise<{ say?: string }> }) {
  const say = (await searchParams).say ?? '';
  const message = SAY[say] ?? say.slice(0, 200);
  const signedIn = adminCookieOk((await headers()).get('cookie'));
  if (!signedIn) {
    return (
      <div className="shell">
      <header className="top">
        <Link href="/" className="brand">
          Live Big Bear
        </Link>
      </header>
        <div className="title">
        <h1>Partners</h1>
      </div>
        {(message || !adminOn()) && <div className="notice">{message || SAY.off}</div>}
        {adminOn() && (
          <form method="post" action="/api/partners/login" className="card prefs">
            <label className="signup-label" htmlFor="key">Owner key</label>
            <input className="signup-input" style={{ width: '100%' }} id="key" name="key" type="password" autoComplete="off" required />
            <button className="button button-full" type="submit">
              Open
            </button>
          </form>
        )}
      </div>
    );
  }
  const partners = await listPartners();
  const all = await Promise.all(partners.map(async (p) => ({ p, stats: await partnerStats(p.code), hostStats: await hostReferralStats(p.code), gifts: await giftCounts(p.code), discount: await discountState(p).catch(() => 'unknown' as const) })));
  const waiting = await waitingApplications();
  const announceLeft = await announcePending().catch(() => null);
  const owed = all.reduce((sum, x) => sum + x.stats.owedCents + x.hostStats.owedCents, 0);
  return (
    <div className="shell">
      <header className="top">
        <Link href="/" className="brand">
          Live Big Bear
        </Link>
      </header>
      <div className="title">
        <h1>Partners</h1>
      </div>
      {message && <div className="notice">{message}</div>}
      <p className="note">
        {partners.length} partner{partners.length === 1 ? '' : 's'}. Owed right now: {dollars(owed)}. {isStripeConfigured() ? '' : 'Stripe is not set up yet, so partners can be added without a discount only.'}
      </p>
      {waiting.length > 0 && (
        <section className="bento" id="applications">
          <div className="bento-head">
            <h2>
              {waiting.length} application{waiting.length === 1 ? '' : 's'} waiting
            </h2>
          </div>
          <p className="note" style={{ marginTop: 0 }}>
            Each of these confirmed their email address. Approving makes them a partner and emails them their code and links. Declining sends nothing.
          </p>
          {waiting.map((a) => (
            <div key={a.id} className="card" style={{ marginTop: 10 }}>
              <p className="lede" style={{ marginBottom: 6 }}>
                <strong>{a.name}</strong>
              </p>
              <p className="note" style={{ wordBreak: 'break-word' }}>
                Where they would share: {a.where}
                <br />
                {a.email}
                {a.phone ? `, ${a.phone}` : ''}
              </p>
              <form method="post" action="/api/partners/admin" className="prefs" style={{ marginTop: 10 }}>
                <input type="hidden" name="id" value={a.id} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <label className="signup-label" style={{ margin: 0, flex: '1 1 160px' }}>
                    Code
                    <input className="signup-input" style={{ width: '100%', display: 'block' }} name="code" defaultValue={suggestCode(a.name)} maxLength={20} required />
                  </label>
                  <label className="signup-label" style={{ margin: 0 }}>
                    Bounty $
                    <input className="signup-input" style={{ width: 90, display: 'block' }} name="bounty" inputMode="decimal" defaultValue="5" />
                  </label>
                  <label className="signup-label" style={{ margin: 0 }}>
                    Discount $
                    <input className="signup-input" style={{ width: 90, display: 'block' }} name="discount" inputMode="decimal" defaultValue="0" />
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="button" type="submit" name="action" value="approve" style={{ flex: '1 1 160px' }}>
                    Approve
                  </button>
                  <button className="button-quiet" type="submit" name="action" value="decline" formNoValidate style={{ minHeight: 48, borderRadius: 14, flex: '0 1 140px' }}>
                    Decline
                  </button>
                </div>
              </form>
            </div>
          ))}
        </section>
      )}

      <FoldList
        noun="partner"
        filters={[
          { key: 'owed', label: 'Owed money' },
          { key: 'active', label: 'Active' },
          { key: 'off', label: 'Switched off' },
          { key: 'hosts', label: 'Refers hosts' },
          { key: 'gifts', label: 'Has unused gifts' },
        ]}
        sorts={[
          { key: 'owed', label: 'Most owed' },
          { key: 'visits', label: 'Most link visits' },
          { key: 'paid', label: 'Most paid signups' },
          { key: 'hosts', label: 'Most hosts referred' },
        ]}
        items={all.map(({ p, stats, hostStats, gifts, discount }): FoldItem => {
          const owedCents = stats.owedCents + hostStats.owedCents;
          const forHosts = p.hostDiscountPct > 0 || p.hostBountyPct > 0;
          return {
            id: p.code,
            title: `${p.name} (${p.code})`,
            sub: `${stats.visits} visit${stats.visits === 1 ? '' : 's'}, ${stats.paid} paid signup${stats.paid === 1 ? '' : 's'}${hostsOn() ? `, ${hostStats.hosts} host${hostStats.hosts === 1 ? '' : 's'}, ${gifts.unused} unused gift${gifts.unused === 1 ? '' : 's'}` : ''}`,
            badges: [
              ...(owedCents > 0 ? [{ text: `Owed ${dollars(owedCents)}`, tone: 'warn' as const }] : []),
              ...(discount === 'missing' ? [{ text: 'Discount missing', tone: 'bad' as const }] : []),
              p.active ? { text: 'Active', tone: 'good' as const } : { text: 'Off', tone: 'quiet' as const },
            ],
            search: `${p.name} ${p.code}`.toLowerCase(),
            flags: { owed: owedCents > 0, active: p.active, off: !p.active, hosts: forHosts, gifts: gifts.unused > 0 },
            nums: { owed: owedCents, visits: stats.visits, paid: stats.paid, hosts: hostStats.hosts },
            body: (
              <>
          <p className="note" style={{ wordBreak: 'break-all' }}>
            Their link to share: {SITE}/r/{p.code}
            <br />
            Their private numbers page: {SITE}/partners/{p.code}/{p.key}
            <br />
            Bounty {dollars(p.bountyCents)} per paid signup. {p.discountCents > 0 ? `Discount ${dollars(p.discountCents)} off the first year.` : 'No discount.'}
            {discount === 'working' ? ' Stripe has the discount code: working.' : discount === 'unknown' ? ' Could not check the discount code at Stripe.' : ''}
          </p>
          <details style={{ marginBottom: 10 }}>
            <summary className="note" style={{ cursor: 'pointer' }}>Give them a new private link</summary>
            <form method="post" action="/api/partners/admin" style={{ marginTop: 8 }}>
              <input type="hidden" name="code" value={p.code} />
              <input type="hidden" name="action" value="newkey" />
              <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
                Make a new private link
              </button>
              <p className="note">The old link to their numbers page stops working straight away, and the new one appears above for you to send. Use it when the person who had the link has left. Their code, their link to share, their discount and what they are owed do not change.</p>
            </form>
          </details>
          {discount === 'missing' && (
            <div className="notice">
              Stripe does not have this discount code, so this link opens checkout at full price. That happens when the code was made with Stripe&apos;s test keys and the site now uses live keys, or the other way round. Signups are still credited.
              <form method="post" action="/api/partners/admin" style={{ marginTop: 8 }}>
                <input type="hidden" name="code" value={p.code} />
                <input type="hidden" name="action" value="repair" />
                <button className="button" type="submit">
                  Re-create discount at Stripe
                </button>
              </form>
            </div>
          )}
          <StatRows stats={stats} bountyCents={p.bountyCents} />
          {hostsOn() && (
            <>
              <p className="note" style={{ wordBreak: 'break-all' }}>
                <strong>Cabin hosts.</strong> {p.hostDiscountPct > 0 || p.hostBountyPct > 0 ? `Their link for cabin owners: ${SITE}/hosts?ref=${p.code}. Hosts get ${p.hostDiscountPct}% off their first pass or year. Bounty ${p.hostBountyPct}% of what the host first pays.` : 'Not set up to refer cabin hosts. Set the two percentages below to switch it on.'}
              </p>
              {(p.hostDiscountPct > 0 || p.hostBountyPct > 0 || hostStats.hosts > 0) && <HostStatRows stats={hostStats} bountyPct={p.hostBountyPct} />}
              <p className="note">
                Gift links: {gifts.bought} bought, {gifts.used} used, {gifts.unused} unused. They buy them from their private numbers page.
              </p>
              <form method="post" action="/api/partners/admin" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
                <input type="hidden" name="code" value={p.code} />
                <input type="hidden" name="action" value="hostterms" />
                <label className="signup-label" style={{ margin: 0 }}>
                  Host discount %
                  <input className="signup-input" style={{ width: 90, display: 'block' }} name="hostDiscount" inputMode="numeric" defaultValue={p.hostDiscountPct || 25} />
                </label>
                <label className="signup-label" style={{ margin: 0 }}>
                  Host bounty %
                  <input className="signup-input" style={{ width: 90, display: 'block' }} name="hostBounty" inputMode="numeric" defaultValue={p.hostBountyPct || 30} />
                </label>
                <button className="button-quiet" type="submit">
                  Save host terms
                </button>
              </form>
            </>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <form method="post" action="/api/partners/admin">
              <input type="hidden" name="code" value={p.code} />
              <input type="hidden" name="action" value="paid" />
              <button className="button button-full" type="submit" disabled={stats.owed + hostStats.owed === 0}>
                Mark {dollars(stats.owedCents + hostStats.owedCents)} as paid
              </button>
            </form>
            <form method="post" action="/api/partners/admin">
              <input type="hidden" name="code" value={p.code} />
              <input type="hidden" name="action" value={p.active ? 'off' : 'on'} />
              <button className="button-quiet" type="submit">
                Switch {p.active ? 'off' : 'on'}
              </button>
            </form>
          </div>
              </>
            ),
          };
        })}
      />
      <details className="fold" style={{ marginTop: 14 }}>
        <summary>
          <span className="fold-arrow" aria-hidden="true" />
          <span className="fold-main">
            <span className="fold-title">Add a partner</span>
          </span>
        </summary>
        <div className="fold-body" style={{ paddingTop: 14 }}>
        <form method="post" action="/api/partners/admin" className="prefs">
          <input type="hidden" name="action" value="add" />
          <label className="signup-label" htmlFor="name">Name</label>
          <input className="signup-input" style={{ width: '100%' }} id="name" name="name" required maxLength={80} placeholder="Big Bear Snow Report" />
          <label className="signup-label" htmlFor="code">Code (3 to 20 letters, numbers or dashes)</label>
          <input className="signup-input" style={{ width: '100%' }} id="code" name="code" required maxLength={20} placeholder="SNOWREPORT" autoCapitalize="characters" />
          <label className="signup-label" htmlFor="bounty">Bounty per paid signup, in dollars</label>
          <input className="signup-input" style={{ width: '100%' }} id="bounty" name="bounty" required inputMode="decimal" defaultValue="5" />
          <label className="signup-label" htmlFor="discount">Discount off the first year, in dollars (0 for none)</label>
          <input className="signup-input" style={{ width: '100%' }} id="discount" name="discount" required inputMode="decimal" defaultValue="4" />
          <button className="button button-full" type="submit">
            Add partner
          </button>
        </form>
        <p className="note">A discount creates the same code at Stripe, first year only. The code and the amounts cannot be edited afterwards: switch the partner off and add a new code instead.</p>
        </div>
      </details>
      {hostsOn() && <HostsSection />}
      <div className="title" id="announce" style={{ marginTop: 28 }}>
        <h1>Text subscribers</h1>
      </div>
      <p className="note">
        The &ldquo;Choose your alerts&rdquo; announcement: one text and, where they have an email address, one email, telling each text subscriber they can now choose which alerts they get. Nobody gets it twice. People inside their quiet hours are left for a later press. Still to send: {announceLeft === null ? 'could not be counted' : announceLeft}.
      </p>
      {announceLeft !== null && announceLeft > 0 && (
        <form method="post" action="/api/partners/admin">
          <input type="hidden" name="action" value="announce-choose" />
          <button className="button-quiet" type="submit" style={{ minHeight: 48, borderRadius: 14 }}>
            Send the announcement to {announceLeft} subscriber{announceLeft === 1 ? '' : 's'}
          </button>
        </form>
      )}
      <IncidentLogSection />
    </div>
  );
}
