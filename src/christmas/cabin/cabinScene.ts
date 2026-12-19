import * as THREE from "three";
import { COLORS } from "../palette";
import { createSharedUniforms } from "../shaders/common";
import { createSplatMesh } from "../scene/splats";
import { createCabinRoom } from "./room";

export type CabinScene = {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  update: (elapsed: number, dt: number) => void;
  resize: (aspect: number) => void;
  isDoorAt: (clientX: number, clientY: number, rect: DOMRect) => boolean;
  dispose: () => void;
};

const CAM_TARGET = new THREE.Vector3(-0.35, 2.57, -1.5);
const CAM_PITCH = THREE.MathUtils.degToRad(25);
const CAM_DIST = 14;
const CAM_UP_Y = Math.cos(CAM_PITCH);
const CAM_UP_Z = -Math.sin(CAM_PITCH);
const TARGET_V = CAM_TARGET.y * CAM_UP_Y + CAM_TARGET.z * CAM_UP_Z;

// Wide screens show the whole cabin. Portrait screens use a tight frontal
// close-up: fireplace centered, wide tree window cropped off the right edge
// behind it, armchair left, tea table right and rug centered.
const WIDE_MIN_HALF_W = 4.15;
const WIDE_MIN_HALF_H = 2.75;
const WIDE_CENTER_X = -0.285;
const WIDE_CENTER_V = 2.96;
const TALL_HALF_H = 4.25;
const TALL_MIN_HALF_W = 1.9;
const TALL_CENTER_X = 0;
const TALL_CENTER_V = 4.25;
const WINDOW_LIGHT_WIDE = new THREE.Vector3(-2.95, 2.8, -3.1);
const WINDOW_LIGHT_TALL = new THREE.Vector3(1.55, 4.8, -3.1);

export function createCabinScene(): CabinScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.skyDeep);

  const shared = createSharedUniforms();
  shared.uMoonDir.value.set(0.32, 0.58, 0.75).normalize();
  shared.uMoonColor.value.set("#c8d5f2");
  shared.uSkyColor.value.set("#4749a5");
  shared.uGroundColor.value.set("#1f2547");
  shared.uFogColor.value.set("#191f56");
  shared.uFogDensity.value = 0;

  const room = createCabinRoom(shared);
  scene.add(room.group);
  const splatMesh = createSplatMesh(room.splats, shared.uTime);
  scene.add(splatMesh);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(
    CAM_TARGET.x,
    CAM_TARGET.y + Math.sin(CAM_PITCH) * CAM_DIST,
    CAM_TARGET.z + Math.cos(CAM_PITCH) * CAM_DIST,
  );
  camera.lookAt(CAM_TARGET);

  let portraitMode = false;

  // Warm interior lights evaluated by the shared diorama shader.
  const lightPositions = [
    new THREE.Vector3(0, 1.15, -2.65),
    new THREE.Vector3(-1.55, 3.55, -2.35),
    new THREE.Vector3(0, 3.4, -3.1),
    WINDOW_LIGHT_WIDE.clone(),
    new THREE.Vector3(-0.4, 2.4, -2.6),
    new THREE.Vector3(2.85, 2.1, -3.2),
  ];
  const lightColors = [
    COLORS.orange,
    COLORS.warmWhite,
    COLORS.snowDeep,
    COLORS.goldBright,
    COLORS.redBright,
    COLORS.gold,
  ];
  const baseIntensity = [5.2, 2.4, 1.15, 1.75, 1.7, 0.95];
  lightPositions.forEach((p, i) => {
    shared.uLightPos.value[i].copy(p);
    shared.uLightColor.value[i].set(lightColors[i]);
    shared.uLightIntensity.value[i] = baseIntensity[i];
  });

  const resize = (aspect: number) => {
    const safeAspect = Math.max(0.25, aspect);
    portraitMode = safeAspect < 0.98;
    room.setPortrait(portraitMode);
    splatMesh.visible = !portraitMode;

    let halfH: number;
    let halfW: number;
    let centerX: number;
    let centerV: number;
    if (portraitMode) {
      halfH = Math.max(TALL_HALF_H, TALL_MIN_HALF_W / safeAspect);
      halfW = halfH * safeAspect;
      centerX = TALL_CENTER_X;
      centerV = TALL_CENTER_V;
    } else {
      halfW = Math.max(WIDE_MIN_HALF_W, WIDE_MIN_HALF_H * safeAspect);
      halfH = halfW / safeAspect;
      centerX = WIDE_CENTER_X;
      centerV = WIDE_CENTER_V;
    }

    const cx = centerX - CAM_TARGET.x;
    const cv = centerV - TARGET_V;
    camera.left = cx - halfW;
    camera.right = cx + halfW;
    camera.top = cv + halfH;
    camera.bottom = cv - halfH;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    shared.uLightPos.value[3].copy(
      portraitMode ? WINDOW_LIGHT_TALL : WINDOW_LIGHT_WIDE,
    );
  };
  resize(1);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  const doorSphere = new THREE.Sphere(room.doorHit.center, room.doorHit.radius);

  const isDoorAt = (clientX: number, clientY: number, rect: DOMRect) => {
    if (portraitMode || rect.width <= 0 || rect.height <= 0) return false;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectSphere(doorSphere, hitPoint) !== null;
  };

  const update = (elapsed: number, dt: number) => {
    shared.uTime.value = elapsed;
    shared.uCameraPos.value.copy(camera.position);

    const fireFlicker =
      0.84 + 0.15 * Math.sin(elapsed * 8.3) + 0.07 * Math.sin(elapsed * 13.7 + 1.1);
    const lanternFlicker = 0.92 + 0.08 * Math.sin(elapsed * 5.4 + 0.7);
    const candleFlicker = 0.9 + 0.1 * Math.sin(elapsed * 9.2 + 2.1);

    shared.uLightIntensity.value[0] = baseIntensity[0] * fireFlicker;
    shared.uLightIntensity.value[1] = (portraitMode ? 0 : baseIntensity[1]) * lanternFlicker;
    shared.uLightIntensity.value[2] = baseIntensity[2] * (0.96 + 0.04 * Math.sin(elapsed * 1.7));
    shared.uLightIntensity.value[3] = baseIntensity[3] * candleFlicker;
    shared.uLightIntensity.value[4] = baseIntensity[4] * (0.9 + 0.1 * Math.sin(elapsed * 6.2 + 2.4));
    shared.uLightIntensity.value[5] = baseIntensity[5] * (0.94 + 0.06 * Math.sin(elapsed * 1.2 + 1.4));

    room.update(elapsed, dt, camera);
  };

  const dispose = () => {
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else if (material) material.dispose();
    });
  };

  return { scene, camera, update, resize, isDoorAt, dispose };
}
