import * as THREE from "three";
import { COLORS } from "../palette";
import { colorize, finishGeometry } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createEmitterMaterial, makeEmitterGeometry } from "../shaders/emitterMaterial";
import type { SharedUniforms } from "../shaders/common";
import type { SplatSpec } from "../scene/splats";

export type CabinFire = {
  group: THREE.Group;
  splats: SplatSpec[];
};

const FIRE_X = 0;

function createFlameMaterial(shared: SharedUniforms, seed: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uSeed: { value: seed },
      uColorA: { value: new THREE.Color(COLORS.redDeep) },
      uColorB: { value: new THREE.Color(COLORS.orange) },
      uColorC: { value: new THREE.Color(COLORS.warmWhite) },
    },
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
precision highp float;
uniform float uTime;
uniform float uSeed;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float t = uTime * 2.05 + uSeed;
  float n = fbm(vec2(p.x * 2.4 + t * 0.33, p.y * 1.9 - t * 1.22));

  float height = clamp(vUv.y, 0.0, 1.0);
  float sway = (n - 0.5) * 1.1 * (1.0 - height);
  float x = p.x + sway;
  float width = mix(0.82, 0.035, pow(height, 0.72));
  float body = 1.0 - smoothstep(width * 0.5, width, abs(x));
  body *= smoothstep(0.0, 0.14, height);
  body *= 1.0 - smoothstep(0.72, 1.0, height);

  float tongues = smoothstep(0.3, 0.78, fbm(vec2(p.x * 4.4 + t * 0.7, p.y * 3.2 - t * 1.9)));
  float mask = body * (0.5 + 0.95 * tongues);
  if (mask < 0.1) discard;

  vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.58, height + (n - 0.5) * 0.4));
  col = mix(col, uColorC, smoothstep(0.55, 0.95, tongues * (0.35 + 0.8 * height)));
  gl_FragColor = vec4(col * (0.85 + 0.55 * mask), 1.0);
}
`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

/** Brick hearth, crossed logs, layered flame cards, rising embers and halos. */
export function createCabinFire(shared: SharedUniforms): CabinFire {
  const group = new THREE.Group();
  group.name = "cabin-fire";

  // Dark soot chamber behind the flames.
  const backGeo = new THREE.BoxGeometry(1.55, 1.3, 0.06);
  backGeo.translate(FIRE_X, 0.88, -3.48);
  colorize(backGeo, "#05061c");
  group.add(new THREE.Mesh(backGeo, createDioramaMaterial(shared, { emissive: 0.02 })));

  // Crossed logs.
  const logParts: THREE.BufferGeometry[] = [];
  const logA = new THREE.CylinderGeometry(0.11, 0.14, 1.25, 6);
  logA.rotateZ(Math.PI * 0.5);
  logA.rotateY(0.12);
  logA.translate(FIRE_X, 0.47, -3.35);
  colorize(logA, COLORS.trunk);
  logParts.push(logA);

  const logB = new THREE.CylinderGeometry(0.09, 0.12, 1.05, 6);
  logB.rotateZ(Math.PI * 0.5);
  logB.rotateY(-0.28);
  logB.translate(FIRE_X, 0.6, -3.28);
  colorize(logB, COLORS.trunkLight);
  logParts.push(logB);

  const logC = new THREE.CylinderGeometry(0.08, 0.1, 0.92, 5);
  logC.rotateZ(Math.PI * 0.5);
  logC.rotateY(0.55);
  logC.translate(FIRE_X, 0.36, -3.38);
  colorize(logC, COLORS.trunkLight);
  logParts.push(logC);

  for (let i = 0; i < 7; i++) {
    const ember = new THREE.IcosahedronGeometry(0.05 + (i % 3) * 0.018, 0);
    ember.translate(
      FIRE_X + (i - 3) * 0.17,
      0.36 + (i % 2) * 0.04,
      -3.3 + (i % 3) * 0.035,
    );
    colorize(ember, i % 2 === 0 ? COLORS.orange : COLORS.gold);
    logParts.push(ember);
  }

  const logMesh = new THREE.Mesh(
    finishGeometry(logParts),
    createDioramaMaterial(shared, { emissive: 0.22 }),
  );
  group.add(logMesh);

  const flames = [
    { w: 1.16, h: 1.34, x: FIRE_X, y: 0.96, z: -3.4, seed: 1.7 },
    { w: 0.9, h: 1.1, x: FIRE_X + 0.2, y: 0.86, z: -3.34, seed: 4.2 },
    { w: 0.66, h: 0.86, x: FIRE_X - 0.2, y: 0.78, z: -3.29, seed: 8.6 },
  ];
  for (const f of flames) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.Mesh(geo, createFlameMaterial(shared, f.seed));
    mesh.position.set(f.x, f.y, f.z);
    mesh.scale.set(f.w, f.h, 1);
    mesh.renderOrder = 6;
    group.add(mesh);
  }

  // Embers spiraling up out of the hearth.
  const emberGeo = makeEmitterGeometry(18, 4417, [2.4, 4.6], [0.16, 0.34]);
  const emberMat = createEmitterMaterial({
    uTime: shared.uTime,
    uOrigin: new THREE.Vector3(FIRE_X, 0.55, -3.3),
    uColorA: COLORS.orange,
    uColorB: COLORS.goldBright,
    mode: "sparkle",
    spread: 0.4,
    rise: 1.35,
    additive: true,
    sizeScale: 1,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  embers.renderOrder = 7;
  group.add(embers);

  const splats: SplatSpec[] = [
    {
      position: new THREE.Vector3(FIRE_X, 0.95, -3.12),
      size: 3.1,
      color: COLORS.orange,
      intensity: 0.34,
      phase: 0.4,
    },
    {
      position: new THREE.Vector3(FIRE_X, 0.82, -3.05),
      size: 1.65,
      color: COLORS.warmWhite,
      intensity: 0.3,
      phase: 2.8,
    },
  ];

  return { group, splats };
}
