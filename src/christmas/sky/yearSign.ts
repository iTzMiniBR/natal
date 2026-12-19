import * as THREE from "three";
import { COLORS } from "../palette";
import type { SharedUniforms } from "../shaders/common";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { clamp01, colorize, finishGeometry, smoothstep } from "../utils";
import { frozenLakeGroundHeight, SKY_SIGN_POSITION } from "../scene/frozenLake";

const SIGN_BOARD_W = 4.45;
const SIGN_BOARD_H = 1.78;
const SIGN_BOARD_Y = 2.45;
const SIGN_DIGIT_CELL = 0.132;
const SIGN_DIGIT_STEP = SIGN_DIGIT_CELL * 5 + 0.14;
const SIGN_FALL_DUR = 0.82;

// Plant the sign on its flat snow shelf behind the frozen lake.
const SIGN_BASE_Y = frozenLakeGroundHeight(SKY_SIGN_POSITION.x, SKY_SIGN_POSITION.z) - 0.06;
const SIGN_BASE_X = SKY_SIGN_POSITION.x;
const SIGN_BASE_Z = SKY_SIGN_POSITION.z;

const SIGN_FONT: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "00100", "01000", "01000"],
};

function makeSignDigitGeometry(pattern: string[]) {
  const parts: THREE.BufferGeometry[] = [];
  const s = SIGN_DIGIT_CELL * 0.86;
  for (let row = 0; row < pattern.length; row++) {
    const line = pattern[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== "1") continue;
      const block = new THREE.BoxGeometry(s, s, 0.13);
      block.translate(
        (col - (line.length - 1) / 2) * SIGN_DIGIT_CELL,
        ((pattern.length - 1) / 2 - row) * SIGN_DIGIT_CELL,
        0,
      );
      colorize(block, COLORS.warmWhite);
      parts.push(block);
    }
  }
  return finishGeometry(parts);
}

export type YearSignHit = { center: THREE.Vector3; radius: number };

export type YearSignHandle = {
  group: THREE.Group;
  update: (elapsed: number) => void;
  /** Starts the 6 tumbling down; the 7 springs in when it lands. */
  reveal: (elapsed: number) => boolean;
  isRevealed: () => boolean;
  /** Click spheres covering the board and each number, in world space. */
  hits: () => YearSignHit[];
  /** World point above the sign where celebration rockets lift off. */
  burstOrigin: THREE.Vector3;
};

export function createYearSign(shared: SharedUniforms): YearSignHandle {
  const group = new THREE.Group();
  group.name = "skyYearSign";
  group.position.set(SIGN_BASE_X, SIGN_BASE_Y, SIGN_BASE_Z);

  const rig = new THREE.Group();
  group.add(rig);

  const parts: THREE.BufferGeometry[] = [];

  // Two chunky wooden posts hold the board above the snow.
  const POST_H = SIGN_BOARD_Y + SIGN_BOARD_H * 0.56;
  for (const side of [-1, 1]) {
    const post = new THREE.BoxGeometry(0.24, POST_H, 0.24);
    post.translate(side * 1.64, POST_H * 0.5 - 0.16, -0.08);
    colorize(post, COLORS.trunkLight);
    parts.push(post);

    const foot = new THREE.BoxGeometry(0.42, 0.14, 0.42);
    foot.translate(side * 1.64, 0.02, -0.08);
    colorize(foot, COLORS.trunk);
    parts.push(foot);
  }

  const brace = new THREE.BoxGeometry(3.45, 0.18, 0.16);
  brace.translate(0, SIGN_BOARD_Y - SIGN_BOARD_H * 0.5 - 0.1, -0.08);
  colorize(brace, COLORS.trunkLight);
  parts.push(brace);

  // Deep green board inside a chunky wooden frame.
  const frame = new THREE.BoxGeometry(SIGN_BOARD_W, SIGN_BOARD_H, 0.24);
  frame.translate(0, SIGN_BOARD_Y, 0);
  colorize(frame, COLORS.trunkLight);
  parts.push(frame);

  const face = new THREE.BoxGeometry(SIGN_BOARD_W - 0.26, SIGN_BOARD_H - 0.26, 0.12);
  face.translate(0, SIGN_BOARD_Y, 0.13);
  colorize(face, COLORS.treeDark);
  parts.push(face);

  for (const side of [-1, 1]) {
    const trim = new THREE.BoxGeometry(SIGN_BOARD_W - 0.56, 0.04, 0.035);
    trim.translate(0, SIGN_BOARD_Y + side * 0.64, 0.205);
    colorize(trim, COLORS.gold);
    parts.push(trim);
  }

  // Snow piled along the top edge and around the feet.
  const topY = SIGN_BOARD_Y + SIGN_BOARD_H * 0.5;
  const snowLumps: Array<[number, number, number]> = [
    [-1.22, topY + 0.03, 0.5],
    [0.0, topY + 0.05, 0.56],
    [1.24, topY + 0.03, 0.48],
  ];
  for (const [x, y, s] of snowLumps) {
    const lump = new THREE.IcosahedronGeometry(s, 1);
    lump.scale(1.3, 0.42, 0.62);
    lump.translate(x, y, 0.01);
    colorize(lump, COLORS.snowBright);
    parts.push(lump);
  }

  const footSnow: Array<[number, number, number, number]> = [
    [-1.64, 0.06, 0.44, 0.42],
    [1.64, 0.06, 0.46, 0.4],
    [1.58, 0.04, 0.86, 0.32],
  ];
  for (const [x, y, z, s] of footSnow) {
    const lump = new THREE.IcosahedronGeometry(s, 1);
    lump.scale(1.45, 0.34, 1.05);
    lump.translate(x, y, z);
    colorize(lump, COLORS.snowMid);
    parts.push(lump);
  }

  // A little red bow perched on the snow.
  const bowL = new THREE.BoxGeometry(0.32, 0.2, 0.09);
  bowL.rotateZ(0.55);
  bowL.translate(-0.17, topY + 0.25, 0.16);
  colorize(bowL, COLORS.redBright);
  parts.push(bowL);
  const bowR = new THREE.BoxGeometry(0.32, 0.2, 0.09);
  bowR.rotateZ(-0.55);
  bowR.translate(0.17, topY + 0.25, 0.16);
  colorize(bowR, COLORS.redBright);
  parts.push(bowR);
  const bowKnot = new THREE.BoxGeometry(0.15, 0.15, 0.12);
  bowKnot.translate(0, topY + 0.23, 0.19);
  colorize(bowKnot, COLORS.red);
  parts.push(bowKnot);

  rig.add(new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared)));

  // Warm bulbs on the frame corners.
  const bulbParts: THREE.BufferGeometry[] = [];
  const bulbSpecs: Array<[number, number, string]> = [
    [-2.04, 0.66, COLORS.goldBright],
    [2.04, 0.66, COLORS.redBright],
    [-2.04, -0.66, COLORS.cyanLight],
    [2.04, -0.66, COLORS.goldBright],
  ];
  for (const [x, y, color] of bulbSpecs) {
    const bulb = new THREE.SphereGeometry(0.09, 6, 5);
    bulb.translate(x, SIGN_BOARD_Y + y, 0.2);
    colorize(bulb, color);
    bulbParts.push(bulb);
  }
  const bulbMat = createDioramaMaterial(shared, { emissive: 1.15, noFog: true });
  rig.add(new THREE.Mesh(finishGeometry(bulbParts), bulbMat));

  // Four ratio digits made of chunky pixel blocks.
  const digitMat = createDioramaMaterial(shared, { emissive: 0.62, noFog: true });
  const sixMat = createDioramaMaterial(shared, { emissive: 0.78, noFog: true });
  const digitGeos: Record<string, THREE.BufferGeometry> = {};
  for (const ch of ["0", "2", "6", "7"]) {
    digitGeos[ch] = makeSignDigitGeometry(SIGN_FONT[ch]);
  }
  const glyphs = ["2", "0", "2", "6"];
  const digitObjs: THREE.Mesh[] = [];
  glyphs.forEach((ch, i) => {
    const mat = ch === "6" ? sixMat : digitMat;
    const mesh = new THREE.Mesh(digitGeos[ch], mat);
    mesh.position.set((i - 1.5) * SIGN_DIGIT_STEP, SIGN_BOARD_Y, 0.2);
    rig.add(mesh);
    digitObjs.push(mesh);
  });
  const six = digitObjs[3];
  const seven = new THREE.Mesh(digitGeos["7"], digitMat);
  seven.position.copy(six.position);
  seven.visible = false;
  seven.scale.setScalar(0.001);
  rig.add(seven);

  const sixStart = six.position.clone();
  const sevenStart = seven.position.clone();
  const sixGround = new THREE.Vector3(sixStart.x + 0.36, 0.085, sixStart.z + 0.7);
  const burstOrigin = group.position
    .clone()
    .add(new THREE.Vector3(0, topY + 0.7, 0));

  let triggered = false;
  let triggerAt = -10;
  let revealed = false;
  const hitLocal = new THREE.Vector3();

  const handle: YearSignHandle = {
    group,
    update: (t) => {
      bulbMat.uniforms.uEmissive.value = 1.0 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.2));
      let wobble = 0.01 * Math.sin(t * 1.25);
      if (!triggered) {
        sixMat.uniforms.uEmissive.value = 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(t * 4.0));
        rig.rotation.z = wobble;
        six.visible = true;
        six.position.copy(sixStart);
        six.rotation.set(0, 0, 0);
        seven.visible = false;
        seven.scale.setScalar(0.001);
        return;
      }

      const age = Math.max(0, t - triggerAt);
      if (age < 0.6) wobble += -0.055 * Math.sin(age * 17) * Math.exp(-age * 5);
      rig.rotation.z = wobble;

      // The 6 tumbles off the board and settles in the snow.
      const k = clamp01(age / SIGN_FALL_DUR);
      if (k < 1) {
        const hop = 0.22 * Math.sin(Math.PI * Math.min(k / 0.32, 1)) * (1 - k);
        six.position.set(
          THREE.MathUtils.lerp(sixStart.x, sixGround.x, k),
          sixStart.y + hop - (sixStart.y - sixGround.y) * k * k,
          THREE.MathUtils.lerp(sixStart.z, sixGround.z, k),
        );
        six.rotation.set(
          -Math.PI * 0.5 * k - Math.PI * 2 * smoothstep(0, 1, k),
          0.35 * Math.sin(Math.PI * k) * (1 - k),
          0.3 * k + Math.PI * 2 * k * (1 - k),
        );
      } else {
        const bt = age - SIGN_FALL_DUR;
        const bounce = bt < 0.34 ? Math.sin((bt / 0.34) * Math.PI) * 0.1 : 0;
        six.position.set(sixGround.x, sixGround.y + bounce, sixGround.z);
        six.rotation.set(
          -Math.PI * 0.5 +
            (bt < 0.34 ? Math.sin(bt * 26) * 0.12 * (1 - bt / 0.34) : 0),
          0,
          0.3,
        );
      }

      // The 7 springs into the empty slot the moment the 6 lands.
      if (age >= SIGN_FALL_DUR) {
        if (!revealed) {
          revealed = true;
          seven.visible = true;
          seven.scale.setScalar(0.001);
        }
        const a = age - SIGN_FALL_DUR;
        const s = a >= 0.8 ? 1 : Math.max(0.001, 1 - Math.exp(-7.5 * a) * Math.cos(11 * a));
        seven.visible = true;
        seven.position.copy(sevenStart);
        seven.scale.setScalar(s);
        seven.rotation.set(
          0,
          -1.4 * Math.exp(-6 * a) * Math.cos(8 * a),
          Math.sin(a * 15) * 0.16 * Math.exp(-4 * a),
        );
        digitMat.uniforms.uEmissive.value = 0.62 + 0.18 * Math.exp(-a * 2.6);
      }
    },
    reveal: (elapsed) => {
      if (triggered) return false;
      triggered = true;
      triggerAt = elapsed;
      return true;
    },
    isRevealed: () => revealed,
    hits: () => {
      group.updateWorldMatrix(true, false);
      const result: YearSignHit[] = [];
      hitLocal.set(0, SIGN_BOARD_Y, 0.25);
      result.push({ center: group.localToWorld(hitLocal.clone()), radius: 2.45 });
      for (let i = 0; i < 4; i++) {
        hitLocal.set((i - 1.5) * SIGN_DIGIT_STEP, SIGN_BOARD_Y, 0.2);
        result.push({ center: group.localToWorld(hitLocal.clone()), radius: 0.72 });
      }
      return result;
    },
    burstOrigin,
  };

  return handle;
}
