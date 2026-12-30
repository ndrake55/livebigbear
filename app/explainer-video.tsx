/**
 * A 30-second explainer at the top of a page. Two cuts of the same video: an upright one for
 * phones and a wide one for tablets and laptops. Only one is shown, picked by screen width, and
 * neither downloads until the visitor presses play, so the page stays as fast as before. It
 * never plays by itself. The page's own text says everything the video does, for anyone who
 * cannot watch it.
 */
export function ExplainerVideo({ name, label }: { name: 'hosts' | 'partners'; label: string }) {
  return (
    <div className="explainer">
      <video className="explainer-tall" controls preload="none" playsInline poster={`/video/${name}-tall.jpg`} aria-label={label} width={720} height={1280}>
        <source src={`/video/${name}-tall.mp4`} type="video/mp4" />
      </video>
      <video className="explainer-wide" controls preload="none" playsInline poster={`/video/${name}-wide.jpg`} aria-label={label} width={1280} height={720}>
        <source src={`/video/${name}-wide.mp4`} type="video/mp4" />
      </video>
    </div>
  );
}
