import * as THREE from "three";
import { clamp01 } from "../utils";

/** Always-on night balloon: hangs in the upper sky with a slow lateral drift. */
const RADIUS = 220;
const BASE_AZ = -0.05;
const BASE_EL = 0.5;

const ENVELOPE_VERTEX = /* glsl */ `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ENVELOPE_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uFade;
varying vec3 vLocal;

void main() {
  vec3 p = normalize(vLocal);
  float lon = atan(p.z, p.x) / 6.2831853 + 0.5;
  float stripes = lon * 14.0;
  float seam = smoothstep(0.0, 0.14, fract(stripes)) * (1.0 - smoothstep(0.86, 1.0, fract(stripes)));

  vec3 red = vec3(0.78, 0.19, 0.21);
  vec3 cream = vec3(0.97, 0.9, 0.77);
  vec3 teal = vec3(0.16, 0.55, 0.6);
  vec3 gold = vec3(0.95, 0.76, 0.31);

  vec3 col = mod(floor(stripes), 2.0) < 0.5 ? red : cream;
  // Wide teal sash around the middle and a gold stripe near the mouth.
  col = mix(col, teal, smoothstep(0.2, 0.07, abs(p.y - 0.04)));
  col = mix(col, gold, smoothstep(0.1, 0.02, abs(p.y + 0.42)) * 0.9);

  // Soft top-to-bottom litness so the envelope reads as a round lantern.
  float shade = 0.72 + 0.26 * smoothstep(-1.0, 0.7, p.y) + 0.06 * p.x;
  col *= clamp(shade, 0.0, 1.2);
  col *= 0.8 + 0.2 * seam;
  col += vec3(1.0, 0.84, 0.55) * smoothstep(0.78, 1.0, p.y) * 0.12;

  gl_FragColor = vec4(col, uFade);
}
`;

const LIGHT_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uFade;
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * 3.1 + aPhase * 6.2831853);
  vAlpha = uFade * (0.45 + 0.55 * tw);
  vColor = aColor;
  gl_PointSize = aSize * (0.82 + 0.3 * tw);
}
`;

const LIGHT_FRAGMENT = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.8);
  float core = smoothstep(0.45, 0.0, d);
  gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.97, 0.86), core * 0.7), (soft * 0.65 + core) * vAlpha);
}
`;

export type HotAirBalloonHandle = {
  group: THREE.Group;
  update: (time: number, dt: number) => void;
};

export function createHotAirBalloon(shared: { uTime: { value: number } }): HotAirBalloonHandle {
  const group = new THREE.Group();
  group.name = "hotAirBalloon";
  group.visible = true;

  const envelopeMat = new THREE.ShaderMaterial({
    uniforms: { uFade: { value: 1 } },
    vertexShader: ENVELOPE_VERTEX,
    fragmentShader: ENVELOPE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const envelope = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), envelopeMat);
  envelope.scale.set(5.3, 6.2, 5.3);
  envelope.renderOrder = 4;
  group.add(envelope);

  // Little collar closing the mouth of the envelope.
  const collarMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#5c2e14"),
    transparent: true,
    fog: false,
  });
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.1, 0.8, 10), collarMat);
  collar.position.y = -6.0;
  group.add(collar);

  // Basket hanging below.
  const basketMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#8a4a20"),
    transparent: true,
    fog: false,
  });
  const basket = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.25, 1.8), basketMat);
  basket.position.y = -8.6;
  group.add(basket);
  const rimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#c99a54"),
    transparent: true,
    fog: false,
  });
  const rim = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.28, 2.05), rimMat);
  rim.position.y = -8.0;
  group.add(rim);

  // Ropes from the collar to the basket corners.
  const ropePos: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      ropePos.push(sx * 1.15, -6.2, sz * 1.15, sx * 0.85, -7.95, sz * 0.85);
    }
  }
  const ropeGeo = new THREE.BufferGeometry();
  ropeGeo.setAttribute("position", new THREE.Float32BufferAttribute(ropePos, 3));
  const ropeMat = new THREE.LineBasicMaterial({
    color: new THREE.Color("#d8c29a"),
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    fog: false,
  });
  const ropes = new THREE.LineSegments(ropeGeo, ropeMat);
  group.add(ropes);

  // String lights wrapped around the envelope.
  const bulbs: { x: number; y: number; z: number; phase: number; size: number; color: string }[] = [];
  const rings = [-4.6, -2.3, 0.2, 2.6, 4.4];
  const palette = ["#fff3bf", "#ffe89b", "#ff9fd8", "#86e3e0", "#f7c94f"];
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let r = 0; r < rings.length; r++) {
    const y = rings[r];
    const k = clamp01(Math.abs(y) / 6.2);
    const rr = Math.sqrt(Math.max(0.05, 1 - k * k)) * 5.35 + 0.12;
    const count = r % 2 === 0 ? 12 : 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + r * 0.4;
      bulbs.push({
        x: Math.cos(a) * rr,
        y,
        z: Math.sin(a) * rr,
        phase: rand(),
        size: 4.2 + rand() * 2.2,
        color: palette[Math.floor(rand() * palette.length)],
      });
    }
  }
  const lightGeo = new THREE.BufferGeometry();
  const lightPositions = new Float32Array(bulbs.length * 3);
  const lightColors = new Float32Array(bulbs.length * 3);
  const lightPhases = new Float32Array(bulbs.length);
  const lightSizes = new Float32Array(bulbs.length);
  const color = new THREE.Color();
  bulbs.forEach((b, i) => {
    lightPositions[i * 3] = b.x;
    lightPositions[i * 3 + 1] = b.y;
    lightPositions[i * 3 + 2] = b.z;
    color.set(b.color);
    lightColors[i * 3] = color.r;
    lightColors[i * 3 + 1] = color.g;
    lightColors[i * 3 + 2] = color.b;
    lightPhases[i] = b.phase;
    lightSizes[i] = b.size;
  });
  lightGeo.setAttribute("position", new THREE.BufferAttribute(lightPositions, 3));
  lightGeo.setAttribute("aColor", new THREE.BufferAttribute(lightColors, 3));
  lightGeo.setAttribute("aPhase", new THREE.BufferAttribute(lightPhases, 1));
  lightGeo.setAttribute("aSize", new THREE.BufferAttribute(lightSizes, 1));
  const lightMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uFade: { value: 1 },
    },
    vertexShader: LIGHT_VERTEX,
    fragmentShader: LIGHT_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const lights = new THREE.Points(lightGeo, lightMat);
  lights.frustumCulled = false;
  lights.renderOrder = 5;
  group.add(lights);

  const update = (time: number) => {
    const az = BASE_AZ + Math.sin(time * 0.052) * 0.1;
    const el = BASE_EL + Math.sin(time * 0.11 + 1.4) * 0.02;
    const radius = RADIUS + Math.sin(time * 0.07) * 4;
    const cosEl = Math.cos(el);
    group.position.set(
      Math.sin(az) * cosEl * radius,
      Math.sin(el) * radius + Math.sin(time * 0.31) * 1.2,
      -Math.cos(az) * cosEl * radius,
    );
    group.visible = true;
    group.rotation.y = time * 0.03 + Math.sin(time * 0.17) * 0.12;
    group.rotation.z = Math.sin(time * 0.55) * 0.03 + 0.025;
  };

  return { group, update };
}
