import * as THREE from "three";
import { COLORS } from "../palette";
import type { SharedUniforms } from "../shaders/common";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { colorize, finishGeometry, terrainHeight } from "../utils";

/**
 * Three wire-and-bulb reindeer glowing on the empty snow shelf beside the
 * frozen lake (never on the ice itself). The silhouettes face the telescope
 * camera so their outline reads like the lit yard ornaments.
 */

type DeerSpec = {
  x: number;
  z: number;
  scale: number;
  phase: number;
  mirrored?: boolean;
};

// Planted deeper in the open snow shelf left of the frozen lake, shifted well
// right of the wild pines and clear of the lake ellipse (center -8.5,-16.5)
// and the dancing skeleton at (-24,-16.2).
const REINDEER_SPECS: DeerSpec[] = [
  { x: -17.2, z: -18.8, scale: 0.96, phase: 0.2 },
  { x: -17.9, z: -16.5, scale: 0.64, phase: 1.9, mirrored: true },
  { x: -15.0, z: -19.3, scale: 0.58, phase: 3.4 },
];

const LINE_RADIUS = 0.027;
const BULB_RADIUS = 0.052;
const BULB_GLOW_RADIUS = 0.115;

function makeGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255, 243, 191, 0.95)");
    gradient.addColorStop(0.28, "rgba(255, 232, 155, 0.55)");
    gradient.addColorStop(0.62, "rgba(247, 201, 79, 0.16)");
    gradient.addColorStop(1, "rgba(240, 168, 51, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function addTube(
  parts: THREE.BufferGeometry[],
  points: Array<[number, number]>,
  radius = LINE_RADIUS,
) {
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    "catmullrom",
    0.34,
  );
  const segments = Math.max(4, Math.ceil(curve.getLength() * 8));
  parts.push(new THREE.TubeGeometry(curve, segments, radius, 4, false));
}

function addSnowflake(
  parts: THREE.BufferGeometry[],
  cx: number,
  cy: number,
  radius: number,
) {
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI;
    const dx = Math.cos(angle) * radius;
    const dy = Math.sin(angle) * radius;
    addTube(parts, [
      [cx - dx, cy - dy],
      [cx + dx, cy + dy],
    ], 0.015);
  }
}

function buildReindeerGeometries() {
  const lines: THREE.BufferGeometry[] = [];
  const bulbs: THREE.BufferGeometry[] = [];
  const bulbGlows: THREE.BufferGeometry[] = [];

  // Back, rump, belly and chest.
  addTube(lines, [
    [-0.62, 2.0],
    [-0.34, 1.93],
    [0.04, 1.82],
    [0.5, 1.84],
    [0.94, 1.63],
  ]);
  addTube(lines, [
    [0.94, 1.63],
    [1.1, 1.45],
    [0.97, 1.25],
    [0.62, 1.17],
    [0.18, 1.18],
    [-0.28, 1.2],
    [-0.68, 1.32],
  ]);
  addTube(lines, [
    [-0.68, 1.32],
    [-0.75, 1.62],
    [-0.62, 2.0],
  ]);

  // Tail.
  addTube(lines, [
    [0.95, 1.64],
    [1.09, 1.84],
    [0.98, 1.98],
  ]);

  // Neck and head: long muzzle facing left.
  addTube(lines, [
    [-0.68, 1.5],
    [-0.86, 1.9],
    [-1.1, 2.26],
    [-1.36, 2.38],
    [-1.58, 2.3],
    [-1.85, 2.39],
  ]);
  addTube(lines, [
    [-1.85, 2.39],
    [-1.87, 2.5],
    [-1.57, 2.52],
    [-1.33, 2.63],
    [-1.18, 2.61],
    [-0.99, 2.36],
    [-0.78, 2.06],
    [-0.62, 2.0],
  ]);

  // Ear.
  addTube(lines, [
    [-1.16, 2.59],
    [-1.08, 2.83],
    [-0.91, 2.93],
    [-1.01, 2.68],
    [-1.14, 2.56],
  ]);

  // Antlers: main beam with three tines, plus a second branching beam.
  addTube(lines, [
    [-1.23, 2.72],
    [-1.31, 2.94],
    [-1.44, 3.18],
    [-1.38, 3.42],
    [-1.19, 3.62],
  ]);
  addTube(lines, [
    [-1.35, 3.02],
    [-1.58, 3.12],
    [-1.72, 3.3],
  ]);
  addTube(lines, [
    [-1.43, 3.23],
    [-1.66, 3.42],
    [-1.7, 3.56],
  ]);
  addTube(lines, [
    [-1.36, 3.42],
    [-1.12, 3.55],
    [-0.98, 3.76],
  ]);
  addTube(lines, [
    [-1.32, 2.94],
    [-1.07, 3.08],
    [-0.82, 3.19],
    [-0.58, 3.24],
  ]);
  addTube(lines, [
    [-0.94, 3.13],
    [-0.8, 3.37],
    [-0.73, 3.52],
  ]);
  addTube(lines, [
    [-0.71, 3.22],
    [-0.55, 3.4],
    [-0.51, 3.54],
  ]);

  // Four outlined legs: paired contours, bent knees/hocks and shaped hooves.
  const addLegOutline = (
    frontEdge: Array<[number, number]>,
    backEdge: Array<[number, number]>,
    hoof: Array<[number, number]>,
  ) => {
    addTube(lines, frontEdge);
    addTube(lines, backEdge);
    addTube(lines, hoof);
  };

  // Front near leg: slim, nearly straight, ending in a small hoof.
  addLegOutline(
    [
      [-0.6, 1.29],
      [-0.61, 1.04],
      [-0.58, 0.82],
      [-0.58, 0.5],
      [-0.61, 0.2],
      [-0.75, 0.055],
    ],
    [
      [-0.51, 1.29],
      [-0.51, 1.04],
      [-0.52, 0.82],
      [-0.52, 0.5],
      [-0.55, 0.2],
      [-0.64, 0.035],
    ],
    [
      [-0.76, 0.07],
      [-0.68, 0.03],
      [-0.62, 0.045],
    ],
  );
  // Front far leg.
  addLegOutline(
    [
      [-0.37, 1.27],
      [-0.37, 1.02],
      [-0.36, 0.8],
      [-0.36, 0.5],
      [-0.38, 0.2],
      [-0.5, 0.05],
    ],
    [
      [-0.28, 1.27],
      [-0.27, 1.02],
      [-0.3, 0.8],
      [-0.29, 0.5],
      [-0.31, 0.2],
      [-0.4, 0.035],
    ],
    [
      [-0.51, 0.065],
      [-0.43, 0.03],
      [-0.39, 0.045],
    ],
  );
  // Hind near leg with a narrow, natural hock.
  addLegOutline(
    [
      [0.43, 1.3],
      [0.52, 1.04],
      [0.5, 0.86],
      [0.51, 0.55],
      [0.47, 0.25],
      [0.37, 0.07],
    ],
    [
      [0.53, 1.3],
      [0.6, 1.04],
      [0.58, 0.86],
      [0.585, 0.55],
      [0.55, 0.24],
      [0.47, 0.05],
    ],
    [
      [0.36, 0.08],
      [0.44, 0.035],
      [0.49, 0.05],
    ],
  );
  // Hind far leg.
  addLegOutline(
    [
      [0.69, 1.28],
      [0.78, 1.03],
      [0.75, 0.84],
      [0.77, 0.55],
      [0.74, 0.25],
      [0.65, 0.07],
    ],
    [
      [0.79, 1.28],
      [0.86, 1.03],
      [0.83, 0.84],
      [0.84, 0.55],
      [0.8, 0.24],
      [0.74, 0.05],
    ],
    [
      [0.64, 0.08],
      [0.72, 0.035],
      [0.77, 0.05],
    ],
  );

  // Lacy snowflakes nested inside the body.
  addSnowflake(lines, 0.58, 1.5, 0.19);
  addSnowflake(lines, 0.16, 1.55, 0.22);
  addSnowflake(lines, -0.28, 1.54, 0.19);

  // Sparse warm bulbs: just enough to trace the silhouette without clutter.
  const bulbSpots: Array<[number, number]> = [
    // Head, muzzle and neck.
    [-1.86, 2.45],
    [-1.58, 2.3],
    [-1.3, 2.66],
    [-1.18, 2.61],
    [-0.86, 2.12],
    [-0.9, 1.72],
    [-0.68, 1.5],
    // First antler beam and tine tips.
    [-1.23, 2.72],
    [-1.35, 3.02],
    [-1.44, 3.18],
    [-1.38, 3.42],
    [-1.19, 3.62],
    [-1.72, 3.3],
    [-1.7, 3.56],
    [-0.98, 3.76],
    // Second antler beam and tine tips.
    [-0.94, 3.14],
    [-0.7, 3.22],
    [-0.58, 3.24],
    [-0.73, 3.52],
    [-0.51, 3.54],
    // Back, rump, tail, belly and chest.
    [-0.48, 1.97],
    [-0.15, 1.88],
    [0.27, 1.82],
    [0.5, 1.84],
    [0.72, 1.74],
    [0.94, 1.63],
    [1.03, 1.92],
    [1.1, 1.45],
    [0.97, 1.25],
    [0.8, 1.22],
    [0.4, 1.17],
    [-0.05, 1.18],
    [-0.5, 1.25],
    [-0.68, 1.32],
    // One bulb at the center of each snowflake.
    [0.6, 1.55],
    [0.16, 1.57],
    [-0.28, 1.56],
    // A single bulb near each leg joint.
    [-0.58, 0.82],
    [-0.36, 0.8],
    [0.52, 1.04],
    [0.78, 1.03],
  ];
  for (const [x, y] of bulbSpots) {
    const bulb = new THREE.SphereGeometry(BULB_RADIUS, 5, 4);
    bulb.translate(x, y, 0);
    bulbs.push(bulb);

    const glow = new THREE.SphereGeometry(BULB_GLOW_RADIUS, 6, 4);
    glow.translate(x, y, 0);
    bulbGlows.push(glow);
  }

  // Red ribbon bow tied at the neck only.
  const bows: THREE.BufferGeometry[] = [];
  const addBow = (x: number, y: number, tilt: number) => {
    for (const side of [-1, 1]) {
      const lobe = new THREE.BoxGeometry(0.27, 0.15, 0.075);
      lobe.translate(side * 0.15, 0, 0);
      lobe.rotateZ(tilt + side * 0.28);
      lobe.translate(x, y, 0);
      colorize(lobe, COLORS.redBright);
      bows.push(lobe);

      const tail = new THREE.BoxGeometry(0.065, 0.25, 0.065);
      tail.rotateZ(tilt - side * 0.24);
      tail.translate(x + side * 0.08, y - 0.17, 0);
      colorize(tail, COLORS.red);
      bows.push(tail);
    }
    const knot = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    knot.translate(x, y, 0);
    colorize(knot, COLORS.redDeep);
    bows.push(knot);
  };
  addBow(-0.89, 2.1, 0.1);

  // Compress only the leg span and bring the body down with it, so the legs
  // read shorter without thinning the torso, head or antlers.
  const LEG_SPLIT_Y = 1.15;
  const LEG_HEIGHT_SCALE = 0.82;
  const bodyDrop = LEG_SPLIT_Y * (1 - LEG_HEIGHT_SCALE);
  const shortenLegs = (geometry: THREE.BufferGeometry) => {
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      position.setY(
        i,
        y <= LEG_SPLIT_Y ? y * LEG_HEIGHT_SCALE : y - bodyDrop,
      );
    }
    position.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  };

  return {
    lines: shortenLegs(finishGeometry(lines)),
    bulbs: shortenLegs(finishGeometry(bulbs)),
    bulbGlows: shortenLegs(finishGeometry(bulbGlows)),
    bows: shortenLegs(finishGeometry(bows)),
  };
}

export type ReindeerLightsHandle = {
  group: THREE.Group;
  update: (elapsed: number) => void;
};

export function createReindeerLights(
  shared: SharedUniforms,
  cameraPosition: THREE.Vector3,
): ReindeerLightsHandle {
  const group = new THREE.Group();
  group.name = "reindeerLights";

  const geometries = buildReindeerGeometries();
  const lineMaterial = new THREE.MeshBasicMaterial({
    color: "#2b3463",
    toneMapped: false,
    fog: false,
  });
  const bulbMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.gold,
    toneMapped: false,
    fog: false,
  });
  const bulbGlowMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.goldBright,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
    fog: false,
  });
  const bowMaterial = createDioramaMaterial(shared, { emissive: 0.45, noFog: true });
  const glowTexture = makeGlowTexture();
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture,
    color: COLORS.gold,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });

  const halos: THREE.Sprite[] = [];
  const phases: number[] = [];

  for (const spec of REINDEER_SPECS) {
    const baseY = terrainHeight(spec.x, spec.z);

    const deer = new THREE.Group();
    deer.name = "litReindeer";
    deer.position.set(spec.x, baseY, spec.z);
    deer.scale.set(
      spec.mirrored ? -spec.scale : spec.scale,
      spec.scale,
      spec.scale,
    );
    deer.lookAt(cameraPosition.x, baseY, cameraPosition.z);

    const bulbGlow = new THREE.Mesh(geometries.bulbGlows, bulbGlowMaterial);
    bulbGlow.renderOrder = 2;

    deer.add(
      new THREE.Mesh(geometries.lines, lineMaterial),
      new THREE.Mesh(geometries.bulbs, bulbMaterial),
      bulbGlow,
      new THREE.Mesh(geometries.bows, bowMaterial),
    );
    group.add(deer);

    const haloMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: COLORS.gold,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(spec.x, baseY + 1.5 * spec.scale, spec.z);
    halo.scale.set(4.4 * spec.scale, 3.6 * spec.scale, 1);
    halo.renderOrder = 2;
    group.add(halo);
    halos.push(halo);
    phases.push(spec.phase);

    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4 * spec.scale, 2.3 * spec.scale),
      poolMaterial,
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(spec.x, baseY + 0.07, spec.z);
    pool.renderOrder = 1;
    group.add(pool);
  }

  const update = (elapsed: number) => {
    bulbGlowMaterial.opacity = 0.44 + 0.14 * (0.5 + 0.5 * Math.sin(elapsed * 1.6));
    for (let i = 0; i < halos.length; i++) {
      const halo = halos[i];
      halo.material.opacity = 0.14 + 0.045 * (0.5 + 0.5 * Math.sin(elapsed * 1.35 + phases[i]));
    }
  };

  return { group, update };
}
