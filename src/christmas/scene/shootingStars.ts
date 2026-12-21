import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";
import { clamp01, makeRng, smoothstep } from "../utils";
import { isInOpenSky, viewPointOnSphere } from "../view";

/** Slightly inside the star field, so a meteor glides in front of the stars. */
const METEOR_RADIUS = 234;
const TRAIL_DOTS = 44;
const MAX_METEORS = 3;
const MAX_BURSTS = 3;
const BURST_SPARKS = 30;

const VERTEX_SHADER = `
uniform float uTime;
uniform vec3 uHead;
uniform vec3 uDir;
uniform vec3 uSide;
uniform float uTail;
uniform float uFade;
uniform float uSize;

attribute float aSeed;

varying float vAlpha;
varying float vT;
varying float vSeed;

void main() {
  // position.x carries the trail parameter: 0 at the head, 1 at the tail end.
  float t = position.x;
  // The tail bows slightly to one side so the streak sweeps instead of
  // looking like a stiff ruler line.
  vec3 p = uHead - uDir * (uTail * t) + uSide * (uTail * 0.16 * t * t);
  // Two travelling waves: a steady ribbon shimmer plus per-dot sparkle.
  float wave = 0.82 + 0.18 * sin(uTime * 18.0 - t * 32.0 + aSeed * 23.0);
  float twinkle = 0.62 + 0.38 * sin(uTime * 50.0 + aSeed * 57.0);
  float env = pow(1.0 - t, 1.25);
  vAlpha = uFade * env * wave * mix(1.0, twinkle, smoothstep(0.06, 0.34, t));
  vT = t;
  vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float headBoost = smoothstep(0.14, 0.0, t);
  float taper = pow(1.0 - t, 0.85);
  // Slender needle body, only the head swells into a star.
  gl_PointSize = uSize * (0.2 + 0.62 * taper) * (1.0 + 0.9 * headBoost);
}
`;

const FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uTailColor;

varying float vAlpha;
varying float vT;
varying float vSeed;

void main() {
  if (vAlpha < 0.015) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float r = max(0.0, 1.0 - d);
  float halo = pow(r, 3.0);
  float glow = pow(r, 1.55) * 0.18;
  float core = exp(-d * d * 11.0);
  // Four-point glint, strongest on the head so it reads as a real star.
  float head = smoothstep(0.2, 0.0, vT);
  vec2 q = abs(c) / 0.5;
  float vSpike = exp(-q.x * 11.0) * pow(max(0.0, 1.0 - q.y), 2.6);
  float hSpike = exp(-q.y * 11.0) * pow(max(0.0, 1.0 - q.x), 2.6);
  float diag = 0.16 * (exp(-abs(q.x - q.y) * 14.0) + exp(-abs(q.x + q.y) * 14.0)) * pow(r, 1.2);
  float glint = (vSpike + hSpike + diag) * head;
  // Head runs white-hot, the body blends into the chosen tint, the long tail
  // deepens into a saturated ember before it dissolves.
  vec3 hot = vec3(1.0, 0.985, 0.94);
  vec3 pale = mix(hot, uTailColor, 0.35);
  vec3 deep = uTailColor * 0.85;
  vec3 col = mix(pale, uTailColor, smoothstep(0.0, 0.35, vT));
  col = mix(col, deep, smoothstep(0.45, 1.0, vT));
  col = mix(col, hot, clamp(core * 0.9 + glint * 0.7, 0.0, 1.0));
  float alpha = (halo * 0.45 + glow + core * 0.95 + glint * 1.15) * vAlpha;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (0.6 + 0.75 * alpha), alpha);
}
`;

const BURST_VERTEX = `
uniform float uAge;
uniform float uLife;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;

attribute vec2 aDir;
attribute float aKind;
attribute float aSize;
attribute float aSeed;

varying float vKind;
varying float vAlpha;
varying float vT;
varying float vSeed;

void main() {
  float k = clamp(uAge / uLife, 0.0, 1.0);
  float ease = 1.0 - pow(1.0 - k, 2.6);
  float radius = 0.0;
  float size = 0.0;
  float alpha = 0.0;

  if (aKind < 0.5) {
    // Radial sparks flung out from the caught star.
    radius = aSize * ease * mix(0.55, 1.0, aSeed);
    size = mix(15.0, 4.0, k) * mix(0.65, 1.35, aSeed);
    alpha = (1.0 - smoothstep(0.42, 1.0, k)) * smoothstep(0.0, 0.07, k);
  } else if (aKind < 1.5) {
    // Expanding shock ring.
    radius = 0.0;
    size = mix(46.0, 200.0, ease);
    alpha = (1.0 - k) * (1.0 - k);
  } else {
    // Central wish flare.
    radius = 0.0;
    size = mix(86.0, 30.0, ease) * (1.0 + 0.18 * sin(uAge * 42.0));
    alpha = 1.0 - smoothstep(0.28, 1.0, k);
  }

  vec3 p = uCenter + uRight * (aDir.x * radius) + uUp * (aDir.y * radius);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size;
  vKind = aKind;
  vAlpha = alpha;
  vT = k;
  vSeed = aSeed;
}
`;

const BURST_FRAGMENT = `
precision highp float;
uniform vec3 uColor;

varying float vKind;
varying float vAlpha;
varying float vT;
varying float vSeed;

void main() {
  if (vAlpha < 0.02) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  vec3 hot = vec3(1.0, 0.98, 0.94);
  float alpha;

  if (vKind < 0.5) {
    // Spark: tiny four-point glint.
    float r = max(0.0, 1.0 - d);
    float glow = pow(r, 2.2);
    vec2 q = abs(c) / 0.5;
    float vSpike = exp(-q.x * 16.0) * pow(max(0.0, 1.0 - q.y), 2.0);
    float hSpike = exp(-q.y * 16.0) * pow(max(0.0, 1.0 - q.x), 2.0);
    float core = exp(-d * d * 10.0);
    alpha = clamp((glow * 0.55 + core * 0.9 + (vSpike + hSpike) * 0.9) * vAlpha, 0.0, 1.0);
    vec3 col = mix(uColor, hot, clamp(core * 0.8 + (vSpike + hSpike) * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * (0.6 + 0.7 * alpha), alpha);
  } else if (vKind < 1.5) {
    // Ring: thin soft shockwave at a fixed radius inside the growing point.
    float ring = smoothstep(0.2, 0.0, abs(d - 0.8));
    alpha = ring * vAlpha * 0.85;
    if (alpha < 0.02) discard;
    vec3 col = mix(uColor, hot, 0.55);
    gl_FragColor = vec4(col, alpha);
  } else {
    // Core: big four-point wish star that blossoms then settles.
    float r = max(0.0, 1.0 - d);
    vec2 q = abs(c) / 0.5;
    float vSpike = exp(-q.x * 10.0) * pow(max(0.0, 1.0 - q.y), 2.4);
    float hSpike = exp(-q.y * 10.0) * pow(max(0.0, 1.0 - q.x), 2.4);
    float diag = exp(-abs(q.x - q.y) * 12.0) + exp(-abs(q.x + q.y) * 12.0);
    float glow = pow(r, 2.6);
    float core = exp(-d * d * 7.0);
    alpha = clamp((glow * 0.7 + core + (vSpike + hSpike) * 0.85 + diag * 0.22 * (1.0 - vT)) * vAlpha, 0.0, 1.0);
    vec3 col = mix(uColor, hot, clamp(core * 0.8 + (vSpike + hSpike) * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * (0.65 + 0.7 * alpha), alpha);
  }
}
`;

type Meteor = {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  life: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  dir: THREE.Vector3;
  side: THREE.Vector3;
  head: THREE.Vector3;
  tail: number;
};

type Burst = {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  life: number;
};

export type ShootingStarsHandle = {
  group: THREE.Group;
  /** Needs the live camera: paths are laid out inside whatever the view shows. */
  update: (dt: number, camera: THREE.PerspectiveCamera) => void;
  /** True when a screen point touches a live meteor (head or bright tail). */
  near: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => boolean;
  /** Catches a meteor under the screen point; true when one was caught. */
  catchAt: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => boolean;
};

const TAIL_COLORS = ["#bcd6ff", "#ffe89b", "#d7ecff", "#9fe4f2", "#ffd1ec"];

export function createShootingStars(shared: SharedUniforms): ShootingStarsHandle {
  const group = new THREE.Group();
  group.name = "shootingStars";
  const rng = makeRng(20251225);

  // One shared strip of dots: position.x = trail parameter (0 head .. 1 tail).
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(TRAIL_DOTS * 3);
  const seeds = new Float32Array(TRAIL_DOTS);
  for (let i = 0; i < TRAIL_DOTS; i++) {
    positions[i * 3] = i / (TRAIL_DOTS - 1);
    seeds[i] = rng.next();
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

  const pool: Meteor[] = [];
  for (let i = 0; i < MAX_METEORS; i++) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uHead: { value: new THREE.Vector3() },
        uDir: { value: new THREE.Vector3(0, -1, 0) },
        uSide: { value: new THREE.Vector3(1, 0, 0) },
        uTail: { value: 20 },
        uFade: { value: 0 },
        uSize: { value: 10 },
        uTailColor: { value: new THREE.Color("#bcd6ff") },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 2;
    points.visible = false;
    group.add(points);
    pool.push({
      points,
      material,
      active: false,
      age: 0,
      life: 1,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      dir: new THREE.Vector3(0, -1, 0),
      side: new THREE.Vector3(1, 0, 0),
      head: new THREE.Vector3(),
      tail: 20,
    });
  }

  // Burst geometry: index 0 = core flare, 1 = shock ring, rest = sparks.
  const burstGeometry = new THREE.BufferGeometry();
  const sparkCount = BURST_SPARKS + 2;
  const burstPositions = new Float32Array(sparkCount * 3);
  const burstDirs = new Float32Array(sparkCount * 2);
  const burstKinds = new Float32Array(sparkCount);
  const burstSizes = new Float32Array(sparkCount);
  const burstSeeds = new Float32Array(sparkCount);
  burstKinds[0] = 2;
  burstKinds[1] = 1;
  burstSeeds[0] = rng.next();
  burstSeeds[1] = rng.next();
  for (let i = 0; i < BURST_SPARKS; i++) {
    const idx = i + 2;
    // Spread directions evenly around the circle with a little jitter so the
    // burst reads as a celebration, not a perfect dandelion.
    const angle = (i / BURST_SPARKS) * Math.PI * 2 + rng.range(-0.16, 0.16);
    burstDirs[idx * 2] = Math.cos(angle);
    burstDirs[idx * 2 + 1] = Math.sin(angle);
    burstKinds[idx] = 0;
    burstSizes[idx] = rng.range(38, 92);
    burstSeeds[idx] = rng.next();
  }
  burstGeometry.setAttribute("position", new THREE.BufferAttribute(burstPositions, 3));
  burstGeometry.setAttribute("aDir", new THREE.BufferAttribute(burstDirs, 2));
  burstGeometry.setAttribute("aKind", new THREE.BufferAttribute(burstKinds, 1));
  burstGeometry.setAttribute("aSize", new THREE.BufferAttribute(burstSizes, 1));
  burstGeometry.setAttribute("aSeed", new THREE.BufferAttribute(burstSeeds, 1));

  const bursts: Burst[] = [];
  for (let i = 0; i < MAX_BURSTS; i++) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uAge: { value: 0 },
        uLife: { value: 0.95 },
        uCenter: { value: new THREE.Vector3() },
        uRight: { value: new THREE.Vector3(1, 0, 0) },
        uUp: { value: new THREE.Vector3(0, 1, 0) },
        uColor: { value: new THREE.Color("#bcd6ff") },
      },
      vertexShader: BURST_VERTEX,
      fragmentShader: BURST_FRAGMENT,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const points = new THREE.Points(burstGeometry, material);
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.visible = false;
    group.add(points);
    bursts.push({ points, material, active: false, age: 0, life: 0.95 });
  }

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const tmpColor = new THREE.Color();
  const WISH_GLOW = new THREE.Color("#fff7d6");

  const spawnBurst = (position: THREE.Vector3, camera: THREE.PerspectiveCamera, color: THREE.Color) => {
    const burst = bursts.find((b) => !b.active) ?? bursts[0];
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    right.set(e[0], e[1], e[2]).normalize();
    up.set(e[4], e[5], e[6]).normalize();
    const u = burst.material.uniforms;
    u.uCenter.value.copy(position);
    u.uRight.value.copy(right);
    u.uUp.value.copy(up);
    // Lift the tint toward a brighter wish-glow so the click reads instantly.
    tmpColor.copy(color).lerp(WISH_GLOW, 0.35);
    u.uColor.value.copy(tmpColor);
    u.uAge.value = 0;
    u.uLife.value = 0.95;
    burst.age = 0;
    burst.life = 0.95;
    burst.active = true;
    burst.points.visible = true;
  };

  // A screen-space diagonal that starts and ends inside the visible frame.
  // Both ends sit in the frustum, and the frustum is convex, so the whole
  // flight stays on screen.
  const samplePath = () => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const sx = rng.range(-0.86, 0.86);
      const sy = rng.range(0.34, 0.92);
      const side = rng.next() < 0.5 ? -1 : 1;
      const angle = rng.range(0.3, 0.78); // radians below the horizontal of the screen
      const length = rng.range(0.55, 1.0);
      const ex = sx + side * Math.cos(angle) * length;
      const ey = sy - Math.sin(angle) * length;
      if (ex < -0.92 || ex > 0.92 || ey < 0.18) continue;
      return { sx, sy, ex, ey };
    }
    return null;
  };

  const startMeteor = (meteor: Meteor, camera: THREE.PerspectiveCamera) => {
    // Lay the flight out against the live camera pose; skip the spawn if this
    // view shows no sky at all (e.g. camera tilted down onto the diorama).
    for (let attempt = 0; attempt < 14; attempt++) {
      const path = samplePath();
      if (!path) return false;
      viewPointOnSphere(camera, path.sx, path.sy, METEOR_RADIUS, meteor.start);
      viewPointOnSphere(camera, path.ex, path.ey, METEOR_RADIUS, meteor.end);
      if (!isInOpenSky(camera, meteor.start) || !isInOpenSky(camera, meteor.end)) continue;
      const dist = meteor.start.distanceTo(meteor.end);
      if (dist < 40) continue;

      meteor.dir.copy(meteor.end).sub(meteor.start).normalize();
      meteor.side.crossVectors(meteor.dir, worldUp);
      if (meteor.side.lengthSq() < 1e-4) meteor.side.set(1, 0, 0);
      else meteor.side.normalize();
      meteor.head.copy(meteor.start);
      meteor.tail = dist * 0.58;
      meteor.age = 0;
      meteor.life = rng.range(1.2, 1.85);
      meteor.active = true;
      const u = meteor.material.uniforms;
      u.uDir.value.copy(meteor.dir);
      u.uSide.value.copy(meteor.side);
      u.uTail.value = meteor.tail;
      u.uHead.value.copy(meteor.head);
      u.uFade.value = 0;
      u.uSize.value = rng.range(6.0, 7.6);
      u.uTailColor.value.set(rng.pick(TAIL_COLORS));
      meteor.points.visible = true;
      return true;
    }
    return false;
  };

  let clock = 0;
  let nextSpawn = 3.0;

  const update = (dt: number, camera: THREE.PerspectiveCamera) => {
    clock += dt;

    if (clock >= nextSpawn) {
      nextSpawn = clock + rng.range(6.0, 11.0);
      const free = pool.find((m) => !m.active);
      if (free) startMeteor(free, camera);
    }

    for (const meteor of pool) {
      if (!meteor.active) continue;
      meteor.age += dt;
      const k = clamp01(meteor.age / meteor.life);
      meteor.head.copy(meteor.start).lerp(meteor.end, k);
      const fade = smoothstep(0, 0.14, k) * (1 - smoothstep(0.76, 1, k));
      const u = meteor.material.uniforms;
      u.uHead.value.copy(meteor.head);
      u.uFade.value = fade;
      // Draw the tail out as it sets off, so it never pokes behind the spawn.
      u.uTail.value = meteor.tail * (0.35 + 0.65 * smoothstep(0, 0.2, k));
      if (k >= 1) {
        meteor.active = false;
        meteor.points.visible = false;
      }
    }

    for (const burst of bursts) {
      if (!burst.active) continue;
      burst.age += dt;
      burst.material.uniforms.uAge.value = burst.age;
      if (burst.age >= burst.life) {
        burst.active = false;
        burst.points.visible = false;
      }
    }
  };

  const projected = new THREE.Vector3();
  const pointNear = (
    meteor: Meteor,
    camera: THREE.PerspectiveCamera,
    ndcX: number,
    ndcY: number,
  ) => {
    // Sample the head and the bright stretch of the tail so a tap anywhere on
    // the streak counts.
    for (let i = 0; i <= 5; i++) {
      const t = (i / 5) * 0.72;
      projected.copy(meteor.head).addScaledVector(meteor.dir, -meteor.tail * t);
      projected.project(camera);
      if (projected.z > 1) continue;
      const dx = (projected.x - ndcX) * camera.aspect;
      const dy = projected.y - ndcY;
      if (dx * dx + dy * dy < 0.15 * 0.15) return true;
    }
    return false;
  };

  const near = (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    for (const meteor of pool) {
      if (!meteor.active) continue;
      if (pointNear(meteor, camera, ndcX, ndcY)) return true;
    }
    return false;
  };

  const catchAt = (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    for (const meteor of pool) {
      if (!meteor.active) continue;
      if (!pointNear(meteor, camera, ndcX, ndcY)) continue;
      // The caught star bursts into a glowing wish right where it was.
      spawnBurst(
        meteor.head,
        camera,
        meteor.material.uniforms.uTailColor.value as THREE.Color,
      );
      meteor.active = false;
      meteor.points.visible = false;
      // A caught wish clears the sky for a beat before the next one is sent.
      nextSpawn = Math.max(nextSpawn, clock + rng.range(1.4, 2.6));
      return true;
    }
    return false;
  };

  return { group, update, near, catchAt };
}
