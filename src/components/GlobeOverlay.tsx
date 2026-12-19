import { Sparkles, TreePine } from "lucide-react";

type GlobeOverlayProps = {
  open: boolean;
  onReturn: () => void;
};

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

/**
 * UI for the snow-globe scene. The return button mirrors the yard/cabin
 * pixel-art sign, and the hint is a torn-paper note like the letter.
 */
const GlobeOverlay = ({ open, onReturn }: GlobeOverlayProps) => {
  return (
    <div
      className={`pointer-events-none fixed inset-0 z-30 transition-opacity duration-500 ${
        open ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden={!open}
    >
      <button
        type="button"
        onClick={onReturn}
        disabled={!open}
        aria-label="Voltar ao quintal natalino"
        title="Voltar ao quintal"
        className={`group absolute z-20 flex -rotate-[1.5deg] items-center gap-2 rounded-[6px] border-2 border-[#c99a54] bg-[#24513c] px-3.5 py-2 text-[#fff0c9] shadow-[0_0_0_3px_#4a2a17,4px_5px_0_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:-rotate-[0.5deg] hover:bg-[#2d6049] active:translate-y-0.5 active:rotate-[-1.5deg] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c14e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05061c] ${
          open ? "pointer-events-auto" : "pointer-events-none"
        }`}
        style={{
          top: "max(0.75rem, env(safe-area-inset-top))",
          right: "max(0.75rem, env(safe-area-inset-right))",
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1.5 top-1.5 h-1 w-1 rounded-full bg-[#e8cd8d]/80 shadow-[0_0_0_1px_rgba(36,17,9,0.45)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 h-1 w-1 rounded-full bg-[#e8cd8d]/80 shadow-[0_0_0_1px_rgba(36,17,9,0.45)]"
        />
        <TreePine className="h-4 w-4 text-[#f2c14e]" strokeWidth={2.2} aria-hidden="true" />
        <span className="font-hand text-[22px] leading-none tracking-wide">Voltar</span>
      </button>

      <div
        className={`absolute inset-x-4 flex justify-center transition-all duration-500 ${
          open ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
        style={{ bottom: "max(1rem, calc(env(safe-area-inset-bottom) + 0.6rem))" }}
      >
        <div style={{ filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.45))" }}>
          <div
            className="flex items-center gap-2.5 px-5 py-2.5"
            style={{
              background: PAPER_BG,
              clipPath: DECKLE,
              transform: "rotate(-1deg)",
            }}
          >
            <Sparkles
              className="globe-hint-twinkle h-4 w-4 shrink-0 text-[#d9a441]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap font-hand text-[19px] leading-none text-[#3a2b24]">
              <span className="sm:hidden">Toque no globo para chacoalhar</span>
              <span className="hidden sm:inline">
                Toque no globo para chacoalhar a purpurina
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GlobeOverlay;
