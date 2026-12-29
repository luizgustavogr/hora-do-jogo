import type { CourtKind } from '../api';

/** Where each side stands on the left half, by number of players. The other side mirrors it. */
const FORMATIONS: Record<number, [x: number, y: number][]> = {
  2: [
    [62, 46],
    [88, 84],
  ],
  5: [
    [26, 65],
    [54, 38],
    [54, 92],
    [78, 65],
    [104, 44],
  ],
  7: [
    [26, 65],
    [52, 32],
    [52, 65],
    [52, 98],
    [80, 46],
    [80, 84],
    [106, 65],
  ],
  11: [
    [24, 65],
    [57, 26],
    [57, 52],
    [57, 78],
    [57, 104],
    [80, 36],
    [80, 65],
    [80, 94],
    [102, 30],
    [106, 65],
    [102, 100],
  ],
};

/** One player at the back and one at the net, clear of the lines. */
const TENNIS_DOUBLES: [x: number, y: number][] = [
  [42, 82],
  [94, 48],
];

function Markings({ kind }: { kind: CourtKind }) {
  if (kind === 'tenis') {
    return (
      <>
        <rect x="20" y="22" width="200" height="86" />
        <path d="M20 33h200M20 97h200M66 33v64M174 33v64M66 65h108" />
        <path className="net" d="M120 13v104" />
      </>
    );
  }
  if (kind === 'futevolei') {
    return (
      <>
        <rect x="24" y="20" width="192" height="90" />
        <path className="net" d="M120 11v108" />
      </>
    );
  }
  const area = kind === 'campo' ? { w: 34, h: 70 } : { w: 24, h: 56 };
  return (
    <>
      <rect x="14" y="12" width="212" height="106" />
      <path d="M120 12v106" />
      <circle cx="120" cy="65" r="18" />
      <path d="M14 55H7v20h7M226 55h7v20h-7" />
      {kind === 'futsal' ? (
        <path d="M14 33a32 32 0 0 1 0 64M226 33a32 32 0 0 0 0 64" />
      ) : (
        <>
          <rect x="14" y={65 - area.h / 2} width={area.w} height={area.h} />
          <rect x={226 - area.w} y={65 - area.h / 2} width={area.w} height={area.h} />
        </>
      )}
      {kind === 'campo' && <path d="M14 48h13v34H14M226 48h-13v34h13" />}
    </>
  );
}

/** Top view of the court with the suggested number of players, taken from a text like "7 contra 7". */
export function Pitch({ kind, players }: { kind: CourtKind; players: string }) {
  const grass = kind === 'society' || kind === 'campo';
  const team = kind === 'tenis' ? TENNIS_DOUBLES : (FORMATIONS[parseInt(players, 10)] ?? []);
  return (
    <svg className={`pitch ${kind}`} viewBox="0 0 240 130" aria-hidden="true">
      <rect className="surface" width="240" height="130" />
      {grass && [0, 60, 120, 180].map((x) => <rect key={x} className="stripe" x={x} width="30" height="130" />)}
      <g className="lines">
        <Markings kind={kind} />
      </g>
      {team.map(([x, y]) => (
        <g key={`${x}-${y}`} className="players">
          <circle cx={x} cy={y} r="4.200" />
          <circle className="away" cx={240 - x} cy={130 - y} r="4.200" />
        </g>
      ))}
    </svg>
  );
}
