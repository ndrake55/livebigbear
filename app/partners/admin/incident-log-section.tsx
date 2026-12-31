import { type FoldItem, FoldList } from './fold-list';
import { INCIDENT_LOG_DAYS, listIncidentLog, OUTCOME_WORDS } from '@/lib/incident-log';
import { ROUTES } from '@/lib/routes';

const when = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
const pacificDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);
const roadName = (id: string) => ROUTES.find((r) => r.id === id)?.name ?? (id === 'valley' ? 'In the valley' : id);
const lasted = (ms: number) => {
  const m = Math.max(10, Math.round(ms / 60_000) + 10);
  return m < 60 ? `about ${m} minutes` : `about ${(m / 60).toFixed(1).replace(/\.0$/, '')} hours`;
};

/**
 * The CHP incident log, on the owner page: what CHP reported on our roads in the last 30 days and
 * what the app did about each report. A record only. Nothing here changes who is alerted.
 */
export async function IncidentLogSection() {
  const now = new Date();
  const all = await listIncidentLog().catch(() => null);
  const today = pacificDay(now);
  return (
    <>
      <div className="title" id="incidents" style={{ marginTop: 28 }}>
        <h1>CHP incident log</h1>
      </div>
      {!all ? (
        <p className="note">The log could not be read just now.</p>
      ) : all.length === 0 ? (
        <p className="note">Nothing yet. Reports appear here from the next scheduled check on, and are kept {INCIDENT_LOG_DAYS} days. Roadwork is left out.</p>
      ) : (
        <>
          <p className="note">
            Last {INCIDENT_LOG_DAYS} days: {all.length} report{all.length === 1 ? '' : 's'} on our roads, {all.filter((i) => pacificDay(i.firstSeen) === today).length} today. Every lane blocked: {all.filter((i) => i.worst === 'closed').length}. Some lanes blocked: {all.filter((i) => i.worst === 'blocking').length}. No lanes blocked: {all.filter((i) => i.worst === 'info').length}. Alerts sent: {all.filter((i) => i.outcome === 'alerted').length}.
          </p>
          <p className="note">An alert to everyone goes out only when CHP reports every lane blocked on two checks in a row. Subscribers who turned their crash setting up also get a text for smaller crashes. Roadwork is left out. Times are when our ten-minute check saw the report, not when CHP opened it.</p>
          <FoldList
            noun="report"
            filters={[
              { key: 'today', label: 'Today' },
              { key: 'alerted', label: 'Alert sent' },
              { key: 'closed', label: 'Every lane blocked' },
              { key: 'some', label: 'Some lanes blocked' },
              { key: 'none', label: 'No lanes blocked' },
            ]}
            sorts={[
              { key: 'newest', label: 'Newest' },
              { key: 'longest', label: 'Longest' },
            ]}
            items={all.map((i): FoldItem => {
              const open = now.getTime() - i.lastSeen.getTime() < 25 * 60_000;
              return {
                id: i.key,
                title: `${roadName(i.route)}: ${i.title}`,
                sub: `${when(i.firstSeen)}. ${i.place}`,
                badges: [
                  i.outcome === 'alerted' ? { text: 'Alert sent', tone: 'good' as const } : i.worst === 'closed' ? { text: 'Every lane', tone: i.outcome === 'unsent' ? ('bad' as const) : ('warn' as const) } : i.worst === 'blocking' ? { text: 'Some lanes', tone: 'warn' as const } : { text: 'No lanes', tone: 'quiet' as const },
                  ...(open ? [{ text: 'Still reported', tone: 'quiet' as const }] : []),
                ],
                search: `${roadName(i.route)} ${i.route} ${i.title} ${i.place} ${i.kind} ${i.plain}`.toLowerCase(),
                flags: { today: pacificDay(i.firstSeen) === today, alerted: i.outcome === 'alerted', closed: i.worst === 'closed', some: i.worst === 'blocking', none: i.worst === 'info' },
                nums: { newest: i.firstSeen.getTime(), longest: i.lastSeen.getTime() - i.firstSeen.getTime() },
                body: (
                  <p className="note" style={{ wordBreak: 'break-word' }}>
                    {i.place}
                    {i.plain ? (
                      <>
                        <br />
                        CHP notes, in plain words: {i.plain}
                      </>
                    ) : null}
                    <br />
                    First seen {when(i.firstSeen)}. {open ? 'Still being reported.' : `Last seen ${when(i.lastSeen)}.`} On the site for {lasted(i.lastSeen.getTime() - i.firstSeen.getTime())} ({i.runs} check{i.runs === 1 ? '' : 's'}).
                    <br />
                    <strong>{OUTCOME_WORDS[i.outcome]}.</strong>
                    {i.announcedAt ? ` ${when(i.announcedAt)}: ${i.texts} text${i.texts === 1 ? '' : 's'}, ${i.emails} email${i.emails === 1 ? '' : 's'}.` : ''}
                    {i.crashTexts > 0 ? ` Crash texts to subscribers who asked for them: ${i.crashTexts}.` : ''}
                  </p>
                ),
              };
            })}
          />
        </>
      )}
    </>
  );
}
