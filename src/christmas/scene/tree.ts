import * as THREE from "three";
import { BULB_COLORS, COLORS, TREE_GREENS } from "../palette";
import {
  clamp01,
  colorize,
  finishGeometry,
  flattenGeometry,
  makeRng,
  mulberry32,
  setInstancedColors,
  setInstancedFloats,
} from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createBulbMaterial, createEmissiveOrnamentMaterial } from "../shaders/bulbMaterial";
import type { SharedUniforms } from "../shaders/common";
import type { SplatSpec } from "./splats";

type TierDef = { radius: number; height: number; baseY: number; seed: number };

export const TREE_TIERS: TierDef[] = [
  { radius: 2.95, height: 2.25, baseY: 1.0, seed: 1.3 },
  { radius: 2.45, height: 2.1, baseY: 2.3, seed: 2.7 },
  { radius: 1.95, height: 2.0, baseY: 3.55, seed: 4.1 },
  { radius: 1.42, height: 1.95, baseY: 4.8, seed: 5.6 },
  { radius: 0.95, height: 1.9, baseY: 6.0, seed: 7.2 },
];

export const TREE_TOP = 7.9;

function buildTierGeometry(tier: TierDef) {
  const radial = 18;
  const rings = 4;
  const rng = mulberry32(Math.round(tier.seed * 9973));
  const ringPts: THREE.Vector3[][] = [];

  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    // Radius collapses to zero at the apex so the cone stays closed.
    const rBase = tier.radius * (1 - t) * (1 + 0.05 * Math.sin(t * Math.PI));
    const yBase = tier.baseY + tier.height * t;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const scallop = 1 + 0.12 * Math.sin(a * 5 + tier.seed + t * 2.1);
      const droop = (1 - t) * 0.2 * tier.radius * (0.45 + 0.55 * Math.cos(a * 5 + tier.seed));
      const rr = Math.max(0.02, rBase * scallop + (rng() - 0.5) * 0.14);
      pts.push(
        new THREE.Vector3(
          Math.cos(a) * rr,
          yBase - droop + (rng() - 0.5) * 0.06,
          Math.sin(a) * rr,
        ),
      );
    }
    ringPts.push(pts);
  }

  const positions: number[] = [];
  const colors: number[] = [];
  const tmp = new THREE.Color();

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const cy = (a.y + b.y + c.y) / 3;
    const t = clamp01((cy - tier.baseY) / tier.height + (rng() - 0.5) * 0.32);
    const idx = Math.min(TREE_GREENS.length - 1, Math.max(0, Math.floor(t * TREE_GREENS.length)));
    tmp.set(TREE_GREENS[idx]);
    const shade = 0.86 + rng() * 0.28;
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z);
      colors.push(clamp01(tmp.r * shade), clamp01(tmp.g * shade), clamp01(tmp.b * shade));
    }
  };

  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < radial; i++) {
      const i2 = (i + 1) % radial;
      const a = ringPts[j][i];
      const b = ringPts[j][i2];
      const c = ringPts[j + 1][i];
      const d = ringPts[j + 1][i2];
      pushTri(a, c, b);
      pushTri(b, c, d);
    }
  }

  // Close the underside of the tier so no backface holes appear from below.
  const bottomCenter = new THREE.Vector3(0, tier.baseY - 0.06, 0);
  for (let i = 0; i < radial; i++) {
    const i2 = (i + 1) % radial;
    pushTri(bottomCenter, ringPts[0][i], ringPts[0][i2]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Exact outer surface radius of a single tier at a given height and angle,
// inverting the branch droop so the cable actually rests on the foliage.
function tierSurfaceRadius(tier: TierDef, y: number, angle: number) {
  const droopAt = (t: number) =>
    (1 - t) * 0.2 * tier.radius * (0.45 + 0.55 * Math.cos(angle * 5 + tier.seed));
  let t = (y - tier.baseY) / tier.height;
  for (let k = 0; k < 3; k++) {
    t = (y - tier.baseY + droopAt(clamp01(t))) / tier.height;
  }
  if (t < 0 || t > 1) return 0;
  const scallop = 1 + 0.12 * Math.sin(angle * 5 + tier.seed + t * 2.1);
  return tier.radius * (1 - t) * (1 + 0.05 * Math.sin(t * Math.PI)) * scallop;
}

export function treeSurfaceRadius(y: number, angle: number) {
  let r = 0;
  for (const tier of TREE_TIERS) {
    const s = tierSurfaceRadius(tier, y, angle);
    if (s > r) r = s;
  }
  return r;
}

function buildGarlandPath(
  turns: number,
  yStart: number,
  yEnd: number,
  phase: number,
  count: number,
  radial: (y: number, angle: number) => number,
) {
  const pts: THREE.Vector3[] = [];
  const radii: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const y = yStart + (yEnd - yStart) * t;
    const a = phase + t * Math.PI * 2 * turns;
    const droop = 0.14 * Math.sin(t * Math.PI * turns * 2 + phase + 1.2);
    const yy = y + droop;
    ys.push(yy);
    radii.push(Math.max(radial(yy, a), 0.06) - 0.008);
    pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  // Limit outward radius jumps at tier rims so the cable drapes over the
  // branch edge instead of snapping out into mid-air.
  const maxStep = 0.3;
  for (let i = count - 1; i >= 0; i--) {
    radii[i] = Math.min(radii[i], radii[i + 1] + maxStep);
  }
  return pts.map((p, i) => p.multiplyScalar(radii[i]).setY(ys[i]));
}

function makeGarland(color: string, points: THREE.Vector3[], tubeRadius: number) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 320, tubeRadius, 5, false);
  colorize(geo, color);
  geo.deleteAttribute("uv");
  return flattenGeometry(geo);
}

export function makeStarGeometry() {
  const shape = new THREE.Shape();
  const spikes = 5;
  const outer = 0.66;
  const inner = 0.28;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (spikes * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 1,
    steps: 1,
  });
  geo.center();
  colorize(geo, COLORS.goldBright);
  geo.deleteAttribute("uv");
  return flattenGeometry(geo);
}

export type TreeResult = {
  group: THREE.Group;
  starPos: THREE.Vector3;
  anchors: THREE.Vector3[];
  starEmissive: { value: number };
  /** Star topper mesh, hidden while it "becomes" the comet. */
  star: THREE.Mesh;
  splats: SplatSpec[];
};

export function createTree(shared: SharedUniforms): TreeResult {
  const group = new THREE.Group();
  group.name = "tree";
  const rng = makeRng(20241225);
  const splats: SplatSpec[] = [];

  // ---- Trunk ----
  const trunkParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.24, 0.42, 2.0, 7, 1);
  colorize(trunk, COLORS.trunk);
  trunk.translate(0, 1.0, 0);
  trunkParts.push(trunk);
  const trunkSkirt = new THREE.CylinderGeometry(0.42, 0.62, 0.5, 7, 1);
  colorize(trunkSkirt, COLORS.trunkLight);
  trunkSkirt.translate(0, 0.25, 0);
  trunkParts.push(trunkSkirt);
  group.add(new THREE.Mesh(finishGeometry(trunkParts), createDioramaMaterial(shared)));

  // ---- Foliage tiers (sway slightly) ----
  const swayMat = createDioramaMaterial(shared, { sway: true });
  const tierMeshes: THREE.Mesh[] = [];
  for (const tier of TREE_TIERS) {
    const mesh = new THREE.Mesh(buildTierGeometry(tier), swayMat);
    mesh.updateMatrixWorld(true);
    tierMeshes.push(mesh);
    group.add(mesh);
  }

  // Radial raycast against the real foliage triangles: gives the exact
  // outer silhouette radius (scallops, droop, jitter included) so cords
  // and bulbs can rest on the visible surface instead of guessing.
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const outerRadiusAt = (y: number, angle: number) => {
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    rayOrigin.set(cx * 6.5, y, cz * 6.5);
    rayDir.set(-cx, 0, -cz);
    raycaster.set(rayOrigin, rayDir);
    const hits = raycaster.intersectObjects(tierMeshes, false);
    if (hits.length > 0) {
      return Math.hypot(hits[0].point.x, hits[0].point.z);
    }
    return treeSurfaceRadius(y, angle);
  };

  // ---- Snow clumps on the branches ----
  const clumpSpecs: Array<{ pos: THREE.Vector3; scale: THREE.Vector3; rot: number }> = [];
  for (const tier of TREE_TIERS) {
    const perTier = 9;
    for (let i = 0; i < perTier; i++) {
      const a = (i / perTier) * Math.PI * 2 + rng.range(0, 0.5);
      // Follow the scalloped rim so the snow sits on the branch tips.
      const droop = 0.2 * tier.radius * (0.45 + 0.55 * Math.cos(a * 5 + tier.seed));
      const rr = tier.radius * rng.range(0.86, 1.0);
      const y = tier.baseY - droop * rng.range(0.35, 0.7);
      const s = (tier.radius / 2.95) * rng.range(0.42, 0.62);
      clumpSpecs.push({
        pos: new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr),
        scale: new THREE.Vector3(s, s * rng.range(0.32, 0.46), s * rng.range(0.8, 1.05)),
        rot: rng.range(0, Math.PI),
      });
    }
  }
  const clumpGeo = flattenGeometry(new THREE.IcosahedronGeometry(1, 1));
  setInstancedColors(
    clumpGeo,
    new Array(clumpSpecs.length).fill(COLORS.snowBright),
  );
  const clumpMat = createDioramaMaterial(shared, { colorAttribute: "aColor" });
  const clumpMesh = new THREE.InstancedMesh(clumpGeo, clumpMat, clumpSpecs.length);
  const dummy = new THREE.Object3D();
  clumpSpecs.forEach((c, i) => {
    dummy.position.copy(c.pos);
    dummy.rotation.set(0.1, c.rot, 0.08);
    dummy.scale.copy(c.scale);
    dummy.updateMatrix();
    clumpMesh.setMatrixAt(i, dummy.matrix);
  });
  clumpMesh.instanceMatrix.needsUpdate = true;
  group.add(clumpMesh);

  // ---- Needle tufts for chunky foliage texture ----
  const tuftSpecs: Array<{ pos: THREE.Vector3; dir: THREE.Vector3; scale: number; color: string }> = [];
  for (const tier of TREE_TIERS) {
    const perTier = 11;
    for (let i = 0; i < perTier; i++) {
      const t = rng.range(0.08, 0.78);
      const a = rng.range(0, Math.PI * 2);
      const rr = tier.radius * (1 - t) * rng.range(0.98, 1.12);
      const y = tier.baseY + tier.height * t;
      const dir = new THREE.Vector3(
        Math.cos(a) * 0.95,
        -0.3 - rng.range(0, 0.35),
        Math.sin(a) * 0.95,
      ).normalize();
      tuftSpecs.push({
        pos: new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr),
        dir,
        scale: rng.range(0.7, 1.25) * (tier.radius / 2.95 + 0.35),
        color: TREE_GREENS[Math.floor(rng.range(1, TREE_GREENS.length - 1))],
      });
    }
  }
  const tuftGeo = flattenGeometry(new THREE.ConeGeometry(0.11, 0.42, 4, 1));
  tuftGeo.translate(0, 0.21, 0);
  setInstancedColors(tuftGeo, tuftSpecs.map((t) => t.color));
  const tuftMat = createDioramaMaterial(shared, { colorAttribute: "aColor", sway: true });
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftSpecs.length);
  const up = new THREE.Vector3(0, 1, 0);
  tuftSpecs.forEach((t, i) => {
    dummy.position.copy(t.pos);
    dummy.quaternion.setFromUnitVectors(up, t.dir);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
  });
  tuftMesh.instanceMatrix.needsUpdate = true;
  group.add(tuftMesh);

  // ---- Ornaments (glossy baubles) ----
  const ornamentColors = [
    COLORS.redBright,
    COLORS.red,
    COLORS.gold,
    COLORS.blue,
    COLORS.pinkLight,
    COLORS.pink,
    COLORS.cyanLight,
    COLORS.goldBright,
  ];
  const ornamentSpecs: Array<{ pos: THREE.Vector3; size: number; color: string; phase: number }> = [];
  for (const tier of TREE_TIERS) {
    const perTier = 9;
    for (let i = 0; i < perTier; i++) {
      const t = rng.range(0.12, 0.72);
      const a = ((i + rng.range(-0.25, 0.25)) / perTier) * Math.PI * 2 + tier.seed;
      const rr = tier.radius * (1 - t) * 1.02 + 0.06;
      const y = tier.baseY + tier.height * t - 0.08;
      ornamentSpecs.push({
        pos: new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr),
        size: rng.range(0.15, 0.23) * (0.72 + tier.radius / 9),
        color: ornamentColors[Math.floor(rng.next() * ornamentColors.length)],
        phase: rng.range(0, Math.PI * 2),
      });
    }
  }
  const ornamentGeo = flattenGeometry(new THREE.IcosahedronGeometry(1, 1));
  setInstancedColors(ornamentGeo, ornamentSpecs.map((o) => o.color));
  setInstancedFloats(
    ornamentGeo,
    "aPhase",
    new Float32Array(ornamentSpecs.map((o) => o.phase)),
  );
  const ornamentMat = createEmissiveOrnamentMaterial(shared);
  const ornamentMesh = new THREE.InstancedMesh(ornamentGeo, ornamentMat, ornamentSpecs.length);
  ornamentSpecs.forEach((o, i) => {
    dummy.position.copy(o.pos);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(o.size);
    dummy.updateMatrix();
    ornamentMesh.setMatrixAt(i, dummy.matrix);
    // subtle halo on the brighter baubles
    if (i % 4 === 0) {
      splats.push({
        position: o.pos.clone(),
        size: o.size * 1.9,
        color: o.color,
        intensity: 0.22,
        phase: o.phase,
      });
    }
  });
  ornamentMesh.instanceMatrix.needsUpdate = true;
  group.add(ornamentMesh);

  // ---- Garlands ----
  const garlandMat = createDioramaMaterial(shared);
  const pathA = buildGarlandPath(3.1, 1.75, 7.1, 0.4, 150, outerRadiusAt);
  const pathB = buildGarlandPath(2.6, 2.2, 6.7, 2.2, 130, outerRadiusAt);
  const garlandA = new THREE.Mesh(makeGarland("#0a0d2c", pathA, 0.042), garlandMat);
  const garlandB = new THREE.Mesh(makeGarland("#0a0d2c", pathB, 0.038), garlandMat);
  group.add(garlandA, garlandB);

  // ---- String lights ----
  const bulbSpecs: Array<{
    pos: THREE.Vector3;
    size: number;
    color: string;
    phase: number;
    speed: number;
  }> = [];

  // 1) lights wrapped along both garlands, seated on the cable itself
  const alongGarland = (path: THREE.Vector3[], count: number) => {
    for (let i = 0; i < count; i++) {
      const idx = Math.min(path.length - 1, Math.round(((i + 0.5) / count) * (path.length - 1)));
      const p = path[idx];
      const len = Math.hypot(p.x, p.z) || 1;
      const out = 0.035;
      bulbSpecs.push({
        pos: new THREE.Vector3(p.x + (p.x / len) * out, p.y - 0.025, p.z + (p.z / len) * out),
        size: rng.range(0.085, 0.13),
        color: BULB_COLORS[Math.floor(rng.next() * BULB_COLORS.length)],
        phase: rng.range(0, Math.PI * 2),
        speed: rng.range(0.9, 2.4),
      });
    }
  };
  alongGarland(pathA, 54);
  alongGarland(pathB, 42);

  // 2) scattered lights hugging the foliage
  for (let i = 0; i < 60; i++) {
    const y = rng.range(1.3, 7.75);
    const a = rng.range(0, Math.PI * 2);
    const surf = outerRadiusAt(y, a);
    if (surf < 0.2) continue;
    const r = surf + 0.02;
    bulbSpecs.push({
      pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
      size: rng.range(0.08, 0.125),
      color: BULB_COLORS[Math.floor(rng.next() * BULB_COLORS.length)],
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.8, 2.6),
    });
  }

  const bulbGeo = new THREE.IcosahedronGeometry(1, 0);
  setInstancedColors(bulbGeo, bulbSpecs.map((b) => b.color));
  setInstancedFloats(bulbGeo, "aPhase", new Float32Array(bulbSpecs.map((b) => b.phase)));
  setInstancedFloats(bulbGeo, "aSpeed", new Float32Array(bulbSpecs.map((b) => b.speed)));
  const bulbMat = createBulbMaterial(shared.uTime);
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbSpecs.length);
  bulbSpecs.forEach((b, i) => {
    dummy.position.copy(b.pos);
    dummy.rotation.set(b.phase, b.phase * 0.7, 0);
    dummy.scale.setScalar(b.size);
    dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
    if (i % 4 === 0) {
      splats.push({
        position: b.pos.clone(),
        size: b.size * 3.2,
        color: b.color,
        intensity: 0.3,
        phase: b.phase,
      });
    }
  });
  bulbMesh.instanceMatrix.needsUpdate = true;
  group.add(bulbMesh);

  // ---- Tree skirt ----
  const skirtGeo = new THREE.CylinderGeometry(3.25, 3.55, 0.34, 22, 1);
  colorize(skirtGeo, COLORS.redDeep);
  skirtGeo.deleteAttribute("uv");
  const skirt = flattenGeometry(skirtGeo);
  skirt.translate(0, 0.17, 0);
  group.add(new THREE.Mesh(skirt, createDioramaMaterial(shared, { emissive: 0.06 })));

  // ---- Star topper ----
  const starEmissive = { value: 1.0 };
  const starMat = createDioramaMaterial(shared, { emissive: 0 });
  starMat.uniforms.uEmissive = starEmissive;
  const star = new THREE.Mesh(makeStarGeometry(), starMat);
  const starPos = new THREE.Vector3(0, TREE_TOP + 0.4, 0);
  star.position.copy(starPos);
  star.scale.setScalar(1.15);
  group.add(star);

  splats.push({
    position: starPos.clone(),
    size: 1.9,
    color: COLORS.warmWhite,
    intensity: 0.62,
    phase: 0,
  });
  splats.push({
    position: starPos.clone().add(new THREE.Vector3(0, 0.1, 0)),
    size: 0.95,
    color: COLORS.gold,
    intensity: 0.55,
    phase: 1.7,
  });

  // Warm glow mist around the tree base
  splats.push({
    position: new THREE.Vector3(0, 2.4, 0),
    size: 4.5,
    color: COLORS.skyLight,
    intensity: 0.12,
    phase: 2.2,
  });

  // ---- Anchors for the shader point lights ----
  const anchors = [
    new THREE.Vector3(0, 2.3, 1.4),
    new THREE.Vector3(-1.5, 3.7, -0.4),
    new THREE.Vector3(1.1, 5.2, -0.6),
    new THREE.Vector3(0, 2.0, -1.6),
  ];

  return { group, starPos, anchors, starEmissive, star, splats };
}
