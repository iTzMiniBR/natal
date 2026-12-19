import * as THREE from "three";
import type { PlanetId } from "../planets";
import {
  drawNameTag,
  NAME_TAG_CANVAS_H,
  NAME_TAG_CANVAS_W,
  NAME_TAG_HEIGHT,
  NAME_TAG_WIDTH,
} from "./nameTag";

/**
 * Planets on the telescope sky sphere. They are real shaded
 * discs (not twinkling star points): Saturn carries a banded ring and Mars a
 * rusty surface with a polar cap, so zooming in reveals them clearly.
 */

const PLANET_DISTANCE = 232;
const DEG = Math.PI / 180;

// The telescope pans a 180° arc (planet azimuths -130°..+50°). The aurora
// sits around azimuth -10° (spanning roughly -52°..+33°, below elevation 29°)
// and the moon sits at azimuth -55°, elevation 9° with its halo. Keep planets
// inside the visible arc, outside the aurora band, above it, or clear of the
// moon's halo.
const MERCURY_AZ = -106;
const MERCURY_EL = 44;
const VENUS_AZ = 26;
const VENUS_EL = 37;
const MARS_AZ = 43;
const MARS_EL = 30;
const JUPITER_AZ = -38;
const JUPITER_EL = 37;
const SATURN_AZ = -4;
const SATURN_EL = 38;
const URANUS_AZ = -90;
const URANUS_EL = 30;
const NEPTUNE_AZ = -68;
const NEPTUNE_EL = 26;

const PLANET_VERTEX = `
varying vec3 vLocal;
varying vec3 vNormalView;

void main() {
  vLocal = normalize(position);
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SATURN_FRAGMENT = `
precision highp float;
varying vec3 vLocal;
varying vec3 vNormalView;

float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

void main() {
  vec3 p = normalize(vLocal);
  float lat = p.y;
  float wobble = noise3(p * 2.3 + vec3(2.1, 7.4, 1.3)) - 0.5;
  float band = 0.5 + 0.5 * sin(lat * 27.0 + wobble * 4.5);
  float fine = 0.5 + 0.5 * sin(lat * 63.0 + wobble * 3.0 + 1.4);

  // Cream and ochre cloud belts with a warmer equatorial zone.
  vec3 col = mix(vec3(0.79, 0.63, 0.39), vec3(0.98, 0.9, 0.69), band);
  col = mix(col, vec3(0.7, 0.48, 0.32), smoothstep(0.58, 0.92, fine) * 0.34);
  col = mix(col, vec3(0.95, 0.79, 0.53), smoothstep(0.2, 0.0, abs(lat)) * 0.35);

  float facing = clamp(vNormalView.z, 0.0, 1.0);
  float limb = smoothstep(0.0, 0.62, facing);
  col *= mix(0.68, 1.16, limb);
  col = mix(col * vec3(0.86, 0.8, 0.72), col, limb);

  gl_FragColor = vec4(col, 1.0);
}
`;

const RING_VERTEX = `
varying vec2 vRingPos;
void main() {
  vRingPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RING_FRAGMENT = `
precision highp float;
uniform float uInner;
uniform float uOuter;
uniform float uOpacity;
uniform vec3 uColorInner;
uniform vec3 uColorOuter;
uniform vec3 uColorHi;
varying vec2 vRingPos;

void main() {
  float r = length(vRingPos);
  float k = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
  float fadeEdge = smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.94, 1.0, k));
  // Fine concentric ringlets plus a dark Cassini-style gap.
  float ringlets = 0.5 + 0.5 * sin(k * 44.0) * 0.55 + 0.22 * sin(k * 97.0 + 1.7);
  float cassini = smoothstep(0.5, 0.55, k) * (1.0 - smoothstep(0.61, 0.67, k));
  float alpha = fadeEdge * (0.5 + 0.42 * ringlets) * (1.0 - cassini * 0.95);
  if (alpha < 0.02) discard;

  vec3 col = mix(uColorInner, uColorOuter, k);
  col = mix(col, uColorHi, ringlets * 0.28);
  // Slight darkening near the planet's shadow side (inner edge).
  col *= mix(0.72, 1.0, smoothstep(0.0, 0.2, k));
  gl_FragColor = vec4(col, alpha * uOpacity);
}
`;

const OUTER_PLANET_FRAGMENT = `
precision highp float;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uBandFreq;
uniform float uBandAmp;
uniform float uNoiseScale;
uniform float uMottle;
uniform float uCraters;
uniform vec3 uSpotColor;
uniform vec2 uSpotCenter;
uniform vec2 uSpotSize;
uniform float uSpotStrength;
uniform vec3 uPoleColor;
uniform float uPoleStrength;
uniform float uPoleEdge;
varying vec3 vLocal;
varying vec3 vNormalView;

float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    s += noise3(p) * a;
    p *= 2.07;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 p = normalize(vLocal);
  float lat = p.y;
  float turb = fbm3(p * uNoiseScale + vec3(2.3, 5.1, 7.7));
  float band = 0.5 + 0.5 * sin(lat * uBandFreq + (turb - 0.5) * 2.8);
  vec3 col = mix(uColorA, uColorB, band * uBandAmp);
  float cloud = fbm3(p * uNoiseScale * 2.1 + vec3(8.2, 1.4, 3.6));
  col = mix(col, uColorC, clamp((cloud - 0.35) * uMottle, 0.0, 1.0));

  if (uCraters > 0.001) {
    float crater = noise3(p * 11.0 + vec3(4.7, 9.1, 2.3));
    float dimple = smoothstep(0.57, 0.78, crater);
    float rim = smoothstep(0.5, 0.59, crater) * (1.0 - smoothstep(0.59, 0.68, crater));
    col *= 1.0 - dimple * uCraters * 0.38;
    col += vec3(0.14, 0.13, 0.12) * rim * uCraters;
    float fine = noise3(p * 24.0 + vec3(1.2, 7.7, 3.1));
    col = mix(col, col * 0.88 + vec3(0.04), smoothstep(0.6, 0.8, fine) * uCraters * 0.5);
  }

  if (uSpotStrength > 0.001) {
    vec2 q = (p.xy - uSpotCenter) / uSpotSize;
    float spot = 1.0 - smoothstep(0.7, 1.08, length(q));
    col = mix(col, uSpotColor, spot * uSpotStrength);
  }

  if (uPoleStrength > 0.001) {
    float capEdge = p.y + (noise3(p * 6.0 + vec3(3.7)) - 0.5) * 0.08;
    float cap = smoothstep(uPoleEdge, uPoleEdge + 0.06, capEdge);
    col = mix(col, uPoleColor, cap * uPoleStrength);
  }

  float facing = clamp(vNormalView.z, 0.0, 1.0);
  float limb = smoothstep(0.0, 0.58, facing);
  col *= mix(0.62, 1.18, limb);
  col = mix(col * vec3(0.8, 0.8, 0.86), col, limb);

  gl_FragColor = vec4(col, 1.0);
}
`;

const MARS_FRAGMENT = `
precision highp float;
varying vec3 vLocal;
varying vec3 vNormalView;

float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.55;
  for (int i = 0; i < 4; i++) {
    s += noise3(p) * a;
    p *= 2.07;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 p = normalize(vLocal);
  float n = fbm3(p * 2.7 + vec3(4.1, 1.7, 8.3));
  float fine = noise3(p * 12.0) - 0.5;

  // Rusty orange regolith with darker basalt patches and bright dust.
  vec3 col = mix(vec3(0.64, 0.22, 0.13), vec3(0.9, 0.43, 0.23), clamp(n * 1.45 + fine * 0.35, 0.0, 1.0));
  float dark = smoothstep(0.56, 0.72, n);
  col = mix(col, vec3(0.38, 0.14, 0.11), dark * 0.62);
  col = mix(col, vec3(0.95, 0.56, 0.34), smoothstep(0.32, 0.12, n) * 0.3);

  // Pale polar ice cap, slightly ragged instead of a perfect circle.
  float capEdge = p.y + (noise3(p * 6.5 + vec3(9.0)) - 0.5) * 0.1;
  float cap = smoothstep(0.76, 0.88, capEdge);
  col = mix(col, vec3(0.98, 0.92, 0.84), cap * 0.88);

  float facing = clamp(vNormalView.z, 0.0, 1.0);
  float limb = smoothstep(0.0, 0.58, facing);
  col *= mix(0.66, 1.16, limb);
  col = mix(col * vec3(0.82, 0.72, 0.68), col, limb);

  gl_FragColor = vec4(col, 1.0);
}
`;

function directionFromAzEl(azDeg: number, elDeg: number) {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    -Math.cos(az) * Math.cos(el),
  );
}

function makeSoftGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,255,255,0.95)");
    gradient.addColorStop(0.2, "rgba(255,255,255,0.62)");
    gradient.addColorStop(0.46, "rgba(255,255,255,0.24)");
    gradient.addColorStop(0.75, "rgba(255,255,255,0.07)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Four-point star glint so planets read as bright, crisp beacons from afar. */
function makeStarFlareTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.translate(size / 2, size / 2);

    const drawRay = (angle: number, halfLength: number, halfWidth: number, strength: number) => {
      ctx.save();
      ctx.rotate(angle);
      const gradient = ctx.createLinearGradient(-halfLength, 0, halfLength, 0);
      gradient.addColorStop(0, "rgba(255,255,255,0)");
      gradient.addColorStop(0.38, `rgba(255,255,255,${strength * 0.22})`);
      gradient.addColorStop(0.5, `rgba(255,255,255,${strength})`);
      gradient.addColorStop(0.62, `rgba(255,255,255,${strength * 0.22})`);
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(-halfLength, 0);
      ctx.lineTo(0, -halfWidth);
      ctx.lineTo(halfLength, 0);
      ctx.lineTo(0, halfWidth);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // Diagonal secondary spikes first, then the long cardinal rays.
    drawRay(Math.PI / 4, 58, 3.2, 0.5);
    drawRay(-Math.PI / 4, 58, 3.2, 0.5);
    drawRay(0, 122, 5.5, 0.9);
    drawRay(Math.PI / 2, 122, 5.5, 0.9);

    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 48);
    core.addColorStop(0, "rgba(255,255,255,0.95)");
    core.addColorStop(0.35, "rgba(255,255,255,0.5)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function addGlow(
  group: THREE.Group,
  texture: THREE.Texture,
  position: THREE.Vector3,
  color: string,
  size: number,
  opacity: number,
) {
  const material = new THREE.SpriteMaterial({
    map: texture,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.copy(position);
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 1;
  sprite.userData.planetLight = "glow";
  group.add(sprite);
}

function addStarFlare(
  group: THREE.Group,
  texture: THREE.Texture,
  position: THREE.Vector3,
  color: string,
  size: number,
  opacity: number,
) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  sprite.position.copy(position);
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 1;
  sprite.userData.planetLight = "flare";
  group.add(sprite);
}

type Vec3Tuple = [number, number, number];

type OuterPlanetConfig = {
  az: number;
  el: number;
  radius: number;
  colorA: Vec3Tuple;
  colorB: Vec3Tuple;
  colorC: Vec3Tuple;
  bandFreq: number;
  bandAmp: number;
  noiseScale: number;
  mottle: number;
  craters?: number;
  spotColor?: Vec3Tuple;
  spotCenter?: [number, number];
  spotSize?: [number, number];
  spotStrength?: number;
  rotateZ?: number;
  rotateX?: number;
  glowColor: string;
  glowSize: number;
  glowOpacity: number;
  flareSize: number;
  flareOpacity: number;
  ring?: {
    inner: number;
    outer: number;
    opacity: number;
    colorA: Vec3Tuple;
    colorB: Vec3Tuple;
    colorHi: Vec3Tuple;
  };
};

const addOuterPlanet = (
  group: THREE.Group,
  glowTexture: THREE.Texture,
  flareTexture: THREE.Texture,
  cameraPosition: THREE.Vector3,
  cfg: OuterPlanetConfig,
) => {
  const pos = directionFromAzEl(cfg.az, cfg.el).multiplyScalar(PLANET_DISTANCE);
  const planet = new THREE.Group();
  planet.position.copy(pos);
  planet.lookAt(cameraPosition);
  planet.rotateZ(cfg.rotateZ ?? 0);
  planet.rotateX(cfg.rotateX ?? 0);

  const material = new THREE.ShaderMaterial({
    vertexShader: PLANET_VERTEX,
    fragmentShader: OUTER_PLANET_FRAGMENT,
    uniforms: {
      uColorA: { value: new THREE.Vector3(...cfg.colorA) },
      uColorB: { value: new THREE.Vector3(...cfg.colorB) },
      uColorC: { value: new THREE.Vector3(...cfg.colorC) },
      uBandFreq: { value: cfg.bandFreq },
      uBandAmp: { value: cfg.bandAmp },
      uNoiseScale: { value: cfg.noiseScale },
      uMottle: { value: cfg.mottle },
      uCraters: { value: cfg.craters ?? 0 },
      uSpotColor: {
        value: new THREE.Vector3(...(cfg.spotColor ?? ([0, 0, 0] as Vec3Tuple))),
      },
      uSpotCenter: {
        value: new THREE.Vector2(...(cfg.spotCenter ?? ([0, 0] as [number, number]))),
      },
      uSpotSize: {
        value: new THREE.Vector2(...(cfg.spotSize ?? ([1, 1] as [number, number]))),
      },
      uSpotStrength: { value: cfg.spotStrength ?? 0 },
      uPoleColor: { value: new THREE.Vector3(0, 0, 0) },
      uPoleStrength: { value: 0 },
      uPoleEdge: { value: 0.8 },
    },
    fog: false,
  });

  planet.add(
    new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 44, 30), material),
  );

  if (cfg.ring) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(cfg.ring.inner, cfg.ring.outer, 64, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          uInner: { value: cfg.ring.inner },
          uOuter: { value: cfg.ring.outer },
          uOpacity: { value: cfg.ring.opacity },
          uColorInner: { value: new THREE.Vector3(...cfg.ring.colorA) },
          uColorOuter: { value: new THREE.Vector3(...cfg.ring.colorB) },
          uColorHi: { value: new THREE.Vector3(...cfg.ring.colorHi) },
        },
        vertexShader: RING_VERTEX,
        fragmentShader: RING_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        fog: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 2;
    planet.add(ring);
  }

  group.add(planet);
  addGlow(
    group,
    glowTexture,
    pos,
    cfg.glowColor,
    cfg.glowSize,
    cfg.glowOpacity,
  );
  addStarFlare(
    group,
    flareTexture,
    pos,
    cfg.glowColor,
    cfg.flareSize,
    cfg.flareOpacity,
  );
};

const OUTER_PLANETS: OuterPlanetConfig[] = [
  {
    az: MERCURY_AZ,
    el: MERCURY_EL,
    radius: 0.4,
    colorA: [0.42, 0.4, 0.37],
    colorB: [0.7, 0.67, 0.61],
    colorC: [0.55, 0.52, 0.47],
    bandFreq: 3,
    bandAmp: 0.4,
    noiseScale: 4.8,
    mottle: 0.62,
    craters: 0.8,
    rotateZ: 0.3,
    rotateX: 0.1,
    glowColor: "#e6e1d6",
    glowSize: 3.2,
    glowOpacity: 0.36,
    flareSize: 4.0,
    flareOpacity: 0.78,
  },
  {
    az: VENUS_AZ,
    el: VENUS_EL,
    radius: 0.68,
    colorA: [0.82, 0.66, 0.34],
    colorB: [0.99, 0.92, 0.69],
    colorC: [0.95, 0.8, 0.47],
    bandFreq: 5.5,
    bandAmp: 0.5,
    noiseScale: 2.6,
    mottle: 0.48,
    rotateZ: -0.22,
    rotateX: 0.08,
    glowColor: "#ffe4ad",
    glowSize: 5.2,
    glowOpacity: 0.46,
    flareSize: 5.6,
    flareOpacity: 0.85,
  },
  {
    az: JUPITER_AZ,
    el: JUPITER_EL,
    radius: 1.08,
    colorA: [0.62, 0.42, 0.27],
    colorB: [0.97, 0.88, 0.69],
    colorC: [0.82, 0.6, 0.39],
    bandFreq: 18.5,
    bandAmp: 0.85,
    noiseScale: 3.2,
    mottle: 0.38,
    spotColor: [0.83, 0.36, 0.22],
    spotCenter: [0.3, -0.22],
    spotSize: [0.27, 0.15],
    spotStrength: 0.86,
    rotateZ: -0.12,
    rotateX: 0.05,
    glowColor: "#ffe6bd",
    glowSize: 6.0,
    glowOpacity: 0.42,
    flareSize: 6.8,
    flareOpacity: 0.8,
  },
  {
    az: URANUS_AZ,
    el: URANUS_EL,
    radius: 0.58,
    colorA: [0.43, 0.72, 0.75],
    colorB: [0.78, 0.95, 0.95],
    colorC: [0.6, 0.85, 0.87],
    bandFreq: 6.5,
    bandAmp: 0.22,
    noiseScale: 2.2,
    mottle: 0.18,
    rotateZ: 0.32,
    rotateX: 0.95,
    glowColor: "#a8f2f2",
    glowSize: 4.2,
    glowOpacity: 0.4,
    flareSize: 4.6,
    flareOpacity: 0.8,
    ring: {
      inner: 0.74,
      outer: 1.02,
      opacity: 0.5,
      colorA: [0.55, 0.8, 0.82],
      colorB: [0.5, 0.74, 0.8],
      colorHi: [0.86, 0.98, 1],
    },
  },
  {
    az: NEPTUNE_AZ,
    el: NEPTUNE_EL,
    radius: 0.56,
    colorA: [0.18, 0.34, 0.72],
    colorB: [0.38, 0.62, 0.92],
    colorC: [0.25, 0.43, 0.8],
    bandFreq: 10,
    bandAmp: 0.34,
    noiseScale: 3,
    mottle: 0.3,
    spotColor: [0.09, 0.16, 0.44],
    spotCenter: [-0.2, 0.22],
    spotSize: [0.17, 0.11],
    spotStrength: 0.75,
    rotateZ: -0.3,
    rotateX: 0.1,
    glowColor: "#7aa8ff",
    glowSize: 4.2,
    glowOpacity: 0.42,
    flareSize: 4.8,
    flareOpacity: 0.82,
  },
];

type PlanetLabel = {
  name: string;
  pos: THREE.Vector3;
  label: THREE.Mesh;
  labelTexture: THREE.CanvasTexture;
  labelAnchor: THREE.Vector3;
  labelTilt: number;
  show: number;
};

const PLANET_LABEL_LIFT = 1.5;

export type PlanetsHandle = {
  group: THREE.Group;
  update: (
    elapsed: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
  ) => void;
  near: (
    ndcX: number,
    ndcY: number,
    camera: THREE.PerspectiveCamera,
  ) => boolean;
  pickAt: (
    ndcX: number,
    ndcY: number,
    camera: THREE.PerspectiveCamera,
  ) => PlanetId | null;
  dispose: () => void;
};

export function createPlanets(cameraPosition: THREE.Vector3): PlanetsHandle {
  const group = new THREE.Group();
  group.name = "planets";
  const glowTexture = makeSoftGlowTexture();
  const flareTexture = makeStarFlareTexture();

  // ---- Saturn: tilted globe with a concentric ring system ----
  const saturnPos = directionFromAzEl(SATURN_AZ, SATURN_EL).multiplyScalar(PLANET_DISTANCE);
  const saturn = new THREE.Group();
  saturn.position.copy(saturnPos);
  saturn.lookAt(cameraPosition);
  saturn.rotateZ(0.3);
  saturn.rotateX(0.48);

  const SATURN_RADIUS = 0.45;
  const saturnGlobe = new THREE.Mesh(
    new THREE.SphereGeometry(SATURN_RADIUS, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: PLANET_VERTEX,
      fragmentShader: SATURN_FRAGMENT,
      fog: false,
    }),
  );
  saturn.add(saturnGlobe);

  const ringInner = 0.56;
  const ringOuter = 0.9;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(ringInner, ringOuter, 72, 2),
    new THREE.ShaderMaterial({
      uniforms: {
        uInner: { value: ringInner },
        uOuter: { value: ringOuter },
        uOpacity: { value: 0.9 },
        uColorInner: { value: new THREE.Vector3(0.94, 0.82, 0.61) },
        uColorOuter: { value: new THREE.Vector3(0.78, 0.62, 0.44) },
        uColorHi: { value: new THREE.Vector3(0.99, 0.93, 0.8) },
      },
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      fog: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 2;
  saturn.add(ring);
  group.add(saturn);

  addGlow(group, glowTexture, saturnPos, "#f7d68f", 4.6, 0.38);
  addStarFlare(group, flareTexture, saturnPos, "#f7d68f", 5.4, 0.84);

  // ---- Mars: rusty globe with dark maria and a pale north cap ----
  const marsPos = directionFromAzEl(MARS_AZ, MARS_EL).multiplyScalar(PLANET_DISTANCE);
  const mars = new THREE.Group();
  mars.position.copy(marsPos);
  mars.lookAt(cameraPosition);
  mars.rotateZ(0.34);
  mars.rotateX(-0.12);

  const marsGlobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 44, 30),
    new THREE.ShaderMaterial({
      vertexShader: PLANET_VERTEX,
      fragmentShader: MARS_FRAGMENT,
      fog: false,
    }),
  );
  mars.add(marsGlobe);
  group.add(mars);

  addGlow(group, glowTexture, marsPos, "#ff9a6b", 5.6, 0.42);
  addStarFlare(group, flareTexture, marsPos, "#ff9a6b", 6.2, 0.86);

  // ---- Mercury, Venus, Jupiter, Uranus and Neptune ----
  OUTER_PLANETS.forEach((cfg) =>
    addOuterPlanet(group, glowTexture, flareTexture, cameraPosition, cfg),
  );

  // Halo and starlight flare are tuned for the wide sky; let them step back
  // when the telescope zooms onto the large discs.
  const lights: Array<{
    sprite: THREE.Sprite;
    baseSize: number;
    baseOpacity: number;
    kind: "glow" | "flare";
  }> = [];
  group.traverse((obj) => {
    const kind = obj.userData.planetLight as "glow" | "flare" | undefined;
    if (!kind || !(obj instanceof THREE.Sprite)) return;
    lights.push({
      sprite: obj,
      baseSize: obj.scale.x,
      baseOpacity: (obj.material as THREE.SpriteMaterial).opacity,
      kind,
    });
  });

  // ---- Handwritten name tags, revealed by tapping a planet ----
  const labelDefs: Array<{
    id: PlanetId;
    name: string;
    az: number;
    el: number;
  }> = [
    { id: "saturn", name: "Saturno", az: SATURN_AZ, el: SATURN_EL },
    { id: "mars", name: "Marte", az: MARS_AZ, el: MARS_EL },
    { id: "mercury", name: "Mercúrio", az: MERCURY_AZ, el: MERCURY_EL },
    { id: "venus", name: "Vênus", az: VENUS_AZ, el: VENUS_EL },
    { id: "jupiter", name: "Júpiter", az: JUPITER_AZ, el: JUPITER_EL },
    { id: "uranus", name: "Urano", az: URANUS_AZ, el: URANUS_EL },
    { id: "neptune", name: "Netuno", az: NEPTUNE_AZ, el: NEPTUNE_EL },
  ];
  const labelTextures: THREE.CanvasTexture[] = [];
  let disposed = false;

  const labels: PlanetLabel[] = labelDefs.map((def, index) => {
    const direction = directionFromAzEl(def.az, def.el);
    const az = def.az * DEG;
    const el = def.el * DEG;
    const north = new THREE.Vector3(
      -Math.sin(az) * Math.sin(el),
      Math.cos(el),
      Math.cos(az) * Math.sin(el),
    ).normalize();
    const labelAnchor = direction
      .clone()
      .addScaledVector(north, Math.tan(PLANET_LABEL_LIFT * DEG))
      .normalize()
      .multiplyScalar(PLANET_DISTANCE - 1.2);

    const canvas = document.createElement("canvas");
    canvas.width = NAME_TAG_CANVAS_W;
    canvas.height = NAME_TAG_CANVAS_H;
    const labelTexture = new THREE.CanvasTexture(canvas);
    labelTexture.colorSpace = THREE.LinearSRGBColorSpace;
    labelTexture.generateMipmaps = false;
    labelTexture.minFilter = THREE.LinearFilter;
    labelTexture.magFilter = THREE.LinearFilter;
    drawNameTag(canvas, labelTexture, def.name);
    labelTextures.push(labelTexture);

    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: labelTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    label.scale.set(NAME_TAG_WIDTH, NAME_TAG_HEIGHT, 1);
    label.renderOrder = 12;
    label.visible = false;
    group.add(label);

    return {
      name: def.name,
      pos: direction.multiplyScalar(PLANET_DISTANCE),
      label,
      labelTexture,
      labelAnchor,
      labelTilt: index % 2 === 0 ? -0.045 : 0.035,
      show: 0,
    };
  });
  const planetIds = labelDefs.map((def) => def.id);

  if (typeof document !== "undefined" && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (disposed) return;
      labels.forEach((p) => {
        const canvas = p.labelTexture.image as HTMLCanvasElement | undefined;
        if (canvas) drawNameTag(canvas, p.labelTexture, p.name);
      });
    });
  }

  let selected = -1;
  const projected = new THREE.Vector3();
  const hitIndex = (
    x: number,
    y: number,
    camera: THREE.PerspectiveCamera,
    radius: number,
  ) => {
    camera.updateMatrixWorld();
    let best = -1;
    let bestDist = radius * radius;
    labels.forEach((p, index) => {
      const testPoints = p.label.visible ? [p.pos, p.labelAnchor] : [p.pos];
      testPoints.forEach((point) => {
        projected.copy(point).project(camera);
        if (projected.z > 1) return;
        const dx = (projected.x - x) * camera.aspect;
        const dy = projected.y - y;
        const distance = dx * dx + dy * dy;
        if (distance <= bestDist) {
          bestDist = distance;
          best = index;
        }
      });
    });
    return best;
  };

  const update = (
    elapsed: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
  ) => {
    const wide = THREE.MathUtils.clamp((camera.fov - 45) / 23, 0, 1);
    const close = THREE.MathUtils.clamp((45 - camera.fov) / 33, 0, 1);
    const flareFade = THREE.MathUtils.clamp((40 - camera.fov) / 18, 0, 1);
    const flareOpacity = Math.pow(1 - flareFade, 1.5);
    for (const light of lights) {
      const material = light.sprite.material as THREE.SpriteMaterial;
      if (light.kind === "flare") {
        const scale =
          light.baseSize * (1 + 0.15 * wide) * (1 - 0.45 * close);
        light.sprite.scale.set(scale, scale, 1);
        material.opacity =
          light.baseOpacity * (1 + 0.12 * wide) * flareOpacity;
      } else {
        const scale =
          light.baseSize * (1 + 0.06 * wide) * (1 - 0.5 * close);
        light.sprite.scale.set(scale, scale, 1);
        material.opacity =
          light.baseOpacity * (1 + 0.08 * wide) * (1 - 0.75 * close);
      }
      light.sprite.visible = material.opacity > 0.015;
    }

    labels.forEach((p, index) => {
      const target = index === selected ? 1 : 0;
      p.show += (target - p.show) * (1 - Math.exp(-dt * 10));
      if (target === 0 && p.show < 0.01) p.show = 0;
      if (target === 1 && p.show > 0.992) p.show = 1;
      (p.label.material as THREE.MeshBasicMaterial).opacity = p.show;
      p.label.visible = p.show > 0.01;
      if (!p.label.visible) return;
      const ease = p.show * p.show * (3 - 2 * p.show);
      const scale = 0.88 + 0.12 * ease + 0.035 * Math.sin(p.show * Math.PI);
      p.label.scale.set(NAME_TAG_WIDTH * scale, NAME_TAG_HEIGHT * scale, 1);
      p.label.position.copy(p.labelAnchor);
      p.label.position.y += Math.sin(elapsed * 1.25 + index * 1.7) * 0.18;
      p.label.quaternion.copy(camera.quaternion);
      p.label.rotateZ(p.labelTilt);
    });
  };

  const near = (x: number, y: number, camera: THREE.PerspectiveCamera) =>
    hitIndex(x, y, camera, 0.07) >= 0;
  const pickAt = (x: number, y: number, camera: THREE.PerspectiveCamera) => {
    const hit = hitIndex(x, y, camera, 0.075);
    if (hit < 0) {
      selected = -1;
      return null;
    }
    if (selected === hit) {
      selected = -1;
      return null;
    }
    selected = hit;
    return planetIds[hit] ?? null;
  };

  const dispose = () => {
    disposed = true;
    labelTextures.forEach((texture) => texture.dispose());
    glowTexture.dispose();
    flareTexture.dispose();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
  };

  return { group, update, near, pickAt, dispose };
}
