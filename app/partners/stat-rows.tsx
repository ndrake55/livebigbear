import { BOUNTY_WAIT_DAYS, dollars, type PartnerStats } from '@/lib/partners';

/** The counts for one partner. Counts only: nothing here names or describes a subscriber. */
export function StatRows({ stats, bountyCents }: { stats: PartnerStats; bountyCents: number }) {
  const rows: [string, string, string][] = [
    ['Link visits', String(stats.visits), 'People who opened the link, counted once a day each.'],
    ['Free email signups', String(stats.emailSignups), 'Signed up for the free alerts and confirmed their address. No bounty.'],
    ['Checkouts started', String(stats.checkouts), 'Went on to the payment page.'],
    ['Paid signups', String(stats.paid), `New text plan subscribers. ${dollars(bountyCents)} each.`],
    ['Refunded', String(stats.refunded), `Refunded or disputed, so no bounty.`],
    ['Waiting', String(stats.pending), `Paid less than ${BOUNTY_WAIT_DAYS} days ago. Owed once the refund window has passed.`],
    ['Owed now', `${stats.owed} (${dollars(stats.owedCents)})`, 'Past the refund window and not yet paid out.'],
    ['Paid out', `${stats.paidOut} (${dollars(stats.paidOutCents)})`, 'Already paid to the partner.'],
  ];
  return (
    <div className="list">
      {rows.map(([name, value, sub]) => (
        <div key={name} className="row row-static">
          <span className="row-text">
            <span className="row-name">{name}</span>
            <span className="row-sub">{sub}</span>
          </span>
          <strong style={{ fontSize: 18, whiteSpace: 'nowrap' }}>{value}</strong>
        </div>
      ))}
    </div>
  );
}
