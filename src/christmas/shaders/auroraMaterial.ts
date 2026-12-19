import * as THREE from "three";

/**
 * Aurora borealis curtain: additive ribbon folded by the vertex shader,
 * with a waving hem, ragged ray-tipped crest and a vivid emerald -> teal ->
 * cyan -> blue -> violet -> magenta palette drifting along the sheet.
 */
export function createAuroraMaterial(
  uTime: { value: number },
  phase: number,
  gain: number,
  uFade: { value: number } = { value: 1 },
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uPhase: { value: phase },
      uGain: { value: gain },
      uHue: { value: 0 },
      uTouch: { value: 0 },
      uFade,
    },
    vertexShader: `
uniform float uTime;
uniform float uPhase;
varying vec2 vUv;
varying float vFold;

void main() {
  vUv = uv;
  float t = uTime + uPhase;
  vec3 p = position;
  // Fold the flat ribbon into a hanging curtain.
  float w = sin(uv.x * 5.5 + t * 0.15) + 0.55 * sin(uv.x * 12.0 - t * 0.1 + 1.3);
  p.z += w * 20.0;
  p.x += sin(uv.x * 3.7 + t * 0.08) * 10.0;
  p.y += sin(uv.x * 6.5 + t * 0.12) * 3.5;
  vFold = w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`,
    fragmentShader: `
precision highp float;
uniform float uTime;
uniform float uPhase;
uniform float uGain;
uniform float uHue;
uniform float uTouch;
uniform float uFade;
varying vec2 vUv;
varying float vFold;

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z * mix(vec3(1.0), rgb, c.y);
}

void main() {
  float u = vUv.x;
  float v = vUv.y;
  float t = uTime + uPhase;

  // Waving hem of the curtain.
  float hem = 0.2
    + 0.1 * sin(u * 5.4 + t * 0.16)
    + 0.055 * sin(u * 11.5 - t * 0.1)
    + 0.02 * sin(u * 23.0 + t * 0.21);
  float h = v - hem;
  if (h < 0.0) discard;

  // Individual vertical rays: sharp bright columns separated by dark gaps.
  float sway = sin(u * 6.0 + t * 0.13) * 1.9 + sin(u * 14.0 - t * 0.09) * 0.8;
  float rayA = 0.5 + 0.5 * sin(u * 24.0 + sway + t * 0.2);
  float rayB = 0.5 + 0.5 * sin(u * 45.0 - sway * 0.6 - t * 0.16 + 1.9);
  float rayC = 0.5 + 0.5 * sin(u * 78.0 + sway * 0.3 + t * 0.3 + 4.2);
  float rays = 0.18 + 0.62 * pow(rayA, 3.0) + 0.3 * pow(rayB, 3.5) + 0.16 * pow(rayC, 4.0);

  // Each ray reaches a different height -> ragged, feathery crest.
  float rayLen = 0.42 + 0.34 * rayA + 0.22 * rayB;
  float hv = clamp(h / rayLen, 0.0, 1.0);
  float body = pow(1.0 - hv, 1.45);
  float core = pow(1.0 - hv, 4.0);

  // Soft glowing hem and slow shimmer traveling upward.
  float hemLine = smoothstep(0.0, 0.025, h) * (1.0 - smoothstep(0.025, 0.085, h));
  float hemSoft = smoothstep(0.0, 0.05, h);
  float shimmer = 0.84 + 0.16 * sin(h * 14.0 - t * 0.55 + u * 30.0);

  // Depth cue from the fold: inner folds a bit dimmer.
  float foldShade = 0.78 + 0.22 * cos(vFold * 0.9);

  float strength =
    (body * rays * shimmer + core * 0.5 * rays + hemLine * (0.4 + 0.8 * rays)) *
    hemSoft *
    foldShade;

  // Vivid aurora palette.
  vec3 emerald = vec3(0.1, 1.0, 0.46);
  vec3 spring = vec3(0.38, 1.0, 0.6);
  vec3 teal = vec3(0.05, 0.98, 0.84);
  vec3 cyan = vec3(0.1, 0.82, 1.0);
  vec3 azure = vec3(0.14, 0.46, 1.0);
  vec3 indigo = vec3(0.42, 0.22, 1.0);
  vec3 violet = vec3(0.76, 0.2, 1.0);
  vec3 magenta = vec3(1.0, 0.16, 0.84);
  vec3 rose = vec3(1.0, 0.36, 0.48);
  vec3 gold = vec3(1.0, 0.78, 0.28);

  vec3 col = mix(emerald, spring, smoothstep(0.0, 0.08, hv));
  col = mix(col, teal, smoothstep(0.07, 0.18, hv));
  col = mix(col, cyan, smoothstep(0.16, 0.3, hv));
  col = mix(col, azure, smoothstep(0.28, 0.42, hv));
  col = mix(col, indigo, smoothstep(0.4, 0.54, hv));
  col = mix(col, violet, smoothstep(0.52, 0.68, hv));
  col = mix(col, magenta, smoothstep(0.66, 0.82, hv));
  col = mix(col, rose, smoothstep(0.8, 0.96, hv));

  // Strong column-wise hue drift: different stretches glow in different colors.
  float driftA = 0.5 + 0.5 * sin(u * 11.0 - t * 0.2 + sin(u * 3.5 + t * 0.08) * 1.8);
  vec3 accentA = mix(cyan, magenta, driftA);
  col = mix(col, accentA, 0.55 * smoothstep(0.0, 0.2, hv));

  float driftB = 0.5 + 0.5 * sin(u * 18.0 + t * 0.16 + hv * 3.0);
  vec3 accentB = mix(emerald, violet, driftB);
  col = mix(col, accentB, 0.4 * smoothstep(0.03, 0.25, hv));

  // Warm gold fringe low on a couple of columns.
  float warm = smoothstep(0.42, 0.8, u) * smoothstep(0.02, 0.16, hv) * (1.0 - smoothstep(0.16, 0.34, hv));
  col = mix(col, gold, warm * 0.55);

  // Reactive matiz: passing over the curtain rotates its hue.
  vec3 hsv = rgb2hsv(clamp(col, 0.0, 1.0));
  hsv.x = fract(hsv.x + uHue);
  hsv.y = clamp(hsv.y * (1.0 + 0.22 * uTouch), 0.0, 1.0);
  hsv.z = clamp(hsv.z * (1.0 + 0.18 * uTouch), 0.0, 1.0);
  col = hsv2rgb(hsv);

  // Saturate so the palette snap keeps the colors punchy.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(luma), col, 1.25), 0.0, 1.0);

  // Dissolve into the sky at both tips.
  float edge = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.8, 1.0, u));
  edge *= edge;

  float a = clamp(strength * edge * (uGain + uTouch * 0.32) * 0.78, 0.0, 0.72) * uFade;
  if (a < 0.015) discard;
  gl_FragColor = vec4(col, a);
}
`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
}
