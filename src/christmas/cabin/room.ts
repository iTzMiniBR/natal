import * as THREE from "three";
import { BULB_COLORS, COLORS, TREE_GREENS } from "../palette";
import {
  colorize,
  finishGeometry,
  makeRng,
  setInstancedColors,
  setInstancedFloats,
} from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createBulbMaterial } from "../shaders/bulbMaterial";
import type { SharedUniforms } from "../shaders/common";
import type { SplatSpec } from "../scene/splats";
import { createCabinFire } from "./fire";
import { CABIN_WINDOW, createCabinWindow } from "./window";


const WOOD_DARK = "#3a1a0e";
const WOOD_MID = "#5c2e14";
const WOOD_WARM = "#8a4a20";
const WOOD_LIGHT = "#a84f16";
const STONE = "#3b4878";
const CREAM = "#fff3bf";

const BRICKS = ["#5c2e14", "#6d1727", "#8f2030", "#4a1020", "#a84f16"];

const FIRE_X = 0;
const DOOR_X = 2.85;
const LANT_X = -1.55;
const LANT_Y = 3.55;
const LANT_Z = -2.35;
const TABLE_X = 2.0;
const TABLE_Z = -2.62;
const TABLE_SCALE = 0.78;
const RUG_X = 0.0;
const RUG_Z = -1.95;

const P_WALL_HALF_W = 4.2;
const P_WALL_TOP = 9.6;
// Portrait window doubles laterally (3.2 wide) and sits above the mantel,
// with its right side cropped by the phone viewport.
const P_HOLE = { x0: -0.05, x1: 3.15, y0: 3.45, y1: 6.0 };
const P_WIN_SHIFT_X = 4.5;
const P_WIN_SHIFT_Y = 2.0;

type Parts = THREE.BufferGeometry[];

function box(
  parts: Parts,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string,
  ry = 0,
) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  colorize(geo, color);
  parts.push(geo);
  return geo;
}

function cyl(
  parts: Parts,
  rTop: number,
  rBottom: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  color: string,
  rotX = 0,
  rotZ = 0,
) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
  if (rotX) geo.rotateX(rotX);
  if (rotZ) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  colorize(geo, color);
  parts.push(geo);
  return geo;
}

function addBrickFace(
  parts: Parts,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z: number,
  rng: ReturnType<typeof makeRng>,
) {
  let row = 0;
  for (let y = y0; y < y1 - 0.02; y += 0.19) {
    const h = Math.min(0.18, y1 - y);
    let x = x0 + (row % 2) * 0.18;
    while (x < x1 - 0.04) {
      const w = Math.min(0.37, x1 - x);
      if (w < 0.09) break;
      box(
        parts,
        w - 0.025,
        h - 0.025,
        0.055,
        x + w * 0.5,
        y + h * 0.5,
        z,
        BRICKS[Math.floor(rng.next() * BRICKS.length)],
      );
      x += w;
    }
    row += 1;
  }
}

function addWreath(
  parts: Parts,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
) {
  const ring = new THREE.TorusGeometry(radius, radius * 0.19, 5, 12);
  ring.translate(cx, cy, cz);
  colorize(ring, TREE_GREENS[2]);
  parts.push(ring);

  const needleCount = 16;
  for (let i = 0; i < needleCount; i++) {
    const a = (i / needleCount) * Math.PI * 2 + 0.2;
    const cone = new THREE.ConeGeometry(radius * 0.14, radius * 0.46, 4, 1);
    cone.rotateZ(a - Math.PI / 2);
    cone.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz + 0.015);
    colorize(cone, TREE_GREENS[1 + (i % 3)]);
    parts.push(cone);
  }

  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.5;
    const berry = new THREE.IcosahedronGeometry(radius * 0.085, 0);
    berry.translate(
      cx + Math.cos(a) * radius * 0.9,
      cy + Math.sin(a) * radius * 0.9,
      cz + 0.055,
    );
    colorize(berry, i % 2 === 0 ? COLORS.redBright : COLORS.gold);
    parts.push(berry);
  }

  const bowY = cy - radius * 0.92;
  for (const side of [-1, 1]) {
    const lobe = new THREE.ConeGeometry(radius * 0.2, radius * 0.48, 4, 1);
    lobe.rotateZ(side * Math.PI * 0.5);
    lobe.translate(cx + side * radius * 0.22, bowY, cz + 0.06);
    colorize(lobe, COLORS.redBright);
    parts.push(lobe);
  }
  const knot = new THREE.IcosahedronGeometry(radius * 0.13, 0);
  knot.translate(cx, bowY, cz + 0.08);
  colorize(knot, COLORS.red);
  parts.push(knot);

  for (let i = 0; i < 3; i++) {
    const a = 1.2 + i * 2.1;
    const pinecone = new THREE.ConeGeometry(radius * 0.1, radius * 0.3, 5, 1);
    pinecone.translate(
      cx + Math.cos(a) * radius * 1.04,
      cy + Math.sin(a) * radius * 1.04,
      cz + 0.03,
    );
    colorize(pinecone, WOOD_WARM);
    parts.push(pinecone);
  }
}

function addStocking(parts: Parts, x: number, y: number, z: number, color: string) {
  box(parts, 0.29, 0.58, 0.11, x, y, z, color);
  box(parts, 0.42, 0.18, 0.11, x + 0.09, y - 0.22, z + 0.01, color);
  box(parts, 0.34, 0.14, 0.13, x, y + 0.32, z, CREAM);
  const loop = new THREE.TorusGeometry(0.055, 0.018, 4, 6);
  loop.translate(x, y + 0.45, z);
  colorize(loop, COLORS.gold);
  parts.push(loop);
}

function addGift(
  parts: Parts,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  boxColor: string,
  ribbon: string,
  ry: number,
) {
  const place = (geo: THREE.BufferGeometry, color: string) => {
    colorize(geo, color);
    geo.rotateY(ry);
    geo.translate(x, y, z);
    parts.push(geo);
  };

  const body = new THREE.BoxGeometry(w, h, d);
  body.translate(0, h * 0.5, 0);
  place(body, boxColor);

  const lid = new THREE.BoxGeometry(w * 1.07, h * 0.16, d * 1.07);
  lid.translate(0, h * 0.94, 0);
  place(lid, boxColor);

  const bandA = new THREE.BoxGeometry(w * 0.13, h * 1.04, d * 1.08);
  bandA.translate(0, h * 0.53, 0);
  place(bandA, ribbon);

  const bandB = new THREE.BoxGeometry(w * 1.08, h * 1.1, d * 0.13);
  bandB.translate(0, h * 0.56, 0);
  place(bandB, ribbon);

  const knot = new THREE.IcosahedronGeometry(Math.min(w, d) * 0.12, 0);
  knot.translate(0, h * 1.14, 0);
  place(knot, ribbon);

  for (const side of [-1, 1]) {
    const lobe = new THREE.ConeGeometry(Math.min(w, d) * 0.1, Math.min(w, d) * 0.28, 4, 1);
    lobe.rotateZ(side * Math.PI * 0.5);
    lobe.translate(side * w * 0.14, h * 1.12, 0);
    place(lobe, ribbon);
  }
}

/** Full interior: log walls, hearth, tree window, furniture, treats and door. */
export function createCabinRoom(shared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "cabin-room";
  const rng = makeRng(12071984);
  const splats: SplatSpec[] = [];

  // ---------------------------------------------------------------- shell
  const shell: Parts = [];

  box(shell, 14, 0.18, 42, 0, -0.1, 8, WOOD_DARK);
  const floorColors = [WOOD_DARK, "#4a2411", WOOD_MID, "#6b3416", WOOD_WARM];
  for (let i = 0; i < 26; i++) {
    const x = -7 + i * 0.54;
    box(
      shell,
      0.53,
      0.14,
      42,
      x + 0.265,
      0.02,
      8,
      floorColors[Math.floor(rng.next() * floorColors.length)],
    );
  }

  // Back wall: dark backing around the real window hole + vertical planks.
  const wallSections = [
    { x0: -6.85, x1: CABIN_WINDOW.x0, y0: 0, y1: 6.3 },
    { x0: CABIN_WINDOW.x1, x1: 6.85, y0: 0, y1: 6.3 },
    { x0: CABIN_WINDOW.x0, x1: CABIN_WINDOW.x1, y0: 0, y1: CABIN_WINDOW.y0 },
    { x0: CABIN_WINDOW.x0, x1: CABIN_WINDOW.x1, y0: CABIN_WINDOW.y1, y1: 6.3 },
  ];
  for (const s of wallSections) {
    box(
      shell,
      s.x1 - s.x0,
      s.y1 - s.y0,
      0.22,
      (s.x0 + s.x1) * 0.5,
      (s.y0 + s.y1) * 0.5,
      -4.36,
      WOOD_DARK,
    );
    let x = s.x0;
    while (x < s.x1 - 0.03) {
      const w = Math.min(rng.range(0.46, 0.62), s.x1 - x);
      if (w < 0.08) break;
      box(
        shell,
        w - 0.022,
        s.y1 - s.y0,
        0.16,
        x + w * 0.5,
        (s.y0 + s.y1) * 0.5,
        -4.22,
        floorColors[Math.floor(rng.next() * floorColors.length)],
      );
      x += w;
    }
  }

  for (const side of [-1, 1]) {
    box(shell, 0.3, 6.4, 32, side * 6.85, 3.2, 11, WOOD_DARK);
    for (let i = 0; i < 9; i++) {
      const z = -3.4 + i * 2.3;
      box(shell, 0.16, 6.15, 0.25, side * 6.65, 3.1, z, WOOD_MID);
    }
    for (let i = 0; i < 5; i++) {
      box(shell, 0.14, 0.18, 31, side * 6.64, 1.0 + i * 1.18, 11, WOOD_MID);
    }
  }
  // Open-top shell: the diorama is viewed from above with an orthographic
  // camera, so a ceiling would occlude the whole room.
  const leftBaseEnd = DOOR_X - 0.77;
  box(
    shell,
    leftBaseEnd + 6.85,
    0.22,
    0.12,
    (leftBaseEnd - 6.85) * 0.5,
    0.14,
    -4.1,
    WOOD_MID,
  );
  const rightBaseStart = DOOR_X + 0.77;
  box(
    shell,
    6.85 - rightBaseStart,
    0.22,
    0.12,
    (6.85 + rightBaseStart) * 0.5,
    0.14,
    -4.1,
    WOOD_MID,
  );
  for (const side of [-1, 1]) {
    box(shell, 0.12, 0.22, 31, side * 6.64, 0.14, 11, WOOD_MID);
  }

  const shellMesh = new THREE.Mesh(finishGeometry(shell), createDioramaMaterial(shared));
  shellMesh.name = "shell-wide";
  group.add(shellMesh);

  // Portrait shell: narrow column with the window raised above the fireplace.
  const pShell: Parts = [];
  const pRng = makeRng(60412937);
  box(pShell, P_WALL_HALF_W * 2, 0.18, 42, 0, -0.1, 8, WOOD_DARK);
  const pBoards = 16;
  const pBoardW = (P_WALL_HALF_W * 2) / pBoards;
  for (let i = 0; i < pBoards; i++) {
    box(
      pShell,
      pBoardW - 0.008,
      0.14,
      42,
      -P_WALL_HALF_W + pBoardW * (i + 0.5),
      0.02,
      8,
      floorColors[Math.floor(pRng.next() * floorColors.length)],
    );
  }
  const pSections = [
    { x0: -P_WALL_HALF_W, x1: P_HOLE.x0, y0: 0, y1: P_WALL_TOP },
    { x0: P_HOLE.x1, x1: P_WALL_HALF_W, y0: 0, y1: P_WALL_TOP },
    { x0: P_HOLE.x0, x1: P_HOLE.x1, y0: 0, y1: P_HOLE.y0 },
    { x0: P_HOLE.x0, x1: P_HOLE.x1, y0: P_HOLE.y1, y1: P_WALL_TOP },
  ];
  for (const s of pSections) {
    box(
      pShell,
      s.x1 - s.x0,
      s.y1 - s.y0,
      0.22,
      (s.x0 + s.x1) * 0.5,
      (s.y0 + s.y1) * 0.5,
      -4.36,
      WOOD_DARK,
    );
    let x = s.x0;
    while (x < s.x1 - 0.03) {
      const w = Math.min(pRng.range(0.46, 0.62), s.x1 - x);
      if (w < 0.08) break;
      box(
        pShell,
        w - 0.022,
        s.y1 - s.y0,
        0.16,
        x + w * 0.5,
        (s.y0 + s.y1) * 0.5,
        -4.22,
        floorColors[Math.floor(pRng.next() * floorColors.length)],
      );
      x += w;
    }
  }
  box(pShell, P_WALL_HALF_W * 2, 0.22, 0.12, 0, 0.14, -4.1, WOOD_MID);
  const portraitShellMesh = new THREE.Mesh(
    finishGeometry(pShell),
    createDioramaMaterial(shared),
  );
  portraitShellMesh.name = "shell-portrait";
  portraitShellMesh.visible = false;
  group.add(portraitShellMesh);

  // ------------------------------------------------------------ fireplace
  const hearth: Parts = [];
  const chimney: Parts = [];
  box(hearth, 3.3, 0.18, 1.1, FIRE_X, 0.09, -3.1, STONE);
  box(hearth, 0.86, 1.98, 0.62, FIRE_X - 1.05, 1.0, -3.55, BRICKS[0]);
  box(hearth, 0.86, 1.98, 0.62, FIRE_X + 1.05, 1.0, -3.55, BRICKS[0]);
  box(hearth, 3.0, 0.58, 0.62, FIRE_X, 2.08, -3.55, BRICKS[0]);
  box(chimney, 2.2, 3.7, 0.5, FIRE_X, 4.25, -3.86, WOOD_DARK);
  box(hearth, 2.9, 0.22, 0.8, FIRE_X, 2.43, -3.48, WOOD_WARM);
  box(hearth, 3.0, 0.12, 0.9, FIRE_X, 2.56, -3.45, WOOD_LIGHT);

  addBrickFace(hearth, FIRE_X - 1.48, FIRE_X - 0.62, 0.05, 1.98, -3.22, rng);
  addBrickFace(hearth, FIRE_X + 0.62, FIRE_X + 1.48, 0.05, 1.98, -3.22, rng);
  addBrickFace(hearth, FIRE_X - 0.62, FIRE_X + 0.62, 1.82, 2.36, -3.22, rng);

  for (const x of [FIRE_X - 0.99, FIRE_X + 0.99]) {
    box(chimney, 0.18, 3.5, 0.16, x, 4.25, -3.58, WOOD_MID);
  }

  const stockingSpecs = [
    { x: FIRE_X - 1.05, color: COLORS.redBright },
    { x: FIRE_X - 0.35, color: COLORS.green },
    { x: FIRE_X + 0.35, color: COLORS.pink },
    { x: FIRE_X + 1.05, color: COLORS.gold },
  ];
  for (const s of stockingSpecs) addStocking(hearth, s.x, 2.02, -3.03, s.color);

  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const x = FIRE_X - 1.4 + t * 2.8;
    const y = 2.61 + Math.sin(t * Math.PI * 2.1) * 0.07;
    const cone = new THREE.ConeGeometry(0.07, 0.28, 4, 1);
    cone.rotateZ((i % 3 - 1) * 0.6);
    cone.translate(x, y, -3.18 + (i % 2) * 0.04);
    colorize(cone, TREE_GREENS[1 + (i % 4)]);
    hearth.push(cone);
    if (i % 5 === 0) {
      const snow = new THREE.IcosahedronGeometry(0.1, 0);
      snow.scale(1.2, 0.45, 1);
      snow.translate(x + 0.05, y + 0.11, -3.13);
      colorize(snow, COLORS.snowBright);
      hearth.push(snow);
    }
  }
  for (let i = 0; i < 4; i++) {
    const pinecone = new THREE.ConeGeometry(0.07, 0.2, 5);
    pinecone.translate(FIRE_X - 1.2 + i * 0.8, 2.57, -3.1);
    colorize(pinecone, WOOD_WARM);
    hearth.push(pinecone);
  }

  const candleSpecs = [
    { x: FIRE_X - 0.95, h: 0.34, color: CREAM },
    { x: FIRE_X, h: 0.46, color: COLORS.redBright },
    { x: FIRE_X + 0.95, h: 0.3, color: CREAM },
  ];
  const flameParts: Parts = [];
  for (const c of candleSpecs) {
    cyl(hearth, 0.055, 0.062, c.h, 6, c.x, 2.62 + c.h * 0.5, -3.16, c.color);
    cyl(hearth, 0.008, 0.008, 0.055, 4, c.x, 2.62 + c.h + 0.02, -3.16, "#05061c");
    const flame = new THREE.ConeGeometry(0.05, 0.17, 5, 1);
    flame.translate(c.x, 2.62 + c.h + 0.1, -3.16);
    colorize(flame, COLORS.goldBright);
    flameParts.push(flame);
    const core = new THREE.ConeGeometry(0.024, 0.1, 4, 1);
    core.translate(c.x, 2.62 + c.h + 0.08, -3.14);
    colorize(core, COLORS.warmWhite);
    flameParts.push(core);
    splats.push({
      position: new THREE.Vector3(c.x, 2.62 + c.h + 0.13, -3.08),
      size: 0.62,
      color: COLORS.warmWhite,
      intensity: 0.2,
      phase: c.x * 1.7,
    });
  }

  addWreath(chimney, FIRE_X, 3.77, -3.56, 0.41);
  splats.push({
    position: new THREE.Vector3(FIRE_X, 3.77, -3.44),
    size: 1.65,
    color: COLORS.gold,
    intensity: 0.16,
    phase: 5.1,
  });
  const hearthMesh = new THREE.Mesh(
    finishGeometry(hearth),
    createDioramaMaterial(shared),
  );
  group.add(hearthMesh);

  // Kept separate so the tall chimney backdrop can disappear on phones,
  // where it would hide most of the lowered window.
  const chimneyMesh = new THREE.Mesh(
    finishGeometry(chimney),
    createDioramaMaterial(shared),
  );
  group.add(chimneyMesh);

  const flameMat = createDioramaMaterial(shared, { emissive: 1.35, noFog: true });
  const flameMesh = new THREE.Mesh(finishGeometry(flameParts), flameMat);
  group.add(flameMesh);

  const fire = createCabinFire(shared);
  group.add(fire.group);
  splats.push(...fire.splats);

  const windowView = createCabinWindow(shared);
  group.add(windowView.group);
  splats.push(...windowView.splats);

  // ------------------------------------------------------------------ rug
  const rug: Parts = [];
  const rugBase = new THREE.CircleGeometry(1.6, 24);
  rugBase.rotateX(-Math.PI / 2);
  rugBase.translate(0, 0.096, 0);
  colorize(rugBase, COLORS.redDeep);
  rug.push(rugBase);

  const rugInner = new THREE.CircleGeometry(1.37, 24);
  rugInner.rotateX(-Math.PI / 2);
  rugInner.translate(0, 0.101, 0);
  colorize(rugInner, COLORS.red);
  rug.push(rugInner);

  const rugRing = new THREE.RingGeometry(1.1, 1.2, 24);
  rugRing.rotateX(-Math.PI / 2);
  rugRing.translate(0, 0.107, 0);
  colorize(rugRing, COLORS.gold);
  rug.push(rugRing);

  const rugCenter = new THREE.CircleGeometry(0.28, 16);
  rugCenter.rotateX(-Math.PI / 2);
  rugCenter.translate(0, 0.111, 0);
  colorize(rugCenter, COLORS.gold);
  rug.push(rugCenter);

  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const fringe = new THREE.BoxGeometry(0.08, 0.025, 0.2);
    fringe.rotateY(-a);
    fringe.translate(Math.cos(a) * 1.67, 0.108, Math.sin(a) * 1.67);
    colorize(fringe, i % 2 === 0 ? COLORS.snowBright : COLORS.gold);
    rug.push(fringe);
  }
  const rugMesh = new THREE.Mesh(finishGeometry(rug), createDioramaMaterial(shared));
  rugMesh.position.set(RUG_X, 0, RUG_Z);
  rugMesh.scale.set(1.65, 1, 0.78);
  group.add(rugMesh);

  // ------------------------------------------------------------- armchair
  const chair: Parts = [];
  box(chair, 1.24, 0.3, 1.05, 0, 0.62, 0.02, COLORS.redDeep);
  box(chair, 1.1, 0.5, 0.95, 0, 0.36, 0, WOOD_MID);
  box(chair, 1.24, 0.86, 0.24, 0, 1.03, -0.45, COLORS.red);
  box(chair, 1.04, 0.18, 0.88, 0, 0.79, 0.08, COLORS.redBright);
  for (const side of [-1, 1]) {
    box(chair, 0.2, 0.58, 1.02, side * 0.64, 0.86, 0.02, COLORS.red);
    box(chair, 0.22, 0.14, 0.2, side * 0.55, 0.12, 0.38, WOOD_DARK);
    box(chair, 0.22, 0.14, 0.2, side * 0.55, 0.12, -0.38, WOOD_DARK);
  }
  box(chair, 0.84, 0.54, 0.08, 0.08, 1.13, -0.33, COLORS.gold);
  box(chair, 0.78, 0.12, 0.1, 0.08, 1.38, -0.33, COLORS.orange);
  for (let i = 0; i < 4; i++) {
    box(chair, 0.68, 0.035, 0.09, 0.08, 0.88 + i * 0.12, -0.345, COLORS.redBright);
  }
  const chairMesh = new THREE.Mesh(finishGeometry(chair), createDioramaMaterial(shared));
  chairMesh.position.set(-2.25, 0, -1.65);
  chairMesh.scale.setScalar(1.45);
  chairMesh.rotation.y = 0.45;
  group.add(chairMesh);

  // -------------------------------------------------------- table + treats
  const table: Parts = [];
  cyl(table, 0.72, 0.72, 0.12, 16, 0, 0.95, 0, WOOD_WARM);
  cyl(table, 0.16, 0.2, 0.82, 8, 0, 0.48, 0, WOOD_MID);
  cyl(table, 0.4, 0.46, 0.14, 10, 0, 0.07, 0, WOOD_MID);
  cyl(table, 0.34, 0.34, 0.035, 16, -0.14, 1.03, 0.08, COLORS.snowBright);
  cyl(table, 0.28, 0.28, 0.025, 16, -0.14, 1.055, 0.08, COLORS.snowMid);

  const cookieSpecs = [
    [-0.25, 0.17],
    [-0.09, 0.23],
    [0.03, 0.08],
    [-0.22, -0.06],
    [-0.04, -0.03],
  ];
  for (const [x, z] of cookieSpecs) {
    cyl(table, 0.105, 0.105, 0.055, 8, x, 1.085, z, COLORS.orange);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + x * 5;
      box(
        table,
        0.032,
        0.025,
        0.032,
        x + Math.cos(a) * 0.045,
        1.118,
        z + Math.sin(a) * 0.045,
        WOOD_DARK,
      );
    }
  }

  cyl(table, 0.095, 0.08, 0.36, 10, 0.42, 1.19, -0.2, COLORS.snowBright);
  cyl(table, 0.105, 0.105, 0.025, 10, 0.42, 1.38, -0.2, COLORS.snowMid);
  cyl(table, 0.018, 0.018, 0.46, 5, 0.47, 1.38, -0.19, COLORS.redBright, 0, -0.22);

  const tableMesh = new THREE.Mesh(finishGeometry(table), createDioramaMaterial(shared));
  tableMesh.position.set(TABLE_X, 0, TABLE_Z);
  tableMesh.scale.setScalar(TABLE_SCALE);
  group.add(tableMesh);

  // ---------------------------------------------------------------- gifts
  const gifts: Parts = [];
  addGift(gifts, 3.18, 0.08, -2.45, 0.96, 0.78, 0.86, COLORS.red, COLORS.gold, 0.18);
  addGift(gifts, 1.5, 0.08, -1.95, 0.78, 0.56, 0.74, COLORS.green, COLORS.snowBright, -0.28);
  addGift(gifts, 3.12, 0.08, -1.45, 0.72, 0.62, 0.68, COLORS.cyan, COLORS.redDeep, 0.42);
  addGift(gifts, 2.09, 0.08, -1.35, 0.58, 0.46, 0.56, COLORS.pinkLight, COLORS.gold, -0.6);
  addGift(gifts, 1.3, 0.08, -2.72, 0.5, 0.42, 0.5, COLORS.blue, COLORS.snowBright, 0.3);
  const giftsMesh = new THREE.Mesh(finishGeometry(gifts), createDioramaMaterial(shared));
  group.add(giftsMesh);

  // --------------------------------------------------------- hanging lantern
  const lanternFrame: Parts = [];
  cyl(lanternFrame, 0.014, 0.014, 2.18, 5, LANT_X, 5.21, LANT_Z, WOOD_DARK);
  box(lanternFrame, 0.34, 0.06, 0.34, LANT_X, LANT_Y + 0.26, LANT_Z, WOOD_DARK);
  box(lanternFrame, 0.34, 0.06, 0.34, LANT_X, LANT_Y - 0.26, LANT_Z, WOOD_DARK);
  for (const dx of [-0.14, 0.14]) {
    for (const dz of [-0.14, 0.14]) {
      box(lanternFrame, 0.04, 0.5, 0.04, LANT_X + dx, LANT_Y, LANT_Z + dz, WOOD_MID);
    }
  }
  const roof = new THREE.ConeGeometry(0.27, 0.18, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(LANT_X, LANT_Y + 0.38, LANT_Z);
  colorize(roof, WOOD_MID);
  lanternFrame.push(roof);
  const loop = new THREE.TorusGeometry(0.07, 0.02, 4, 6);
  loop.translate(LANT_X, LANT_Y + 0.49, LANT_Z);
  colorize(loop, COLORS.gold);
  lanternFrame.push(loop);
  const lanternFrameMesh = new THREE.Mesh(
    finishGeometry(lanternFrame),
    createDioramaMaterial(shared),
  );
  group.add(lanternFrameMesh);

  const glass: Parts = [];
  box(glass, 0.27, 0.44, 0.03, LANT_X, LANT_Y, LANT_Z - 0.16, COLORS.warmWhite);
  box(glass, 0.27, 0.44, 0.03, LANT_X, LANT_Y, LANT_Z + 0.16, COLORS.warmWhite);
  box(glass, 0.03, 0.44, 0.27, LANT_X - 0.16, LANT_Y, LANT_Z, COLORS.warmWhite);
  box(glass, 0.03, 0.44, 0.27, LANT_X + 0.16, LANT_Y, LANT_Z, COLORS.warmWhite);
  const lanternGlassMesh = new THREE.Mesh(
    finishGeometry(glass),
    createDioramaMaterial(shared, { emissive: 0.95, noFog: true }),
  );
  group.add(lanternGlassMesh);
  splats.push({
    position: new THREE.Vector3(LANT_X, LANT_Y, LANT_Z),
    size: 2.4,
    color: COLORS.warmWhite,
    intensity: 0.32,
    phase: 1.6,
  });

  // ------------------------------------------------------- return door
  const door: Parts = [];
  box(door, 0.18, 2.34, 0.18, DOOR_X - 0.63, 1.17, -3.98, WOOD_MID);
  box(door, 0.18, 2.34, 0.18, DOOR_X + 0.63, 1.17, -3.98, WOOD_MID);
  box(door, 1.44, 0.2, 0.18, DOOR_X, 2.28, -3.98, WOOD_MID);
  box(door, 1.02, 2.08, 0.13, DOOR_X, 1.04, -4.02, WOOD_WARM);

  box(door, 1.08, 0.46, 0.12, DOOR_X, 2.67, -4.04, WOOD_DARK);
  box(door, 0.94, 0.34, 0.05, DOOR_X, 2.67, -3.99, WOOD_MID);

  for (const x of [-0.36, -0.12, 0.12, 0.36]) {
    box(door, 0.025, 1.96, 0.015, DOOR_X + x, 1.04, -3.945, WOOD_DARK);
  }
  for (const y of [1.48, 0.76]) {
    box(door, 0.76, 0.7, 0.035, DOOR_X, y, -3.94, WOOD_MID);
    box(door, 0.62, 0.56, 0.025, DOOR_X, y, -3.915, WOOD_WARM);
  }
  for (const y of [1.9, 0.35]) {
    box(door, 0.13, 0.06, 0.045, DOOR_X - 0.48, y, -3.92, WOOD_DARK);
  }

  const knob = new THREE.CylinderGeometry(0.062, 0.062, 0.08, 8);
  knob.rotateX(Math.PI / 2);
  knob.translate(DOOR_X + 0.36, 1.04, -3.9);
  colorize(knob, COLORS.gold);
  door.push(knob);
  const keyhole = new THREE.IcosahedronGeometry(0.025, 0);
  keyhole.translate(DOOR_X + 0.36, 0.94, -3.94);
  colorize(keyhole, "#05061c");
  door.push(keyhole);

  addWreath(door, DOOR_X, 1.48, -3.87, 0.36);

  const star = new THREE.ExtrudeGeometry(
    (() => {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.13 : 0.055;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      shape.closePath();
      return shape;
    })(),
    { depth: 0.035, bevelEnabled: false, steps: 1 },
  );
  star.translate(DOOR_X, 2.67, -3.96);
  colorize(star, COLORS.gold);
  door.push(star);

  // A small wooden star above the plaque lifts the right side toward the ref.
  const upperStar = new THREE.ExtrudeGeometry(
    (() => {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.17 : 0.072;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      shape.closePath();
      return shape;
    })(),
    { depth: 0.04, bevelEnabled: false, steps: 1 },
  );
  upperStar.translate(DOOR_X, 3.32, -4.08);
  colorize(upperStar, COLORS.gold);
  door.push(upperStar);

  const doorMesh = new THREE.Mesh(finishGeometry(door), createDioramaMaterial(shared));
  group.add(doorMesh);

  const mat: Parts = [];
  box(mat, 1.45, 0.035, 0.72, DOOR_X, 0.09, -3.25, COLORS.redDeep);
  for (let i = 0; i < 6; i++) {
    box(mat, 1.3, 0.012, 0.045, DOOR_X, 0.112, -3.53 + i * 0.11, i % 2 === 0 ? COLORS.gold : COLORS.red);
  }
  const matMesh = new THREE.Mesh(finishGeometry(mat), createDioramaMaterial(shared));
  group.add(matMesh);

  splats.push({
    position: new THREE.Vector3(DOOR_X, 1.45, -3.62),
    size: 1.6,
    color: COLORS.gold,
    intensity: 0.17,
    phase: 3.4,
  });

  // ------------------------------------------------------- string lights
  const bulbSpecs: Array<{
    pos: THREE.Vector3;
    size: number;
    color: string;
    phase: number;
    speed: number;
  }> = [];
  const addBulbLine = (
    x0: number,
    x1: number,
    y: number,
    z: number,
    count: number,
    sag: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      bulbSpecs.push({
        pos: new THREE.Vector3(
          x0 + (x1 - x0) * t,
          y - Math.sin(t * Math.PI) * sag,
          z,
        ),
        size: rng.range(0.055, 0.08),
        color: BULB_COLORS[Math.floor(rng.next() * BULB_COLORS.length)],
        phase: rng.range(0, Math.PI * 2),
        speed: rng.range(0.8, 2.3),
      });
    }
  };
  addBulbLine(
    CABIN_WINDOW.x0 - 0.1,
    CABIN_WINDOW.x1 + 0.1,
    CABIN_WINDOW.y1 + 0.2,
    -3.7,
    13,
    0.11,
  );
  addBulbLine(DOOR_X - 0.72, DOOR_X + 0.72, 2.28, -3.82, 9, 0.06);
  addBulbLine(FIRE_X - 1.45, FIRE_X + 1.45, 2.7, -3.04, 11, 0.13);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    bulbSpecs.push({
      pos: new THREE.Vector3(
        DOOR_X + Math.cos(a) * 0.36,
        1.48 + Math.sin(a) * 0.36,
        -3.8,
      ),
      size: rng.range(0.045, 0.065),
      color: BULB_COLORS[Math.floor(rng.next() * BULB_COLORS.length)],
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.9, 2.0),
    });
  }

  const bulbGeo = new THREE.IcosahedronGeometry(1, 0);
  setInstancedColors(bulbGeo, bulbSpecs.map((b) => b.color));
  setInstancedFloats(bulbGeo, "aPhase", new Float32Array(bulbSpecs.map((b) => b.phase)));
  setInstancedFloats(bulbGeo, "aSpeed", new Float32Array(bulbSpecs.map((b) => b.speed)));
  const bulbs = new THREE.InstancedMesh(bulbGeo, createBulbMaterial(shared.uTime), bulbSpecs.length);
  const dummy = new THREE.Object3D();
  bulbSpecs.forEach((b, i) => {
    dummy.position.copy(b.pos);
    dummy.rotation.set(b.phase, b.phase * 0.6, 0);
    dummy.scale.setScalar(b.size);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    if (i % 5 === 0) {
      splats.push({
        position: b.pos.clone(),
        size: b.size * 3.4,
        color: b.color,
        intensity: 0.24,
        phase: b.phase,
      });
    }
  });
  bulbs.instanceMatrix.needsUpdate = true;
  bulbs.name = "cabin-bulbs";
  group.add(bulbs);

  const setPortrait = (portrait: boolean) => {
    shellMesh.visible = !portrait;
    portraitShellMesh.visible = portrait;
    doorMesh.visible = !portrait;
    matMesh.visible = !portrait;
    bulbs.visible = !portrait;
    lanternFrameMesh.visible = !portrait;
    lanternGlassMesh.visible = !portrait;

    windowView.group.position.set(
      portrait ? P_WIN_SHIFT_X : 0,
      portrait ? P_WIN_SHIFT_Y : 0,
      0,
    );
    windowView.setPortrait(portrait);

    // The fireplace never leaves the horizontal center of the cabin. Its tall
    // chimney backdrop is removed on phones so the lowered window stays open.
    chimneyMesh.visible = !portrait;
    hearthMesh.position.x = 0;
    flameMesh.position.x = 0;
    fire.group.position.x = 0;
    shared.uLightPos.value[0].x = 0;

    rugMesh.position.set(0, 0, portrait ? -0.85 : RUG_Z);
    rugMesh.scale.set(portrait ? 1.5 : 1.65, 1, portrait ? 0.9 : 0.78);

    chairMesh.position.set(portrait ? -1.9 : -2.25, 0, portrait ? -0.75 : -1.65);
    chairMesh.scale.setScalar(1.45);
    chairMesh.rotation.y = portrait ? 0.28 : 0.45;

    tableMesh.position.set(portrait ? 1.1 : TABLE_X, 0, portrait ? -1.0 : TABLE_Z);
    tableMesh.scale.setScalar(portrait ? 1.08 : TABLE_SCALE);

    giftsMesh.scale.set(portrait ? 0.85 : 1, portrait ? 0.95 : 1, portrait ? 0.8 : 1);
    giftsMesh.position.set(portrait ? -1.45 : 0, portrait ? 0.04 : 0, portrait ? 1.25 : 0);
  };

  const update = (elapsed: number, _dt: number, camera: THREE.Camera) => {
    windowView.update(elapsed, camera);
    flameMat.uniforms.uEmissive.value =
      1.18 + 0.2 * Math.sin(elapsed * 7.1) + 0.09 * Math.sin(elapsed * 13.4 + 1.7);
  };

  return {
    group,
    update,
    setPortrait,
    splats,
    doorHit: {
      center: new THREE.Vector3(DOOR_X, 1.3, -3.72),
      radius: 0.98,
    },
  };
}
