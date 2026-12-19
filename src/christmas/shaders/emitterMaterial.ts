import * as THREE from "three";

export type EmitterMode = "sparkle" | "petal" | "orbit" | "note";

/**
 * Small looping particle cloud anchored to a world-space origin. Used by the
 * clickable props: rising sparkles (mailbox glow), wind-blown rose petals,
 * and music notes drifting out of the radio.
 *  - sparkle: bursts outward from the origin while rising, fades in/out
 *  - petal: drifts sideways with a flutter and slow fall
 *  - orbit: circles the origin forever
 *  - note: hard-edged procedural music note, rises and drifts away
 */
export function createEmitterMaterial(opts: {
  uTime: { value: number };
  uOrigin: THREE.Vector3;
  uColorA: string;
  uColorB: string;
  mode: EmitterMode;
  spread: number;
  rise: number;
  drift?: THREE.Vector3;
  additive: boolean;
  sizeScale?: number;
}) {
  const modeId =
    opts.mode === "sparkle" ? 0 : opts.mode === "petal" ? 1 : opts.mode === "orbit" ? 2 : 3;
  const drift = opts.drift ?? new THREE.Vector3(0.9, 0.1, -0.35);

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: opts.uTime,
      uOrigin: { value: opts.uOrigin },
      uColorA: { value: new THREE.Color(opts.uColorA) },
      uColorB: { value: new THREE.Color(opts.uColorB) },
      uSpread: { value: opts.spread },
      uRise: { value: opts.rise },
      uDrift: { value: drift },
      uSizeScale: { value: opts.sizeScale ?? 1 },
      uOpacity: { value: 1 },
    },
    defines: {
      EMIT_MODE: String(modeId),
      EMIT_ADDITIVE: opts.additive ? "1" : "0",
    },
    vertexShader: `
uniform float uTime;
uniform vec3 uOrigin;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpread;
uniform float uRise;
uniform vec3 uDrift;
uniform float uSizeScale;
uniform float uOpacity;

attribute vec3 aSeed;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float life = fract(uTime * aSpeed + aPhase);
  vec3 p = uOrigin;
  float alpha = 1.0;
  float sizeMul = 1.0;
  float twinkle = 0.5 + 0.5 * sin(uTime * 3.0 + aPhase * 4.0);

#if EMIT_MODE == 0
  vec3 dir = normalize(aSeed + vec3(0.0001));
  p += dir * uSpread * (0.3 + 0.7 * life);
  p.y += uRise * life;
  p.x += sin(life * 6.2831 + aPhase) * 0.09;
  alpha = sin(life * 3.1416);
  alpha *= alpha;
  sizeMul = 0.75 + 0.35 * sin(life * 3.1416);
  vColor = mix(uColorA, uColorB, twinkle);
#elif EMIT_MODE == 1
  // petals: leave the flower head, get carried away by the wind, flutter down
  p += aSeed * uSpread * (1.0 - 0.65 * life);
  float flutter = sin(life * 9.0 + aPhase * 6.2831);
  p.x += uDrift.x * life + flutter * 0.12;
  p.y += uRise * life + sin(life * 5.0 + aPhase * 6.2831) * 0.16 - life * life * 0.22;
  p.z += uDrift.z * life + cos(life * 7.0 + aPhase * 4.0) * 0.12;
  alpha = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.7, 1.0, life));
  sizeMul = 0.8 + 0.3 * sin(life * 3.1416);
  vColor = mix(uColorA, uColorB, 0.5 + 0.5 * sin(uTime * 2.0 + aPhase * 9.0));
#elif EMIT_MODE == 2
  float ang = uTime * aSpeed * 2.2 + aPhase * 6.2831;
  float rad = uSpread * (0.35 + 0.65 * fract(aPhase * 7.31));
  p += vec3(cos(ang) * rad, sin(aPhase * 4.0 + uTime * aSpeed) * uSpread * 0.55, sin(ang) * rad);
  alpha = 0.45 + 0.55 * twinkle;
  sizeMul = 0.75 + 0.35 * sin(life * 3.1416);
  vColor = mix(uColorA, uColorB, twinkle);
#else
  // music notes: pop out of the speaker, float up and side to side
  p += aSeed * uSpread * vec3(1.0, 0.5, 1.0);
  float wob = sin(life * 5.0 + aPhase * 6.2831);
  p.x += uDrift.x * life + wob * 0.22;
  p.y += uRise * life * (0.55 + 0.45 * life);
  p.z += uDrift.z * life + cos(life * 4.0 + aPhase * 5.0) * 0.22;
  alpha = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.78, 0.96, life));
  sizeMul = 0.92 + 0.08 * sin(life * 3.1416);
  vColor = mix(uColorA, uColorB, step(0.5, fract(aPhase * 3.7)));
#endif

  vAlpha = alpha * uOpacity;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uSizeScale * sizeMul;
}
`,
    fragmentShader: `
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
#if EMIT_MODE == 3
  if (vAlpha < 0.01) discard;
  vec2 uv = gl_PointCoord;
  // eighth note: filled head bottom-left, stem on the right, flag at the top
  vec2 h = (uv - vec2(0.32, 0.74)) / vec2(0.24, 0.17);
  float head = 1.0 - dot(h, h);
  float stem = step(0.55, uv.x) * step(uv.x, 0.68) * step(0.2, uv.y) * step(uv.y, 0.74);
  float flag = step(0.68, uv.x) * step(0.2, uv.y) * step(uv.y, 0.46) *
    step(uv.x, 0.68 + 0.34 * (uv.y - 0.2) / 0.26);
  float shape = max(max(head, stem), flag);
  if (shape <= 0.0) discard;
  gl_FragColor = vec4(vColor, vAlpha);
#else
  if (vAlpha < 0.5) discard;
  // soft round mote: fades from a bright centre to a feathered edge
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0 || vAlpha < 0.05) discard;
  float soft = pow(1.0 - d, 1.6);
  float core = smoothstep(0.5, 0.0, d) * 0.65;
  float a = clamp((soft + core) * vAlpha, 0.0, 1.0);
#if EMIT_ADDITIVE == 1
  gl_FragColor = vec4(vColor, a);
#else
  gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.45), a);
#endif
#endif
}
`,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}

/** Point geometry for an emitter: random unit-ish seeds + phase/speed/size. */
export function makeEmitterGeometry(
  count: number,
  seed: number,
  sizeRange: [number, number],
  speedRange: [number, number],
) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const positions = new Float32Array(count * 3);
  const aSeed = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aPhase = new Float32Array(count);
  const aSpeed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    aSeed[i * 3] = rnd() * 2 - 1;
    aSeed[i * 3 + 1] = rnd() * 2 - 1;
    aSeed[i * 3 + 2] = rnd() * 2 - 1;
    aPhase[i] = rnd();
    aSize[i] = sizeRange[0] + (sizeRange[1] - sizeRange[0]) * rnd();
    aSpeed[i] = speedRange[0] + (speedRange[1] - speedRange[0]) * rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 120);
  return geo;
}
