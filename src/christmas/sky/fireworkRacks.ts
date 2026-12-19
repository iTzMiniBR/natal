import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";
import { COLORS } from "../palette";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { colorize, finishGeometry, terrainHeight } from "../utils";

const RACK_POSITION = { x: -12.7, z: -62 };
const SIGN_WIRE_ANCHOR = new THREE.Vector3(-8.5, terrainHeight(-8.5, -22.8) + 0.32, -22.8);

// Deep crate paints from the diorama palette, with brighter trim colors.
const PAINT = {
  wine: "#6d1727",
  berry: "#8f2030",
  teal: "#1d6b8f",
  pine: "#1f7238",
  amber: "#a84f16",
  violet: "#6259bb",
  plum: "#5a1f57",
  navy: "#232a6e",
} as const;

const PENNANT_COLORS = [
  COLORS.redBright,
  COLORS.gold,
  COLORS.cyanLight,
  COLORS.greenLight,
  COLORS.pinkLight,
];

export function createFireworkRacks(shared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "fireworkRacks";
  const groundY = terrainHeight(RACK_POSITION.x, RACK_POSITION.z);
  group.position.set(RACK_POSITION.x, groundY, RACK_POSITION.z);

  const localGround = (lx: number, lz: number) =>
    terrainHeight(RACK_POSITION.x + lx, RACK_POSITION.z + lz) - groundY;

  const parts: THREE.BufferGeometry[] = [];
  const bulbParts: THREE.BufferGeometry[] = [];

  /** A decorated fireworks crate. Returns the local Y of its top surface. */
  const addCrate = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    baseColor: string,
    accentColor: string,
    stripeColor: string = COLORS.goldBright,
    yaw = 0,
    baseY?: number,
  ) => {
    const bottom = baseY ?? localGround(x, z);
    const y = bottom + h / 2;
    const add = (
      ox: number,
      oy: number,
      oz: number,
      bw: number,
      bh: number,
      bd: number,
      color: string,
    ) => {
      const geometry = new THREE.BoxGeometry(bw, bh, bd);
      geometry.translate(ox, oy, oz);
      if (yaw) geometry.rotateY(yaw);
      geometry.translate(x, y, z);
      colorize(geometry, color);
      parts.push(geometry);
    };

    // Painted wooden body with darker skid, lighter lid and corner bands.
    add(0, 0, 0, w, h, d, baseColor);
    add(0, -h / 2 + 0.05, 0, w + 0.08, 0.1, d + 0.08, COLORS.trunk);
    add(0, h / 2 - 0.055, 0, w + 0.06, 0.11, d + 0.06, COLORS.trunkLight);
    add(-w / 2 + 0.045, 0, 0, 0.09, h + 0.02, d + 0.03, stripeColor);
    add(w / 2 - 0.045, 0, 0, 0.09, h + 0.02, d + 0.03, stripeColor);

    // Bright front label panel and a little diamond badge.
    add(-w * 0.09, h * 0.04, d / 2 + 0.02, w * 0.5, h * 0.4, 0.045, accentColor);
    add(w * 0.32, 0, d / 2 + 0.016, w * 0.11, h * 0.86, 0.035, stripeColor);
    add(w * 0.32, 0.0, 0, w * 0.11, h * 0.86, d + 0.035, stripeColor);
    const badge = new THREE.BoxGeometry(0.17, 0.17, 0.04);
    badge.rotateZ(Math.PI / 4);
    badge.translate(-w * 0.09, h * 0.04, d / 2 + 0.045);
    if (yaw) badge.rotateY(yaw);
    badge.translate(x, y, z);
    colorize(badge, COLORS.goldBright);
    parts.push(badge);

    return bottom + h;
  };

  const addRocket = (
    x: number,
    z: number,
    height: number,
    color: string,
    baseY?: number,
  ) => {
    const bottom = baseY ?? localGround(x, z);
    const radius = 0.1;
    const body = new THREE.CylinderGeometry(radius, radius * 1.06, height, 6);
    body.translate(x, bottom + height / 2, z);
    colorize(body, color);
    parts.push(body);

    const band = new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, height * 0.14, 6);
    band.translate(x, bottom + height * 0.7, z);
    colorize(band, COLORS.warmWhite);
    parts.push(band);

    const tip = new THREE.ConeGeometry(radius * 1.25, radius * 2.7, 6);
    tip.translate(x, bottom + height + radius * 1.35, z);
    colorize(tip, COLORS.goldBright);
    parts.push(tip);
  };

  /** A tight bundle of upright fireworks tubes tied with a red cord. */
  const addBundle = (
    x: number,
    z: number,
    rockets: Array<[number, number, number, string]>,
    baseY?: number,
    cord = true,
  ) => {
    const ground = baseY ?? localGround(x, z);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxH = 0;
    for (const [ox, oz, height, color] of rockets) {
      addRocket(x + ox, z + oz, height, color, baseY === undefined ? undefined : ground);
      minX = Math.min(minX, ox);
      maxX = Math.max(maxX, ox);
      minZ = Math.min(minZ, oz);
      maxZ = Math.max(maxZ, oz);
      maxH = Math.max(maxH, height);
    }
    if (!cord) return;
    // Two red cord loops around the bundle sell the "tied fireworks" look.
    for (const [ringY, radiusX, radiusZ] of [
      [0.42, (maxX - minX) / 2 + 0.16, (maxZ - minZ) / 2 + 0.16],
      [Math.min(maxH * 0.58, 0.92), (maxX - minX) / 2 + 0.16, (maxZ - minZ) / 2 + 0.16],
    ]) {
      const ring = new THREE.TorusGeometry(1, 0.035, 4, 14);
      ring.scale(radiusX, radiusZ, 1);
      ring.rotateX(Math.PI / 2);
      ring.translate(x + (minX + maxX) / 2, ground + ringY, z + (minZ + maxZ) / 2);
      colorize(ring, COLORS.redBright);
      parts.push(ring);
    }
  };

  // Main launch crate (rockets lift from its top center).
  addCrate(
    0,
    0,
    1.45,
    0.62,
    1.0,
    COLORS.trunk,
    COLORS.redBright,
    COLORS.goldBright,
  );
  // Extra decorative tubes strapped low to the main crate corners.
  addRocket(-0.84, 0.42, 0.72, COLORS.cyanLight, localGround(-0.84, 0.42));
  addRocket(0.84, 0.42, 0.72, COLORS.gold, localGround(0.84, 0.42));

  // Back row: tall colorful crates forming a backdrop wall.
  const leftTallTop = addCrate(
    -2.5,
    -1.2,
    1.6,
    0.88,
    1.02,
    PAINT.wine,
    COLORS.redBright,
    COLORS.goldBright,
    0.1,
  );
  addCrate(
    -2.62,
    -1.22,
    0.98,
    0.48,
    0.74,
    PAINT.amber,
    COLORS.goldBright,
    COLORS.redBright,
    -0.07,
    leftTallTop,
  );

  const centerTallTop = addCrate(
    0.05,
    -1.6,
    1.5,
    1.06,
    1.02,
    PAINT.violet,
    COLORS.gold,
    COLORS.pinkLight,
    -0.05,
  );

  const rightTallTop = addCrate(
    2.45,
    -1.15,
    1.62,
    0.8,
    1.05,
    PAINT.teal,
    COLORS.cyanLight,
    COLORS.pinkLight,
    -0.13,
  );
  addCrate(
    2.66,
    -1.18,
    0.82,
    0.42,
    0.64,
    PAINT.berry,
    COLORS.pinkLight,
    COLORS.goldBright,
    0.08,
    rightTallTop,
  );

  // Middle row flanking the launch crate.
  addCrate(
    -1.72,
    0.72,
    0.92,
    0.62,
    0.82,
    PAINT.amber,
    COLORS.gold,
    COLORS.redBright,
    0.17,
  );
  addCrate(
    1.72,
    0.78,
    0.98,
    0.66,
    0.84,
    PAINT.pine,
    COLORS.greenLight,
    COLORS.goldBright,
    -0.16,
  );

  // Front/outer row, smaller boxes spilling out toward the snow.
  addCrate(
    -3.85,
    0.62,
    1.12,
    0.72,
    0.9,
    PAINT.plum,
    COLORS.pinkLight,
    COLORS.cyanLight,
    0.28,
  );
  addCrate(
    3.85,
    0.4,
    1.16,
    0.68,
    0.92,
    PAINT.berry,
    COLORS.goldBright,
    COLORS.redBright,
    -0.24,
  );
  addCrate(
    -3.25,
    1.86,
    0.76,
    0.46,
    0.64,
    PAINT.navy,
    COLORS.cyanLight,
    COLORS.goldBright,
    0.38,
  );
  addCrate(
    3.35,
    1.76,
    0.8,
    0.5,
    0.66,
    PAINT.amber,
    COLORS.goldBright,
    COLORS.cyanLight,
    -0.34,
  );
  addCrate(
    -1.45,
    1.7,
    0.72,
    0.4,
    0.6,
    PAINT.wine,
    COLORS.redBright,
    COLORS.warmWhite,
    0.14,
  );

  // Standing fireworks: tall tied bundles tucked between the crates.
  addBundle(-3.98, -0.55, [
    [-0.2, 0.02, 1.75, COLORS.redBright],
    [0.0, 0.14, 2.05, COLORS.gold],
    [0.21, 0.0, 1.62, COLORS.cyanLight],
    [-0.09, -0.18, 1.9, COLORS.pinkLight],
    [0.12, -0.17, 1.48, COLORS.greenLight],
  ]);
  addBundle(3.98, -0.62, [
    [-0.18, 0.0, 1.58, COLORS.cyanLight],
    [0.04, 0.12, 1.86, COLORS.pinkLight],
    [0.22, -0.02, 1.5, COLORS.redBright],
    [-0.02, -0.2, 1.72, COLORS.gold],
  ]);

  // Small bundles perched on the stacked crates.
  addBundle(
    -2.62,
    -1.22,
    [
      [-0.24, 0.04, 1.14, COLORS.cyanLight],
      [0.0, -0.08, 1.32, COLORS.redBright],
      [0.24, 0.03, 1.02, COLORS.gold],
    ],
    leftTallTop + 0.48,
  );
  addBundle(
    0.05,
    -1.6,
    [
      [-0.3, 0.0, 1.2, COLORS.pinkLight],
      [0.0, 0.05, 1.42, COLORS.gold],
      [0.3, -0.02, 1.06, COLORS.cyanLight],
    ],
    centerTallTop,
  );

  // Bunting frame: two wooden poles and a sagging string of pennants.
  const poleX = 5.75;
  const poleZ = -1.4;
  const poleHeight = 4.5;
  const poleTops: Array<{ x: number; y: number }> = [];
  for (const side of [-1, 1]) {
    const px = side * poleX;
    const gy = localGround(px, poleZ);
    const pole = new THREE.CylinderGeometry(0.065, 0.09, poleHeight, 6);
    pole.translate(px, gy + poleHeight / 2, poleZ);
    colorize(pole, COLORS.trunkLight);
    parts.push(pole);

    const finial = new THREE.SphereGeometry(0.16, 7, 5);
    finial.translate(px, gy + poleHeight + 0.08, poleZ);
    colorize(finial, COLORS.goldBright);
    parts.push(finial);

    // Red ribbon wrap just below the finial.
    const wrap = new THREE.CylinderGeometry(0.1, 0.1, 0.2, 6);
    wrap.translate(px, gy + poleHeight - 0.18, poleZ);
    colorize(wrap, COLORS.redBright);
    parts.push(wrap);

    poleTops.push({ x: px, y: gy + poleHeight - 0.2 });
  }
  const leftTop = new THREE.Vector3(-poleX, poleTops[0].y, poleZ);
  const rightTop = new THREE.Vector3(poleX, poleTops[1].y, poleZ);
  const sagY = Math.min(leftTop.y, rightTop.y) - 0.65;
  const stringCurve = new THREE.QuadraticBezierCurve3(
    leftTop,
    new THREE.Vector3(0, sagY * 2 - (leftTop.y + rightTop.y) / 2, poleZ),
    rightTop,
  );
  const stringGeo = new THREE.TubeGeometry(stringCurve, 28, 0.028, 4, false);
  colorize(stringGeo, "#10121e");
  parts.push(stringGeo);

  const pennantCount = 15;
  for (let i = 0; i < pennantCount; i++) {
    const t = (i + 0.7) / (pennantCount + 0.4);
    const point = stringCurve.getPoint(t);
    const pennant = new THREE.BoxGeometry(0.3, 0.42, 0.05);
    pennant.rotateZ(Math.PI / 4);
    pennant.translate(point.x, point.y - 0.26, point.z + 0.02);
    colorize(pennant, PENNANT_COLORS[i % PENNANT_COLORS.length]);
    parts.push(pennant);
  }

  // Tiny warm bulbs tucked between every pennant on the string.
  const bulbCount = 16;
  for (let i = 0; i < bulbCount; i++) {
    const t = (i + 0.45) / (bulbCount + 0.1);
    const point = stringCurve.getPoint(t);
    const bulb = new THREE.SphereGeometry(0.062, 5, 4);
    bulb.translate(point.x, point.y - 0.055, point.z + 0.035);
    colorize(bulb, i % 3 === 0 ? COLORS.warmWhite : COLORS.goldBright);
    bulbParts.push(bulb);
  }

  const crateMaterial = createDioramaMaterial(shared);
  group.add(new THREE.Mesh(finishGeometry(parts), crateMaterial));

  const bulbMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    fog: false,
  });
  group.add(new THREE.Mesh(finishGeometry(bulbParts), bulbMaterial));

  const rackWorld = new THREE.Vector3(RACK_POSITION.x, groundY, RACK_POSITION.z);
  const wireStart = SIGN_WIRE_ANCHOR.clone();
  const wireEnd = rackWorld.clone().add(new THREE.Vector3(0, 0.36, 0));
  const wireCurve = new THREE.CatmullRomCurve3([
    wireStart,
    new THREE.Vector3(-11.8, terrainHeight(-11.8, -29) + 0.12, -29),
    new THREE.Vector3(-9.1, terrainHeight(-9.1, -35) + 0.12, -35),
    new THREE.Vector3(-12.1, terrainHeight(-12.1, -41) + 0.12, -41),
    new THREE.Vector3(-9.5, terrainHeight(-9.5, -47) + 0.12, -47),
    new THREE.Vector3(-12.3, terrainHeight(-12.3, -53) + 0.12, -53),
    new THREE.Vector3(-10.2, terrainHeight(-10.2, -58) + 0.12, -58),
    wireEnd,
  ]);
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 16, 0.035, 5, false),
    createDioramaMaterial(shared, { emissive: 0.05, noFog: true }),
  );
  colorize(wire.geometry, "#10121e");
  const launchOrigin = rackWorld.add(new THREE.Vector3(0, 1.05, 0));
  return { group, wire, launchOrigin };
}
