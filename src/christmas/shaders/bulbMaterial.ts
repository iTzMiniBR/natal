import * as THREE from "three";

/**
 * Instanced glowing bulbs. Every instance carries its own color, speed and
 * phase, so the string lights twinkle independently.
 */
export function createBulbMaterial(uTime: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uGlobal: { value: 1 },
    },
    vertexShader: `
uniform float uTime;
attribute vec3 aColor;
attribute float aPhase;
attribute float aSpeed;

varying vec3 vColor;
varying float vGlow;

void main() {
  float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
  float blink = pow(wave, 2.2);

  // Subtle size pulse
  vec3 pos = position * (0.82 + 0.42 * blink);
  vec4 world = modelMatrix * instanceMatrix * vec4(pos, 1.0);

  vGlow = 0.22 + 1.35 * blink;
  vColor = aColor;

  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
    fragmentShader: `
precision highp float;
uniform float uGlobal;
varying vec3 vColor;
varying float vGlow;

void main() {
  vec3 col = vColor * (vGlow * uGlobal) + vec3(0.16) * vGlow * vGlow * uGlobal;
  gl_FragColor = vec4(col, 1.0);
}
`,
  });
}

export function createEmissiveOrnamentMaterial(
  shared: { uTime: { value: number }; uCameraPos: { value: THREE.Vector3 } },
) {
  // Simple lit-but-glinting material for baubles (catches light + own sheen).
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uCameraPos: shared.uCameraPos,
    },
    vertexShader: `
uniform float uTime;
attribute vec3 aColor;
attribute float aPhase;

varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorld;
varying float vShine;

void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  mat3 nrmMat = mat3(modelMatrix) * mat3(instanceMatrix);

  vWorld = world.xyz;
  vNormalW = normalize(nrmMat * normal);
  vColor = aColor;
  vShine = 0.55 + 0.45 * sin(uTime * 1.4 + aPhase);

  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
    fragmentShader: `
precision highp float;
uniform vec3 uCameraPos;

varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorld;
varying float vShine;

void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(uCameraPos - vWorld);
  float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.4, 0.7, 0.5))), 0.0), 14.0);

  vec3 col = vColor * (0.35 + 0.65 * clamp(0.5 + 0.5 * n.y, 0.0, 1.0));
  col += vColor * fresnel * (0.5 + 0.5 * vShine);
  col += vec3(1.0, 0.97, 0.86) * spec * (0.7 + 0.6 * vShine);

  col = floor(col * 13.0 + 0.5) / 13.0;
  gl_FragColor = vec4(col, 1.0);
}
`,
  });
}
