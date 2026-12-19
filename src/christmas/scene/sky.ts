import * as THREE from "three";
import { COLORS } from "../palette";
import { createSkyDomeMaterial } from "../shaders/skyMaterial";
import { createAuroraMaterial } from "../shaders/auroraMaterial";
import { createStarMaterial } from "../shaders/particleMaterial";
import { makeRng } from "../utils";
import type { SharedUniforms } from "../shaders/common";
import { createSplatMesh, type SplatSpec } from "./splats";
import { createShootingStars, type ShootingStarsHandle } from "./shootingStars";
import { createMoonGifs, type MoonGifsHandle } from "./moonGifs";

const SKY_RADIUS = 300;
const STAR_RADIUS = 246;
const MOON_DIR = new THREE.Vector3(-0.81, 0.156, -0.563).normalize();

/** Lighthouse the moon disc can be resized from the interaction layer. */
export type MoonHandle = {
  /** Centre of the disc, in world units. */
  position: THREE.Vector3;
  /** Radius of the disc at scale 1. */
  radius: number;
  /** Grows the disc; its halo follows at a slower rate. */
  setScale: (scale: number) => void;
};

const MOON_CRATER_COUNT = 14;
const MOON_VERTEX_SHADER = `
varying vec3 vLocal;
varying vec3 vNormalView;

void main() {
  vLocal = normalize(position);
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MOON_FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uCraters[${MOON_CRATER_COUNT}];
uniform float uCraterRad[${MOON_CRATER_COUNT}];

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
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += noise3(p) * a;
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 p = normalize(vLocal);
  float n = fbm3(p * 2.4 + vec3(1.7, 4.2, 2.9));
  float fine = noise3(p * 12.0) - 0.5;

  // Pale regolith with a bit of mottling.
  vec3 base = mix(vec3(0.651, 0.714, 0.886), vec3(0.784, 0.835, 0.949), clamp(0.25 + n * 0.8 + fine * 0.15, 0.0, 1.0));
  // Dark basaltic maria.
  float maria = smoothstep(0.48, 0.64, n);
  vec3 col = mix(base, vec3(0.408, 0.475, 0.702), maria * 0.8);

  // Craters: bright rim ring, darker floor.
  for (int i = 0; i < ${MOON_CRATER_COUNT}; i++) {
    float ang = acos(clamp(dot(p, normalize(uCraters[i])), -1.0, 1.0));
    float t = ang / uCraterRad[i];
    if (t < 1.2) {
      float rim = smoothstep(0.82, 0.98, t) * (1.0 - smoothstep(0.98, 1.2, t));
      float floorMask = 1.0 - smoothstep(0.55, 0.78, t);
      col = mix(col, vec3(0.906, 0.933, 1.0), rim * 0.42);
      col = mix(col, vec3(0.518, 0.588, 0.804), floorMask * 0.55);
    }
  }

  // Soft limb shading turns the disc into a sphere instead of a flat circle.
  float facing = clamp(vNormalView.z, 0.0, 1.0);
  float limb = smoothstep(0.0, 0.72, facing);
  col *= mix(0.66, 1.0, limb);
  col = mix(col * vec3(0.84, 0.88, 1.0), col, limb);

  gl_FragColor = vec4(col, 1.0);
}
`;

function createMoonMaterial(rng: ReturnType<typeof makeRng>) {
  const craterDirs: THREE.Vector3[] = [];
  const craterRad: number[] = [];
  const rot = new THREE.Euler(0.4, 0.8, 0.1);
  const invRot = new THREE.Quaternion().setFromEuler(rot).invert();
  // Bias most craters onto the hemisphere that faces the yard.
  const visibleLocal = MOON_DIR.clone().multiplyScalar(-1).applyQuaternion(invRot).normalize();
  for (let i = 0; i < MOON_CRATER_COUNT; i++) {
    let dir: THREE.Vector3;
    if (i < 9) {
      dir = visibleLocal
        .clone()
        .add(new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.9))
        .normalize();
    } else {
      dir = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    }
    craterDirs.push(dir);
    craterRad.push(i < 9 ? rng.range(0.07, 0.2) : rng.range(0.12, 0.28));
  }
  return new THREE.ShaderMaterial({
    uniforms: {
      uCraters: { value: craterDirs },
      uCraterRad: { value: craterRad },
    },
    vertexShader: MOON_VERTEX_SHADER,
    fragmentShader: MOON_FRAGMENT_SHADER,
    fog: false,
  });
}

export type AuroraLayer = {
  ribbon: THREE.Mesh;
  material: THREE.ShaderMaterial;
  width: number;
  height: number;
  phase: number;
};

export type AuroraHandle = {
  layers: AuroraLayer[];
  /** Shifts the curtain hue (0..1) and glow energy (0..1). */
  setLayer: (index: number, hue: number, touch: number) => void;
};

export type SkyResult = {
  group: THREE.Group;
  moon: MoonHandle;
  shootingStars: ShootingStarsHandle;
  moonGifs: MoonGifsHandle;
  aurora: AuroraHandle;
  /** Fades the stars, aurora and sky glow for the supernova blackout. */
  setFade: (fade: number) => void;
};

export function createSky(shared: SharedUniforms): SkyResult {
  const group = new THREE.Group();
  group.name = "sky";
  const rng = makeRng(31415926);
  const starFade = { value: 1 };
  const auroraFade = { value: 1 };
  const domeBrightness = { value: 1 };

  // ---- Dome ----
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(SKY_RADIUS, 24, 16),
    createSkyDomeMaterial(shared.uTime, domeBrightness),
  );
  dome.renderOrder = -10;
  group.add(dome);

  // ---- Stars ----
  const starCount = 780;
  const starPositions = new Float32Array(starCount * 3);
  const starColors: string[] = [];
  const aSize = new Float32Array(starCount);
  const aPhase = new Float32Array(starCount);
  const aSpeed = new Float32Array(starCount);
  const aCross = new Float32Array(starCount);

  const starPalette = [
    "#ffffff",
    "#ffffff",
    "#e7eeff",
    "#c8d5f2",
    "#fff3bf",
    "#ffe89b",
    "#a6b6e2",
    "#ff9fd8",
    "#86e3e0",
  ];

  for (let i = 0; i < starCount; i++) {
    const theta = rng.range(0, Math.PI * 2);
    const y = 0.03 + Math.pow(rng.next(), 0.75) * 0.97;
    const rxz = Math.sqrt(Math.max(0, 1 - y * y));
    const r = STAR_RADIUS * rng.range(0.96, 1.0);
    starPositions[i * 3] = Math.cos(theta) * rxz * r;
    starPositions[i * 3 + 1] = y * r;
    starPositions[i * 3 + 2] = Math.sin(theta) * rxz * r;

    const cross = rng.next() < 0.045;
    aCross[i] = cross ? 1 : 0;
    aSize[i] = cross ? rng.range(3.4, 4.8) : rng.range(1.1, 2.3);
    aPhase[i] = rng.range(0, Math.PI * 2);
    aSpeed[i] = rng.range(0.5, 2.2);
    starColors.push(cross ? rng.pick(["#fff3bf", "#ffffff", "#ff9fd8", "#86e3e0"]) : rng.pick(starPalette));
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute("aColor", new THREE.Float32BufferAttribute(
    starColors.flatMap((hex) => {
      const c = new THREE.Color(hex);
      return [c.r, c.g, c.b];
    }),
    3,
  ));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  starGeo.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  starGeo.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  starGeo.setAttribute("aCross", new THREE.BufferAttribute(aCross, 1));

  const stars = new THREE.Points(starGeo, createStarMaterial(shared.uTime, starFade));
  stars.frustumCulled = false;
  stars.renderOrder = -5;
  group.add(stars);

  // ---- Moon: procedural maria and craters in its own shader ----
  const MOON_RADIUS = 15.5;
  const moonPos = MOON_DIR.clone().multiplyScalar(238);
  const moonGeo = new THREE.SphereGeometry(MOON_RADIUS, 64, 48);
  moonGeo.deleteAttribute("uv");
  const moonMat = createMoonMaterial(rng);
  const moon = new THREE.Mesh(moonGeo, moonMat);
  moon.position.copy(moonPos);
  moon.rotation.set(0.4, 0.8, 0.1);
  group.add(moon);
  const moonGifs = createMoonGifs(moon, MOON_RADIUS, MOON_DIR);

  // Soft halo around the disc. It lives in its own tiny instanced mesh (instead
  // of the shared splat batch) so it can follow the moon while it grows.
  const haloSpecs: SplatSpec[] = [
    { position: moonPos.clone(), size: 22, color: COLORS.snowMid, intensity: 0.36, phase: 0.7 },
    { position: moonPos.clone(), size: 42, color: COLORS.skyLight, intensity: 0.12, phase: 1.9 },
  ];
  const halo = createSplatMesh(haloSpecs, shared.uTime);
  group.add(halo);
  const haloSize = halo.geometry.getAttribute("aSize") as THREE.InstancedBufferAttribute;

  const moonHandle: MoonHandle = {
    position: moonPos,
    radius: MOON_RADIUS,
    setScale: (scale: number) => {
      moon.scale.setScalar(scale);
      // The glow grows at a slower pace, so it stays a halo and never a wall of light.
      const grow = 1 + (scale - 1) * 0.4;
      for (let i = 0; i < haloSpecs.length; i++) {
        haloSize.array[i] = haloSpecs[i].size * grow;
      }
      haloSize.needsUpdate = true;
    },
  };

  // ---- Aurora borealis, one side of the sky (away from the moon) ----
  const auroraAz = THREE.MathUtils.degToRad(-100);
  const auroraDefs = [
    { radius: 228, y: 54, width: 350, height: 92, az: auroraAz, phase: 0, gain: 1.05 },
    { radius: 246, y: 66, width: 310, height: 96, az: auroraAz + 0.11, phase: 17.3, gain: 0.82 },
    { radius: 262, y: 60, width: 280, height: 78, az: auroraAz - 0.13, phase: 33.8, gain: 0.62 },
    { radius: 238, y: 72, width: 240, height: 70, az: auroraAz + 0.05, phase: 51.2, gain: 0.5 },
  ];
  const auroraLayers: AuroraLayer[] = [];
  for (const def of auroraDefs) {
    const material = createAuroraMaterial(shared.uTime, def.phase, def.gain, auroraFade);
    const ribbon = new THREE.Mesh(
      new THREE.PlaneGeometry(def.width, def.height, 56, 14),
      material,
    );
    ribbon.position.set(Math.cos(def.az) * def.radius, def.y, Math.sin(def.az) * def.radius);
    ribbon.lookAt(0, 45, 0);
    ribbon.renderOrder = -6;
    group.add(ribbon);
    auroraLayers.push({ ribbon, material, width: def.width, height: def.height, phase: def.phase });
  }
  const aurora: AuroraHandle = {
    layers: auroraLayers,
    setLayer: (index, hue, touch) => {
      const layer = auroraLayers[index];
      if (!layer) return;
      layer.material.uniforms.uHue.value = hue;
      layer.material.uniforms.uTouch.value = touch;
    },
  };

  // ---- Shooting stars, aimed at whatever the camera is looking at ----
  const shootingStars = createShootingStars(shared);
  group.add(shootingStars.group);

  const setFade = (fade: number) => {
    const k = Math.max(0, Math.min(1, fade));
    starFade.value = k;
    auroraFade.value = k;
    domeBrightness.value = 0.22 + 0.78 * k;
  };

  return { group, moon: moonHandle, shootingStars, moonGifs, aurora, setFade };
}

/** Direction of the visible moon disc. */
export const MOON_DIRECTION = MOON_DIR;

/**
 * Direction used for shading. Slightly higher than the disc so the snow
 * still catches a strong moonlit key even with the low moon.
 */
export const MOONLIGHT_DIR = new THREE.Vector3(MOON_DIR.x, 0.62, MOON_DIR.z).normalize();
