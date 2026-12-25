import Link from 'next/link';
import { notFound } from 'next/navigation';
import { APPROACHES, ROUTES, routeById } from '@/lib/routes';
import { EXPLAIN, HEADLINE, LABEL, parseLevel } from '@/lib/status';
import { getHistory, HISTORY_DAYS } from '@/lib/history';
import { LEVEL_COLOR, loadMapData } from '@/lib/mapdata';
import { crumbs, jsonLd } from '@/lib/site';
import { getIncidents } from '@/lib/chp';
import { closureBanner, closuresOf, effectiveRoads } from '@/lib/closure';
import { shareRoadText } from '@/lib/share';
import { SNOW_VALLEY_ROADS } from '@/lib/snow-valley';
import { getSigns } from '@/lib/signs';
import { getDriveTimes } from '@/lib/drivetime';
import { loadSnapshot, pacificTime } from '@/lib/view';
import { MapView } from '../../map/map-view';
import { SPONSORS } from '@/lib/sponsors';
import { SponsorRow } from '../../sponsor-row';
import { AlertPrompt } from '../../alert-prompt';
import { DriveTimes } from '../../drive-times';
import { IncidentList } from '../../incident-list';
import { ShareButton } from '../../share-button';
import { SignList } from '../../sign-list';
import { SiteFooter } from '../../site-footer';

/** One road's page. `demo` is only ever set by the sample pages under /demo. */
export async function RoadPage({ id, demo }: { id: string; demo?: string }) {
  if (!routeById(id)) notFound();
  const snap = await loadSnapshot(demo);
  const r = snap.routes.find((x) => x.def.id === id)!;
  const [mapData, history, chp, signs, drive] = await Promise.all([loadMapData(snap, { demo: snap.demo, weather: false }), snap.demo ? null : getHistory(id), getIncidents(demo), getSigns(demo), getDriveTimes(demo)]);
  const home = snap.demo ? '/demo' : '/';
  const roads = snap.routes.map((x) => ({ id: x.def.id, name: x.def.name, level: x.level, since: x.since }));
  const shut = snap.ok ? closuresOf(roads, chp).find((c) => c.id === id) : undefined;
  const question = `Are chains required on ${r.def.name} to Big Bear right now?`;
  const answer =
    r.level === 'unknown'
      ? `Caltrans is not reporting a status for ${r.def.name} (${r.def.sub}) right now.`
      : `As of ${pacificTime(snap.fetchedAt)} Pacific time, ${r.def.name} (${r.def.sub}): ${HEADLINE[r.level].toLowerCase()}. ${EXPLAIN[r.level]}`;
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } }],
  };

  return (
    <div className="shell">
      <Link href={home} className="back">
        <span aria-hidden="true">‹</span> All roads
      </Link>

      <div className="title">
        <h1>{r.def.name}</h1>
        <p>{r.def.sub}</p>
      </div>

      {snap.demo && <div className="notice">Sample storm data for preview. Not real conditions.</div>}

      <section className={`banner banner-${r.level}`}>
        <div className="eyebrow">{LABEL[r.level]}</div>
        <h2>{HEADLINE[r.level]}</h2>
        <p>{EXPLAIN[r.level]}</p>
        {r.since && r.level !== 'unknown' && <div className="since">Reported since {r.since}</div>}
      </section>

      {!snap.demo && snap.ok && <ShareButton text={shareRoadText({ name: r.def.name, level: r.level }, pacificTime(snap.fetchedAt))} path={`/roads/${r.def.id}`} label={`Share ${r.def.name} right now`} />}

      {!snap.demo && (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq)} />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={jsonLd(crumbs([{ name: 'Roads', path: '/' }, { name: r.def.name, path: `/roads/${r.def.id}` }]))}
          />
        </>
      )}
      {shut && shut.by === 'chp' && (
        <section className="banner banner-closed closure" role="status">
          <h2>{r.def.name} is blocked</h2>
          <p>{shut.line}</p>
          <p className="closure-ways">{closureBanner(roads, chp, APPROACHES)?.ways}</p>
          <p className="since">Caltrans chain control for this road reads: {LABEL[r.level]}.{chp.keptFrom ? ` CHP last answered at ${pacificTime(chp.keptFrom)}.` : ''}</p>
        </section>
      )}

      {!chp.off && (
        <section id="incidents">
          <h2>Crashes and hazards on this road</h2>
          <IncidentList data={chp} route={id} />
        </section>
      )}

      <SignList data={signs} route={id} />

      <DriveTimes data={drive} roads={effectiveRoads(roads, chp)} route={id} />

      <section>
        <h2>{question}</h2>
        <p className="lede">{answer}</p>
      </section>

      {!snap.demo && (SNOW_VALLEY_ROADS as readonly string[]).includes(id) && (
        <p className="note">
          Going to Snow Valley? See the <Link href="/snow-valley">roads to Snow Valley right now</Link>.
        </p>
      )}

      <AlertPrompt road={{ id: r.def.id, name: r.def.name }} />

      {history && (
        <section>
          <h2>Last {HISTORY_DAYS} days</h2>
          <div
            className="history"
            role="img"
            aria-label={`Chains or closures on ${history.affectedDays} of the last ${history.daysCovered} days`}
          >
            {history.spans.map((sp, i) => (
              <span key={i} style={{ width: `${sp.percent}%`, background: sp.level === 'unknown' ? '#dfe6ec' : LEVEL_COLOR[sp.level] }} />
            ))}
          </div>
          <div className="history-ends">
            <span>{HISTORY_DAYS} days ago</span>
            <span>Now</span>
          </div>
          <p className="note" style={{ marginTop: 8 }}>
            {history.affectedDays === 0
              ? `No chain controls or closures in the last ${history.daysCovered} day${history.daysCovered === 1 ? '' : 's'}.`
              : `Chains or closures on ${history.affectedDays} of the last ${history.daysCovered} day${history.daysCovered === 1 ? '' : 's'}.`}
            {history.daysCovered < HISTORY_DAYS && ' The gray part is before this app started keeping a record.'}
          </p>
        </section>
      )}

      <section>
        <h2>On the map</h2>
        <MapView data={mapData} focus={id} />
      </section>

      {r.points.length > 0 && (
        <section>
          <h2>Chain control points</h2>
          <div className="list">
            {r.points.map((p, i) => {
              const level = parseLevel(p.status, p.description);
              return (
                <div key={i} className="row row-static">
                  <span className="row-text">
                    <span className="row-name">{p.locationName || p.nearbyPlace || 'Unnamed point'}</span>
                    {p.description && <span className="row-sub">{p.description}</span>}
                  </span>
                  <span className={`state state-${level}`}>{LABEL[level]}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <SponsorRow sponsor={SPONSORS.pages} />

      {snap.demo ? (
        <footer className="foot">Road status comes from Caltrans and can lag conditions on the road. Always follow posted signs.</footer>
      ) : (
        <SiteFooter>Road status comes from Caltrans and can lag conditions on the road. Always follow posted signs.</SiteFooter>
      )}
    </div>
  );
}
