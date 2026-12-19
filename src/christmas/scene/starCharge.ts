import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";

/**
 * Particle bursts released by the tree-topper star on each click. Burst size,
 * spread and count grow with the charge level (1..5).
 */

type ActiveBurst = {
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  end: number;
};

export type StarChargeHandle = {
  group: THREE.Group;
  /** level: 1..5 (5 = launch burst). */
  burst: (level: number) => void;
  update: (elapsed: number) => void;
};

const PALETTES: [string, string, string][] = [
  ["#ffe89b", "#fff3bf", "#ff9fd8"],
  ["#86e3e0", "#ffe89b", "#ffffff"],
  ["#ff9fd8", "#ffe89b", "#86e3e0"],
  ["#8ae58a", "#ff9fd8", "#ffe89b"],
  ["#ffe89b", "#ffffff", "#86e3e0"],
];

const COUNTS = [24, 42, 64, 90, 200];
const SPREADS = [1.15, 1.55, 2.0, 2.45, 4.6];
const DURATIONS = [0.8, 0.9, 1.02, 1.15, 2.0];

const VERTEX_SHADER = `
uniform float uTime;
uniform float uStart;
uniform float uDuration;
uniform float uSpread;
uniform float uGravity;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;

attribute vec3 aDir;
attribute float aSize;
attribute float aPhase;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float age = uTime - uStart;
  float k = clamp(age / uDuration, 0.0, 1.0);
  float ease = 1.0 - pow(1.0 - k, 2.3);
  vec3 dir = normalize(aDir + vec3(0.0001));
  float rad = uSpread * ease * (0.55 + 0.55 * fract(aPhase * 5.7));
  vec3 p = dir * rad;
  float swirl = 0.35 * k * uSpread;
  p.x += sin(k * 6.2831 + aPhase * 18.0) * swirl;
  p.z += cos(k * 6.2831 + aPhase * 14.0) * swirl;
  p.y -= uGravity * k * k * uDuration * 0.5;
  float tw = 0.55 + 0.45 * sin(age * 34.0 + aPhase * 40.0);
  vAlpha = (1.0 - smoothstep(0.45, 1.0, k)) * tw * smoothstep(0.0, 0.05, age);
  float pick = fract(aPhase * 7.13);
  vec3 c0 = pick < 0.34 ? uColorA : pick < 0.67 ? uColorB : uColorC;
  vec3 c1 = pick < 0.34 ? uColorB : pick < 0.67 ? uColorC : uColorA;
  vColor = mix(c0, c1, 0.25 * (0.5 + 0.5 * sin(age * 12.0 + aPhase * 30.0)));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (0.55 + 0.45 * (1.0 - k));
}
`;

const FRAGMENT_SHADER = `
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.03) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.7);
  float hot = smoothstep(0.45, 0.0, d);
  float a = vAlpha * (soft * 0.85 + hot * 0.4);
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.97, 0.9), hot * 0.3) * a, a);
}
`;

export function createStarCharge(
  shared: SharedUniforms,
  origin: THREE.Vector3,
): StarChargeHandle {
  const group = new THREE.Group();
  group.name = "starCharge";
  group.position.copy(origin);

  let seed = 0x51f15e;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const active: ActiveBurst[] = [];

  const burst = (level: number) => {
    const i = Math.max(0, Math.min(4, Math.round(level) - 1));
    const count = COUNTS[i];
    const spread = SPREADS[i];
    const duration = DURATIONS[i];
    const palette = PALETTES[i];

    const aDir = new Float32Array(count * 3);
    const aSize = new Float32Array(count);
    const aPhase = new Float32Array(count);
    for (let p = 0; p < count; p++) {
      const theta = rnd() * Math.PI * 2;
      const z = rnd() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      let dx = Math.cos(theta) * r;
      let dy = z + 0.18;
      let dz = Math.sin(theta) * r;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
      aDir[p * 3] = dx;
      aDir[p * 3 + 1] = dy;
      aDir[p * 3 + 2] = dz;
      aSize[p] = 2.4 + rnd() * 2.6 + i * 0.18;
      aPhase[p] = rnd();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    );
    geometry.setAttribute("aDir", new THREE.BufferAttribute(aDir, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));

    const start = shared.uTime.value;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uStart: { value: start },
        uDuration: { value: duration },
        uSpread: { value: spread },
        uGravity: { value: i >= 3 ? 1.25 : 0.85 },
        uColorA: { value: new THREE.Color(palette[0]) },
        uColorB: { value: new THREE.Color(palette[1]) },
        uColorC: { value: new THREE.Color(palette[2]) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 7;
    group.add(points);
    active.push({ points, geometry, material, end: start + duration + 0.2 });
  };

  const update = (elapsed: number) => {
    for (let i = active.length - 1; i >= 0; i--) {
      if (elapsed > active[i].end) {
        group.remove(active[i].points);
        active[i].geometry.dispose();
        active[i].material.dispose();
        active.splice(i, 1);
      }
    }
  };

  return { group, burst, update };
}
