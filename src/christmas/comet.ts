import * as THREE from "three";
import { makeStarGeometry } from "./scene/tree";
import { createEmitterMaterial, makeEmitterGeometry } from "./shaders/emitterMaterial";
import type { SharedUniforms } from "./shaders/common";
import { clamp01, makeRng } from "./utils";

const TRAIL_N = 128;
const TRAIL_SPACING = 1.1;

const GLOW_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GLOW_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  float halo = pow(clamp(1.0 - d, 0.0, 1.0), 2.6);
  float core = pow(clamp(1.0 - d * 2.2, 0.0, 1.0), 2.2);
  vec3 col = mix(uColorB, uColorA, core) * (halo * 0.7 + core * 0.9) * uIntensity;
  gl_FragColor = vec4(col, halo * uIntensity);
}
`;

const TRAIL_VERTEX = /* glsl */ `
uniform float uTrail;
attribute float aAlpha;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float t = clamp(aAlpha, 0.0, 1.0);
  float a = aAlpha * smoothstep(0.0, 0.09, aAlpha);
  vAlpha = a * uTrail;
  vec3 col = mix(vec3(0.5, 0.87, 0.9), vec3(0.93, 0.6, 0.86), smoothstep(0.05, 0.42, t));
  col = mix(col, vec3(1.0, 0.78, 0.36), smoothstep(0.42, 0.72, t));
  col = mix(col, vec3(1.0, 0.96, 0.82), smoothstep(0.76, 1.0, t));
  vColor = col;
  gl_PointSize = 1.3 + pow(t, 0.85) * 4.8;
}
`;

const TRAIL_FRAGMENT = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.7);
  float hot = smoothstep(0.5, 0.0, d);
  float a = vAlpha * (soft + hot * 0.55);
  if (a < 0.03) discard;
  vec3 col = mix(vColor, vec3(1.0, 0.97, 0.86), hot * 0.65);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

export type CometUpdate = {
  time: number;
  dt: number;
  camera: THREE.Camera;
  position: THREE.Vector3;
  /** 0..1: orbiting sparks / glow build-up while the star winds up. */
  charge: number;
  /** 0..1: trail emission strength. */
  trail: number;
  /** 0..1: overall visibility; fades the whole comet in and out smoothly. */
  presence: number;
};

export type CometHandle = {
  group: THREE.Group;
  update: (o: CometUpdate) => void;
  resetTrail: (pos: THREE.Vector3) => void;
};

export function createComet(shared: SharedUniforms): CometHandle {
  const group = new THREE.Group();
  group.name = "comet";
  group.visible = false;

  const head = new THREE.Group();
  group.add(head);

  // Core: the same topper star, now flying free
  const coreMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color("#ffffff"),
    fog: false,
    transparent: true,
  });
  const core = new THREE.Mesh(makeStarGeometry(), coreMat);
  core.scale.setScalar(1.05);
  head.add(core);

  // Billboard glow
  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: new THREE.Color("#fff3bf") },
      uColorB: { value: new THREE.Color("#f7c94f") },
      uIntensity: { value: 1.4 },
    },
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
  glow.renderOrder = 8;
  head.add(glow);

  // ---- Trail (world-space points) ----
  const trailPos = new Float32Array(TRAIL_N * 3);
  const trailAlpha = new Float32Array(TRAIL_N);
  for (let i = 0; i < TRAIL_N; i++) trailAlpha[i] = 1 - i / (TRAIL_N - 1);
  const trailGeo = new THREE.BufferGeometry();
  const trailPosAttr = new THREE.BufferAttribute(trailPos, 3);
  trailPosAttr.setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute("position", trailPosAttr);
  trailGeo.setAttribute("aAlpha", new THREE.BufferAttribute(trailAlpha, 1));
  const trailMat = new THREE.ShaderMaterial({
    uniforms: { uTrail: { value: 0 } },
    vertexShader: TRAIL_VERTEX,
    fragmentShader: TRAIL_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const trail = new THREE.Points(trailGeo, trailMat);
  trail.renderOrder = 7;
  trail.frustumCulled = false;
  group.add(trail);

  // ---- Orbiting sparks (charge-up aura) ----
  const sparkMats: THREE.ShaderMaterial[] = [];
  const sparks: THREE.Points[] = [];
  const addSparks = (count: number, seed: number, spread: number, colorA: string, colorB: string) => {
    const mat = createEmitterMaterial({
      uTime: shared.uTime,
      uOrigin: new THREE.Vector3(),
      uColorA: colorA,
      uColorB: colorB,
      mode: "orbit",
      spread,
      rise: 0,
      additive: true,
      sizeScale: 1,
    });
    const geo = makeEmitterGeometry(count, seed, [2.4, 5.0], [0.9, 2.2]);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 9;
    group.add(pts);
    sparks.push(pts);
    sparkMats.push(mat);
  };
  addSparks(30, 771, 2.6, "#fff3bf", "#f7c94f");
  addSparks(22, 991, 1.9, "#ff9fd8", "#86e3e0");

  let trailStrength = 0;
  let chargeSmooth = 0;
  let presenceSmooth = 0;
  const tmp = new THREE.Vector3();
  const tmpPoint = new THREE.Vector3();
  const lastInsert = new THREE.Vector3();
  let hasLast = false;

  const resetTrail = (pos: THREE.Vector3) => {
    for (let i = 0; i < TRAIL_N; i++) {
      trailPos[i * 3] = pos.x;
      trailPos[i * 3 + 1] = pos.y;
      trailPos[i * 3 + 2] = pos.z;
    }
    trailPosAttr.needsUpdate = true;
    lastInsert.copy(pos);
    hasLast = true;
  };

  const update = ({
    time,
    dt,
    camera,
    position,
    charge,
    trail: trailTarget,
    presence,
  }: CometUpdate) => {
    head.position.copy(position);
    const q = camera.quaternion;

    chargeSmooth += (charge - chargeSmooth) * Math.min(1, dt * 6);
    trailStrength += (trailTarget - trailStrength) * Math.min(1, dt * 5);
    presenceSmooth += (presence - presenceSmooth) * Math.min(1, dt * 5);
    if (presence < 0.001 && presenceSmooth < 0.004) presenceSmooth = 0;

    group.visible = presenceSmooth > 0.003;
    if (!group.visible) return;

    // Slow graceful spin in flight; charging adds a quicker wind-up.
    core.rotation.z = time * (0.55 + chargeSmooth * 2.6);
    core.rotation.y =
      Math.sin(time * 1.05 + 0.4) * 0.16 + Math.sin(time * 4.2) * 0.25 * chargeSmooth;
    core.rotation.x = Math.sin(time * 0.78 + 0.9) * 0.12;
    const s =
      1.05 +
      chargeSmooth * 0.35 +
      trailStrength * 0.03 +
      0.018 * Math.sin(time * 2.8) * trailStrength +
      0.05 * Math.sin(time * 6.5) * chargeSmooth;
    core.scale.setScalar(s);
    core.visible = presenceSmooth > 0.004;
    coreMat.opacity = presenceSmooth;

    glow.quaternion.copy(q);
    const glowSize =
      7.2 + chargeSmooth * 4.2 + trailStrength * 1.1 + 0.22 * Math.sin(time * 2.7) * trailStrength;
    glow.scale.setScalar(glowSize);
    glow.visible = presenceSmooth > 0.004;
    glowMat.uniforms.uIntensity.value =
      (1.15 +
        chargeSmooth * 0.9 +
        trailStrength * 0.25 +
        0.08 * Math.sin(time * 2.3) +
        0.05 * Math.sin(time * 4.8) * trailStrength) *
      presenceSmooth;

    // Push evenly spaced trail samples along the travelled segment.
    if (trailTarget > 0.01) {
      tmp.copy(position);
      if (!hasLast) {
        lastInsert.copy(tmp);
        hasLast = true;
      }
      const dist = tmp.distanceTo(lastInsert);
      if (dist >= TRAIL_SPACING * 0.7) {
        const steps = Math.max(1, Math.min(24, Math.round(dist / TRAIL_SPACING)));
        for (let s = 1; s <= steps; s++) {
          tmpPoint.copy(lastInsert).lerp(tmp, s / steps);
          trailPos.copyWithin(3, 0, (TRAIL_N - 1) * 3);
          trailPos[0] = tmpPoint.x;
          trailPos[1] = tmpPoint.y;
          trailPos[2] = tmpPoint.z;
        }
        trailPosAttr.needsUpdate = true;
        lastInsert.copy(tmp);
      }
    }
    trailMat.uniforms.uTrail.value = trailStrength * presenceSmooth;

    // Sparks follow the comet
    for (let i = 0; i < sparks.length; i++) {
      const mat = sparkMats[i];
      (mat.uniforms.uOrigin.value as THREE.Vector3).copy(position);
      mat.uniforms.uSizeScale.value = (0.25 + chargeSmooth * 0.95) * presenceSmooth;
      sparks[i].visible = chargeSmooth > 0.02 && presenceSmooth > 0.02;
    }
  };

  return { group, update, resetTrail };
}

// ---------------------------------------------------------------------------
// Arrival / departure flash
// ---------------------------------------------------------------------------

const FLASH_COUNT = 44;

const FLASH_POINT_VERTEX = /* glsl */ `
uniform float uK;
attribute vec3 aDir;
attribute float aSize;
attribute float aPhase;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec3 dir = normalize(aDir + vec3(0.0001));
  float ease = 1.0 - pow(1.0 - uK, 2.4);
  float rad = (0.6 + 16.0 * fract(aPhase * 5.3)) * ease;
  vec3 p = dir * rad;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = (1.0 - smoothstep(0.35, 1.0, uK)) * smoothstep(0.0, 0.06, uK);
  vColor = fract(aPhase * 3.7) > 0.55 ? vec3(1.0, 0.91, 0.61) : vec3(1.0, 0.62, 0.85);
  gl_PointSize = aSize * (1.0 - 0.4 * uK);
}
`;

const FLASH_POINT_FRAGMENT = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.6);
  float hot = smoothstep(0.45, 0.0, d);
  float a = vAlpha * (soft + hot * 0.5);
  if (a < 0.03) discard;
  gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.98, 0.9), hot * 0.5), clamp(a, 0.0, 1.0));
}
`;

export type FlashHandle = {
  group: THREE.Group;
  trigger: (pos: THREE.Vector3) => void;
  update: (time: number, dt: number, camera: THREE.Camera) => void;
};

export function createFlash(): FlashHandle {
  const group = new THREE.Group();
  group.name = "flash";
  group.visible = false;

  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: new THREE.Color("#fff3bf") },
      uColorB: { value: new THREE.Color("#ff9fd8") },
      uIntensity: { value: 0 },
    },
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
  glow.renderOrder = 9;
  group.add(glow);

  const rng = makeRng(4477);
  const dirs = new Float32Array(FLASH_COUNT * 3);
  const sizes = new Float32Array(FLASH_COUNT);
  const phases = new Float32Array(FLASH_COUNT);
  for (let i = 0; i < FLASH_COUNT; i++) {
    const u = rng.range(-1, 1);
    const ang = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - u * u);
    dirs[i * 3] = Math.cos(ang) * r;
    dirs[i * 3 + 1] = u;
    dirs[i * 3 + 2] = Math.sin(ang) * r;
    sizes[i] = rng.range(2.4, 5.4);
    phases[i] = rng.next();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FLASH_COUNT * 3), 3));
  geo.setAttribute("aDir", new THREE.BufferAttribute(dirs, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const pointMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } },
    vertexShader: FLASH_POINT_VERTEX,
    fragmentShader: FLASH_POINT_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const burst = new THREE.Points(geo, pointMat);
  burst.frustumCulled = false;
  burst.renderOrder = 10;
  group.add(burst);

  let age = -1;
  const DUR = 0.85;

  const trigger = (pos: THREE.Vector3) => {
    group.position.copy(pos);
    age = 0;
    group.visible = true;
  };

  const update = (time: number, dt: number, camera: THREE.Camera) => {
    if (age < 0) return;
    age += dt;
    const k = clamp01(age / DUR);
    glow.quaternion.copy(camera.quaternion);
    glow.scale.setScalar(6 + 26 * (1 - Math.pow(1 - k, 2.2)));
    glowMat.uniforms.uIntensity.value = (1 - k) * (1 - k) * 2.4;
    pointMat.uniforms.uK.value = k;
    if (k >= 1) {
      age = -1;
      group.visible = false;
    }
  };

  return { group, trigger, update };
}
