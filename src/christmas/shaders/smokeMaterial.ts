import * as THREE from "three";

/** Chimney smoke: chunky low-poly puffs rising and fading on loop. */
export function createSmokeMaterial(uTime: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color("#6879b3") },
    },
    vertexShader: `
uniform float uTime;
attribute float aPhase;
attribute float aSize;

varying float vAlpha;

void main() {
  float life = fract(uTime * 0.16 + aPhase);
  vec3 pos = position * (aSize * (0.55 + life * 2.1));
  pos.y += life * 5.0;
  pos.x += sin(uTime * 0.55 + aPhase * 6.2) * 0.7 * life;
  pos.z += cos(uTime * 0.42 + aPhase * 5.1) * 0.7 * life;

  vec4 world = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  vAlpha = (1.0 - life) * smoothstep(0.0, 0.12, life) * 0.55;

  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
    fragmentShader: `
precision highp float;
uniform vec3 uColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.02) discard;
  gl_FragColor = vec4(uColor, vAlpha);
}
`,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}
