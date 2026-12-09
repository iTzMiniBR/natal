import { memo, useCallback, useState, type CSSProperties } from "react";
import AmbientAudio from "@/components/AmbientAudio";
import ArcGreeting from "@/components/ArcGreeting";
import AsciiTree from "@/components/AsciiTree";
import LeoConstellation from "@/components/LeoConstellation";
import LetterOverlay from "@/components/LetterOverlay";
// where tapping the flower leads. While it is empty, tapping the flower only
// throws petals
const FLOWER_URL = "https://itzminibr.github.io/RosaEterna/";

// where tapping the teddy bear leads: a little page of its own, in a new tab
const BEAR_URL = "https://itzminibr.github.io/ursinho/";

// deterministic scatter, so the sky never reshuffles between renders
const rand = (i: number, salt: number) => {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// ASCII dust only: the same alphabet the tree is drawn with
const STAR_GLYPHS = ["*", ".", "+", "'", "."];

const STARS = Array.from({ length: 82 }, (_, i) => ({
  char: STAR_GLYPHS[i % STAR_GLYPHS.length],
  left: `${(2 + rand(i, 1) * 95).toFixed(2)}%`,
  top: `${(1 + rand(i, 2) * 72).toFixed(2)}%`,
  size: `${6 + Math.round(rand(i, 3) * 6)}px`,
  alpha: (0.18 + rand(i, 4) * 0.5).toFixed(2),
  delay: `${(rand(i, 5) * 6).toFixed(2)}s`,
  duration: `${(3.2 + rand(i, 6) * 4.5).toFixed(2)}s`,
}));

/**
 * Static, memoized starfield: eighty spans with their own animation delays are
 * not worth reconciling again every time the page state changes.
 */
const StarField = memo(() => (
  <div aria-hidden className="pointer-events-none absolute inset-0">
    {STARS.map((s, i) => (
      <span
        key={i}
        className="animate-star absolute select-none font-mono leading-none text-[#eaf6ff]"
        style={
          {
            left: s.left,
            top: s.top,
            fontSize: s.size,
            "--star-alpha": s.alpha,
            animationDelay: s.delay,
            animationDuration: s.duration,
          } as CSSProperties
        }
      >
        {s.char}
      </span>
    ))}
  </div>
));
StarField.displayName = "StarField";

const Index = () => {
  // every open bumps the key, so the letter replays its animation each time
  const [mail, setMail] = useState<{ open: boolean; seq: number }>({
    open: false,
    seq: 0,
  });

  const openLetter = useCallback(() => {
    setMail((current) => ({ open: true, seq: current.seq + 1 }));
  }, []);

  const closeLetter = useCallback(() => {
    setMail((current) => ({ ...current, open: false }));
  }, []);

  const openFlower = useCallback(() => {
    if (!FLOWER_URL) return;
    window.open(FLOWER_URL, "_blank", "noopener,noreferrer");
  }, []);

  const openBear = useCallback(() => {
    if (!BEAR_URL) return;
    window.open(BEAR_URL, "_blank", "noopener,noreferrer");
  }, []);

  // true while the soundtrack is audible: the boombox in the scene only dances
  // and throws particles when the song is actually playing
  const [musicOn, setMusicOn] = useState(false);

  return (
    // 100dvh instead of 100vh: on a phone the browser bar is part of 100vh, so
    // the snowfield, the gifts and the flower were living under it
    <main
      className="relative min-h-screen w-full overflow-hidden bg-[var(--ink)]"
      style={{ minHeight: "100dvh" }}
    >
      {/* night sky: cold at the zenith, a warmer band toward the horizon */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, #01030a 0%, #030a18 22%, #061326 44%, #08192e 62%, #0a1b2c 74%, #061020 88%, #02060e 100%)",
        }}
      />

      <StarField />

      {/* Leo, tucked in the left corner of the sky */}
      <LeoConstellation className="pointer-events-none absolute left-[1%] top-[30%] w-[44vw] max-w-[280px] opacity-90 sm:left-[2%] sm:top-[24%]" />

      {/* cold light pooling on the snowfield under the tree */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%]"
        style={{
          background:
            "radial-gradient(78% 100% at 50% 100%, rgba(140, 208, 255, 0.18) 0%, rgba(120, 180, 255, 0.06) 42%, rgba(2, 6, 14, 0) 78%)",
        }}
      />

      {/* the tree */}
      <AsciiTree
        onFlowerOpen={openFlower}
        onMailOpen={openLetter}
        onBearOpen={openBear}
        audioOn={musicOn}
        className="absolute inset-0 h-full w-full animate-fade-in"
      />

      {mail.open && (
        <LetterOverlay key={mail.seq} onClose={closeLetter} />
      )}

      <div aria-hidden className="paper-grain pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(126% 104% at 50% 46%, rgba(4, 9, 22, 0) 56%, rgba(3, 6, 16, 0.8) 100%)",
        }}
      />

      {/* holiday header: kaomoji and the curved greeting */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col items-center pt-12 sm:pt-4">
        <span
          className="flex select-none items-center gap-1.5 font-sans text-[1.55rem] font-medium leading-[1.15] text-[#f4faff] sm:text-[1.3rem]"
          style={{
            fontFamily:
              '"Nirmala UI", "Noto Sans Malayalam", "Segoe UI", system-ui, sans-serif',
            textShadow:
              "0 0 2px rgba(3,6,16,0.95), 0 0 6px rgba(3,6,16,0.85), 0 0 20px rgba(160,205,255,0.7)",
          }}
        >
          <span>ദ്ദി(˵ •̀ ᵕ - ˵ )</span>
          <span
            className="animate-gold inline-block text-[1.15em] leading-none"
            style={{
              color: "#ffd75e",
              textShadow:
                "0 0 2px rgba(255, 214, 110, 0.95), 0 0 6px rgba(255, 205, 90, 1), 0 0 14px rgba(255, 176, 46, 0.95), 0 0 26px rgba(255, 150, 20, 0.8), 0 0 44px rgba(255, 120, 0, 0.55)",
            }}
          >
            ✧
          </span>
        </span>

        {/* on a phone the greeting drops a little lower: the bigger kaomoji
            would otherwise sit on top of its garland of lights */}
        <ArcGreeting
          text="Feliz Natal"
          tracking={1.14}
          bow={0.48}
          className="mt-8 text-[1.28rem] sm:mt-7 md:text-[1.45rem]"
        />
      </header>

      {/* sound bed: tries to play right away, and if the browser refuses it the
          mute is lifted on the first touch - no button needed */}
      <AmbientAudio onChange={setMusicOn} />
    </main>
  );
};

export default Index;
