import * as THREE from "three";

// Everything is authored in display (sRGB) space on purpose: the pixel-art
// palette snapping happens at the very end of the pipeline.
THREE.ColorManagement.enabled = false;

export const PALETTE_HEX: string[] = [
  // deep night / violet sky (8)
  "#05061c",
  "#0a0d2c",
  "#111640",
  "#191f56",
  "#232a6e",
  "#323a8c",
  "#4749a5",
  "#6259bb",
  // snow + lavender (10)
  "#1f2547",
  "#2b3463",
  "#3b4878",
  "#4f5f96",
  "#6879b3",
  "#8496cd",
  "#a6b6e2",
  "#c8d5f2",
  "#e7eeff",
  "#ffffff",
  // greens (8)
  "#071c15",
  "#0c2c1e",
  "#113c26",
  "#17552f",
  "#1f7238",
  "#2b9345",
  "#3cb85a",
  "#8ae58a",
  // browns (3)
  "#3a1a0e",
  "#5c2e14",
  "#8a4a20",
  // reds (6)
  "#4a1020",
  "#6d1727",
  "#8f2030",
  "#b62c38",
  "#dc3f43",
  "#f2665a",
  // oranges / gold (6)
  "#a84f16",
  "#d47a22",
  "#f0a833",
  "#f7c94f",
  "#ffe89b",
  "#fff3bf",
  // pinks (4)
  "#5a1f57",
  "#8a2f7e",
  "#c04aa4",
  "#ff9fd8",
  // cyans (3)
  "#1d6b8f",
  "#33a5b8",
  "#86e3e0",
  // aurora accents: vivid greens, cyans, blues, violets and magentas (10)
  "#1ed67a",
  "#3dffa4",
  "#7bffd0",
  "#22c8ff",
  "#3d7dff",
  "#6a4dff",
  "#a24dff",
  "#e04dff",
  "#ff4fc8",
  "#ff8fb8",
];

export const PALETTE_SIZE = PALETTE_HEX.length;

export const PALETTE_VECTORS = PALETTE_HEX.map((hex) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
});

export const COLORS = {
  skyDeep: "#05061c",
  skyMid: "#191f56",
  skyHigh: "#2b3463",
  skyHorizon: "#323a8c",
  fog: "#2b3463",
  moonLight: "#a6b6e2",
  skyLight: "#4749a5",
  groundLight: "#1f2547",

  snowBright: "#e7eeff",
  snowMid: "#c8d5f2",
  snowShade: "#a6b6e2",
  snowDeep: "#8496cd",

  treeDark: "#0c2c1e",
  treeMid: "#17552f",
  treeLight: "#2b9345",
  treeBright: "#3cb85a",
  trunk: "#3a1a0e",
  trunkLight: "#5c2e14",

  gold: "#f7c94f",
  goldBright: "#ffe89b",
  warmWhite: "#fff3bf",
  orange: "#f0a833",
  red: "#b62c38",
  redBright: "#dc3f43",
  redDeep: "#6d1727",
  pink: "#c04aa4",
  pinkLight: "#ff9fd8",
  blue: "#4749a5",
  cyan: "#33a5b8",
  cyanLight: "#86e3e0",
  green: "#2b9345",
  greenLight: "#3cb85a",
} as const;

export const TREE_GREENS = [
  "#0c2c1e",
  "#113c26",
  "#17552f",
  "#1f7238",
  "#2b9345",
  "#3cb85a",
  "#8ae58a",
];

export const BULB_COLORS = [
  "#fff3bf",
  "#ffe89b",
  "#f7c94f",
  "#f2665a",
  "#dc3f43",
  "#ff9fd8",
  "#86e3e0",
  "#8ae58a",
  "#ffffff",
];
