import { useEffect, useRef } from "react";
import { Star } from "lucide-react";
import { playSfx } from "@/christmas/sfx";

export type SkyNoteKind = "wish";

type SkyNoteOverlayProps = {
  kind: SkyNoteKind | null;
  onClose: () => void;
};

const PAPER_BG =
  "repeating-linear-gradient(0deg, rgba(140,100,60,0.04) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(140,100,60,0.03) 0 1px, transparent 1px 7px), #fdf5e4";

const frac = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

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

const Tape = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none absolute h-5 w-14 opacity-80 ${className ?? ""}`}
    style={{
      background: "repeating-linear-gradient(45deg, #f2c14e 0 5px, #ffe89b 5px 10px)",
      boxShadow: "0 1px 2px rgba(0,0,0,0.25)",
    }}
  />
);

/** Paper note shown when a shooting star is caught. */
const SkyNoteOverlay = ({ kind, onClose }: SkyNoteOverlayProps) => {
  const backdropPointerDown = useRef(false);

  useEffect(() => {
    backdropPointerDown.current = false;
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        playSfx("letterClose");
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kind, onClose]);

  if (!kind) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fiz um pedido"
      onPointerDown={(event) => {
        backdropPointerDown.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => {
        backdropPointerDown.current = false;
      }}
      onPointerUp={(event) => {
        if (event.target !== event.currentTarget) {
          backdropPointerDown.current = false;
        }
      }}
      onClick={(event) => {
        const shouldClose =
          backdropPointerDown.current && event.target === event.currentTarget;
        backdropPointerDown.current = false;
        if (!shouldClose) return;
        playSfx("letterClose");
        onClose();
      }}
      className="fixed inset-0 z-40 flex select-none items-center justify-center overflow-x-hidden bg-[#05061c]/65 p-4 backdrop-blur-[3px]"
    >
      <div
        className="relative w-full max-w-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <section
          className="relative rotate-[-0.8deg] px-6 pb-6 pt-7"
          style={{
            background: PAPER_BG,
            clipPath: DECKLE,
            filter: "drop-shadow(0 14px 26px rgba(0,0,0,0.55))",
          }}
        >
          <Tape className="-top-1 left-1/2 -translate-x-1/2 rotate-2" />
          <div className="flex items-center gap-2">
            <Star
              className="globe-hint-twinkle h-6 w-6 fill-[#e0a83a] text-[#d9a441]"
              aria-hidden="true"
            />
            <h2 className="font-hand text-[30px] leading-none text-[#b23a2e]">
              Faça um desejo!
            </h2>
          </div>

          <p className="mt-3 font-hand text-[22px] leading-[1.15] text-[#3a2b24]">
           Dizem que estrelas cadentes podem realizar qualquer desejo. não esqueça de fechar os olhos e fazer o seu. Vai que o universo resolve te surpreender. :D
          </p>
        </section>
      </div>
    </div>
  );
};

export default SkyNoteOverlay;
