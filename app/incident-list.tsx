import { IMPACT_LABEL, ROUTE_LABEL, type Incident, type IncidentData } from '@/lib/chp';

const STATE: Record<Incident['impact'], string> = { closed: 'state-closed', blocking: 'state-r2', info: '' };

/**
 * CHP incidents as a plain list. `route` limits it to one of our roads.
 * Says so when there is nothing, or when CHP is not answering, so an empty list is never mistaken for a clear road.
 */
export function IncidentList({ data, route }: { data: IncidentData; route?: string }) {
  const list = route ? data.incidents.filter((i) => i.route === route) : data.incidents;
  if (!data.ok) return <p className="note">The CHP incident feed is not responding right now, so crashes and hazards are not shown.</p>;
  if (list.length === 0) return <p className="note">CHP reports no crashes, hazards or roadwork {route ? 'on this road' : 'on Hwy 330, Hwy 18 or Hwy 38'} right now.</p>;
  return (
    <>
      <div className="list">
        {list.map((i) => (
          <div key={i.id} className="row row-static">
            <span className="row-text">
              <span className="row-name">{i.title}</span>
              <span className="row-sub">
                {!route && ROUTE_LABEL[i.route] && i.route !== 'valley' && !i.where.startsWith(ROUTE_LABEL[i.route]) ? `${ROUTE_LABEL[i.route]}: ` : ''}
                {i.where}
                {i.time && ` · reported ${i.time}`}
              </span>
              {i.plain && <span className="row-sub row-plain">{i.plain}</span>}
              {i.notes.map((n) => (
                <span key={n} className="row-sub">
                  CHP log: {n}
                </span>
              ))}
            </span>
            {IMPACT_LABEL[i.impact] && <span className={`state ${STATE[i.impact]}`}>{IMPACT_LABEL[i.impact]}</span>}
          </div>
        ))}
      </div>
      <p className="note">
        From the California Highway Patrol&apos;s public log, checked every minute{data.demo ? ' (sample data here)' : ''}. The plain wording is this site&apos;s reading of the dispatcher&apos;s notes; the lines marked &quot;CHP log&quot; are the
        notes as written. Both can lag the road, and CHP often leaves a report open after the road has cleared.
      </p>
    </>
  );
}
