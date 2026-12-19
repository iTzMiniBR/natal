import type { RefObject } from "react";

type NerdBubbleProps = {
  anchorRef: RefObject<HTMLDivElement | null>;
  playKey: number;
  open: boolean;
  onDone: () => void;
};

/**
 * Crisp HTML speech bubble for the nerd toy. It is positioned over the canvas
 * from the engine's projected anchor so the pixel-art scene never downsamples
 * the lettering.
 */
const NerdBubble = ({ anchorRef, playKey, open, onDone }: NerdBubbleProps) => {
  if (!open) return null;
  return (
    <div
      ref={anchorRef}
      aria-hidden="true"
      className="pointer-events-none absolute z-30"
      style={{ left: -9999, top: -9999 }}
    >
      <div className="absolute bottom-0 left-0 -translate-x-1/2 -rotate-[1.5deg]">
        <div
          key={playKey}
          onAnimationEnd={onDone}
          className="nerd-bubble-pop relative whitespace-nowrap rounded-[16px] border-[3px] border-[#3a2b24] bg-[#fff6e2] px-4 py-2.5 font-pixel-body text-[24px] font-bold leading-none tracking-[0.01em] text-[#3a2b24] shadow-[4px_4px_0_rgba(5,6,28,0.42)] sm:px-5 sm:py-3 sm:text-[28px]"
        >
          ☝️🤓 Não sou nerd<span className="text-[#c8323c]">!</span>
          <span className="absolute -bottom-[12px] left-1/2 h-[18px] w-[18px] -translate-x-1/2 rotate-45 border-b-[3px] border-r-[3px] border-[#3a2b24] bg-[#fff6e2]" />
        </div>
      </div>
    </div>
  );
};

export default NerdBubble;
