import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";
import { makeRng } from "../utils";
import { isInOpenSky, viewPointOnSphere, viewTangents } from "../view";
import { makeTextShape, type TextPoint } from "./textShape";

type BurstKind = "peony" | "ring" | "willow" | "heart" | "star" | "text";

const VOLUME_KINDS: BurstKind[] = ["heart", "star", "peony", "ring", "willow"];

type BurstSpec = {
  start: number;
  duration: number;
  /** Screen anchor (NDC) where the shell must appear; turned into a world
   *  position only when it bursts, with the camera pose of that moment. */
  anchorX: number;
  anchorY: number;
  colorA: string;
  colorB: string;
  colorC: string;
  /** Radius of the shell on screen, in NDC units along the tightest axis. */
  ndcRadius: number;
  gravity: number;
  count: number;
  kind: BurstKind;
  /** Normalized silhouette points, used by text shells. */
  shape?: TextPoint[];
  /** World-space spread, overriding the usual NDC radius for text shells. */
  spreadWorld?: number;
  /** World-space band placement (sampled in makeBurst, used when `band` is set). */
  azimuth: number;
  altitude: number;
  /** Fixed world-space burst origin, used by sign-launched rockets. */
  worldOrigin?: THREE.Vector3;
};

type ActiveBurst = {
  spec: BurstSpec;
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
};

export type FireworksBand = {
  /** Horizontal distance from the world origin where the shells burst. */
  radius: number;
  /** Lowest and highest world height of the burst centres. */
  altitude: [number, number];
  /** Half-width of the arc (radians) around the camera's heading. */
  arc: number;
};

export type FireworksOptions = {
  /** Distance from the world origin at which shells burst. */
  burstRadius?: number;
  /** NDC x range for the automatic shells. */
  anchorX?: [number, number];
  /** NDC y range for the automatic shells. */
  anchorY?: [number, number];
  /** Seconds between ambient volleys. */
  autoEvery?: [number, number];
  /** Shells per ambient volley. */
  volley?: [number, number];
  /** Multiplier applied to every shell size. */
  size?: number;
  /** Multiplier applied to the spark point size. */
  sparkSize?: number;
  /** Seconds until the first ambient volley. */
  firstAuto?: number;
  /** Upper bound of live bursts. */
  maxActive?: number;
  /** When set, bursts are placed in a world-space ring band around the origin
   *  (a capped height, ahead of the camera) instead of anchored on screen. */
  band?: FireworksBand;
  /** Additive sparks glow but stack up to white; set false to keep pure hues. */
  additive?: boolean;
};

export type TextFireworkOptions = {
  /** Half-width of the message in world units. */
  spread?: number;
  delay?: number;
  duration?: number;
  palette?: [string, string, string];
};

export type FireworksHandle = {
  group: THREE.Group;
  /** Big celebration volley (16 bursts when called with no arguments). */
  launch: (count?: number, scale?: number, spacing?: number) => void;
  /** Launches rockets from a world point that trail up into the sky and burst. */
  launchFrom: (origin: THREE.Vector3, count?: number, scale?: number) => void;
  /** One shell that blooms into a short pixel-font message. */
  launchText: (text: string, origin: THREE.Vector3, options?: TextFireworkOptions) => void;
  /** Needs the live camera so bursts always pop inside the visible sky. */
  update: (elapsed: number, camera: THREE.PerspectiveCamera) => void;
  /** Clears live and pending bursts and re-arms the ambient schedule. */
  suspend: (elapsed: number) => void;
};

/** Distance from the diorama centre at which shells burst. */
const SKY_BURST_RADIUS = 205;
const originTmp = new THREE.Vector3();
const forwardTmp = new THREE.Vector3();
const rightTmp = new THREE.Vector3();
const upTmp = new THREE.Vector3();

/** Camera right/up basis in world space, refreshed before building geometry. */
function cameraBasis(camera: THREE.PerspectiveCamera) {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  rightTmp.set(e[0], e[1], e[2]).normalize();
  upTmp.set(e[4], e[5], e[6]).normalize();
}

const FIREWORK_PALETTES: [string, string, string][] = [
  ["#ff3b6b", "#ff8ad8", "#ffd166"],
  ["#22c7e0", "#4f6bff", "#a5f3fc"],
  ["#ff5cf0", "#a855f7", "#ffb86b"],
  ["#2fbf62", "#a3e635", "#22d3ee"],
  ["#fb7185", "#f97316", "#fde047"],
  ["#4f8cff", "#c084fc", "#f472b6"],
  ["#f43f5e", "#fbbf24", "#3cb85a"],
  ["#e879f9", "#38bdf8", "#facc15"],
  ["#f2665a", "#c04aa4", "#33a5b8"],
  ["#3cb85a", "#f7c94f", "#ff9fd8"],
];

const MAX_ACTIVE = 60;
const ROCKET_TRAIL = 22;

type RocketSpec = {
  from: THREE.Vector3;
  launchAt: number;
  burstAt: number;
  flight: number;
  spec: BurstSpec;
  points: THREE.Points | null;
  geometry: THREE.BufferGeometry | null;
  target: THREE.Vector3 | null;
  ctrl: THREE.Vector3 | null;
  colorTail: THREE.Color;
};

const ROCKET_VERTEX = `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize;
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const ROCKET_FRAGMENT = `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float f = pow(1.0 - d, 1.5);
  float a = f * vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

const ROCKET_HEAD_COLOR = new THREE.Color("#fff6d8");

const VERTEX_SHADER = `
uniform float uTime;
uniform float uDuration;
uniform float uSpread;
uniform float uGravity;
uniform vec4 uOrigin;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;

attribute vec3 aDir;
attribute float aSize;
attribute float aPhase;
attribute float aScale;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float age = uTime - uOrigin.w;
  float k = clamp(age / uDuration, 0.0, 1.0);
  float ease = 1.0 - pow(1.0 - k, 2.2);
  vec3 dir = normalize(aDir + vec3(0.0001));
  float rad = uSpread * ease * aScale * (0.9 + 0.18 * fract(aPhase * 5.3));
  vec3 p = uOrigin.xyz + dir * rad;
  p.y -= uGravity * k * k * uDuration * 0.55;
  float tw = 0.68 + 0.32 * sin(age * 34.0 + aPhase * 40.0);
  vAlpha = (1.0 - smoothstep(0.52, 1.0, k)) * tw * smoothstep(0.0, 0.045, age) * 0.78;
  // Multi-color shell: each spark keeps one of three hues but glints towards
  // its neighbor through the burst, so big shells shimmer instead of sitting
  // in flat single-color clusters.
  float pick = fract(aPhase * 7.13);
  vec3 c0 = pick < 0.34 ? uColorA : pick < 0.67 ? uColorB : uColorC;
  vec3 c1 = pick < 0.34 ? uColorB : pick < 0.67 ? uColorC : uColorA;
  float glint = smoothstep(0.58, 0.96, 0.5 + 0.5 * sin(age * 7.5 + aPhase * 19.0));
  vColor = mix(c0, c1, glint * 0.38);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (1.0 - 0.12 * k) * (0.86 + 0.28 * tw);
}
`;

const FRAGMENT_SHADER = `
precision highp float;
uniform float uAdditive;
varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.03) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = max(abs(c.x), abs(c.y)) * 2.0;
  if (d > 0.47) discard;
  float edge = 1.0 - smoothstep(0.40, 0.47, d);
  float hot = 1.0 - smoothstep(0.0, 0.24, d);
  vec3 col = mix(vColor, vec3(1.0), hot * 0.16);
  float a = vAlpha * edge;
  if (a < 0.02) discard;
  gl_FragColor = uAdditive > 0.5 ? vec4(col * a, a) : vec4(col, a);
}
`;

/** 2D point on a camera-facing shape, plus its radial magnitude. */
function shapePoint(
  kind: "heart" | "star",
  i: number,
  count: number,
  rng: () => number,
): { x: number; y: number; mag: number } {
  const t = (i + rng() * 0.7) / count;
  let x: number;
  let y: number;
  if (kind === "heart") {
    const a = t * Math.PI * 2;
    x = (16 * Math.pow(Math.sin(a), 3)) / 17;
    y =
      (13 * Math.cos(a) -
        5 * Math.cos(2 * a) -
        2 * Math.cos(3 * a) -
        Math.cos(4 * a)) /
        17 +
      0.12;
  } else {
    // Walk the 10 edges of a 5-pointed star outline.
    const seg = Math.floor(t * 10) % 10;
    const local = t * 10 - Math.floor(t * 10);
    const pt = (j: number) => {
      const ang = Math.PI / 2 + (j * Math.PI) / 5;
      const r = j % 2 === 0 ? 1 : 0.42;
      return { x: Math.cos(ang) * r, y: Math.sin(ang) * r };
    };
    const a = pt(seg);
    const b = pt(seg + 1);
    x = a.x + (b.x - a.x) * local;
    y = a.y + (b.y - a.y) * local;
  }
  // Some sparks bloom inside the outline to make the silhouette read solid.
  const fill = rng() < 0.34 ? 0.25 + rng() * 0.7 : 0.97 + rng() * 0.08;
  x *= fill;
  y *= fill;
  return { x, y, mag: Math.hypot(x, y) };
}

function makeBurstGeometry(
  spec: BurstSpec,
  rng: () => number,
  sparkScale: number,
  right: THREE.Vector3,
  up: THREE.Vector3,
) {
  const positions = new Float32Array(spec.count * 3);
  const aDir = new Float32Array(spec.count * 3);
  const aSize = new Float32Array(spec.count);
  const aPhase = new Float32Array(spec.count);
  const aScale = new Float32Array(spec.count);

  // Rings are laid on the camera-facing plane (right/up) so they always read
  // as a round ring instead of a line seen edge-on.
  const ux = right.x;
  const uy = right.y;
  const uz = right.z;
  const vx = up.x;
  const vy = up.y;
  const vz = up.z;

  for (let i = 0; i < spec.count; i++) {
    let dx: number;
    let dy: number;
    let dz: number;
    let scale = 1;
    if (spec.kind === "ring") {
      const a = (i / spec.count) * Math.PI * 2 + rng() * 0.08;
      dx = ux * Math.cos(a) + vx * Math.sin(a);
      dy = uy * Math.cos(a) + vy * Math.sin(a);
      dz = uz * Math.cos(a) + vz * Math.sin(a);
    } else if (spec.kind === "text" && spec.shape) {
      // Flat camera-facing message: each spark keeps its own offset so the
      // shell reads as letters instead of a round bloom.
      const p = spec.shape[i % spec.shape.length];
      dx = ux * p.x + vx * p.y;
      dy = uy * p.x + vy * p.y;
      dz = uz * p.x + vz * p.y;
      scale = Math.max(0.001, Math.hypot(p.x, p.y));
    } else if (spec.kind === "heart" || spec.kind === "star") {
      // Flat camera-facing silhouette (heart / 5-point star).
      const p = shapePoint(spec.kind, i, spec.count, rng);
      dx = ux * p.x + vx * p.y;
      dy = uy * p.x + vy * p.y;
      dz = uz * p.x + vz * p.y;
      scale = p.mag;
    } else {
      // sphere (peony) or slightly downward-biased sphere (willow)
      const theta = rng() * Math.PI * 2;
      const z = rng() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      dx = Math.cos(theta) * r;
      dy = z;
      dz = Math.sin(theta) * r;
      if (spec.kind === "willow") dy = dy * 0.6 - 0.25;
    }
    const len = Math.hypot(dx, dy, dz) || 1;
    const phase = rng();
    aDir[i * 3] = dx / len;
    aDir[i * 3 + 1] = dy / len;
    aDir[i * 3 + 2] = dz / len;
    if (spec.kind === "text") {
      // Cancel the shader's per-spark radius jitter so pixels stay on the
      // letter strokes instead of smearing the message.
      const jitter = 0.9 + 0.18 * (phase * 5.3 - Math.floor(phase * 5.3));
      aScale[i] = scale / jitter;
    } else {
      aScale[i] = scale;
    }
    aSize[i] = (3.5 + rng() * 2.0) * sparkScale;
    aPhase[i] = phase;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aDir", new THREE.BufferAttribute(aDir, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute("aScale", new THREE.BufferAttribute(aScale, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 14, 0), 70);
  return geo;
}

export function createFireworks(
  shared: SharedUniforms,
  options: FireworksOptions = {},
): FireworksHandle {
  const group = new THREE.Group();
  group.name = "fireworks";

  const burstRadius = options.burstRadius ?? SKY_BURST_RADIUS;
  const anchorXRange = options.anchorX ?? [-0.5, 0.5];
  const anchorYRange = options.anchorY ?? [0.28, 0.56];
  const autoEvery = options.autoEvery ?? [4.5, 9.0];
  const volleyRange = options.volley ?? [2, 3];
  const sizeScale = options.size ?? 1;
  const sparkScale = options.sparkSize ?? 1;
  const firstAuto = options.firstAuto ?? 2.4;
  const maxActive = options.maxActive ?? MAX_ACTIVE;
  const band = options.band;
  const additive = options.additive ?? true;

  const r = makeRng(424242);
  const rng = r.next;
  let now = 0;
  let nextAuto = firstAuto;
  const pending: BurstSpec[] = [];
  const active: ActiveBurst[] = [];
  const rockets: RocketSpec[] = [];
  const rocketMat = new THREE.ShaderMaterial({
    vertexShader: ROCKET_VERTEX,
    fragmentShader: ROCKET_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const rocketColor = new THREE.Color();

  const makeBurst = (delay: number, scale: number, forcedKind?: BurstKind): BurstSpec => {
    // Anchor the shell inside the configured patch of the visible view, kept
    // far enough from the edges that the whole burst fits on screen.
    const anchorX = r.range(anchorXRange[0], anchorXRange[1]);
    const anchorY = r.range(anchorYRange[0], anchorYRange[1]);
    const palette =
      FIREWORK_PALETTES[Math.floor(rng() * FIREWORK_PALETTES.length) % FIREWORK_PALETTES.length];
    const kindRoll = rng();
    const kind: BurstKind =
      forcedKind ??
      (kindRoll < 0.28
        ? "peony"
        : kindRoll < 0.46
          ? "ring"
          : kindRoll < 0.58
            ? "willow"
            : kindRoll < 0.8
              ? "heart"
              : "star");
    const isShape = kind === "heart" || kind === "star";
    return {
      start: now + delay,
      duration: kind === "willow" ? 3.6 : isShape ? 3.0 : kind === "ring" ? 2.6 : 2.8,
      anchorX,
      anchorY,
      colorA: palette[0],
      colorB: palette[1],
      colorC: palette[2],
      ndcRadius:
        (isShape ? 0.34 : kind === "ring" ? 0.27 : kind === "willow" ? 0.28 : 0.31) *
        scale *
        sizeScale,
      gravity: kind === "willow" ? 5.4 : isShape ? 1.1 : 1.7,
      count: isShape ? 320 : kind === "ring" ? 270 : kind === "willow" ? 220 : 250,
      kind,
      azimuth: band ? r.range(-band.arc, band.arc) : 0,
      altitude: band ? r.range(band.altitude[0], band.altitude[1]) : 0,
    };
  };

  const spawn = (spec: BurstSpec, camera: THREE.PerspectiveCamera) => {
    let origin: THREE.Vector3;
    if (spec.worldOrigin) {
      origin = spec.worldOrigin;
    } else if (band) {
      // World-space ring band: pop at a capped altitude, inside a horizontal
      // arc centred on where the camera is looking. Independent of pitch, so
      // the show always stays low over the horizon.
      camera.getWorldDirection(forwardTmp);
      const az = Math.atan2(forwardTmp.x, forwardTmp.z) + spec.azimuth;
      origin = new THREE.Vector3(
        Math.sin(az) * band.radius,
        spec.altitude,
        Math.cos(az) * band.radius,
      );
    } else {
      // Resolve the screen anchor against the camera pose of this exact frame:
      // the view may have been orbited since the volley was scheduled. If the
      // sampled patch of sky is hidden (camera tilted down at the diorama),
      // climb up the screen until the shell clears the skyline; give up when
      // the view shows no sky at all.
      let placed = false;
      let ny = spec.anchorY;
      for (let attempt = 0; attempt < 4 && !placed; attempt++) {
        viewPointOnSphere(camera, spec.anchorX, ny, burstRadius, originTmp);
        placed = isInOpenSky(camera, originTmp);
        ny = Math.min(ny + 0.14, 0.94);
      }
      if (!placed) return;
      origin = originTmp.clone();
    }
    const dist = origin.distanceTo(camera.position);
    // Spread is an angle: convert the wanted on-screen radius using the
    // tightest of the two view half-angles so narrow (portrait) screens fit it.
    // Text shells carry an explicit world width instead.
    const { tanHalfV, tanHalfH } = viewTangents(camera);
    const spread =
      spec.spreadWorld !== undefined
        ? spec.spreadWorld * sizeScale
        : dist * spec.ndcRadius * Math.min(tanHalfV, tanHalfH);

    cameraBasis(camera);
    const geometry = makeBurstGeometry(spec, rng, sparkScale, rightTmp, upTmp);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uDuration: { value: spec.duration },
        uSpread: { value: spread },
        uGravity: { value: spec.gravity },
        // xyz = world origin, w = start time
        uOrigin: { value: new THREE.Vector4(origin.x, origin.y, origin.z, spec.start) },
        uColorA: { value: new THREE.Color(spec.colorA) },
        uColorB: { value: new THREE.Color(spec.colorB) },
        uColorC: { value: new THREE.Color(spec.colorC) },
        uAdditive: { value: additive ? 1 : 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    group.add(points);
    active.push({ spec, points, geometry, material });
  };

  /** Big celebration volley: 16 bursts over ~2.6s by default. */
  const launch = (count = 16, scale = 1, spacing = 0.13) => {
    for (let i = 0; i < count; i++) {
      const delay = i * spacing + rng() * 0.1;
      // Cycle through shapes so every volley opens with hearts and stars.
      pending.push(
        makeBurst(delay, (0.85 + rng() * 0.45) * scale, VOLUME_KINDS[i % VOLUME_KINDS.length]),
      );
    }
  };

  const launchFrom = (origin: THREE.Vector3, count = 10, scale = 1) => {
    now = shared.uTime.value;
    const from = origin.clone();
    for (let i = 0; i < count; i++) {
      const delay = i * 0.32 + rng() * 0.06;
      const flight = 1.35 + rng() * 0.22;
      const scaleFactor = (0.9 + rng() * 0.22) * scale;
      const spec = makeBurst(
        delay + flight,
        scaleFactor,
        VOLUME_KINDS[i % VOLUME_KINDS.length],
      );
      const lane = i - (count - 1) / 2;
      const target = from.clone().add(
        new THREE.Vector3(lane * 6.5, 27 + (i % 3) * 2.5, ((i % 2) * 2 - 1) * 1.2),
      );
      spec.anchorX = 0;
      spec.anchorY = 0;
      spec.spreadWorld = 7.2 * scaleFactor;
      spec.worldOrigin = target.clone();
      const burstAt = now + delay + flight;
      spec.start = burstAt;
      pending.push(spec);
      rockets.push({
        from,
        launchAt: now + delay,
        burstAt,
        flight,
        spec,
        points: null,
        geometry: null,
        target,
        ctrl: null,
        colorTail: new THREE.Color(spec.colorA),
      });
    }
  };

  const launchText = (
    text: string,
    origin: THREE.Vector3,
    options: TextFireworkOptions = {},
  ) => {
    now = shared.uTime.value;
    const shape = makeTextShape(text);
    if (shape.length === 0) return;
    const palette = options.palette ?? ["#ffe89b", "#f7c94f", "#ff9fd8"];
    pending.push({
      start: now + (options.delay ?? 0),
      duration: options.duration ?? 3.8,
      anchorX: 0,
      anchorY: 0,
      colorA: palette[0],
      colorB: palette[1],
      colorC: palette[2],
      ndcRadius: 0.28,
      gravity: 0.22,
      count: shape.length,
      kind: "text",
      shape,
      spreadWorld: options.spread ?? 8,
      azimuth: 0,
      altitude: 0,
      worldOrigin: origin.clone(),
    });
  };

  const disposeRocket = (rocket: RocketSpec) => {
    if (rocket.points) group.remove(rocket.points);
    rocket.geometry?.dispose();
    rocket.points = null;
    rocket.geometry = null;
  };

  const igniteRocket = (rocket: RocketSpec, camera: THREE.PerspectiveCamera) => {
    const target = rocket.target ?? new THREE.Vector3();
    if (!rocket.target) {
      let ny = rocket.spec.anchorY;
      for (let attempt = 0; attempt < 4; attempt++) {
        viewPointOnSphere(camera, rocket.spec.anchorX, ny, burstRadius, target);
        if (isInOpenSky(camera, target)) break;
        ny = Math.min(ny + 0.14, 0.94);
      }
      rocket.target = target;
      rocket.spec.worldOrigin = target.clone();
    }
    const ctrl = rocket.from.clone().lerp(target, 0.18);
    ctrl.y += 7;
    rocket.ctrl = ctrl;

    const positions = new Float32Array(ROCKET_TRAIL * 3);
    const colors = new Float32Array(ROCKET_TRAIL * 3);
    const sizes = new Float32Array(ROCKET_TRAIL);
    const alphas = new Float32Array(ROCKET_TRAIL);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alphas, 1));
    const points = new THREE.Points(geometry, rocketMat);
    points.frustumCulled = false;
    points.renderOrder = 6;
    group.add(points);
    rocket.geometry = geometry;
    rocket.points = points;
  };

  const updateRocket = (rocket: RocketSpec, nowTime: number) => {
    if (!rocket.points || !rocket.geometry || !rocket.target || !rocket.ctrl) return;
    const p = Math.max(0, Math.min(1, (nowTime - rocket.launchAt) / rocket.flight));
    const e = 1 - Math.pow(1 - p, 1.8);
    const from = rocket.from;
    const ctrl = rocket.ctrl;
    const target = rocket.target;
    const posAttr = rocket.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colAttr = rocket.geometry.getAttribute("aColor") as THREE.BufferAttribute;
    const sizeAttr = rocket.geometry.getAttribute("aSize") as THREE.BufferAttribute;
    const alphaAttr = rocket.geometry.getAttribute("aAlpha") as THREE.BufferAttribute;
    const trailFade = Math.min(1, p * 6);
    for (let j = 0; j < ROCKET_TRAIL; j++) {
      const u = Math.max(0, e - j * 0.017);
      const iu = 1 - u;
      posAttr.setXYZ(
        j,
        iu * iu * from.x + 2 * iu * u * ctrl.x + u * u * target.x,
        iu * iu * from.y + 2 * iu * u * ctrl.y + u * u * target.y,
        iu * iu * from.z + 2 * iu * u * ctrl.z + u * u * target.z,
      );
      rocketColor.copy(rocket.colorTail).lerp(ROCKET_HEAD_COLOR, Math.max(0, 1 - j / 4));
      colAttr.setXYZ(j, rocketColor.r, rocketColor.g, rocketColor.b);
      const fade = Math.pow(1 - j / (ROCKET_TRAIL - 1), 1.6);
      const rocketGrow = Math.sqrt(sparkScale);
      sizeAttr.setX(
        j,
        j === 0 ? 7.5 * rocketGrow : Math.max(2.2 * rocketGrow, (6.2 - j * 0.2) * rocketGrow),
      );
      alphaAttr.setX(j, j === 0 ? 1.0 : 0.82 * fade * trailFade);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  };

  const suspend = (elapsed: number) => {
    now = elapsed;
    pending.length = 0;
    for (const rocket of rockets) disposeRocket(rocket);
    rockets.length = 0;
    for (const b of active) {
      group.remove(b.points);
      b.geometry.dispose();
      b.material.dispose();
    }
    active.length = 0;
    nextAuto = elapsed + firstAuto;
  };

  const update = (elapsed: number, camera: THREE.PerspectiveCamera) => {
    now = elapsed;

    // Gentle ambient show so the sky is never empty.
    if (now >= nextAuto) {
      nextAuto = now + autoEvery[0] + rng() * (autoEvery[1] - autoEvery[0]);
      const n = volleyRange[0] + Math.floor(rng() * (volleyRange[1] - volleyRange[0] + 1));
      for (let i = 0; i < n; i++) {
        const delay = i * (0.28 + rng() * 0.3);
        pending.push(makeBurst(delay, 0.7 + rng() * 0.5));
      }
    }

    // Sign-launched rockets: lift off, trail upward, then burst at their
    // target the frame `start` arrives.
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rocket = rockets[i];
      if (!rocket.points) {
        if (now >= rocket.launchAt) {
          igniteRocket(rocket, camera);
          updateRocket(rocket, now);
        }
        continue;
      }
      if (now >= rocket.burstAt) {
        disposeRocket(rocket);
        rockets.splice(i, 1);
        continue;
      }
      updateRocket(rocket, now);
    }

    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].start <= now) {
        if (active.length < maxActive) spawn(pending[i], camera);
        pending.splice(i, 1);
      }
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const b = active[i];
      if (now - b.spec.start > b.spec.duration + 0.1) {
        group.remove(b.points);
        b.geometry.dispose();
        b.material.dispose();
        active.splice(i, 1);
      }
    }
  };

  return { group, launch, launchFrom, launchText, update, suspend };
}
