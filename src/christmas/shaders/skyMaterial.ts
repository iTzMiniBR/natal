import * as THREE from "three";

/** Night sky dome: vertical gradient, soft nebula haze and a subtle aurora. */
export function createSkyDomeMaterial(
  uTime: { value: number },
  uBrightness: { value: number } = { value: 1 },
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uBrightness,
      uTop: { value: new THREE.Color("#05061c") },
      uMid: { value: new THREE.Color("#141a4c") },
      uHorizon: { value: new THREE.Color("#2b3463") },
    },
    vertexShader: `
varying vec3 vDir;

void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
precision highp float;
uniform float uTime;
uniform float uBrightness;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;

varying vec3 vDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += vnoise(p) * a;
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);

  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
  col = mix(col, uTop, smoothstep(0.2, 0.95, h));

  // Soft nebula haze
  vec2 np = d.xz / max(h + 0.45, 0.45) * 1.7;
  float n = fbm(np + vec2(uTime * 0.006, uTime * 0.003));
  col += vec3(0.10, 0.055, 0.17) * smoothstep(0.44, 0.95, n) * (0.35 + 0.65 * (1.0 - h));

  // Aurora ribbons near the horizon. Use whole-number azimuth harmonics so
  // every sine wraps identically across atan's -PI/+PI branch cut (otherwise
  // a hard vertical seam appears where the dome's start meets its end).
  float ang = atan(d.z, d.x);
  float ribbon = sin(ang * 2.0 + uTime * 0.05) * 0.5 + 0.5;
  ribbon *= 0.55 + 0.45 * sin(ang * 7.0 - uTime * 0.09);
  float bandMask = smoothstep(0.05, 0.2, h) * (1.0 - smoothstep(0.3, 0.66, h));
  vec3 auroraCol = mix(vec3(0.1, 0.55, 0.42), vec3(0.22, 0.42, 0.78), ribbon);
  auroraCol = mix(auroraCol, vec3(0.6, 0.22, 0.62), smoothstep(0.35, 0.95, sin(ang * 4.0 - uTime * 0.07) * 0.5 + 0.5));
  col += auroraCol * ribbon * bandMask * 0.5;

  col *= uBrightness;
  gl_FragColor = vec4(col, 1.0);
}
`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}
