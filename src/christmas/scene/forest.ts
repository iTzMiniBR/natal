import * as THREE from "three";
import { COLORS, TREE_GREENS } from "../palette";
import {
  colorize,
  finishGeometry,
  flattenGeometry,
  makeRng,
  setInstancedColors,
  setInstancedFloats,
  terrainHeight,
  valueNoise,
} from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createSmokeMaterial } from "../shaders/smokeMaterial";
import type { SharedUniforms } from "../shaders/common";
import { OLAF_PINE, OLAF_SPOT } from "./olafSpot";

/** Cabin footprint in world space, shared so props can sit next to it. */
export const CABIN_POS = { x: -12.5, z: -8.5 };

// The lone nerd toy stands among the wild pines, on the camera's side of the
// clearing. Pines and rocks keep a little gap around it.
export const NERD_SPOT = { x: Math.cos(1.0) * 12.6, z: Math.sin(1.0) * 12.6 };
/** The cabin front faces local +Z; this is its world yaw. */
export const CABIN_YAW = 0.62;

export function getTelescopePlacement() {
  const cabinRightDir = new THREE.Vector3(Math.cos(CABIN_YAW), 0, -Math.sin(CABIN_YAW));
  const cabinFrontDir = new THREE.Vector3(Math.sin(CABIN_YAW), 0, Math.cos(CABIN_YAW));
  const position = new THREE.Vector3(CABIN_POS.x, 0, CABIN_POS.z)
    .addScaledVector(cabinRightDir, 3.15)
    .addScaledVector(cabinFrontDir, 1.2);
  const cameraAz = Math.atan2(16.5 - position.z, 12.5 - position.x);
  const facing = Math.PI / 2 - cameraAz;
  position.add(new THREE.Vector3(-Math.sin(facing), 0, -Math.cos(facing)).multiplyScalar(1.8));
  position.y = terrainHeight(position.x, position.z);
  return { position, facing };
}

export type ForestClearing = { x: number; z: number; r: number };
export type ForestOptions = {
  /** Circles kept free of wild pines and rocks (e.g. the sky year sign). */
  clearings?: ForestClearing[];
};

export function makePineGeometry() {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.11, 0.19, 1.1, 5, 1);
  trunk.translate(0, 0.55, 0);
  colorize(trunk, COLORS.trunk);
  parts.push(trunk);

  const tiers = [
    { y: 0.5, r: 1.05, h: 1.55, green: TREE_GREENS[1] },
    { y: 1.35, r: 0.82, h: 1.45, green: TREE_GREENS[2] },
    { y: 2.1, r: 0.58, h: 1.35, green: TREE_GREENS[3] },
    { y: 2.8, r: 0.34, h: 1.1, green: TREE_GREENS[2] },
  ];

  for (const t of tiers) {
    const green = new THREE.ConeGeometry(t.r, t.h, 8, 1);
    green.translate(0, t.y + t.h * 0.5, 0);
    colorize(green, t.green);
    parts.push(green);

    const snow = new THREE.ConeGeometry(t.r * 0.99, t.h * 0.78, 8, 1);
    snow.translate(0, t.y + t.h * 0.57, 0);
    colorize(snow, COLORS.snowBright);
    parts.push(snow);
  }

  return finishGeometry(parts);
}

export type CabinAnchor = {
  /** Center of the clickable cabin volume. */
  hitCenter: THREE.Vector3;
  hitRadius: number;
  /** Cinematic pose used when the camera dives into the cabin. */
  approachPos: THREE.Vector3;
  approachTarget: THREE.Vector3;
};

export type ForestResult = {
  group: THREE.Group;
  cabinGroup: THREE.Group;
  cabinLight: THREE.Vector3;
  cabin: CabinAnchor;
};

export function createForest(
  shared: SharedUniforms,
  options: ForestOptions = {},
): ForestResult {
  const group = new THREE.Group();
  group.name = "forest";
  const rng = makeRng(5150);
  const dummy = new THREE.Object3D();
  const clearings = options.clearings ?? [];
  const inClearing = (x: number, z: number) =>
    clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);

  // ---- Background pine forest ----
  const pineGeo = makePineGeometry();
  const pineMat = createDioramaMaterial(shared);
  const pineSpecs: Array<{ x: number; z: number; s: number; rot: number }> = [];

  // Keep the ground around Olaf and the pine he stands beside clear of the
  // wild trees and rocks — they have their own little clearing.
  const nearOlaf = (x: number, z: number) =>
    Math.hypot(x - OLAF_SPOT.x, z - OLAF_SPOT.z) < 4.4 ||
    Math.hypot(x - OLAF_PINE.x, z - OLAF_PINE.z) < 2.8;

  // The cabin gets a clearing too: its walls, and the envelope tucked behind
  // them, must not end up inside a wild pine or a rock.
  const nearCabin = (x: number, z: number) =>
    Math.hypot(x - CABIN_POS.x, z - CABIN_POS.z) < 4.6;

  const nearNerd = (x: number, z: number) =>
    Math.hypot(x - NERD_SPOT.x, z - NERD_SPOT.z) < 2.4;

  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rng.range(-0.12, 0.12);
    const r = rng.range(12, 21);
    const s = rng.range(0.95, 1.7);
    const rot = rng.range(0, Math.PI * 2);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (nearOlaf(x, z) || nearCabin(x, z) || nearNerd(x, z) || inClearing(x, z))
      continue;
    pineSpecs.push({ x, z, s, rot });
  }
  for (let i = 0; i < 30; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(23, 44);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (nearOlaf(x, z) || nearCabin(x, z) || nearNerd(x, z) || inClearing(x, z))
      continue;
    pineSpecs.push({
      x,
      z,
      s: rng.range(1.4, 2.9),
      rot: rng.range(0, Math.PI * 2),
    });
  }

  const pines = new THREE.InstancedMesh(pineGeo, pineMat, pineSpecs.length);
  pineSpecs.forEach((p, i) => {
    dummy.position.set(p.x, terrainHeight(p.x, p.z) - 0.15, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
  });
  pines.instanceMatrix.needsUpdate = true;
  group.add(pines);

  // ---- Rocks with snow caps ----
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const f = 0.78 + valueNoise(x * 2.3 + 5, z * 2.3 + y * 1.7) * 0.45;
    rPos.setXYZ(i, x * f, y * f * 0.72, z * f);
  }
  const rockFlat = flattenGeometry(rockGeo);

  const rockSpecs: Array<{ x: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 18; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(5.4, 20);
    const s = rng.range(0.35, 0.95);
    const rot = rng.range(0, Math.PI * 2);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (nearOlaf(x, z) || nearCabin(x, z) || nearNerd(x, z) || inClearing(x, z))
      continue;
    rockSpecs.push({ x, z, s, rot });
  }

  setInstancedColors(rockFlat, new Array(rockSpecs.length).fill("#3b4878"));
  const rocks = new THREE.InstancedMesh(
    rockFlat,
    createDioramaMaterial(shared, { colorAttribute: "aColor" }),
    rockSpecs.length,
  );

  const capGeo = flattenGeometry(new THREE.IcosahedronGeometry(1, 1));
  setInstancedColors(capGeo, new Array(rockSpecs.length).fill(COLORS.snowBright));
  const caps = new THREE.InstancedMesh(
    capGeo,
    createDioramaMaterial(shared, { colorAttribute: "aColor" }),
    rockSpecs.length,
  );

  rockSpecs.forEach((r, i) => {
    const y = terrainHeight(r.x, r.z);
    dummy.position.set(r.x, y + r.s * 0.32, r.z);
    dummy.rotation.set(0, r.rot, 0);
    dummy.scale.setScalar(r.s);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(r.x, y + r.s * 0.56, r.z);
    dummy.rotation.set(0, r.rot * 1.7, 0);
    dummy.scale.set(r.s * 0.82, r.s * 0.24, r.s * 0.7);
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
  });
  rocks.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  group.add(rocks, caps);

  // ---- Little cabin ----
  const cabinPos = new THREE.Vector3(CABIN_POS.x, 0, CABIN_POS.z);
  cabinPos.y = terrainHeight(cabinPos.x, cabinPos.z);
  const cabin = new THREE.Group();
  cabin.position.copy(cabinPos);
  cabin.rotation.y = CABIN_YAW;

  const parts: THREE.BufferGeometry[] = [];
  const walls = new THREE.BoxGeometry(3.6, 2.3, 2.9);
  walls.translate(0, 1.15, 0);
  colorize(walls, COLORS.trunkLight);
  parts.push(walls);

  const plinth = new THREE.BoxGeometry(3.9, 0.35, 3.2);
  plinth.translate(0, 0.18, 0);
  colorize(plinth, "#3b4878");
  parts.push(plinth);

  for (const dir of [-1, 1]) {
    const slab = new THREE.BoxGeometry(4.1, 0.2, 2.0);
    slab.rotateX(dir * 0.62);
    slab.translate(0, 2.62, dir * 0.74);
    colorize(slab, COLORS.trunk);
    parts.push(slab);

    const snowSlab = new THREE.BoxGeometry(4.15, 0.22, 2.05);
    snowSlab.rotateX(dir * 0.62);
    snowSlab.translate(0, 2.78, dir * 0.78);
    colorize(snowSlab, COLORS.snowBright);
    parts.push(snowSlab);
  }

  const chimney = new THREE.BoxGeometry(0.55, 1.35, 0.55);
  chimney.translate(1.15, 3.25, -0.55);
  colorize(chimney, "#5c2e14");
  parts.push(chimney);

  const door = new THREE.BoxGeometry(0.95, 1.5, 0.12);
  door.translate(-0.55, 0.78, 1.48);
  colorize(door, COLORS.trunk);
  parts.push(door);

  cabin.add(new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared)));

  const windowGeo = new THREE.BoxGeometry(0.85, 0.75, 0.12);
  windowGeo.translate(0.85, 1.45, 1.48);
  colorize(windowGeo, COLORS.warmWhite);
  windowGeo.deleteAttribute("uv");
  const windowMesh = new THREE.Mesh(
    flattenGeometry(windowGeo),
    createDioramaMaterial(shared, { emissive: 1.15 }),
  );
  cabin.add(windowMesh);

  // ---- Chimney smoke ----
  const smokeGeo = flattenGeometry(new THREE.IcosahedronGeometry(1, 0));
  const smokeCount = 9;
  setInstancedFloats(
    smokeGeo,
    "aPhase",
    new Float32Array(Array.from({ length: smokeCount }, () => rng.range(0, 1))),
  );
  setInstancedFloats(
    smokeGeo,
    "aSize",
    new Float32Array(Array.from({ length: smokeCount }, () => rng.range(0.22, 0.42))),
  );
  const smoke = new THREE.InstancedMesh(smokeGeo, createSmokeMaterial(shared.uTime), smokeCount);
  for (let i = 0; i < smokeCount; i++) {
    dummy.position.set(1.15, 3.95, -0.55);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    smoke.setMatrixAt(i, dummy.matrix);
  }
  smoke.instanceMatrix.needsUpdate = true;
  smoke.frustumCulled = false;
  cabin.add(smoke);

  group.add(cabin);

  const cabinLight = new THREE.Vector3(0.85, 1.45, 1.48).applyEuler(cabin.rotation).add(cabinPos);

  // The cabin front faces local +Z. Both the click volume and the cinematic
  // approach pose are expressed in world space so the engine never has to
  // guess the rotation.
  const front = new THREE.Vector3(Math.sin(cabin.rotation.y), 0, Math.cos(cabin.rotation.y));
  const cabinAnchor: CabinAnchor = {
    hitCenter: cabinPos.clone().addScaledVector(front, 1.5).add(new THREE.Vector3(0, 1.25, 0)),
    hitRadius: 2.15,
    approachPos: cabinPos
      .clone()
      .addScaledVector(front, 7.6)
      .add(new THREE.Vector3(0, 2.45, 0)),
    approachTarget: cabinPos
      .clone()
      .addScaledVector(front, 1.1)
      .add(new THREE.Vector3(0, 1.45, 0)),
  };

  // ---- Footprints wandering from the cabin towards the tree ----
  const printGeo = flattenGeometry(new THREE.IcosahedronGeometry(1, 0));
  const printCount = 30;
  setInstancedColors(printGeo, new Array(printCount).fill("#4f5f96"));
  const prints = new THREE.InstancedMesh(
    printGeo,
    createDioramaMaterial(shared, { colorAttribute: "aColor" }),
    printCount,
  );
  for (let i = 0; i < printCount; i++) {
    const t = i / (printCount - 1);
    const side = i % 2 === 0 ? 1 : -1;
    const baseAngle = 2.55;
    const angle = baseAngle + Math.sin(t * 3.2) * 0.16;
    const radius = 11.5 - t * 7.0;
    const x = Math.cos(angle) * radius + Math.cos(angle + Math.PI / 2) * 0.22 * side;
    const z = Math.sin(angle) * radius + Math.sin(angle + Math.PI / 2) * 0.22 * side;
    dummy.position.set(x, terrainHeight(x, z) + 0.02, z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(0.14, 0.035, 0.2);
    dummy.updateMatrix();
    prints.setMatrixAt(i, dummy.matrix);
  }
  prints.instanceMatrix.needsUpdate = true;
  group.add(prints);

  return { group, cabinGroup: cabin, cabinLight, cabin: cabinAnchor };
}
