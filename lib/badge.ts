import { APPROACHES } from './routes';
import { isChains, LABEL, verdict, type Level } from './status';

/**
 * The small status badge other websites can show: one line on the roads into the valley, the
 * roads affected, and when it was read. Built from the same Caltrans data and the same one-line
 * answer as the home screen.
 */
export type BadgeTone = 'open' | 'chains' | 'closed' | 'unknown';

export interface BadgeRoad {
  id: string;
  name: string;
  level: Level;
}

export interface Badge {
  tone: BadgeTone;
  /** A few words: "All routes open", "1 of 5 routes closed". */
  status: string;
  /** The roads affected, or a line saying there are none. */
  detail: string;
  /** Clock time the data was read, Pacific. */
  asOf: string;
}

/** Nothing is called open unless Caltrans data says so. */
export function badgeOf(ok: boolean, routes: BadgeRoad[], asOf: string): Badge {
  if (!ok || routes.every((r) => r.level === 'unknown')) return { tone: 'unknown', status: 'Road status not available', detail: 'Tap for cameras and weather', asOf };
  const v = verdict(routes, APPROACHES);
  const affected = routes.filter((r) => r.level !== 'open' && r.level !== 'unknown');
  const tone: BadgeTone = routes.some((r) => r.level === 'closed') ? 'closed' : routes.some((r) => isChains(r.level)) ? 'chains' : 'open';
  // Two roads fit on the line. More than that and the count is clearer than a cut-off list.
  const detail =
    affected.length === 0
      ? 'Hwy 330, Hwy 18 and Hwy 38'
      : affected.length <= 2
        ? affected.map((r) => `${r.name.replace(/^Hwy /, '')}: ${LABEL[r.level]}`).join('  ·  ')
        : `${affected.length} roads affected. Tap for each one.`;
  return { tone, status: v.headline, detail, asOf };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BADGE_SIZE = { width: 320, height: 96 };
export const TONE: Record<BadgeTone, string> = { open: '#2fa37a', chains: '#e89a2b', closed: '#d2374b', unknown: '#8a98a6' };

/** A long answer is drawn smaller so it is never cut off at the badge's edge. */
export const statusSize = (status: string) => (status.length <= 24 ? 19 : status.length <= 28 ? 17 : 15);

/** The badge as a picture. Drawn with system fonts only, because a picture on another site cannot load ours. */
export function badgeSvg(b: Badge, theme: 'dark' | 'light' = 'dark'): string {
  const c = theme === 'light' ? { bg: '#ffffff', edge: '#d5dde5', ink: '#12202e', muted: '#4a5b6c' } : { bg: '#12202e', edge: '#12202e', ink: '#ffffff', muted: '#b4c0cc' };
  const { width: w, height: h } = BADGE_SIZE;
  const font = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  const label = `Roads to Big Bear at ${b.asOf}: ${b.status}. ${b.detail.replace(/\s+·\s+/g, ', ')}. From Live Big Bear.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="${c.bg}" stroke="${c.edge}"/><rect x="14" y="16" width="6" height="${h - 32}" rx="3" fill="${TONE[b.tone]}"/><g font-family="${font}"><text x="32" y="27" font-size="11" font-weight="700" letter-spacing="1" fill="${c.muted}">ROADS TO BIG BEAR</text><text x="32" y="50" font-size="${statusSize(b.status)}" font-weight="700" fill="${c.ink}">${esc(b.status)}</text><text x="32" y="69" font-size="13" fill="${c.ink}">${esc(b.detail)}</text><text x="32" y="85" font-size="10.5" fill="${c.muted}">livebigbear.com  ·  ${esc(b.asOf)}</text></g></svg>`;
}

/**
 * The copy-and-paste code. The picture sits inside an ordinary link, so it also works where frames are not allowed.
 *
 * Both links are marked nofollow. Google's spam policies name links embedded in widgets that are
 * handed out to many sites, and ask that they not pass ranking credit. The badge is for the
 * visitors it sends and the name it shows, not for rankings. A business that links to us in its
 * own words is unaffected. The link text is the site's name, not a search phrase.
 */
export const badgeCode = (site: string, theme: 'dark' | 'light' = 'dark') =>
  `<a href="${site}/" rel="nofollow" title="Live Big Bear"><img src="${site}/badge.svg${theme === 'light' ? '?theme=light' : ''}" alt="Roads to Big Bear right now, from Live Big Bear" width="${BADGE_SIZE.width}" height="${BADGE_SIZE.height}" style="border:0;max-width:100%;height:auto"></a>`;

export const WIDGET_SIZE = { width: 320, height: 320 };
export const widgetCode = (site: string) =>
  `<iframe src="${site}/embed/widget" title="Roads to Big Bear right now" width="${WIDGET_SIZE.width}" height="${WIDGET_SIZE.height}" style="border:0;max-width:100%" loading="lazy"></iframe>\n<p style="font-size:13px;margin:4px 0 0">Road conditions by <a href="${site}/" rel="nofollow">Live Big Bear</a></p>`;

/** The live box: every road with its status, as a plain page with no script. */
export function widgetHtml(b: Badge, routes: BadgeRoad[], site: string): string {
  const rows = routes.map((r) => `<div class="row"><span>${esc(r.name)}</span><b class="l-${r.level}">${esc(LABEL[r.level])}</b></div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="180"><title>Roads to Big Bear right now</title><base target="_blank"><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#12202e;background:transparent}
.box{border:1px solid #d5dde5;border-radius:12px;background:#fff;padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.top{font-size:11px;font-weight:700;letter-spacing:1px;color:#4a5b6c}
.status{font-size:18px;font-weight:700;display:flex;align-items:center;gap:8px}
.dot{width:10px;height:10px;border-radius:50%;background:${TONE[b.tone]};flex:none}
.row{display:flex;justify-content:space-between;gap:8px;font-size:14px;border-top:1px solid #e3e8ee;padding-top:6px}
.l-closed{color:#a01c30}.l-r1,.l-r2,.l-r3{color:#8a4b00}.l-unknown{color:#4a5b6c;font-weight:400}
.note{font-size:12px;color:#4a5b6c}
a{color:#1f4e9c;font-weight:600;font-size:13px}
</style></head><body><div class="box"><div class="top">ROADS TO BIG BEAR  ·  ${esc(b.asOf)}</div><div class="status"><span class="dot"></span>${esc(b.status)}</div>${rows}<div class="note">Chain control and closures from Caltrans. Follow posted signs.</div><a href="${site}/" rel="noopener">Cameras, map and weather at Live Big Bear</a></div></body></html>`;
}
