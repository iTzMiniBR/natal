import * as THREE from "three";
import { makeRng } from "../utils";

/**
 * Scripted supernova for the telescope sky.
 *
 * Timeline (seconds from `start`):
 *  - 0.6 .. 5.8   the stars slowly fade out;
 *  - 5.8 .. 6.9   a quiet dark pause after the sky goes black;
 *  - 6.9 .. 12.8  a blue-white star slowly swells, pulsing faster as it collapses;
 *  - 12.8         the star explodes: a screen-filling flash, hot core, turbulent
 *                 ejecta, expanding shock rings, diffraction spikes and a shower
 *                 of glowing embers;
 *  - 23.5 .. 33.0 the remnant dissolves while the stars slowly come back.
 */
export const SUPERNOVA_BLACKOUT_START = 0.6;
export const SUPERNOVA_BLACKOUT_END = 5.8;
export const SUPERNOVA_PRE_START = 6.9;
export const SUPERNOVA_EXPLODE_AT = 12.8;
export const SUPERNOVA_RELIGHT_AT = 23.5;
export const SUPERNOVA_END_AT = 33.0;

// Shader coordinate |p| = 1 spans FEATURE_HALF world units around the blast.
// The quad itself is much larger so wide screens never see its edges.
const FEATURE_HALF = 120;
const COVER_HALF = 300;
const COVER_SCALE = COVER_HALF / FEATURE_HALF;
const SUPERNOVA_DISTANCE = 192;

const SPARK_COUNT = 520;
const SPARK_COLORS = [
  "#fff4dc",
  "#ffffff",
  "#ffe29a",
  "#ffb45e",
  "#ff7fc4",
  "#ffa1e2",
  "#9ff3ff",
  "#7ec8ff",
  "#c7a4ff",
];

const NOVA_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
  vUv = (uv * 2.0 - 1.0) * ${COVER_SCALE.toFixed(3)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NOVA_FRAGMENT_SHADER = `
precision highp float;

uniform float uT;

varying vec2 vUv;

const float T_PRE_START = ${SUPERNOVA_PRE_START.toFixed(3)};
const float T_EXPLODE = ${SUPERNOVA_EXPLODE_AT.toFixed(3)};
const float T_END = ${SUPERNOVA_END_AT.toFixed(3)};

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}

float noise21(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    s += a * noise21(p);
    p = rot * p * 2.03 + vec2(7.1, 3.7);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 p = vUv;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float t = uT;

  // ------------------------------------------------------------ pre-explosion
  // The star stays hidden until the sky is fully dark and the pause has passed.
  float preOn = smoothstep(T_PRE_START, T_PRE_START + 2.2, t);
  float collapse = smoothstep(T_EXPLODE - 2.2, T_EXPLODE, t);
  float preVis = preOn * (1.0 - smoothstep(T_EXPLODE - 0.25, T_EXPLODE + 0.08, t));

  float preSize = 0.013 + 0.023 * collapse;
  float d = r / preSize;
  float core = exp(-d * d * 0.78);
  float halo = exp(-r * 15.0) * 0.55 + exp(-r * 4.6) * 0.16;
  float preRing = (r - preSize * 2.1) / (preSize * 0.32);
  float ring = exp(-preRing * preRing) * 0.3;

  float pulse = 0.72 + 0.28 * sin(t * (5.5 + 13.0 * collapse));
  float spikeH = exp(-abs(p.y) * (150.0 - 62.0 * collapse)) * exp(-abs(p.x) * 2.8);
  float spikeV = exp(-abs(p.x) * (150.0 - 62.0 * collapse)) * exp(-abs(p.y) * 2.8);
  vec2 dq = vec2(p.x + p.y, p.x - p.y) * 0.7071;
  float spikeD =
    exp(-abs(dq.y) * 300.0) * exp(-abs(dq.x) * 7.0) +
    exp(-abs(dq.x) * 300.0) * exp(-abs(dq.y) * 7.0);

  float preStrength = preVis * pulse * (0.82 + 0.85 * collapse);
  vec3 blueWhite = mix(
    vec3(0.5, 0.74, 1.0),
    vec3(1.0, 0.98, 0.93),
    clamp(core * 1.25 + collapse * 0.42, 0.0, 1.0)
  );

  vec3 col = vec3(0.0);
  col += blueWhite * (core * 2.6 + halo * 0.85 + ring) * preStrength;
  col += vec3(0.8, 0.93, 1.0) * (spikeH + spikeV) * 0.72 * preStrength;
  col += vec3(0.72, 0.86, 1.0) * spikeD * 0.18 * preStrength;

  // ---------------------------------------------------------------- explosion
  float exploded = step(T_EXPLODE, t);
  float dt = max(t - T_EXPLODE, 0.0);
  float e = exploded * smoothstep(0.0, 0.14, dt);
  float rem = 1.0 - smoothstep(T_END - 2.4, T_END, t);

  // Screen-filling flash that collapses into the fireball in a blink.
  float flash = exp(-dt * 3.4);
  float bloom =
    exp(-r * r * 2.2) * flash * 1.55 +
    exp(-r * r * 8.0) * flash * 0.95;

  float shellR = 0.13 + 0.78 * (1.0 - exp(-dt * 0.42));
  float qn = r / max(shellR, 0.001);
  float cloudMask = 1.0 - smoothstep(0.84, 1.05, qn);

  float warp = fbm(p * 3.1 + vec2(4.0, -dt * 0.045));
  vec2 fp = p * 4.2 + vec2(warp * 1.8, -dt * 0.1);
  float n1 = fbm(fp + vec2(1.7, 9.2));
  float n2 = fbm(fp * 1.9 + vec2(-dt * 0.07, 3.4));
  float radialN = fbm(vec2(ang * 3.2 + dt * 0.04, log(r + 0.04) * 4.5 - dt * 0.55));
  float radialM = fbm(vec2(ang * 6.5 - dt * 0.03, log(r + 0.03) * 6.0 - dt * 0.7));

  float dust = smoothstep(0.38, 0.7, n1 * 0.65 + n2 * 0.35);
  float filaments = smoothstep(0.45, 0.66, radialN * 0.62 + radialM * 0.38);
  float radialGold = smoothstep(0.42, 0.72, radialM);

  float heat = exp(-qn * 1.55);
  vec3 cViolet = vec3(0.52, 0.22, 1.0);
  vec3 cPink = vec3(1.0, 0.25, 0.62);
  vec3 cCyan = vec3(0.15, 0.85, 1.0);
  vec3 cGold = vec3(1.0, 0.7, 0.26);
  vec3 cHot = vec3(1.0, 0.96, 0.86);

  vec3 cloudCol = mix(cViolet, cPink, smoothstep(0.35, 0.68, n1));
  cloudCol = mix(cloudCol, cCyan, smoothstep(0.45, 0.75, n2) * 0.75);
  cloudCol = mix(cloudCol, cGold, radialGold * 0.8);
  cloudCol = mix(cloudCol, cHot, clamp(heat * 0.9, 0.0, 1.0));

  float nebula = (dust * 0.7 + filaments * (0.55 + 0.45 * dust)) * cloudMask;
  float nebulaFade = exp(-dt * 0.09) * rem;

  float coreR = 0.055 + 0.15 * smoothstep(0.0, 1.4, dt);
  float coreD = r / coreR;
  float hotCore = exp(-coreD * coreD * 1.1) * (0.35 + 2.2 * exp(-dt * 0.6));
  vec3 coreCol = mix(vec3(1.0, 0.55, 0.22), cHot, smoothstep(0.0, 0.18, dt));

  // Expanding shock rings, broken up into bright arcs by the turbulence.
  float wA = 0.022 + 0.012 * smoothstep(0.0, 3.5, dt);
  float ringAx = (r - shellR) / wA;
  float ringA = exp(-ringAx * ringAx) *
    (0.55 + 0.45 * sin(ang * 9.0 + warp * 7.0 + dt * 0.6));
  float ringAInt = ringA * exp(-dt * 0.27) * smoothstep(0.0, 0.18, dt);

  float shellR2 = shellR * 0.62;
  float ringBx = (r - shellR2) / (wA * 0.75);
  float ringB = exp(-ringBx * ringBx) *
    (0.55 + 0.45 * sin(ang * 13.0 - warp * 6.0 - dt * 0.4));
  float ringBInt = ringB * exp(-dt * 0.38) * smoothstep(0.06, 0.36, dt);

  // Long diffraction spikes + softer diagonal rays.
  float rayH = exp(-abs(p.y) * 95.0) * exp(-abs(p.x) * 1.05);
  float rayV = exp(-abs(p.x) * 95.0) * exp(-abs(p.y) * 1.05);
  vec2 rq = vec2(p.x + p.y, p.x - p.y) * 0.7071;
  float rayD =
    exp(-abs(rq.y) * 190.0) * exp(-abs(rq.x) * 2.0) +
    exp(-abs(rq.x) * 190.0) * exp(-abs(rq.y) * 2.0);
  float rayFade = exp(-dt * 0.23);

  col += vec3(1.0, 0.94, 0.88) * bloom * e;
  col += cloudCol * nebula * nebulaFade * 1.35 * e;
  col += coreCol * hotCore * 1.15 * e * rem;
  col += vec3(0.55, 0.9, 1.0) * ringAInt * 1.65 * e * rem;
  col += vec3(1.0, 0.55, 0.78) * ringBInt * 1.1 * e * rem;
  col += vec3(0.86, 0.94, 1.0) * (rayH + rayV) * 0.9 * rayFade * e * rem;
  col += vec3(1.0, 0.75, 0.92) * rayD * 0.42 * rayFade * e * rem;

  gl_FragColor = vec4(col, 1.0);
}
`;

const SPARK_VERTEX_SHADER = `
uniform float uT;
uniform float uTime;
uniform float uPlaneHalf;

attribute vec2 aDir;
attribute float aRadius;
attribute float aSpeed;
attribute float aDelay;
attribute float aSwirl;
attribute float aSize;
attribute vec3 aColor;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;

const float T_EXPLODE = ${SUPERNOVA_EXPLODE_AT.toFixed(3)};
const float T_END = ${SUPERNOVA_END_AT.toFixed(3)};

void main() {
  float age = uT - T_EXPLODE - aDelay;
  float grow = 0.0;
  float appear = 0.0;
  if (age > 0.0) {
    grow = 1.0 - exp(-age * aSpeed);
    appear = smoothstep(0.0, 0.12, age) * exp(-age * 0.17);
  }

  // Debris curls slightly as it flies outward.
  float rot = aSwirl * age * 0.45 * (1.0 - 0.35 * grow);
  float cr = cos(rot);
  float sr = sin(rot);
  vec2 dir = vec2(aDir.x * cr - aDir.y * sr, aDir.x * sr + aDir.y * cr);
  float rad = (0.055 + aRadius * grow) * uPlaneHalf;
  vec3 p = vec3(dir * rad, 1.5);

  float twinkle = 0.75 + 0.25 * sin(uTime * 12.0 + aSeed * 6.2831);
  float overall = 1.0 - smoothstep(T_END - 1.8, T_END, uT);
  vAlpha = appear * twinkle * overall;
  vColor = aColor;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (280.0 / max(70.0, -mv.z));
}
`;

const SPARK_FRAGMENT_SHADER = `
precision highp float;

varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.02) discard;
  vec2 c = gl_PointCoord - 0.5;
  if (max(abs(c.x), abs(c.y)) > 0.5) discard;
  float hot = 1.0 - smoothstep(0.0, 0.5, length(c));
  gl_FragColor = vec4(vColor * vAlpha * (0.7 + 0.6 * hot), vAlpha);
}
`;

const smoothstep = (a: number, b: number, value: number) => {
  if (a === b) return value < a ? 0 : 1;
  const k = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export type SupernovaHandle = {
  group: THREE.Group;
  /**
   * Starts the sequence directly ahead of where the camera is looking.
   * Returns false when it is already running.
   */
  start: (yaw: number, pitch: number) => boolean;
  /** Stops the sequence (used when leaving the telescope). */
  cancel: () => void;
  update: (dt: number, camera: THREE.PerspectiveCamera) => void;
  isActive: () => boolean;
  /** 1 = normal sky, 0.06 = full star blackout. */
  getSkyFade: () => number;
  dispose: () => void;
};

export function createSupernova(
  cameraPosition: THREE.Vector3,
  uTime: { value: number },
): SupernovaHandle {
  const group = new THREE.Group();
  group.name = "supernova";
  group.visible = false;

  const target = new THREE.Vector3();
  const forward = new THREE.Vector3();

  const uT = { value: 0 };
  const planeMaterial = new THREE.ShaderMaterial({
    uniforms: { uT },
    vertexShader: NOVA_VERTEX_SHADER,
    fragmentShader: NOVA_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    toneMapped: false,
    fog: false,
  });
  const planeGeometry = new THREE.PlaneGeometry(1, 1);
  const plane = new THREE.Mesh(planeGeometry, planeMaterial);
  plane.scale.set(COVER_HALF * 2, COVER_HALF * 2, 1);
  plane.frustumCulled = false;
  plane.renderOrder = 8;
  group.add(plane);

  // ---- Embers thrown out by the blast ----
  const rng = makeRng(20261225);
  const positions = new Float32Array(SPARK_COUNT * 3);
  const dirs = new Float32Array(SPARK_COUNT * 2);
  const radii = new Float32Array(SPARK_COUNT);
  const speeds = new Float32Array(SPARK_COUNT);
  const delays = new Float32Array(SPARK_COUNT);
  const swirls = new Float32Array(SPARK_COUNT);
  const sizes = new Float32Array(SPARK_COUNT);
  const colors = new Float32Array(SPARK_COUNT * 3);
  const seeds = new Float32Array(SPARK_COUNT);
  const color = new THREE.Color();

  for (let i = 0; i < SPARK_COUNT; i++) {
    const angle = rng.range(0, Math.PI * 2);
    positions[i * 3 + 2] = 1.5;
    dirs[i * 2] = Math.cos(angle);
    dirs[i * 2 + 1] = Math.sin(angle);
    radii[i] = rng.range(0.18, 1.08);
    speeds[i] = rng.range(0.7, 1.9);
    delays[i] = rng.range(0, 1.1);
    swirls[i] = rng.range(-0.32, 0.32);
    sizes[i] = rng.range(1.4, 4.0);
    seeds[i] = rng.next();
    color.set(rng.pick(SPARK_COLORS));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  sparkGeometry.setAttribute("aDir", new THREE.BufferAttribute(dirs, 2));
  sparkGeometry.setAttribute("aRadius", new THREE.BufferAttribute(radii, 1));
  sparkGeometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
  sparkGeometry.setAttribute("aDelay", new THREE.BufferAttribute(delays, 1));
  sparkGeometry.setAttribute("aSwirl", new THREE.BufferAttribute(swirls, 1));
  sparkGeometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  sparkGeometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  sparkGeometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

  const sparkMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uT,
      uTime,
      uPlaneHalf: { value: FEATURE_HALF },
    },
    vertexShader: SPARK_VERTEX_SHADER,
    fragmentShader: SPARK_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    fog: false,
  });
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  sparks.frustumCulled = false;
  sparks.renderOrder = 9;
  group.add(sparks);

  let active = false;
  let t = 0;

  const start = (yaw: number, pitch: number) => {
    if (active) return false;
    active = true;
    t = 0;
    uT.value = 0;
    // Place the event where the telescope is already pointing so the camera
    // never has to move to reveal it.
    forward.set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    target.copy(cameraPosition).addScaledVector(forward, SUPERNOVA_DISTANCE);
    group.position.copy(target);
    group.visible = true;
    return true;
  };

  const cancel = () => {
    active = false;
    t = 0;
    uT.value = 0;
    group.visible = false;
  };

  const update = (dt: number, camera: THREE.PerspectiveCamera) => {
    if (!active) return;
    t += dt;
    if (t >= SUPERNOVA_END_AT) {
      active = false;
      group.visible = false;
      return;
    }
    uT.value = t;
    group.quaternion.copy(camera.quaternion);
  };

  const getSkyFade = () => {
    if (!active) return 1;
    if (t < SUPERNOVA_BLACKOUT_START) return 1;
    if (t < SUPERNOVA_BLACKOUT_END) {
      return (
        1 -
        0.94 * smoothstep(SUPERNOVA_BLACKOUT_START, SUPERNOVA_BLACKOUT_END, t)
      );
    }
    if (t < SUPERNOVA_RELIGHT_AT) return 0.06;
    return (
      0.06 + 0.94 * smoothstep(SUPERNOVA_RELIGHT_AT, SUPERNOVA_END_AT - 1.5, t)
    );
  };

  const dispose = () => {
    planeGeometry.dispose();
    planeMaterial.dispose();
    sparkGeometry.dispose();
    sparkMaterial.dispose();
  };

  return {
    group,
    start,
    cancel,
    update,
    isActive: () => active,
    getSkyFade,
    dispose,
  };
}
