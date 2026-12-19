import * as THREE from "three";
import { COLORS } from "../palette";
import { colorize, finishGeometry, makeRng, terrainHeight } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import type { SharedUniforms } from "../shaders/common";

type GiftSpec = {
  angle: number;
  radius: number;
  scale: number;
  rotation: number;
  tilt: number;
  box: string;
  ribbon: string;
};

const GIFT_SPECS: GiftSpec[] = [
  { angle: 0.12, radius: 3.95, scale: 1.05, rotation: 0.28, tilt: 0.02, box: COLORS.red, ribbon: COLORS.gold },
  { angle: 0.72, radius: 4.5, scale: 0.82, rotation: -0.5, tilt: -0.03, box: COLORS.blue, ribbon: COLORS.snowBright },
  { angle: 1.32, radius: 3.7, scale: 0.92, rotation: 0.9, tilt: 0.01, box: COLORS.pink, ribbon: COLORS.red },
  { angle: 1.95, radius: 4.7, scale: 1.16, rotation: -0.2, tilt: 0.02, box: COLORS.green, ribbon: COLORS.gold },
  { angle: 2.5, radius: 3.85, scale: 0.78, rotation: 1.4, tilt: -0.02, box: COLORS.gold, ribbon: COLORS.red },
  { angle: 3.05, radius: 4.35, scale: 1.0, rotation: 0.15, tilt: 0.03, box: COLORS.redBright, ribbon: COLORS.goldBright },
  { angle: 3.62, radius: 3.6, scale: 0.86, rotation: -0.95, tilt: 0.02, box: COLORS.cyan, ribbon: COLORS.snowBright },
  { angle: 4.15, radius: 4.65, scale: 1.12, rotation: 0.55, tilt: -0.02, box: COLORS.pinkLight, ribbon: COLORS.redDeep },
  { angle: 4.72, radius: 3.8, scale: 0.74, rotation: -0.35, tilt: 0.01, box: COLORS.blue, ribbon: COLORS.gold },
  { angle: 5.28, radius: 4.5, scale: 0.98, rotation: 1.1, tilt: 0.02, box: COLORS.green, ribbon: COLORS.snowBright },
  { angle: 5.85, radius: 3.55, scale: 0.68, rotation: 0.4, tilt: -0.02, box: COLORS.gold, ribbon: COLORS.redBright },
];

function buildGift(
  width: number,
  height: number,
  depth: number,
  boxColor: string,
  ribbonColor: string,
  withBow = true,
) {
  const parts: THREE.BufferGeometry[] = [];
  const s = Math.min(width, depth);

  const body = new THREE.BoxGeometry(width, height, depth);
  body.translate(0, height * 0.5, 0);
  colorize(body, boxColor);
  parts.push(body);

  const lid = new THREE.BoxGeometry(width * 1.07, height * 0.16, depth * 1.07);
  lid.translate(0, height * 0.93, 0);
  colorize(lid, boxColor);
  parts.push(lid);

  // Ribbons stand clearly proud of the lid and of each other so no faces
  // are coplanar (coplanar faces caused z-fighting flicker).
  const bandA = new THREE.BoxGeometry(width * 0.14, height * 1.08, depth * 1.1);
  bandA.translate(0, height * 0.54, 0);
  colorize(bandA, ribbonColor);
  parts.push(bandA);

  const bandB = new THREE.BoxGeometry(width * 1.1, height * 1.14, depth * 0.14);
  bandB.translate(0, height * 0.57, 0);
  colorize(bandB, ribbonColor);
  parts.push(bandB);

  // Bow: two chunky lobes plus a knot, resting on the ribbon cross.
  // Gifts that carry a prop on top skip the bow so the prop sits centered.
  if (withBow) {
    const lobeGeo = new THREE.TorusGeometry(s * 0.2, s * 0.06, 4, 6, Math.PI * 1.35);
    const lobeL = lobeGeo.clone();
    lobeL.rotateZ(Math.PI * 0.22);
    lobeL.rotateY(0.35);
    lobeL.translate(-s * 0.16, height * 1.12, 0);
    colorize(lobeL, ribbonColor);
    parts.push(lobeL);

    const lobeR = lobeGeo.clone();
    lobeR.rotateZ(-Math.PI * 0.22);
    lobeR.rotateY(-0.35);
    lobeR.translate(s * 0.16, height * 1.12, 0);
    colorize(lobeR, ribbonColor);
    parts.push(lobeR);

    const knot = new THREE.IcosahedronGeometry(s * 0.11, 0);
    knot.translate(0, height * 1.14, 0);
    colorize(knot, ribbonColor);
    parts.push(knot);
  }

  return finishGeometry(parts);
}

export type GiftPlacement = {
  x: number;
  z: number;
  baseY: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
  tilt: number;
  scale: number;
  box: string;
  ribbon: string;
};

let placementsCache: GiftPlacement[] | null = null;

/** Deterministic gift layout, shared with the props that sit on top of gifts. */
export function getGiftPlacements(): GiftPlacement[] {
  if (placementsCache) return placementsCache;
  const rng = makeRng(778899);
  placementsCache = GIFT_SPECS.map((spec) => {
    const width = 1.0 * spec.scale;
    const height = rng.range(0.72, 0.95) * spec.scale;
    const depth = rng.range(0.85, 1.1) * spec.scale;
    const x = Math.cos(spec.angle) * spec.radius;
    const z = Math.sin(spec.angle) * spec.radius;
    return {
      x,
      z,
      baseY: terrainHeight(x, z) - 0.04,
      width,
      height,
      depth,
      yaw: spec.rotation,
      tilt: spec.tilt,
      scale: spec.scale,
      box: spec.box,
      ribbon: spec.ribbon,
    };
  });
  return placementsCache;
}

/** World point on the gift lid, offset from the bow in local gift space. */
export function giftTopPoint(g: GiftPlacement, localX: number, localZ = 0) {
  const c = Math.cos(g.yaw);
  const s = Math.sin(g.yaw);
  return new THREE.Vector3(
    g.x + localX * c + localZ * s,
    g.baseY + g.height * 1.02,
    g.z - localX * s + localZ * c,
  );
}

export function createGifts(shared: SharedUniforms) {
  const merged: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();

  const placements = getGiftPlacements();
  for (let i = 0; i < placements.length; i++) {
    const g = placements[i];
    // indices 0 and 3 carry the snow globe and the teddy bear
    const geo = buildGift(g.width, g.height, g.depth, g.box, g.ribbon, i !== 0 && i !== 3);
    euler.set(g.tilt, g.yaw, g.tilt * 0.6);
    quat.setFromEuler(euler);
    matrix.compose(
      new THREE.Vector3(g.x, g.baseY, g.z),
      quat,
      new THREE.Vector3(1, 1, 1),
    );
    geo.applyMatrix4(matrix);
    merged.push(geo);
  }

  const flat = finishGeometry(merged);
  const mesh = new THREE.Mesh(flat, createDioramaMaterial(shared));
  mesh.name = "gifts";
  return mesh;
}
