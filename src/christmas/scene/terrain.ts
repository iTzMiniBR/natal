import * as THREE from "three";
import { COLORS } from "../palette";
import { clamp01, finishGeometry, makeRng, terrainHeight, valueNoise } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import type { SharedUniforms } from "../shaders/common";

/** Big snowy plain with faceted dunes; flat-shaded so it reads as low poly. */
export function createTerrain(shared: SharedUniforms) {
  const size = 220;
  const segments = 76;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const bright = new THREE.Color(COLORS.snowBright);
  const mid = new THREE.Color(COLORS.snowMid);
  const shade = new THREE.Color(COLORS.snowShade);
  const deep = new THREE.Color(COLORS.snowDeep);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // Jitter the grid so the facets look hand-placed instead of tessellated.
    const h1 = Math.sin(i * 127.1) * 43758.5453;
    const h2 = Math.sin(i * 311.7) * 24634.6345;
    const jx = (h1 - Math.floor(h1) - 0.5) * 1.15;
    const jz = (h2 - Math.floor(h2) - 0.5) * 1.15;
    const px = x + jx;
    const pz = z + jz;

    const h = terrainHeight(px, pz);
    pos.setXYZ(i, px, h, pz);

    const grain = valueNoise(px * 0.42, pz * 0.42);
    const t = clamp01(0.25 + h * 0.55 + grain * 0.55);
    const c = new THREE.Color().copy(deep);
    if (t < 0.35) c.lerp(shade, t / 0.35);
    else if (t < 0.7) c.copy(shade).lerp(mid, (t - 0.35) / 0.35);
    else c.copy(mid).lerp(bright, (t - 0.7) / 0.3);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();

  const mesh = new THREE.Mesh(flat, createDioramaMaterial(shared));
  mesh.name = "terrain";
  return mesh;
}

/** A handful of snow mounds that break the flatness near the tree. */
export function createSnowMounds(
  shared: SharedUniforms,
  clearings: Array<{ x: number; z: number; r: number }> = [],
) {
  const rng = makeRng(8811);
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 16; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(4.5, 22);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
    const scale = rng.range(0.9, 2.6);

    const mound = new THREE.SphereGeometry(scale, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
    mound.scale(1, rng.range(0.28, 0.5), 1);
    mound.rotateY(rng.range(0, Math.PI));
    mound.translate(x, terrainHeight(x, z) - scale * 0.1, z);

    const c = new THREE.Color(i % 3 === 0 ? COLORS.snowMid : COLORS.snowBright);
    const colors = new Float32Array(mound.attributes.position.count * 3);
    for (let v = 0; v < mound.attributes.position.count; v++) {
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
    mound.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    parts.push(mound);
  }

  return new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared));
}
