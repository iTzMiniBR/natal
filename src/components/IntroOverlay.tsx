import { useEffect, useState } from "react";
import { Move, ZoomIn } from "lucide-react";
import { playSfx } from "@/christmas/sfx";

const PAPER_BG =
  "repeating-linear-gradient(0deg, rgba(140,100,60,0.04) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(140,100,60,0.03) 0 1px, transparent 1px 7px), #fdf5e4";

const frac = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Hand-torn paper edge matching the Christmas letter. */
const DECKLE = (() => {
  const pts: string[] = [];
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * 100;
    const y = 1.0 + 0.8 * frac(i + 1) + 0.4 * Math.sin(i * 1.9);
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * 100;
    const x = 99.2 - (0.7 * frac(i + 37) + 0.25 * Math.sin(i * 1.4));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = n; i >= 0; i--) {
    const x = (i / n) * 100;
    const y = 99.2 - (1.3 * frac(i + 71) + 0.5 * Math.sin(i * 2.3));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = n; i >= 0; i--) {
    const y = (i / n) * 100;
    const x = 0.8 + (0.7 * frac(i + 113) + 0.25 * Math.sin(i * 1.2));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  return `polygon(${pts.join(", ")})`;
})();

/** Tiny crisp pixel star used as a decorative accent. */
const PixelStar = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 7 7" className={className} shapeRendering="crispEdges" aria-hidden>
    <g fill="currentColor">
      <rect x="3" y="0" width="1" height="2" />
      <rect x="2" y="2" width="3" height="1" />
      <rect x="0" y="3" width="7" height="1" />
      <rect x="2" y="4" width="3" height="1" />
      <rect x="3" y="5" width="1" height="2" />
    </g>
  </svg>
);

const SHOW_MS = 9500;

/**
 * Intro splash shown once when the page loads: blurred full-screen scrim,
 * a pixel-font Christmas letter up top and gesture tutorial at bottom.
 * Click/tap or key dismisses it (also auto-hides after SHOW_MS).
 */
const IntroOverlay = () => {
  const [shown, setShown] = useState(true);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    const auto = window.setTimeout(() => setShown(false), SHOW_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") setShown(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(auto);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (shown) return;
    const t = window.setTimeout(() => setMounted(false), 750);
    return () => window.clearTimeout(t);
  }, [shown]);

  if (!mounted) return null;

  return (
    <div
      aria-hidden
      onClick={() => {
        playSfx("ui");
        setShown(false);
      }}
      className={`fixed inset-0 z-40 flex flex-col items-center justify-between overflow-hidden bg-[#05061c]/45 px-5 pb-6 pt-[8vh] backdrop-blur-[5px] transition-opacity duration-700 sm:px-8 sm:pb-9 sm:pt-[11vh] ${
        shown ? "pointer-events-auto cursor-pointer opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      {/* Pixel-font greeting on a taped Christmas letter */}
      <div className="intro-pop w-full max-w-[21rem] select-none sm:max-w-sm">
        <div className="intro-glow relative">
          <div
            aria-hidden
            className="absolute -top-2.5 left-1/2 z-10 h-5 w-20 -translate-x-1/2 -rotate-2 rounded-[2px] border border-[#d9a441]/70 bg-[#f2c14e]/85 shadow-[0_1px_2px_rgba(58,43,36,0.3)]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,255,255,0.35) 0 2px, transparent 2px 7px)",
            }}
          />

          <div
            className="relative rotate-[-1.5deg] overflow-hidden px-5 pb-5 pt-6 text-center text-[#3a2b24] sm:px-7 sm:pb-6 sm:pt-7"
            style={{ background: PAPER_BG, clipPath: DECKLE }}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-3 bottom-3 top-3 border border-dashed border-[#c9a56a]/55"
            />

            <div className="relative">
              <p className="flex items-center justify-center gap-1.5 font-pixel text-[8px] uppercase tracking-[0.18em] text-[#7a5a48] sm:text-[9px]">
                <PixelStar className="h-2 w-2 shrink-0 text-[#b23a2e]" />
                Um recado de Natal
                <PixelStar className="h-2 w-2 shrink-0 text-[#b23a2e]" />
              </p>

              <h1 className="mt-3 font-pixel text-[clamp(1.85rem,8.5vw,2.7rem)] leading-[1.15] text-[#b23a2e] [text-shadow:2px_2px_0_#f2c14e,4px_4px_0_#7a3b22]">
                Feliz
                <br />
                <span className="text-[#1f6f58] [text-shadow:2px_2px_0_#f2c14e,4px_4px_0_#4a2a17]">
                  Natal
                </span>
              </h1>

              <div aria-hidden className="my-3 flex items-center justify-center gap-2">
                <span className="h-px w-10 bg-[#d9a441]/50" />
                <PixelStar className="h-2.5 w-2.5 text-[#d9a441]" />
                <span className="h-px w-10 bg-[#d9a441]/50" />
              </div>

              <p className="mx-auto max-w-[18rem] font-pixel-body text-[15px] font-medium leading-[1.45] text-[#3a2b24] sm:text-[17px]">
                Um lugarzinho onde cada canto guarda um segredo.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Torn paper tutorial, like the letter */}
      <div className="intro-rise w-full max-w-md">
        <div style={{ filter: "drop-shadow(0 12px 22px rgba(0,0,0,0.5))" }}>
          <div
            className="relative overflow-hidden rotate-[-1deg] px-7 pb-5 pt-4 text-[#3a2b24]"
            style={{ background: PAPER_BG, clipPath: DECKLE }}
          >
            <svg
              viewBox="0 0 60 48"
              className="pointer-events-none absolute right-4 top-2 h-9 w-11"
              fill="none"
              stroke="#d9a441"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M14 6v10M9 11h10" />
              <path d="M38 18v8M34 22h8" />
              <path d="M42 40l4 4M46 40l-4 4" />
              <circle cx="23" cy="35" r="1.2" fill="#d9a441" stroke="none" />
            </svg>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pr-6 font-hand text-[19px] leading-none sm:text-[21px]">
              <span className="flex items-center gap-2">
                <Move className="h-4 w-4 shrink-0 text-[#2f6f73]" strokeWidth={2.2} />
                arraste para girar
              </span>
              <span className="text-[#7a5a48]/50">·</span>
              <span className="flex items-center gap-2">
                <ZoomIn className="h-4 w-4 shrink-0 text-[#2f6f73]" strokeWidth={2.2} />
                pinça pra dar zoom
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default IntroOverlay;
