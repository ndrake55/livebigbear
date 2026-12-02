import { paletteFor, type Phase, type Sky } from '@/lib/scene';

const STARS: [number, number, number][] = [[40, 60, 2], [120, 96, 1.5], [300, 44, 2], [350, 110, 1.5], [210, 70, 1.5], [262, 150, 1.5], [70, 170, 1.5], [168, 30, 1.5]];
const FLAKES: [number, number, number][] = [
  [20, 40, 2.5], [62, 120, 2], [98, 20, 2], [140, 190, 2.5], [176, 80, 2], [214, 150, 2.5], [250, 30, 2], [288, 210, 2], [322, 100, 2.5], [360, 170, 2],
  [44, 230, 2], [118, 270, 2.5], [196, 250, 2], [270, 290, 2], [340, 260, 2.5], [84, 330, 2], [228, 340, 2], [306, 350, 2.5],
];
const DROPS: [number, number][] = [[30, 50], [80, 130], [130, 30], [170, 200], [220, 90], [262, 170], [300, 40], [344, 120], [60, 250], [150, 290], [240, 260], [320, 300], [110, 360], [280, 370]];

const Cloud = ({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M14 36h62a14 14 0 0 0 2-27.800A21 21 0 0 0 38 6 13 13 0 0 0 22 14 11 11 0 0 0 14 36z" fill={fill} />
);

/**
 * The mountain skyline behind the home screen header. It is drawn for the hour (night, dawn,
 * day, dusk) and the weather (clear, some cloud, overcast, snow, rain, fog), so the top of the
 * page looks like the valley does right now.
 */
export function HeroArt({ phase, sky }: { phase: Phase; sky: Sky }) {
  const c = paletteFor(phase, sky);
  const open = sky === 'clear' || sky === 'partly';
  const snowy = sky === 'snow';
  return (
    <svg className="hero-art" aria-hidden="true" viewBox="0 0 390 460" preserveAspectRatio="xMidYMax slice">
      {open && phase === 'night' && (
        <>
          {STARS.map(([x, y, r]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#dfe8f0" />
          ))}
          <circle cx="322" cy="156" r="20" fill="#e8eef4" />
          <circle cx="314" cy="149" r="20" fill={c.sky} />
        </>
      )}
      {open && phase === 'day' && <circle cx="322" cy="156" r="24" fill="#f6c453" />}
      {open && (phase === 'dawn' || phase === 'dusk') && (
        <>
          {/* A low sun with a glow, kept to the right so it never sits behind the text. */}
          <circle cx="322" cy="156" r="44" fill="#b9577a" />
          <circle cx="322" cy="156" r="26" fill="#f2a93b" />
        </>
      )}

      {sky === 'partly' && <Cloud x={232} y={164} s={1.1} fill={c.cloud} />}
      {(sky === 'cloudy' || sky === 'rain' || snowy) && (
        <>
          <Cloud x={240} y={104} s={1.3} fill={c.cloud} />
          <Cloud x={236} y={170} s={0.9} fill={c.cloud} />
          <Cloud x={318} y={196} s={0.8} fill={c.cloud} />
        </>
      )}

      <path d="M0 380 70 310l50 46 60-86 70 90 50-44 90 70v114H0z" fill={c.far} />
      <path d="M180 270l22 28-12-6-10 10-11-12zM70 310l18 17-11-3-9 8-9-9z" fill="#e8eef4" />
      {snowy && <path d="M250 360l50-44 30 23-22-6-14 12-16-8zM120 356l22-31 12 15-10-3-8 9z" fill="#e8eef4" />}
      <path d="M0 420 90 360l70 50 80-70 150 90v30H0z" fill={c.near} />
      {snowy && <path d="M90 360l28 20-16-3-14 10-12-8zM240 340l40 24-20-4-14 12-18-10z" fill="#dfe8f0" />}
      {sky === 'fog' && (
        <>
          <rect x="-10" y="318" width="410" height="26" rx="13" fill="#c9d3dc" opacity="0.5" />
          <rect x="40" y="368" width="410" height="22" rx="11" fill="#c9d3dc" opacity="0.45" />
          <rect x="-60" y="402" width="330" height="20" rx="10" fill="#c9d3dc" opacity="0.4" />
        </>
      )}
      <path d="M0 460v-22l24-34 22 34 20-30 22 30 26-38 24 38 22-28 22 28 24-36 26 36 22-30 22 30 24-34 24 34 26-30 20 30v22z" fill={c.trees} />

      {snowy && (
        <g className="hero-fall">
          {FLAKES.map(([x, y, r]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#ffffff" opacity="0.85" />
          ))}
          {/* A second copy one screen up, so the fall loops without a gap. */}
          {FLAKES.map(([x, y, r]) => (
            <circle key={`b${x}-${y}`} cx={x} cy={y - 460} r={r} fill="#ffffff" opacity="0.85" />
          ))}
        </g>
      )}
      {sky === 'rain' && (
        <g className="hero-fall hero-fall-fast" stroke="#c9d9ea" strokeWidth="2" strokeLinecap="round" opacity="0.7">
          {DROPS.map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y}l-5 16`} />
          ))}
          {DROPS.map(([x, y]) => (
            <path key={`b${x}-${y}`} d={`M${x} ${y - 460}l-5 16`} />
          ))}
        </g>
      )}
    </svg>
  );
}
