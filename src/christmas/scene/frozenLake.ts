import * as THREE from "three";
import { COLORS } from "../palette";
import type { SharedUniforms } from "../shaders/common";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { colorize, finishGeometry, terrainHeight } from "../utils";

/** Shared position keeps the principal diorama and telescope view in sync. */
export const FROZEN_LAKE = { x: -8.5, z: -16.5, radiusX: 6.2, radiusZ: 4.4 };
export const SKY_SIGN_POSITION = { x: -8.5, z: -22.8 };

function makeLakeSurface(
  radiusX: number,
  radiusZ: number,
  offsetX: number,
  offsetZ: number,
  color: string,
  lift: number,
  segments = 24,
  angle = 0,
) {
  const geo = new THREE.CircleGeometry(1, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let i = 0; i < pos.count; i++) {
    const localX = pos.getX(i) * radiusX;
    const localZ = pos.getZ(i) * radiusZ;
    const x = FROZEN_LAKE.x + offsetX + localX * cos + localZ * sin;
    const z = FROZEN_LAKE.z + offsetZ - localX * sin + localZ * cos;
    pos.setXYZ(i, x, terrainHeight(x, z) + lift, z);
  }
  geo.deleteAttribute("uv");
  geo.computeVertexNormals();
  colorize(geo, color);
  return geo;
}

function makeCrack(ax: number, az: number, bx: number, bz: number, color: string, width: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  const geo = new THREE.BoxGeometry(width, 0.035, len);
  geo.rotateY(Math.atan2(dx, dz));
  const x = FROZEN_LAKE.x + (ax + bx) * 0.5;
  const z = FROZEN_LAKE.z + (az + bz) * 0.5;
  geo.translate(x, terrainHeight(x, z) + 0.16, z);
  colorize(geo, color);
  return geo;
}

export function createFrozenLake(shared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "frozenLake";

  const edge = makeLakeSurface(
    FROZEN_LAKE.radiusX * 1.03,
    FROZEN_LAKE.radiusZ * 1.03,
    0,
    0,
    "#1d6b8f",
    0.09,
    48,
  );
  const ice = makeLakeSurface(
    FROZEN_LAKE.radiusX * 0.98,
    FROZEN_LAKE.radiusZ * 0.98,
    0,
    0,
    COLORS.cyan,
    0.14,
    48,
  );
  group.add(new THREE.Mesh(finishGeometry([edge, ice]), createDioramaMaterial(shared, { emissive: 0.22 })));

  const patches = [
    { x: -1.5, z: 0.2, rx: 2.0, rz: 0.52, rot: 0.14, color: COLORS.cyanLight },
    { x: 2.1, z: -1.0, rx: 1.45, rz: 0.38, rot: -0.32, color: COLORS.cyanLight },
    { x: 3.6, z: 1.6, rx: 1.0, rz: 0.46, rot: 0.26, color: COLORS.snowMid },
    { x: -3.6, z: -1.45, rx: 1.1, rz: 0.46, rot: -0.22, color: COLORS.snowMid },
    { x: 0.2, z: 1.95, rx: 1.45, rz: 0.3, rot: 0.04, color: COLORS.snowBright },
  ];
  const patchGeometries = patches.map((patch) =>
    makeLakeSurface(patch.rx, patch.rz, patch.x, patch.z, patch.color, 0.2, 20, patch.rot),
  );
  group.add(new THREE.Mesh(finishGeometry(patchGeometries), createDioramaMaterial(shared, { emissive: 0.25 })));

  const cracks = [
    makeCrack(-2.8, 0.9, -1.7, 0.5, COLORS.snowBright, 0.07),
    makeCrack(-1.7, 0.5, -0.65, 0.86, COLORS.snowBright, 0.06),
    makeCrack(-1.7, 0.5, -1.3, -0.48, COLORS.snowMid, 0.05),
    makeCrack(1.3, -0.9, 2.5, -0.55, COLORS.snowBright, 0.06),
    makeCrack(2.5, -0.55, 3.15, 0.2, COLORS.snowBright, 0.06),
    makeCrack(2.5, -0.55, 2.15, -1.45, COLORS.snowMid, 0.05),
    makeCrack(0.2, 1.65, 0.9, 1.0, COLORS.cyanLight, 0.05),
    makeCrack(0.9, 1.0, 0.55, 0.25, COLORS.snowMid, 0.05),
    makeCrack(-0.5, -1.6, 0.2, -1.05, COLORS.cyanLight, 0.05),
  ];
  group.add(
    new THREE.Mesh(
      finishGeometry(cracks),
      createDioramaMaterial(shared, { emissive: 0.4, noFog: true }),
    ),
  );

  const rng = { value: 13579 };
  const rand = () => {
    rng.value = (rng.value * 16807) % 2147483647;
    return rng.value / 2147483647;
  };
  const shore: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 34; i++) {
    const angle = (i / 34) * Math.PI * 2 + (rand() - 0.5) * 0.1;
    const radius = 1.03 + rand() * 0.1;
    const x = FROZEN_LAKE.x + Math.cos(angle) * FROZEN_LAKE.radiusX * radius;
    const z = FROZEN_LAKE.z + Math.sin(angle) * FROZEN_LAKE.radiusZ * radius;
    const sx = 0.55 + rand() * 0.65;
    const sy = 0.18 + rand() * 0.14;
    const mound = new THREE.IcosahedronGeometry(1, 0);
    mound.scale(sx, sy, sx * (0.65 + rand() * 0.25));
    mound.rotateY(rand() * Math.PI * 2);
    mound.translate(x, terrainHeight(x, z) + sy * 0.25, z);
    colorize(mound, i % 4 === 0 ? COLORS.snowMid : COLORS.snowBright);
    shore.push(mound);
  }
  group.add(new THREE.Mesh(finishGeometry(shore), createDioramaMaterial(shared, { emissive: 0.04 })));

  return group;
}

export function frozenLakeGroundHeight(x: number, z: number) {
  return terrainHeight(x, z);
}
