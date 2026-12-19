import { Star, TreePine } from "lucide-react";
import { LEO_STAR_BY_ID } from "@/christmas/leoData";

const PAPER_BG =
  "repeating-linear-gradient(0deg, rgba(140,100,60,0.04) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(140,100,60,0.03) 0 1px, transparent 1px 7px), #fdf5e4";

const frac = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Deterministic hand-torn paper edge, same feel as the Christmas letter. */
const DECKLE = (() => {
  const pts: string[] = [];
  const n = 13;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * 100;
    const y = 1.1 + 0.9 * frac(i + 5) + 0.45 * Math.sin(i * 1.9);
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * 100;
    const x = 99.2 - (0.7 * frac(i + 41) + 0.25 * Math.sin(i * 1.4));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = n; i >= 0; i--) {
    const x = (i / n) * 100;
    const y = 98.9 - (1.2 * frac(i + 73) + 0.5 * Math.sin(i * 2.3));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  for (let i = n; i >= 0; i--) {
    const y = (i / n) * 100;
    const x = 0.9 + (0.7 * frac(i + 117) + 0.3 * Math.sin(i * 1.2));
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  return `polygon(${pts.join(", ")})`;
})();

const NoteSparkles = () => (
  <svg
    viewBox="0 0 60 48"
    className="pointer-events-none absolute right-4 top-3 h-9 w-11"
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
);

const NoteHeart = () => (
  <svg
    viewBox="0 0 24 22"
    className="ml-auto mt-1 h-5 w-5"
    fill="none"
    stroke="#c0392f"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path
      d="M12 19.5C5 14.5 2.5 11 4 7.5C5.5 4.5 9.5 4.3 12 7.6C14.5 4.3 18.5 4.5 20 7.5C21.5 11 19 14.5 12 19.5Z"
      fill="#c0392f"
      fillOpacity="0.16"
    />
  </svg>
);

type LeoOverlayProps = {
  open: boolean;
  starId: string | null;
  onReturn: () => void;
};

/**
 * Quiet sky UI for the Leo constellation: a small tarot-like note that
 * reveals each star's quality, plus a round celestial button to fly home.
 */
const LeoOverlay = ({ open, starId, onReturn }: LeoOverlayProps) => {
  const star = starId ? LEO_STAR_BY_ID[starId] : undefined;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-30 transition-opacity duration-500 ${
        open ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden={!open}
    >
      {/* Header: hand-written sky label, no glass box */}
      <div className="absolute left-1/2 top-3 -translate-x-1/2 -rotate-[2.5deg] text-center sm:top-5">
        <p
          className="font-hand text-[19px] leading-none text-[#dbe4ff]/90"
          style={{ textShadow: "0 2px 10px rgba(3,4,20,0.9)" }}
        >
          A Constelação de
        </p>
        <div className="mt-0.5 flex items-center justify-center gap-2">
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 text-[#ffe89b]"
            fill="currentColor"
            aria-hidden
          >
            <path d="M12 1.5l1.9 7.1 7.6 1.4-7.4 2.4L12 22l-2.1-9.6L2.5 10l7.6-1.4L12 1.5z" />
          </svg>
          <h1
            className="font-hand text-[38px] leading-[0.9] text-[#fff3bf]"
            style={{ textShadow: "0 3px 14px rgba(3,4,20,0.9)" }}
          >
            Leão
          </h1>
          <svg
            viewBox="0 0 24 24"
            className="h-3 w-3 rotate-12 text-[#ffe89b]"
            fill="currentColor"
            aria-hidden
          >
            <path d="M12 1.5l1.9 7.1 7.6 1.4-7.4 2.4L12 22l-2.1-9.6L2.5 10l7.6-1.4L12 1.5z" />
          </svg>
        </div>
        <svg
          viewBox="0 0 120 10"
          className="mx-auto -mt-0.5 h-2.5 w-28 text-[#ffe89b]/70"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M4 6c14-4 24 1 38 0s22-4 36-1 20 2 38-1" />
        </svg>
      </div>

      {/* Return sticker: yellow label like the envelope one */}
      <button
        type="button"
        onClick={onReturn}
        disabled={!open}
        aria-label="Voltar para a árvore de Natal"
        title="Voltar para a árvore"
        className={`absolute right-3 top-4 flex rotate-[2deg] items-center gap-1.5 rounded-[7px] bg-[#f2c14e] px-3 py-1.5 text-[#2c4a3b] shadow-[0_6px_16px_rgba(0,0,0,0.45)] ring-[2.5px] ring-[#fdf8ec] transition-all duration-300 hover:-translate-y-0.5 hover:rotate-[0.5deg] hover:bg-[#f7cf6a] focus-visible:outline-none focus-visible:ring-[#86e3e0] active:scale-95 disabled:cursor-default sm:right-5 sm:top-5 ${
          open ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <TreePine className="h-4 w-4" strokeWidth={2.2} aria-hidden />
        <span className="font-hand text-[21px] leading-none">voltar</span>
      </button>

      {/* Star note / hint */}
      <div className="absolute inset-x-4 bottom-5 flex justify-center sm:inset-x-auto sm:bottom-6 sm:left-6 sm:justify-start">
        {star ? (
          <div
            key={star.id}
            className="leo-card-in w-full max-w-[23rem]"
            style={{ filter: "drop-shadow(0 14px 24px rgba(0,0,0,0.5))" }}
          >
            <article
              className="relative overflow-hidden px-6 pb-5 pt-4"
              style={{
                background: PAPER_BG,
                clipPath: DECKLE,
                transform: "rotate(-1.2deg)",
              }}
            >
              <NoteSparkles />
              <p className="pr-10 font-hand text-[27px] leading-none">
                <span className="text-[#b23a2e]">{star.name}</span>
                <span className="text-[#7a5a48]"> — </span>
                <span className="text-[#2f6f73]">{star.quality}</span>
              </p>
              <p className="mt-2 font-hand text-[21px] leading-[1.15] text-[#3a2b24]">
                “{star.quote}”
              </p>
              <NoteHeart />
            </article>
          </div>
        ) : (
          <div
            key="hint"
            className="leo-card-in"
            style={{ filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.45))" }}
          >
            <div
              className="flex items-center gap-2.5 px-5 py-2.5"
              style={{
                background: PAPER_BG,
                clipPath: DECKLE,
                transform: "rotate(-1deg)",
              }}
            >
              <Star className="leo-hint-twinkle h-4 w-4 shrink-0 fill-[#d9a441] text-[#d9a441]" aria-hidden />
              <span className="font-hand text-[19px] leading-none text-[#3a2b24]">
                Toque em uma estrela para revelar sua qualidade.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LeoOverlay;
