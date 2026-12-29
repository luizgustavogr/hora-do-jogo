import type { CourtKind } from '../api';

/** Top view of the court, in the proportions and surface colour of each kind. */
export function Pitch({ kind }: { kind: CourtKind }) {
  const area = kind === 'campo' ? { w: 34, h: 70 } : { w: 24, h: 56 };
  return (
    <svg className={`pitch ${kind}`} viewBox="0 0 240 130" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect className="surface" width="240" height="130" />
      {kind !== 'futsal' &&
        [0, 60, 120, 180].map((x) => <rect key={x} className="stripe" x={x} width="30" height="130" />)}
      <g className="lines">
        <rect x="14" y="12" width="212" height="106" />
        <path d="M120 12v106" />
        <circle cx="120" cy="65" r="18" />
        {kind === 'futsal' ? (
          <path d="M14 33a32 32 0 0 1 0 64M226 33a32 32 0 0 0 0 64" />
        ) : (
          <>
            <rect x="14" y={65 - area.h / 2} width={area.w} height={area.h} />
            <rect x={226 - area.w} y={65 - area.h / 2} width={area.w} height={area.h} />
          </>
        )}
        {kind === 'campo' && <path d="M14 48h13v34H14M226 48h-13v34h13" />}
      </g>
    </svg>
  );
}
