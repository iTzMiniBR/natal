import * as THREE from "three";
import { COLORS } from "../palette";
import { createParticleMaterial } from "../shaders/particleMaterial";
import { makeRng, terrainHeight } from "../utils";

export type ParticlesResult = {
  group: THREE.Group;
};

function makeSeededPoints(
  count: number,
  seed: number,
  make: (
    rng: ReturnType<typeof makeRng>,
    i: number,
  ) => { x: number; y: number; z: number; size: number; phase: number; speed: number },
) {
  const rng = makeRng(seed);
  const positions = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aPhase = new Float32Array(count);
  const aSpeed = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const p = make(rng, i);
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    aSize[i] = p.size;
    aPhase[i] = p.phase;
    aSpeed[i] = p.speed;
  }

  const geo = new THREE.BufferGeometry();
  // The particle shader reads aSeed (the rest position) instead of position.
  geo.setAttribute("aSeed", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("position", new THREE.BufferAttribute(positions.slice(), 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 120);
  return geo;
}

export function createParticles(shared: {
  uTime: { value: number };
}): ParticlesResult {
  const group = new THREE.Group();
  group.name = "particles";

  // ---- Falling snow ----
  const snowCount = 2000;
  const snowGeo = makeSeededPoints(snowCount, 9001, (rng) => ({
    x: rng.range(-23, 23),
    y: rng.range(0, 32),
    z: rng.range(-23, 23),
    size: rng.range(1.3, 2.6),
    phase: rng.range(0, Math.PI * 2),
    speed: rng.range(1.8, 4.4),
  }));
  const snowMat = createParticleMaterial({
    uTime: shared.uTime,
    uColorA: COLORS.snowBright,
    uColorB: "#ffffff",
    motion: "snow",
    additive: false,
  });
  (snowMat.uniforms.uArea.value as THREE.Vector3).set(46, 32, 46);
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  snow.renderOrder = 5;
  group.add(snow);

  // ---- Floating light motes around the tree ----
  const moteCount = 170;
  const moteGeo = makeSeededPoints(moteCount, 4711, (rng) => {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(1.6, 9.5);
    return {
      x: Math.cos(a) * r,
      y: rng.range(0.5, 8.5),
      z: Math.sin(a) * r,
      size: rng.range(1.2, 2.4),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.5, 1.6),
    };
  });
  const moteMat = createParticleMaterial({
    uTime: shared.uTime,
    uColorA: COLORS.goldBright,
    uColorB: COLORS.warmWhite,
    motion: "motes",
    additive: true,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 6;
  group.add(motes);

  // ---- Snow glints on the ground ----
  const glintCount = 280;
  const glintGeo = makeSeededPoints(glintCount, 1234567, (rng) => {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * 22 + 1.2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    return {
      x,
      y: terrainHeight(x, z) + 0.07,
      z,
      size: rng.range(1.0, 2.0),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.7, 2.2),
    };
  });
  const glintMat = createParticleMaterial({
    uTime: shared.uTime,
    uColorA: "#ffffff",
    uColorB: COLORS.snowMid,
    motion: "glints",
    additive: true,
  });
  const glints = new THREE.Points(glintGeo, glintMat);
  glints.frustumCulled = false;
  glints.renderOrder = 4;
  group.add(glints);

  return { group };
}
