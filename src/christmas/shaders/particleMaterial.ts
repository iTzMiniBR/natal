import * as THREE from "three";

export type ParticleMotion = "snow" | "motes" | "glints";

/**
 * Chunky square particles rendered as points. Positions are animated in the
 * vertex shader (cheap, no CPU per-particle work).
 *  - snow: falls with a wrap-around height, gentle side drift
 *  - motes: slow floating lights around the tree
 *  - glints: static snow sparkles that only twinkle
 */
export function createParticleMaterial(opts: {
  uTime: { value: number };
  uColorA: string;
  uColorB: string;
  motion: ParticleMotion;
  additive: boolean;
  sizeScale?: number;
}) {
  const motionId = opts.motion === "snow" ? 0 : opts.motion === "motes" ? 1 : 2;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: opts.uTime,
      uArea: { value: new THREE.Vector3(70, 46, 70) },
      uColorA: { value: new THREE.Color(opts.uColorA) },
      uColorB: { value: new THREE.Color(opts.uColorB) },
      uSizeScale: { value: opts.sizeScale ?? 1 },
    },
    defines: { MOTION: String(motionId) },
    vertexShader: `
uniform float uTime;
uniform vec3 uArea;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSizeScale;

attribute vec3 aSeed;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec3 p = aSeed;
  float twinkle = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);

#if MOTION == 0
  // Snowfall with vertical wrap
  p.y = mod(aSeed.y - uTime * aSpeed, uArea.y);
  p.x += sin(uTime * 0.35 + aPhase) * 1.5;
  p.z += cos(uTime * 0.29 + aPhase * 1.7) * 1.5;
  vAlpha = 0.55 + 0.45 * twinkle;
  vColor = mix(uColorA, uColorB, twinkle);
#elif MOTION == 1
  // Drifting light motes
  p.x += sin(uTime * 0.22 + aPhase) * 2.4;
  p.z += cos(uTime * 0.18 + aPhase * 1.3) * 2.4;
  p.y += sin(uTime * 0.3 + aPhase * 0.7) * 0.8;
  vAlpha = 0.25 + 0.75 * pow(twinkle, 2.0);
  vColor = mix(uColorA, uColorB, twinkle);
#else
  // Static snow glints that only twinkle
  vAlpha = pow(twinkle, 3.0);
  vColor = mix(uColorA, uColorB, twinkle);
#endif

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uSizeScale;
}
`,
    fragmentShader: `
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.04) discard;
  gl_FragColor = vec4(vColor * vAlpha, vAlpha);
}
`,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}

/** Twinkling star field on a sphere (points, additive). */
export function createStarMaterial(
  uTime: { value: number },
  uFade: { value: number } = { value: 1 },
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uFade,
      uSizeScale: { value: 1 },
    },
    vertexShader: `
uniform float uTime;
uniform float uFade;
uniform float uSizeScale;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
attribute float aCross;

varying vec3 vColor;
varying float vAlpha;
varying float vCross;

void main() {
  float tw = 0.45 + 0.55 * sin(uTime * aSpeed + aPhase);
  tw = pow(0.5 + 0.5 * tw, 1.5);
  vAlpha = (0.35 + 0.65 * tw) * uFade;
  vColor = aColor;
  vCross = aCross;

  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uSizeScale * (0.85 + 0.3 * tw);
}
`,
    fragmentShader: `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
varying float vCross;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float mask = 1.0;
  if (vCross > 0.5) {
    // Chunky plus-shaped bright star
    float arm = step(abs(p.x), 0.22) + step(abs(p.y), 0.22);
    mask = step(0.5, arm);
  }
  if (mask < 0.5) discard;
  gl_FragColor = vec4(vColor * vAlpha, vAlpha);
}
`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}
