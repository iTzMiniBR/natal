import { useEffect, useRef } from "react";
import { playTapChime } from "@/lib/chime";
import { buildTree, MAT, MAT_COUNT, MAIL_FLUTTER } from "@/lib/tree";

const RAMP = [".", ":", "-", "=", "+", "*", "o", "#", "@"];
const VARIANTS = 3;

type Stop = [number, number, number];

const hsl = (h: number, s: number, l: number) =>
  `hsl(${((h % 360) + 360) % 360} ${Math.round(Math.min(100, s))}% ${Math.round(
    Math.min(100, Math.max(0, l)),
  )}%)`;

const buildRamp = (stops: Stop[], hueStep = 6, lightStep = 3.5): string[][] =>
  stops.map(([h, s, l]) =>
    Array.from({ length: VARIANTS }, (_, v) => {
      const t = v - (VARIANTS - 1) / 2;
      return hsl(h + t * hueStep, s + t * 3, l + t * lightStep);
    }),
  );

const FOLIAGE_STOPS: Stop[] = [
  [154, 46, 17],
  [151, 52, 23],
  [148, 58, 29],
  [145, 63, 34],
  [141, 68, 39],
  [134, 72, 44],
  [125, 76, 50],
  [113, 79, 56],
  [100, 82, 63],
];

const TRUNK_STOPS: Stop[] = [
  [23, 42, 8],
  [24, 46, 12],
  [25, 48, 17],
  [26, 50, 22],
  [28, 52, 27],
  [30, 54, 32],
  [32, 56, 37],
  [34, 58, 42],
  [36, 60, 48],
];

const SNOW_STOPS: Stop[] = [
  [208, 40, 52],
  [207, 45, 61],
  [206, 50, 68],
  [205, 55, 75],
  [204, 60, 81],
  [203, 64, 86],
  [202, 68, 91],
  [201, 72, 95],
  [200, 78, 99],
];

const ORNAMENT_RED_STOPS: Stop[] = [
  [352, 62, 16],
  [352, 68, 24],
  [352, 74, 32],
  [353, 80, 40],
  [354, 84, 47],
  [356, 88, 54],
  [358, 92, 61],
  [0, 94, 68],
  [2, 96, 75],
];

const ORNAMENT_GOLD_STOPS: Stop[] = [
  [38, 55, 18],
  [39, 62, 26],
  [40, 68, 33],
  [41, 74, 40],
  [42, 80, 47],
  [44, 86, 53],
  [45, 90, 60],
  [47, 94, 66],
  [49, 96, 73],
];

const ORNAMENT_BLUE_STOPS: Stop[] = [
  [216, 55, 15],
  [214, 62, 23],
  [212, 68, 31],
  [210, 74, 38],
  [208, 80, 45],
  [206, 85, 52],
  [204, 89, 59],
  [202, 92, 65],
  [200, 95, 72],
];

const BULB_STOPS: Stop[] = [
  [44, 100, 46],
  [45, 100, 54],
  [45, 100, 61],
  [46, 100, 67],
  [47, 100, 73],
  [48, 100, 79],
  [49, 100, 85],
  [50, 100, 90],
  [52, 100, 96],
];

const STAR_STOPS: Stop[] = [
  [50, 100, 52],
  [50, 100, 60],
  [51, 100, 67],
  [51, 100, 73],
  [52, 100, 79],
  [52, 100, 85],
  [53, 100, 90],
  [53, 100, 95],
  [54, 100, 99],
];

const GIFT_RED_STOPS: Stop[] = [
  [354, 55, 14],
  [354, 62, 20],
  [354, 68, 26],
  [355, 74, 32],
  [356, 78, 38],
  [357, 82, 44],
  [358, 86, 50],
  [0, 88, 56],
  [2, 90, 62],
];

const GIFT_GOLD_STOPS: Stop[] = [
  [35, 50, 14],
  [36, 56, 20],
  [37, 62, 26],
  [38, 68, 32],
  [39, 74, 38],
  [41, 80, 44],
  [43, 84, 50],
  [45, 88, 56],
  [47, 90, 62],
];

const GIFT_GREEN_STOPS: Stop[] = [
  [144, 45, 12],
  [142, 50, 17],
  [139, 55, 22],
  [136, 59, 27],
  [132, 63, 32],
  [128, 67, 37],
  [122, 70, 42],
  [114, 73, 47],
  [106, 76, 52],
];

const RIBBON_STOPS: Stop[] = [
  [210, 18, 48],
  [210, 20, 56],
  [210, 22, 63],
  [211, 24, 70],
  [211, 26, 76],
  [212, 28, 82],
  [212, 30, 87],
  [213, 32, 92],
  [214, 35, 97],
];

const BULB_RED_STOPS: Stop[] = [
  [356, 88, 46],
  [356, 92, 56],
  [357, 95, 66],
  [357, 96, 76],
  [358, 97, 84],
  [358, 98, 90],
  [359, 99, 95],
  [359, 100, 98],
  [0, 100, 99],
];

const BULB_GREEN_STOPS: Stop[] = [
  [140, 74, 40],
  [139, 78, 50],
  [138, 82, 60],
  [137, 84, 69],
  [135, 87, 77],
  [133, 89, 84],
  [130, 92, 90],
  [127, 94, 95],
  [124, 96, 98],
];

const BULB_BLUE_STOPS: Stop[] = [
  [206, 90, 44],
  [205, 92, 54],
  [204, 94, 64],
  [203, 95, 73],
  [202, 96, 81],
  [201, 97, 87],
  [200, 98, 92],
  [199, 99, 96],
  [198, 100, 99],
];

const BULB_WHITE_STOPS: Stop[] = [
  [202, 26, 68],
  [202, 28, 76],
  [201, 30, 82],
  [201, 32, 87],
  [200, 34, 91],
  [200, 36, 94],
  [199, 38, 97],
  [199, 40, 98],
  [198, 44, 100],
];

const FLOWER_PETAL_STOPS: Stop[] = [
  [326, 68, 24],
  [327, 74, 32],
  [328, 80, 40],
  [329, 86, 48],
  [330, 90, 55],
  [331, 93, 62],
  [332, 95, 68],
  [333, 97, 74],
  [334, 98, 80],
];

const FLOWER_CORE_STOPS: Stop[] = [
  [340, 55, 52],
  [340, 60, 60],
  [341, 65, 67],
  [341, 70, 73],
  [342, 75, 79],
  [342, 80, 85],
  [343, 85, 90],
  [343, 90, 94],
  [344, 95, 98],
];

const FLOWER_LEAF_STOPS: Stop[] = [
  [148, 40, 16],
  [147, 46, 22],
  [146, 52, 27],
  [144, 57, 32],
  [142, 62, 37],
  [139, 67, 42],
  [135, 71, 47],
  [131, 75, 52],
  [126, 78, 58],
];

const SNOWMAN_STOPS: Stop[] = [
  [206, 34, 56],
  [205, 40, 64],
  [204, 46, 71],
  [203, 52, 77],
  [202, 58, 83],
  [201, 64, 88],
  [200, 70, 93],
  [199, 76, 96],
  [198, 82, 99],
];

const SCARF_STOPS: Stop[] = [
  [352, 70, 20],
  [353, 76, 28],
  [354, 82, 35],
  [355, 86, 42],
  [356, 90, 49],
  [357, 93, 55],
  [358, 95, 61],
  [0, 96, 67],
  [2, 97, 73],
];

const SLED_WOOD_STOPS: Stop[] = [
  [24, 48, 14],
  [25, 52, 20],
  [26, 56, 26],
  [28, 58, 31],
  [30, 60, 36],
  [32, 62, 41],
  [34, 64, 46],
  [36, 66, 51],
  [38, 68, 56],
];

const SLED_METAL_STOPS: Stop[] = [
  [212, 16, 28],
  [212, 18, 36],
  [213, 20, 43],
  [213, 22, 50],
  [214, 24, 56],
  [214, 26, 62],
  [215, 28, 67],
  [215, 30, 72],
  [216, 32, 77],
];

const LANTERN_STOPS: Stop[] = [
  [36, 80, 30],
  [37, 86, 38],
  [38, 90, 46],
  [40, 94, 53],
  [42, 96, 60],
  [44, 98, 67],
  [46, 99, 73],
  [48, 100, 79],
  [50, 100, 85],
];

// cold steel blue: classic mailbox, and it separates from the red/gold gifts
const MAILBOX_STOPS: Stop[] = [
  [26, 38, 58],
  [31, 46, 70],
  [36, 54, 84],
  [41, 63, 97],
  [46, 72, 110],
  [52, 82, 124],
  [58, 92, 138],
  [64, 103, 152],
  [71, 114, 166],
];

// warm paper, kept light so the letter never sinks into the snow
const MAIL_PAPER_STOPS: Stop[] = [
  [122, 112, 94],
  [140, 130, 110],
  [158, 148, 127],
  [176, 166, 144],
  [194, 184, 161],
  [212, 202, 178],
  [230, 220, 196],
  [242, 234, 214],
  [252, 247, 232],
];

// warm teddy fur and the lighter snout / paw discs
const BEAR_FUR_STOPS: Stop[] = [
  [20, 40, 13],
  [21, 46, 18],
  [22, 52, 23],
  [23, 56, 28],
  [24, 60, 33],
  [25, 64, 39],
  [26, 68, 45],
  [28, 72, 51],
  [30, 76, 58],
];

const BEAR_MUZZLE_STOPS: Stop[] = [
  [34, 34, 42],
  [35, 38, 49],
  [36, 42, 56],
  [37, 46, 62],
  [38, 50, 68],
  [40, 54, 74],
  [42, 58, 80],
  [44, 62, 86],
  [46, 66, 92],
];

// boombox: neutral grey-blue casing and near-black speaker cones
const BOOM_BODY_STOPS: Stop[] = [
  [220, 9, 24],
  [220, 9, 31],
  [219, 9, 38],
  [219, 9, 45],
  [218, 9, 52],
  [218, 9, 59],
  [217, 9, 66],
  [217, 9, 73],
  [216, 8, 80],
];

const BOOM_CONE_STOPS: Stop[] = [
  [220, 14, 5],
  [220, 14, 8],
  [220, 14, 11],
  [220, 14, 14],
  [220, 14, 17],
  [220, 14, 21],
  [220, 14, 25],
  [220, 14, 29],
  [220, 14, 34],
];

const PALETTES: string[][][] = [
  buildRamp(FOLIAGE_STOPS, 15, 7),
  buildRamp(TRUNK_STOPS, 6, 3),
  buildRamp(SNOW_STOPS, 10, 4),
  buildRamp(ORNAMENT_RED_STOPS, 6, 3),
  buildRamp(ORNAMENT_GOLD_STOPS, 6, 3),
  buildRamp(ORNAMENT_BLUE_STOPS, 6, 3),
  buildRamp(BULB_STOPS, 4, 2),
  buildRamp(STAR_STOPS, 3, 2),
  buildRamp(GIFT_RED_STOPS, 6, 3),
  buildRamp(GIFT_GOLD_STOPS, 6, 3),
  buildRamp(GIFT_GREEN_STOPS, 6, 3),
  buildRamp(RIBBON_STOPS, 8, 4),
  buildRamp(BULB_RED_STOPS, 3, 2),
  buildRamp(BULB_GREEN_STOPS, 3, 2),
  buildRamp(BULB_BLUE_STOPS, 3, 2),
  buildRamp(BULB_WHITE_STOPS, 3, 2),
  buildRamp(FLOWER_PETAL_STOPS, 5, 3),
  buildRamp(FLOWER_CORE_STOPS, 4, 2),
  buildRamp(FLOWER_LEAF_STOPS, 6, 3),
  buildRamp(SNOWMAN_STOPS, 8, 3),
  buildRamp(SCARF_STOPS, 6, 3),
  buildRamp(SLED_WOOD_STOPS, 5, 3),
  buildRamp(SLED_METAL_STOPS, 4, 2),
  buildRamp(LANTERN_STOPS, 4, 2),
  buildRamp(MAILBOX_STOPS, 4, 2),
  buildRamp(MAIL_PAPER_STOPS, 4, 2),
  buildRamp(BEAR_FUR_STOPS, 5, 3),
  buildRamp(BEAR_MUZZLE_STOPS, 4, 2),
  buildRamp(BOOM_BODY_STOPS, 4, 2),
  buildRamp(BOOM_CONE_STOPS, 4, 2),
];

// glyph cells are painted in buckets, so the bucket key also carries a depth
// band: far cells first, near cells last. Without it a glyph from the back of
// the tree can land on top of a glyph in front of it.
const DEPTH_BANDS = 6;
const KEY_STRIDE = MAT_COUNT * 9;
const KEY_COUNT = KEY_STRIDE * DEPTH_BANDS;

const EMISSIVE = (() => {
  const table = new Uint8Array(MAT_COUNT);
  table[MAT.ORNAMENT_RED] = 1;
  table[MAT.ORNAMENT_GOLD] = 1;
  table[MAT.ORNAMENT_BLUE] = 1;
  table[MAT.BULB] = 1;
  table[MAT.STAR] = 1;
  table[MAT.BULB_RED] = 1;
  table[MAT.BULB_GREEN] = 1;
  table[MAT.BULB_BLUE] = 1;
  table[MAT.BULB_WHITE] = 1;
  table[MAT.FLOWER_PETAL] = 1;
  table[MAT.FLOWER_CORE] = 1;
  table[MAT.LANTERN] = 1;
  table[MAT.MAIL_PAPER] = 1;
  return table;
})();

/** every bulb colour, so the pisca-pisca blink can treat them together */
const BULB_MAT = (() => {
  const table = new Uint8Array(MAT_COUNT);
  table[MAT.BULB] = 1;
  table[MAT.BULB_RED] = 1;
  table[MAT.BULB_GREEN] = 1;
  table[MAT.BULB_BLUE] = 1;
  table[MAT.BULB_WHITE] = 1;
  return table;
})();

/** lowest brightness level that still feeds the glow pass, per material */
const BLOOM_LEVEL = (() => {
  const table = new Uint8Array(MAT_COUNT).fill(7);
  table[MAT.FOLIAGE] = 8;
  table[MAT.TRUNK] = 8;
  table[MAT.BULB] = 3;
  table[MAT.STAR] = 2;
  table[MAT.ORNAMENT_RED] = 5;
  table[MAT.ORNAMENT_GOLD] = 5;
  table[MAT.ORNAMENT_BLUE] = 5;
  table[MAT.SNOW] = 8;
  table[MAT.BULB_RED] = 3;
  table[MAT.BULB_GREEN] = 3;
  table[MAT.BULB_BLUE] = 3;
  table[MAT.BULB_WHITE] = 3;
  table[MAT.FLOWER_PETAL] = 2;
  table[MAT.FLOWER_CORE] = 2;
  table[MAT.FLOWER_LEAF] = 8;
  table[MAT.SNOWMAN] = 6;
  table[MAT.SCARF] = 6;
  table[MAT.SLED_WOOD] = 8;
  table[MAT.SLED_METAL] = 6;
  table[MAT.LANTERN] = 3;
  table[MAT.MAILBOX] = 8;
  table[MAT.MAIL_PAPER] = 5;
  table[MAT.BEAR_FUR] = 8;
  table[MAT.BEAR_MUZZLE] = 8;
  table[MAT.BOOM_BODY] = 8;
  table[MAT.BOOM_CONE] = 8;
  return table;
})();

const FONT = '"JetBrains Mono", "Cascadia Mono", "Consolas", monospace';
const LIGHT: readonly [number, number, number] = (() => {
  const x = -0.6;
  const y = 0.7;
  const z = 0.44;
  const len = Math.sqrt(x * x + y * y + z * z);
  return [x / len, y / len, z / len];
})();

const BASE_YAW = 0.36;
const BASE_PITCH = 0.16;
const AUTO_SPIN = 0.09;
const FOCAL = 3.4;
// A deep perspective would magnify the near half of the scene ~10% more than
// the far half, so while the tree turned, its silhouette breathed and the crown
// bobbed a couple dozen pixels: it read as the tree sliding off its axis instead
// of spinning on it. A shallow one keeps a hint of depth and pins the axis.
const SPREAD = 0.1;

const Z_TOL = 0.045;
const EDGE_JUMP = 0.13;
const OUTLINE_COLOR = "rgba(2, 7, 16, 0.55)";
const OUTLINE_SCALE = 0.34;
const GROUP_COUNT = 8;

// pure ASCII snowfall: the same alphabet the tree is drawn with, so the flakes
// read as part of one drawing instead of emoji pasted over it
const SNOW_GLYPHS = ["*", ".", "+", "'", ",", ":"];
const SNOW_NEAR_GLYPHS = ["*", "+", "*", "'"];
const SNOW_TINTS = ["#eaf4ff", "#d6e8ff", "#f6fbff", "#c4dcf6", "#b9d3f2"];

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  sway: number;
  freq: number;
  phase: number;
  alpha: number;
  drag: number;
  glyph: string;
  tint: string;
  /** baked font string: building it every frame costs more than it looks */
  font: string;
}

const FIREWORK_GLYPHS = ["*", "+", ".", "'", ":"];
// a short, fixed palette plus a handful of sizes: the canvas re-parses the font
// string whenever it changes, so keeping both discrete makes the burst cheap
const FIREWORK_COLORS = [
  "#ffd479",
  "#ff8b93",
  "#9fd4ff",
  "#a8f5c8",
  "#ffe9a8",
  "#c9a7ff",
];
const SPARK_SIZES = [9, 11, 13, 15];
const POP_COLOR = "rgba(255, 233, 176, 1)";

// the flower: pink burst palette for the petals it throws when tapped
const PETAL_COLORS = ["#ff8ac0", "#ffb3d4", "#ff5fa8", "#ffd9e8"];
const FLOWER_POP_COLOR = "rgba(255, 150, 205, 1)";
const MAIL_COLORS = ["#eaf6ff", "#c8e4ff", "#a8d0f0", "#ffffff"];
const MAIL_POP_COLOR = "rgba(190, 224, 255, 1)";
const BEAR_COLORS = ["#ffd9a0", "#ffbe74", "#ffeccb", "#f0a45c"];
// sound coming out of the speakers: display cyan, not the tree's gold
const BOOM_COLORS = ["#8ff0ff", "#c8f8ff", "#5fd8f0", "#ffffff"];
const BEAR_POP_COLOR = "rgba(255, 196, 130, 1)";

interface Spark {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  glyph: string;
  font: string;
  tail: boolean;
  /** downward pull; the ambient motes rise, the firework sparks fall */
  gravity?: number;
}

interface Pop {
  x: number;
  y: number;
  age: number;
  life: number;
  /** ring colour; the flower throws a pink one instead of the warm default */
  color?: string;
}

interface Sway {
  x: number;
  y: number;
  born: number;
  amp: number;
  radius: number;
  decay: number;
}

const SWAY_LIFE = 1.4;

interface AsciiTreeProps {
  className?: string;
  onTap?: () => void;
  /** fired only when the mailbox is tapped: it opens the letter */
  onMailOpen?: () => void;
  /** fired when the flower is tapped: it leaves for another site */
  onFlowerOpen?: () => void;
  /** fired when the teddy bear is tapped */
  onBearOpen?: () => void;
  /** true while the soundtrack is audible: the boombox dances and sparks */
  audioOn?: boolean;
}

const AsciiTree = ({
  className,
  onTap,
  onMailOpen,
  onFlowerOpen,
  onBearOpen,
  audioOn = false,
}: AsciiTreeProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onTapRef = useRef(onTap);
  const onMailOpenRef = useRef(onMailOpen);
  const onFlowerOpenRef = useRef(onFlowerOpen);
  const onBearOpenRef = useRef(onBearOpen);
  const audioOnRef = useRef(audioOn);

  useEffect(() => {
    onTapRef.current = onTap;
    onMailOpenRef.current = onMailOpen;
    onFlowerOpenRef.current = onFlowerOpen;
    onBearOpenRef.current = onBearOpen;
    audioOnRef.current = audioOn;
  }, [onTap, onMailOpen, onFlowerOpen, onBearOpen, audioOn]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cloud = buildTree();

    // depth is compared in world units but the buckets want it relative to how
    // deep the model actually is
    const invMaxRadius = 1 / Math.max(0.2, cloud.maxRadius);

    // how far each point can swing with the wind
    const reachBuf = new Float32Array(cloud.count);
    for (let i = 0; i < cloud.count; i++) {
      const pxx = cloud.pos[i * 3];
      const pzz = cloud.pos[i * 3 + 2];
      reachBuf[i] = 0.3 + 0.8 * Math.min(1.2, Math.sqrt(pxx * pxx + pzz * pzz));
    }

    const groupPhase = new Float32Array(GROUP_COUNT);
    const groupAmp = new Float32Array(GROUP_COUNT);
    for (let g = 0; g < GROUP_COUNT; g++) {
      const f1 = Math.sin(g * 12.9898 + 1.7) * 43758.5453;
      const f2 = Math.sin(g * 78.233 + 4.1) * 12345.6789;
      groupPhase[g] = (f1 - Math.floor(f1)) * Math.PI * 2;
      groupAmp[g] = 0.6 + (f2 - Math.floor(f2)) * 0.8;
    }

    // per-frame wind tables: the wave is evaluated once per group instead of
    // once per point
    const windSin = new Float32Array(GROUP_COUNT);
    const windCos = new Float32Array(GROUP_COUNT);

    let width = 0;
    let height = 0;
    let cellW = 10;
    let cellH = 14;
    let fontSize = 18;
    let cols = 0;
    let rows = 0;

    let count = new Uint16Array(0);
    let shade = new Float32Array(0);
    // material of the nearest point per cell: one byte instead of a
    // MAT_COUNT-wide histogram that had to be cleared for every point
    let matBuf = new Uint8Array(0);
    let depthBuf = new Float32Array(0);
    // cells the mailbox touches, so a frame can tell how much of the box is
    // actually drawn instead of covered by the crown
    let mailCellBuf = new Uint8Array(0);
    // same for the bloom: it is small enough that the crown swallows it whole
    let flowerCellBuf = new Uint8Array(0);
    // and for the bear, which sits closest to the gifts
    let bearCellBuf = new Uint8Array(0);
    // and for the boombox, whose speakers throw the motes while the song plays.
    // Stamped wherever a radio point wins a cell, casing or not: the panel and
    // the display are most of what shows from the far side, and testing only the
    // casing used to black out the motes while the box was still right there.
    let boomWinBuf = new Uint8Array(0);
    let cellKey = new Int16Array(0);
    let order = new Int32Array(0);
    let edgeBuf = new Uint8Array(0);
    const counts = new Int32Array(KEY_COUNT);
    const offsets = new Int32Array(KEY_COUNT + 1);
    const cursor = new Int32Array(KEY_COUNT);

    const farFlakes: Flake[] = [];
    const nearFlakes: Flake[] = [];

    // second argument = layer: the near flakes are bigger, brighter and get
    // pushed harder by the wind, which is what sells the depth of the snowfall
    const rollFlake = (top: boolean, near: boolean): Flake => {
      const size = near ? 8 + Math.random() * 6 : 4.5 + Math.random() * 3.5;
      return {
        x: Math.random() * width,
        y: top ? -20 - Math.random() * height * 0.6 : Math.random() * height,
        vx: (Math.random() - 0.5) * 8,
        vy: near ? 30 + Math.random() * 40 : 15 + Math.random() * 22,
        size,
        sway: near ? 12 + Math.random() * 18 : 8 + Math.random() * 14,
        freq: 0.3 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        alpha: near ? 0.4 + Math.random() * 0.36 : 0.14 + Math.random() * 0.22,
        drag: near ? 0.9 + Math.random() * 0.7 : 0.45 + Math.random() * 0.75,
        glyph: near
          ? SNOW_NEAR_GLYPHS[Math.floor(Math.random() * SNOW_NEAR_GLYPHS.length)]
          : SNOW_GLYPHS[Math.floor(Math.random() * SNOW_GLYPHS.length)],
        tint: SNOW_TINTS[Math.floor(Math.random() * SNOW_TINTS.length)],
        font: `${near ? 600 : 400} ${size.toFixed(1)}px ${FONT}`,
      };
    };

    const buildSnow = () => {
      farFlakes.length = 0;
      nearFlakes.length = 0;
      const area = width * height;
      // snowfall is the most repeated draw after the tree itself, so a phone
      // gets a thinner sky instead of dropping frames
      const phone = width < 640;
      const farTotal = Math.round(
        Math.min(430, Math.max(phone ? 110 : 240, area / 4200)),
      );
      const nearTotal = Math.round(
        Math.min(160, Math.max(phone ? 32 : 64, area / 12000)),
      );
      for (let i = 0; i < farTotal; i++) farFlakes.push(rollFlake(false, false));
      for (let i = 0; i < nearTotal; i++) nearFlakes.push(rollFlake(false, true));
    };

    let quality = 1;
    let mobileFoliageStride = 3;
    let bloomTick = 0;

    const BLOOM_DIV = 3;
    const bloomLayer = document.createElement("canvas");
    let bloomScale = 1;
    const bctx = bloomLayer.getContext("2d");

    const fogLayer = document.createElement("canvas");
    const buildFog = () => {
      const w = Math.max(1, Math.round(width / 2));
      const h = Math.max(1, Math.round(height / 2));
      if (fogLayer.width === w && fogLayer.height === h) return;
      fogLayer.width = w;
      fogLayer.height = h;
      const g = fogLayer.getContext("2d");
      if (!g) return;

      const outer = Math.max(w, h) * 0.78;
      const inner = Math.min(w, h) * 0.3;

      const cold = g.createRadialGradient(w * 0.5, h * 0.6, inner, w * 0.5, h * 0.6, outer);
      cold.addColorStop(0, "rgba(150, 200, 255, 0)");
      cold.addColorStop(0.62, "rgba(150, 200, 255, 0.05)");
      cold.addColorStop(1, "rgba(190, 225, 255, 0.16)");
      g.fillStyle = cold;
      g.fillRect(0, 0, w, h);

      const warm = g.createRadialGradient(w * 0.5, h * 0.46, inner * 1.15, w * 0.5, h * 0.46, outer * 1.1);
      warm.addColorStop(0, "rgba(255, 196, 110, 0)");
      warm.addColorStop(1, "rgba(255, 196, 110, 0.1)");
      g.fillStyle = warm;
      g.fillRect(0, 0, w, h);
    };

    const glowLayer = document.createElement("canvas");
    glowLayer.width = 128;
    glowLayer.height = 128;
    {
      const g = glowLayer.getContext("2d");
      if (g) {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(255, 246, 214, 0.95)");
        grad.addColorStop(0.22, "rgba(255, 226, 150, 0.5)");
        grad.addColorStop(0.55, "rgba(255, 198, 96, 0.16)");
        grad.addColorStop(1, "rgba(255, 190, 80, 0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
    }

    // pink sibling of the warm glow above: the flower gets its own light
    const pinkGlow = document.createElement("canvas");
    pinkGlow.width = 128;
    pinkGlow.height = 128;
    {
      const g = pinkGlow.getContext("2d");
      if (g) {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(255, 220, 240, 0.95)");
        grad.addColorStop(0.2, "rgba(255, 140, 196, 0.55)");
        grad.addColorStop(0.5, "rgba(255, 96, 170, 0.18)");
        grad.addColorStop(1, "rgba(255, 80, 160, 0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
    }

    // cold sibling again: the mailbox sits in the snow, so its halo is blue-white
    const mailGlow = document.createElement("canvas");
    mailGlow.width = 128;
    mailGlow.height = 128;
    {
      const g = mailGlow.getContext("2d");
      if (g) {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(236, 248, 255, 0.9)");
        grad.addColorStop(0.24, "rgba(168, 214, 255, 0.45)");
        grad.addColorStop(0.55, "rgba(120, 178, 236, 0.15)");
        grad.addColorStop(1, "rgba(96, 150, 214, 0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
    }

    // honey light for the bear: warm, not pink like the bloom, so the two
    // clickable things never read as the same object
    const bearGlow = document.createElement("canvas");
    bearGlow.width = 128;
    bearGlow.height = 128;
    {
      const g = bearGlow.getContext("2d");
      if (g) {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(255, 238, 206, 0.92)");
        grad.addColorStop(0.22, "rgba(255, 196, 122, 0.5)");
        grad.addColorStop(0.55, "rgba(240, 152, 74, 0.16)");
        grad.addColorStop(1, "rgba(220, 130, 60, 0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
    }

    // display light of the boombox: cyan, so it reads as a screen and not as one
    // more warm bulb on the snow
    const boomGlow = document.createElement("canvas");
    boomGlow.width = 128;
    boomGlow.height = 128;
    {
      const g = boomGlow.getContext("2d");
      if (g) {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(214, 252, 255, 0.92)");
        grad.addColorStop(0.22, "rgba(120, 226, 255, 0.46)");
        grad.addColorStop(0.55, "rgba(70, 176, 238, 0.14)");
        grad.addColorStop(1, "rgba(50, 150, 220, 0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
    }

    // grid + buffers only. The quality guard calls this, and it must not touch
    // the snowfall: rebuilding the flakes mid-session makes the whole sky jump,
    // which reads as "the background changed" after a heavy tap.
    const applyMetrics = () => {
      const narrow = width < 640;
      // A phone gets visibly coarser glyphs on purpose: cell count is what
      // every per-frame loop and every fillText pays for, and at arm's length
      // a 5px cell is still readable while cutting a large share of the grid.
      const density = narrow ? 170 : width < 1280 ? 155 : 185;
      const base = Math.min(
        narrow ? 7.4 : 6.8,
        Math.max(narrow ? 5 : 3.2, width / density),
      );
      cellW = Math.min(base * quality, 11);
      cellH = cellW * 1.36;

      ctx.font = `600 100px ${FONT}`;
      const advanceRatio = Math.max(0.42, ctx.measureText("@").width / 100);
      fontSize = cellW / advanceRatio;
      cols = Math.max(1, Math.ceil(width / cellW));
      rows = Math.max(1, Math.ceil(height / cellH));

      const cells = cols * rows;
      count = new Uint16Array(cells);
      shade = new Float32Array(cells);
      matBuf = new Uint8Array(cells);
      depthBuf = new Float32Array(cells);
      mailCellBuf = new Uint8Array(cells);
      flowerCellBuf = new Uint8Array(cells);
      bearCellBuf = new Uint8Array(cells);
      boomWinBuf = new Uint8Array(cells);
      cellKey = new Int16Array(cells);
      order = new Int32Array(cells);
      edgeBuf = new Uint8Array(cells);

      const bw = Math.max(1, Math.round(width / BLOOM_DIV));
      const bh = Math.max(1, Math.round(height / BLOOM_DIV));
      if (bloomLayer.width !== bw || bloomLayer.height !== bh) {
        bloomLayer.width = bw;
        bloomLayer.height = bh;
      }
      bloomScale = bw / width;
    };

    let lastW = -1;
    let lastH = -1;
    let lastDpr = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      // The canvas is a dense animation; rendering at CSS resolution on phones
      // avoids spending extra work on pixels too small to affect the glyphs.
      const dpr = Math.min(window.devicePixelRatio || 1, w < 640 ? 1 : 1.5);
      // the snowfall is rebuilt on every resize, and rebuilding it for a box
      // that did not actually change makes the whole sky jump
      if (w === lastW && h === lastH && dpr === lastDpr) return;
      lastW = w;
      lastH = h;
      lastDpr = dpr;
      width = w;
      height = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      applyMetrics();
      buildSnow();
      buildFog();
    };

    resize();

    let flashAt = -99;
    let elapsed = 0;

    // last frame's star position, so a tap can throw a burst straight out of it
    let starScreenX = -1;
    let starScreenY = -1;
    let starScreenR = 0;

    // last frame's flower position: it drives the halo, the "clica" tag and the
    // deliberately generous tap target around it
    let flowerScreenX = -1;
    let flowerScreenY = -1;
    let flowerScreenR = 0;
    let flowerTappedAt = -99;

    // same for the mailbox: it carries the letter, so it gets its own halo and
    // tap target
    let mailScreenX = -1;
    let mailScreenY = -1;
    let mailScreenR = 0;
    let mailTappedAt = -99;

    // and the bear, which carries its own warm halo and tap target
    let bearScreenX = -1;
    let bearScreenY = -1;
    let bearScreenR = 0;
    let bearTappedAt = -99;

    // the boombox only lights up while the song is playing, so it needs the
    // same "is it actually on screen" answer before it throws any mote
    let boomScreenX = -1;
    let boomScreenY = -1;
    let boomScreenR = 0;
    // heading the radio is easing toward: it alternates every hop
    let boomTilt = 0;

    const sparks: Spark[] = [];
    const pops: Pop[] = [];
    const sways: Sway[] = [];

    const spawnFirework = (x: number, y: number) => {
      const total = 26;
      const spread = Math.max(90, Math.min(width, height) * 0.28);
      for (let i = 0; i < total; i++) {
        const ang = (i / total) * Math.PI * 2 + Math.random() * 0.22;
        const speed = spread * (0.45 + Math.random() * 0.9);
        const size = SPARK_SIZES[i % SPARK_SIZES.length];
        sparks.push({
          x,
          y,
          tx: x,
          ty: y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.9 - 20,
          age: 0,
          life: 0.9 + Math.random() * 0.8,
          size,
          color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
          glyph: FIREWORK_GLYPHS[i % FIREWORK_GLYPHS.length],
          font: `700 ${size}px ${FONT}`,
          tail: i % 2 === 0,
        });
      }
      // sorted by size so the draw loop can set the font a handful of times
      // instead of once per particle
      sparks.sort((a, b) => a.size - b.size);
      pops.push({ x, y, age: 0, life: 0.42 });
      if (pops.length > 2) pops.shift();
      if (sparks.length > 130) sparks.splice(0, sparks.length - 130);
    };

    // a short spray of gold out of the star itself, not the whole tree
    const spawnStarBurst = () => {
      if (starScreenX < 0) return null;
      const total = 12;
      for (let i = 0; i < total; i++) {
        const ang = (i / total) * Math.PI * 2 + Math.random() * 0.3;
        const speed = starScreenR * (1.1 + Math.random() * 1.7);
        const size = i % 2 ? 11 : 13;
        sparks.push({
          x: starScreenX,
          y: starScreenY,
          tx: starScreenX,
          ty: starScreenY,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.85 - 16,
          age: 0,
          life: 0.55 + Math.random() * 0.5,
          size,
          color: i % 3 === 0 ? "#fff3c4" : "#ffd27a",
          glyph: i % 2 ? "+" : "*",
          font: `700 ${size}px ${FONT}`,
          tail: false,
        });
      }
      return { x: starScreenX, y: starScreenY };
    };

    // petals fly out of the flower when it is clicked
    const spawnPetalBurst = (x: number, y: number) => {
      const total = 22;
      const spread = Math.max(70, Math.min(width, height) * 0.2);
      for (let i = 0; i < total; i++) {
        const ang = (i / total) * Math.PI * 2 + Math.random() * 0.24;
        const speed = spread * (0.35 + Math.random() * 0.7);
        const size = i % 2 ? 10 : 13;
        sparks.push({
          x,
          y,
          tx: x,
          ty: y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.8 - 40,
          age: 0,
          life: 1 + Math.random() * 0.7,
          size,
          color: PETAL_COLORS[i % PETAL_COLORS.length],
          glyph: i % 3 === 0 ? "+" : "*",
          font: `700 ${size}px ${FONT}`,
          tail: i % 3 === 0,
        });
      }
      sparks.sort((a, b) => a.size - b.size);
      pops.push({ x, y, age: 0, life: 0.5, color: FLOWER_POP_COLOR });
      if (pops.length > 2) pops.shift();
      if (sparks.length > 130) sparks.splice(0, sparks.length - 130);
    };

    // the letter gets a lift when the box is tapped: a small, cold flutter
    const spawnLetterBurst = (x: number, y: number) => {
      const total = 16;
      const spread = Math.max(60, Math.min(width, height) * 0.16);
      for (let i = 0; i < total; i++) {
        const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.1;
        const speed = spread * (0.4 + Math.random() * 0.7);
        const size = i % 2 ? 10 : 12;
        sparks.push({
          x,
          y,
          tx: x,
          ty: y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 26,
          age: 0,
          life: 0.9 + Math.random() * 0.6,
          size,
          color: MAIL_COLORS[i % MAIL_COLORS.length],
          glyph: i % 2 ? "=" : "-",
          font: `700 ${size}px ${FONT}`,
          tail: i % 4 === 0,
        });
      }
      sparks.sort((a, b) => a.size - b.size);
      pops.push({ x, y, age: 0, life: 0.46, color: MAIL_POP_COLOR });
      if (pops.length > 2) pops.shift();
      if (sparks.length > 130) sparks.splice(0, sparks.length - 130);
    };

    // the bear answers with warm sparks, softer and slower than the others
    const spawnBearBurst = (x: number, y: number) => {
      if (x < 0) return;
      const total = 18;
      const spread = Math.max(60, Math.min(width, height) * 0.17);
      for (let i = 0; i < total; i++) {
        const ang = (i / total) * Math.PI * 2 + Math.random() * 0.3;
        const speed = spread * (0.3 + Math.random() * 0.6);
        const size = i % 2 ? 10 : 12;
        sparks.push({
          x,
          y,
          tx: x,
          ty: y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.75 - 32,
          age: 0,
          life: 1.1 + Math.random() * 0.7,
          size,
          color: BEAR_COLORS[i % BEAR_COLORS.length],
          glyph: i % 3 === 0 ? "*" : "+",
          font: `700 ${size}px ${FONT}`,
          tail: i % 4 === 0,
        });
      }
      sparks.sort((a, b) => a.size - b.size);
      pops.push({ x, y, age: 0, life: 0.5, color: BEAR_POP_COLOR });
      if (pops.length > 2) pops.shift();
      if (sparks.length > 130) sparks.splice(0, sparks.length - 130);
    };

    // ambient mote: one petal drifting off the bloom, one scrap of paper off the
    // mailbox. They ride the spark pool, so they cost a push and one fillText
    // each and keep both clickable things alive between taps.
    const spawnMote = (
      x: number,
      y: number,
      color: string,
      glyph: string,
      size: number,
      rise: number,
    ) => {
      sparks.push({
        x,
        y,
        tx: x,
        ty: y,
        vx: (Math.random() - 0.5) * 13,
        vy: -rise,
        age: 0,
        life: 1.5 + Math.random() * 0.9,
        size,
        color,
        glyph,
        font: `700 ${size}px ${FONT}`,
        tail: false,
        gravity: 4,
      });
      if (sparks.length > 130) sparks.splice(0, sparks.length - 130);
    };

    let nextFlowerMote = 0;
    let nextMailMote = 0;
    let nextBearMote = 0;
    let nextBoomMote = 0;

    let downX = 0;
    let downY = 0;
    let downAt = 0;

    // camera state: drag to orbit, slow idle spin keeps it alive
    let yaw = BASE_YAW;
    let pitch = BASE_PITCH;
    let dragging = false;
    let dragMoved = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveAt = 0;
    let yawVel = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      dragMoved = 0;
      yawVel = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      lastMoveAt = performance.now();
      downX = event.clientX;
      downY = event.clientY;
      downAt = lastMoveAt;
      canvas.style.cursor = "grabbing";
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) {
        // hovering the bloom flips the cursor: one more nudge to click it
        const rect = canvas.getBoundingClientRect();
        const hx = event.clientX - rect.left;
        const hy = event.clientY - rect.top;
        const overFlower =
          flowerScreenX >= 0 &&
          Math.hypot(hx - flowerScreenX, hy - flowerScreenY) <
            Math.max(34, flowerScreenR * 1.7);
        const overMail =
          mailScreenX >= 0 &&
          Math.hypot(hx - mailScreenX, hy - mailScreenY) <
            Math.max(34, mailScreenR * 1.7);
        const overBear =
          bearScreenX >= 0 &&
          Math.hypot(hx - bearScreenX, hy - bearScreenY) <
            Math.max(34, bearScreenR * 1.7);
        canvas.style.cursor =
          overFlower || overMail || overBear ? "pointer" : "grab";
        return;
      }
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      const step = dx * 0.008;
      yaw += step;
      pitch = Math.max(-0.42, Math.min(0.78, pitch + dy * 0.005));
      // remember the fling speed so releasing keeps the spin going
      const now = performance.now();
      const dtm = Math.max(8, now - lastMoveAt) / 1000;
      lastMoveAt = now;
      yawVel = Math.max(-6, Math.min(6, step / dtm));
    };

    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      canvas.style.cursor = "grab";
      if (dragMoved > 12 || performance.now() - downAt > 700) return;
      const rect = canvas.getBoundingClientRect();
      const lx = event.clientX - rect.left;
      const ly = event.clientY - rect.top;
      flashAt = elapsed;
      // the tap is a user gesture, which is exactly the moment a browser lets
      // an AudioContext start: the chime is built on the first tap
      playTapChime();
      const star = spawnStarBurst();
      if (star) pops.push({ x: star.x, y: star.y, age: 0, life: 0.45 });

      // the flower gets a fat target on purpose: it is the one element that
      // asks to be tapped, so a near miss should still count
      const onFlower =
        flowerScreenX >= 0 &&
        Math.hypot(lx - flowerScreenX, ly - flowerScreenY) <
          Math.max(34, flowerScreenR * 1.7);

      const onMail =
        mailScreenX >= 0 &&
        Math.hypot(lx - mailScreenX, ly - mailScreenY) <
          Math.max(34, mailScreenR * 1.7);

      const onBear =
        bearScreenX >= 0 &&
        Math.hypot(lx - bearScreenX, ly - bearScreenY) <
          Math.max(34, bearScreenR * 1.7);

      if (onFlower) {
        flowerTappedAt = elapsed;
        spawnPetalBurst(flowerScreenX, flowerScreenY);
        // called straight from the pointerup handler on purpose: a window.open
        // that is not inside a user gesture gets swallowed by popup blockers
        onFlowerOpenRef.current?.();
      } else if (onMail) {
        mailTappedAt = elapsed;
        spawnLetterBurst(mailScreenX, mailScreenY);
        onMailOpenRef.current?.();
      } else if (onBear) {
        bearTappedAt = elapsed;
        spawnBearBurst(bearScreenX, bearScreenY);
        onBearOpenRef.current?.();
      } else {
        spawnFirework(lx, ly);
      }
      sways.push({
        x: lx,
        y: ly,
        born: elapsed,
        amp: Math.max(3, cellW * 0.9),
        radius: Math.max(80, Math.min(width, height) * 0.28),
        decay: 1,
      });
      if (sways.length > 3) sways.shift();
      onTapRef.current?.();
    };

    const onPointerCancel = () => {
      dragging = false;
      canvas.style.cursor = "grab";
    };

    canvas.style.cursor = "grab";
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);

    // the canvas is a stretched box, so its own size is the truth: a phone
    // rotating, or the browser bar hiding, changes it without a window resize
    const observer = new ResizeObserver(() => resize());
    observer.observe(canvas);

    const drawFlakes = (list: Flake[], dt: number, wind: number, near: boolean) => {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      // setting fillStyle/font re-parses the string, so only touch them when the
      // flake actually needs something different
      let lastTint = "";
      let lastFont = "";
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        f.phase += dt * f.freq;
        f.y += f.vy * dt;
        f.x += (f.vx + wind * f.drag + Math.sin(f.phase) * f.sway) * dt;
        if (f.y > height + 16) {
          list[i] = rollFlake(true, near);
          continue;
        }
        if (f.x < -20) f.x = width + 20;
        else if (f.x > width + 20) f.x = -20;

        const twinkle = 0.7 + 0.3 * Math.sin(f.phase * 1.3);
        ctx.globalAlpha = f.alpha * twinkle;
        if (f.tint !== lastTint) {
          lastTint = f.tint;
          ctx.fillStyle = f.tint;
        }
        // far layer reads thinner and lighter, near flakes land crisper
        if (f.font !== lastFont) {
          lastFont = f.font;
          ctx.font = f.font;
        }
        ctx.fillText(f.glyph, f.x, f.y);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    };

    let raf = 0;
    let prev = 0;
    let smoothedMs = 16;
    let slowFrames = 0;

    const frame = (now: number) => {
      if (document.hidden) return;

      const narrow = width < 640;
      const frameInterval = narrow ? 1000 / 24 : 0;
      if (prev > 0 && now - prev < frameInterval) {
        raf = requestAnimationFrame(frame);
        return;
      }

      const dt = prev === 0 ? 0 : Math.min(0.05, (now - prev) / 1000);
      prev = now;
      elapsed += dt;

      smoothedMs += (dt * 1000 - smoothedMs) * 0.06;
      if (smoothedMs > (narrow ? 44 : 23)) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 2);
      // Thin foliage under load on phones without changing the ASCII cell size.
      if (narrow && slowFrames > 45 && mobileFoliageStride < 9) {
        mobileFoliageStride = Math.min(9, mobileFoliageStride + 2);
        slowFrames = 0;
      }
      // Desktop can trade detail for speed; phone glyphs keep a fixed size.
      if (!narrow && slowFrames > 45 && quality < 1.75 && cellW < 10) {
        quality *= 1.08;
        slowFrames = 0;
        applyMetrics();
      }

      const flashAge = elapsed - flashAt;
      const flash = flashAge >= 0 && flashAge < 2 ? Math.exp(-flashAge * 2.1) : 0;

      const flowerAge = elapsed - flowerTappedAt;
      const flowerFlash =
        flowerAge >= 0 && flowerAge < 1.6 ? Math.exp(-flowerAge * 2.4) : 0;
      // one shared pulse for the whole flower, so petals flash together instead
      // of shimmering like the rest of the emissive points
      const flowerPulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);

      const mailAge = elapsed - mailTappedAt;
      const mailFlash =
        mailAge >= 0 && mailAge < 1.8 ? Math.exp(-mailAge * 2.2) : 0;

      const bearAge = elapsed - bearTappedAt;
      const bearFlash =
        bearAge >= 0 && bearAge < 1.6 ? Math.exp(-bearAge * 2.3) : 0;

      // layered gusts: a slow drift, a mid breath and a quick shiver, so the
      // snowfall never moves in an obviously looping pattern
      const gust =
        Math.sin(elapsed * 0.23) * 0.55 +
        Math.sin(elapsed * 0.71 + 1.9) * 0.3 +
        Math.sin(elapsed * 1.6 + 0.4) * 0.15;
      const wind = 14 + 44 * gust;

      // the letter is held by a single corner, so it flaps on its own beat: a
      // slow breath, a quick shiver, faster when the gust picks up, and a kick
      // when the box is tapped. Everything is a real rotation around
      // MAIL_FLUTTER, so the sheet bends out of the mouth instead of sliding.
      const mailFlutter =
        MAIL_FLUTTER.amp *
          (0.55 + 0.45 * Math.sin(elapsed * 2.1)) *
          Math.sin(elapsed * 2.9 + 0.7) *
          (0.6 + Math.min(1, Math.abs(wind) / 30) * 0.7) +
        mailFlash * 0.5 * Math.sin(elapsed * 12);
      const mailCos = Math.cos(mailFlutter);
      const mailSin = Math.sin(mailFlutter);
      const mailK = 1 - mailCos;

      for (let g = 0; g < GROUP_COUNT; g++) {
        windSin[g] = Math.sin(elapsed * 0.9 + groupPhase[g]);
        windCos[g] = Math.cos(elapsed * 0.7 + groupPhase[g]);
      }

      yaw += AUTO_SPIN * dt;
      if (!dragging) {
        yaw += yawVel * dt;
        yawVel *= Math.exp(-2.6 * dt);
        if (Math.abs(yawVel) < 0.001) yawVel = 0;
      }
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);

      // the snow ring and the outer gifts are wider than the tree itself, and
      // on a phone they were the ones deciding the zoom: the crown ended up
      // half the screen wide. Fit the crown on narrow screens and let the
      // edges of the ring bleed off the sides instead of zooming the whole
      // scene out.
      const fitRadius = narrow ? cloud.maxRadius * 0.82 : cloud.maxRadius;
      const widthFit = narrow ? 1 : 0.7;
      const scale = Math.min(
        (width * widthFit) / (2 * fitRadius),
        // a little headroom so the greeting at the top never sits on the star
        (height * (narrow ? 0.86 : 0.79)) / (2 * cloud.maxHeight),
      );
      const centerX = width * 0.5;
      const centerY = height * (narrow ? 0.53 : 0.54);

      // The boombox is the only prop that moves, and only while the song is
      // audible: it hops, and each hop leaves it turned a little to one side,
      // the next one to the other. Off, it sits still on the snow like every
      // other box.
      const musicOn = audioOnRef.current;
      const boomStart = cloud.boom.start;
      const boomAX = cloud.boom.x;
      const boomAZ = cloud.boom.z;
      const HOP = 1.05;
      const sinceHop = Math.max(0, elapsed - 0.5);
      const hopIndex = musicOn ? Math.floor(sinceHop / HOP) : 0;
      const hopPhase = musicOn ? (sinceHop / HOP) % 1 : 1;
      // airborne for the first ~72% of the cycle, then a short land + rest
      const hop =
        musicOn && elapsed > 0.5
          ? Math.sin(Math.PI * Math.min(1, hopPhase / 0.72))
          : 0;
      const boomLift = hop * scale * 0.055;
      // alternating heading, eased so it turns while it is in the air
      const boomTiltTarget =
        musicOn && elapsed > 0.5 ? (hopIndex % 2 === 0 ? -1 : 1) * 0.26 : 0;
      boomTilt += (boomTiltTarget - boomTilt) * Math.min(1, dt * 7);
      const boomTurnCos = Math.cos(boomTilt);
      const boomTurnSin = Math.sin(boomTilt);

      ctx.clearRect(0, 0, width, height);

      drawFlakes(farFlakes, dt, wind, false);

      for (let i = sways.length - 1; i >= 0; i--) {
        const s = sways[i];
        const age = elapsed - s.born;
        if (age > SWAY_LIFE) {
          sways.splice(i, 1);
          continue;
        }
        s.decay = Math.exp(-2.4 * age);
      }

      count.fill(0);
      shade.fill(0);
      depthBuf.fill(-1e9);
      mailCellBuf.fill(0);
      flowerCellBuf.fill(0);
      bearCellBuf.fill(0);
      boomWinBuf.fill(0);

      const {
        pos,
        nrm,
        tone,
        phase,
        mat,
        group,
        count: pointCount,
      } = cloud;

      const totalCells = cols * rows;
      let starSumX = 0;
      let starSumY = 0;
      let starHits = 0;
      let flowerSumX = 0;
      let flowerSumY = 0;
      let flowerHits = 0;
      let mailSumX = 0;
      let mailSumY = 0;
      let mailHits = 0;

      for (let i = 0; i < pointCount; i++) {
        const i3 = i * 3;
        let pxx = pos[i3];
        let pyy = pos[i3 + 1];
        let pzz = pos[i3 + 2];

        const m = mat[i];
        // The foliage cloud is oversampled for a phone's coarser grid; props,
        // lights and ornaments keep their full point detail.
        if (narrow && m === MAT.FOLIAGE && i % mobileFoliageStride !== 0) continue;

        // the letter flaps: Rodrigues rotation of every MAIL_PAPER point around
        // the exported pivot line. Done before the camera so it is a real
        // deformation of the sheet in world space.
        if (m === MAT.MAIL_PAPER) {
          const rx = pxx - MAIL_FLUTTER.px;
          const ry = pyy - MAIL_FLUTTER.py;
          const rz = pzz - MAIL_FLUTTER.pz;
          const ax = MAIL_FLUTTER.ax;
          const az = MAIL_FLUTTER.az;
          const cx = -az * ry;
          const cy = az * rx - ax * rz;
          const cz = ax * ry;
          const dot = ax * rx + az * rz;
          pxx = MAIL_FLUTTER.px + rx * mailCos + cx * mailSin + ax * dot * mailK;
          pyy = MAIL_FLUTTER.py + ry * mailCos + cy * mailSin;
          pzz = MAIL_FLUTTER.pz + rz * mailCos + cz * mailSin + az * dot * mailK;
        }

        // the hop's turn, applied in world space around the box's own front face
        // so the whole prop swings as one piece before the camera sees it
        if (i >= boomStart && boomTilt !== 0) {
          const dxr = pxx - boomAX;
          const dzr = pzz - boomAZ;
          pxx = boomAX + dxr * boomTurnCos - dzr * boomTurnSin;
          pzz = boomAZ + dxr * boomTurnSin + dzr * boomTurnCos;
        }

        const star = m === MAT.STAR;

        const x1 = pxx * cosYaw + pzz * sinYaw;
        const z1 = pzz * cosYaw - pxx * sinYaw;
        const y2 = pyy * cosPitch - z1 * sinPitch;
        const z2 = pyy * sinPitch + z1 * cosPitch;

        const persp = FOCAL / (FOCAL - z2 * SPREAD);
        let sx = centerX + x1 * scale * persp;
        let sy = centerY - y2 * scale * persp;

        if (m === MAT.FOLIAGE) {
          const g = group[i] % GROUP_COUNT;
          const amp = cellW * 0.3 * groupAmp[g] * reachBuf[i];
          sx += windSin[g] * amp;
          sy += windCos[g] * amp * 0.5;
        }

        if (sways.length && m !== MAT.BULB && m !== MAT.STAR) {
          for (let k = 0; k < sways.length; k++) {
            const s = sways[k];
            const ddx = sx - s.x;
            const ddy = sy - s.y;
            const dist2 = ddx * ddx + ddy * ddy;
            if (dist2 > s.radius * s.radius) continue;
            const dist = Math.sqrt(dist2) || 1;
            const falloff = 1 - dist / s.radius;
            const wave =
              Math.sin(elapsed * 14 - dist * 0.06) * s.amp * falloff * falloff * s.decay;
            sx += (ddx / dist) * wave * 0.6;
            sy += (ddy / dist) * wave * 0.6;
          }
        }

        // the boombox is emitted last, so one compare tells the whole prop apart.
        // Its drift was emitted before the marker, so the ground stays put and
        // only the radio hops out of it.
        if (i >= boomStart) {
          sy += boomLift;
        }

        if (sx < 0 || sx >= width) continue;
        if (sy < 0 || sy >= height) continue;

        if (star) {
          starSumX += sx;
          starSumY += sy;
          starHits++;
        } else if (m === MAT.FLOWER_CORE || m === MAT.FLOWER_PETAL) {
          // the core marks the flower's centre, which is what the halo, the tag
          // and the tap target are all placed from. Petals and core both stamp
          // their cell, so the frame can check afterwards how much of the bloom
          // survived the depth test.
          if (m === MAT.FLOWER_CORE) {
            flowerSumX += sx;
            flowerSumY += sy;
            flowerHits++;
          }
          flowerCellBuf[((sy / cellH) | 0) * cols + ((sx / cellW) | 0)] = 1;
        } else if (m === MAT.MAILBOX) {
          mailSumX += sx;
          mailSumY += sy;
          mailHits++;
          mailCellBuf[((sy / cellH) | 0) * cols + ((sx / cellW) | 0)] = 1;
        } else if (m === MAT.BEAR_FUR || m === MAT.BEAR_MUZZLE) {
          // no sums here: the model ships a bear anchor, so the halo uses the
          // real centre instead of an average of the fur
          bearCellBuf[((sy / cellH) | 0) * cols + ((sx / cellW) | 0)] = 1;
        }

        const cell = ((sy / cellH) | 0) * cols + ((sx / cellW) | 0);

        const nx0 = nrm[i3];
        const ny0 = nrm[i3 + 1];
        const nz0 = nrm[i3 + 2];
        const nx1 = nx0 * cosYaw + nz0 * sinYaw;
        const nz1 = nz0 * cosYaw - nx0 * sinYaw;
        const ny2 = ny0 * cosPitch - nz1 * sinPitch;
        const nz2 = ny0 * sinPitch + nz1 * cosPitch;

        const lambert = nx1 * LIGHT[0] + ny2 * LIGHT[1] + nz2 * LIGHT[2];
        const light = 0.5 + 0.5 * lambert;
        const depth = Math.min(
          1,
          Math.max(0, (z2 * invMaxRadius + 1) * 0.5),
        );
        // interior eats the light: the farther and more away-facing a surface
        // is, the deeper it sinks into shade, so a patch of the tree behind can
        // never read as bright as the branch it shows through
        const far = Math.pow(1 - depth, 1.4);
        const away = 0.45 + 0.55 * (1 - Math.max(0, nz2));
        const occl = Math.min(1, far * away);
        let value = Math.min(
          1,
          Math.max(
            0,
            (0.58 * light * 1.06 + 0.42 * depth) *
              tone[i] *
              1.26 *
              (1 - 0.85 * occl),
          ),
        );

        if (EMISSIVE[m]) {
          const ph = phase[i];
          if (BULB_MAT[m]) {
            // pisca-pisca: the wave runs along the string, so the bulbs light up
            // in sequence instead of all blinking at the same time
            const w = 0.5 + 0.5 * Math.sin(elapsed * 2.4 + ph * Math.PI * 2);
            const smooth = w * w * (3 - 2 * w);
            value *= 0.34 + 1.02 * smooth;
          } else if (m === MAT.STAR) {
            // the tap lights up the star only: everything else keeps its own
            // twinkle, so the tree never flashes as a whole
            value *= 0.95 + 0.2 * Math.sin(elapsed * 2.2);
            value += flash * 1.15;
          } else if (m === MAT.FLOWER_PETAL || m === MAT.FLOWER_CORE) {
            // the flower breathes on its own beat and flares when it is tapped.
            // The floor keeps the petals bright in their own shade, so the bloom
            // reads as the one lit thing on the snow.
            value = Math.max(value, 0.42) * (0.78 + 0.62 * flowerPulse);
            value += flowerFlash * 1.2;
          } else if (m === MAT.MAIL_PAPER) {
            // paper stays legible when the box turns away, and flashes when it
            // is tapped so the tap reads as "the letter moved"
            value = Math.max(value, 0.5) * (0.92 + 0.14 * Math.sin(elapsed * 2.2));
            value += mailFlash * 0.9;
          } else {
            value *= 0.9 + 0.18 * Math.sin(elapsed * 1.6 + ph * 6.283);
          }
          value = Math.min(1, Math.max(0, value));
        }

        // with the song off the radio is dark: display and level bars drop to a
        // dull glow instead of blinking like the bulbs on the tree
        if (!musicOn && i >= boomStart && BULB_MAT[m]) {
          value *= 0.34;
        }

        const cellZ = depthBuf[cell];
        if (z2 > cellZ + Z_TOL) {
          depthBuf[cell] = z2;
          count[cell] = 1;
          shade[cell] = value;
          matBuf[cell] = m;
          // the radio is emitted last, so one compare marks every one of its
          // surfaces that reached the front of a cell
          if (i >= boomStart) boomWinBuf[cell] = 1;
        } else if (z2 >= cellZ - Z_TOL) {
          count[cell]++;
          shade[cell] += value;
        }
      }

      // How much of each clickable thing actually survived the depth test. Both
      // are still projected when the spin carries them behind the crown, so
      // without this they kept a live tap target (and a halo) over an invisible
      // object. One sweep for both, since two full passes over the grid are
      // exactly the kind of per-frame cost a phone cannot pay.
      let mailTouched = 0;
      let mailPainted = 0;
      let flowerTouched = 0;
      let flowerPainted = 0;
      let bearTouched = 0;
      let bearPainted = 0;
      let boomWin = 0;
      for (let cell = 0; cell < totalCells; cell++) {
        const painted = count[cell] ? matBuf[cell] : -1;
        if (mailCellBuf[cell]) {
          mailTouched++;
          if (painted === MAT.MAILBOX) mailPainted++;
        }
        // the bloom gets a looser bar than the box: its petals are thin, so
        // their cells are shared with the snow or a gift even when the flower
        // is plainly the thing on top
        if (flowerCellBuf[cell]) {
          flowerTouched++;
          if (painted === MAT.FLOWER_PETAL || painted === MAT.FLOWER_CORE) {
            flowerPainted++;
          }
        }
        if (bearCellBuf[cell]) {
          bearTouched++;
          if (painted === MAT.BEAR_FUR || painted === MAT.BEAR_MUZZLE) {
            bearPainted++;
          }
        }
        if (boomWinBuf[cell]) boomWin++;
      }
      const mailSeen = mailTouched > 0 && mailPainted >= mailTouched * 0.34;
      const flowerSeen = flowerTouched > 0 && flowerPainted >= flowerTouched * 0.25;
      const bearSeen = bearTouched > 0 && bearPainted >= bearTouched * 0.3;
      // the radio needs no ratio: two cells of it on screen are enough for its
      // glow and its speakers to read as "it is there"
      const boomSeen = boomWin >= 2;

      // fill pinholes so the silhouette stays solid
      const neighbours = [0, 0, 0, 0];
      for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
          const cell = r * cols + c;
          if (count[cell]) continue;
          neighbours[0] = cell - cols;
          neighbours[1] = cell + cols;
          neighbours[2] = cell - 1;
          neighbours[3] = cell + 1;
          let filledNeighbours = 0;
          let sum = 0;
          let source = -1;
          let sourceDepth = -1e9;
          for (let k = 0; k < 4; k++) {
            const nb = neighbours[k];
            if (!count[nb]) continue;
            filledNeighbours++;
            sum += shade[nb] / count[nb];
            // copy the nearest neighbour's depth, otherwise the filled cell
            // sorts as if it were behind the surface it was punched out of
            if (depthBuf[nb] > sourceDepth) {
              sourceDepth = depthBuf[nb];
              source = nb;
            }
          }
          if (filledNeighbours >= 3) {
            count[cell] = 1;
            // a punched-out cell sits in the shade of whatever surrounds it, so
            // it must not read as a bright patch of its own
            shade[cell] = (sum / filledNeighbours) * 0.82;
            depthBuf[cell] = depthBuf[source];
            matBuf[cell] = matBuf[source];
          }
        }
      }

      counts.fill(0);

      for (let cell = 0; cell < totalCells; cell++) {
        const hits = count[cell];
        if (hits === 0) {
          cellKey[cell] = -1;
          continue;
        }
        const value = shade[cell] / hits;
        let level = Math.round(Math.pow(value, 0.9) * 8.999);
        if (level < 0) level = 0;
        else if (level > 8) level = 8;

        // the nearest point owns the cell, so its material is the one to draw
        const best = matBuf[cell];

        const dNorm = Math.min(
          0.999,
          Math.max(0, (depthBuf[cell] * invMaxRadius + 1) * 0.5),
        );
        const band = (dNorm * DEPTH_BANDS) | 0;
        const key = band * KEY_STRIDE + best * 9 + level;
        cellKey[cell] = key;
        counts[key]++;
      }

      // depth edges: a dark seam wherever a nearer surface starts, which is what
      // separates overlapping tiers and objects at this glyph resolution
      edgeBuf.fill(0);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = r * cols + c;
          if (!count[cell]) continue;
          // emissive parts keep their full brightness: a dark seam over a bulb or
          // the star outline just reads as dirt
          const cellMat = ((cellKey[cell] / 9) | 0) % MAT_COUNT;
          if (EMISSIVE[cellMat]) continue;
          const d = depthBuf[cell];
          if (c + 1 < cols) {
            const nb = cell + 1;
            if (!count[nb] || Math.abs(depthBuf[nb] - d) > EDGE_JUMP) {
              edgeBuf[cell] = 1;
              continue;
            }
          }
          if (r + 1 < rows) {
            const nb = cell + cols;
            if (!count[nb] || Math.abs(depthBuf[nb] - d) > EDGE_JUMP) {
              edgeBuf[cell] = 1;
            }
          }
        }
      }

      let acc = 0;
      for (let k = 0; k < KEY_COUNT; k++) {
        offsets[k] = acc;
        acc += counts[k];
      }
      offsets[KEY_COUNT] = acc;
      cursor.set(offsets.subarray(0, KEY_COUNT));

      for (let cell = 0; cell < totalCells; cell++) {
        const key = cellKey[cell];
        if (key < 0) continue;
        order[cursor[key]++] = cell;
      }

      ctx.font = `600 ${fontSize.toFixed(1)}px ${FONT}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";

      const drawKey = (target: CanvasRenderingContext2D, key: number) => {
        const start = offsets[key];
        const total = offsets[key + 1] - start;
        if (total === 0) return;
        const m = ((key / 9) | 0) % MAT_COUNT;
        const level = key % 9;
        const ramp = PALETTES[m][level];
        let variant = -1;
        for (let b = start; b < start + total; b++) {
          const cell = order[b];
          const c = cell % cols;
          const v = (cell * 5 + c * 3 + level) % VARIANTS;
          if (v !== variant) {
            variant = v;
            target.fillStyle = ramp[v];
          }
          target.fillText(RAMP[level], c * cellW, ((cell / cols) | 0) * cellH);
        }
      };

      bloomTick++;
      if (bctx) {
        // The bloom is a second full glyph pass over the same cells, purely for
        // a soft halo. A phone cannot afford it twice per frame, so there it is
        // redrawn less often while the layer keeps being composited.
        if (!narrow || bloomTick % 3 === 0) {
          bctx.setTransform(1, 0, 0, 1, 0, 0);
          bctx.clearRect(0, 0, bloomLayer.width, bloomLayer.height);
          bctx.setTransform(bloomScale, 0, 0, bloomScale, 0, 0);
          bctx.font = `600 ${fontSize.toFixed(1)}px ${FONT}`;
          bctx.textAlign = "left";
          bctx.textBaseline = "top";

          for (let band = 0; band < DEPTH_BANDS; band++) {
            for (let m = 0; m < MAT_COUNT; m++) {
              const minLevel = BLOOM_LEVEL[m];
              for (let level = minLevel; level < 9; level++) {
                drawKey(bctx, band * KEY_STRIDE + m * 9 + level);
              }
            }
          }
        }

        // one composite pass instead of two: the second, offset copy was by far
        // the most expensive draw of the frame and barely added anything
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.46;
        ctx.drawImage(bloomLayer, 0, 0, width, height);
        ctx.restore();
      }

      for (let key = 0; key < KEY_COUNT; key++) {
        drawKey(ctx, key);
      }

      // dark seams so tiers, ornaments and gifts stay readable
      ctx.fillStyle = OUTLINE_COLOR;
      ctx.font = `600 ${(fontSize * OUTLINE_SCALE).toFixed(1)}px ${FONT}`;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = r * cols + c;
          if (!edgeBuf[cell]) continue;
          const key = cellKey[cell];
          if (key < 0) continue;
          ctx.fillText(RAMP[key % 9], c * cellW, r * cellH);
        }
      }
      ctx.font = `600 ${fontSize.toFixed(1)}px ${FONT}`;

      if (starHits > 0) {
        const gx = starSumX / starHits;
        const gy = starSumY / starHits;
        const gr = scale * 0.3;
        starScreenX = gx;
        starScreenY = gy;
        starScreenR = gr;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        // the halo lives on the star and blooms outward when it is tapped
        const halo = gr * (1 + flash * 1.4);
        ctx.globalAlpha = 0.38 + flash * 0.45;
        ctx.drawImage(glowLayer, gx - halo, gy - halo, halo * 2, halo * 2);

        // beams pulling out of the star, only while the tap flash is alive.
        // One flat stroke colour and an alpha per ray: building a gradient for
        // every ray on every frame was the priciest part of the burst.
        if (flash > 0.02) {
          const rays = 10;
          ctx.lineCap = "round";
          ctx.strokeStyle = POP_COLOR;
          for (let i = 0; i < rays; i++) {
            const ang = (i / rays) * Math.PI * 2 + elapsed * 0.25;
            const len = gr * (1.1 + 3.0 * flash) * (i % 2 === 0 ? 1 : 0.6);
            ctx.globalAlpha = (i % 2 === 0 ? 0.42 : 0.22) * Math.min(1, flash);
            ctx.lineWidth = Math.max(1, gr * 0.06 * (0.4 + flash));
            ctx.beginPath();
            ctx.moveTo(gx + Math.cos(ang) * gr * 0.18, gy + Math.sin(ang) * gr * 0.18);
            ctx.lineTo(gx + Math.cos(ang) * len, gy + Math.sin(ang) * len);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(fogLayer, 0, 0, width, height);
      ctx.restore();

      // ---- the flower -------------------------------------------------------
      // Same rule as the mailbox: the bloom keeps its halo, its circling
      // sparkles, its motes and its tap target only while it is on screen. When
      // the spin carries it behind the crown, drawing a pink glow over the tree
      // pointed at something the visitor could not see or reach.
      if (flowerHits > 0 && flowerSeen) {
        const hx = flowerSumX / flowerHits;
        const hy = flowerSumY / flowerHits;
        // petal radius in pixels: everything around the bloom is sized from it
        const hr = scale * 0.145;
        flowerScreenX = hx;
        flowerScreenY = hy;
        flowerScreenR = hr;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const halo = hr * (2.4 + 1.2 * flowerPulse + flowerFlash * 2.6);
        ctx.globalAlpha = 0.26 + 0.22 * flowerPulse + flowerFlash * 0.4;
        ctx.drawImage(pinkGlow, hx - halo, hy - halo, halo * 2, halo * 2);

        // three sparkles circling the bloom so the eye keeps coming back
        ctx.font = `700 ${Math.max(9, Math.round(fontSize * 0.8))}px ${FONT}`;
        ctx.fillStyle = "#ffd0e6";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < 3; i++) {
          const ang = elapsed * 1.15 + (i / 3) * Math.PI * 2;
          ctx.globalAlpha = (0.35 + 0.5 * flowerPulse) * (i === 0 ? 1 : 0.7);
          ctx.fillText("*", hx + Math.cos(ang) * hr * 1.5, hy + Math.sin(ang) * hr * 1.1);
        }
        ctx.restore();
      } else {
        flowerScreenX = -1;
      }

      // ---- the bear ---------------------------------------------------------
      // Same rule as the other two clickable props: the warm halo, the sparkles
      // and the tap target only exist while the bear is actually drawn.
      if (bearSeen) {
        // the anchor the model exported, pushed through the very same camera
        // transform as the points, so the glow can never drift off the body
        const b = cloud.bear;
        const b1x = b.x * cosYaw + b.z * sinYaw;
        const b1z = b.z * cosYaw - b.x * sinYaw;
        const b2y = b.y * cosPitch - b1z * sinPitch;
        const b2z = b.y * sinPitch + b1z * cosPitch;
        const bPersp = FOCAL / (FOCAL - b2z * SPREAD);
        const bx0 = centerX + b1x * scale * bPersp;
        const by0 = centerY - b2y * scale * bPersp;
        const br = scale * 0.135;
        bearScreenX = bx0;
        bearScreenY = by0;
        bearScreenR = br;

        // dialled down to the mailbox's level on purpose: a steady light that
        // barely breathes, one ring, two sparkles. The bear does not bob any
        // more either, so it no longer outshouts the other props.
        const bearPulse = 0.5 + 0.5 * Math.sin(elapsed * 1.7);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const bearHalo = br * (2.2 + 0.12 * bearPulse + bearFlash * 2.2);
        ctx.globalAlpha = 0.21 + 0.04 * bearPulse + bearFlash * 0.3;
        ctx.drawImage(
          bearGlow,
          bx0 - bearHalo,
          by0 - bearHalo,
          bearHalo * 2,
          bearHalo * 2,
        );

        // one slow ring leaving it, honey instead of ice so the two clickable
        // props never read as the same object
        const ringPhase = (elapsed % 2.6) / 2.6;
        ctx.strokeStyle = "rgba(255, 216, 158, 1)";
        ctx.globalAlpha = (1 - ringPhase) * 0.24;
        ctx.lineWidth = Math.max(1, br * 0.07 * (1 - ringPhase * 0.7));
        ctx.beginPath();
        // on a phone the ring must not walk off past the edge of the screen
        ctx.arc(bx0, by0, br * (1.05 + ringPhase * (narrow ? 0.75 : 1.6)), 0, Math.PI * 2);
        ctx.stroke();

        // two quiet sparkles circling it
        ctx.font = `700 ${Math.max(9, Math.round(fontSize * 0.85))}px ${FONT}`;
        ctx.fillStyle = "#ffe0a8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < 2; i++) {
          const ang = elapsed * 1.4 + i * Math.PI;
          ctx.globalAlpha = 0.26 + 0.06 * bearPulse;
          ctx.fillText("+", bx0 + Math.cos(ang) * br * 1.7, by0 + Math.sin(ang) * br * 1.2);
        }
        ctx.restore();
      } else {
        bearScreenX = -1;
      }

      // ---- the mailbox ------------------------------------------------------
      // Cold halo so the letter is spotted: it is the smallest thing on the ring
      // and the part worth finding. Skipped when the crown covers the box: no
      // halo, no motes and no cursor over something the visitor cannot see.
      if (mailHits > 0 && mailSeen) {
        const mx = mailSumX / mailHits;
        // the box grew taller: bias the halo up a touch so it wraps the shell
        // instead of sitting under it
        const my = mailSumY / mailHits - scale * 0.03;
        const mr = scale * 0.2;
        mailScreenX = mx;
        mailScreenY = my;
        mailScreenR = mr;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const mailPulse = 0.5 + 0.5 * Math.sin(elapsed * 1.7);
        // steady light rather than a throb: the halo barely breathes so it reads
        // as a lit object, and only the tap flash and the ring ask for a click
        const halo = mr * (2.2 + 0.12 * mailPulse + mailFlash * 2.2);
        ctx.globalAlpha = 0.21 + 0.04 * mailPulse + mailFlash * 0.3;
        ctx.drawImage(mailGlow, mx - halo, my - halo, halo * 2, halo * 2);

        // a slow ring walking outward every couple of seconds. A pulsing halo
        // alone read as decoration; a ring that keeps leaving the box reads as
        // "this one is a button", which the flower's sparkles already solved.
        const ringPhase = (elapsed % 2.6) / 2.6;
        ctx.strokeStyle = "rgba(206, 232, 255, 1)";
        ctx.globalAlpha = (1 - ringPhase) * 0.24;
        ctx.lineWidth = Math.max(1, mr * 0.07 * (1 - ringPhase * 0.7));
        ctx.beginPath();
        // on a phone the box sits at the very edge of the screen, so a ring
        // that walks far outward leaves a stray arc hanging in the sky
        ctx.arc(mx, my, mr * (1.05 + ringPhase * (narrow ? 0.75 : 1.6)), 0, Math.PI * 2);
        ctx.stroke();

        // two cold sparkles circling it, so even a still frame has something
        // that points at the box
        ctx.font = `700 ${Math.max(9, Math.round(fontSize * 0.85))}px ${FONT}`;
        ctx.fillStyle = "#e8f6ff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < 2; i++) {
          const ang = elapsed * 1.4 + i * Math.PI;
          ctx.globalAlpha = 0.26 + 0.06 * mailPulse;
          ctx.fillText("+", mx + Math.cos(ang) * mr * 1.7, my + Math.sin(ang) * mr * 1.2);
        }
        ctx.restore();
      } else {
        mailScreenX = -1;
      }

      // ---- the boombox ------------------------------------------------------
      // No tap, no halo ring: it is scenery that answers the soundtrack. While
      // the song plays it hops and turns, and throws cyan specks out of both
      // speakers. The only light it keeps is a steady one on the display, so
      // nothing about it throbs.
      if (boomSeen) {
        const b = cloud.boom;
        const o1x = b.x * cosYaw + b.z * sinYaw;
        const o1z = b.z * cosYaw - b.x * sinYaw;
        const o2y = b.y * cosPitch - o1z * sinPitch;
        const o2z = b.y * sinPitch + o1z * cosPitch;
        const oPersp = FOCAL / (FOCAL - o2z * SPREAD);
        // the hop only lifts it; the turn happens around its own face, so the
        // anchor stays put horizontally
        const ox = centerX + o1x * scale * oPersp;
        const oy = centerY - o2y * scale * oPersp + boomLift;
        // half width of the casing in pixels: the speakers sit at roughly half
        // of it, so the glow and the specks follow the prop's own size
        const orr = scale * 0.18;

        // a steady display light, same trick as the mailbox: it never throbs,
        // so the only thing asking for attention is the hop and its particles
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const halo = orr * 1.9;
        ctx.globalAlpha = musicOn ? 0.19 : 0.1;
        ctx.drawImage(boomGlow, ox - halo, oy - halo, halo * 2, halo * 2);
        ctx.restore();

        if (musicOn) {
          boomScreenX = ox;
          boomScreenY = oy;
          boomScreenR = orr;
        } else {
          boomScreenX = -1;
        }
      } else {
        boomScreenX = -1;
      }

      drawFlakes(nearFlakes, dt, wind, true);

      // ---- ambient motes ---------------------------------------------------
      // one petal off the bloom, one scrap of paper off the mailbox, on
      // independent clocks so the two never puff in step
      if (flowerScreenX >= 0 && elapsed >= nextFlowerMote) {
        nextFlowerMote = elapsed + 0.9 + Math.random() * 0.8;
        const ang = Math.random() * Math.PI * 2;
        const spreadR = flowerScreenR * (0.5 + Math.random() * 0.9);
        spawnMote(
          flowerScreenX + Math.cos(ang) * spreadR,
          flowerScreenY + Math.sin(ang) * spreadR * 0.8,
          PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)],
          Math.random() < 0.45 ? "+" : "*",
          9 + Math.random() * 3,
          15 + Math.random() * 16,
        );
      }

      if (mailScreenX >= 0 && elapsed >= nextMailMote) {
        nextMailMote = elapsed + 1.5 + Math.random() * 1.1;
        spawnMote(
          mailScreenX + (Math.random() - 0.5) * mailScreenR * 1.7,
          mailScreenY + (Math.random() - 0.5) * mailScreenR * 0.9,
          MAIL_COLORS[Math.floor(Math.random() * MAIL_COLORS.length)],
          Math.random() < 0.5 ? "-" : "=",
          9 + Math.random() * 3,
          13 + Math.random() * 15,
        );
      }

      // warm specks drifting up off the fur, the same trick the bloom uses to
      // stay alive between taps - now on the mailbox's slow clock, since the
      // bear is meant to sit at the same level as the other props
      if (bearScreenX >= 0 && elapsed >= nextBearMote) {
        nextBearMote = elapsed + 1.4 + Math.random() * 0.9;
        spawnMote(
          bearScreenX + (Math.random() - 0.5) * bearScreenR * 1.9,
          bearScreenY + (Math.random() - 0.5) * bearScreenR * 1.1,
          BEAR_COLORS[Math.floor(Math.random() * BEAR_COLORS.length)],
          Math.random() < 0.5 ? "*" : "+",
          10 + Math.random() * 3,
          16 + Math.random() * 14,
        );
      }

      // sound made visible: cyan specks squeezed out of both speakers, on a
      // tighter clock than the other motes because a hop is what throws them
      if (boomScreenX >= 0 && elapsed >= nextBoomMote) {
        nextBoomMote = elapsed + 0.34 + Math.random() * 0.26;
        for (let s = -1; s <= 1; s += 2) {
          if (Math.random() < 0.25) continue;
          spawnMote(
            boomScreenX + s * boomScreenR * 0.52 + (Math.random() - 0.5) * boomScreenR * 0.35,
            boomScreenY + (Math.random() - 0.5) * boomScreenR * 0.45,
            BOOM_COLORS[Math.floor(Math.random() * BOOM_COLORS.length)],
            Math.random() < 0.5 ? "+" : "'",
            9 + Math.random() * 4,
            24 + Math.random() * 26,
          );
        }
      }

      // ---- fireworks ------------------------------------------------------
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // the first instant of a burst: a small warm ring at the impact point. It
      // stays local on purpose - a wide coloured wash lit up the whole sky and
      // read as the background changing colour for a moment.
      for (let i = pops.length - 1; i >= 0; i--) {
        const pop = pops[i];
        pop.age += dt;
        if (pop.age > pop.life) {
          pops.splice(i, 1);
          continue;
        }
        const q = pop.age / pop.life;
        const fade = 1 - q;
        const r = Math.max(2, Math.min(width, height) * 0.11 * Math.sqrt(q));
        const color = pop.color ?? POP_COLOR;

        ctx.strokeStyle = color;
        ctx.globalAlpha = fade * 0.5;
        ctx.lineWidth = Math.max(1, r * 0.16);
        ctx.beginPath();
        ctx.arc(pop.x, pop.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.globalAlpha = fade * 0.35;
        ctx.beginPath();
        ctx.arc(pop.x, pop.y, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }

      let sparkFont = "";
      let sparkColor = "";
      const damp = Math.exp(-1.15 * dt);

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age > s.life) {
          sparks.splice(i, 1);
          continue;
        }
        s.tx = s.x;
        s.ty = s.y;
        s.vx *= damp;
        s.vy = s.vy * damp + (s.gravity ?? 62) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const p = s.age / s.life;
        const fade = Math.max(0, 1 - p);
        // sparkles flicker as they burn out instead of just shrinking
        const flicker = p > 0.72 ? 0.4 + 0.6 * Math.abs(Math.sin(s.age * 42 + s.size)) : 1;
        const alpha = fade * flicker;

        if (s.color !== sparkColor) {
          sparkColor = s.color;
          ctx.fillStyle = s.color;
        }
        if (s.font !== sparkFont) {
          sparkFont = s.font;
          ctx.font = s.font;
        }

        // comet tail on half the particles: half the fillText, same read
        if (s.tail) {
          ctx.globalAlpha = alpha * 0.4;
          ctx.fillText(s.glyph, s.tx - s.vx * 0.03, s.ty - s.vy * 0.03);
        }

        ctx.globalAlpha = alpha;
        ctx.fillText(s.glyph, s.x, s.y);
      }

      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.restore();

      raf = requestAnimationFrame(frame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        prev = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ cursor: "grab", touchAction: "none" }}
    />
  );
};

export default AsciiTree;
