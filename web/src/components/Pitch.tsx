import type { CourtKind } from '../api';

function Markings({ kind }: { kind: CourtKind }) {
  if (kind === 'beach-tenis' || kind === 'futevolei') {
    const inset = kind === 'beach-tenis' ? 28 : 18;
    return (
      <>
        <rect x="24" y={inset} width="192" height={130 - 2 * inset} />
        <path className="net" d={`M120 ${inset - 10}V${140 - inset}`} />
      </>
    );
  }
  const area = kind === 'campo' ? { w: 34, h: 70 } : { w: 24, h: 56 };
  return (
    <>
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
    </>
  );
}

/** Top view of the court. The surface is taller than the drawing to fill boxes of any height. */
export function Pitch({ kind }: { kind: CourtKind }) {
  const grass = kind === 'society' || kind === 'campo';
  return (
    <svg className={`pitch ${kind}`} viewBox="0 0 240 130" aria-hidden="true">
      <rect className="surface" y="-200" width="240" height="530" />
      {grass && [0, 60, 120, 180].map((x) => <rect key={x} className="stripe" x={x} y="-200" width="30" height="530" />)}
      <g className="lines">
        <Markings kind={kind} />
      </g>
    </svg>
  );
}
