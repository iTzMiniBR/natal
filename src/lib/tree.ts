export interface TreeCloud {
  /** xyz interleaved, y is up, normalized so the larger half-extent is 1 */
  pos: Float32Array;
  /** xyz unit normals, world space */
  nrm: Float32Array;
  /** baked shading (0..1) */
  tone: Float32Array;
  /** material id, see MAT */
  mat: Uint8Array;
  /** foliage tier id, used for per-tier wind */
  group: Uint8Array;
  /** twinkle phase (0..1) for lights, ornaments and the star */
  phase: Float32Array;
  maxRadius: number;
  maxHeight: number;
  count: number;
  /** normalized centre of the bear, used for its halo and tap target */
  bear: { x: number; y: number; z: number };
  /** the boombox is emitted last, so `start` is simply the first of its points */
  boom: { start: number; x: number; y: number; z: number };
}

export const MAT = {
  FOLIAGE: 0,
  TRUNK: 1,
  SNOW: 2,
  ORNAMENT_RED: 3,
  ORNAMENT_GOLD: 4,
  ORNAMENT_BLUE: 5,
  BULB: 6,
  STAR: 7,
  GIFT_RED: 8,
  GIFT_GOLD: 9,
  GIFT_GREEN: 10,
  GIFT_RIBBON: 11,
  BULB_RED: 12,
  BULB_GREEN: 13,
  BULB_BLUE: 14,
  BULB_WHITE: 15,
  FLOWER_PETAL: 16,
  FLOWER_CORE: 17,
  FLOWER_LEAF: 18,
  SNOWMAN: 19,
  SCARF: 20,
  SLED_WOOD: 21,
  SLED_METAL: 22,
  LANTERN: 23,
  MAILBOX: 24,
  MAIL_PAPER: 25,
  BEAR_FUR: 26,
  BEAR_MUZZLE: 27,
  BOOM_BODY: 28,
  BOOM_CONE: 29,
} as const;

export const MAT_COUNT = 30;

const TREE_BASE_Y = -0.95;
const TREE_TOP_Y = 0.95;
const TREE_R = 0.72;
const MOUND_BASE = -1.02;
const MOUND_R = 0.95;
const MOUND_H = 0.24;
const TIERS = 7;

const STAR_OUTER = 0.24;
const STAR_INNER_RATIO = 0.42;
const STAR_THICK = 0.06;
const STAR_Y = TREE_TOP_Y + STAR_OUTER * 0.809 - 0.03;

const snowHeight = (d: number) => {
  const q = 1 - (d / MOUND_R) * (d / MOUND_R);
  return MOUND_BASE + MOUND_H * Math.sqrt(Math.max(0, q));
};

const foliageRadius = (y: number) => {
  const t = (y - TREE_BASE_Y) / (TREE_TOP_Y - TREE_BASE_Y);
  const k = Math.min(1, Math.max(0, 1 - t));
  return TREE_R * Math.pow(k, 1.08);
};

// ---- mailbox placement ----------------------------------------------------
// A classic rounded-top US mailbox on a post, half open with a letter caught by
// the wind. It sits in the last free gap of the ring of gifts.
const MAIL_A = 6.2;
const MAIL_D = 0.88;
const MAIL_L = 0.34;
const MAIL_R = 0.082;
// the whole box leans to one side, so it reads hand-placed instead of bolted on
const MAIL_TILT = 0.17;
const MAIL_BASE = snowHeight(MAIL_D);
// it used to be short: the post is three times taller now, with the shell on top
const MAIL_POST_H = 0.5;
const MAIL_AXIS_Y = MAIL_POST_H + 0.045;
const MAIL_CT = Math.cos(MAIL_TILT);
const MAIL_ST = Math.sin(MAIL_TILT);

/**
 * Local mailbox coordinates -> world. u runs along the ring tangent, y is
 * height above the snow, s is outward from the post. The tilt is baked in here,
 * so every part of the box leans together.
 */
const mailPoint = (u: number, y: number, s: number) => {
  const ca = Math.cos(MAIL_A);
  const sa = Math.sin(MAIL_A);
  const uu = u * MAIL_CT + y * MAIL_ST;
  const yy = y * MAIL_CT - u * MAIL_ST;
  return {
    x: ca * (MAIL_D + s) - sa * uu,
    y: MAIL_BASE + yy,
    z: sa * (MAIL_D + s) + ca * uu,
  };
};

/**
 * Pivot and axis for the letter's flutter: the canvas rotates every MAIL_PAPER
 * point around this line so the sheet really flaps in 3D instead of being a
 * painted-on sprite.
 */
export const MAIL_FLUTTER = (() => {
  const root = mailPoint(0, MAIL_AXIS_Y + 0.03, MAIL_L / 2 - 0.05);
  return {
    px: root.x,
    py: root.y,
    pz: root.z,
    ax: -Math.sin(MAIL_A),
    az: Math.cos(MAIL_A),
    amp: 0.4,
  };
})();


export function buildTree(): TreeCloud {
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const nx: number[] = [];
  const ny: number[] = [];
  const nz: number[] = [];
  const tone: number[] = [];
  const mats: number[] = [];
  const groups: number[] = [];
  const phases: number[] = [];

  let seed = 0x9e3779b9;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const emit = (
    x: number,
    y: number,
    z: number,
    n0: number,
    n1: number,
    n2: number,
    mat: number,
    toneValue: number,
    group: number,
    phase: number,
  ) => {
    px.push(x);
    py.push(y);
    pz.push(z);
    nx.push(n0);
    ny.push(n1);
    nz.push(n2);
    tone.push(toneValue);
    mats.push(mat);
    groups.push(group);
    phases.push(phase);
  };

  const light = [-0.55, 0.72, 0.42];

  /** shiny ball: strong specular band so the ornaments read as metal */
  const orb = (
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    samples: number,
    mat: number,
    baseTone: number,
    blinkPhase?: number,
  ) => {
    for (let i = 0; i < samples; i++) {
      const u = (i + 0.5) / samples;
      const yy = 2 * u - 1;
      const ring = Math.sqrt(Math.max(0, 1 - yy * yy));
      const a = i * 2.399963229728653 + radius * 40;
      const dx = Math.cos(a) * ring;
      const dz = Math.sin(a) * ring;
      const spec = dx * light[0] + yy * light[1] + dz * light[2];
      const shine = spec > 0.72 ? 1.4 : spec > 0.45 ? 1.08 : 0.7;
      emit(
        cx + dx * radius,
        cy + yy * radius,
        cz + dz * radius,
        dx,
        yy,
        dz,
        mat,
        Math.min(1, baseTone * shine),
        0,
        blinkPhase === undefined ? rnd() : blinkPhase,
      );
    }
  };

  // ---- foliage: conical core plus drooping boughs -------------------------
  for (let tier = 0; tier < TIERS; tier++) {
    const f0 = tier / TIERS;
    const f1 = Math.min(1, f0 + 1.3 / TIERS);
    const yBase = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * f0;
    const yTip = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * f1;
    const rBase = TREE_R * Math.pow(1 - f0, 1.08) + 0.012;
    const rTip = rBase * 0.08;

    // thin core shell so no light shows through the boughs
    const coreSamples = Math.round(420 + 520 * (1 - f0));
    for (let i = 0; i < coreSamples; i++) {
      const u = Math.pow(rnd(), 0.62);
      const a = rnd() * Math.PI * 2;
      const jag = 1 + 0.06 * Math.sin(a * 9 + tier * 1.7);
      const r = (rBase + (rTip - rBase) * u) * jag;
      const y = yBase + (yTip - yBase) * u;
      let n0 = Math.cos(a);
      let n1 = (rBase - rTip) / Math.max(0.001, yTip - yBase);
      let n2 = Math.sin(a);
      const nl = Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1;
      const texture = 0.5 + 0.5 * Math.sin(a * 19 + u * 13 + tier * 2.3);
      emit(
        Math.cos(a) * r,
        y,
        Math.sin(a) * r,
        n0 / nl,
        n1 / nl,
        n2 / nl,
        MAT.FOLIAGE,
        (0.42 + 0.3 * texture) * (0.85 + 0.15 * u),
        tier,
        0,
      );
    }

    // boughs: drooping branches, each a visible fan of needles
    const boughCount = 9;
    for (let b = 0; b < boughCount; b++) {
      const a = (b / boughCount) * Math.PI * 2 + tier * 0.62 + (rnd() - 0.5) * 0.16;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rIn = rBase * 0.28;
      const rOut = rBase * (1.02 + rnd() * 0.14);
      const yRoot = yBase + (yTip - yBase) * 0.62;
      const yOuter = yBase + (yTip - yBase) * (0.02 + rnd() * 0.1);
      const boughSamples = 180 + Math.round(160 * (1 - f0));

      for (let i = 0; i < boughSamples; i++) {
        const u = Math.pow(rnd(), 0.72);
        const rr = rIn + (rOut - rIn) * u;
        const halfW = 0.085 * (1 - 0.78 * u) + 0.008;
        const lat = (rnd() * 2 - 1) * halfW;
        const y = yRoot + (yOuter - yRoot) * Math.pow(u, 0.85) + (rnd() - 0.5) * 0.018;

        let n0 = ca;
        let n1 = 0.55;
        let n2 = sa;
        const nl = Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1;

        const x = ca * rr - sa * lat;
        const z = sa * rr + ca * lat;

        // frosted caps: snow piles up toward the bough tips instead of speckling
        const frost = u > 0.68 ? 0.62 : u > 0.46 ? 0.16 : 0;
        if (rnd() < frost) {
          emit(
            x,
            y + 0.012 + 0.012 * u,
            z,
            n0 / nl,
            n1 / nl,
            n2 / nl,
            MAT.SNOW,
            0.8 + 0.18 * rnd(),
            tier,
            0,
          );
          continue;
        }

        const texture = 0.5 + 0.5 * Math.sin(a * 21 + u * 17 + tier * 3.7);
        const ao = 0.5 + 0.5 * u;
        emit(
          x,
          y,
          z,
          n0 / nl,
          n1 / nl,
          n2 / nl,
          MAT.FOLIAGE,
          (0.55 + 0.42 * texture) * (0.6 + 0.42 * ao),
          tier,
          0,
        );
      }
    }
  }

  // ---- trunk with root flare ----------------------------------------------
  {
    const topY = -0.2;
    const seg = 24;
    const ring = 12;
    for (let s = 0; s <= seg; s++) {
      const f = s / seg;
      const y = MOUND_BASE + (topY - MOUND_BASE) * f;
      const thick = 0.1 - 0.03 * f + 0.05 * Math.max(0, 1 - f * 5);
      for (let k = 0; k < ring; k++) {
        const a = (k / ring) * Math.PI * 2;
        emit(
          Math.cos(a) * thick,
          y,
          Math.sin(a) * thick,
          Math.cos(a),
          0,
          Math.sin(a),
          MAT.TRUNK,
          0.62 + 0.3 * f,
          0,
          0,
        );
      }
    }
  }

  // ---- ornaments ----------------------------------------------------------
  // one ring of balls per tier, hung right at the bough tips: even spacing in
  // angle, jittered in height so they never line up, more balls where the tier
  // is wider
  {
    const perTier = [7, 6, 6, 5, 5, 5, 4];
    let index = 0;
    for (let tier = 0; tier < TIERS; tier++) {
      const f0 = tier / TIERS;
      const f1 = Math.min(1, f0 + 1.3 / TIERS);
      const yBase = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * f0;
      const yTip = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * f1;
      const rBase = TREE_R * Math.pow(1 - f0, 1.08) + 0.012;
      const tierHeight = yTip - yBase;
      const total = perTier[tier];

      for (let j = 0; j < total; j++) {
        const a = (j / total) * Math.PI * 2 + tier * 0.72 + 0.35;
        // never the same height twice in a row, and never at the tier seam
        const v = 0.1 + 0.28 * ((j * 0.618 + tier * 0.37) % 1);
        const y = yBase + tierHeight * v;
        const r = rBase * (1.02 + 0.12 * v) + 0.006;
        const radius = 0.034 + 0.03 * (rBase / TREE_R);
        const band = (index * 2 + 1) % 3;
        index++;
        const mat =
          band === 0
            ? MAT.ORNAMENT_RED
            : band === 1
              ? MAT.ORNAMENT_GOLD
              : MAT.ORNAMENT_BLUE;
        orb(Math.cos(a) * r, y, Math.sin(a) * r, radius, 110, mat, 1);
      }
    }
  }

  // ---- tinsel garland (silver spiral) -------------------------------------
  for (let i = 0; i < 2200; i++) {
    const t = rnd();
    const y = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * (0.02 + 0.96 * t);
    const a = t * Math.PI * 2 * 5.5 + 1.1;
    const r = foliageRadius(y) * (1.01 + (rnd() - 0.5) * 0.05) + 0.012;
    const sway = Math.sin(t * 40) * 0.012;
    emit(
      Math.cos(a) * r,
      y + sway,
      Math.sin(a) * r,
      Math.cos(a),
      0.4,
      Math.sin(a),
      MAT.GIFT_RIBBON,
      0.85 + 0.15 * Math.sin(a * 6 + t * 30),
      0,
      0,
    );
  }

  // ---- light strings ------------------------------------------------------
  // two tight spirals of coloured bulbs, the way a real pisca-pisca wraps a
  // tree. The blink phase follows the position along the string, so the light
  // travels up the tree instead of every bulb flashing on its own.
  {
    const bulbMats = [
      MAT.BULB,
      MAT.BULB_GREEN,
      MAT.BULB_RED,
      MAT.BULB_BLUE,
      MAT.BULB,
      MAT.BULB_WHITE,
      MAT.BULB_GREEN,
      MAT.BULB_RED,
    ];
    for (let s = 0; s < 2; s++) {
      const total = 130;
      for (let i = 0; i < total; i++) {
        const t = (i + 0.5) / total;
        const y = TREE_BASE_Y + (TREE_TOP_Y - TREE_BASE_Y) * (0.03 + 0.9 * t);
        const a = t * Math.PI * 2 * (s === 0 ? 9.5 : 7.5) + (s === 0 ? 0.6 : 2.4);
        const r = foliageRadius(y) * (s === 0 ? 1.06 : 1.03) + 0.016;
        const mat = bulbMats[(i * 3 + s * 5) % bulbMats.length];
        orb(Math.cos(a) * r, y, Math.sin(a) * r, 0.024, 16, mat, 1, (t + s * 0.5) % 1);
      }
    }
  }

  // ---- star on top: solid five point plate with real thickness ------------
  {
    const verts: number[][] = [];
    for (let k = 0; k < 10; k++) {
      const ang = Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 === 0 ? STAR_OUTER : STAR_OUTER * STAR_INNER_RATIO;
      verts.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
    }

    const half = STAR_THICK * 0.5;

    const inside = (x: number, y: number) => {
      let hit = false;
      for (let i = 0, j = 9; i < 10; j = i++) {
        const xi = verts[i][0];
        const yi = verts[i][1];
        const xj = verts[j][0];
        const yj = verts[j][1];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };

    let placed = 0;
    let guard = 0;
    while (placed < 900 && guard < 30000) {
      guard++;
      const x = (rnd() * 2 - 1) * STAR_OUTER;
      const y = (rnd() * 2 - 1) * STAR_OUTER;
      if (!inside(x, y)) continue;
      placed++;
      const z = half + (rnd() - 0.5) * 0.004;
      emit(x, STAR_Y + y, z, 0, 0, 1, MAT.STAR, 1, 0, rnd());
      emit(x, STAR_Y + y, -z, 0, 0, -1, MAT.STAR, 0.9, 0, rnd());
    }

    // side walls: what you see when the plate turns edge on
    for (let k = 0; k < 10; k++) {
      const a = verts[k];
      const b = verts[(k + 1) % 10];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = dy / len;
      const ny = -dx / len;
      const steps = Math.max(4, Math.round(len / 0.012));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = a[0] + dx * t;
        const py = a[1] + dy * t;
        for (let j = 0; j < 3; j++) {
          emit(
            px,
            STAR_Y + py,
            (rnd() * 2 - 1) * half,
            nx,
            ny,
            0,
            MAT.STAR,
            0.82,
            0,
            rnd(),
          );
        }
      }
    }
  }

  // ---- gifts --------------------------------------------------------------
  const gifts = [
    { a: 0.4, d: 0.78, hw: 0.17, hh: 0.14, hd: 0.15, rot: 0.3, kind: 0 },
    { a: 1.55, d: 0.86, hw: 0.13, hh: 0.1, hd: 0.15, rot: -0.4, kind: 1 },
    { a: 2.6, d: 0.74, hw: 0.19, hh: 0.18, hd: 0.17, rot: 0.8, kind: 2 },
    { a: 3.65, d: 0.88, hw: 0.12, hh: 0.1, hd: 0.12, rot: 0.15, kind: 0 },
    { a: 4.48, d: 0.76, hw: 0.15, hh: 0.13, hd: 0.14, rot: -0.7, kind: 1 },
    { a: 5.65, d: 0.9, hw: 0.14, hh: 0.11, hd: 0.16, rot: 1.1, kind: 2 },
  ];
  const giftMats = [MAT.GIFT_RED, MAT.GIFT_GOLD, MAT.GIFT_GREEN];

  // sample spacing on the gift faces, in world units: a hair below one glyph
  // cell so every cell of a box in front gets its own point
  const GIFT_STEP = 0.019;

  for (let g = 0; g < gifts.length; g++) {
    const gift = gifts[g];
    const gy = snowHeight(gift.d) - 0.01;
    const cx = Math.cos(gift.a) * gift.d;
    const cz = Math.sin(gift.a) * gift.d;
    const cy = gy + gift.hh;
    const cr = Math.cos(gift.rot);
    const sr = Math.sin(gift.rot);
    const bodyMat = giftMats[gift.kind];
    const faces = [
      { p: [gift.hw, 0, 0], a: [0, 0, gift.hd], b: [0, gift.hh, 0], n: [1, 0, 0], top: false },
      { p: [-gift.hw, 0, 0], a: [0, 0, gift.hd], b: [0, gift.hh, 0], n: [-1, 0, 0], top: false },
      { p: [0, 0, gift.hd], a: [gift.hw, 0, 0], b: [0, gift.hh, 0], n: [0, 0, 1], top: false },
      { p: [0, 0, -gift.hd], a: [gift.hw, 0, 0], b: [0, gift.hh, 0], n: [0, 0, -1], top: false },
      { p: [0, gift.hh, 0], a: [gift.hw, 0, 0], b: [0, 0, gift.hd], n: [0, 1, 0], top: true },
    ];

    for (let f = 0; f < faces.length; f++) {
      const face = faces[f];
      // jittered grid instead of pure random: every cell of the face gets a
      // sample, so the box in front never punches holes into what is behind it
      const spanA = 2 * Math.hypot(face.a[0], face.a[1], face.a[2]);
      const spanB = 2 * Math.hypot(face.b[0], face.b[1], face.b[2]);
      const na = Math.max(3, Math.round(spanA / GIFT_STEP));
      const nb = Math.max(3, Math.round(spanB / GIFT_STEP));
      for (let k = 0; k < na * nb; k++) {
        const ia = k % na;
        const ib = (k / na) | 0;
        const s = Math.max(
          -0.999,
          Math.min(0.999, -1 + (2 * (ia + 0.5)) / na + (rnd() - 0.5) / na),
        );
        const t = Math.max(
          -0.999,
          Math.min(0.999, -1 + (2 * (ib + 0.5)) / nb + (rnd() - 0.5) / nb),
        );
        const lx = face.p[0] + face.a[0] * s + face.b[0] * t;
        const ly = face.p[1] + face.a[1] * s + face.b[1] * t;
        const lz = face.p[2] + face.a[2] * s + face.b[2] * t;

        // a little snow on the lid
        if (face.top && rnd() < 0.34) {
          emit(
            cx + lx * cr - lz * sr,
            cy + ly + 0.008,
            cz + lx * sr + lz * cr,
            0,
            1,
            0,
            MAT.SNOW,
            0.8 + 0.15 * rnd(),
            0,
            0,
          );
          continue;
        }

        const ribbon = face.top
          ? Math.abs(s) < 0.13 || Math.abs(t) < 0.13
          : Math.abs(s) < 0.14;
        const mat = ribbon ? MAT.GIFT_RIBBON : bodyMat;
        const shade = ribbon ? 0.95 : 0.68 + 0.32 * (t * 0.5 + 0.5);

        emit(
          cx + lx * cr - lz * sr,
          cy + ly,
          cz + lx * sr + lz * cr,
          face.n[0] * cr - face.n[2] * sr,
          face.n[1],
          face.n[0] * sr + face.n[2] * cr,
          mat,
          shade,
          0,
          0,
        );
      }
    }

    // bow on the lid
    orb(
      cx,
      cy + gift.hh + 0.02,
      cz,
      0.045,
      70,
      MAT.GIFT_RIBBON,
      1,
    );
  }

  // ---- the flower between the gifts ---------------------------------------
  // The one thing in the scene meant to be clicked. Built as a real little
  // bloom instead of a flat billboard: two cupped rings of petals around a
  // bright core, on a short stem, so it reads from every yaw as the tree turns.
  {
    // the widest gap in the ring of gifts (between the box at 1.55 and the big
    // one at 2.6) and the side that faces the camera when the page opens
    const FLOWER_A = 2.02;
    const FLOWER_D = 0.9;
    const fx = Math.cos(FLOWER_A) * FLOWER_D;
    const fz = Math.sin(FLOWER_A) * FLOWER_D;
    const baseY = snowHeight(FLOWER_D) - 0.005;
    const headY = baseY + 0.185;

    // stem, with the faintest bend so it does not look printed
    const stemSteps = 26;
    const stemTop = headY - 0.02;
    for (let i = 0; i <= stemSteps; i++) {
      const t = i / stemSteps;
      emit(
        fx + Math.sin(t * 2.2) * 0.012,
        baseY - 0.01 + (stemTop - baseY + 0.01) * t,
        fz,
        0,
        1,
        0,
        MAT.FLOWER_LEAF,
        0.5 + 0.3 * t,
        0,
        0,
      );
    }

    // two leaves swept up and out of the stem
    for (let l = 0; l < 2; l++) {
      const la = FLOWER_A + (l === 0 ? 0.9 : -0.9);
      const ca = Math.cos(la);
      const sa = Math.sin(la);
      const ly = baseY + 0.055 + l * 0.04;
      for (let i = 0; i < 90; i++) {
        const t = rnd();
        const s = (rnd() * 2 - 1) * (1 - t * 0.7) * 0.03;
        emit(
          fx + ca * (0.006 + t * 0.055) - sa * s,
          ly + t * 0.03,
          fz + sa * (0.006 + t * 0.055) + ca * s,
          ca * 0.4,
          0.9,
          sa * 0.4,
          MAT.FLOWER_LEAF,
          0.55 + 0.3 * (1 - t),
          0,
          0,
        );
      }
    }

    // the head is tilted so it opens up and outward instead of lying flat: seen
    // from the low camera a horizontal disc would collapse into a streak
    const TILT = 0.95;
    const nAx = Math.cos(FLOWER_A) * Math.sin(TILT);
    const nAy = Math.cos(TILT);
    const nAz = Math.sin(FLOWER_A) * Math.sin(TILT);
    // in-plane axes: one across the bloom, one along the direction petals grow
    const tAx = -Math.sin(FLOWER_A);
    const tAz = Math.cos(FLOWER_A);
    const rAx = -Math.cos(FLOWER_A) * Math.cos(TILT);
    const rAy = Math.sin(TILT);
    const rAz = -Math.sin(FLOWER_A) * Math.cos(TILT);

    // petals: a lens-shaped patch per petal, cupped along the axis so the rim
    // catches light
    const petalRing = (
      count: number,
      spin: number,
      reach: number,
      width: number,
      cup: number,
      samples: number,
    ) => {
      for (let p = 0; p < count; p++) {
        const a = (p / count) * Math.PI * 2 + spin;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // this petal's own axis in the head plane, and the width across it
        const dx = rAx * ca + tAx * sa;
        const dy = rAy * ca;
        const dz = rAz * ca + tAz * sa;
        const wx = tAx * ca - rAx * sa;
        const wy = -rAy * sa;
        const wz = tAz * ca - rAz * sa;
        for (let i = 0; i < samples; i++) {
          const t = Math.sqrt(rnd());
          const halfW = width * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.05)));
          const s = (rnd() * 2 - 1) * halfW;
          const r = 0.016 + reach * t;
          const lift = cup * t * t;
          emit(
            fx + dx * r + wx * s + nAx * lift,
            headY + dy * r + wy * s + nAy * lift,
            fz + dz * r + wz * s + nAz * lift,
            nAx,
            nAy,
            nAz,
            MAT.FLOWER_PETAL,
            0.55 + 0.45 * t,
            0,
            0.25,
          );
        }
      }
    };

    petalRing(7, 0.35, 0.128, 0.062, 0.05, 150);
    petalRing(5, 1.1, 0.088, 0.046, 0.028, 110);

    // bright core, sitting proud of the petals along the head axis
    const coreY = headY + nAy * 0.02;
    for (let i = 0; i < 130; i++) {
      const u = (i + 0.5) / 130;
      const yy = 2 * u - 1;
      const ring = Math.sqrt(Math.max(0, 1 - yy * yy));
      const a = i * 2.399963229728653;
      emit(
        fx + nAx * 0.02 + Math.cos(a) * ring * 0.028,
        coreY + yy * 0.028,
        fz + nAz * 0.02 + Math.sin(a) * ring * 0.028,
        Math.cos(a) * ring,
        yy,
        Math.sin(a) * ring,
        MAT.FLOWER_CORE,
        1,
        0,
        0.25,
      );
    }
  }

  // ---- teddy bear ---------------------------------------------------------
  // The one soft thing on the snow: a little bear sitting in the last narrow
  // gap of the ring, between the green gift and the young pine, facing out.
  // Built from ellipsoids so the glyph grid keeps a rounded silhouette instead
  // of a block of noise.
  let bearCX = 0;
  let bearCY = 0;
  let bearCZ = 0;
  {
    const BEAR_A = 2.97;
    const BEAR_D = 0.9;
    const ca = Math.cos(BEAR_A);
    const sa = Math.sin(BEAR_A);
    // radial (out of the ring) and tangential unit vectors of bear space
    const bx = ca;
    const bz = sa;
    const tx = -sa;
    const tz = ca;

    const baseY = snowHeight(BEAR_D) - 0.012;
    const cx = ca * BEAR_D;
    const cz = sa * BEAR_D;

    // scene light measured in the bear's own frame, so the fur is lit from the
    // same side as every other prop
    const lU = light[0] * tx + light[2] * tz;
    const lH = light[1];
    const lW = light[0] * bx + light[2] * bz;

    /** ellipsoid: u across the bear, h up, w outward */
    const ball = (
      h: number,
      u: number,
      w: number,
      ru: number,
      rh: number,
      rw: number,
      samples: number,
      mat: number,
      baseTone: number,
    ) => {
      for (let i = 0; i < samples; i++) {
        const t = (i + 0.5) / samples;
        const yy = 2 * t - 1;
        const ring = Math.sqrt(Math.max(0, 1 - yy * yy));
        const a = i * 2.399963229728653;
        const du = Math.cos(a) * ring;
        const dw = Math.sin(a) * ring;
        let nu = du / ru;
        let nh = yy / rh;
        let nw = dw / rw;
        const nl = Math.sqrt(nu * nu + nh * nh + nw * nw) || 1;
        nu /= nl;
        nh /= nl;
        nw /= nl;
        const lit = Math.max(0, nu * lU + nh * lH + nw * lW);
        emit(
          cx + tx * (u + du * ru) + bx * (w + dw * rw),
          baseY + h + yy * rh,
          cz + tz * (u + du * ru) + bz * (w + dw * rw),
          tx * nu + bx * nw,
          nh,
          tz * nu + bz * nw,
          mat,
          Math.min(1, baseTone * (0.66 + 0.46 * lit)),
          0,
          0,
        );
      }
    };

    // body, then head on top of it
    ball(0.088, 0, 0, 0.086, 0.098, 0.08, 420, MAT.BEAR_FUR, 0.92);
    ball(0.208, 0, 0.004, 0.072, 0.068, 0.07, 340, MAT.BEAR_FUR, 0.96);

    for (let s = -1; s <= 1; s += 2) {
      // round ears, with a lighter disc inside them
      ball(0.256, s * 0.054, -0.004, 0.031, 0.031, 0.028, 150, MAT.BEAR_FUR, 0.9);
      ball(0.257, s * 0.054, 0.018, 0.017, 0.017, 0.012, 70, MAT.BEAR_MUZZLE, 0.92);
      // eyes
      ball(0.222, s * 0.03, 0.067, 0.011, 0.0115, 0.011, 50, MAT.SLED_METAL, 0.42);
      // stubby arms with lighter paws
      ball(0.108, s * 0.084, 0.014, 0.028, 0.043, 0.028, 160, MAT.BEAR_FUR, 0.86);
      ball(0.074, s * 0.09, 0.032, 0.024, 0.024, 0.022, 90, MAT.BEAR_MUZZLE, 0.9);
      // feet, flat on the snow and pushed forward
      ball(0.032, s * 0.05, 0.046, 0.036, 0.03, 0.042, 150, MAT.BEAR_FUR, 0.86);
      ball(0.03, s * 0.05, 0.079, 0.021, 0.017, 0.014, 60, MAT.BEAR_MUZZLE, 0.9);
    }

    // snout and nose
    ball(0.186, 0, 0.052, 0.034, 0.026, 0.028, 150, MAT.BEAR_MUZZLE, 1);
    ball(0.197, 0, 0.081, 0.013, 0.011, 0.011, 60, MAT.SLED_METAL, 0.5);

    // scarf: a torus around the neck plus one tail down the belly
    const NECK_Y = baseY + 0.15;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const cosa = Math.cos(a);
      const sina = Math.sin(a);
      for (let j = 0; j < 12; j++) {
        const b = (j / 12) * Math.PI * 2;
        const rr = 0.052 + Math.cos(b) * 0.015;
        const nu = cosa * Math.cos(b);
        const nh = Math.sin(b);
        const nw = sina * Math.cos(b);
        emit(
          cx + tx * cosa * rr + bx * 0.004 + bx * sina * rr,
          NECK_Y + Math.sin(b) * 0.016,
          cz + tz * cosa * rr + bz * 0.004 + bz * sina * rr,
          tx * nu + bx * nw,
          nh,
          tz * nu + bz * nw,
          MAT.SCARF,
          0.86,
          0,
          0,
        );
      }
    }
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const wide = 0.016 + 0.008 * t;
      for (let w = -1; w <= 1; w += 2) {
        emit(
          cx + tx * wide * w + bx * (0.048 - 0.004 * t),
          NECK_Y - 0.012 - t * 0.075,
          cz + tz * wide * w + bz * (0.048 - 0.004 * t),
          bx,
          0.35,
          bz,
          MAT.SCARF,
          0.72,
          0,
          0,
        );
      }
    }

    // halo / tap anchor: the belly, so the glow wraps the whole bear
    bearCX = cx;
    bearCY = baseY + 0.145;
    bearCZ = cz;
  }

  // ---- snowman, sled and lantern at the foot of the tree ------------------
  // Set dressing only: the base looked bare next to the gifts. Everything here
  // sits in a gap between boxes and tips away from the trunk (the snowman leans
  // the most) so it never crowds the trunk or the flower.
  {
    const STEP = 0.015;

    // generic little box, sampled per face: solid enough to survive the glyph
    // grid, cheap enough to afford a handful of props
    const box = (
      cx: number,
      cy: number,
      cz: number,
      hw: number,
      hh: number,
      hd: number,
      rot: number,
      mat: number,
      tone: number,
      topMat: number,
      topTone: number,
    ) => {
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const put = (
        lx: number,
        ly: number,
        lz: number,
        nx: number,
        ny: number,
        nz: number,
        m: number,
        tn: number,
      ) =>
        emit(
          cx + lx * cr - lz * sr,
          cy + ly,
          cz + lx * sr + lz * cr,
          nx * cr - nz * sr,
          ny,
          nx * sr + nz * cr,
          m,
          tn,
          0,
          0,
        );

      // u and v are half-extent vectors of the face, o its centre offset
      const face = (
        ux: number,
        uy: number,
        uz: number,
        vx: number,
        vy: number,
        vz: number,
        ox: number,
        oy: number,
        oz: number,
        nx: number,
        ny: number,
        nz: number,
        m: number,
        tn: number,
      ) => {
        const su = Math.max(1, Math.round((Math.hypot(ux, uy, uz) * 2) / STEP));
        const sv = Math.max(1, Math.round((Math.hypot(vx, vy, vz) * 2) / STEP));
        for (let i = 0; i < su; i++) {
          const u = -1 + (2 * (i + 0.5)) / su;
          for (let j = 0; j < sv; j++) {
            const v = -1 + (2 * (j + 0.5)) / sv;
            put(
              ox + ux * u + vx * v,
              oy + uy * u + vy * v,
              oz + uz * u + vz * v,
              nx,
              ny,
              nz,
              m,
              tn,
            );
          }
        }
      };

      face(hw, 0, 0, 0, 0, hd, 0, hh, 0, 0, 1, 0, topMat, topTone);
      face(hw, 0, 0, 0, hh, 0, 0, 0, hd, 0, 0, 1, mat, tone);
      face(hw, 0, 0, 0, hh, 0, 0, 0, -hd, 0, 0, -1, mat, tone * 0.72);
      face(0, 0, hd, 0, hh, 0, hw, 0, 0, 1, 0, 0, mat, tone * 0.9);
      face(0, 0, hd, 0, hh, 0, -hw, 0, 0, -1, 0, 0, mat, tone * 0.9);
    };

    // ---- snowman ---------------------------------------------------------
    const A_SNOWMAN = 0.98;
    const D_SNOWMAN = 0.82;
    const lean = 0.26;
    const leanUp = Math.cos(lean);
    const leanOut = Math.sin(lean);
    const sn = { x: Math.cos(A_SNOWMAN), z: Math.sin(A_SNOWMAN) };
    const snT = { x: -sn.z, z: sn.x };
    const snowBase = snowHeight(D_SNOWMAN) - 0.03;
    const at = (h: number) => ({
      x: sn.x * (D_SNOWMAN + leanOut * h),
      y: snowBase + leanUp * h,
      z: sn.z * (D_SNOWMAN + leanOut * h),
    });

    // three snowballs on the leaning axis
    const b1 = at(0.105);
    orb(b1.x, b1.y, b1.z, 0.125, 520, MAT.SNOWMAN, 0.9);
    const b2 = at(0.275);
    orb(b2.x, b2.y, b2.z, 0.09, 400, MAT.SNOWMAN, 0.94);
    const b3 = at(0.415);
    orb(b3.x, b3.y, b3.z, 0.062, 300, MAT.SNOWMAN, 0.97);

    // coal: two eyes and three buttons, all on the side facing away from the tree
    for (let e = -1; e <= 1; e += 2) {
      orb(
        b3.x + sn.x * 0.048 + snT.x * 0.021 * e,
        b3.y + 0.016,
        b3.z + sn.z * 0.048 + snT.z * 0.021 * e,
        0.012,
        26,
        MAT.SLED_METAL,
        0.3,
      );
    }
    for (let k = 0; k < 3; k++) {
      const dy = 0.03 - k * 0.032;
      const chord = Math.sqrt(Math.max(0.002, 0.09 * 0.09 - dy * dy));
      orb(
        b2.x + sn.x * chord,
        b2.y + dy,
        b2.z + sn.z * chord,
        0.012,
        26,
        MAT.SLED_METAL,
        0.35,
      );
    }

    // carrot nose, a small cone poking out of the face
    for (let i = 0; i < 30; i++) {
      const t = i / 29;
      const r = 0.012 * (1 - t);
      const a = i * 2.399963229728653;
      emit(
        b3.x + sn.x * (0.05 + t * 0.055) + snT.x * Math.cos(a) * r * 0.7,
        b3.y + 0.004 + Math.sin(a) * r,
        b3.z + sn.z * (0.05 + t * 0.055) + snT.z * Math.cos(a) * r * 0.7,
        sn.x,
        0.2,
        sn.z,
        MAT.GIFT_GOLD,
        1,
        0,
        0,
      );
    }

    // scarf: a torus around the neck plus a tail hanging down the belly
    const neck = at(0.342);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let j = 0; j < 12; j++) {
        const b = (j / 12) * Math.PI * 2;
        const rr = 0.072 + Math.cos(b) * 0.016;
        emit(
          neck.x + ca * rr,
          neck.y + Math.sin(b) * 0.018,
          neck.z + sa * rr,
          ca * Math.cos(b),
          Math.sin(b),
          sa * Math.cos(b),
          MAT.SCARF,
          0.85,
          0,
          0,
        );
      }
    }
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const dy = 0.04 + t * 0.1;
      const chord = Math.sqrt(Math.max(0.0004, 0.09 * 0.09 - dy * dy));
      const wide = 0.012 + 0.018 * t;
      for (let w = -1; w <= 1; w += 2) {
        emit(
          b2.x + sn.x * (chord + 0.005) + snT.x * wide * w,
          b2.y - dy,
          b2.z + sn.z * (chord + 0.005) + snT.z * wide * w,
          sn.x,
          0.3,
          sn.z,
          MAT.SCARF,
          0.7,
          0,
          0,
        );
      }
    }

    // twig arms, angled up and out of the middle snowball
    for (let s = -1; s <= 1; s += 2) {
      const ax = b2.x + snT.x * 0.07 * s;
      const az = b2.z + snT.z * 0.07 * s;
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        emit(
          ax + snT.x * 0.075 * s * t,
          b2.y + 0.03 + 0.055 * t + Math.sin(t * 6) * 0.004,
          az + snT.z * 0.075 * s * t,
          snT.x * s,
          0.6,
          snT.z * s,
          MAT.SLED_WOOD,
          0.55,
          0,
          0,
        );
      }
    }

    // ---- sled ------------------------------------------------------------
    const A_SLED = 4.18;
    const D_SLED = 0.84;
    const sl = { x: Math.cos(A_SLED), z: Math.sin(A_SLED) };
    const slT = { x: -sl.z, z: sl.x };
    const sledBase = snowHeight(D_SLED) - 0.014;
    const slX = sl.x * D_SLED;
    const slZ = sl.z * D_SLED;
    const runnerY = sledBase + 0.012;

    for (let side = -1; side <= 1; side += 2) {
      const off = side * 0.046;
      box(
        slX + slT.x * off,
        runnerY,
        slZ + slT.z * off,
        0.125,
        0.007,
        0.007,
        A_SLED,
        MAT.SLED_METAL,
        0.9,
        MAT.SLED_METAL,
        0.9,
      );
      // the front of the blade curls up out of the snow
      for (let i = 0; i <= 22; i++) {
        const a = (i / 22) * Math.PI * 0.9;
        const reach = 0.125 + 0.03 * Math.sin(a);
        emit(
          slX + sl.x * reach + slT.x * off,
          runnerY - 0.004 + 0.042 * (1 - Math.cos(a)),
          slZ + sl.z * reach + slT.z * off,
          sl.x * 0.6,
          0.55,
          sl.z * 0.6,
          MAT.SLED_METAL,
          0.95,
          0,
          0,
        );
      }
    }

    // seat slats, packed with a little snow on top
    box(
      slX,
      runnerY + 0.026,
      slZ,
      0.115,
      0.012,
      0.055,
      A_SLED,
      MAT.SLED_WOOD,
      0.8,
      MAT.SNOW,
      0.9,
    );

    // ---- lantern ---------------------------------------------------------
    const A_LANT = 5.18;
    const D_LANT = 0.84;
    const lt = { x: Math.cos(A_LANT), z: Math.sin(A_LANT) };
    const ltT = { x: -lt.z, z: lt.x };
    const lantX = lt.x * D_LANT;
    const lantZ = lt.z * D_LANT;
    const lantBase = snowHeight(D_LANT) - 0.01;

    orb(lantX, lantBase + 0.078, lantZ, 0.04, 180, MAT.LANTERN, 1);
    box(
      lantX,
      lantBase + 0.125,
      lantZ,
      0.052,
      0.009,
      0.052,
      A_LANT,
      MAT.SLED_METAL,
      0.9,
      MAT.SLED_METAL,
      0.9,
    );
    box(
      lantX,
      lantBase + 0.032,
      lantZ,
      0.05,
      0.008,
      0.05,
      A_LANT,
      MAT.SLED_METAL,
      0.78,
      MAT.SLED_METAL,
      0.7,
    );

    // corner posts of the cage
    for (let c = 0; c < 4; c++) {
      const u = c & 1 ? 0.042 : -0.042;
      const v = c & 2 ? 0.042 : -0.042;
      const px0 = lantX + lt.x * u + ltT.x * v;
      const pz0 = lantZ + lt.z * u + ltT.z * v;
      for (let i = 0; i <= 10; i++) {
        emit(
          px0,
          lantBase + 0.038 + (0.082 * i) / 10,
          pz0,
          lt.x,
          0.2,
          lt.z,
          MAT.SLED_METAL,
          0.75,
          0,
          0,
        );
      }
    }

    // hanging handle
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      emit(
        lantX + lt.x * Math.cos(a) * 0.03,
        lantBase + 0.134 + Math.sin(a) * 0.03,
        lantZ + lt.z * Math.cos(a) * 0.03,
        0,
        1,
        0,
        MAT.SLED_METAL,
        0.85,
        0,
        0,
      );
    }

    // ---- mailbox ---------------------------------------------------------
    const mb = { x: Math.cos(MAIL_A), z: Math.sin(MAIL_A) };
    const mbT = { x: -mb.z, z: mb.x };
    const mct = MAIL_CT;
    const mst = MAIL_ST;

    // walk in mailbox space: u along the tangent, y up, s outward. The tilt is
    // applied here so normals lean with the geometry.
    const put = (
      u: number,
      y: number,
      s: number,
      nu: number,
      ny2: number,
      ns: number,
      m: number,
      tn: number,
      ph = 0,
    ) => {
      const w = mailPoint(u, y, s);
      const tu = nu * mct + ny2 * mst;
      const ty = ny2 * mct - nu * mst;
      emit(
        w.x,
        w.y,
        w.z,
        mbT.x * tu + mb.x * ns,
        ty,
        mbT.z * tu + mb.z * ns,
        m,
        tn,
        0,
        ph,
      );
    };

    // tall post, gently tapered. Sampled face by face: only the four corners
    // would read as four thin lines once the glyph grid snaps them.
    const POST_W = 0.026;
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const y = MAIL_POST_H * t;
      const w = POST_W * (1 - 0.18 * t);
      const n = Math.max(2, Math.round((w * 2) / 0.011));
      for (let k = 0; k < n; k++) {
        const q = -w + (2 * w * (k + 0.5)) / n;
        put(w, y, q, 1, 0, 0, MAT.SLED_WOOD, 0.68 + 0.1 * t);
        put(-w, y, q, -1, 0, 0, MAT.SLED_WOOD, 0.62 + 0.1 * t);
        put(q, y, w, 0, 0, 1, MAT.SLED_WOOD, 0.65 + 0.1 * t);
        put(q, y, -w, 0, 0, -1, MAT.SLED_WOOD, 0.6 + 0.1 * t);
      }
    }

    // chunky foot so the tall post does not look like a stilt
    const FOOT_W = 0.052;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const y = 0.008 + t * 0.05;
      const w = FOOT_W * (1 - 0.16 * t);
      const n = Math.max(2, Math.round((w * 2) / 0.012));
      for (let k = 0; k < n; k++) {
        const q = -w + (2 * w * (k + 0.5)) / n;
        put(w, y, q, 1, 0, 0, MAT.SLED_WOOD, 0.6 + 0.08 * t);
        put(-w, y, q, -1, 0, 0, MAT.SLED_WOOD, 0.56 + 0.08 * t);
        put(q, y, w, 0, 0, 1, MAT.SLED_WOOD, 0.6 + 0.08 * t);
        put(q, y, -w, 0, 0, -1, MAT.SLED_WOOD, 0.54 + 0.08 * t);
      }
    }
    for (let i = 0; i < 46; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.062;
      put(Math.cos(ang) * rad, 0.066, Math.sin(ang) * rad, 0, 1, 0, MAT.SNOW, 0.9);
    }

    // snow collar where the shell meets the post
    for (let i = 0; i < 54; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.052;
      put(
        Math.cos(ang) * rad,
        0.468,
        Math.sin(ang) * rad,
        0,
        1,
        0,
        MAT.SNOW,
        0.92,
      );
    }

    // rounded shell: half cylinder running along the outward axis. Bigger and
    // fatter than before, so it reads as a chubby little box, not a pipe.
    const ARC = 17;
    const SEG = 28;
    for (let i = 0; i <= SEG; i++) {
      const s = -MAIL_L / 2 + (MAIL_L * i) / SEG;
      for (let k = 0; k <= ARC; k++) {
        const a = (k / ARC) * Math.PI;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        put(
          ca * MAIL_R,
          MAIL_AXIS_Y + sa * MAIL_R,
          s,
          ca,
          sa,
          0,
          MAT.MAILBOX,
          0.5 + 0.5 * sa,
        );
      }
    }

    // flat floor of the tube, so the mouth never shows through to the sky
    for (let i = 0; i <= SEG; i++) {
      const s = -MAIL_L / 2 + (MAIL_L * i) / SEG;
      for (let k = -3; k <= 3; k++) {
        put(
          (k * MAIL_R) * 0.3,
          MAIL_AXIS_Y + 0.002,
          s,
          0,
          -1,
          0,
          MAT.MAILBOX,
          0.35,
        );
      }
    }

    // closed back cap
    for (let k = 0; k <= ARC; k++) {
      const a = (k / ARC) * Math.PI;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let rr = 0.016; rr < MAIL_R; rr += 0.016) {
        put(
          ca * rr,
          MAIL_AXIS_Y + sa * rr,
          -MAIL_L / 2,
          0,
          0,
          -1,
          MAT.MAILBOX,
          0.42 + 0.3 * sa,
        );
      }
    }

    // door, hinged on the bottom lip and swung wide open so the letter shows
    const DOOR = 1.15;
    const dY = Math.cos(DOOR);
    const dOut = Math.sin(DOOR);
    const DOOR_RINGS = 5;
    for (let k = 0; k <= 22; k++) {
      const a = (k / 22) * Math.PI;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let rj = 1; rj <= DOOR_RINGS; rj++) {
        const rr = (MAIL_R * rj) / DOOR_RINGS;
        put(
          ca * rr,
          MAIL_AXIS_Y + dY * sa * rr,
          MAIL_L / 2 + dOut * sa * rr,
          0,
          dOut,
          dY,
          MAT.MAILBOX,
          0.6 + 0.4 * sa,
        );
      }
    }

    // the letter, poking out of the mouth and waiting to be caught by the wind.
    // Its pivot and flutter axis are exported so the renderer can bend it.
    const LEAF_S = 0.15;
    const pivotS = MAIL_L / 2 - 0.05;
    for (let i = 0; i <= 9; i++) {
      const s = (i / 9) * LEAF_S;
      for (let w = -2; w <= 2; w++) {
        const off = w * 0.024;
        put(
          off,
          MAIL_AXIS_Y + 0.028 + s * 0.2,
          pivotS + s,
          0,
          0.96,
          0.28,
          MAT.MAIL_PAPER,
          0.82 + 0.18 * (1 - Math.abs(w) / 2),
          rnd(),
        );
      }
    }

    // the flag, up, so the box reads as "mail is waiting". A little bigger and
    // cleaner-edged than the rest, like a toy accessory.
    const flagS = MAIL_L / 2 - 0.085;
    for (let i = 0; i <= 7; i++) {
      put(
        MAIL_R + 0.008,
        MAIL_AXIS_Y + 0.006 + 0.1 * (i / 7),
        flagS + (i / 7) * 0.012,
        1,
        0.2,
        0,
        MAT.SLED_METAL,
        0.8,
      );
    }
    for (let i = 0; i <= 7; i++) {
      const s = (i / 7) * 0.075;
      for (let j = 0; j <= 4; j++) {
        put(
          MAIL_R + 0.014,
          MAIL_AXIS_Y + 0.108 - (j / 4) * 0.05,
          flagS + s,
          1,
          0,
          0,
          MAT.SCARF,
          0.95,
        );
      }
    }

    // a thick dusting of snow along the crown, plus a little mound on top
    for (let i = 0; i < 150; i++) {
      const s = -MAIL_L / 2 + rnd() * MAIL_L;
      const a = Math.PI * (0.34 + rnd() * 0.32);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      put(
        ca * (MAIL_R + 0.004),
        MAIL_AXIS_Y + sa * (MAIL_R + 0.004),
        s,
        ca,
        sa,
        0,
        MAT.SNOW,
        0.92,
      );
    }
    for (let i = 0; i < 40; i++) {
      const s = (rnd() - 0.5) * MAIL_L * 0.7;
      const u = (rnd() - 0.5) * MAIL_R * 0.9;
      put(
        u,
        MAIL_AXIS_Y + MAIL_R + 0.004 + rnd() * 0.012,
        s,
        0,
        1,
        0,
        MAT.SNOW,
        0.95,
      );
    }
  }

  // ---- tiny pine -----------------------------------------------------------
  // The last empty gap in the ring: a sapling with snow caught on its tiers.
  {
    const A_PINE = 3.2;
    const D_PINE = 0.8;
    const pineX = Math.cos(A_PINE) * D_PINE;
    const pineZ = Math.sin(A_PINE) * D_PINE;
    const pineBase = snowHeight(D_PINE) - 0.01;

    for (let i = 0; i < 900; i++) {
      const t = Math.pow(rnd(), 0.85);
      const w = 0.095 * (1 - t) + 0.004;
      // three pinches along the height read as tiers of boughs
      const tier = Math.abs(Math.sin(t * Math.PI * 3));
      const rr = w * (0.8 + 0.2 * tier);
      const a = rnd() * Math.PI * 2;
      const snowy = rnd() < 0.22;
      emit(
        pineX + Math.cos(a) * rr,
        pineBase + t * 0.34,
        pineZ + Math.sin(a) * rr,
        Math.cos(a),
        0.45,
        Math.sin(a),
        snowy ? MAT.SNOW : MAT.FOLIAGE,
        snowy ? 0.85 : 0.42 + 0.3 * (1 - t),
        0,
        rnd(),
      );
    }
  }

  // ---- snow mound ---------------------------------------------------------
  for (let i = 0; i < 5200; i++) {
    const d = MOUND_R * Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    const y = snowHeight(d) + (rnd() - 0.5) * 0.012;
    let n0 = Math.cos(a) * 0.6;
    let n1 = 1;
    let n2 = Math.sin(a) * 0.6;
    const nl = Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1;
    // darker where the mound meets the trunk, brighter out at the rim
    const f = d / MOUND_R;
    const contact = f < 0.5 ? 0.7 + 0.3 * (f / 0.5) : 1;
    emit(
      Math.cos(a) * d,
      y,
      Math.sin(a) * d,
      n0 / nl,
      n1 / nl,
      n2 / nl,
      MAT.SNOW,
      (0.5 + 0.28 * f) * contact,
      0,
      0,
    );
  }

  for (let i = 0; i < 2000; i++) {
    const d = MOUND_R * 0.99 * Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    emit(
      Math.cos(a) * d,
      MOUND_BASE + (rnd() - 0.5) * 0.006,
      Math.sin(a) * d,
      0,
      1,
      0,
      MAT.SNOW,
      0.46 + 0.16 * rnd(),
      0,
      0,
    );
  }

  // ---- small pines around the base ----------------------------------------
  const pines = [
    { a: 1.05, d: 0.9, h: 0.34, r: 0.11 },
    { a: 4.15, d: 0.92, h: 0.28, r: 0.095 },
  ];
  for (let p = 0; p < pines.length; p++) {
    const pine = pines[p];
    const bx = Math.cos(pine.a) * pine.d;
    const bz = Math.sin(pine.a) * pine.d;
    const by = snowHeight(pine.d);
    for (let tier = 0; tier < 4; tier++) {
      const f0 = tier / 4;
      const f1 = Math.min(1, f0 + 0.34);
      const yB = by + pine.h * f0;
      const yT = by + pine.h * f1;
      const rB = pine.r * (1 - f0) + 0.004;
      const rT = rB * 0.1;
      for (let i = 0; i < 110; i++) {
        const u = Math.pow(rnd(), 0.7);
        const a = rnd() * Math.PI * 2;
        const r = rB + (rT - rB) * u;
        const y = yB + (yT - yB) * u;
        const snow = u > 0.5 && rnd() < 0.4;
        emit(
          bx + Math.cos(a) * r,
          y + (snow ? 0.008 : 0),
          bz + Math.sin(a) * r,
          Math.cos(a),
          0.5,
          Math.sin(a),
          snow ? MAT.SNOW : MAT.FOLIAGE,
          snow ? 0.85 : 0.68,
          0,
          0,
        );
      }
    }
  }

  // ---- boombox ------------------------------------------------------------
  // A little radio on the snow, on the far side of the ring from the flower.
  // It is emitted LAST on purpose: the renderer then only has to compare the
  // point index once to know it is inside the boombox, which is what lets it
  // hop and turn as one piece while the song plays.
  let boomStart = 0;
  let boomAX = 0;
  let boomAY = 0;
  let boomAZ = 0;
  {
    // half a turn around the trunk from the flower, so the radio stands on the
    // far side of the tree, exactly opposite where it used to sit. The gold gift
    // that occupied this angle was nudged toward the sled (4.75 -> 4.48): the
    // casing is K-scaled to 0.37 wide and the ring is full, so without that
    // shift the two boxes interpenetrated and the radio read as "inside the
    // present". This angle is also the only one that clears the sled, the gold
    // gift and the lantern at the same time.
    // D is nudged in from 0.88 so the front face still lands inside the rim of
    // the mound after the box grew: past MOUND_R the snow simply ends and the
    // panel would be left hanging in the dark.
    const A = 1.75 + Math.PI;
    const D = 0.87;
    const rx = Math.cos(A);
    const rz = Math.sin(A);
    // tangent (u), out of the ring (s)
    const tx = -rz;
    const tz = rx;
    const cw = rx * D;
    const cd = rz * D;
    // a hair below the ground line: the bottom edge is then buried, so the box
    // reads as planted on the snow instead of balanced on its outline
    const baseY = snowHeight(D) - 0.014;

    // one multiplier for the whole prop: every detail below is measured from
    // these three numbers, so a single value enlarges the radio as one piece
    const K = 1.2;
    const HW = 0.155 * K; // half width
    const HH = 0.105 * K; // half height
    const HD = 0.058 * K; // half depth

    const lU = light[0] * tx + light[2] * tz;
    const lH = light[1];
    const lW = light[0] * rx + light[2] * rz;

    /** u across the box, h up, s outward from the trunk */
    const put = (
      u: number,
      h: number,
      s: number,
      nu: number,
      nh: number,
      ns: number,
      mat: number,
      baseTone: number,
      phase: number,
    ) => {
      const lit = Math.max(0, nu * lU + nh * lH + ns * lW);
      emit(
        cw + tx * u + rx * s,
        baseY + h,
        cd + tz * u + rz * s,
        tx * nu + rx * ns,
        nh,
        tz * nu + rz * ns,
        mat,
        Math.min(1, baseTone * (0.66 + 0.4 * lit)),
        0,
        phase,
      );
    };

    // the sampling step grows with the prop, so the density of points (and the
    // cost of the frame) stays exactly what it was before
    const STEP = 0.013 * K;

    // the mound falls away under the front edge, so without a drift of snow the
    // box would read as hovering. This drift is ground, not radio: it is emitted
    // BEFORE boomStart, so it stays put while the box hops out of it.
    for (let u = -HW; u <= HW + 1e-6; u += 0.014) {
      for (let s = -HD; s <= HD + 0.006; s += 0.009) {
        const drop = Math.min(0, snowHeight(D + s) - baseY);
        if (drop > -0.01) continue;
        for (let h = drop; h <= -0.004; h += 0.012) {
          put(
            u + (rnd() - 0.5) * 0.008,
            h,
            s,
            0,
            0.85,
            0.2,
            MAT.SNOW,
            0.95,
            0,
          );
        }
      }
    }

    // everything from here on belongs to the radio: the renderer hops and turns
    // every point past this index as one piece
    boomStart = mats.length;

    // casing: front and back panels, top and both sides (the bottom is in snow)
    for (let u = -HW; u <= HW + 1e-6; u += STEP) {
      for (let h = 0; h <= HH * 2 + 1e-6; h += STEP) {
        put(u, h, HD, 0, 0, 1, MAT.BOOM_BODY, 0.92, 0);
        put(u, h, -HD, 0, 0, -1, MAT.BOOM_BODY, 0.7, 0);
      }
    }
    for (let u = -HW; u <= HW + 1e-6; u += STEP) {
      for (let s = -HD; s <= HD + 1e-6; s += STEP) {
        put(u, HH * 2, s, 0, 1, 0, MAT.BOOM_BODY, 1, 0);
      }
    }
    for (let h = 0.012; h <= HH * 2 + 1e-6; h += STEP) {
      for (let s = -HD; s <= HD + 1e-6; s += STEP) {
        put(-HW, h, s, -1, 0, 0, MAT.BOOM_BODY, 0.74, 0);
        put(HW, h, s, 1, 0, 0, MAT.BOOM_BODY, 0.74, 0);
      }
    }

    // the two speakers: a bright bezel around a dark, dished cone
    for (let side = -1; side <= 1; side += 2) {
      const su = side * 0.082 * K;
      const sh = HH;
      const RIM = 0.062 * K;
      const BEZEL = 0.051 * K;
      const CAP = 0.017 * K;
      for (let r = 0.006 * K; r <= RIM; r += 0.006 * K) {
        const seg = Math.max(8, Math.round((Math.PI * 2 * r) / (0.008 * K)));
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2;
          const cu = Math.cos(a);
          const ch = Math.sin(a);
          const bezel = r > BEZEL;
          // cone sinks into the box, dust cap sits proud of the middle
          const s = HD + 0.006 * K - (r < BEZEL ? 0.018 * K * (1 - (r / BEZEL) ** 2) : 0);
          put(
            su + cu * r,
            sh + ch * r,
            s,
            cu * 0.35,
            ch * 0.35,
            1,
            r < CAP ? MAT.SLED_METAL : bezel ? MAT.BOOM_BODY : MAT.BOOM_CONE,
            r < CAP ? 0.95 : bezel ? 1 : 0.5,
            0,
          );
        }
      }
    }

    // centre panel with the display, the level bars and a small red led
    const PHW = 0.041 * K;
    const PTOP = 0.185 * K;
    const PBOT = 0.018 * K;
    const PS = HD + 0.018 * K;
    for (let u = -PHW; u <= PHW + 1e-6; u += 0.008 * K) {
      for (let h = PBOT; h <= PTOP + 1e-6; h += 0.008 * K) {
        put(u, h, PS, 0, 0, 1, MAT.SLED_METAL, 0.5, 0);
      }
    }
    for (let side = -1; side <= 1; side += 2) {
      for (let h = PBOT; h <= PTOP + 1e-6; h += 0.009 * K) {
        for (let s = HD; s <= PS + 1e-6; s += 0.009 * K) {
          put(side * PHW, h, s, side, 0, 0, MAT.SLED_METAL, 0.62, 0);
        }
      }
      for (let s = HD; s <= PS + 1e-6; s += 0.009 * K) {
        put(side * PHW, PTOP, s, 0, 1, 0, MAT.SLED_METAL, 0.66, 0);
      }
    }

    // display: cyan glow, the one bright patch of the whole prop
    for (let u = -0.028 * K; u <= 0.028 * K + 1e-6; u += 0.007 * K) {
      for (let h = 0.135 * K; h <= 0.172 * K + 1e-6; h += 0.007 * K) {
        put(u, h, PS + 0.002 * K, 0, 0, 1, MAT.BULB_BLUE, 0.95, 0.12);
      }
    }

    // level bars, each with its own phase so they chase each other
    for (let b = 0; b < 6; b++) {
      const bu = -0.034 * K + b * 0.0135 * K;
      const tall = (0.03 + ((b * 7) % 5) * 0.009) * K;
      for (let u = bu; u <= bu + 0.008 * K + 1e-6; u += 0.008 * K) {
        for (let h = 0.042 * K; h <= 0.042 * K + tall; h += 0.006 * K) {
          put(u, h, PS + 0.002 * K, 0, 0, 1, MAT.BULB_WHITE, 1, b / 6);
        }
      }
    }

    // tiny red led, top right of the panel
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      put(
        0.03 * K + Math.cos(a) * 0.005 * K,
        0.118 * K + Math.sin(a) * 0.005 * K,
        PS + 0.003 * K,
        0,
        0,
        1,
        MAT.BULB_RED,
        1,
        0,
      );
    }

    // carry handle: an arc of steel over the top
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const hu = -0.062 * K + 0.124 * K * t;
      const hh = HH * 2 + 0.058 * K * Math.sin(Math.PI * t);
      for (let s = -0.011 * K; s <= 0.011 * K + 1e-6; s += 0.011 * K) {
        put(hu, hh, s, 0, 1, 0, MAT.SLED_METAL, 0.55, 0);
      }
    }

    // scattered snow on top of the casing
    for (let i = 0; i < 70; i++) {
      put(-HW + rnd() * HW * 2, HH * 2 + 0.004, -HD + rnd() * HD * 2, 0, 1, 0, MAT.SNOW, 0.95, 0);
    }

    // anchor: middle of the front panel, where the glow and the motes live
    boomAX = cw + rx * HD;
    boomAY = baseY + HH;
    boomAZ = cd + rz * HD;
  }

  // ---- normalize ----------------------------------------------------------
  // The scene turns around the trunk, so the trunk has to be the origin.
  // Centring on the bounding box put the spin axis wherever the props happened
  // to hang, and the tree swung sideways instead of turning in place.
  const n = mats.length;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxR = 0;

  for (let i = 0; i < n; i++) {
    if (py[i] < minY) minY = py[i];
    if (py[i] > maxY) maxY = py[i];
    const r = Math.sqrt(px[i] * px[i] + pz[i] * pz[i]);
    if (r > maxR) maxR = r;
  }

  const cy = (minY + maxY) / 2;
  const halfY = (maxY - minY) / 2;
  // radial rather than box half-width: the silhouette is then exactly as wide
  // at every yaw, so the spin never clips and never appears to grow
  const scale = 1 / Math.max(halfY, maxR);

  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const tones = new Float32Array(n);
  const phase = new Float32Array(n);
  const mat = new Uint8Array(n);
  const group = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    pos[i3] = px[i] * scale;
    pos[i3 + 1] = (py[i] - cy) * scale;
    pos[i3 + 2] = pz[i] * scale;
    nrm[i3] = nx[i];
    nrm[i3 + 1] = ny[i];
    nrm[i3 + 2] = nz[i];
    tones[i] = tone[i];
    phase[i] = phases[i];
    mat[i] = mats[i];
    group[i] = groups[i];
  }

  return {
    pos,
    nrm,
    tone: tones,
    phase,
    mat,
    group,
    maxRadius: maxR * scale,
    maxHeight: halfY * scale,
    count: n,
    bear: {
      x: bearCX * scale,
      y: (bearCY - cy) * scale,
      z: bearCZ * scale,
    },
    boom: {
      start: boomStart,
      x: boomAX * scale,
      y: (boomAY - cy) * scale,
      z: boomAZ * scale,
    },
  };
}
