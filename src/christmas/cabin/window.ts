import * as THREE from "three";
import { COLORS, TREE_GREENS } from "../palette";
import { colorize, finishGeometry, makeRng } from "../utils";
import { createSharedUniforms, type SharedUniforms } from "../shaders/common";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createTree } from "../scene/tree";
import { createGifts } from "../scene/gifts";
import { createSplatMesh, type SplatSpec } from "../scene/splats";

export const CABIN_WINDOW = {
  x: -2.95,
  x0: -3.75,
  x1: -2.15,
  y0: 1.45,
  y1: 4.0,
} as const;

// Must match the cabin camera pitch in cabinScene.ts so exterior layers line
// up with the orthographic window opening.
const VIEW_PITCH_COS = Math.cos(THREE.MathUtils.degToRad(25));
const VIEW_PITCH_SIN = Math.sin(THREE.MathUtils.degToRad(25));
const screenToWorldY = (v: number, z: number) => (v + VIEW_PITCH_SIN * z) / VIEW_PITCH_COS;

const TREE_SCALE = 0.22;
const TREE_POS = new THREE.Vector3(CABIN_WINDOW.x, 1.02, -5.9);
const SNOW_GROUND_Y = 1.03;

type SnowSpec = {
  x: number;
  z: number;
  speed: number;
  phase: number;
  size: number;
};

function makePineGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.08, 0.14, 0.8, 5);
  trunk.translate(0, 0.4, 0);
  colorize(trunk, COLORS.trunk);
  parts.push(trunk);

  const tiers = [
    { y: 0.35, r: 0.9, h: 1.25, green: TREE_GREENS[1] },
    { y: 1.05, r: 0.68, h: 1.12, green: TREE_GREENS[2] },
    { y: 1.7, r: 0.44, h: 0.95, green: TREE_GREENS[3] },
  ];
  for (const t of tiers) {
    const cone = new THREE.ConeGeometry(t.r, t.h, 7, 1);
    cone.translate(0, t.y + t.h * 0.5, 0);
    colorize(cone, t.green);
    parts.push(cone);

    const snow = new THREE.ConeGeometry(t.r * 0.94, t.h * 0.66, 7, 1);
    snow.translate(0, t.y + t.h * 0.62, 0);
    colorize(snow, COLORS.snowMid);
    parts.push(snow);
  }
  return finishGeometry(parts);
}

function addPine(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  scale: number,
  rotation: number,
) {
  const mesh = new THREE.Mesh(makePineGeometry(), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotation;
  mesh.scale.setScalar(scale);
  parent.add(mesh);
}

function buildExterior(shared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "window-exterior";

  // Night sky bands, positioned in screen space behind the window.
  const skyZ = -12.5;
  const skyBands = [
    { v0: 2.5, v1: 4.15, color: "#2a3078" },
    { v0: 4.15, v1: 4.55, color: "#232a6e" },
    { v0: 4.55, v1: 4.95, color: "#181d57" },
    { v0: 4.95, v1: 5.3, color: "#10143f" },
    { v0: 5.3, v1: 5.9, color: "#090b28" },
  ];
  for (const band of skyBands) {
    const y0 = screenToWorldY(band.v0, skyZ);
    const y1 = screenToWorldY(band.v1, skyZ);
    const geo = new THREE.BoxGeometry(10, y1 - y0, 0.2);
    geo.translate(CABIN_WINDOW.x, (y0 + y1) / 2, skyZ);
    group.add(
      new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(band.color) })),
    );
  }

  const moonZ = -12.3;
  const moon = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.115, 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff3bf") }),
  );
  moon.position.set(-2.42, screenToWorldY(5.18, moonZ), moonZ);
  group.add(moon);
  const moonHalo = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.24, 2),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#c8d5f2"),
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  moonHalo.position.copy(moon.position);
  group.add(moonHalo);

  const snowMat = createDioramaMaterial(shared);
  const ground = new THREE.BoxGeometry(14, 0.34, 3.3);
  ground.translate(CABIN_WINDOW.x, SNOW_GROUND_Y - 0.17, -6.2);
  colorize(ground, COLORS.snowMid);
  group.add(new THREE.Mesh(ground, snowMat));

  // Snowy peaks sit just above the snow bank horizon.
  const mountainSpecs = [
    { x: CABIN_WINDOW.x - 0.42, z: -9.3, s: 0.34, vBase: 4.18, color: "#191f56" },
    { x: CABIN_WINDOW.x + 0.12, z: -9.7, s: 0.36, vBase: 4.2, color: "#111640" },
    { x: CABIN_WINDOW.x + 0.86, z: -9.45, s: 0.31, vBase: 4.16, color: "#232a6e" },
    { x: CABIN_WINDOW.x - 0.95, z: -9.8, s: 0.28, vBase: 4.14, color: "#232a6e" },
  ];
  for (const m of mountainSpecs) {
    const parts: THREE.BufferGeometry[] = [];
    const rock = new THREE.ConeGeometry(2.1, 2.7, 4);
    rock.rotateY(0.4);
    rock.translate(0, 1.35, 0);
    colorize(rock, m.color);
    parts.push(rock);
    const cap = new THREE.ConeGeometry(1.05, 1.2, 4);
    cap.rotateY(0.4);
    cap.translate(0, 2.22, 0);
    colorize(cap, COLORS.snowDeep);
    parts.push(cap);
    const mesh = new THREE.Mesh(finishGeometry(parts), snowMat);
    mesh.position.set(m.x, screenToWorldY(m.vBase, m.z), m.z);
    mesh.scale.setScalar(m.s);
    group.add(mesh);
  }

  const pineMat = createDioramaMaterial(shared);
  addPine(group, pineMat, CABIN_WINDOW.x - 0.58, SNOW_GROUND_Y, -7.4, 0.4, 0.2);
  addPine(group, pineMat, CABIN_WINDOW.x + 0.6, SNOW_GROUND_Y, -7.25, 0.34, -0.35);

  // Low snow mounds along the front of the tree, just above the sill.
  const driftSpecs = [
    { x: TREE_POS.x - 0.34, z: TREE_POS.z + 0.82, r: 0.27, color: COLORS.snowBright },
    { x: TREE_POS.x + 0.32, z: TREE_POS.z + 0.88, r: 0.25, color: COLORS.snowMid },
    { x: TREE_POS.x - 0.02, z: TREE_POS.z + 0.7, r: 0.22, color: COLORS.snowBright },
  ];
  for (const d of driftSpecs) {
    const drift = new THREE.IcosahedronGeometry(d.r, 0);
    drift.scale(1.4, 0.32, 1.0);
    drift.translate(d.x, SNOW_GROUND_Y, d.z);
    colorize(drift, d.color);
    group.add(new THREE.Mesh(drift, snowMat));
  }

  return group;
}

/** Window opening, curtains, and the original tree seen through the glass. */
export function createCabinWindow(roomShared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "cabin-window";

  const windowShared = createSharedUniforms();
  windowShared.uMoonDir.value.set(0.34, 0.56, 0.76).normalize();
  windowShared.uMoonColor.value.set("#c8d5f2");
  windowShared.uSkyColor.value.set("#4749a5");
  windowShared.uGroundColor.value.set("#1f2547");
  windowShared.uFogColor.value.set("#191f56");
  windowShared.uFogDensity.value = 0.018;

  group.add(buildExterior(windowShared));

  const tree = createTree(windowShared);
  tree.starEmissive.value = 1.2;
  const gifts = createGifts(windowShared);

  const treeWorld = new THREE.Group();
  treeWorld.position.copy(TREE_POS);
  treeWorld.scale.setScalar(TREE_SCALE);
  treeWorld.add(tree.group, gifts);
  treeWorld.add(createSplatMesh(tree.splats, windowShared.uTime));
  group.add(treeWorld);

  const toWorld = (v: THREE.Vector3) => v.clone().multiplyScalar(TREE_SCALE).add(TREE_POS);
  const lightLocals = [
    tree.starPos.clone(),
    tree.anchors[0].clone(),
    tree.anchors[1].clone(),
    tree.anchors[2].clone(),
    tree.anchors[3].clone(),
    new THREE.Vector3(0, 3.6, 0.8),
  ];
  const lightColors = [
    COLORS.goldBright,
    COLORS.gold,
    COLORS.redBright,
    COLORS.cyanLight,
    COLORS.pinkLight,
    COLORS.warmWhite,
  ];
  const lightIntensities = [2.45, 1.9, 1.45, 1.15, 1.2, 1.0];
  lightLocals.forEach((local, i) => {
    windowShared.uLightPos.value[i].copy(toWorld(local));
    windowShared.uLightColor.value[i].set(lightColors[i]);
    windowShared.uLightIntensity.value[i] = lightIntensities[i];
  });
  // World-space light positions used by the exterior shader. They must follow
  // the window when portrait mode shifts and widens the whole view.
  const baseLightPositions = windowShared.uLightPos.value.map((p) => p.clone());

  const rng = makeRng(6612);
  const snowCount = 58;
  const snowSpecs: SnowSpec[] = [];
  for (let i = 0; i < snowCount; i++) {
    snowSpecs.push({
      x: rng.range(CABIN_WINDOW.x0 - 0.1, CABIN_WINDOW.x1 + 0.1),
      z: rng.range(-7.35, -4.65),
      speed: rng.range(0.12, 0.3),
      phase: rng.range(0, 1),
      size: rng.range(0.045, 0.095),
    });
  }
  const snowGeo = new THREE.BoxGeometry(1, 1, 1);
  const snowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.snowBright) });
  const snow = new THREE.InstancedMesh(snowGeo, snowMat, snowCount);
  snow.frustumCulled = false;
  group.add(snow);
  const dummy = new THREE.Object3D();

  const frameParts: THREE.BufferGeometry[] = [];
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    ry = 0,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    colorize(geo, color);
    frameParts.push(geo);
  };

  const midX = (CABIN_WINDOW.x0 + CABIN_WINDOW.x1) * 0.5;
  const width = CABIN_WINDOW.x1 - CABIN_WINDOW.x0;
  const midY = (CABIN_WINDOW.y0 + CABIN_WINDOW.y1) * 0.5;
  const height = CABIN_WINDOW.y1 - CABIN_WINDOW.y0;

  addBox(width + 0.36, 0.22, 0.38, midX, CABIN_WINDOW.y1 + 0.05, -4.02, COLORS.trunkLight);
  addBox(width + 0.36, 0.2, 0.7, midX, CABIN_WINDOW.y0 - 0.04, -3.84, COLORS.trunkLight);
  addBox(0.22, height + 0.3, 0.38, CABIN_WINDOW.x0 - 0.07, midY, -4.02, COLORS.trunkLight);
  addBox(0.22, height + 0.3, 0.38, CABIN_WINDOW.x1 + 0.07, midY, -4.02, COLORS.trunkLight);
  addBox(width + 0.56, 0.085, 0.46, midX, CABIN_WINDOW.y1 + 0.19, -3.98, COLORS.trunk);
  addBox(width + 0.56, 0.08, 0.46, midX, CABIN_WINDOW.y0 - 0.15, -3.82, COLORS.trunk);

  const rod = new THREE.CylinderGeometry(0.04, 0.04, width + 0.74, 6);
  rod.rotateZ(Math.PI / 2);
  rod.translate(midX, CABIN_WINDOW.y1 + 0.25, -3.9);
  colorize(rod, COLORS.trunk);
  frameParts.push(rod);
  for (const x of [CABIN_WINDOW.x0 - 0.4, CABIN_WINDOW.x1 + 0.4]) {
    const finial = new THREE.IcosahedronGeometry(0.08, 0);
    finial.translate(x, CABIN_WINDOW.y1 + 0.25, -3.9);
    colorize(finial, COLORS.gold);
    frameParts.push(finial);
  }

  const curtainColors = [COLORS.redDeep, COLORS.red, COLORS.redBright];
  for (const side of [-1, 1]) {
    const outerX = side < 0 ? CABIN_WINDOW.x0 - 0.19 : CABIN_WINDOW.x1 + 0.19;
    const innerX = side < 0 ? CABIN_WINDOW.x0 + 0.01 : CABIN_WINDOW.x1 - 0.01;
    addBox(0.29, height - 0.08, 0.16, outerX, midY + 0.04, -3.86, curtainColors[1]);
    addBox(0.15, height - 0.2, 0.14, innerX, midY + 0.05, -3.84, curtainColors[2]);
    addBox(0.36, 0.92, 0.17, outerX + side * 0.04, CABIN_WINDOW.y0 + 0.5, -3.85, curtainColors[0]);
    addBox(0.17, 0.76, 0.14, innerX - side * 0.04, CABIN_WINDOW.y0 + 0.47, -3.83, curtainColors[1]);

    const tie = new THREE.CylinderGeometry(0.05, 0.05, 0.28, 6);
    tie.rotateZ(Math.PI / 2);
    tie.translate(outerX, CABIN_WINDOW.y0 + 0.96, -3.8);
    colorize(tie, COLORS.gold);
    frameParts.push(tie);
  }

  for (let i = 0; i < 5; i++) {
    const lump = new THREE.IcosahedronGeometry(0.1 + (i % 2) * 0.035, 0);
    lump.scale(1.35, 0.5, 1.1);
    lump.translate(
      CABIN_WINDOW.x0 + 0.28 + i * ((width - 0.5) / 4),
      CABIN_WINDOW.y0 + 0.06,
      -3.72,
    );
    colorize(lump, i % 2 === 0 ? COLORS.snowBright : COLORS.snowMid);
    frameParts.push(lump);
  }

  const frame = new THREE.Mesh(
    finishGeometry(frameParts),
    createDioramaMaterial(roomShared, { emissive: 0.01 }),
  );
  group.add(frame);

  const setPortrait = (portrait: boolean) => {
    // Portrait doubles the window opening laterally around its original
    // center; the exterior tree keeps its natural proportions.
    frame.scale.x = portrait ? 2 : 1;
    frame.position.x = portrait ? -CABIN_WINDOW.x : 0;

    windowShared.uLightPos.value.forEach((p, i) => {
      p.copy(baseLightPositions[i]).add(group.position);
    });
  };

  const splats: SplatSpec[] = [
    {
      position: new THREE.Vector3(CABIN_WINDOW.x, midY + 0.1, -3.66),
      size: 3.5,
      color: COLORS.warmWhite,
      intensity: 0.14,
      phase: 0.9,
    },
    {
      position: new THREE.Vector3(TREE_POS.x, TREE_POS.y + 8.3 * TREE_SCALE, TREE_POS.z),
      size: 1.9,
      color: COLORS.gold,
      intensity: 0.34,
      phase: 2.2,
    },
    {
      position: new THREE.Vector3(TREE_POS.x, TREE_POS.y + 0.5, TREE_POS.z),
      size: 2.6,
      color: COLORS.warmWhite,
      intensity: 0.16,
      phase: 4.4,
    },
  ];

  const update = (elapsed: number, camera: THREE.Camera) => {
    windowShared.uTime.value = elapsed;
    windowShared.uCameraPos.value.copy(camera.position);
    windowShared.uLightIntensity.value[0] = 2.35 + 0.18 * Math.sin(elapsed * 1.5);

    snowSpecs.forEach((s, i) => {
      const fall = (s.phase + elapsed * s.speed) % 1;
      const y = CABIN_WINDOW.y1 + 0.04 - fall * (height + 0.12);
      dummy.position.set(
        s.x + Math.sin(elapsed * 0.55 + s.phase * 6.28) * 0.07,
        y,
        s.z + Math.cos(elapsed * 0.4 + s.phase * 5.1) * 0.035,
      );
      dummy.rotation.set(s.phase * 4, s.phase * 7, 0);
      dummy.scale.setScalar(s.size);
      dummy.updateMatrix();
      snow.setMatrixAt(i, dummy.matrix);
    });
    snow.instanceMatrix.needsUpdate = true;
  };

  return { group, splats, update, setPortrait };
}
