/**
 * The plain page shown when a page on this site cannot be made: a fault in the site, or a phone
 * too old for part of it. It uses no data, no database and no styles from the rest of the site,
 * so nothing it depends on can be the thing that broke. A driver who lands here still leaves
 * with the official places to check the roads up the mountain.
 */
const SOURCES: { href: string; name: string; sub: string }[] = [
  { href: 'https://quickmap.dot.ca.gov/', name: 'Caltrans QuickMap', sub: 'Closures, chain control and cameras on a map' },
  { href: 'https://roads.dot.ca.gov/', name: 'Caltrans road conditions', sub: 'Type 330, 18 or 38 for the roads to Big Bear' },
  { href: 'https://cad.chp.ca.gov/', name: 'CHP traffic incidents', sub: 'Choose "Inland" for crashes on the mountain roads' },
  { href: 'tel:18004277623', name: 'Call 1-800-427-7623', sub: 'Caltrans recorded road conditions, by highway number' },
];

const box: React.CSSProperties = { maxWidth: 480, margin: '0 auto', padding: '24px 20px 96px', fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', color: '#12202E', lineHeight: 1.45 };
const row: React.CSSProperties = { display: 'block', padding: '14px 16px', marginTop: 10, borderRadius: 14, background: '#fff', border: '1px solid #c5cfd9', color: '#12202E', textDecoration: 'none' };
const button: React.CSSProperties = { display: 'block', width: '100%', minHeight: 48, marginTop: 16, borderRadius: 24, border: 0, background: '#12202E', color: '#fff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };

export function PlainFallback({ onRetry }: { onRetry?: () => void }) {
  return (
    <div style={box}>
      <a href="/" style={{ fontWeight: 800, fontSize: 24, letterSpacing: -0.5, color: '#12202E', textDecoration: 'none' }}>
        Live Big Bear
      </a>
      <h1 style={{ fontSize: 22, margin: '20px 0 6px' }}>This page could not load</h1>
      <p style={{ margin: 0 }}>The fault is with this site, not with your phone or the road. Nothing here says a road is open or closed.</p>
      {onRetry && (
        <button type="button" onClick={onRetry} style={button}>
          Try again
        </button>
      )}
      <h2 style={{ fontSize: 16, margin: '24px 0 0' }}>Check the roads from the official sources</h2>
      {SOURCES.map((s) => (
        <a key={s.href} href={s.href} style={row}>
          <span style={{ display: 'block', fontWeight: 600 }}>{s.name}</span>
          <span style={{ display: 'block', fontSize: 14, color: '#4a5a6a' }}>{s.sub}</span>
        </a>
      ))}
      <p style={{ fontSize: 13, color: '#4a5a6a', marginTop: 20 }}>
        Other pages may still work: <a href="/cameras">cameras</a>, <a href="/map">map</a>, <a href="/roads/330">Hwy 330</a>.
      </p>
    </div>
  );
}
