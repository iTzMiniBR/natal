import * as THREE from "three";

/**
 * "Gaussian splats": additive camera-facing soft blobs with quantized
 * (chunky) falloff, used for light halos, the star glow, moon and mist.
 */
export function createSplatMaterial(uTime: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
    },
    vertexShader: `
uniform float uTime;
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
attribute float aIntensity;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec4 center = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 mv = viewMatrix * center;
  mv.xy += position.xy * aSize * 2.0;

  float twinkle = 0.72 + 0.28 * sin(uTime * 1.3 + aPhase);
  vUv = position.xy * 2.0;
  vColor = aColor;
  vAlpha = aIntensity * twinkle;

  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float r2 = dot(vUv, vUv);
  float g = exp(-r2 * 3.4);
  // Posterize the gaussian so the glow reads as chunky pixel rings.
  g = floor(g * 5.0) / 5.0;
  if (g <= 0.0) discard;
  gl_FragColor = vec4(vColor * vAlpha * g, 1.0);
}
`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}
