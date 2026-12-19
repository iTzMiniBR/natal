import * as THREE from "three";
import { colorize, finishGeometry } from "../utils";
import { MOON_DIRECTION } from "./sky";

/**
 * Distant Santa sleigh + reindeer silhouette that occasionally arcs across
 * the sky, passing right in front of the moon.
 */

const UP = new THREE.Vector3(0, 1, 0);

// Well in front of the moon's nearest surface even at 5x growth
// (centre 238, radius ~78), so the sleigh never clips inside the disc.
const PATH_RADIUS = 120;
// Horizontal sweep around the moon direction (radians each side).
const PATH_SPAN = 0.9;
// Vertical arc: mid-point aligns with the moon center, ends dip near horizon.
const ELEV_ARCH = 0.165;
const ELEV_BASE = -ELEV_ARCH;

// Minimum gap between sleigh passes: at least 2 minutes of quiet sky.
const MIN_WAIT = 120;
const WAIT_JITTER = 60;

// Fully black ink: reads as a pure shadow silhouette against the moon/sky.
const INK = "#04050d";
const COL = {
  dark: INK,
  sleigh: INK,
  sleighDeep: INK,
  gold: INK,
  goldBright: INK,
  coat: INK,
  hat: INK,
  skin: INK,
  beard: INK,
  sack: INK,
  giftCyan: INK,
  deer: INK,
  deerDark: INK,
  antler: INK,
  nose: INK,
  noseHot: INK,
} as const;

export type SantaHandle = {
  group: THREE.Group;
  update: (time: number, dt: number) => void;
};

function buildSantaMesh(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  type Rot = [number, number, number];
  const push = (
    geo: THREE.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    rot?: Rot,
  ) => {
    if (rot) {
      if (rot[0]) geo.rotateX(rot[0]);
      if (rot[1]) geo.rotateY(rot[1]);
      if (rot[2]) geo.rotateZ(rot[2]);
    }
    geo.translate(x, y, z);
    colorize(geo, color);
    parts.push(geo);
  };
  const box = (
    w: number,
    h: number,
    d: number,
    color: string,
    x: number,
    y: number,
    z: number,
    rot?: Rot,
  ) => push(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot);
  const ico = (
    r: number,
    color: string,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    detail = 0,
  ) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.scale(sx, sy, sz);
    push(g, color, x, y, z);
  };
  const cone = (
    r: number,
    h: number,
    color: string,
    x: number,
    y: number,
    z: number,
    rot?: Rot,
  ) => push(new THREE.ConeGeometry(r, h, 6), color, x, y, z, rot);

  // ------------------------------------------------------------- sleigh
  // Runners (left / right) with the curved front tip.
  for (const side of [-1, 1]) {
    const x = side * 0.62;
    box(0.24, 0.24, 4.2, COL.sleighDeep, x, -0.95, -2.55);
    box(0.24, 0.85, 0.26, COL.sleighDeep, x, -0.56, -0.56, [0.36, 0, 0]);
    box(0.26, 0.08, 4.15, COL.gold, x, -0.79, -2.55);
    // Struts up to the cabin.
    box(0.16, 0.62, 0.16, COL.dark, x, -0.56, -1.35);
    box(0.16, 0.62, 0.16, COL.dark, x, -0.56, -3.85);
  }

  // Cabin body, tall back panel and curved-ish front dash.
  box(1.5, 0.98, 3.05, COL.sleigh, 0, 0.14, -2.55);
  box(1.5, 1.2, 0.38, COL.sleigh, 0, 0.5, -4.02);
  box(1.5, 0.52, 0.3, COL.sleigh, 0, 0.62, -1.02, [-0.12, 0, 0]);
  box(1.56, 0.1, 3.12, COL.gold, 0, 0.65, -2.55);
  box(1.56, 0.1, 0.4, COL.gold, 0, 1.06, -4.02);

  // Gift sack + peeking presents behind Santa.
  ico(0.66, COL.sack, -0.05, 1.02, -3.55, 1.05, 0.98, 1.05, 1);
  box(0.14, 0.16, 0.14, COL.gold, -0.05, 1.62, -3.55);
  box(0.46, 0.42, 0.42, COL.giftCyan, 0.32, 0.9, -3.15, [0, 0.3, 0]);
  box(0.48, 0.1, 0.1, COL.gold, 0.32, 0.9, -3.15, [0, 0.3, 0]);

  // Santa sitting in the sleigh (facing +Z).
  ico(0.52, COL.coat, 0, 0.86, -2.28, 0.92, 1.18, 0.88, 1);
  box(1.04, 0.15, 0.6, COL.dark, 0, 0.68, -2.2);
  box(0.16, 0.16, 0.1, COL.gold, 0.34, 0.68, -1.88);
  // Head, beard and hat.
  ico(0.33, COL.skin, 0, 1.5, -2.2, 1, 1, 1, 1);
  ico(0.35, COL.beard, 0, 1.3, -2.03, 0.94, 0.86, 0.92);
  cone(0.25, 0.56, COL.beard, 0, 1.02, -1.92, [Math.PI, 0, 0]);
  cone(0.35, 0.82, COL.hat, 0, 1.94, -2.36, [-0.62, 0, 0]);
  box(0.72, 0.15, 0.62, COL.beard, 0, 1.68, -2.22);
  ico(0.15, COL.beard, 0, 2.24, -2.62);
  // Arm holding the reins.
  box(0.2, 0.2, 0.9, COL.coat, 0, 1.08, -1.65, [0.16, 0, 0]);
  ico(0.15, COL.beard, 0, 1.0, -1.2);
  // Reins running forward to the team.
  box(0.07, 0.07, 6.0, COL.gold, 0, 1.02, 1.8, [-0.015, 0, 0]);

  // ----------------------------------------------------------- reindeer
  const addReindeer = (cz: number, yOff: number) => {
    const y = (dy: number) => dy + yOff;
    const z = (dz: number) => cz + dz;

    // Body, chest, neck and head.
    ico(0.5, COL.deer, 0, y(0.55), z(0), 0.82, 0.84, 1.05, 1);
    box(0.8, 0.82, 1.75, COL.deer, 0, y(0.56), z(0));
    box(0.55, 0.92, 0.55, COL.deer, 0, y(1.02), z(0.98), [0.38, 0, 0]);
    box(0.5, 0.5, 0.88, COL.deer, 0, y(1.42), z(1.42));
    box(0.36, 0.34, 0.46, COL.deerDark, 0, y(1.33), z(1.92));
    // Bright red nose (Rudolph).
    ico(0.18, COL.nose, 0, y(1.33), z(2.2));
    ico(0.08, COL.noseHot, 0.03, y(1.37), z(2.6));
    // Ears.
    for (const side of [-1, 1]) {
      box(0.14, 0.28, 0.18, COL.deerDark, side * 0.2, y(1.72), z(1.22), [-0.3, 0, 0]);
    }
    // Antlers: chunky branching beams.
    for (const side of [-1, 1]) {
      const x = side * 0.17;
      box(0.17, 1.0, 0.17, COL.antler, x, y(2.05), z(1.26), [-0.42, 0, 0]);
      box(0.15, 0.66, 0.15, COL.antler, x, y(2.2), z(1.5), [0.62, 0, 0]);
      box(0.14, 0.5, 0.14, COL.antler, x, y(2.2), z(1.02), [-0.9, 0, 0]);
    }
    // Collar and harness band.
    box(0.72, 0.18, 0.2, COL.gold, 0, y(0.8), z(0.58));
    box(0.86, 0.12, 0.14, COL.goldBright, 0, y(0.72), z(0.98));
    // Legs stretched in flight (front pair forward/up, back pair back/up).
    for (const side of [-1, 1]) {
      const x = side * 0.28;
      box(0.19, 0.2, 1.22, COL.deer, x, y(0.32), z(1.18), [-0.16, 0, 0]);
      box(0.2, 0.22, 0.24, COL.dark, x, y(0.22), z(1.76));
      box(0.19, 0.2, 1.24, COL.deer, x, y(0.34), z(-0.86), [0.28, 0, 0]);
      box(0.2, 0.22, 0.24, COL.dark, x, y(0.5), z(-1.44));
    }
    // Tail.
    box(0.16, 0.26, 0.3, COL.deerDark, 0, y(0.84), z(-1.02), [0.5, 0, 0]);
  };

  addReindeer(2.35, 0);
  addReindeer(5.0, 0.06);

  return finishGeometry(parts);
}

export function createSanta(onPass?: (passing: boolean) => void): SantaHandle {
  const group = new THREE.Group();
  group.name = "santa";
  group.visible = false;

  const rig = new THREE.Group();
  const SCALE = 0.85;
  rig.scale.setScalar(SCALE);
  group.add(rig);

  const mesh = new THREE.Mesh(
    buildSantaMesh(),
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }),
  );
  // Center the silhouette vertically around the group origin.
  mesh.position.y = -0.55;
  rig.add(mesh);

  const tmpDir = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const posNext = new THREE.Vector3();
  const dir = new THREE.Vector3();

  const pathPoint = (s: number, out: THREE.Vector3, sign: number, liftVar: number) => {
    const u = s * 2 - 1;
    const az = u * PATH_SPAN * sign;
    tmpDir.copy(MOON_DIRECTION).applyAxisAngle(UP, az);
    const arch = Math.sin(Math.PI * Math.min(1, Math.max(0, s)));
    tmpDir.y = MOON_DIRECTION.y + ELEV_BASE + (ELEV_ARCH + liftVar) * arch;
    tmpDir.normalize();
    out.copy(tmpDir).multiplyScalar(PATH_RADIUS);
  };

  let active = false;
  let wait = MIN_WAIT + Math.random() * WAIT_JITTER;
  let t = 0;
  let duration = 15;
  let sign = 1;
  let liftVar = 0;

  const update = (_time: number, dt: number) => {
    if (!active) {
      wait -= dt;
      if (wait <= 0) {
        active = true;
        t = 0;
        duration = 12.5 + Math.random() * 5.5;
        sign = Math.random() < 0.5 ? -1 : 1;
        liftVar = (Math.random() - 0.5) * 0.02;
        group.visible = true;
        onPass?.(true);
      }
      return;
    }

    t += dt;
    const k = Math.min(1, t / duration);
    if (k >= 1) {
      active = false;
      group.visible = false;
      onPass?.(false);
      // Long random gap before the next pass (2 to 3 minutes).
      wait = MIN_WAIT + Math.random() * WAIT_JITTER;
      return;
    }

    // Slight ease at take-off/landing, steady glide across the moon.
    const s = k * k * (3 - 2 * k) * 0.35 + k * 0.65;
    pathPoint(s, pos, sign, liftVar);
    pathPoint(Math.min(1, s + 0.004), posNext, sign, liftVar);
    dir.copy(posNext).sub(pos);
    if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0);
    dir.normalize();

    group.position.copy(pos);
    group.up.set(0, 1, 0);
    group.lookAt(tmpDir.copy(pos).add(dir));

    // Gentle sleigh bob / rocking.
    const ph = t * 4.4;
    rig.position.y = Math.sin(ph) * 0.16;
    rig.rotation.z = Math.sin(ph * 0.5 + 0.6) * 0.045;
    rig.rotation.x = Math.sin(ph * 0.5) * 0.03;
  };

  return { group, update };
}
