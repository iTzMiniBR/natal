import "@fontsource/press-start-2p/latin-400.css";
import { memo, type CSSProperties } from "react";

type ArcGreetingProps = {
  text: string;
  className?: string;
  style?: CSSProperties;
  /** horizontal advance between letters, in em */
  tracking?: number;
  /** how far the middle of the word rises above its ends, in em */
  bow?: number;
  /** how many lights hang on the garland above the letters */
  lights?: number;
};

const LIGHT_COLORS = ["#ffd479", "#ff8b93", "#9fd4ff", "#a8f5c8"];

/**
 * Writes a word letter by letter along an arc, with the letters rotated to sit
 * perpendicular to the curve, and hangs a string of blinking lights above it.
 * All geometry is expressed in `em`, so the whole thing scales with font-size.
 */
const ArcGreeting = ({
  text,
  className = "",
  style,
  tracking = 1.12,
  bow = 0.46,
  lights = 25,
}: ArcGreetingProps) => {
  const chars = Array.from(text);
  const n = chars.length;
  const span = (n - 1) * tracking;
  const half = span / 2;

  const tOf = (i: number) => (n === 1 ? 0 : (i / (n - 1)) * 2 - 1);
  const yOf = (t: number) => -bow * (1 - t * t);
  const degOf = (t: number) => (Math.atan2(2 * bow * t, half) * 180) / Math.PI;

  const HALF_LINE = 0.74;
  const GARLAND_ROOM = 0.94;
  const minY = Math.min(-bow, 0);
  const maxY = Math.max(-bow, 0);

  const width = span + 2;
  const height = maxY - minY + HALF_LINE * 2 + GARLAND_ROOM;
  const letterTop = GARLAND_ROOM + HALF_LINE - minY;
  const garlandTop = letterTop - HALF_LINE - 0.26;

  const lightStep = lights > 1 ? 2.14 / (lights - 1) : 0;

  return (
    <span
      role="img"
      aria-label={text}
      className={`relative inline-block select-none font-pixel ${className}`}
      style={{ width: `${width}em`, height: `${height}em`, ...style }}
    >
      {/* warm haze behind the words so the letters sit in light, not on black */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(64% 62% at 50% 44%, rgba(255, 208, 132, 0.16) 0%, rgba(132, 186, 255, 0.1) 52%, rgba(4, 7, 15, 0) 74%)",
        }}
      />

      {/* garland: a string of lights following the same curve as the letters */}
      {Array.from({ length: lights }, (_, i) => {
        const t = -1.07 + i * lightStep;
        const end = i === 0 || i === lights - 1;
        const glyph = end ? "❄" : i % 3 === 0 ? "✧" : "•";
        return (
          <span
            key={`light-${i}`}
            aria-hidden
            className="animate-fairy absolute left-1/2 leading-none"
            style={{
              top: `${garlandTop + yOf(t)}em`,
              transform: `translate(calc(-50% + ${(t * half).toFixed(2)}em), -50%)`,
              fontSize: end ? "0.6em" : i % 3 === 0 ? "0.52em" : "0.4em",
              color: LIGHT_COLORS[i % LIGHT_COLORS.length],
              textShadow: `0 0 6px ${LIGHT_COLORS[i % LIGHT_COLORS.length]}, 0 0 14px ${
                LIGHT_COLORS[i % LIGHT_COLORS.length]
              }`,
              animationDelay: `${(i * 0.16).toFixed(2)}s`,
            }}
          >
            {glyph}
          </span>
        );
      })}

      {chars.map((ch, i) => {
        const t = tOf(i);
        if (ch === " ") {
          // the gap between the two words carries a little frozen ornament
          return (
            <span
              key={`gap-${i}`}
              aria-hidden
              className="animate-twinkle absolute left-1/2 leading-none"
              style={{
                top: `${letterTop + yOf(t) + 0.04}em`,
                transform: `translate(calc(-50% + ${(t * half).toFixed(2)}em), -50%)`,
                fontSize: "0.46em",
                color: "#ffd479",
                textShadow: "0 0 8px rgba(255, 212, 121, 0.9), 0 0 18px rgba(255, 170, 60, 0.5)",
              }}
            >
              ❄
            </span>
          );
        }
        const capital = /[A-ZÀ-Ý]/.test(ch);
        return (
          <span
            key={`letter-${i}`}
            aria-hidden
            className="absolute left-1/2 whitespace-pre leading-none will-change-transform"
            style={{
              top: `${letterTop + yOf(t)}em`,
              transform: `translate(calc(-50% + ${(t * half).toFixed(2)}em), -50%) rotate(${degOf(
                t,
              ).toFixed(2)}deg)`,
              color: capital ? "#ffd479" : "#f4faff",
              // crisp one-pixel outline all around plus a soft bloom: keeps the
              // blocky edges readable against the snow instead of blurring them
              textShadow: capital
                ? "1px 1px 0 rgba(4,8,16,0.95), -1px 1px 0 rgba(4,8,16,0.95), 1px -1px 0 rgba(4,8,16,0.95), -1px -1px 0 rgba(4,8,16,0.95), 0 0 18px rgba(255,186,84,0.7)"
                : "1px 1px 0 rgba(4,8,16,0.95), -1px 1px 0 rgba(4,8,16,0.95), 1px -1px 0 rgba(4,8,16,0.95), -1px -1px 0 rgba(4,8,16,0.95), 0 0 16px rgba(140,195,255,0.6)",
            }}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
};

// memoized: this holds two dozen positioned spans that never change
export default memo(ArcGreeting);
