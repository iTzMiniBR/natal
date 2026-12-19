import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";
import { clamp01, makeRng, smoothstep } from "../utils";
import { isInOpenSky, viewPointOnSphere } from "../view";

/** Slightly inside the star field, so a meteor glides in front of the stars. */
const METEOR_RADIUS = 234;
const TRAIL_DOTS = 20;
const MAX_METEORS = 3;

const VERTEX_SHADER = `
uniform float uTime;
uniform vec3 uHead;
uniform vec3 uDir;
uniform float uTail;
uniform float uFade;
uniform float uSize;

attribute float aSeed;

varying float vAlpha;
varying float vT;

void main() {
  // position.x carries the trail parameter: 0 at the head, 1 at the tail end.
  float t = position.x;
  vec3 p = uHead - uDir * (uTail * t);
  float twinkle = 0.84 + 0.16 * sin(uTime * 38.0 + aSeed * 30.0);
  vAlpha = uFade * pow(1.0 - t, 1.5) * twinkle;
  vT = t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (1.0 - 0.72 * t);
}
`;

const FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uTailColor;

varying float vAlpha;
varying float vT;

void main() {
  if (vAlpha < 0.03) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.5);
  float hot = smoothstep(0.55, 0.0, d);
  vec3 col = mix(vec3(1.0, 0.97, 0.9), uTailColor, smoothstep(0.0, 0.5, vT));
  float a = vAlpha * (soft + hot * 0.5);
  if (a < 0.02) discard;
  gl_FragColor = vec4(col * a, a);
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
  head: THREE.Vector3;
  tail: number;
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
        uTail: { value: 20 },
        uFade: { value: 0 },
        uSize: { value: 5.5 },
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
      head: new THREE.Vector3(),
      tail: 20,
    });
  }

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
      meteor.head.copy(meteor.start);
      meteor.tail = dist * 0.26;
      meteor.age = 0;
      meteor.life = rng.range(1.15, 1.75);
      meteor.active = true;
      const u = meteor.material.uniforms;
      u.uDir.value.copy(meteor.dir);
      u.uTail.value = meteor.tail;
      u.uHead.value.copy(meteor.head);
      u.uFade.value = 0;
      u.uSize.value = rng.range(8.0, 9.8);
      u.uTailColor.value.set(rng.pick(TAIL_COLORS));
      meteor.points.visible = true;
      return true;
    }
    return false;
  };

  let clock = 0;
  let nextSpawn = 3.2;

  const update = (dt: number, camera: THREE.PerspectiveCamera) => {
    clock += dt;

    if (clock >= nextSpawn) {
      nextSpawn = clock + rng.range(7.0, 13.0);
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
      if (k >= 1) {
        meteor.active = false;
        meteor.points.visible = false;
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
