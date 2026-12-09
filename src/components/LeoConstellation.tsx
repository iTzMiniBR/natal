interface Star {
  x: number;
  y: number;
  r: number;
  name: string;
  bright?: boolean;
}

/**
 * Real Leo, projected from RA/Dec (x grows west, y grows north). The sickle
 * ("backwards question mark") hangs on the right with Regulus at its foot, and
 * the body quadrangle sweeps left toward Denebola. Getting the proportions
 * right is what makes it read as Leo instead of a random zigzag.
 */
const STARS: Star[] = [
  { name: "Regulus", x: 228, y: 157, r: 3.2, bright: true }, // α   mag 1.36
  { name: "Eta", x: 230, y: 114, r: 1.6 }, // η   mag 3.48
  { name: "Algieba", x: 202, y: 87, r: 2.5, bright: true }, // γ   mag 2.08
  { name: "Adhafera", x: 211, y: 54, r: 1.6 }, // ζ   mag 3.43
  { name: "Rasalas", x: 261, y: 31, r: 1.5 }, // μ   mag 3.88
  { name: "Epsilon", x: 276, y: 51, r: 1.9 }, // ε   mag 2.98
  { name: "Zosma", x: 89, y: 80, r: 2.0 }, // δ   mag 2.56
  { name: "Chertan", x: 89, y: 126, r: 1.7 }, // θ   mag 3.33
  { name: "Denebola", x: 16, y: 134, r: 2.6, bright: true }, // β   mag 2.14
];

const LINES: [number, number][] = [
  [0, 1], // Regulus – η : sickle
  [1, 2], // η – Algieba
  [2, 3], // Algieba – Adhafera
  [3, 4], // Adhafera – Rasalas
  [4, 5], // Rasalas – ε
  [2, 6], // Algieba – Zosma : back
  [6, 7], // Zosma – Chertan : flank
  [7, 0], // Chertan – Regulus : belly
  [7, 8], // Chertan – Denebola : tail
  [8, 6], // Denebola – Zosma
];

// faint neighbours, so the figure sits inside a sky instead of a void
const DUST = [
  { x: 46, y: 42, r: 0.9 },
  { x: 120, y: 24, r: 1.1 },
  { x: 274, y: 116, r: 0.8 },
  { x: 244, y: 174, r: 0.9 },
  { x: 158, y: 148, r: 0.8 },
  { x: 24, y: 88, r: 1 },
  { x: 190, y: 170, r: 0.7 },
  { x: 66, y: 160, r: 0.8 },
  { x: 152, y: 62, r: 0.7 },
];

interface LeoConstellationProps {
  className?: string;
}

const LeoConstellation = ({ className }: LeoConstellationProps) => (
  <svg
    aria-label="Constelação de Leão"
    className={className}
    role="img"
    viewBox="0 0 300 185"
  >
    <defs>
      <radialGradient id="leo-halo">
        <stop offset="0%" stopColor="#eaf4ff" stopOpacity="0.7" />
        <stop offset="34%" stopColor="#bcd8ff" stopOpacity="0.26" />
        <stop offset="100%" stopColor="#9cc4ff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="leo-bright">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
        <stop offset="38%" stopColor="#dcecff" stopOpacity="0.5" />
        <stop offset="100%" stopColor="#a8ccff" stopOpacity="0" />
      </radialGradient>
    </defs>

    {DUST.map((d, i) => (
      <circle
        key={i}
        cx={d.x}
        cy={d.y}
        fill="#e6f2ff"
        opacity={0.4}
        r={d.r}
      />
    ))}

    <g stroke="rgba(206, 226, 255, 0.1)" strokeDasharray="3 7" strokeLinecap="round" strokeWidth="0.7">
      {LINES.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={STARS[a].x}
          x2={STARS[b].x}
          y1={STARS[a].y}
          y2={STARS[b].y}
        />
      ))}
    </g>

    {STARS.map((s) => (
      <g key={s.name}>
        <circle
          cx={s.x}
          cy={s.y}
          fill={s.bright ? "url(#leo-bright)" : "url(#leo-halo)"}
          r={s.bright ? s.r * 5.8 : s.r * 3.8}
        />
        <circle cx={s.x} cy={s.y} fill="#f8fcff" r={s.r * 0.64} />
        {s.bright && (
          <g stroke="rgba(240, 248, 255, 0.55)" strokeWidth="0.6">
            <line x1={s.x - s.r * 1.8} x2={s.x + s.r * 1.8} y1={s.y} y2={s.y} />
            <line x1={s.x} x2={s.x} y1={s.y - s.r * 1.8} y2={s.y + s.r * 1.8} />
          </g>
        )}
      </g>
    ))}
  </svg>
);

export default LeoConstellation;
