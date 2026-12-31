import type { Road } from '@/lib/closure';
import { BUSY_MINUTES, REFRESH_MINUTES, VILLAGE, WAYS, type DriveData, type Trip } from '@/lib/drivetime';
import { pacificTime } from '@/lib/view';

const find = (trips: Trip[], way: string, dir: Trip['dir']) => trips.find((t) => t.way === way && t.dir === dir && t.onWay);

/**
 * Drive times for each way up the hill, from the bottom of the road to Big Bear Lake village.
 * `roads` are the roads as closure mode counts them, so a way with a closed or blocked road
 * shows that and never a time. `route` limits the list to ways that use one road.
 * Renders nothing when there is no TomTom key.
 */
export function DriveTimes({ data, roads, route, bento }: { data: DriveData; roads: Road[]; route?: string; bento?: boolean }) {
  if (!data.enabled) return null;
  const ways = WAYS.filter((w) => !route || w.legs.includes(route));
  if (ways.length === 0) return null;
  const levelOf = new Map(roads.map((r) => [r.id, r.level]));
  const title = <h2>Drive time to {VILLAGE.name}</h2>;
  return (
    <section id="drive" className={bento ? 'bento' : undefined}>
      {bento ? <div className="bento-head">{title}</div> : title}
      {!data.ok ? (
        <p className="note">{data.why}</p>
      ) : (
        <>
          <div className="list">
            {ways.map((w) => {
              const shut = w.legs.some((id) => levelOf.get(id) === 'closed');
              const up = find(data.trips, w.id, 'up');
              const down = find(data.trips, w.id, 'down');
              return (
                <div key={w.id} className="row row-static">
                  <span className="row-text">
                    <span className="row-name">{w.name}</span>
                    <span className="row-sub">
                      From {w.from}
                      {!shut && up && ` · usually ${up.usual} min at this hour`}
                      {!shut && down && ` · back down ${down.minutes} min`}
                    </span>
                    {!shut && up && up.pace !== 'normal' && <span className="row-flag">{up.delay} min slower than usual going up</span>}
                    {!shut && down && down.pace !== 'normal' && <span className="row-flag">{down.delay} min slower than usual coming down</span>}
                  </span>
                  <span className="drive-min">{shut ? <span className="state state-closed">Closed or blocked</span> : up ? `${up.minutes} min` : <span className="row-sub">No time</span>}</span>
                </div>
              );
            })}
          </div>
          <p className="note">
            From TomTom, with live traffic, as of {pacificTime(data.at)}
            {data.demo ? ' (sample data here)' : ''}. Checked every {BUSY_MINUTES} to {REFRESH_MINUTES} minutes, so a new crash may not show yet. Chain control stops and putting chains on are not included.
          </p>
        </>
      )}
    </section>
  );
}
