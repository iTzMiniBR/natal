import { useEffect, useState } from "react";
import { Snowflake, TreePine } from "lucide-react";
import { playSfx } from "@/christmas/sfx";

export type LetterAuthor = "natal" | "olaf" | "cabin" | "tree";

type LetterOverlayProps = {
  open: boolean;
  onClose: () => void;
  /** Skip the envelope stage and reveal the handwritten letter right away. */
  startOpened?: boolean;
  /** Whose handwriting is on the sheet. */
  from?: LetterAuthor;
};

const STRIPE_BG =
  "repeating-linear-gradient(-45deg, #c8323c 0 10px, #fbf3e1 10px 20px, #2f5da8 20px 30px, #fbf3e1 30px 40px)";

const frac = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Deterministic hand-torn paper edge (percent-based polygon). */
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

const PAPER_BG =
  "repeating-linear-gradient(0deg, rgba(140,100,60,0.04) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(140,100,60,0.03) 0 1px, transparent 1px 7px), #fdf5e4";

const HeartDoodle = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 22"
    className={className}
    fill="none"
    stroke="#c0392f"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path
      d="M12 19.5C5 14.5 2.5 11 4 7.5C5.5 4.5 9.5 4.3 12 7.6C14.5 4.3 18.5 4.5 20 7.5C21.5 11 19 14.5 12 19.5Z"
      fill="#c0392f"
      fillOpacity="0.16"
    />
  </svg>
);

const Sparkles = () => (
  <svg
    viewBox="0 0 60 48"
    className="pointer-events-none absolute right-5 top-4 h-10 w-12"
    fill="none"
    stroke="#d9a441"
    strokeWidth="1.5"
    strokeLinecap="round"
  >
    <path d="M14 6v10M9 11h10" />
    <path d="M38 18v8M34 22h8" />
    <path d="M42 40l4 4M46 40l-4 4" />
    <circle cx="23" cy="35" r="1.2" fill="#d9a441" stroke="none" />
  </svg>
);

const Holly = () => (
  <svg
    viewBox="0 0 72 52"
    className="pointer-events-none absolute bottom-5 left-5 h-9 w-12"
    fill="none"
    stroke="#3f7a4e"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M8 44C14 30 24 20 38 14" />
    <path d="M18 34c-6-4-8-10-6-14 5 1 9 5 10 12" fill="#3f7a4e" fillOpacity="0.14" />
    <path d="M24 26c2-7 7-12 12-13-1 6-5 11-11 15" fill="#3f7a4e" fillOpacity="0.14" />
    <circle cx="35" cy="22" r="3.4" fill="#c0392f" stroke="#8f2030" />
    <circle cx="28" cy="17" r="2.8" fill="#c0392f" stroke="#8f2030" />
  </svg>
);

const Postmark = () => (
  <svg
    viewBox="0 0 200 120"
    className="pointer-events-none absolute left-[27%] top-[16%] z-30 w-[46%] rotate-[-9deg] opacity-60"
    aria-hidden="true"
  >
    <g fill="none" stroke="#33518a" strokeLinecap="round">
      <circle cx="54" cy="60" r="44" strokeWidth="3.4" />
      <circle cx="54" cy="60" r="34" strokeWidth="1.6" />
      <path id="pm-arc" d="M18 60a36 36 0 1 1 72 0" stroke="none" />
      <path d="M102 44c9-6 16-6 25 0s16 6 25 0 16-6 25 0" strokeWidth="2.4" />
      <path d="M102 60c9-6 16-6 25 0s16 6 25 0 16-6 25 0" strokeWidth="2.4" />
      <path d="M102 76c9-6 16-6 25 0s16 6 25 0 16-6 25 0" strokeWidth="2.4" />
    </g>
    <text
      fill="#33518a"
      fontSize="9.5"
      fontWeight="700"
      letterSpacing="1.1"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
    >
      <textPath href="#pm-arc" startOffset="8%">
        POLO NORTE · 25 DEZ
      </textPath>
    </text>
    <text
      x="54"
      y="66"
      textAnchor="middle"
      fill="#33518a"
      fontSize="14"
      fontWeight="800"
      letterSpacing="1.6"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
    >
      NATAL
    </text>
  </svg>
);

const PostageStamp = () => (
  <div className="absolute right-[7%] top-[7%] z-30 w-[19%] rotate-[5deg] bg-[#fdf8ec] p-[3px] shadow-[0_4px_10px_rgba(0,0,0,0.28)]">
    <div className="border-[3px] border-[#c8323c] bg-[#c8323c] px-1 pb-1.5 pt-1.5 text-center">
      <TreePine
        className="mx-auto h-8 w-8 text-[#fff3d6] sm:h-11 sm:w-11"
        strokeWidth={2.2}
      />
      <p className="mt-0.5 text-[6px] font-bold tracking-[0.18em] text-[#fff3d6] sm:text-[8px]">
        NATAL 25·12
      </p>
    </div>
  </div>
);

/** Postage-stamp style airmail envelope covered in travel stickers. */
const StickerEnvelope = () => (
  <div
    className="relative aspect-[10/6.8] w-full"
    style={{ filter: "drop-shadow(0 26px 38px rgba(0,0,0,0.55))" }}
  >
    {/* airmail shell */}
    <div className="absolute inset-0 rounded-[10px] p-[9px]" style={{ background: STRIPE_BG }}>
      <div className="relative h-full w-full overflow-hidden rounded-[4px] bg-[#f6eedd]" />
    </div>

    {/* front flaps + closed flap */}
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[10px] p-[9px]">
      <svg viewBox="0 0 400 280" preserveAspectRatio="none" className="h-full w-full">
        <path d="M0 0 L200 150 L0 280 Z" fill="#fdf8ec" stroke="#ded6c3" strokeWidth="3" />
        <path d="M400 0 L200 150 L400 280 Z" fill="#fdf8ec" stroke="#ded6c3" strokeWidth="3" />
        <path d="M0 280 L200 150 L400 280 Z" fill="#faf3e3" stroke="#ded6c3" strokeWidth="3" />
        <path d="M0 0 L200 150 L400 0 Z" fill="#fbf4e4" stroke="#ded6c3" strokeWidth="3" />
      </svg>
    </div>

    <Postmark />
    <PostageStamp />

    {/* round teal sticker */}
    <div className="absolute bottom-[8%] left-[8%] z-30 flex aspect-square h-[19%] rotate-[-8deg] items-center justify-center rounded-full bg-[#2f8f9d] shadow-[0_4px_10px_rgba(0,0,0,0.28)] ring-[3px] ring-[#fdf8ec]">
      <div className="absolute inset-[9%] rounded-full border-[2px] border-dashed border-white/75" />
      <Snowflake className="h-[52%] w-[52%] text-white" strokeWidth={2.2} />
    </div>

    {/* yellow label sticker */}
    <div className="absolute bottom-[10%] right-[8%] z-30 rotate-[4deg] rounded-[7px] bg-[#f2c14e] px-3 py-1.5 shadow-[0_4px_10px_rgba(0,0,0,0.26)] ring-[3px] ring-[#fdf8ec]">
      <p className="font-hand text-[18px] leading-none text-[#2c4a3b] sm:text-[23px]">
        rumo ao Natal
      </p>
    </div>
  </div>
);

/** Handwritten torn-edge sheet shown after the envelope is opened. */
const LetterPaper = ({ from = "natal" }: { from?: LetterAuthor }) => (
  <div
    className="relative overflow-hidden px-7 pb-11 pt-9 sm:px-10 sm:pb-12 sm:pt-10"
    style={{ background: PAPER_BG, clipPath: DECKLE }}
  >
    <Sparkles />
    <Holly />
    {from === "cabin" ? (
      <>
        <p className="font-hand text-[28px] leading-none text-[#b23a2e] sm:text-[32px]">
          Psiu...
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
          A força, às vezes, é uma desilusão. A vida pode colocar tantas coisas no nosso caminho que acabamos sentindo que precisamos ser fortes o tempo todo. Existe algo muito bonito em poder confiar em alguém a ponto de não ter medo de chorar ao seu lado.
          Nunca deixe que o mundo faça você acreditar que sentir demais é uma fraqueza. Se emocionar com pequenas coisas, chorar de alegria, de tristeza ou simplesmente porque algo tocou seu coração… tudo isso faz parte de quem você é. E existe uma beleza enorme nisso.
          Não perca essa sensibilidade tentando ser forte o tempo inteiro. Ela também é uma das partes mais bonitas de você.
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
         
        </p>
        <div className="mt-3 flex items-end justify-end gap-2 pr-2">
          <span className="font-hand text-[21px] text-[#7a5a48]">
           
          </span>
          
        </div>
      </>
    ) : from === "olaf" ? (
      <>
        <p className="font-hand text-[28px] leading-none text-[#b23a2e] sm:text-[32px]">
          Brega...!
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
          Nunca tenha medo de ser diferente em um mundo onde todo mundo parece querer ser igual. Seja brega, seja intensa, seja você mesma. Não tenha vergonha de gostar das coisas que gosta, de demonstrar o que sente ou de seguir seu próprio caminho, mesmo que pareça estar indo contra a correnteza. No fim das contas, o mundo já tem cópias demais. Seja alguém de verdade, do seu jeitinho.
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
          :D
        </p>
        <div className="mt-3 flex items-end justify-end gap-2 pr-2">
        </div>
      </>
    ) : from === "tree" ? (
      <>
        <p className="font-hand text-[28px] leading-none text-[#b23a2e] sm:text-[32px]">
          Novos horizontes,
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
Que seus dias sejam cheios de luz, risadas bobas e pessoas que façam seu coração se sentir em casa. E, quando a noite parecer grande demais, olhe para cima e lembre-se de que, por mais longe que você esteja, sempre haverá alguém torcendo por você.
        </p>
        <div className="mt-3 flex items-end justify-end gap-2 pr-2">
          <span className="font-hand text-[21px] text-[#7a5a48]">
           
          </span>

        </div>
      </>
    ) : (
      <>
        <p className="font-hand text-[28px] leading-none text-[#b23a2e] sm:text-[32px]">
          Olá 😄👍,
        </p>
        <p className="mt-1.5 font-hand text-[23px] leading-[1.1] text-[#3a2b24] sm:text-[27px]">
          Bom Dia/Tarde ou Noite!, Vim lhe desejar um Feliz Natal e um próspero Ano Novo! Que suas futuras aventuras sejam repletas de alegria, conquistas e prosperidade. E lembre-se: nunca deixe de sorrir ao longo do caminho, pois são os pequenos momentos que tornam a jornada especial.
        </p>
        <div className="mt-3 flex items-end justify-end gap-2 pr-2">
          <span className="font-hand text-[21px] text-[#7a5a48]">com carinho, Eu</span>
          <HeartDoodle className="h-8 w-5" />
        </div>
      </>
    )}
  </div>
);

/**
 * Sticker-covered envelope sits centered; clicking it makes it vanish and
 * reveals the handwritten letter.
 */
const LetterOverlay = ({
  open,
  onClose,
  startOpened = false,
  from = "natal",
}: LetterOverlayProps) => {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (!open) {
      setShown(false);
      setOpened(false);
      // A drag over the handwriting can select it by accident, and a leftover
      // selection keeps the page in "text" mode — the scene then ignores the
      // next drags. Drop it as soon as the letter closes.
      const dropSelection = () => window.getSelection()?.removeAllRanges();
      dropSelection();
      const timer = window.setTimeout(() => {
        dropSelection();
        setMounted(false);
      }, 480);
      return () => window.clearTimeout(timer);
    }
    setMounted(true);
    setShown(false);
    setOpened(startOpened);
    const t1 = window.setTimeout(() => setShown(true), 30);
    return () => window.clearTimeout(t1);
  }, [open, startOpened]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        playSfx("letterClose");
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Carta de Natal"
      onClick={() => {
        playSfx("letterClose");
        onClose();
      }}
      className={`fixed inset-0 z-50 select-none overflow-hidden bg-[#05061c]/70 backdrop-blur-[2px] transition-opacity duration-500 [-webkit-touch-callout:none] ${
        shown ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      {/* ---- Envelope stage ---- */}
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center px-4 transition-opacity duration-300 ${
          opened ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            playSfx("mail");
            setOpened(true);
          }}
          aria-label="Abrir carta"
          className={`group relative w-[min(86vw,440px)] cursor-pointer transition-all ease-out ${
            opened
              ? "translate-y-3 rotate-[6deg] scale-[0.82] opacity-0 duration-300"
              : shown
                ? "translate-y-0 rotate-[-1.5deg] scale-100 opacity-100 duration-500 group-hover:-translate-y-1.5 group-hover:rotate-[-0.5deg] group-hover:scale-[1.025]"
                : "translate-y-6 rotate-[-3deg] scale-95 opacity-0 duration-500"
          }`}
        >
          <StickerEnvelope />
        </button>
        <span
          className={`mt-6 font-hand text-[22px] text-[#f2e8d5]/70 transition-opacity duration-300 sm:text-[25px] ${
            opened ? "opacity-0" : "opacity-100"
          }`}
        >
          clique pra abrir
        </span>
      </div>

      {/* ---- Letter stage ---- */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-0 flex flex-col items-center justify-center px-5 transition-opacity duration-300 ${
          opened ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div
          className="w-[min(86vw,420px)]"
          style={{
            transform: opened
              ? "translateY(0) rotate(-1.5deg) scale(1)"
              : "translateY(26px) rotate(-4deg) scale(0.9)",
            transition: opened
              ? "transform 640ms cubic-bezier(0.22, 0.86, 0.24, 1) 100ms, opacity 360ms ease-out 100ms"
              : "none",
            opacity: opened ? 1 : 0,
          }}
        >
          <div
            className={opened ? "letter-sway" : ""}
            style={{ filter: "drop-shadow(0 26px 34px rgba(0,0,0,0.55))" }}
          >
            <LetterPaper from={from} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playSfx("letterClose");
            onClose();
          }}
          className="mt-7 font-hand text-[21px] text-[#f2e8d5]/80 transition-colors hover:text-[#f2e8d5] active:scale-95"
        >
          fechar carta
        </button>
      </div>
    </div>
  );
};

export default LetterOverlay;
