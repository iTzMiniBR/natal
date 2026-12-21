import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { COLORS } from "./palette";
import { createSharedUniforms, LIGHT_COUNT } from "./shaders/common";
import { createTerrain, createSnowMounds } from "./scene/terrain";
import { createFrozenLake, FROZEN_LAKE } from "./scene/frozenLake";
import { createTree } from "./scene/tree";
import { createStarCharge } from "./scene/starCharge";
import { createGifts } from "./scene/gifts";
import { createForest } from "./scene/forest";
import { createProps, type PropHit } from "./scene/props";
import { createSky, MOONLIGHT_DIR } from "./scene/sky";
import { createSanta } from "./scene/santa";
import { createParticles } from "./scene/particles";
import { createFireworks } from "./scene/fireworks";
import { createSplatMesh } from "./scene/splats";
import { createLeo, getLeoCameraPose } from "./scene/leo";
import { createComet } from "./comet";
import { createCabinScene, type CabinScene } from "./cabin/cabinScene";
import { createGlobeScene, type GlobeScene } from "./globe/globeScene";
import {
  createSkyShowScene,
  SKY_BASE_PITCH,
  SKY_BASE_YAW,
  SKY_MAX_PITCH,
  SKY_MIN_PITCH,
  SKY_YAW_LIMIT,
  type SkyPick,
  type SkyShowScene,
} from "./sky/skyShow";
import { PixelPost } from "./post";
import { clamp01, smoothstep } from "./utils";
import { beginAmbience, playSfx, setAmbience, stopAmbience, type AmbienceMode } from "./sfx";
import { playOlafVoice, primeOlafVoice } from "./olafVoice";
import type { PlanetId } from "./planets";

export type JourneyUiMode = "tree" | "leo";

export type ChristmasApp = {
  dispose: () => void;
  /** Leaves the Leo sky and restores the tree scene. */
  returnToTree: () => void;
  /** Leaves the cabin interior and returns to the forest. */
  exitCabin: () => void;
  /** Leaves the snow-globe scene and returns to the forest. */
  exitGlobe: () => void;
  /** Leaves the sky fireworks view and returns to the yard. */
  exitSky: () => void;
  /** Sets the telescope zoom in the sky view. 0 = wide, 1 = closest. */
  setSkyZoom: (zoom: number) => void;
  /** Smoothly aims the telescope at a discovered planet. */
  focusPlanet: (id: PlanetId) => void;
  /** Starts the supernova show in the telescope sky. */
  startSupernova: () => boolean;
  /** Rebuilds the yard orbit controls without touching the camera pose. */
  releaseInput: () => void;
};

export type ChristmasSceneOptions = {
  /**
   * Called when the mailbox or the letter in the tree is clicked (opens the
   * matching letter overlay in React).
   */
  onOpenLetter?: (from?: "natal" | "tree") => void;
  /** Called when the envelope Olaf left in the snow is clicked. */
  onOpenOlafLetter?: () => void;
  /** Called when the envelope hidden behind the cabin is clicked. */
  onOpenCabinLetter?: () => void;
  /** Called when the scene switches between the diorama and the Leo sky. */
  onModeChange?: (mode: JourneyUiMode) => void;
  /** Called when a Leo star is selected (or selection is cleared). */
  onSelectStar?: (starId: string | null) => void;
  /** Called when the radio is toggled (true = radio track, false = ambient loop). */
  onRadioToggle?: (playing: boolean) => void;
  /** Returns 0..1 beat pulse of the radio track (0 when silent). */
  getRadioPulse?: () => number;
  /** Called when Santa's sleigh starts/ends its pass across the sky. */
  onSantaPass?: (passing: boolean) => void;
  /** Called when the player enters or leaves the cabin interior. */
  onCabinChange?: (inside: boolean) => void;
  /** Called when the player enters or leaves the snow-globe scene. */
  onGlobeChange?: (inside: boolean) => void;
  /** Called when the player enters or leaves the sky fireworks view. */
  onSkyChange?: (inside: boolean) => void;
  /** Called the moment a non-yard scenario begins and when the yard is back. */
  onScenarioChange?: (inScenario: boolean) => void;
  /** Called with the telescope zoom (0..1) whenever it changes. */
  onSkyZoom?: (zoom: number) => void;
  /** Called when a shooting star is caught or a sky name is revealed. */
  onSkyPick?: (kind: SkyPick) => void;
  /** Called when the sky year sign swaps its 6 for a 7. */
  onSignReveal?: () => void;
  /** Called when the supernova sequence starts and when its finale ends. */
  onSupernovaChange?: (active: boolean) => void;
  /** Called when the little nerd toy is tapped and its speech bubble pops. */
  onNerdTap?: () => void;
  /** Screen-space anchor (CSS px) for the nerd's speech bubble while active. */
  onNerdBubbleMove?: (x: number, y: number) => void;
};

const MAX_INTERNAL_PIXELS = 125000;
/** Desired on-screen size (CSS px) of one pixel-art texel. */
const PIXEL_SIZE = 3.7;

const ASCEND_DUR = 3.45;
const FLYBY_DUR = 1.9;
const RETURN_DARKEN_DUR = 0.34;
const RETURN_REVEAL_DUR = 0.56;
const FLYBY_TRAIL_FADE_DUR = 0.55;

const CABIN_ENTER_DUR = 1.8;
const CABIN_REVEAL_DUR = 1.9;
const CABIN_EXIT_DUR = 1.35;
const CABIN_RETURN_DUR = 1.55;

const GLOBE_ENTER_DUR = 1.62;
const GLOBE_REVEAL_DUR = 1.82;
const GLOBE_EXIT_DUR = 1.12;
const GLOBE_RETURN_DUR = 1.38;

const SKY_ENTER_DUR = 0.75;
const SKY_REVEAL_DUR = 1.35;
const SKY_EXIT_DUR = 0.7;
const SKY_RETURN_DUR = 1.15;

/** Quintic ease with zero velocity and acceleration at both ends. */
const smootherstep = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);

type JourneyMode = "idle" | "ascend" | "flyby" | "leo" | "returnFade";
type CabinPhase = "none" | "enter" | "reveal" | "inside" | "exit" | "return";
type GlobePhase = "none" | "enter" | "reveal" | "inside" | "exit" | "return";
type SkyPhase = "none" | "enter" | "reveal" | "inside" | "exit" | "return";

function computeResolution() {
  const cssW = Math.max(280, window.innerWidth);
  const cssH = Math.max(280, window.innerHeight);
  // Continuous CSS-pixel blocks: the simulation renders on a grid whose
  // texels measure ~3.7 CSS px, then the hard-snapping present pass scales
  // that grid to the viewport without resampling blur. Larger screens fall
  // back to a coarser grid only to respect the internal pixel budget.
  let pixel = Math.max(PIXEL_SIZE, Math.sqrt((cssW * cssH) / MAX_INTERNAL_PIXELS));
  let iw = Math.max(40, Math.round(cssW / pixel));
  let ih = Math.max(30, Math.round(cssH / pixel));
  while (iw * ih > MAX_INTERNAL_PIXELS) {
    pixel *= 1.01;
    iw = Math.max(40, Math.round(cssW / pixel));
    ih = Math.max(30, Math.round(cssH / pixel));
  }
  return { pixel, iw, ih, cssW, cssH };
}

export function createChristmasScene(
  canvas: HTMLCanvasElement,
  options: ChristmasSceneOptions = {},
): ChristmasApp {
  THREE.ColorManagement.enabled = false;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(new THREE.Color(COLORS.skyDeep), 1);

  const shared = createSharedUniforms();
  shared.uMoonDir.value.copy(MOONLIGHT_DIR);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, 1, 0.4, 1600);
  camera.position.set(12.5, 7.6, 16.5);

  // Kept in one object so the controls can be rebuilt (see `releaseInput`)
  // without losing the feel of the orbit.
  const ORBIT_FEEL = {
    enableDamping: true,
    dampingFactor: 0.06,
    enablePan: false,
    rotateSpeed: 0.55,
    zoomSpeed: 0.7,
    minDistance: 9,
    maxDistance: 36,
    minPolarAngle: 0.55,
    maxPolarAngle: 1.5,
    autoRotateSpeed: 0.075,
  };

  let controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 4.3, 0);
  Object.assign(controls, ORBIT_FEEL);
  controls.autoRotate = true;
  controls.update();

  // ---- Scene content ----
  const terrain = createTerrain(shared);
  scene.add(terrain);
  const snowMounds = createSnowMounds(shared, [
    { x: FROZEN_LAKE.x, z: FROZEN_LAKE.z, r: 8.8 },
  ]);
  scene.add(snowMounds);

  const tree = createTree(shared);
  scene.add(tree.group);

  const starCharge = createStarCharge(shared, tree.starPos);
  scene.add(starCharge.group);

  const gifts = createGifts(shared);
  scene.add(gifts);

  const fireworks = createFireworks(shared);
  scene.add(fireworks.group);

  const props = createProps(shared);
  scene.add(props.group);
  primeOlafVoice();
  const snowGlobeHit = props.hits.find((hit) => hit.id === "snowGlobe") ?? null;
  const snowGlobeSphere = snowGlobeHit
    ? new THREE.Sphere(snowGlobeHit.center, snowGlobeHit.radius)
    : null;
  const olafLetterHit = props.hits.find((hit) => hit.id === "olafLetter") ?? null;
  const olafLetterSphere = olafLetterHit
    ? new THREE.Sphere(olafLetterHit.center, olafLetterHit.radius)
    : null;
  const cabinLetterHit = props.hits.find((hit) => hit.id === "cabinLetter") ?? null;
  const cabinLetterSphere = cabinLetterHit
    ? new THREE.Sphere(cabinLetterHit.center, cabinLetterHit.radius)
    : null;

  const forest = createForest(shared, {
    clearings: [{ x: FROZEN_LAKE.x, z: FROZEN_LAKE.z, r: 8.8 }],
  });
  scene.add(forest.group);
  const frozenLake = createFrozenLake(shared);
  scene.add(frozenLake);
  const cabinHitSphere = new THREE.Sphere(forest.cabin.hitCenter, forest.cabin.hitRadius);

  const sky = createSky(shared);
  scene.add(sky.group);
  // Generous by 10% so the disc stays easy to tap on a phone.
  const moonSphere = new THREE.Sphere(sky.moon.position, sky.moon.radius * 1.1);

  const santa = createSanta((passing) => options.onSantaPass?.(passing));
  scene.add(santa.group);

  const particles = createParticles(shared);
  scene.add(particles.group);

  // ---- Leo constellation, comet and flash (hidden until the star is tapped) ----
  const leo = createLeo(shared);
  scene.add(leo.group);
  const comet = createComet(shared);
  scene.add(comet.group);

  scene.add(createSplatMesh([...tree.splats, ...props.splats], shared.uTime));

  // ---- Dynamic colored lights (evaluated in the diorama shader) ----
  const lightPos: THREE.Vector3[] = [
    tree.starPos.clone(),
    tree.anchors[0].clone(),
    tree.anchors[1].clone(),
    tree.anchors[2].clone(),
    tree.anchors[3].clone(),
    forest.cabinLight.clone(),
  ];
  const lightColors: string[] = [
    COLORS.goldBright,
    COLORS.gold,
    COLORS.redBright,
    COLORS.cyanLight,
    COLORS.pinkLight,
    COLORS.orange,
  ];
  const lightBase = [2.9, 1.9, 1.5, 1.15, 1.15, 2.4];
  const lightSpeed = [1.5, 1.1, 1.35, 0.95, 1.7, 0.8];
  const lightPhase = [0, 1.1, 2.6, 4.0, 0.4, 2.0];

  for (let i = 0; i < LIGHT_COUNT; i++) {
    shared.uLightPos.value[i].copy(lightPos[i]);
    shared.uLightColor.value[i].set(lightColors[i]);
    shared.uLightIntensity.value[i] = lightBase[i];
  }

  // ---- Journey state ----
  let mode: JourneyMode = "idle";
  let modeT = 0;
  let radioOn = false;
  let fogBlend = 0;
  let zoomBlend = 0;
  let zoomPulse = 0;
  let hoverStar: string | null = null;
  let selectedStar: string | null = null;

  // Tree-topper charge: needs 5 taps to launch; each tap grows it + bursts particles.
  const STAR_BASE_SCALE = 1.15;
  const STAR_CLICKS_TO_LAUNCH = 5;
  let starClicks = 0;
  let starKick = 0;

  // Moon: every tap makes the disc grow a step, capped at 5x its original size.
  const MOON_MAX_SCALE = 5;
  const MOON_STEPS = 5;
  const MOON_STEP_SCALE = Math.pow(MOON_MAX_SCALE, 1 / MOON_STEPS);
  let moonClicks = 0;
  let moonScale = 1;
  let moonShown = 1;
  let moonKick = 0;

  const savedCamPos = new THREE.Vector3();
  const savedCamTarget = new THREE.Vector3();
  const savedCamQuat = new THREE.Quaternion();
  let savedAutoRotate = true;

  let cabin: CabinScene | null = null;
  let cabinPhase: CabinPhase = "none";
  let cabinT = 0;
  let cabinFade = 0;
  let doorHover = false;
  let cabinInsideNotified = false;
  const cabinSavedPos = new THREE.Vector3();
  const cabinSavedTarget = new THREE.Vector3();
  let cabinSavedAutoRotate = true;

  let globe: GlobeScene | null = null;
  let globePhase: GlobePhase = "none";
  let globeT = 0;
  let globeFade = 0;
  let globeInsideNotified = false;
  const globeSavedPos = new THREE.Vector3();
  const globeSavedTarget = new THREE.Vector3();
  let globeSavedAutoRotate = true;
  const globeApproachPos = new THREE.Vector3();
  const globeApproachTarget = new THREE.Vector3();
  const globeApproachDir = new THREE.Vector3();
  let lastGlobeShake = -1000;

  let skyShow: SkyShowScene | null = null;
  let skyPhase: SkyPhase = "none";
  let skyT = 0;
  let skyFade = 0;
  let skyInsideNotified = false;
  const skySavedPos = new THREE.Vector3();
  const skySavedTarget = new THREE.Vector3();
  let skySavedAutoRotate = true;
  let skyYaw = SKY_BASE_YAW;
  let skyYawTarget = SKY_BASE_YAW;
  let skyPitch = SKY_BASE_PITCH;
  let skyPitchTarget = SKY_BASE_PITCH;
  let skyDragging = false;
  let skyLastX = 0;
  let skyLastY = 0;
  const SKY_BASE_FOV = 45;
  const SKY_MIN_FOV = 2.5;
  const SKY_MAX_FOV = 68;
  let skyFov = SKY_BASE_FOV;
  let skyFovTarget = SKY_BASE_FOV;
  const skyPointers = new Map<number, { x: number; y: number }>();
  let skyPinchDist = 0;
  let lastSkyZoomSent = 0;
  let lastZoomTickMs = 0;
  let lastZoomSfx = 0;
  let ambienceOn = false;

  // Logarithmic mapping so the slider feels even across the whole zoom range.
  const skyZoomFromFov = (fov: number) =>
    clamp01(Math.log(fov / SKY_MAX_FOV) / Math.log(SKY_MIN_FOV / SKY_MAX_FOV));
  const skyFovFromZoom = (zoom: number) =>
    SKY_MAX_FOV * Math.pow(SKY_MIN_FOV / SKY_MAX_FOV, clamp01(zoom));

  const camEndPos = new THREE.Vector3();
  const camEndTarget = new THREE.Vector3();
  const camEndQuat = new THREE.Quaternion();
  const starPassStartLocal = new THREE.Vector3();
  const starPassCtrlLocal = new THREE.Vector3();
  const starPassEndLocal = new THREE.Vector3();
  const starPassStartWorld = new THREE.Vector3();
  const ascendCtrlWorld = new THREE.Vector3();
  let leoCometFade = 0;
  let journeyFade = 0;
  let returnSwapped = false;

  const tmpVec = new THREE.Vector3();
  const tmpNerdBubble = new THREE.Vector3();
  const tmpComet = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpLocal = new THREE.Vector3();
  const tmpFollowQuat = new THREE.Quaternion();
  const lookMat = new THREE.Matrix4();
  const lookUp = new THREE.Vector3(0, 1, 0);
  const FLIGHT_TAN_HALF_FOV = Math.tan((45 * Math.PI) / 360);

  const lookQuaternion = (
    pos: THREE.Vector3,
    target: THREE.Vector3,
    out: THREE.Quaternion,
  ) => {
    lookMat.lookAt(pos, target, lookUp);
    out.setFromRotationMatrix(lookMat);
  };

  const refreshLeoPose = () => {
    const pose = getLeoCameraPose(res.iw / res.ih);
    camEndPos.copy(pose.position);
    camEndTarget.copy(pose.target);
    lookQuaternion(camEndPos, camEndTarget, camEndQuat);
  };

  const updateStarPass = () => {
    const aspect = res.iw / res.ih;
    const depth = Math.max(24, camEndPos.z - camEndTarget.z - 18);
    const halfH = depth * FLIGHT_TAN_HALF_FOV;
    const halfW = halfH * aspect;
    // Exaggerated diagonal: enters at the lower-left corner and exits past the
    // upper-right corner. The quadratic control bows the streak upward early,
    // while the end point carries it cleanly out of frame without a fade.
    starPassStartLocal.set(-0.94 * halfW, -0.92 * halfH, -depth);
    starPassCtrlLocal.set(-0.12 * halfW, 0.42 * halfH, -depth + 10);
    starPassEndLocal.set(1.55 * halfW, 1.3 * halfH, -depth);
    starPassStartWorld
      .copy(starPassStartLocal)
      .applyQuaternion(camEndQuat)
      .add(camEndPos);
    // Match the flyby's opening velocity at the ascend hand-off so the star
    // never snaps direction between the two curves.
    tmpVec
      .copy(starPassCtrlLocal)
      .applyQuaternion(camEndQuat)
      .add(camEndPos)
      .sub(starPassStartWorld);
    ascendCtrlWorld
      .copy(starPassStartWorld)
      .addScaledVector(tmpVec, (-2 * ASCEND_DUR) / (3 * FLYBY_DUR));
  };

  // ---- Post pipeline ----
  let res = computeResolution();
  const post = new PixelPost(renderer, res.iw, res.ih);
  // Current internal render size (may be smaller than res when zoomed in).
  let dynW = res.iw;
  let dynH = res.ih;

  // The cabin is a close, flat-lit interior, so it needs a coarser internal
  // grid than the forest to keep the same chunky pixel-art treatment visible.
  const cabinGridSize = () => {
    const pixel = res.pixel + 3;
    return {
      w: Math.max(40, Math.ceil(res.cssW / pixel)),
      h: Math.max(30, Math.ceil(res.cssH / pixel)),
    };
  };

  // The globe now shares the forest's big-pixel grid (no finer internal render),
  // so the whole project keeps one consistent chunky pixel-art look.
  const globeGridSize = () => ({ w: res.iw, h: res.ih });

  const setRenderGrid = (w: number, h: number) => {
    dynW = w;
    dynH = h;
    post.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (cabin) cabin.resize(w / h);
    if (globe) globe.resize(w / h);
    if (skyShow) skyShow.resize(w / h);
  };

  const applySize = () => {
    res = computeResolution();
    // Pixel art is already hard-snapped onto the low-res grid by the present
    // pass, so a high-DPR canvas backing only multiplies fill cost on phones
    // without adding visible detail. Keep one backing pixel per CSS pixel.
    const outW = Math.round(res.cssW);
    const outH = Math.round(res.cssH);
    renderer.setPixelRatio(1);
    renderer.setSize(outW, outH, false);
    canvas.style.width = `${res.cssW}px`;
    canvas.style.height = `${res.cssH}px`;
    const globeView =
      globePhase === "reveal" || globePhase === "inside" || globePhase === "exit";
    const cabinView =
      cabinPhase === "reveal" || cabinPhase === "inside" || cabinPhase === "exit";
    if (globeView) {
      const grid = globeGridSize();
      setRenderGrid(grid.w, grid.h);
    } else if (cabinView) {
      const grid = cabinGridSize();
      setRenderGrid(grid.w, grid.h);
    } else {
      setRenderGrid(res.iw, res.ih);
    }
    if (mode === "leo" || mode === "flyby") {
      refreshLeoPose();
      updateStarPass();
      camera.position.copy(camEndPos);
      camera.quaternion.copy(camEndQuat);
      controls.target.copy(camEndTarget);
    }
  };
  applySize();

  let resizeTimer = 0;
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(applySize, 80);
  };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);

  // ---- Journey transitions ----
  const clearSelection = () => {
    selectedStar = null;
    leo.setSelected(null);
    options.onSelectStar?.(null);
  };

  const startJourney = () => {
    mode = "ascend";
    modeT = 0;
    savedCamPos.copy(camera.position);
    savedCamTarget.copy(controls.target);
    savedCamQuat.copy(camera.quaternion);
    savedAutoRotate = controls.autoRotate;
    controls.enabled = false;
    controls.autoRotate = false;

    hoverStar = null;
    clearSelection();
    leo.setHover(null);
    leo.setRegulusVisible(true);
    leo.group.visible = true;
    leo.setReveal(1, true);
    tree.star.visible = false;

    refreshLeoPose();
    updateStarPass();
    leoCometFade = 0;
    comet.resetTrail(tree.starPos);
    canvas.style.cursor = "default";
    options.onScenarioChange?.(true);
  };

  const arriveAtLeo = () => {
    starClicks = 0;
    starKick = 0;
    mode = "leo";
    modeT = 0;
    leoCometFade = 1;
    leo.setRegulusVisible(true);
    leo.setReveal(1);
    camera.position.copy(camEndPos);
    controls.target.copy(camEndTarget);
    camera.quaternion.copy(camEndQuat);
    options.onModeChange?.("leo");
  };

  const startFlyby = () => {
    mode = "flyby";
    modeT = 0;
    refreshLeoPose();
    updateStarPass();
    camera.position.copy(camEndPos);
    controls.target.copy(camEndTarget);
    camera.quaternion.copy(camEndQuat);
  };

  const returnToTree = () => {
    if (mode !== "leo") return;
    playSfx("return");
    mode = "returnFade";
    modeT = 0;
    returnSwapped = false;
    journeyFade = 0;
    leoCometFade = 0;
    hoverStar = null;
    leo.setHover(null);
    clearSelection();
    comet.group.visible = false;
    options.onModeChange?.("tree");
  };

  const finishReturn = () => {
    mode = "idle";
    modeT = 0;
    leoCometFade = 0;
    journeyFade = 0;
    returnSwapped = false;
    starClicks = 0;
    starKick = 0;
    comet.group.visible = false;
    tree.star.visible = true;
    leo.setReveal(0);
    leo.group.visible = false;
    camera.position.copy(savedCamPos);
    controls.target.copy(savedCamTarget);
    camera.quaternion.copy(savedCamQuat);
    controls.enabled = true;
    controls.autoRotate = savedAutoRotate;
    controls.update();
    options.onScenarioChange?.(false);
  };

  /**
   * Full-screen overlays (the letters) sit right on top of the canvas, so a
   * native gesture there — selecting the handwriting with a drag, for instance
   * — never reaches OrbitControls. When the browser cancels that pointer
   * stream it never sends the `pointerup` the controls are waiting for, and
   * orbiting dies until the page is reloaded. Rebuilding the controls gives
   * the input a clean slate without touching the camera pose.
   */
  const releaseInput = () => {
    if (mode !== "idle" || cabinPhase !== "none" || globePhase !== "none" || skyPhase !== "none")
      return;
    const target = controls.target.clone();
    const autoRotate = controls.autoRotate;
    controls.dispose();
    controls = new OrbitControls(camera, canvas);
    Object.assign(controls, ORBIT_FEEL);
    controls.target.copy(target);
    controls.autoRotate = autoRotate;
    controls.update();
  };

  const tickJourney = (dt: number, elapsed: number) => {
    if (mode === "idle") return;

    if (mode === "leo") {
      if (leoCometFade > 0) {
        leoCometFade = Math.max(0, leoCometFade - dt / FLYBY_TRAIL_FADE_DUR);
        tmpComet
          .copy(camEndPos)
          .add(tmpVec.copy(starPassEndLocal).applyQuaternion(camEndQuat));
        comet.update({
          time: elapsed,
          dt,
          camera,
          position: tmpComet,
          charge: 0,
          trail: leoCometFade,
          presence: leoCometFade,
        });
        if (leoCometFade <= 0) comet.group.visible = false;
      }
      return;
    }

    modeT += dt;

    if (mode === "ascend") {
      const k = clamp01(modeT / ASCEND_DUR);
      const camEase = smootherstep(clamp01((k - 0.04) / 0.96));
      camera.position.copy(savedCamPos).lerp(camEndPos, camEase);
      camera.quaternion.copy(savedCamQuat).slerp(camEndQuat, camEase);

      // Cubic from rest at the tree to the flyby start, with its end velocity
      // fixed to match the flyby's first tangent and speed (C1 continuity).
      const mk = 1 - k;
      tmpComet
        .copy(tree.starPos)
        .multiplyScalar(mk * mk * (1 + 2 * k))
        .addScaledVector(ascendCtrlWorld, 3 * mk * k * k)
        .addScaledVector(starPassStartWorld, k * k * k);

      // Follow the rising star, then let go before arrival so the Leo
      // constellation settles without a camera snap.
      const track = smoothstep(0.03, 0.16, k) * (1 - smoothstep(0.7, 0.96, k));
      if (track > 0) {
        lookQuaternion(camera.position, tmpComet, tmpFollowQuat);
        camera.quaternion.slerp(tmpFollowQuat, track);
      }

      comet.update({
        time: elapsed,
        dt,
        camera,
        position: tmpComet,
        charge: 0,
        trail: smoothstep(0.01, 0.12, k),
        presence: 1,
      });
      if (k >= 1) startFlyby();
      return;
    }

    if (mode === "flyby") {
      const k = clamp01(modeT / FLYBY_DUR);
      const e = k;
      const m = 1 - e;
      tmpLocal
        .copy(starPassStartLocal)
        .multiplyScalar(m * m)
        .addScaledVector(starPassCtrlLocal, 2 * m * e)
        .addScaledVector(starPassEndLocal, e * e);
      tmpComet
        .copy(camEndPos)
        .add(tmpVec.copy(tmpLocal).applyQuaternion(camEndQuat));
      comet.update({
        time: elapsed,
        dt,
        camera,
        position: tmpComet,
        charge: 0,
        trail: 1,
        presence: 1,
      });
      if (k >= 1) arriveAtLeo();
      return;
    }

    if (mode === "returnFade") {
      if (!returnSwapped) {
        if (modeT < RETURN_DARKEN_DUR) {
          journeyFade = smootherstep(clamp01(modeT / RETURN_DARKEN_DUR));
          return;
        }
        returnSwapped = true;
        modeT = RETURN_DARKEN_DUR;
        camera.position.copy(savedCamPos);
        controls.target.copy(savedCamTarget);
        camera.quaternion.copy(savedCamQuat);
        tree.star.visible = true;
        leo.setReveal(0);
        leo.group.visible = false;
        comet.group.visible = false;
        journeyFade = 1;
        return;
      }
      const k = clamp01((modeT - RETURN_DARKEN_DUR) / RETURN_REVEAL_DUR);
      journeyFade = 1 - smootherstep(k);
      if (k >= 1) finishReturn();
    }
  };

  // ---- Cabin transition: dive into the little house, then live inside ----
  const startCabinEntry = () => {
    if (mode !== "idle" || cabinPhase !== "none") return;
    if (!cabin) cabin = createCabinScene();
    cabin.resize(res.iw / res.ih);

    cabinSavedPos.copy(camera.position);
    cabinSavedTarget.copy(controls.target);
    cabinSavedAutoRotate = controls.autoRotate;

    controls.enabled = false;
    controls.autoRotate = false;
    cabinPhase = "enter";
    cabinT = 0;
    cabinFade = 0;
    doorHover = false;
    canvas.style.cursor = "default";
    playSfx("cabinEnter");
    options.onScenarioChange?.(true);
  };

  const startCabinExit = () => {
    if (cabinPhase !== "inside") return;
    cabinPhase = "exit";
    cabinT = 0;
    cabinFade = 0;
    doorHover = false;
    if (cabinInsideNotified) {
      cabinInsideNotified = false;
      options.onCabinChange?.(false);
    }
    canvas.style.cursor = "default";
    playSfx("cabinExit");
  };

  const tickCabin = (dt: number) => {
    if (cabinPhase === "none") return;
    cabinT += dt;

    if (cabinPhase === "enter") {
      const k = clamp01(cabinT / CABIN_ENTER_DUR);
      const ease = smootherstep(k);
      camera.position.copy(cabinSavedPos).lerp(forest.cabin.approachPos, ease);
      camera.position.y += Math.sin(Math.PI * ease) * 0.45;
      tmpTarget
        .copy(cabinSavedTarget)
        .lerp(forest.cabin.approachTarget, smoothstep(0.05, 0.95, k));
      camera.lookAt(tmpTarget);
      cabinFade = smoothstep(0.2, 0.94, k);

      if (k >= 1) {
        cabinPhase = "reveal";
        cabinT = 0;
        cabinFade = 1;
        const grid = cabinGridSize();
        setRenderGrid(grid.w, grid.h);
      }
      return;
    }

    if (cabinPhase === "reveal") {
      // A short breath of black lets the door close behind us before the
      // warm interior fades up.
      const hold = 0.14;
      const k = clamp01((cabinT - hold) / (CABIN_REVEAL_DUR - hold));
      cabinFade = 1 - smootherstep(k);
      if (k >= 1) {
        cabinPhase = "inside";
        cabinFade = 0;
        cabinInsideNotified = true;
        options.onCabinChange?.(true);
      }
      return;
    }

    if (cabinPhase === "inside") {
      cabinFade = 0;
      return;
    }

    if (cabinPhase === "exit") {
      const k = clamp01(cabinT / CABIN_EXIT_DUR);
      cabinFade = smootherstep(k);
      if (k >= 1) {
        cabinPhase = "return";
        cabinT = 0;
        cabinFade = 1;
        setRenderGrid(res.iw, res.ih);
        camera.position.copy(cabinSavedPos);
        controls.target.copy(cabinSavedTarget);
        camera.lookAt(cabinSavedTarget);
        shared.uCameraPos.value.copy(camera.position);
      }
      return;
    }

    const k = clamp01(cabinT / CABIN_RETURN_DUR);
    cabinFade = 1 - smootherstep(k);
    camera.position.copy(cabinSavedPos);
    camera.lookAt(cabinSavedTarget);
    if (k >= 1) {
      cabinPhase = "none";
      cabinFade = 0;
      controls.enabled = true;
      controls.autoRotate = cabinSavedAutoRotate;
      controls.update();
      options.onScenarioChange?.(false);
    }
  };

  // ---- Snow-globe transition: a cinematic dive into the little dome ----
  const startGlobeEntry = () => {
    if (mode !== "idle" || cabinPhase !== "none" || globePhase !== "none") return;
    if (!snowGlobeHit) return;
    if (!globe) globe = createGlobeScene();
    globe.resize(res.iw / res.ih);

    globeSavedPos.copy(camera.position);
    globeSavedTarget.copy(controls.target);
    globeSavedAutoRotate = controls.autoRotate;

    globeApproachTarget.copy(snowGlobeHit.center);
    globeApproachDir.copy(globeSavedPos).sub(globeApproachTarget);
    if (globeApproachDir.lengthSq() < 0.0001) globeApproachDir.set(0, 0.22, 1);
    globeApproachDir.normalize();
    globeApproachPos
      .copy(globeApproachTarget)
      .addScaledVector(globeApproachDir, 1.28);
    globeApproachPos.y += 0.16;

    controls.enabled = false;
    controls.autoRotate = false;
    globePhase = "enter";
    globeT = 0;
    globeFade = 0;
    globeInsideNotified = false;
    canvas.style.cursor = "default";
    playSfx("globeEnter");
    options.onScenarioChange?.(true);
  };

  const startGlobeExit = () => {
    if (globePhase !== "inside") return;
    globePhase = "exit";
    globeT = 0;
    globeFade = 0;
    if (globeInsideNotified) {
      globeInsideNotified = false;
      options.onGlobeChange?.(false);
    }
    canvas.style.cursor = "default";
    playSfx("globeExit");
  };

  const tickGlobe = (dt: number) => {
    if (globePhase === "none") return;
    globeT += dt;

    if (globePhase === "enter") {
      const k = clamp01(globeT / GLOBE_ENTER_DUR);
      const ease = smootherstep(k);
      camera.position.copy(globeSavedPos).lerp(globeApproachPos, ease);
      camera.position.y += Math.sin(Math.PI * ease) * 0.18;
      tmpTarget
        .copy(globeSavedTarget)
        .lerp(globeApproachTarget, smoothstep(0.02, 0.94, k));
      camera.lookAt(tmpTarget);
      globeFade = smoothstep(0.22, 0.94, k);

      if (k >= 1) {
        globePhase = "reveal";
        globeT = 0;
        globeFade = 1;
        const grid = globeGridSize();
        setRenderGrid(grid.w, grid.h);
      }
      return;
    }

    if (globePhase === "reveal") {
      const hold = 0.16;
      const k = clamp01((globeT - hold) / (GLOBE_REVEAL_DUR - hold));
      globeFade = 1 - smootherstep(k);
      if (k >= 1) {
        globePhase = "inside";
        globeFade = 0;
        globeInsideNotified = true;
        options.onGlobeChange?.(true);
      }
      return;
    }

    if (globePhase === "inside") {
      globeFade = 0;
      return;
    }

    if (globePhase === "exit") {
      const k = clamp01(globeT / GLOBE_EXIT_DUR);
      globeFade = smootherstep(k);
      if (k >= 1) {
        globePhase = "return";
        globeT = 0;
        globeFade = 1;
        setRenderGrid(res.iw, res.ih);
        camera.position.copy(globeSavedPos);
        controls.target.copy(globeSavedTarget);
        camera.lookAt(globeSavedTarget);
        shared.uCameraPos.value.copy(camera.position);
      }
      return;
    }

    const k = clamp01(globeT / GLOBE_RETURN_DUR);
    globeFade = 1 - smootherstep(k);
    camera.position.copy(globeSavedPos);
    camera.lookAt(globeSavedTarget);
    if (k >= 1) {
      globePhase = "none";
      globeFade = 0;
      controls.enabled = true;
      controls.autoRotate = globeSavedAutoRotate;
      controls.update();
      options.onScenarioChange?.(false);
    }
  };

  // ---- Sky view: looking through the yard telescope opens the full-sky show ----
  const startSkyEntry = () => {
    if (mode !== "idle" || cabinPhase !== "none" || globePhase !== "none" || skyPhase !== "none") return;
    if (!skyShow) {
      skyShow = createSkyShowScene(shared, {
        onSignReveal: options.onSignReveal,
        onSupernovaChange: options.onSupernovaChange,
      });
    }
    skyShow.cancelSupernova();
    skyShow.setMoonScale(moonShown);
    skyShow.resize(res.iw / res.ih);

    skySavedPos.copy(camera.position);
    skySavedTarget.copy(controls.target);
    skySavedAutoRotate = controls.autoRotate;

    skyYaw = SKY_BASE_YAW;
    skyYawTarget = SKY_BASE_YAW;
    skyPitch = SKY_BASE_PITCH;
    skyPitchTarget = SKY_BASE_PITCH;
    skyDragging = false;
    skyFov = SKY_BASE_FOV;
    skyFovTarget = SKY_BASE_FOV;
    skyPointers.clear();
    skyPinchDist = 0;
    skyShow.setPointer(0, 0, false);
    lastSkyZoomSent = skyZoomFromFov(SKY_BASE_FOV);
    lastZoomSfx = lastSkyZoomSent;
    lastZoomTickMs = performance.now();
    options.onSkyZoom?.(lastSkyZoomSent);

    controls.enabled = false;
    controls.autoRotate = false;
    skyPhase = "enter";
    skyT = 0;
    skyFade = 0;
    skyInsideNotified = false;
    canvas.style.cursor = "default";
    playSfx("skyEnter");
    options.onScenarioChange?.(true);
  };

  const setSkyZoom = (zoom: number) => {
    if (skyPhase !== "inside") return;
    skyFovTarget = skyFovFromZoom(zoom);
  };

  const focusPlanet = (id: PlanetId) => {
    if (skyPhase !== "inside") return;
    const angles = skyShow?.getPlanetLookAngles(id);
    if (!angles) return;
    playSfx("planet");
    skyYawTarget = THREE.MathUtils.clamp(
      angles.yaw,
      SKY_BASE_YAW - SKY_YAW_LIMIT,
      SKY_BASE_YAW + SKY_YAW_LIMIT,
    );
    skyPitchTarget = THREE.MathUtils.clamp(
      angles.pitch,
      SKY_MIN_PITCH,
      SKY_MAX_PITCH,
    );
  };

  const startSupernova = () => {
    if (skyPhase !== "inside" || !skyShow) return false;
    const started = skyShow.startSupernova(skyYaw, skyPitch);
    if (started) playSfx("supernova");
    return started;
  };

  const startSkyExit = () => {
    if (skyPhase !== "inside") return;
    skyShow?.cancelSupernova();
    skyPhase = "exit";
    skyT = 0;
    skyFade = 0;
    skyDragging = false;
    skyShow?.setPointer(0, 0, false);
    if (skyInsideNotified) {
      skyInsideNotified = false;
      options.onSkyChange?.(false);
    }
    canvas.style.cursor = "default";
    playSfx("skyExit");
  };

  const tickSky = (dt: number, elapsed: number) => {
    if (skyPhase === "none") return;
    skyT += dt;

    const smooth = 1 - Math.exp(-dt * 7);
    skyYaw += (skyYawTarget - skyYaw) * smooth;
    skyPitch += (skyPitchTarget - skyPitch) * smooth;
    skyFov += (skyFovTarget - skyFov) * (1 - Math.exp(-dt * 10));
    if (skyShow) skyShow.setFov(skyFov);

    if (skyPhase === "inside") {
      const zoomNow = skyZoomFromFov(skyFovTarget);
      if (Math.abs(zoomNow - lastSkyZoomSent) >= 0.01) {
        lastSkyZoomSent = zoomNow;
        options.onSkyZoom?.(zoomNow);
      }
      const nowMs = performance.now();
      if (Math.abs(zoomNow - lastZoomSfx) > 0.035 && nowMs - lastZoomTickMs > 90) {
        lastZoomSfx = zoomNow;
        lastZoomTickMs = nowMs;
        playSfx("zoom");
      }
    }

    if (skyPhase === "enter") {
      const k = clamp01(skyT / SKY_ENTER_DUR);
      skyFade = smootherstep(k);
      if (k >= 1) {
        skyPhase = "reveal";
        skyT = 0;
        skyFade = 1;
        setRenderGrid(res.iw, res.ih);
        skyShow?.begin(elapsed);
      }
      return;
    }

    if (skyPhase === "reveal") {
      const hold = 0.12;
      const k = clamp01((skyT - hold) / (SKY_REVEAL_DUR - hold));
      skyFade = 1 - smootherstep(k);
      if (k >= 1) {
        skyPhase = "inside";
        skyFade = 0;
        skyInsideNotified = true;
        options.onSkyChange?.(true);
      }
      return;
    }

    if (skyPhase === "inside") {
      skyFade = 0;
      return;
    }

    if (skyPhase === "exit") {
      const k = clamp01(skyT / SKY_EXIT_DUR);
      skyFade = smootherstep(k);
      if (k >= 1) {
        skyPhase = "return";
        skyT = 0;
        skyFade = 1;
        setRenderGrid(res.iw, res.ih);
        camera.position.copy(skySavedPos);
        controls.target.copy(skySavedTarget);
        camera.lookAt(skySavedTarget);
        shared.uCameraPos.value.copy(camera.position);
      }
      return;
    }

    const k = clamp01(skyT / SKY_RETURN_DUR);
    skyFade = 1 - smootherstep(k);
    camera.position.copy(skySavedPos);
    camera.lookAt(skySavedTarget);
    if (k >= 1) {
      skyPhase = "none";
      skyFade = 0;
      controls.enabled = true;
      controls.autoRotate = skySavedAutoRotate;
      controls.update();
      options.onScenarioChange?.(false);
    }
  };

  // ---- Tap / click the props: short press without drag triggers their pop ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();

  // ---- Click occlusion ----
  // Props are picked through generous spheres, which would otherwise let a
  // click on foreground branches trigger whatever is hidden behind them.
  // Collect the solid (opaque) meshes of the diorama once, then on each pick
  // reject it when one of those surfaces sits in front of the sphere's entry.
  const solidMeshes: THREE.Mesh[] = [];
  const gatherSolid = (obj: THREE.Object3D) => {
    if (!obj.visible) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const seeThrough = mats.some(
        (m) => m.transparent || m.blending !== THREE.NormalBlending,
      );
      if (!seeThrough) solidMeshes.push(mesh);
    }
    for (const child of obj.children) gatherSolid(child);
  };
  for (const root of [terrain, snowMounds, tree.group, gifts, props.group, forest.group, frozenLake]) {
    gatherSolid(root);
  }

  const isHiddenBehindScene = (entryPoint: THREE.Vector3) => {
    const pickDist = entryPoint.distanceTo(raycaster.ray.origin);
    const hits = raycaster.intersectObjects(solidMeshes, false);
    return hits.length > 0 && hits[0].distance < pickDist - 0.05;
  };
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
    // First gesture: wake the scene ambience under the current scenario.
    if (!ambienceOn) {
      ambienceOn = true;
      beginAmbience("yard");
    }
    // A selection left behind by an overlay would turn this drag into a
    // text-selection gesture and steal the orbit.
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) selection.removeAllRanges();
    if (skyPhase === "inside") {
      skyPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      skyPinchDist = 0;
      skyDragging = skyPointers.size < 2;
      skyLastX = e.clientX;
      skyLastY = e.clientY;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        skyShow?.setPointer(nx, ny, true);
      }
    } else {
      skyDragging = false;
    }
  };

  const toNdc = (clientX: number, clientY: number, rect: DOMRect) => {
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  };

  const projectToScreen = (world: THREE.Vector3, rect: DOMRect, out: { x: number; y: number }) => {
    tmpVec.copy(world).project(camera);
    out.x = (tmpVec.x * 0.5 + 0.5) * rect.width;
    out.y = (-tmpVec.y * 0.5 + 0.5) * rect.height;
    return tmpVec.z <= 1;
  };

  const screenPt = { x: 0, y: 0 };
  const pickLeoStar = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const hitRadius = Math.max(22, 0.036 * Math.min(rect.width, rect.height));
    let best: { id: string; position: THREE.Vector3 } | null = null;
    let bestD = hitRadius;
    for (const hit of leo.getHits()) {
      if (!projectToScreen(hit.position, rect, screenPt)) continue;
      const d = Math.hypot(screenPt.x - px, screenPt.y - py);
      if (d < bestD) {
        bestD = d;
        best = hit;
      }
    }
    return best;
  };

  const isNearTreeStar = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (!projectToScreen(tree.starPos, rect, screenPt)) return false;
    const r =
      Math.max(26, 0.05 * Math.min(rect.width, rect.height)) * (1 + 0.12 * starClicks);
    return Math.hypot(screenPt.x - (clientX - rect.left), screenPt.y - (clientY - rect.top)) <= r;
  };

  const isNearCabin = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    toNdc(clientX, clientY, rect);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectSphere(cabinHitSphere, hitPoint) !== null;
  };

  const isNearSnowGlobe = (clientX: number, clientY: number) => {
    if (!snowGlobeSphere) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    toNdc(clientX, clientY, rect);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectSphere(snowGlobeSphere, hitPoint) !== null;
  };

  const isNearOlafLetter = (clientX: number, clientY: number) => {
    if (!olafLetterSphere) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    toNdc(clientX, clientY, rect);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectSphere(olafLetterSphere, hitPoint) !== null;
  };

  // This envelope lives behind the house, so it only counts as a hover target
  // once the camera has orbited far enough to actually see it.
  const isNearCabinLetter = (clientX: number, clientY: number) => {
    if (!cabinLetterSphere) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    toNdc(clientX, clientY, rect);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectSphere(cabinLetterSphere, hitPoint)) return false;
    return !isHiddenBehindScene(hitPoint);
  };

  // The moon sits far behind everything, so a click only counts when no solid
  // surface of the diorama stands in front of it.
  const isNearMoon = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    toNdc(clientX, clientY, rect);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectSphere(moonSphere, hitPoint)) return false;
    return !isHiddenBehindScene(hitPoint);
  };

  const growMoon = () => {
    if (moonClicks >= MOON_STEPS) {
      // Already huge: a small shiver acknowledges the tap without growing.
      moonKick = 0.7;
      playSfx("moon", { step: MOON_STEPS - 1 });
      return;
    }
    moonClicks += 1;
    moonKick = 1;
    playSfx("moon", { step: moonClicks - 1 });
  };

  const handleStarClick = () => {
    if (mode !== "idle") return;
    const clickIndex = starClicks + 1;
    starClicks = clickIndex;
    starKick = 1;
    starCharge.burst(clickIndex);
    if (clickIndex >= STAR_CLICKS_TO_LAUNCH) {
      playSfx("starBurst");
      startJourney();
    } else {
      playSfx("star", { step: clickIndex - 1 });
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (skyPhase !== "none") {
      if (skyPhase === "inside") {
        const rect = canvas.getBoundingClientRect();
        skyPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (skyPointers.size >= 2) {
          // Two-finger pinch: fingers apart zoom in (smaller fov).
          const pts = [...skyPointers.values()];
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (skyPinchDist > 0 && d > 1) {
            const ratio = skyPinchDist / d;
            skyFovTarget = Math.min(
              SKY_MAX_FOV,
              Math.max(SKY_MIN_FOV, skyFovTarget * Math.pow(ratio, 1.4)),
            );
          }
          skyPinchDist = d;
          skyDragging = false;
          skyLastX = e.clientX;
          skyLastY = e.clientY;
        } else if (skyDragging && rect.height > 0) {
          // Use the current vertical FOV so drag keeps the same feel at any zoom.
          const k =
            (2 * Math.tan(THREE.MathUtils.degToRad(skyFov * 0.5))) / rect.height;
          skyYawTarget = Math.min(
            SKY_BASE_YAW + SKY_YAW_LIMIT,
            Math.max(SKY_BASE_YAW - SKY_YAW_LIMIT, skyYawTarget + (e.clientX - skyLastX) * k),
          );
          skyPitchTarget = Math.min(
            SKY_MAX_PITCH,
            Math.max(SKY_MIN_PITCH, skyPitchTarget + (e.clientY - skyLastY) * k),
          );
          skyLastX = e.clientX;
          skyLastY = e.clientY;
        }
        if (rect.width > 0 && rect.height > 0) {
          toNdc(e.clientX, e.clientY, rect);
          skyShow?.setPointer(ndc.x, ndc.y, true);
          const hover = skyShow?.hoverAt(ndc.x, ndc.y) ?? null;
          canvas.style.cursor = hover ? "pointer" : skyDragging ? "grabbing" : "grab";
        } else {
          canvas.style.cursor = skyDragging ? "grabbing" : "grab";
        }
      } else {
        canvas.style.cursor = "default";
      }
      return;
    }
    if (globePhase === "inside") {
      const hit =
        globe?.isPointOnGlobe(e.clientX, e.clientY, canvas.getBoundingClientRect()) ?? false;
      canvas.style.cursor = hit ? "pointer" : "";
      return;
    }
    if (globePhase !== "none") {
      canvas.style.cursor = "default";
      return;
    }
    if (cabinPhase === "inside") {
      const hit = cabin?.isDoorAt(e.clientX, e.clientY, canvas.getBoundingClientRect()) ?? false;
      if (hit !== doorHover) doorHover = hit;
      canvas.style.cursor = hit ? "pointer" : "";
      return;
    }
    if (cabinPhase !== "none") {
      canvas.style.cursor = "default";
      return;
    }

    if (mode === "leo") {
      const hit = pickLeoStar(e.clientX, e.clientY);
      const id = hit?.id ?? null;
      if (id !== hoverStar) {
        hoverStar = id;
        leo.setHover(hoverStar);
      }
      canvas.style.cursor = hoverStar ? "pointer" : "default";
    } else if (mode === "idle") {
      const overStar = isNearTreeStar(e.clientX, e.clientY);
      const overCabin = !overStar && isNearCabin(e.clientX, e.clientY);
      const overGlobe =
        !overStar && !overCabin && isNearSnowGlobe(e.clientX, e.clientY);
      const overMoon =
        !overStar && !overCabin && !overGlobe && isNearMoon(e.clientX, e.clientY);
      const overLetter =
        !overStar &&
        !overCabin &&
        !overGlobe &&
        !overMoon &&
        isNearOlafLetter(e.clientX, e.clientY);
      const overCabinLetter =
        !overStar &&
        !overCabin &&
        !overGlobe &&
        !overMoon &&
        !overLetter &&
        isNearCabinLetter(e.clientX, e.clientY);
      canvas.style.cursor =
        overStar ||
        overCabin ||
        overGlobe ||
        overMoon ||
        overLetter ||
        overCabinLetter
          ? "pointer"
          : "";
    }
  };

  const onPointerLeave = () => {
    if (mode === "leo" && hoverStar) {
      hoverStar = null;
      leo.setHover(null);
    }
    skyDragging = false;
    skyPointers.clear();
    skyPinchDist = 0;
    skyShow?.setPointer(0, 0, false);
    doorHover = false;
    canvas.style.cursor = "";
  };

  const onPointerUp = (e: PointerEvent) => {
    if (skyPhase === "inside") {
      skyPointers.delete(e.pointerId);
      skyPinchDist = 0;
      skyDragging = skyPointers.size >= 1;
      const rest = skyPointers.values().next().value;
      if (rest) {
        skyLastX = rest.x;
        skyLastY = rest.y;
      }
      // A lifted finger no longer hovers over the aurora.
      if (skyPointers.size === 0 && e.pointerType !== "mouse") {
        skyShow?.setPointer(0, 0, false);
      }
      // Short tap without dragging: try to catch a falling star or reveal the
      // hidden name of a constellation or planet.
      if (
        skyPointers.size === 0 &&
        performance.now() - downTime <= 500 &&
        Math.hypot(e.clientX - downX, e.clientY - downY) <= 12
      ) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          toNdc(e.clientX, e.clientY, rect);
          if (skyShow?.tapSignAt(ndc.x, ndc.y)) return;
          const picked = skyShow?.pick(ndc.x, ndc.y) ?? null;
          if (picked) {
            if (picked.kind === "wish") {
              canvas.style.cursor = "grab";
              playSfx("wish");
            } else if (picked.kind === "planet") {
              playSfx("planet");
            } else {
              playSfx("myth");
            }
            options.onSkyPick?.(picked);
          }
        }
      }
      return;
    }
    if (skyPhase !== "none") return;

    if (performance.now() - downTime > 500) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) return;

    if (globePhase === "inside") {
      if (globe?.isPointOnGlobe(e.clientX, e.clientY, canvas.getBoundingClientRect())) {
        const now = performance.now();
        // A short cooldown keeps repeated taps from stacking shakes and chimes.
        if (now - lastGlobeShake > 320) {
          lastGlobeShake = now;
          globe.shake();
          playSfx("globeShake");
        }
      }
      return;
    }
    if (globePhase !== "none") return;
    if (cabinPhase === "inside") {
      if (cabin?.isDoorAt(e.clientX, e.clientY, canvas.getBoundingClientRect())) {
        startCabinExit();
      }
      return;
    }
    if (cabinPhase !== "none") return;

    if (mode === "leo") {
      const hit = pickLeoStar(e.clientX, e.clientY);
      if (!hit) return;
      if (selectedStar !== hit.id) {
        selectedStar = hit.id;
        leo.setSelected(hit.id);
        options.onSelectStar?.(hit.id);
        playSfx("select");
      }
      return;
    }
    if (mode !== "idle") return;

    const rect = canvas.getBoundingClientRect();
    toNdc(e.clientX, e.clientY, rect);
    raycaster.setFromCamera(ndc, camera);

    // Tree topper outranks props: needs repeated taps to charge before launch
    const starSphere = new THREE.Sphere(tree.starPos, 1.7 * (1 + 0.14 * starClicks));
    if (
      raycaster.ray.intersectSphere(starSphere, hitPoint) &&
      !isHiddenBehindScene(hitPoint)
    ) {
      handleStarClick();
      return;
    }

    if (
      raycaster.ray.intersectSphere(cabinHitSphere, hitPoint) &&
      !isHiddenBehindScene(hitPoint)
    ) {
      startCabinEntry();
      return;
    }

    if (
      snowGlobeSphere &&
      raycaster.ray.intersectSphere(snowGlobeSphere, hitPoint) &&
      !isHiddenBehindScene(hitPoint)
    ) {
      startGlobeEntry();
      return;
    }

    if (
      raycaster.ray.intersectSphere(moonSphere, hitPoint) &&
      !isHiddenBehindScene(hitPoint)
    ) {
      growMoon();
      return;
    }

    let best: { hit: PropHit; dist: number } | null = null;
    for (const hit of props.hits) {
      const sphere = new THREE.Sphere(hit.center, hit.radius);
      const p = raycaster.ray.intersectSphere(sphere, hitPoint);
      if (!p) continue;
      const d = p.distanceTo(raycaster.ray.origin);
      if (best && d >= best.dist) continue;
      if (isHiddenBehindScene(p)) continue;
      best = { hit, dist: d };
    }
    const hit = best?.hit;
    if (!hit) return;
    hit.pop();
    if (hit.id === "radio") {
      radioOn = !radioOn;
      props.setRadioActive(radioOn);
      options.onRadioToggle?.(radioOn);
      playSfx(radioOn ? "radioOn" : "radioOff");
    } else if (hit.id === "mailbox") {
      playSfx("mailbox");
      options.onOpenLetter?.("natal");
    } else if (hit.id === "treeLetter") {
      playSfx("mail");
      options.onOpenLetter?.("tree");
    } else if (hit.id === "olafLetter") {
      playSfx("mail");
      options.onOpenOlafLetter?.();
    } else if (hit.id === "cabinLetter") {
      playSfx("mail");
      options.onOpenCabinLetter?.();
    } else if (hit.id === "olaf") {
      playOlafVoice();
    } else if (hit.id === "telescope") {
      startSkyEntry();
    } else if (hit.id === "rose") {
      window.location.assign("https://itzminibr.github.io/rosa/");
    } else if (hit.id === "nerdToys") {
      playSfx("pop");
      options.onNerdTap?.();
    } else {
      playSfx("pop");
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (skyPhase !== "inside") return;
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0018);
    skyFovTarget = Math.min(SKY_MAX_FOV, Math.max(SKY_MIN_FOV, skyFovTarget * factor));
  };

  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  // ---- Loop ----
  const clock = new THREE.Clock();
  let elapsed = 0;
  let raf = 0;
  let disposed = false;
  const camPos = new THREE.Vector3();
  const baseCamQuat = new THREE.Quaternion();
  const baseCamPos = new THREE.Vector3().copy(camera.position);

  const frame = () => {
    if (disposed || document.hidden) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);

    const dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;
    shared.uTime.value = elapsed;

    tickJourney(dt, elapsed);
    tickCabin(dt);
    tickGlobe(dt);
    tickSky(dt, elapsed);

    if (ambienceOn) {
      let bed: AmbienceMode = "yard";
      if (cabinPhase === "enter" || cabinPhase === "reveal" || cabinPhase === "inside") {
        bed = "cabin";
      } else if (globePhase === "enter" || globePhase === "reveal" || globePhase === "inside") {
        bed = "globe";
      } else if (skyPhase === "enter" || skyPhase === "reveal" || skyPhase === "inside") {
        bed = "sky";
      } else if (mode === "ascend" || mode === "flyby" || mode === "leo") {
        bed = "leo";
      } else if (mode === "returnFade" && !returnSwapped) {
        bed = "leo";
      }
      setAmbience(bed);
    }

    if (controls.enabled) controls.update();
    // Capture the clean pose AFTER orbit/zoom input so wheel zoom survives.
    baseCamPos.copy(camera.position);
    baseCamQuat.copy(camera.quaternion);

    // Music blend: 0 while the radio is off, 1 while it plays.
    const zoomTarget = radioOn ? 1 : 0;
    zoomBlend += (zoomTarget - zoomBlend) * (1 - Math.exp(-dt * 6));
    if (!radioOn && zoomBlend < 0.001) zoomBlend = 0;

    // Gentle camera dance, only while the radio music is active.
    const dancePitch =
      (Math.sin(elapsed * 0.52) * 0.014 + Math.sin(elapsed * 0.83 + 1.3) * 0.006) * zoomBlend;
    const danceYaw =
      (Math.sin(elapsed * 0.37 + 0.6) * 0.022 + Math.sin(elapsed * 0.61 + 2.2) * 0.008) * zoomBlend;
    const danceRoll = Math.sin(elapsed * 0.45 + 1.9) * 0.016 * zoomBlend;

    // Radio beat zoom: dolly in/out on the bass pulse.
    const rawPulse = radioOn ? (options.getRadioPulse?.() ?? 0) : 0;
    const clampedPulse = Math.max(0, Math.min(1, rawPulse));
    zoomPulse += (clampedPulse - zoomPulse) * (1 - Math.exp(-dt * 24));
    const zoomDist =
      mode === "ascend" || mode === "returnFade"
        ? 21
        : camera.position.distanceTo(controls.target);
    const dolly = zoomPulse * zoomDist * 0.055 * zoomBlend;

    // The cabin, the snow globe and the sky show own the camera completely;
    // no music sway there.
    if (cabinPhase === "none" && globePhase === "none" && skyPhase === "none") {
      camera.rotateX(dancePitch);
      camera.rotateY(danceYaw);
      camera.rotateZ(danceRoll);
      camera.translateZ(-dolly);
    }

    camera.getWorldPosition(camPos);
    shared.uCameraPos.value.copy(camPos);

    // Keep the pixel-art texels the same size ON the objects at any zoom:
    // getting closer lowers the internal render resolution proportionally,
    // so blocks grow on screen instead of the scene looking higher-res.
    const zoomRef = 21;
    const zoomFactor = Math.min(
      1,
      Math.max(0.42, Math.round(camera.position.distanceTo(controls.target) / zoomRef / 0.06) * 0.06),
    );
    const nextW = Math.max(40, Math.floor(res.iw * zoomFactor));
    const nextH = Math.max(30, Math.round((nextW * res.ih) / res.iw));
    const globeFullView =
      globePhase === "reveal" || globePhase === "inside" || globePhase === "exit";

    if (globePhase === "none" && cabinPhase === "none" && skyPhase === "none") {
      if (nextW !== dynW || nextH !== dynH) {
        dynW = nextW;
        dynH = nextH;
        post.setSize(nextW, nextH);
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
      }
    } else {
      const cabinView =
        !globeFullView &&
        (cabinPhase === "reveal" || cabinPhase === "inside" || cabinPhase === "exit");
      const grid = globeFullView
        ? globeGridSize()
        : cabinView
          ? cabinGridSize()
          : { w: res.iw, h: res.ih };
      if (dynW !== grid.w || dynH !== grid.h) {
        setRenderGrid(grid.w, grid.h);
      }
    }

    // Star charge visuals: steady growth per tap plus a springy kick.
    starKick *= Math.exp(-dt * 6.2);
    if (starKick < 0.001) starKick = 0;
    const starScale =
      STAR_BASE_SCALE * (1 + 0.15 * starClicks) * (1 + 0.18 * starKick);
    tree.star.scale.setScalar(starScale);
    tree.star.rotation.z = Math.sin(elapsed * 34) * 0.22 * starKick;

    // Moon growth: ease towards the size earned by the taps, plus a springy kick.
    const moonTarget = Math.pow(MOON_STEP_SCALE, moonClicks);
    moonScale += (moonTarget - moonScale) * (1 - Math.exp(-dt * 6));
    if (Math.abs(moonTarget - moonScale) < 0.001) moonScale = moonTarget;
    moonKick *= Math.exp(-dt * 5.5);
    if (moonKick < 0.001) moonKick = 0;
    const moonNow = moonScale * (1 + 0.07 * moonKick);
    if (Math.abs(moonNow - moonShown) > 0.0005) {
      moonShown = moonNow;
      sky.moon.setScale(moonNow);
      skyShow?.setMoonScale(moonNow);
      moonSphere.radius = sky.moon.radius * moonNow * 1.1;
    }

    const renderingCabin =
      cabinPhase === "reveal" || cabinPhase === "inside" || cabinPhase === "exit";
    const renderingGlobe =
      globePhase === "reveal" || globePhase === "inside" || globePhase === "exit";
    const renderingSky =
      skyPhase === "reveal" || skyPhase === "inside" || skyPhase === "exit";
    // The little moon stickers only read once the moon is large enough;
    // skip their GIF decode/animation work until then (and while the main
    // scene is not the one on screen).
    sky.moonGifs.update(
      dt,
      camera,
      !renderingCabin && !renderingGlobe && !renderingSky && moonNow > 1.15,
    );

    // Gentle breathing of the local lights (the star light brightens with charge)
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const wave = 0.76 + 0.3 * Math.sin(elapsed * lightSpeed[i] + lightPhase[i]);
      const boost = i === 0 ? 1 + 0.16 * starClicks + 0.9 * starKick : 1;
      shared.uLightIntensity.value[i] = lightBase[i] * wave * boost;
    }

    // Star topper pulse (charge brightens the glow)
    const starBreath = 0.78 + 0.42 * (0.5 + 0.5 * Math.sin(elapsed * 1.6));
    tree.starEmissive.value = starBreath * (1 + 0.24 * starClicks + 1.2 * starKick);

    // Yard fireworks belong to the tree scene only: hide and clear them the
    // moment the player leaves (Leo flight, cabin, snow globe or sky show).
    const mainFireworksLive =
      mode === "idle" &&
      cabinPhase === "none" &&
      globePhase === "none" &&
      skyPhase === "none";
    if (mainFireworksLive) {
      if (!fireworks.group.visible) fireworks.group.visible = true;
    } else if (fireworks.group.visible) {
      fireworks.group.visible = false;
      fireworks.suspend(elapsed);
    }

    if (renderingGlobe && globe) {
      globe.update(elapsed, dt);
    } else if (renderingCabin && cabin) {
      cabin.update(elapsed, dt);
    } else if (renderingSky && skyShow) {
      skyShow.update(elapsed, dt, skyYaw, skyPitch);
    } else {
      props.update(elapsed);
      if (
        mode === "idle" &&
        cabinPhase === "none" &&
        globePhase === "none" &&
        skyPhase === "none" &&
        props.getNerdBubbleAnchor(tmpNerdBubble)
      ) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          camera.updateMatrixWorld();
          if (projectToScreen(tmpNerdBubble, rect, screenPt)) {
            options.onNerdBubbleMove?.(rect.left + screenPt.x, rect.top + screenPt.y);
          }
        }
      }
      santa.update(elapsed, dt);
      if (fireworks.group.visible) fireworks.update(elapsed, camera);
      starCharge.update(elapsed);
      leo.update(elapsed, dt, camera);
    }

    // Edge fog only while the radio track is on (smooth fade in/out).
    const fogTarget = radioOn ? 1 : 0;
    fogBlend += (fogTarget - fogBlend) * (1 - Math.exp(-dt * 4.5));
    if (!radioOn && fogBlend < 0.001) fogBlend = 0;

    if (renderingGlobe && globe) {
      post.render(globe.scene, globe.camera, elapsed, 0, 0, globeFade);
    } else if (renderingCabin && cabin) {
      post.render(cabin.scene, cabin.camera, elapsed, 0, 0, cabinFade);
    } else if (renderingSky && skyShow) {
      // No ordered dithering in the open sky: on the dark gradient the bayer
      // pattern reads as a checkerboard texture instead of subtle stippling.
      post.render(skyShow.scene, skyShow.camera, elapsed, 0, 0, skyFade, 0);
    } else {
      // During the globe's dive-in and zoom-out the main scene fades to black,
      // so it borrows the globe fade for those frames.
      const sceneFade = Math.max(cabinFade, globeFade, skyFade, journeyFade);
      post.render(scene, camera, elapsed, fogBlend, radioOn ? zoomPulse : 0, sceneFade);
    }

    // Undo this frame's sway / beat dolly after rendering so pointer raycasts
    // and OrbitControls always see the clean camera next frame.
    camera.position.copy(baseCamPos);
    camera.quaternion.copy(baseCamQuat);
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      clock.stop();
    } else if (!disposed && !raf) {
      clock.start();
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  if (!document.hidden) frame();

  const dispose = () => {
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (ambienceOn) {
      ambienceOn = false;
      stopAmbience();
    }
    cancelAnimationFrame(raf);
    window.clearTimeout(resizeTimer);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("orientationchange", onResize);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("wheel", onWheel);
    controls.dispose();
    cabin?.dispose();
    globe?.dispose();
    skyShow?.dispose();
    post.dispose();

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });

    renderer.dispose();
  };

  return {
    dispose,
    returnToTree,
    exitCabin: startCabinExit,
    exitGlobe: startGlobeExit,
    exitSky: startSkyExit,
    setSkyZoom,
    focusPlanet,
    startSupernova,
    releaseInput,
  };
}
