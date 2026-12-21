import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollText, TreePine } from "lucide-react";
import { createChristmasScene, type JourneyUiMode } from "@/christmas/engine";
import LetterOverlay, { type LetterAuthor } from "@/components/LetterOverlay";
import LeoOverlay from "@/components/LeoOverlay";
import IntroOverlay from "@/components/IntroOverlay";
import GlobeOverlay from "@/components/GlobeOverlay";
import SkyOverlay from "@/components/SkyOverlay";
import PlanetsOverlay from "@/components/PlanetsOverlay";
import SecretsOverlay from "@/components/SecretsOverlay";
import NerdBubble from "@/components/NerdBubble";
import SkyNoteOverlay, { type SkyNoteKind } from "@/components/SkyNoteOverlay";
import type { SkyPick } from "@/christmas/sky/skyShow";
import { SECRETS, loadSecrets, saveSecrets, type SecretId } from "@/christmas/secrets";
import {
  PLANETS,
  loadDiscoveredPlanets,
  saveDiscoveredPlanets,
  type PlanetId,
} from "@/christmas/planets";
import { useBackgroundMusic } from "@/hooks/useBackgroundMusic";
import { playSfx } from "@/christmas/sfx";

/**
 * Fullscreen pixel-art Christmas diorama. The canvas is the entire page and
 * every interaction happens through orbit/zoom gestures or clicking a prop.
 */
const ChristmasScene = () => {
  const { setRadioPlaying, getRadioPulse, setSantaPassing } = useBackgroundMusic();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const appRef = useRef<ReturnType<typeof createChristmasScene> | null>(null);
  const [letterOpen, setLetterOpen] = useState(false);
  const [letterDirect, setLetterDirect] = useState(false);
  const [letterFrom, setLetterFrom] = useState<LetterAuthor>("natal");
  const [journeyMode, setJourneyMode] = useState<JourneyUiMode>("tree");
  const [selectedStar, setSelectedStar] = useState<string | null>(null);
  const [cabinInside, setCabinInside] = useState(false);
  const [globeInside, setGlobeInside] = useState(false);
  const [skyInside, setSkyInside] = useState(false);
  const [scenarioActive, setScenarioActive] = useState(false);
  const [skyZoom, setSkyZoom] = useState(0);
  const [planetsOpen, setPlanetsOpen] = useState(false);
  const [supernovaActive, setSupernovaActive] = useState(false);
  const [secretsOpen, setSecretsOpen] = useState(false);
  const [skyNote, setSkyNote] = useState<SkyNoteKind | null>(null);
  const [nerdBubbleOpen, setNerdBubbleOpen] = useState(false);
  const [nerdBubbleKey, setNerdBubbleKey] = useState(0);
  const nerdBubbleRef = useRef<HTMLDivElement | null>(null);
  const [discovered, setDiscovered] = useState<SecretId[]>(() => loadSecrets());
  const [discoveredPlanets, setDiscoveredPlanets] = useState<PlanetId[]>(() =>
    loadDiscoveredPlanets(),
  );
  const foundCount = SECRETS.filter((secret) => discovered.includes(secret.id)).length;

  const markSecret = useCallback((id: SecretId) => {
    setDiscovered((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveSecrets(next);
      return next;
    });
  }, []);

  const markPlanet = useCallback((id: PlanetId) => {
    setDiscoveredPlanets((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveDiscoveredPlanets(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (cabinInside) markSecret("cabin");
    if (globeInside) markSecret("globe");
    if (skyInside) markSecret("sky");
    if (journeyMode === "leo") markSecret("leo");
  }, [cabinInside, globeInside, skyInside, journeyMode, markSecret]);

  const openLetter = useCallback((from: "natal" | "tree" = "natal") => {
    setLetterFrom(from);
    setLetterDirect(from === "tree");
    setLetterOpen(true);
  }, []);
  /** The note tucked in the envelope Olaf left in the snow. */
  const openOlafLetter = useCallback(() => {
    setLetterFrom("olaf");
    setLetterDirect(true);
    setLetterOpen(true);
  }, []);
  /** The note someone left behind the cabin. */
  const openCabinLetter = useCallback(() => {
    setLetterFrom("cabin");
    setLetterDirect(true);
    setLetterOpen(true);
  }, []);
  /** The year sign swaps its 6 for a 7 and the sky celebrates. */
  const revealSign = useCallback(() => {
    markSecret("sign");
  }, [markSecret]);
  const closeLetter = useCallback(() => {
    setLetterOpen(false);
    // Gestures made on top of the letter can leave the orbit controls waiting
    // for a pointer that the browser already cancelled.
    appRef.current?.releaseInput();
  }, []);

  const handleModeChange = useCallback((next: JourneyUiMode) => {
    setJourneyMode(next);
    if (next === "tree") setSelectedStar(null);
  }, []);

  const handleSelectStar = useCallback((starId: string | null) => {
    setSelectedStar(starId);
  }, []);

  const returnToTree = useCallback(() => {
    appRef.current?.returnToTree();
  }, []);

  const exitCabin = useCallback(() => {
      appRef.current?.exitCabin();
    }, []);
  
    const exitGlobe = useCallback(() => {
      appRef.current?.exitGlobe();
    }, []);

  const exitSky = useCallback(() => {
    appRef.current?.exitSky();
  }, []);

  const handleSkyZoomChange = useCallback((zoom: number) => {
    setSkyZoom(zoom);
    appRef.current?.setSkyZoom(zoom);
  }, []);

  const closePlanets = useCallback(() => setPlanetsOpen(false), []);

  const handleViewPlanet = useCallback((id: PlanetId) => {
    setPlanetsOpen(false);
    appRef.current?.focusPlanet(id);
  }, []);

  const handleStartSupernova = useCallback(() => {
    if (appRef.current?.startSupernova()) markSecret("supernova");
  }, [markSecret]);

  const handleNerdTap = useCallback(() => {
    markSecret("nerd");
    setNerdBubbleKey((key) => key + 1);
    setNerdBubbleOpen(true);
  }, [markSecret]);

  const handleNerdBubbleMove = useCallback((x: number, y: number) => {
    const bubble = nerdBubbleRef.current;
    if (!bubble) return;
    bubble.style.left = `${x}px`;
    bubble.style.top = `${y}px`;
  }, []);

  const closeNerdBubble = useCallback(() => setNerdBubbleOpen(false), []);

  useEffect(() => {
    if (!skyInside) setPlanetsOpen(false);
  }, [skyInside]);

  useEffect(() => {
    if (scenarioActive) setNerdBubbleOpen(false);
  }, [scenarioActive]);

  const handleRadioToggle = useCallback(
    (playing: boolean) => {
      setRadioPlaying(playing);
      if (playing) markSecret("radio");
    },
    [setRadioPlaying, markSecret],
  );

  /** Catching a shooting star. Constellation names reveal in the sky only. */
  const handleSkyPick = useCallback(
    (picked: SkyPick) => {
      if (picked.kind === "wish") {
        markSecret("wish");
        setSkyNote("wish");
      } else if (picked.kind === "planet") {
        markPlanet(picked.id);
      }
    },
    [markPlanet, markSecret],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let app: ReturnType<typeof createChristmasScene> | null = null;
    try {
      app = createChristmasScene(canvas, {
        onOpenLetter: openLetter,
        onOpenOlafLetter: openOlafLetter,
        onOpenCabinLetter: openCabinLetter,
        onModeChange: handleModeChange,
        onSelectStar: handleSelectStar,
        onRadioToggle: handleRadioToggle,
        getRadioPulse,
        onSantaPass: setSantaPassing,
        onCabinChange: setCabinInside,
        onGlobeChange: setGlobeInside,
        onSkyChange: setSkyInside,
        onScenarioChange: setScenarioActive,
        onSkyZoom: setSkyZoom,
        onSkyPick: handleSkyPick,
        onSignReveal: revealSign,
        onSupernovaChange: setSupernovaActive,
        onNerdTap: handleNerdTap,
        onNerdBubbleMove: handleNerdBubbleMove,
      });
      appRef.current = app;
    } catch (error) {
      console.error("Failed to start the Noelume diorama", error);
    }

    return () => {
      appRef.current = null;
      app?.dispose();
    };
  }, [
    openLetter,
    openOlafLetter,
    openCabinLetter,
    revealSign,
    handleNerdTap,
    handleNerdBubbleMove,
    markSecret,
    handleSkyPick,
    handleModeChange,
    handleSelectStar,
    handleRadioToggle,
    getRadioPulse,
    setSantaPassing,
    setCabinInside,
    setGlobeInside,
    setSkyInside,
    setSupernovaActive,
  ]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05061c]">
      <canvas
        ref={canvasRef}
        aria-label="Cenário natalino 3D interativo"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 touch-none select-none"
        style={{ imageRendering: "pixelated" }}
      />
      <NerdBubble
        anchorRef={nerdBubbleRef}
        playKey={nerdBubbleKey}
        open={nerdBubbleOpen && !scenarioActive}
        onDone={closeNerdBubble}
      />
      {cabinInside && (
        <button
          type="button"
          onClick={exitCabin}
          aria-label="Sair da cabana e voltar ao quintal"
          title="Voltar"
          className="group absolute z-20 flex -rotate-[1.5deg] items-center gap-2 rounded-[6px] border-2 border-[#c99a54] bg-[#24513c] px-3.5 py-2 text-[#fff0c9] shadow-[0_0_0_3px_#4a2a17,4px_5px_0_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:-rotate-[0.5deg] hover:bg-[#2d6049] active:translate-y-0.5 active:rotate-[-1.5deg] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c14e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05061c]"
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
      )}
      <IntroOverlay />
      <LetterOverlay
        open={letterOpen}
        onClose={closeLetter}
        startOpened={letterDirect}
        from={letterFrom}
      />
      <LeoOverlay open={journeyMode === "leo"} starId={selectedStar} onReturn={returnToTree} />
      <GlobeOverlay open={globeInside} onReturn={exitGlobe} />
      <SkyOverlay
        open={skyInside}
        onReturn={exitSky}
        onOpenPlanets={() => {
          playSfx("open");
          setPlanetsOpen(true);
        }}
        zoom={skyZoom}
        onZoomChange={handleSkyZoomChange}
        showSupernova={skyInside && discoveredPlanets.length === PLANETS.length}
        supernovaActive={supernovaActive}
        onStartSupernova={handleStartSupernova}
      />
      <PlanetsOverlay
        open={planetsOpen && skyInside}
        onClose={closePlanets}
        discovered={discoveredPlanets}
        onView={handleViewPlanet}
      />
      <button
        type="button"
        onClick={() => {
          playSfx("open");
          setSecretsOpen(true);
        }}
        aria-label={`Segredos descobertos: ${foundCount} de ${SECRETS.length}`}
        aria-hidden={scenarioActive}
        tabIndex={scenarioActive ? -1 : undefined}
        title="Segredos"
        className="group absolute z-20 flex -rotate-[1.5deg] items-center gap-2 rounded-[6px] border-2 border-[#c99a54] bg-[#24513c] px-3 py-2 text-[#fff0c9] shadow-[0_0_0_3px_#4a2a17,4px_5px_0_rgba(0,0,0,0.35)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:-rotate-[0.5deg] hover:bg-[#2d6049] active:translate-y-0.5 active:rotate-[-1.5deg] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c14e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05061c]"
        style={{
          top: "max(0.75rem, env(safe-area-inset-top))",
          left: "max(0.75rem, env(safe-area-inset-left))",
          transform: scenarioActive
            ? "translate(-18px, -12px) rotate(-14deg) scale(0.8)"
            : undefined,
          opacity: scenarioActive ? 0 : 1,
          pointerEvents: scenarioActive ? "none" : undefined,
          transition:
            "transform 280ms cubic-bezier(0.4, 0, 0.2, 1), opacity 220ms ease, background-color 200ms ease",
        }}
      >
        <ScrollText className="h-4 w-4 text-[#f2c14e]" strokeWidth={2.2} aria-hidden="true" />
        <span className="font-hand text-[20px] leading-none tracking-wide">Segredos</span>
        <span className="rounded-full border border-[#c99a54] bg-[#f2c14e] px-2 py-0.5 font-hand text-[15px] leading-none text-[#3a2b24]">
          {foundCount}/{SECRETS.length}
        </span>
      </button>
      <SecretsOverlay
        open={secretsOpen}
        onClose={() => setSecretsOpen(false)}
        discovered={discovered}
      />
      <SkyNoteOverlay kind={skyNote} onClose={() => setSkyNote(null)} />
    </div>
  );
};

export default ChristmasScene;
