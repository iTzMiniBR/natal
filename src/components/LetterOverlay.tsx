import { useEffect, useRef } from "react";
import { X } from "lucide-react";

const PARAGRAPH_ONE =
  "Ola, Bom dia/Tarde ou Boa noite, Tudo Bem?, Gostaria de lhe desejar um Feliz Natal e um próspero Ano-Novo! Que as novas aventuras que lhe aguardam tragam muita alegria, conquistas e momentos inesquecíveis. Aproveite cada momento, sorria bastante e não tenha medo de viver coisas novas. pois a vida é feita de novas experiências e de momentos que merecem ser vividos.";

const PARAGRAPH_TWO =
  "Que seu próximo ano seja repleto de felicidade e realizações!";

const INK = "#3a2f22";
const STAMP = "rgba(88, 74, 54, 0.5)";

// Handwritten throughout. The script's thin ascenders and short x-height make
// it a chore to read small, so the body is set noticeably larger than a serif
// would be and a heavier weight keeps the strokes from thinning out.
const SCRIPT_FONT = "'Dancing Script', 'Segoe Script', cursive";

interface LetterOverlayProps {
  onClose: () => void;
}

/**
 * The letter that comes out of the mailbox. It is a plain DOM overlay: an
 * airmail envelope, a sheet rising out of it, then the ink fading in. No image
 * assets, so it stays crisp on any screen.
 */
const LetterOverlay = ({ onClose }: LetterOverlayProps) => {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pb-8 sm:items-center sm:p-6">
      <button
        aria-label="Fechar a carta"
        className="animate-dim-in absolute inset-0 h-full w-full cursor-default bg-[#02060e]/80 backdrop-blur-sm"
        onClick={onClose}
        type="button"
      />

      <div
        aria-label="Carta de Natal"
        aria-modal="true"
        role="dialog"
        className="animate-envelope-in relative z-10 w-full max-w-[660px]"
      >
        {/* envelope: stripes frame, cream face, faint flap lines and a stamp.
            The entrance animation owns the outer transform, so the tilt lives on
            this child - a final keyframe would otherwise wipe it out. */}
        <div className="airmail-frame -rotate-[1.2deg] rounded-[12px] p-[8px] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.06)] sm:p-[10px]">
          <div
            className="relative overflow-hidden rounded-[5px] px-3 pb-[4.75rem] pt-9 sm:px-5 sm:pb-16 sm:pt-14"
            style={{
              background:
                "linear-gradient(160deg, #f8ecd2 0%, #f3e3c1 52%, #ecd9b3 100%)",
            }}
          >
            {/* flap creases of the envelope underneath */}
            <svg
              aria-hidden
              className="pointer-events-none absolute inset-0 h-full w-full"
              preserveAspectRatio="none"
              viewBox="0 0 100 100"
            >
              <g fill="none" stroke="rgba(94, 74, 44, 0.13)" strokeWidth="0.5">
                <path d="M0 0 L50 62 L100 0" />
                <path d="M0 100 L38 46" />
                <path d="M100 100 L62 46" />
              </g>
            </svg>

            {/* round postal stamp, bottom right like the reference */}
            <div
              aria-hidden
              className="absolute bottom-2.5 right-2.5 flex h-[62px] w-[62px] items-center justify-center rounded-full sm:bottom-4 sm:right-5 sm:h-[88px] sm:w-[88px]"
              style={{
                border: `2px solid ${STAMP}`,
                color: STAMP,
                transform: "rotate(-13deg)",
                boxShadow: `inset 0 0 0 3px rgba(248, 236, 210, 0.9), inset 0 0 0 4px ${STAMP}`,
              }}
            >
              <div className="text-center text-[7px] font-semibold uppercase leading-[1.35] tracking-[0.16em] sm:text-[8px]">
                New York
                <br />
                USA Mail
                <br />
                Delivery
                <br />
                <span className="tracking-[0.08em]">25.12</span>
              </div>
            </div>

            {/* the sheet itself, rising out of the envelope */}
            <div className="animate-letter-rise relative mx-auto w-full">
            <article
              className="relative mx-auto w-full rotate-[1deg] rounded-[4px] px-4 py-4 sm:px-7 sm:py-7"
              style={{
                background:
                  "linear-gradient(180deg, #fffdf6 0%, #fdfaf0 58%, #f8f3e4 100%)",
                boxShadow:
                  "0 18px 40px -18px rgba(60, 44, 20, 0.5), 0 2px 6px rgba(60, 44, 20, 0.14), inset 0 0 0 1px rgba(150, 128, 90, 0.16)",
                color: INK,
              }}
            >
              <header className="mb-3 flex items-center justify-between gap-4 sm:mb-4">
                <span
                  aria-hidden
                  className="text-[1.5rem] leading-none tracking-normal sm:text-[2.05rem]"
                >
                  😁👍
                </span>
                <span
                  aria-hidden
                  className="text-[0.95rem] leading-none sm:text-[1.1rem]"
                  style={{ color: "rgba(63, 52, 39, 0.35)" }}
                >
                  ✦
                </span>
              </header>

              <div
                aria-hidden
                className="mb-3 h-px w-full sm:mb-4"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(150,128,90,0.4), rgba(150,128,90,0.1))",
                }}
              />

              <div className="animate-ink-in">
                <p
                  className="text-[1.12rem] leading-[1.55] sm:text-[1.62rem] sm:leading-[1.64]"
                  style={{
                    fontFamily: SCRIPT_FONT,
                    fontWeight: 600,
                    letterSpacing: "0.008em",
                  }}
                >
                  {PARAGRAPH_ONE}
                </p>

                <p
                  className="mt-4 text-[1.12rem] leading-[1.55] sm:text-[1.62rem] sm:leading-[1.64]"
                  style={{
                    fontFamily: SCRIPT_FONT,
                    fontWeight: 600,
                    letterSpacing: "0.008em",
                  }}
                >
                  {PARAGRAPH_TWO}
                </p>

                <p
                  className="mt-5 text-right text-[1.55rem] leading-none tracking-[0.02em] sm:mt-6 sm:text-[2.3rem]"
                  style={{
                    fontFamily: SCRIPT_FONT,
                    fontWeight: 700,
                    color: "rgba(58, 47, 34, 0.94)",
                    textShadow: "0 1px 0 rgba(255, 255, 255, 0.6)",
                  }}
                >
                  ~iTz
                </p>
              </div>
            </article>
            </div>
          </div>
        </div>

        <button
          ref={closeRef}
          aria-label="Fechar"
          className="absolute -right-1 -top-1 z-20 grid h-9 w-9 place-items-center rounded-full text-[#3f3427] transition hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f8ecd2] sm:-right-3 sm:-top-3 sm:h-10 sm:w-10"
          onClick={onClose}
          style={{
            background: "linear-gradient(180deg, #fbf2dc 0%, #ecdcb8 100%)",
            boxShadow:
              "0 10px 24px -10px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(150,128,90,0.35)",
          }}
          type="button"
        >
          <X className="h-4 w-4" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
};

export default LetterOverlay;
