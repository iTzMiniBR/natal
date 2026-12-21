import * as THREE from "three";
import { COLORS } from "../palette";
import type { SharedUniforms } from "../shaders/common";
import { createSky } from "../scene/sky";
import { createShootingStars } from "../scene/shootingStars";
import { createFireworks } from "../scene/fireworks";
import { getTelescopePlacement } from "../scene/forest";
import { clamp01 } from "../utils";
import { playSfx } from "../sfx";
import { createHotAirBalloon } from "./hotAirBalloon";
import { createMythConstellations } from "./mythConstellation";
import { createWinterLake } from "./winterLake";
import { createYearSign } from "./yearSign";
import { createFireworkRacks } from "./fireworkRacks";
import { createCabinSkeleton } from "./skeletonSticker";
import { createReindeerLights } from "./reindeerLights";
import { createPlanets } from "./planets";
import { createSupernova } from "./supernova";
import type { PlanetId } from "../planets";

const telescopePose = getTelescopePlacement();
const EYE_HEIGHT = 3.05;
export const SKY_BASE_YAW = telescopePose.facing;
export const SKY_YAW_LIMIT = Math.PI / 2;

export const SKY_MIN_PITCH = -0.32;
export const SKY_MAX_PITCH = 1.15;
export const SKY_BASE_PITCH = -0.09;

export type SkyPick =
  | { kind: "wish" }
  | { kind: "myth" }
  | { kind: "planet"; id: PlanetId };
export type SkyHover = "wish" | "myth" | "planet" | "sign";

export type SkyShowOptions = {
  onSignReveal?: () => void;
  /** Called when the supernova sequence starts and when its finale ends. */
  onSupernovaChange?: (active: boolean) => void;
};

export type SkyShowScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  resize: (aspect: number) => void;
  update: (elapsed: number, dt: number, yaw: number, pitch: number) => void;
  begin: (elapsed: number) => void;
  setMoonScale: (scale: number) => void;
  setFov: (fov: number) => void;
  setPointer: (ndcX: number, ndcY: number, active: boolean) => void;
  pick: (ndcX: number, ndcY: number) => SkyPick | null;
  tapSignAt: (ndcX: number, ndcY: number) => boolean;
  hoverAt: (ndcX: number, ndcY: number) => SkyHover | null;
  /** Exact yaw/pitch that centers a planet from the telescope camera. */
  getPlanetLookAngles: (id: PlanetId) => { yaw: number; pitch: number };
  /**
   * Starts the supernova sequence in the current telescope view direction.
   * Returns false if it is already running.
   */
  startSupernova: (yaw: number, pitch: number) => boolean;
  /** Cancels the sequence and restores the starry sky immediately. */
  cancelSupernova: () => void;
  dispose: () => void;
};

/** Night sky seen from the real telescope position, over the same winter yard. */
export function createSkyShowScene(
  shared: SharedUniforms,
  options: SkyShowOptions = {},
): SkyShowScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.skyDeep);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.4, 1600);
  camera.position.copy(telescopePose.position).add(new THREE.Vector3(0, EYE_HEIGHT, 0));
  camera.rotation.order = "YXZ";
  camera.rotation.set(SKY_BASE_PITCH, SKY_BASE_YAW, 0);

  const sky = createSky(shared);
  scene.add(sky.group);

  // Shooting stars belong only to the telescope view.
  const shootingStars = createShootingStars(shared);
  scene.add(shootingStars.group);

  const telescopeYard = createWinterLake(shared);
  scene.add(telescopeYard);

  const skeleton = createCabinSkeleton(camera.position);
  scene.add(skeleton.group);

  const reindeerLights = createReindeerLights(shared, camera.position);
  scene.add(reindeerLights.group);

  const sign = createYearSign(shared);
  scene.add(sign.group);
  const fireworkRacks = createFireworkRacks(shared);
  scene.add(fireworkRacks.group, fireworkRacks.wire);

  const fireworks = createFireworks(shared, {
    band: { radius: 105, altitude: [19, 30], arc: 0.8 },
    autoEvery: [4.8, 7.8],
    volley: [1, 2],
    // The open sky is much wider than the yard, so its shells get bolder
    // radii and bigger pixel sparks while keeping crisp, unstacked hues.
    size: 1.42,
    sparkSize: 2.25,
    firstAuto: 0.9,
    maxActive: 18,
    additive: false,
  });
  scene.add(fireworks.group);

  const balloon = createHotAirBalloon(shared);
  scene.add(balloon.group);

  const constellations = createMythConstellations(shared);
  scene.add(constellations.group);

  const planets = createPlanets(camera.position);
  scene.add(planets.group);

  const supernova = createSupernova(camera.position, shared.uTime);
  scene.add(supernova.group);

  const auroraStates = sky.aurora.layers.map(() => ({ hue: 0, touch: 0 }));
  let pointerX = 0;
  let pointerY = 0;
  let pointerActive = false;
  let prevPointerX = 0;
  let pointerWasActive = false;
  let signRevealedNotified = false;
  let supernovaNotified = false;
  let moonScale = 1;

  const signRaycaster = new THREE.Raycaster();
  const signNdc = new THREE.Vector2();
  const signSphere = new THREE.Sphere();
  const signHitPoint = new THREE.Vector3();

  const isOverSign = (ndcX: number, ndcY: number) => {
    camera.updateMatrixWorld();
    signNdc.set(ndcX, ndcY);
    signRaycaster.setFromCamera(signNdc, camera);
    for (const hit of sign.hits()) {
      signSphere.center.copy(hit.center);
      signSphere.radius = hit.radius;
      if (signRaycaster.ray.intersectSphere(signSphere, signHitPoint)) return true;
    }
    return false;
  };

  const launchSignFireworks = () => {
    fireworks.launchFrom(fireworkRacks.launchOrigin, 12, 1.08);
    playSfx("firework");
  };

  const tapSignAt = (ndcX: number, ndcY: number) => {
    if (!isOverSign(ndcX, ndcY)) return false;
    if (sign.reveal(shared.uTime.value)) {
      // The celebratory volley follows the falling six and the rising seven.
      playSfx("myth");
    } else if (sign.isRevealed()) {
      launchSignFireworks();
    }
    return true;
  };

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();

  const updateAurora = (dt: number) => {
    const moveX = pointerActive && pointerWasActive ? pointerX - prevPointerX : 0;
    for (let i = 0; i < sky.aurora.layers.length; i++) {
      const layer = sky.aurora.layers[i];
      const state = auroraStates[i];
      const center = tmpA.copy(layer.ribbon.position).project(camera);
      tmpB.set(layer.width * 0.5, 0, 0).applyQuaternion(layer.ribbon.quaternion);
      const edgeX = tmpC.copy(layer.ribbon.position).add(tmpB).project(camera);
      const rx = Math.abs(edgeX.x - center.x) * 1.35 + 0.05;
      tmpB.set(0, layer.height * 0.5, 0).applyQuaternion(layer.ribbon.quaternion);
      const edgeY = tmpC.copy(layer.ribbon.position).add(tmpB).project(camera);
      const ry = Math.abs(edgeY.y - center.y) * 1.5 + 0.04;
      const hovered =
        pointerActive && center.z < 1 &&
        Math.abs(pointerX - center.x) < rx &&
        Math.abs(pointerY - center.y) < ry;

      if (hovered) {
        state.touch += (1 - state.touch) * (1 - Math.exp(-dt * 6));
        const delta = (moveX * 1.35 + dt * 0.07 * (i % 2 === 0 ? 1 : -1)) * 0.1;
        state.hue = (((state.hue + delta) % 1) + 1) % 1;
      } else {
        state.touch += (0 - state.touch) * (1 - Math.exp(-dt * 2.4));
      }
      sky.aurora.setLayer(i, state.hue, clamp01(state.touch));
    }
    pointerWasActive = pointerActive;
    prevPointerX = pointerX;
  };

  const resize = (aspect: number) => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  };

  const update = (elapsed: number, dt: number, yaw: number, pitch: number) => {
    camera.rotation.set(pitch, yaw, 0);
    camera.updateMatrixWorld();
    shared.uCameraPos.value.copy(camera.position);

    supernova.update(dt, camera);
    if (supernovaNotified && !supernova.isActive()) {
      supernovaNotified = false;
      options.onSupernovaChange?.(false);
    }
    const skyFade = supernova.getSkyFade();
    const skyDark = skyFade < 0.55;
    sky.setFade(skyFade);
    constellations.setFade(skyFade);
    planets.group.visible = !skyDark;
    shootingStars.group.visible = !skyDark;

    if (!skyDark) shootingStars.update(dt, camera);
    // The moon stickers only become readable zoomed in or grown; defer their
    // asset loading and frame animation until then.
    sky.moonGifs.update(dt, camera, !skyDark && (camera.fov < 20 || moonScale > 1.15));
    updateAurora(dt);
    balloon.update(elapsed, dt);
    if (!skyDark) planets.update(elapsed, dt, camera);
    constellations.update(elapsed, dt, camera);
    skeleton.update(dt);
    reindeerLights.update(elapsed);
    sign.update(elapsed);

    if (!signRevealedNotified && sign.isRevealed()) {
      signRevealedNotified = true;
      launchSignFireworks();
      options.onSignReveal?.();
    }
    fireworks.update(elapsed, camera);
  };

  const begin = (elapsed: number) => {
    fireworks.suspend(elapsed);
    fireworks.launch(4, 1.0, 0.55);
  };

  const setMoonScale = (scale: number) => {
    moonScale = scale;
    sky.moon.setScale(scale);
  };
  const setFov = (fov: number) => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };
  const setPointer = (ndcX: number, ndcY: number, active: boolean) => {
    pointerX = ndcX;
    pointerY = ndcY;
    pointerActive = active;
    if (!active) pointerWasActive = false;
  };
  const hoverAt = (ndcX: number, ndcY: number): SkyHover | null => {
    if (supernova.getSkyFade() < 0.55) return null;
    camera.updateMatrixWorld();
    if (isOverSign(ndcX, ndcY)) return "sign";
    if (shootingStars.near(ndcX, ndcY, camera)) return "wish";
    if (planets.near(ndcX, ndcY, camera)) return "planet";
    if (constellations.near(ndcX, ndcY, camera)) return "myth";
    return null;
  };
  const pick = (ndcX: number, ndcY: number): SkyPick | null => {
    if (supernova.getSkyFade() < 0.55) return null;
    camera.updateMatrixWorld();
    if (shootingStars.catchAt(ndcX, ndcY, camera)) return { kind: "wish" };
    const planet = planets.pickAt(ndcX, ndcY, camera);
    if (planet) return { kind: "planet", id: planet };
    if (constellations.pickAt(ndcX, ndcY, camera)) return { kind: "myth" };
    return null;
  };
  const PLANET_LOOK: Record<PlanetId, { az: number; el: number }> = {
    mercury: { az: -106, el: 44 },
    venus: { az: 26, el: 37 },
    mars: { az: 43, el: 30 },
    jupiter: { az: -38, el: 37 },
    saturn: { az: -4, el: 38 },
    uranus: { az: -90, el: 30 },
    neptune: { az: -68, el: 26 },
  };
  const PLANET_DOME_DISTANCE = 232;
  const DEG = Math.PI / 180;
  const planetTarget = new THREE.Vector3();
  const getPlanetLookAngles = (id: PlanetId) => {
    const { az, el } = PLANET_LOOK[id];
    const azRad = az * DEG;
    const elRad = el * DEG;
    planetTarget.set(
      Math.sin(azRad) * Math.cos(elRad),
      Math.sin(elRad),
      -Math.cos(azRad) * Math.cos(elRad),
    ).multiplyScalar(PLANET_DOME_DISTANCE);
    // Planets are placed around the dome's origin, not the offset telescope
    // camera, so aim from the camera to the actual planet position.
    const dx = planetTarget.x - camera.position.x;
    const dy = planetTarget.y - camera.position.y;
    const dz = planetTarget.z - camera.position.z;
    return {
      yaw: -Math.atan2(dx, -dz),
      pitch: Math.atan2(dy, Math.hypot(dx, dz)),
    };
  };
  const startSupernova = (yaw: number, pitch: number) => {
    if (!supernova.start(yaw, pitch)) return false;
    if (!supernovaNotified) {
      supernovaNotified = true;
      options.onSupernovaChange?.(true);
    }
    return true;
  };

  const cancelSupernova = () => {
    if (!supernova.isActive()) return;
    supernova.cancel();
    sky.setFade(1);
    constellations.setFade(1);
    planets.group.visible = true;
    shootingStars.group.visible = true;
    if (supernovaNotified) {
      supernovaNotified = false;
      options.onSupernovaChange?.(false);
    }
  };

  const dispose = () => {
    fireworks.suspend(0);
    constellations.dispose();
    planets.dispose();
    supernova.dispose();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return {
    scene,
    camera,
    resize,
    update,
    begin,
    setMoonScale,
    setFov,
    setPointer,
    pick,
    tapSignAt,
    hoverAt,
    getPlanetLookAngles,
    startSupernova,
    cancelSupernova,
    dispose,
  };
}
