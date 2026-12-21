import { Check, Lock, ScrollText, Sparkles, X } from "lucide-react";
import { SECRETS, type SecretId } from "@/christmas/secrets";
import { playSfx } from "@/christmas/sfx";

type SecretsOverlayProps = {
  open: boolean;
  onClose: () => void;
  discovered: SecretId[];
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

/** Torn-paper card listing every secret and planet found around the diorama. */
const SecretsOverlay = ({ open, onClose, discovered }: SecretsOverlayProps) => {
  const found = new Set(discovered);
  const count = SECRETS.filter((secret) => found.has(secret.id)).length;

  if (!open) return null;

  const close = () => {
    playSfx("close");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#05061c]/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Segredos descobertos"
      onClick={close}
    >
      <div className="relative w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <section
          className="relative -rotate-[1.2deg]"
          style={{
            background: PAPER_BG,
            clipPath: DECKLE,
            filter: "drop-shadow(0 12px 22px rgba(0,0,0,0.5))",
          }}
        >
          <Tape className="-top-1 left-1/2 -translate-x-1/2 -rotate-2" />
          <div className="no-scrollbar max-h-[calc(100dvh-2.5rem)] overflow-y-auto overflow-x-hidden px-6 pb-6 pt-7">
            <div className="flex items-center justify-between gap-2 pr-11">
              <h2 className="flex items-center gap-2 font-hand text-[28px] leading-none text-[#8f2030]">
                <ScrollText className="h-6 w-6 text-[#8f2030]" strokeWidth={2} aria-hidden="true" />
                Segredos
              </h2>
              <span className="rounded-full border-2 border-[#4a2a17] bg-[#f2c14e] px-3 py-0.5 font-hand text-[20px] leading-tight text-[#3a2b24] shadow-[0_2px_0_rgba(0,0,0,0.25)]">
                {count}/{SECRETS.length}
              </span>
            </div>
            <p className="mt-1 font-hand text-[16px] leading-tight text-[#7a5a48]">
              {count === 0
                ? "Nenhum ainda. Explore o quintal!"
                : count === SECRETS.length
                  ? "Você descobriu tudo! Ou será que não... 🎄"
                  : "Continue explorando..."}
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {SECRETS.map((secret) => {
                const isFound = found.has(secret.id);
                return (
                  <li
                    key={secret.id}
                    className={`flex items-center gap-2 rounded-[5px] border px-2.5 py-1.5 text-[15px] leading-snug ${
                      isFound
                        ? "border-[#2f6f73]/40 bg-[#2f6f73]/10 text-[#2a2320]"
                        : "border-[#c9b48f]/50 border-dashed text-[#9b8468]"
                    }`}
                  >
                    {isFound ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-[#1f7238]"
                        strokeWidth={3}
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="h-3.5 w-3.5 shrink-0 text-[#b39a78]"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                    )}
                    <span className={isFound ? "font-hand text-[17px]" : "font-hand text-[16px]"}>
                      {isFound ? secret.label : "??? (segredo escondido)"}
                    </span>
                  </li>
                );
              })}
            </ul>

            <p className="mt-3 flex items-start gap-1.5 border-t border-dashed border-[#c9b48f]/70 pt-2.5 font-hand text-[16px] leading-tight text-[#7a5a48]">
              <Sparkles
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d9a441]"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>
                Ainda há segredos ocultos por aí... alguns só se revelam
                a quem olha com calma. :D
              </span>
            </p>
          </div>
        </section>

        <button
          type="button"
          onClick={close}
          aria-label="Fechar segredos"
          title="Fechar"
          className="absolute -right-2 -top-2 z-10 flex h-11 w-11 -rotate-[3deg] items-center justify-center rounded-[6px] border-2 border-[#c99a54] bg-[#24513c] text-[#fff0c9] shadow-[0_0_0_3px_#4a2a17,3px_4px_0_rgba(0,0,0,0.35)] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#2d6049] active:translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c14e]"
        >
          <X className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default SecretsOverlay;
