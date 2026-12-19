import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed: number) {
  const next = mulberry32(seed);
  return {
    next,
    range: (a: number, b: number) => a + (b - a) * next(),
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length) % arr.length],
  };
}

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbm(x: number, y: number, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

/** Flat snowy plain: nearly flat around the tree, gentle dunes further out. */
export function terrainHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  const flat = smoothstep(3.2, 16, r);
  const dunes = (fbm(x * 0.055, z * 0.055, 3) - 0.5) * 1.9;
  const detail = (fbm(x * 0.17, z * 0.17, 2) - 0.5) * 0.5;
  const far = smoothstep(26, 95, r) * (fbm(x * 0.02 + 9, z * 0.02 + 4, 2) - 0.3) * 1.6;
  return flat * (dunes + detail) + far;
}

export function colorize(geo: THREE.BufferGeometry, hex: string, jitter = 0, rng?: () => number) {
  const c = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const f = jitter > 0 && rng ? 1 + (rng() - 0.5) * jitter : 1;
    arr[i * 3] = clamp01(c.r * f);
    arr[i * 3 + 1] = clamp01(c.g * f);
    arr[i * 3 + 2] = clamp01(c.b * f);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
  return geo;
}

/**
 * Merge parts, drop uvs, flat-shade (per-face normals) for the low-poly look.
 * Every part is converted to non-indexed first so indexed primitives (boxes,
 * torus, spheres) can be mixed freely with non-indexed ones (icosahedrons).
 */
export function finishGeometry(parts: THREE.BufferGeometry[]) {
  const flatParts = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute("uv");
    g.deleteAttribute("uv1");
    g.deleteAttribute("uv2");
    return g;
  });
  const merged = mergeGeometries(flatParts, false);
  if (!merged) throw new Error("geometry merge failed");
  merged.computeVertexNormals();
  return merged;
}

export function setInstancedColors(
  geometry: THREE.BufferGeometry,
  colors: string[] | Float32Array,
) {
  const count = colors instanceof Float32Array ? colors.length / 3 : colors.length;
  const arr = colors instanceof Float32Array ? colors : new Float32Array(count * 3);
  if (!(colors instanceof Float32Array)) {
    for (let i = 0; i < count; i++) {
      const c = new THREE.Color(colors[i]);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
  }
  geometry.setAttribute("aColor", new THREE.InstancedBufferAttribute(arr, 3));
}

export function setInstancedFloats(
  geometry: THREE.BufferGeometry,
  name: string,
  values: Float32Array,
) {
  geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, 1));
}

export function flattenGeometry(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

/**
 * Flat colored triangle (or quad, split in two) used for folded paper. The
 * reverse winding is added when `doubleSided` so the face reads from both
 * sides; `finishGeometry` recomputes the normals afterwards.
 */
export function triGeo(pts: number[][], color: string, doubleSided = false) {
  const tris: number[][][] =
    pts.length === 4
      ? [
          [pts[0], pts[1], pts[2]],
          [pts[0], pts[2], pts[3]],
        ]
      : [pts];
  const verts: number[][] = [];
  for (const t of tris) {
    verts.push(t[0], t[1], t[2]);
    if (doubleSided) verts.push(t[2], t[1], t[0]);
  }
  const arr = new Float32Array(verts.length * 3);
  verts.forEach((p, i) => {
    arr[i * 3] = p[0];
    arr[i * 3 + 1] = p[1];
    arr[i * 3 + 2] = p[2];
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  colorize(g, color);
  return g;
}
