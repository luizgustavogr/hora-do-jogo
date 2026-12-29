import { BRAND } from '../brand';

// A simple camera: x in metres from the centre of the goal, z in metres away from the viewer.
const HORIZON = 200;
const FOCAL = 600;
const EYE_HEIGHT = 3;
const GOAL_LINE = 17;
const point = (x: number, z: number, height = 0) =>
  `${(860 + (FOCAL * x) / z).toFixed(1)} ${(HORIZON + (FOCAL * (EYE_HEIGHT - height)) / z).toFixed(1)}`;
const box = (halfWidth: number, depth: number) =>
  `M${point(-halfWidth, GOAL_LINE)}L${point(-halfWidth, GOAL_LINE - depth)}L${point(halfWidth, GOAL_LINE - depth)}L${point(halfWidth, GOAL_LINE)}`;

const groundY = (z: number) => HORIZON + (FOCAL * EYE_HEIGHT) / z;
const STRIPES = [40, 27, 20, 15.5, 12.4, 10, 8, 6.4, 5];

const GOAL = { half: 2.75, height: 2.3 };
const NET = Array.from({ length: 11 }, (_, i) => -GOAL.half + (i * 2 * GOAL.half) / 10);

function Floodlight({ x, top, className }: { x: number; top: number; className?: string }) {
  return (
    <g className={className}>
      <path className="beam" d={`M${x - 24} ${top + 18}L${x - 260} 520H${x + 220}L${x + 24} ${top + 18}Z`} />
      <path className="pole" d={`M${x} ${top + 20}V262`} />
      <rect className="lamp-box" x={x - 30} y={top} width="60" height="22" rx="3" />
      {[-20, -7, 7, 20].map((dx) => (
        <circle key={dx} className="lamp" cx={x + dx} cy={top + 11} r="5" />
      ))}
    </g>
  );
}

export function Hero() {
  return (
    <section className="hero">
      <svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#08291c" />
            <stop offset="1" stopColor="#176b43" />
          </linearGradient>
        </defs>
        <rect width="1200" height="270" fill="url(#sky)" />
        <path
          className="trees"
          d="M0 262V196q36-34 78-8 34-40 84-10 44-30 88 4 40-24 76 6 46-36 96-4 34-22 70 4 48-34 96 0 40-28 86 2 44-30 90 0 42-26 80 6 48-38 98-4 38-24 76 4 44-28 92 2 30-18 90 0V262Z"
        />
        <rect className="grass" y="240" width="1200" height="280" />
        {STRIPES.map((z, i) =>
          i % 2 ? null : (
            <rect
              key={z}
              className="grass-light"
              y={groundY(z)}
              width="1200"
              height={groundY(STRIPES[i + 1] ?? 4) - groundY(z)}
            />
          ),
        )}
        <Floodlight x={640} top={96} className="left-light" />
        <Floodlight x={1090} top={84} />
        <g className="chalk">
          <path d={`M${point(-8, GOAL_LINE)}L${point(24, GOAL_LINE)}`} />
          <path d={box(5, 6.5)} />
          <path d={box(3.4, 2.6)} />
          <ellipse cx="860" cy={groundY(12.4)} rx="5" ry="2" />
        </g>
        <g className="net">
          {NET.map((x) => (
            <path key={x} d={`M${point(x, GOAL_LINE + 1.2)}L${point(x, GOAL_LINE + 1.2, GOAL.height)}`} />
          ))}
          {[0.5, 1, 1.5, 2].map((h) => (
            <path key={h} d={`M${point(-GOAL.half, GOAL_LINE + 1.2, h)}L${point(GOAL.half, GOAL_LINE + 1.2, h)}`} />
          ))}
        </g>
        <path
          className="goal"
          d={`M${point(-GOAL.half, GOAL_LINE)}L${point(-GOAL.half, GOAL_LINE, GOAL.height)}L${point(GOAL.half, GOAL_LINE, GOAL.height)}L${point(GOAL.half, GOAL_LINE)}`}
        />
        <g transform="translate(790 438)">
          <ellipse className="shadow" cx="10" cy="38" rx="50" ry="10" />
          <circle className="ball" r="38" />
          <path className="ball-shade" d="M-33 19A38 38 0 0 0 38 0 44 44 0 0 1-33 19Z" />
          <path className="patch" d="M0-15 14-4 9 13H-9L-14-4Z" />
          <path
            className="patch"
            d="M-9-37 0-31 9-37A38 38 0 0 0-9-37ZM36-13 28-6 32 6 38 3A38 38 0 0 0 36-13ZM-36-13-28-6-32 6-38 3A38 38 0 0 1-36-13ZM21 32 16 24 24 17 31 22A38 38 0 0 1 21 32ZM-21 32-16 24-24 17-31 22A38 38 0 0 0-21 32Z"
          />
          <path className="seam" d="M0-15V-31M14-4 28-6M9 13 16 24M-9 13-16 24M-14-4-28-6" />
        </g>
      </svg>
      <div className="container">
        <h1>Junte o time. A quadra a gente segura.</h1>
        <p>Escolha o horário e pague com Pix. O {BRAND} guarda a quadra no seu nome enquanto o pagamento cai.</p>
        <a className="button light" href="#quadras">
          Escolher quadra
        </a>
      </div>
    </section>
  );
}
