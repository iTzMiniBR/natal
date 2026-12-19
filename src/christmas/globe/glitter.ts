import * as THREE from "three";
import { GLOBE_GEOMETRY } from "./globeModel";
import { makeRng } from "../utils";

export type Glitter = {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  shake: () => void;
  dispose: () => void;
};

// The inner snow pillow is an ellipsoid (see globeModel): radius 0.9, squashed
// to 0.16 of its height and lifted to 0.91. The sparkles rest on that curve, so
// the pile follows the mound instead of hovering over a flat floor.
const SNOW_CENTER_Y = 0.91;
const SNOW_RADIUS = 0.9;
const SNOW_Y_SCALE = 0.16;
const SNOW_TOP = SNOW_CENTER_Y + SNOW_RADIUS * SNOW_Y_SCALE;
// The visible pile never spreads to the very edge of the pillow.
const PILE_RADIUS = 0.82;
const REST_LIFT = 0.012;
const GRAVITY = 1.52;
const DRAG = 0.23;
const WALL_RADIUS = GLOBE_GEOMETRY.sphereRadius - 0.055;
const FUNNEL_TOP = SNOW_TOP + 0.86;
// The render grid is chunky, so the flecks get a small bump to stay readable
// once the pixel snap lands them on the coarse grid.
const SIZE_SCALE = 1.1;
// Flecks resting in front of the artwork plane are drawn in front of the
// picture; the rest are drawn behind it, so the pile wraps around the artwork
// instead of lying flat over it.
const ARTWORK_Z = GLOBE_GEOMETRY.artworkZ;
// How far the middle of the pile climbs against the base of the picture. It
// gives the flecks something to be cut by, which is what sells the depth.
const CENTER_DRIFT = 0.055;

const snowSurfaceY = (r: number) => {
  const c = Math.min(r, SNOW_RADIUS);
  return (
    SNOW_CENTER_Y +
    Math.sqrt(Math.max(0, SNOW_RADIUS * SNOW_RADIUS - c * c)) * SNOW_Y_SCALE
  );
};

const GLITTER_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aKind;
  varying vec3 vColor;
  varying float vKind;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vKind = aKind;
    gl_PointSize = aSize;
  }
`;

const GLITTER_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vKind;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float mask;
    if (vKind > 1.5) {
      float sx = step(abs(p.y), 0.38) * step(abs(p.x), 0.97);
      float sy = step(abs(p.x), 0.38) * step(abs(p.y), 0.97);
      float core = step(length(p), 0.52);
      mask = clamp(sx + sy + core, 0.0, 1.0);
    } else if (vKind > 0.5) {
      mask = step(length(p), 0.84);
    } else {
      mask = step(abs(p.x) + abs(p.y), 0.96);
    }

    // Hard-edged, fully opaque flecks: flat pixel-art colour, no glow.
    if (mask < 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

function createMaterial(inFront: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: GLITTER_VERTEX,
    fragmentShader: GLITTER_FRAGMENT,
    // Two layers over one simulation. The back layer is a hard cutout drawn in
    // the opaque pass right before the artwork, and it never writes depth, so
    // the picture always paints over it: those flecks really sit behind the
    // PNG. The front layer rides in the transparent pass after the artwork, so
    // it overlaps the picture instead.
    transparent: inFront,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
  });
}

export function createGlitter(): Glitter {
  const isMobile = typeof window !== "undefined" && window.innerWidth < 700;
  const count = isMobile ? 220 : 340;
  const rng = makeRng(918273);

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const rest = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const kinds = new Float32Array(count);
  const gravityScale = new Float32Array(count);
  const settled = new Uint8Array(count);

  // Every fleck gets its own festive hue, so shook-up glitter reads as a
  // scatter of coloured foil rather than one wash of gold. The palette is
  // pushed to saturated hues: no near-whites, so the pile stays vivid.
  const confetti = [
    "#ffe000",
    "#ffc000",
    "#ff8a00",
    "#ff3d00",
    "#ff0044",
    "#00e676",
    "#00b34a",
    "#00f5d4",
    "#00c8ff",
    "#3d8bff",
    "#b05cff",
    "#ff2fd6",
  ];
  const color = new THREE.Color();
  const behind: number[] = [];
  const inFront: number[] = [];

  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = 0.1 + Math.pow(rng.next(), 0.7) * 0.71;
    const rx = Math.cos(angle) * r;
    const rz = Math.sin(angle) * r * 0.9 + 0.035;
    const radial = Math.hypot(rx, rz);
    const mound = Math.max(0, 1 - radial / PILE_RADIUS);
    const ry =
      snowSurfaceY(radial) +
      REST_LIFT +
      mound * CENTER_DRIFT +
      rng.next() * 0.03;

    rest[i * 3] = rx;
    rest[i * 3 + 1] = ry;
    rest[i * 3 + 2] = rz;
    positions[i * 3] = rx;
    positions[i * 3 + 1] = ry;
    positions[i * 3 + 2] = rz;

    phases[i] = rng.range(0, Math.PI * 2);
    gravityScale[i] = rng.range(0.84, 1.12);

    const sparkle = rng.next();
    if (sparkle < 0.15) {
      kinds[i] = 2;
      sizes[i] = rng.range(2.9, 4.2) * SIZE_SCALE;
    } else if (sparkle < 0.42) {
      kinds[i] = 1;
      sizes[i] = rng.range(1.8, 2.8) * SIZE_SCALE;
    } else {
      kinds[i] = 0;
      sizes[i] = rng.range(1.05, 2.25) * SIZE_SCALE;
    }

    color.set(rng.pick(confetti));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    settled[i] = 1;

    (rz < ARTWORK_Z ? behind : inFront).push(i);
  }

  // Both layers share the same buffers, so the simulation runs once: only the
  // draw call and the render order differ.
  const positionAttr = new THREE.BufferAttribute(positions, 3);
  positionAttr.setUsage(THREE.DynamicDrawUsage);
  const colorAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const kindAttr = new THREE.BufferAttribute(kinds, 1);

  const createGeometry = (indices: number[]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positionAttr);
    geometry.setAttribute("aColor", colorAttr);
    geometry.setAttribute("aSize", sizeAttr);
    geometry.setAttribute("aKind", kindAttr);
    geometry.setIndex(indices);
    return geometry;
  };

  const backGeometry = createGeometry(behind);
  const frontGeometry = createGeometry(inFront);
  const backMaterial = createMaterial(false);
  const frontMaterial = createMaterial(true);

  const backPoints = new THREE.Points(backGeometry, backMaterial);
  backPoints.name = "globe-glitter-back";
  backPoints.frustumCulled = false;
  // Opaque pass, but after the mound and right before the artwork (order 2).
  backPoints.renderOrder = 1;

  const frontPoints = new THREE.Points(frontGeometry, frontMaterial);
  frontPoints.name = "globe-glitter-front";
  frontPoints.frustumCulled = false;
  frontPoints.renderOrder = 4;

  const group = new THREE.Group();
  group.name = "globe-glitter";
  group.add(backPoints);
  group.add(frontPoints);

  const shake = () => {
    for (let i = 0; i < count; i++) {
      settled[i] = 0;
      const angle = rng.range(0, Math.PI * 2);
      const outward = rng.range(0.25, 1.05);
      velocities[i * 3] = Math.cos(angle) * outward;
      velocities[i * 3 + 1] = rng.range(0.8, 1.95) * (0.85 + rng.next() * 0.3);
      velocities[i * 3 + 2] = Math.sin(angle) * outward * 0.8 + 0.11;
    }
  };

  const update = (dt: number, elapsed: number) => {
    const step = Math.min(Math.max(dt, 0), 0.033);
    if (step <= 0) return;

    const drag = Math.exp(-DRAG * step);
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const iy = ix + 1;
      const iz = ix + 2;
      const phase = phases[i];

      if (settled[i]) {
        // At rest: the pile breathes almost imperceptibly, never floating away.
        const breath = Math.sin(elapsed * 0.72 + phase) * 0.009;
        positions[ix] = rest[ix] + breath;
        positions[iy] = rest[iy] + Math.sin(elapsed * 0.58 + phase * 1.7) * 0.006;
        positions[iz] = rest[iz] + Math.cos(elapsed * 0.51 + phase) * 0.007;
        continue;
      }

      velocities[ix] += Math.sin(elapsed * 1.7 + phase * 2.1) * 0.05 * step;
      velocities[iz] += Math.cos(elapsed * 1.43 + phase * 1.4) * 0.045 * step;
      velocities[iy] -= GRAVITY * gravityScale[i] * step;
      velocities[ix] *= drag;
      velocities[iy] *= drag;
      velocities[iz] *= drag;

      positions[ix] += velocities[ix] * step;
      positions[iy] += velocities[iy] * step;
      positions[iz] += velocities[iz] * step;

      // A gentle funnel wall: at pillow height the sparkles are kept inside the
      // snow, and the limit widens as they rise, so nothing ever slips into the
      // narrow gap between the snow and the glass.
      if (positions[iy] < FUNNEL_TOP) {
        const limit = Math.min(
          WALL_RADIUS,
          PILE_RADIUS + Math.max(0, positions[iy] - SNOW_TOP) * 0.45,
        );
        const horizontal = Math.hypot(positions[ix], positions[iz]);
        if (horizontal > limit) {
          const s = limit / Math.max(horizontal, 0.0001);
          positions[ix] *= s;
          positions[iz] *= s;
          const nx = positions[ix] / limit;
          const nz = positions[iz] / limit;
          const vr = velocities[ix] * nx + velocities[iz] * nz;
          if (vr > 0) {
            velocities[ix] -= 1.24 * vr * nx;
            velocities[iz] -= 1.24 * vr * nz;
          }
        }
      }

      // Keep every sparkle inside the glass sphere.
      const dx = positions[ix];
      const dy = positions[iy] - GLOBE_GEOMETRY.sphereCenterY;
      const dz = positions[iz];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > WALL_RADIUS) {
        const inv = 1 / Math.max(dist, 0.0001);
        const nx = dx * inv;
        const ny = dy * inv;
        const nz = dz * inv;
        positions[ix] = nx * WALL_RADIUS;
        positions[iy] = GLOBE_GEOMETRY.sphereCenterY + ny * WALL_RADIUS;
        positions[iz] = nz * WALL_RADIUS;
        const vn =
          velocities[ix] * nx + velocities[iy] * ny + velocities[iz] * nz;
        if (vn > 0) {
          velocities[ix] -= 1.46 * vn * nx;
          velocities[iy] -= 1.46 * vn * ny;
          velocities[iz] -= 1.46 * vn * nz;
        }
        velocities[ix] *= 0.84;
        velocities[iy] *= 0.84;
        velocities[iz] *= 0.84;
      }

      // Collect on the curved snow pillow.
      const surface = snowSurfaceY(Math.hypot(positions[ix], positions[iz]));
      if (positions[iy] < surface) {
        positions[iy] = surface;
        if (velocities[iy] < 0) {
          velocities[iy] = -velocities[iy] * 0.16;
          if (velocities[iy] < 0.11) velocities[iy] = 0;
        }
        velocities[ix] *= 0.82;
        velocities[iz] *= 0.82;

        const speed2 =
          velocities[ix] * velocities[ix] +
          velocities[iy] * velocities[iy] +
          velocities[iz] * velocities[iz];
        if (speed2 < 0.0035) {
          settled[i] = 1;
          // Keep the landed spot: no visible snap back to the original pile
          // after a shake, just a couple of millimetres lifted off the snow.
          rest[ix] = positions[ix];
          rest[iy] = surface + REST_LIFT;
          rest[iz] = positions[iz];
          velocities[ix] = 0;
          velocities[iy] = 0;
          velocities[iz] = 0;
        }
      }
    }

    positionAttr.needsUpdate = true;
  };

  const dispose = () => {
    backGeometry.dispose();
    frontGeometry.dispose();
    backMaterial.dispose();
    frontMaterial.dispose();
  };

  return { group, update, shake, dispose };
}
