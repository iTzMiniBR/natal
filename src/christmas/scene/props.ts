import * as THREE from "three";
import { COLORS } from "../palette";
import { clamp01, colorize, finishGeometry, smoothstep, terrainHeight, triGeo } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import { createEmitterMaterial, makeEmitterGeometry } from "../shaders/emitterMaterial";
import type { SharedUniforms } from "../shaders/common";
import type { SplatSpec } from "./splats";
import { getGiftPlacements, giftTopPoint } from "./gifts";
import { CABIN_POS, CABIN_YAW, getTelescopePlacement, makePineGeometry } from "./forest";
import { createOlaf, OLAF_HEIGHT } from "./olaf";
import { createNerdToys } from "./nerdToys";
import { OLAF_PINE, OLAF_SPOT } from "./olafSpot";
import { treeSurfaceRadius } from "./tree";

export type PropHit = {
  center: THREE.Vector3;
  radius: number;
  pop: () => void;
  /** Optional tag so the engine can react to specific props (e.g. fireworks). */
  id?: string;
};

export type PropsResult = {
  group: THREE.Group;
  update: (elapsed: number) => void;
  hits: PropHit[];
  splats: SplatSpec[];
  /** Toggles the boombox: hopping + music-note particles when on. */
  setRadioActive: (on: boolean) => void;
  /** World-space anchor above the nerd toy while its speech bubble is active. */
  getNerdBubbleAnchor: (out: THREE.Vector3) => boolean;
};

type PropHandle = {
  group: THREE.Group;
  update: (t: number) => void;
  pop: () => void;
  setActive?: (on: boolean) => void;
};

/** Last animation time pushed from the engine; used to timestamp pops. */
let clock = 0;

const PINK_DEEP = "#c04aa4";
const PINK_SOFT = "#ff9fd8";
const PLUSH_BROWN = "#8a4a20";
const PLUSH_TAN = "#d47a22";
const DARK = "#0a0d2c";

function createGlassMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uCameraPos: shared.uCameraPos,
      uColor: { value: new THREE.Color(COLORS.cyanLight) },
    },
    vertexShader: `
varying vec3 vNormalW;
varying vec3 vWorld;
varying float vY;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vY = position.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
    fragmentShader: `
precision highp float;
uniform vec3 uCameraPos;
uniform vec3 uColor;
uniform float uTime;
varying vec3 vNormalW;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(uCameraPos - vWorld);
  float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.7);
  float glint = 0.55 + 0.45 * sin(uTime * 1.6);
  vec3 col = mix(uColor, vec3(1.0), 0.45 + 0.35 * fresnel + 0.15 * glint);
  float alpha = 0.3 + 0.55 * fresnel + 0.1 * glint;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
}
`,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Soft shaft of light: an open cone, additive, brightest where it leaves the
 * glass and fading as it rises. A slow pulse keeps it alive.
 */
function createBeamMaterial(uTime: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(COLORS.goldBright) },
    },
    vertexShader: `
varying float vT;
void main() {
  // Unit cone: local y runs from the apex (-0.5) to the open top (+0.5).
  vT = clamp(position.y + 0.5, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
precision highp float;
uniform vec3 uColor;
uniform float uTime;
varying float vT;
void main() {
  float pulse = 0.74 + 0.26 * sin(uTime * 1.7);
  float a = pow(1.0 - vT, 1.9) * 0.5 * pulse;
  gl_FragColor = vec4(uColor, a);
}
`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function addEmitter(
  parent: THREE.Object3D,
  shared: SharedUniforms,
  opts: {
    count: number;
    seed: number;
    origin: THREE.Vector3;
    mode: "sparkle" | "petal" | "orbit" | "note";
    colorA: string;
    colorB: string;
    spread: number;
    rise: number;
    additive: boolean;
    size: [number, number];
    speed: [number, number];
    drift?: THREE.Vector3;
    sizeScale?: number;
  },
) {
  const geo = makeEmitterGeometry(opts.count, opts.seed, opts.size, opts.speed);
  const mat = createEmitterMaterial({
    uTime: shared.uTime,
    uOrigin: opts.origin,
    uColorA: opts.colorA,
    uColorB: opts.colorB,
    mode: opts.mode,
    spread: opts.spread,
    rise: opts.rise,
    drift: opts.drift,
    additive: opts.additive,
    sizeScale: opts.sizeScale,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 7;
  parent.add(pts);
  return pts;
}

// ---------------------------------------------------------------- snow globe

function createSnowGlobe(shared: SharedUniforms, base: THREE.Vector3): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);

  const parts: THREE.BufferGeometry[] = [];
  const baseGeo = new THREE.CylinderGeometry(0.3, 0.37, 0.18, 10);
  baseGeo.translate(0, 0.09, 0);
  colorize(baseGeo, COLORS.trunkLight);
  parts.push(baseGeo);

  const band = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10);
  band.translate(0, 0.185, 0);
  colorize(band, COLORS.gold);
  parts.push(band);

  const body = new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared));
  group.add(body);

  // A warm light now lives under the glass: a small pulsing core, plus a soft
  // shaft of light rising out of the dome so the globe calls for attention.
  const coreGeo = new THREE.IcosahedronGeometry(0.12, 1);
  coreGeo.scale(1, 1.05, 1);
  colorize(coreGeo, COLORS.warmWhite);
  const coreMat = createDioramaMaterial(shared, { emissive: 1.5, noFog: true });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0, 0.5, 0);
  group.add(core);

  const beamGeo = new THREE.ConeGeometry(0.4, 1, 20, 1, true);
  beamGeo.rotateX(Math.PI); // apex at the bottom, widening as it rises
  const beam = new THREE.Mesh(beamGeo, createBeamMaterial(shared.uTime));
  beam.scale.set(1, 0.9, 1);
  beam.position.y = 1.17; // apex tucked just under the top of the glass
  beam.renderOrder = 7;
  group.add(beam);

  // A few tiny sparkles drifting up out of the top of the glass.
  addEmitter(group, shared, {
    count: 9,
    seed: 3311,
    origin: new THREE.Vector3(0, 0.98, 0),
    mode: "sparkle",
    colorA: COLORS.goldBright,
    colorB: COLORS.warmWhite,
    spread: 0.34,
    rise: 0.85,
    additive: true,
    size: [1.6, 2.4],
    speed: [0.35, 0.6],
  });

  // glass dome
  const domeGeo = new THREE.SphereGeometry(0.36, 12, 8);
  domeGeo.translate(0, 0.56, 0);
  const dome = new THREE.Mesh(domeGeo, createGlassMaterial(shared));
  dome.renderOrder = 8;
  group.add(dome);

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
    },
    update: (t) => {
      clock = t;
      const hop = Math.abs(Math.sin(t * 2.6));
      const jump = hop * hop * 0.16;
      const squash = 1 + 0.07 * Math.sin(t * 5.2);
      // Slow heartbeat on the light inside the glass.
      const glow = 0.5 + 0.5 * Math.sin(t * 1.9);
      coreMat.uniforms.uEmissive.value = 1.05 + 1.0 * glow;
      core.scale.setScalar(0.88 + 0.24 * glow);
      let extraJump = 0;
      let spin = 0;
      let pulse = 1;
      const p = t - popAt;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        extraJump = Math.sin(k * Math.PI) * 0.36;
        spin = k * Math.PI * 2;
        pulse = 1 + Math.sin(k * Math.PI) * 0.14;
      }
      group.position.y = base.y + jump + extraJump;
      group.rotation.y = spin;
      group.scale.set(squash * pulse, (1 / squash) * pulse, squash * pulse);
    },
  };
  return handle;
}

// ------------------------------------------------------------------- mailbox

// Extra post height added to the mailbox (the box itself was too short).
const MAILBOX_LIFT = 0.62;
// Whole mailbox scaled up so it reads clearly from the default camera.
const MAILBOX_SCALE = 1.28;
// Slight sideways lean anchored at the snow line.
const MAILBOX_LEAN = -0.085;
const MARK_BASE_Y = 1.95 + MAILBOX_LIFT;

/** Floating envelope + letter that opens when the mailbox is clicked. */
function createLetterShow(shared: SharedUniforms, parent: THREE.Object3D) {
  const rig = new THREE.Group();
  rig.position.set(0.72, 1.72, 0);
  rig.rotation.y = Math.PI / 2; // face outward, same as the mailbox front
  rig.visible = false;
  parent.add(rig);

  const W = 0.92;
  const H = 0.6;
  const envMat = createDioramaMaterial(shared, { emissive: 0.16, noFog: true });

  // back panel + dark interior
  const envParts: THREE.BufferGeometry[] = [];
  envParts.push(triGeo(
    [
      [-W / 2, -H / 2, 0],
      [W / 2, -H / 2, 0],
      [W / 2, H / 2, 0],
      [-W / 2, H / 2, 0],
    ],
    COLORS.snowBright,
    true,
  ));
  envParts.push(triGeo(
    [
      [-W / 2 + 0.04, -H / 2 + 0.04, 0.02],
      [W / 2 - 0.04, -H / 2 + 0.04, 0.02],
      [W / 2 - 0.04, H / 2 - 0.04, 0.02],
      [-W / 2 + 0.04, H / 2 - 0.04, 0.02],
    ],
    COLORS.skyHorizon,
    true,
  ));
  // front folds
  envParts.push(
    triGeo(
      [
        [-W / 2, -H / 2, 0.06],
        [W / 2, -H / 2, 0.06],
        [0, 0.06, 0.06],
      ],
      COLORS.snowMid,
    ),
  );
  envParts.push(
    triGeo(
      [
        [-W / 2, H / 2, 0.06],
        [-W / 2, -H / 2, 0.06],
        [0, 0.06, 0.06],
      ],
      COLORS.snowBright,
    ),
  );
  envParts.push(
    triGeo(
      [
        [W / 2, -H / 2, 0.06],
        [W / 2, H / 2, 0.06],
        [0, 0.06, 0.06],
      ],
      COLORS.snowBright,
    ),
  );
  const env = new THREE.Mesh(finishGeometry(envParts), envMat);
  rig.add(env);

  // top flap on a hinge at the top edge
  const flapPivot = new THREE.Group();
  flapPivot.position.set(0, H / 2, 0.075);
  rig.add(flapPivot);
  const flapGeo = triGeo(
    [
      [-W / 2, 0, 0],
      [W / 2, 0, 0],
      [0, -0.42, 0],
    ],
    COLORS.snowMid,
    true,
  );
  const flap = new THREE.Mesh(finishGeometry([flapGeo]), envMat);
  flapPivot.add(flap);

  // letter card with a red wax seal and pink writing lines
  const letterParts: THREE.BufferGeometry[] = [];
  const card = new THREE.BoxGeometry(0.64, 0.48, 0.03);
  colorize(card, "#ffffff");
  letterParts.push(card);
  for (let i = 0; i < 3; i++) {
    const line = new THREE.BoxGeometry(0.4, 0.032, 0.012);
    line.translate(0, 0.02 - i * 0.09, 0.022);
    colorize(line, COLORS.pinkLight);
    letterParts.push(line);
  }
  const seal = new THREE.CylinderGeometry(0.09, 0.09, 0.03, 8);
  seal.rotateX(Math.PI / 2);
  seal.translate(0, 0.14, 0.03);
  colorize(seal, COLORS.redBright);
  letterParts.push(seal);
  const letter = new THREE.Mesh(
    finishGeometry(letterParts),
    createDioramaMaterial(shared, { emissive: 0.32, noFog: true }),
  );
  letter.position.set(0, -0.16, 0.1);
  letter.visible = false;
  rig.add(letter);

  return { rig, flapPivot, letter, basePos: rig.position.clone() };
}

// ------------------------------------------------------------- tree letter

/**
 * A letter tucked between the Christmas tree's branches. From the opening
 * camera its left edge stays buried in the foliage while the rest peeks out
 * on the tree's right flank, rocking in the wind.
 */
function createTreeLetter(shared: SharedUniforms): { handle: PropHandle; hit: PropHit } {
  // Opening camera (engine.ts): (12.5, 7.6, 16.5) aimed at (0, 4.3, 0).
  const camAz = Math.atan2(16.5, 12.5);
  const silAngle = camAz - Math.PI / 2; // right silhouette of the tree
  const anchorY = 2.86;
  const rSurf = treeSurfaceRadius(anchorY, silAngle);
  const silDir = new THREE.Vector3(Math.cos(silAngle), 0, Math.sin(silAngle));
  const camDir = new THREE.Vector3(Math.cos(camAz), 0, Math.sin(camAz));

  const group = new THREE.Group();
  group.name = "treeLetter";

  // Pivot sits on the foliage silhouette, so the sway rotates the letter
  // around the spot where it is wedged into the needles.
  const anchor = new THREE.Group();
  anchor.position.copy(silDir).multiplyScalar(rSurf).setY(anchorY);
  anchor.rotation.y = Math.PI / 2 - camAz; // +X = screen right, +Z = toward camera
  group.add(anchor);

  const swing = new THREE.Group();
  anchor.add(swing);

  const W = 1.06;
  const H = 0.76;
  const zF = 0.027;
  const parts: THREE.BufferGeometry[] = [];

  // Thin slab so the envelope still reads as paper when the camera orbits.
  const body = new THREE.BoxGeometry(W, H, 0.04);
  // Folds below are plain colored triangles without normals; drop the box's
  // normals so every part shares the same attributes and merges cleanly.
  body.deleteAttribute("normal");
  colorize(body, COLORS.gold);
  parts.push(body);

  // Classic envelope front: four folds meeting at the centre — golden pocket
  // on the sides and bottom, bright cream flap laid over the top.
  parts.push(
    triGeo(
      [
        [-W / 2, -H / 2, zF],
        [W / 2, -H / 2, zF],
        [0, 0, zF],
      ],
      COLORS.goldBright,
    ),
  );
  parts.push(
    triGeo(
      [
        [-W / 2, H / 2, zF],
        [-W / 2, -H / 2, zF],
        [0, 0, zF],
      ],
      COLORS.gold,
    ),
  );
  parts.push(
    triGeo(
      [
        [W / 2, -H / 2, zF],
        [W / 2, H / 2, zF],
        [0, 0, zF],
      ],
      COLORS.gold,
    ),
  );
  parts.push(
    triGeo(
      [
        [-W / 2, H / 2, zF + 0.009],
        [W / 2, H / 2, zF + 0.009],
        [0, 0, zF + 0.009],
      ],
      COLORS.warmWhite,
    ),
  );

  // Round wax seal right where the folds meet.
  const seal = new THREE.CylinderGeometry(0.1, 0.1, 0.035, 8);
  seal.rotateX(Math.PI / 2);
  seal.deleteAttribute("normal");
  seal.translate(0, 0, zF + 0.02);
  colorize(seal, COLORS.redBright);
  parts.push(seal);

  const envelope = new THREE.Mesh(
    finishGeometry(parts),
    createDioramaMaterial(shared, { emissive: 0.18 }),
  );
  // Nearly facing the opening camera (only a slight turn and tilt) so the
  // envelope reads cleanly; the left part runs into the tree while the right
  // two thirds poke out past the branches.
  envelope.rotation.set(0, -0.3, 0.2);
  envelope.position.set(0.199, 0.042, -0.061);
  swing.add(envelope);

  const handle: PropHandle = {
    group,
    pop: () => {},
    update: (t: number) => {
      // Gusts rise and fall roughly every 20 s so the flutter never feels mechanical.
      const gust = 0.8 + 0.2 * Math.sin(t * 0.31 + 0.7);
      // Ample amplitudes so the motion still reads clearly on the pixel grid.
      swing.rotation.z =
        gust *
        (0.22 * Math.sin(t * 1.35 + 0.4) +
          0.08 * Math.sin(t * 2.3 + 1.7) +
          0.05 * Math.sin(t * 3.8 + 0.3));
      swing.rotation.x =
        gust * (0.13 * Math.sin(t * 1.75 + 1.1) + 0.055 * Math.sin(t * 3.1 + 0.2));
      swing.rotation.y = gust * 0.13 * Math.sin(t * 1.5 + 2.4);
    },
  };

  // Clickable over the exposed part of the envelope.
  const hit: PropHit = {
    center: anchor.position
      .clone()
      .addScaledVector(silDir, 0.35)
      .addScaledVector(camDir, -0.11)
      .add(new THREE.Vector3(0, 0.07, 0)),
    radius: 0.48,
    pop: () => {},
    id: "treeLetter",
  };

  return { handle, hit };
}

// ------------------------------------------------------------ letter in the snow

// Envelope proportions, in the same units as OLAF_HEIGHT. The pixel grid gives
// a photo-accurate envelope barely five texels out there in the snow, so this
// one is a touch larger than life — just enough for the cream flap and the wax
// seal to read from the camera's distance, and no more.
const SNOW_LETTER_W = 1.25;
const SNOW_LETTER_H = 0.88;
/** Depth of the paper slab, and where the folds sit on each face. */
const SNOW_LETTER_D = 0.05;
const SNOW_LETTER_FOLD = 0.043;

/**
 * The envelope itself: the same folded paper as the one on the tree, dressed on
 * both faces — pocket, cream flap and wax seal each side — because the yard's
 * camera keeps slowly orbiting and the blank back of an envelope is not worth
 * showing.
 */
function buildSnowLetter(shared: SharedUniforms): THREE.Group {
  const W = SNOW_LETTER_W;
  const H = SNOW_LETTER_H;
  // Clear of the slab's own face so the folds cannot z-fight.
  const zF = SNOW_LETTER_FOLD;
  const parts: THREE.BufferGeometry[] = [];

  // Thin slab: the folds below carry no normals, so drop the box's to keep
  // every part on the same attribute set before they merge.
  const body = new THREE.BoxGeometry(W, H, SNOW_LETTER_D);
  body.deleteAttribute("normal");
  colorize(body, COLORS.gold);
  parts.push(body);

  for (const side of [1, -1]) {
    const z = zF * side;
    const flapZ = z + 0.008 * side;
    // Golden pocket on the sides and bottom, bright cream flap over the top.
    parts.push(
      triGeo(
        [
          [-W / 2, -H / 2, z],
          [W / 2, -H / 2, z],
          [0, 0, z],
        ],
        COLORS.goldBright,
        true,
      ),
      triGeo(
        [
          [-W / 2, H / 2, z],
          [-W / 2, -H / 2, z],
          [0, 0, z],
        ],
        COLORS.gold,
        true,
      ),
      triGeo(
        [
          [W / 2, -H / 2, z],
          [W / 2, H / 2, z],
          [0, 0, z],
        ],
        COLORS.gold,
        true,
      ),
      triGeo(
        [
          [-W / 2, H / 2, flapZ],
          [W / 2, H / 2, flapZ],
          [0, 0, flapZ],
        ],
        COLORS.warmWhite,
        true,
      ),
    );

    const seal = new THREE.CylinderGeometry(0.12, 0.12, 0.04, 8);
    seal.rotateX(Math.PI / 2);
    seal.deleteAttribute("normal");
    seal.translate(0, 0, z + 0.018 * side);
    colorize(seal, COLORS.redBright);
    parts.push(seal);
  }

  const mesh = new THREE.Mesh(
    finishGeometry(parts),
    createDioramaMaterial(shared, { emissive: 0.24 }),
  );

  const rig = new THREE.Group();
  rig.add(mesh);
  return rig;
}

/**
 * An envelope left in the snow. It belongs to the yard, not to whoever might be
 * standing beside it, so it stays perfectly still; it stands on its bottom edge,
 * tipped back against a small drift, so the flap and the wax seal face up
 * towards the lens instead of lying flat and reading as a streak of gold on the
 * pixel grid.
 */
function createSnowLetter(
  shared: SharedUniforms,
  spot: THREE.Vector3,
  facing: number,
): THREE.Group {
  const rig = new THREE.Group();
  rig.position.copy(spot);
  rig.rotation.y = facing;

  // The drift it leans on: without it the paper would look pasted on the snow.
  // Flattened and sunk a little, so its base hides in the ground and only the
  // soft lump behind the paper shows.
  const drift = new THREE.IcosahedronGeometry(0.6, 1);
  drift.scale(1.25, 0.62, 0.95);
  drift.translate(0, 0.02, -0.34);
  colorize(drift, COLORS.snowBright);
  rig.add(new THREE.Mesh(finishGeometry([drift]), createDioramaMaterial(shared)));

  const paper = buildSnowLetter(shared);
  // Bottom edge just under the snow line, back tipped onto the drift.
  paper.position.set(0, 0.24, 0);
  paper.rotation.x = -0.7;
  rig.add(paper);

  return rig;
}

function createMailbox(shared: SharedUniforms, base: THREE.Vector3, angle: number): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);
  // local +X points outward from the tree
  group.rotation.y = -angle;

  const parts: THREE.BufferGeometry[] = [];

  const post = new THREE.BoxGeometry(0.14, 1.0 + MAILBOX_LIFT, 0.14);
  post.translate(0, (1.0 + MAILBOX_LIFT) * 0.5, 0);
  colorize(post, COLORS.trunkLight);
  parts.push(post);

  const postFoot = new THREE.BoxGeometry(0.3, 0.08, 0.3);
  postFoot.translate(0, 0.04, 0);
  colorize(postFoot, COLORS.trunk);
  parts.push(postFoot);

  const upper: THREE.BufferGeometry[] = [];

  // arched body: half-cylinder laid along X, dome pointing up
  const arch = new THREE.CylinderGeometry(0.27, 0.27, 0.82, 10, 1, false, 0, Math.PI);
  arch.rotateZ(Math.PI / 2);
  arch.translate(0, 1.06, 0);
  colorize(arch, COLORS.red);
  upper.push(arch);

  const slab = new THREE.BoxGeometry(0.82, 0.06, 0.56);
  slab.translate(0, 1.05, 0);
  colorize(slab, COLORS.redDeep);
  upper.push(slab);

  const doorTrim = new THREE.BoxGeometry(0.05, 0.24, 0.5);
  doorTrim.translate(0.42, 1.14, 0);
  colorize(doorTrim, COLORS.redBright);
  upper.push(doorTrim);

  // raised red flag on the side
  const pole = new THREE.BoxGeometry(0.05, 0.36, 0.05);
  pole.translate(0.1, 1.36, -0.3);
  colorize(pole, COLORS.gold);
  upper.push(pole);
  const flag = new THREE.BoxGeometry(0.2, 0.14, 0.045);
  flag.translate(0.19, 1.5, -0.3);
  colorize(flag, COLORS.redBright);
  upper.push(flag);

  // white envelope peeking out of the front
  const envelope = new THREE.BoxGeometry(0.035, 0.22, 0.28);
  envelope.rotateZ(-0.32);
  envelope.translate(0.45, 1.2, 0);
  colorize(envelope, COLORS.snowBright);
  upper.push(envelope);
  const stamp = new THREE.BoxGeometry(0.014, 0.07, 0.07);
  stamp.rotateZ(-0.32);
  stamp.translate(0.475, 1.25, -0.07);
  colorize(stamp, COLORS.redBright);
  upper.push(stamp);

  for (const g of upper) {
    g.translate(0, MAILBOX_LIFT, 0);
    parts.push(g);
  }

  // lumpy snow mound piled up around the foot of the post
  const moundMain = new THREE.IcosahedronGeometry(0.5, 1);
  moundMain.scale(1.5, 0.34, 1.25);
  moundMain.translate(0.02, 0.03, 0);
  colorize(moundMain, COLORS.snowBright);
  parts.push(moundMain);

  const drifts: [number, number, number, number][] = [
    [0.46, 0.02, 0.24, 0.3],
    [-0.4, 0.02, -0.22, 0.28],
    [0.1, 0.02, -0.44, 0.26],
    [-0.18, 0.02, 0.4, 0.24],
  ];
  for (const [dx, dy, dz, r] of drifts) {
    const lump = new THREE.IcosahedronGeometry(r, 0);
    lump.scale(1.35, 0.5, 1.2);
    lump.translate(dx, dy + 0.04, dz);
    colorize(lump, COLORS.snowMid);
    parts.push(lump);
  }

  group.scale.setScalar(MAILBOX_SCALE);
  group.rotation.x = MAILBOX_LEAN;

  const body = new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared));
  group.add(body);

  // yellow exclamation mark hopping side to side above the box (original size)
  const markParts: THREE.BufferGeometry[] = [];
  const bar = new THREE.BoxGeometry(0.17, 0.46, 0.17);
  bar.translate(0, 0.3, 0);
  colorize(bar, COLORS.gold);
  markParts.push(bar);
  const dot = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  dot.translate(0, -0.06, 0);
  colorize(dot, COLORS.goldBright);
  markParts.push(dot);
  const markMat = createDioramaMaterial(shared, { emissive: 1, noFog: true });
  const mark = new THREE.Mesh(finishGeometry(markParts), markMat);
  mark.position.set(0, MARK_BASE_Y, 0);
  group.add(mark);

  // letter-opening show (hidden until the mailbox is clicked)
  const show = createLetterShow(shared, group);
  const LETTER_DURATION = 5.2;
  let letterAt = -100;

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
      letterAt = clock;
    },
    update: (t) => {
      clock = t;
      const blink = Math.pow(0.5 + 0.5 * Math.sin(t * 5.2), 2);
      markMat.uniforms.uEmissive.value = 0.25 + 1.0 * blink;

      // --- letter show timeline ---
      const age = t - letterAt;
      if (age < 0 || age > LETTER_DURATION) {
        show.rig.visible = false;
      } else {
        show.rig.visible = true;
        const popIn = smoothstep(0, 0.45, age); // envelope pops into view
        const flapK = smoothstep(0.4, 1.1, age); // flap swings open
        const slideK = smoothstep(0.85, 1.75, age); // letter slides out
        const retract = smoothstep(4.25, 5.2, age); // everything folds back

        show.flapPivot.rotation.x = flapK * 2.6 * (1 - retract);
        show.letter.visible = slideK > 0.001 && retract < 0.999;
        show.letter.position.y = -0.16 + (slideK - retract) * 0.86;
        show.letter.scale.setScalar(0.7 + 0.3 * slideK);

        const bob = Math.sin(age * 2.1) * 0.045 * slideK;
        show.rig.position.set(
          show.basePos.x,
          show.basePos.y + bob + slideK * 0.1,
          show.basePos.z,
        );
        show.rig.rotation.z = Math.sin(age * 1.5) * 0.05;
        show.rig.scale.setScalar((0.25 + 0.75 * popIn) * (1 - retract));
      }

      // side-to-side hop: lifts while crossing the middle, lands on each side
      const ph = t * 3.6;
      const side = Math.sin(ph);
      const cosPh = Math.cos(ph);
      mark.position.set(side * 0.26, MARK_BASE_Y + 0.24 * cosPh * cosPh, 0);
      // squash on landing, stretch mid-hop
      const hop = cosPh * cosPh;
      const ms = 0.85 + 0.28 * blink + 0.08 * hop;
      mark.scale.set(ms * (1 + 0.12 * (1 - hop)), ms * (1 - 0.12 * (1 - hop)), ms);
      mark.rotation.y = side * 0.35;
      mark.rotation.z = -cosPh * 0.22;

      const p = t - popAt;
      let jump = 0;
      let wobble = 0;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        jump = Math.sin(k * Math.PI) * 0.22;
        wobble = Math.sin(k * Math.PI * 4) * 0.18 * (1 - k);
      }
      group.position.y = base.y + jump;
      group.rotation.z = wobble;
      group.rotation.x = MAILBOX_LEAN;
    },
  };
  return handle;
}

// --------------------------------------------------------------------- flower

function createFlower(shared: SharedUniforms, base: THREE.Vector3): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);

  const parts: THREE.BufferGeometry[] = [];

  const snowSkirt = new THREE.CylinderGeometry(0.17, 0.34, 0.16, 8);
  snowSkirt.translate(0, 0.08, 0);
  colorize(snowSkirt, COLORS.snowMid);
  parts.push(snowSkirt);

  // stem: tall enough that the bigger bloom floats clear of the snow
  const stemLow = new THREE.CylinderGeometry(0.055, 0.075, 0.5, 5);
  stemLow.translate(0, 0.31, 0);
  colorize(stemLow, COLORS.green);
  parts.push(stemLow);

  const stemHigh = new THREE.CylinderGeometry(0.045, 0.058, 0.34, 5);
  stemHigh.rotateZ(0.14);
  stemHigh.translate(0.035, 0.66, 0);
  colorize(stemHigh, COLORS.greenLight);
  parts.push(stemHigh);

  for (const side of [-1, 1]) {
    const leaf = new THREE.ConeGeometry(0.17, 0.42, 4, 1);
    leaf.rotateZ(side * 1.2);
    leaf.translate(side * 0.23, 0.42, 0);
    colorize(leaf, side < 0 ? COLORS.green : COLORS.greenLight);
    parts.push(leaf);
  }

  // rose bloom: three layered petal rings (light outside, deep inside)
  const head = new THREE.Vector3(0.06, 0.87, 0);
  const petal = (
    radius: number,
    len: number,
    a: number,
    tilt: number,
    color: string,
    yOff: number,
    radial: number,
  ) => {
    const g = new THREE.ConeGeometry(radius, len, 4, 1);
    g.scale(1, 1, 0.55);
    g.rotateX(tilt);
    g.rotateY(a);
    g.translate(head.x + Math.sin(a) * radial, head.y + yOff, Math.cos(a) * radial);
    colorize(g, color);
    parts.push(g);
  };
  const TAU = Math.PI * 2;
  // green sepals peeking under the bloom
  for (let i = 0; i < 5; i++) {
    petal(0.11, 0.3, (i / 5) * TAU + 0.9, 1.45, COLORS.green, -0.12, 0.1);
  }
  for (let i = 0; i < 9; i++) {
    petal(0.23, 0.5, (i / 9) * TAU + 0.15, 1.34, PINK_SOFT, -0.07, 0.15);
  }
  for (let i = 0; i < 7; i++) {
    petal(0.19, 0.42, (i / 7) * TAU + 0.5, 1.02, COLORS.pink, -0.01, 0.11);
  }
  for (let i = 0; i < 5; i++) {
    petal(0.14, 0.3, (i / 5) * TAU + 0.8, 0.62, PINK_DEEP, 0.05, 0.075);
  }
  const bud = new THREE.IcosahedronGeometry(0.115, 0);
  bud.scale(1, 1.2, 1);
  bud.translate(head.x, head.y + 0.14, 0);
  colorize(bud, PINK_DEEP);
  parts.push(bud);
  const core = new THREE.IcosahedronGeometry(0.048, 0);
  core.translate(head.x, head.y + 0.26, 0);
  colorize(core, COLORS.goldBright);
  parts.push(core);

  const mat = createDioramaMaterial(shared, { emissive: 0.06 });
  const mesh = new THREE.Mesh(finishGeometry(parts), mat);
  group.add(mesh);

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
    },
    update: (t) => {
      clock = t;
      // grows out of the snow during the first couple of seconds
      const grow = clamp01(t / 1.8);
      const ease = 1 - Math.pow(1 - grow, 3);
      const sway = Math.sin(t * 1.25) * 0.055 + Math.sin(t * 2.7) * 0.02;
      const p = t - popAt;
      let popSway = 0;
      let popScale = 1;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        popSway = Math.sin(k * Math.PI * 3) * 0.22 * (1 - k);
        popScale = 1 + Math.sin(k * Math.PI) * 0.16;
      }
      group.rotation.z = sway + popSway;
      group.scale.set(
        (0.55 + 0.45 * ease) * popScale,
        Math.max(0.02, ease) * popScale,
        (0.55 + 0.45 * ease) * popScale,
      );
    },
  };
  return handle;
}

// ---------------------------------------------------------------------- teddy

function createTeddy(shared: SharedUniforms, base: THREE.Vector3, yaw: number): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);
  group.rotation.y = yaw;

  const parts: THREE.BufferGeometry[] = [];
  const ico = (r: number, px: number, py: number, pz: number, color: string, detail = 1) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.translate(px, py, pz);
    colorize(g, color);
    parts.push(g);
  };

  const body = new THREE.IcosahedronGeometry(0.27, 1);
  body.scale(1, 0.96, 0.88);
  body.translate(0, 0.33, 0);
  colorize(body, PLUSH_BROWN);
  parts.push(body);

  ico(0.15, 0, 0.34, 0.16, PLUSH_TAN);

  const head = new THREE.IcosahedronGeometry(0.215, 1);
  head.translate(0, 0.69, 0.02);
  colorize(head, PLUSH_BROWN);
  parts.push(head);

  for (const side of [-1, 1]) {
    ico(0.09, side * 0.165, 0.85, 0, PLUSH_BROWN, 0);
    ico(0.048, side * 0.172, 0.855, 0.035, PLUSH_TAN, 0);
    ico(0.105, side * 0.285, 0.43, 0.05, PLUSH_BROWN, 0);
    ico(0.13, side * 0.155, 0.13, 0.12, PLUSH_BROWN, 0);
    ico(0.07, side * 0.155, 0.125, 0.235, PLUSH_TAN, 0);
    ico(0.026, side * 0.085, 0.74, 0.195, DARK, 0);
  }

  ico(0.1, 0, 0.64, 0.175, PLUSH_TAN, 0);
  ico(0.04, 0, 0.665, 0.265, DARK, 0);

  for (const side of [-1, 1]) {
    const bow = new THREE.ConeGeometry(0.075, 0.16, 4, 1);
    bow.rotateZ(side * Math.PI * 0.5);
    bow.translate(side * 0.09, 0.52, 0.15);
    colorize(bow, COLORS.redBright);
    parts.push(bow);
  }
  ico(0.05, 0, 0.525, 0.17, COLORS.red, 0);

  const mat = createDioramaMaterial(shared, { emissive: 0.03 });
  const mesh = new THREE.Mesh(finishGeometry(parts), mat);
  group.add(mesh);

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
    },
    update: (t) => {
      clock = t;
      const breathe = 1 + 0.035 * Math.sin(t * 2.2);
      const tilt = Math.sin(t * 1.1) * 0.05;
      let jump = 0;
      let spin = 0;
      let pulse = 1;
      const p = t - popAt;
      if (p >= 0 && p < 0.65) {
        const k = p / 0.65;
        jump = Math.sin(k * Math.PI) * 0.4;
        spin = k * Math.PI * 2;
        pulse = 1 + Math.sin(k * Math.PI) * 0.12;
      }
      group.position.y = base.y + jump + Math.sin(t * 2.2) * 0.015;
      group.rotation.y = yaw + spin;
      group.rotation.z = tilt;
      group.scale.set(pulse, breathe * pulse, pulse);
    },
  };
  return handle;
}

// --------------------------------------------------------------- toy corner

/**
 * A little cluster of toys parked beside the teddy: a block tower, a candy
 * lollipop, a toy car and a spinning top that keeps whirling. Everything is
 * merged into one flat-shaded mesh (plus the separate top) for cheap draw calls.
 */
function createToyPile(shared: SharedUniforms, base: THREE.Vector3, yaw: number): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);
  group.rotation.y = yaw;

  const parts: THREE.BufferGeometry[] = [];

  // stacking blocks: three cubes shrinking upwards, each turned a little
  const blockColors = [COLORS.redBright, COLORS.cyanLight, COLORS.gold];
  let stackY = 0;
  for (let i = 0; i < 3; i++) {
    const s = 0.24 - i * 0.045;
    const block = new THREE.BoxGeometry(s, s, s);
    block.rotateY(i * 0.42);
    block.translate(-0.36, stackY + s * 0.5, 0.04);
    colorize(block, blockColors[i]);
    parts.push(block);
    stackY += s * 0.99;
  }
  const topper = new THREE.IcosahedronGeometry(0.06, 0);
  topper.translate(-0.36, stackY + 0.02, 0.04);
  colorize(topper, COLORS.warmWhite);
  parts.push(topper);

  // candy lollipop: bright pink disc with a gold swirl on a white stick
  const stick = new THREE.CylinderGeometry(0.018, 0.018, 0.46, 5);
  stick.translate(0.32, 0.23, 0.16);
  colorize(stick, COLORS.snowBright);
  parts.push(stick);
  const candy = new THREE.IcosahedronGeometry(0.14, 1);
  candy.scale(1, 1, 0.55);
  candy.translate(0.32, 0.52, 0.16);
  colorize(candy, COLORS.pinkLight);
  parts.push(candy);
  const swirl = new THREE.TorusGeometry(0.085, 0.022, 4, 7);
  swirl.translate(0.32, 0.52, 0.25);
  colorize(swirl, COLORS.goldBright);
  parts.push(swirl);

  // toy car: green body and cabin, dark wheels, a gold headlight
  const carBody = new THREE.BoxGeometry(0.4, 0.16, 0.24);
  carBody.translate(0.04, 0.13, -0.34);
  colorize(carBody, COLORS.green);
  parts.push(carBody);
  const cabin = new THREE.BoxGeometry(0.2, 0.14, 0.22);
  cabin.translate(0.02, 0.26, -0.34);
  colorize(cabin, COLORS.greenLight);
  parts.push(cabin);
  for (const wx of [-0.1, 0.18]) {
    for (const wz of [-0.44, -0.24]) {
      const wheel = new THREE.CylinderGeometry(0.062, 0.062, 0.05, 8);
      wheel.rotateZ(Math.PI / 2);
      wheel.translate(wx, 0.062, wz);
      colorize(wheel, DARK);
      parts.push(wheel);
    }
  }
  const lamp = new THREE.IcosahedronGeometry(0.035, 0);
  lamp.translate(0.24, 0.15, -0.34);
  colorize(lamp, COLORS.goldBright);
  parts.push(lamp);

  const mesh = new THREE.Mesh(
    finishGeometry(parts),
    createDioramaMaterial(shared, { emissive: 0.04 }),
  );
  group.add(mesh);

  // spinning top: cone point-down, red collar, bright bead on top
  const topParts: THREE.BufferGeometry[] = [];
  const cone = new THREE.ConeGeometry(0.13, 0.24, 8, 1);
  cone.rotateX(Math.PI);
  cone.translate(0, 0.12, 0);
  colorize(cone, COLORS.cyan);
  topParts.push(cone);
  const collar = new THREE.CylinderGeometry(0.055, 0.055, 0.06, 8);
  collar.translate(0, 0.27, 0);
  colorize(collar, COLORS.redBright);
  topParts.push(collar);
  const bead = new THREE.IcosahedronGeometry(0.045, 0);
  bead.translate(0, 0.34, 0);
  colorize(bead, COLORS.goldBright);
  topParts.push(bead);
  const top = new THREE.Mesh(
    finishGeometry(topParts),
    createDioramaMaterial(shared, { emissive: 0.05 }),
  );
  top.position.set(-0.02, 0.02, -0.1);
  group.add(top);

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
    },
    update: (t) => {
      clock = t;
      // the top keeps whirling and hopping in place
      top.rotation.y = t * 5.4;
      top.position.y = 0.02 + Math.abs(Math.sin(t * 3.1)) * 0.03;

      const sway = Math.sin(t * 1.5) * 0.014;
      let jump = 0;
      let spin = 0;
      let pulse = 1;
      const p = t - popAt;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        jump = Math.sin(k * Math.PI) * 0.34;
        spin = k * Math.PI * 2;
        pulse = 1 + Math.sin(k * Math.PI) * 0.12;
      }
      group.position.y = base.y + jump;
      group.rotation.y = yaw + spin;
      group.rotation.z = sway;
      group.scale.set(pulse, pulse, pulse);
    },
  };
  return handle;
}

// ------------------------------------------------------------------ telescope

/**
 * Little brass-and-navy telescope on a tripod. Tapping it opens the sky show.
 * `facing` turns local +Z toward the viewer: the eyepiece sits low on that
 * side while the barrel climbs away over the yard.
 */
function createTelescope(
  shared: SharedUniforms,
  base: THREE.Vector3,
  facing: number,
): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);
  group.rotation.y = facing;

  const parts: THREE.BufferGeometry[] = [];

  // Tripod: a tall apex with three long wooden legs splayed down into the
  // snow, each with a little gold shoe and a spreader ring bracing them.
  const apexY = 1.62;
  const legLen = 1.85;
  const legTilt = 0.34;
  const footY = apexY - legLen * Math.cos(legTilt);
  const footR = legLen * Math.sin(legTilt);
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI * 2 + 0.5;
    const leg = new THREE.BoxGeometry(0.09, legLen, 0.09);
    // Pivot at the top of the leg, then swing it down and outward.
    leg.translate(0, -legLen * 0.5, 0);
    leg.rotateZ(legTilt);
    leg.rotateY(yaw);
    leg.translate(0, apexY, 0);
    colorize(leg, i === 0 ? COLORS.trunk : COLORS.trunkLight);
    parts.push(leg);

    const foot = new THREE.BoxGeometry(0.16, 0.12, 0.16);
    foot.translate(footR * Math.cos(yaw), footY + 0.06, -footR * Math.sin(yaw));
    colorize(foot, COLORS.gold);
    parts.push(foot);
  }

  const ringY = apexY - legLen * 0.55 * Math.cos(legTilt);
  const spreader = new THREE.TorusGeometry(footR * 0.55, 0.03, 4, 12);
  spreader.rotateX(Math.PI / 2);
  spreader.translate(0, ringY, 0);
  colorize(spreader, COLORS.gold);
  parts.push(spreader);

  // Gold column and cyan mount head joining the legs to the barrel.
  const column = new THREE.CylinderGeometry(0.085, 0.12, 0.5, 8);
  column.translate(0, apexY + 0.25, 0);
  colorize(column, COLORS.gold);
  parts.push(column);

  const mount = new THREE.BoxGeometry(0.42, 0.16, 0.28);
  mount.translate(0, apexY + 0.55, 0);
  colorize(mount, COLORS.cyan);
  parts.push(mount);

  for (const side of [-1, 1]) {
    const bolt = new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8);
    bolt.rotateZ(Math.PI / 2);
    bolt.translate(side * 0.26, apexY + 0.62, 0);
    colorize(bolt, COLORS.goldBright);
    parts.push(bolt);
  }

  // Barrel assembly: built along +Y, then tipped up and away from the viewer.
  const elev = 0.58;
  const tilt = elev - Math.PI / 2;
  const tubeY = apexY + 0.68;
  const tube = (geo: THREE.BufferGeometry, y: number, color: string) => {
    geo.translate(0, y, 0);
    geo.rotateX(tilt);
    geo.translate(0, tubeY, 0);
    colorize(geo, color);
    parts.push(geo);
  };
  // navy barrel with a cyan dew hood over the objective end
  tube(new THREE.CylinderGeometry(0.21, 0.25, 1.5, 12), -0.05, COLORS.blue);
  tube(new THREE.CylinderGeometry(0.29, 0.245, 0.36, 12), 0.78, COLORS.cyan);
  // glass
  tube(new THREE.CylinderGeometry(0.25, 0.25, 0.06, 12), 0.945, COLORS.warmWhite);
  // gold bands, rear housing and eyepiece cup
  tube(new THREE.CylinderGeometry(0.31, 0.31, 0.09, 12), 0.58, COLORS.goldBright);
  tube(new THREE.CylinderGeometry(0.27, 0.27, 0.07, 12), -0.66, COLORS.gold);
  tube(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10), -0.88, COLORS.gold);
  tube(new THREE.CylinderGeometry(0.085, 0.095, 0.16, 8), -1.05, COLORS.goldBright);

  const mesh = new THREE.Mesh(
    finishGeometry(parts),
    createDioramaMaterial(shared, { emissive: 0.08 }),
  );
  group.add(mesh);

  let popAt = -10;
  const handle: PropHandle = {
    group,
    pop: () => {
      popAt = clock;
    },
    update: (t) => {
      clock = t;
      const sway = Math.sin(t * 1.2) * 0.012;
      let jump = 0;
      let spin = 0;
      let pulse = 1;
      const p = t - popAt;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        jump = Math.sin(k * Math.PI) * 0.3;
        spin = k * Math.PI * 2;
        pulse = 1 + Math.sin(k * Math.PI) * 0.12;
      }
      group.position.y = base.y + jump;
      group.rotation.y = facing + spin;
      group.rotation.z = sway;
      group.scale.setScalar(pulse);
    },
  };
  return handle;
}

// ---------------------------------------------------------------------- radio

function createRadio(shared: SharedUniforms, base: THREE.Vector3, angle: number): PropHandle {
  const group = new THREE.Group();
  group.position.copy(base);
  // local +X points outward from the tree (front of the boombox faces outward)
  group.rotation.y = -angle;

  const rig = new THREE.Group();
  group.add(rig);

  const parts: THREE.BufferGeometry[] = [];

  const RADIO_BLACK = "#05061c";
  const RADIO_BODY = "#111640";
  const RADIO_PANEL = "#1f2547";

  // black tray the body sits on
  const tray = new THREE.BoxGeometry(0.44, 0.16, 1.08);
  tray.translate(0, 0.08, 0);
  colorize(tray, RADIO_BLACK);
  parts.push(tray);

  // sleek black main body
  const body = new THREE.BoxGeometry(0.38, 0.62, 1.0);
  body.translate(0, 0.46, 0);
  colorize(body, RADIO_BODY);
  parts.push(body);

  // front faceplate, slightly proud of the body
  const face = new THREE.BoxGeometry(0.04, 0.5, 0.94);
  face.translate(0.2, 0.46, 0);
  colorize(face, RADIO_PANEL);
  parts.push(face);

  // cool cyan trim strips top and bottom
  const trim = new THREE.BoxGeometry(0.42, 0.07, 1.02);
  trim.translate(0, 0.79, 0);
  colorize(trim, COLORS.cyan);
  parts.push(trim);
  const trimLow = new THREE.BoxGeometry(0.4, 0.05, 1.02);
  trimLow.translate(0, 0.17, 0);
  colorize(trimLow, COLORS.cyan);
  parts.push(trimLow);

  // speakers on both sides of the front: cyan rim, dark cone, bright hub
  for (const zc of [-0.3, 0.3]) {
    const ring = new THREE.CylinderGeometry(0.215, 0.215, 0.08, 12);
    ring.rotateZ(Math.PI / 2);
    ring.translate(0.22, 0.46, zc);
    colorize(ring, COLORS.cyan);
    parts.push(ring);

    const cone = new THREE.CylinderGeometry(0.15, 0.15, 0.07, 12);
    cone.rotateZ(Math.PI / 2);
    cone.translate(0.235, 0.46, zc);
    colorize(cone, RADIO_BLACK);
    parts.push(cone);

    const cap = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10);
    cap.rotateZ(Math.PI / 2);
    cap.translate(0.26, 0.46, zc);
    colorize(cap, COLORS.cyanLight);
    parts.push(cap);

    const hub = new THREE.IcosahedronGeometry(0.03, 0);
    hub.translate(0.29, 0.46, zc);
    colorize(hub, COLORS.snowBright);
    parts.push(hub);
  }

  // cassette deck in the middle with a glowing pink window
  const deck = new THREE.BoxGeometry(0.07, 0.2, 0.28);
  deck.translate(0.22, 0.46, 0);
  colorize(deck, RADIO_BLACK);
  parts.push(deck);
  const window = new THREE.BoxGeometry(0.05, 0.09, 0.2);
  window.translate(0.245, 0.46, 0);
  colorize(window, COLORS.pinkLight);
  parts.push(window);
  for (const zc of [-0.06, 0.06]) {
    const reel = new THREE.BoxGeometry(0.04, 0.05, 0.05);
    reel.translate(0.265, 0.46, zc);
    colorize(reel, COLORS.snowBright);
    parts.push(reel);
  }

  // buttons on the top front edge
  const buttonColors = [COLORS.redBright, COLORS.cyanLight, COLORS.snowBright];
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.BoxGeometry(0.07, 0.06, 0.09);
    btn.translate(0.13, 0.84, 0.3 - i * 0.14);
    colorize(btn, buttonColors[i]);
    parts.push(btn);
  }

  // carry handle arching over the top
  const handleArc = new THREE.TorusGeometry(0.3, 0.04, 4, 8, Math.PI);
  handleArc.rotateY(Math.PI / 2);
  handleArc.translate(0, 0.82, 0);
  colorize(handleArc, COLORS.cyan);
  parts.push(handleArc);

  // antenna leaning back
  const antenna = new THREE.CylinderGeometry(0.016, 0.022, 0.6, 4);
  antenna.rotateZ(-0.3);
  antenna.translate(-0.19, 1.0, 0.4);
  colorize(antenna, COLORS.snowShade);
  parts.push(antenna);
  const antennaTip = new THREE.IcosahedronGeometry(0.05, 0);
  antennaTip.translate(-0.28, 1.29, 0.4);
  colorize(antennaTip, COLORS.cyanLight);
  parts.push(antennaTip);

  const mesh = new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared));
  rig.add(mesh);

  let popAt = -10;
  // 0 = at rest (silent radio), 1 = full hopping + bass thump.
  let active = false;
  let energy = 0;
  let lastT = 0;
  const handle: PropHandle = {
    group,
    setActive: (on) => {
      active = on;
    },
    pop: () => {
      if (active) popAt = clock;
    },
    update: (t) => {
      clock = t;
      const dt = Math.min(Math.max(t - lastT, 0), 0.05);
      lastT = t;
      const target = active ? 1 : 0;
      energy += (target - energy) * (1 - Math.exp(-dt * 6.5));
      if (!active && energy < 0.0005) energy = 0;

      // thumping bass: the whole box swells/shrinks in time with the beat
      const thump = Math.pow(0.5 + 0.5 * Math.sin(t * 7.4), 2);
      const pulse = 1 + 0.085 * thump * energy;

      // hyper side-to-side hop
      const ph = t * 3.4;
      const side = Math.sin(ph) * energy;
      const cosPh = Math.cos(ph);
      const lift = 0.13 * cosPh * cosPh * energy;

      const p = t - popAt;
      let popJump = 0;
      let spin = 0;
      let popScale = 1;
      if (p >= 0 && p < 0.6) {
        const k = p / 0.6;
        popJump = Math.sin(k * Math.PI) * 0.35;
        spin = k * Math.PI * 2;
        popScale = 1 + Math.sin(k * Math.PI) * 0.14;
      }

      rig.position.set(0, lift + popJump, side * 0.22);
      rig.rotation.y = spin;
      rig.rotation.x = -side * 0.1;
      rig.rotation.z = cosPh * 0.08 * energy;
      rig.scale.set(
        pulse * popScale * (1 - 0.06 * (1 - cosPh * cosPh) * energy),
        pulse * popScale * (1 + 0.06 * (1 - cosPh * cosPh) * energy),
        pulse * popScale,
      );
    },
  };
  return handle;
}

// ---------------------------------------------------------------- year sign

const SIGN_BOARD_W = 4.45;
const SIGN_BOARD_H = 1.78;
const SIGN_BOARD_Y = 2.45;
const SIGN_DIGIT_CELL = 0.132;
const SIGN_DIGIT_STEP = SIGN_DIGIT_CELL * 5 + 0.14;
const SIGN_FALL_DUR = 0.82;

const SIGN_FONT: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "00100", "01000", "01000"],
};

function makeSignDigitGeometry(pattern: string[]) {
  const parts: THREE.BufferGeometry[] = [];
  const s = SIGN_DIGIT_CELL * 0.86;
  for (let row = 0; row < pattern.length; row++) {
    const line = pattern[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== "1") continue;
      const block = new THREE.BoxGeometry(s, s, 0.13);
      block.translate(
        (col - (line.length - 1) / 2) * SIGN_DIGIT_CELL,
        ((pattern.length - 1) / 2 - row) * SIGN_DIGIT_CELL,
        0,
      );
      colorize(block, COLORS.warmWhite);
      parts.push(block);
    }
  }
  return finishGeometry(parts);
}

function createSign(
  shared: SharedUniforms,
  base: THREE.Vector3,
  yaw: number,
  onReveal?: (origin: THREE.Vector3) => void,
): { handle: PropHandle; hit: PropHit; splat: SplatSpec } {
  const group = new THREE.Group();
  group.name = "yearSign";
  group.position.copy(base);
  group.rotation.y = yaw;

  const rig = new THREE.Group();
  group.add(rig);

  const parts: THREE.BufferGeometry[] = [];

  // Two chunky wooden posts hold the board above the snow.
  const POST_H = SIGN_BOARD_Y + SIGN_BOARD_H * 0.56;
  for (const side of [-1, 1]) {
    const post = new THREE.BoxGeometry(0.24, POST_H, 0.24);
    post.translate(side * 1.64, POST_H * 0.5 - 0.16, -0.08);
    colorize(post, COLORS.trunkLight);
    parts.push(post);

    const foot = new THREE.BoxGeometry(0.42, 0.14, 0.42);
    foot.translate(side * 1.64, 0.02, -0.08);
    colorize(foot, COLORS.trunk);
    parts.push(foot);
  }

  const brace = new THREE.BoxGeometry(3.45, 0.18, 0.16);
  brace.translate(0, SIGN_BOARD_Y - SIGN_BOARD_H * 0.5 - 0.1, -0.08);
  colorize(brace, COLORS.trunkLight);
  parts.push(brace);

  // Deep green board inside a chunky wooden frame.
  const frame = new THREE.BoxGeometry(SIGN_BOARD_W, SIGN_BOARD_H, 0.24);
  frame.translate(0, SIGN_BOARD_Y, 0);
  colorize(frame, COLORS.trunkLight);
  parts.push(frame);

  const face = new THREE.BoxGeometry(SIGN_BOARD_W - 0.26, SIGN_BOARD_H - 0.26, 0.12);
  face.translate(0, SIGN_BOARD_Y, 0.13);
  colorize(face, COLORS.treeDark);
  parts.push(face);

  for (const side of [-1, 1]) {
    const trim = new THREE.BoxGeometry(SIGN_BOARD_W - 0.56, 0.04, 0.035);
    trim.translate(0, SIGN_BOARD_Y + side * 0.64, 0.205);
    colorize(trim, COLORS.gold);
    parts.push(trim);
  }

  // Snow piled along the top edge and around the feet.
  const topY = SIGN_BOARD_Y + SIGN_BOARD_H * 0.5;
  const snowLumps: Array<[number, number, number]> = [
    [-1.22, topY + 0.03, 0.5],
    [0.0, topY + 0.05, 0.56],
    [1.24, topY + 0.03, 0.48],
  ];
  for (const [x, y, s] of snowLumps) {
    const lump = new THREE.IcosahedronGeometry(s, 1);
    lump.scale(1.3, 0.42, 0.62);
    lump.translate(x, y, 0.01);
    colorize(lump, COLORS.snowBright);
    parts.push(lump);
  }

  const footSnow: Array<[number, number, number, number]> = [
    [-1.64, 0.06, 0.44, 0.42],
    [1.64, 0.06, 0.46, 0.4],
    [1.58, 0.04, 0.86, 0.32],
  ];
  for (const [x, y, z, s] of footSnow) {
    const lump = new THREE.IcosahedronGeometry(s, 1);
    lump.scale(1.45, 0.34, 1.05);
    lump.translate(x, y, z);
    colorize(lump, COLORS.snowMid);
    parts.push(lump);
  }

  // A little red bow perched on the snow.
  const bowL = new THREE.BoxGeometry(0.32, 0.2, 0.09);
  bowL.rotateZ(0.55);
  bowL.translate(-0.17, topY + 0.25, 0.16);
  colorize(bowL, COLORS.redBright);
  parts.push(bowL);
  const bowR = new THREE.BoxGeometry(0.32, 0.2, 0.09);
  bowR.rotateZ(-0.55);
  bowR.translate(0.17, topY + 0.25, 0.16);
  colorize(bowR, COLORS.redBright);
  parts.push(bowR);
  const bowKnot = new THREE.BoxGeometry(0.15, 0.15, 0.12);
  bowKnot.translate(0, topY + 0.23, 0.19);
  colorize(bowKnot, COLORS.red);
  parts.push(bowKnot);

  rig.add(new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared)));

  // Warm bulbs on the frame corners.
  const bulbParts: THREE.BufferGeometry[] = [];
  const bulbSpecs: Array<[number, number, string]> = [
    [-2.04, 0.66, COLORS.goldBright],
    [2.04, 0.66, COLORS.redBright],
    [-2.04, -0.66, COLORS.cyanLight],
    [2.04, -0.66, COLORS.goldBright],
  ];
  for (const [x, y, color] of bulbSpecs) {
    const bulb = new THREE.SphereGeometry(0.09, 6, 5);
    bulb.translate(x, SIGN_BOARD_Y + y, 0.2);
    colorize(bulb, color);
    bulbParts.push(bulb);
  }
  const bulbMat = createDioramaMaterial(shared, { emissive: 1.15, noFog: true });
  rig.add(new THREE.Mesh(finishGeometry(bulbParts), bulbMat));

  // Four ratio digits made of chunky pixel blocks.
  const digitMat = createDioramaMaterial(shared, { emissive: 0.5, noFog: true });
  const sixMat = createDioramaMaterial(shared, { emissive: 0.66, noFog: true });
  const digitGeos: Record<string, THREE.BufferGeometry> = {};
  for (const ch of ["0", "2", "6", "7"]) {
    digitGeos[ch] = makeSignDigitGeometry(SIGN_FONT[ch]);
  }
  const glyphs = ["2", "0", "2", "6"];
  const digitObjs: THREE.Mesh[] = [];
  glyphs.forEach((ch, i) => {
    const mat = ch === "6" ? sixMat : digitMat;
    const mesh = new THREE.Mesh(digitGeos[ch], mat);
    mesh.position.set((i - 1.5) * SIGN_DIGIT_STEP, SIGN_BOARD_Y, 0.2);
    rig.add(mesh);
    digitObjs.push(mesh);
  });
  const six = digitObjs[3];
  const seven = new THREE.Mesh(digitGeos["7"], digitMat);
  seven.position.copy(six.position);
  seven.visible = false;
  seven.scale.setScalar(0.001);
  rig.add(seven);

  const sixStart = six.position.clone();
  const sevenStart = seven.position.clone();
  const sixGround = new THREE.Vector3(sixStart.x + 0.36, 0.085, sixStart.z + 0.7);

  let triggered = false;
  let triggerAt = -10;
  let revealed = false;
  const yAxis = new THREE.Vector3(0, 1, 0);
  const worldOrigin = new THREE.Vector3();
  const splat: SplatSpec = {
    position: new THREE.Vector3(0, SIGN_BOARD_Y, 0.55).applyAxisAngle(yAxis, yaw).add(base),
    size: 2.9,
    color: COLORS.gold,
    intensity: 0.34,
    phase: 1.7,
  };

  const handle: PropHandle = {
    group,
    pop: () => {
      if (triggered) return;
      triggered = true;
      triggerAt = clock;
    },
    update: (t) => {
      clock = t;
      bulbMat.uniforms.uEmissive.value = 1.0 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.2));
      let wobble = 0.01 * Math.sin(t * 1.25);
      if (!triggered) {
        sixMat.uniforms.uEmissive.value = 0.56 + 0.34 * (0.5 + 0.5 * Math.sin(t * 4.0));
        rig.rotation.z = wobble;
        six.visible = true;
        six.position.copy(sixStart);
        six.rotation.set(0, 0, 0);
        seven.visible = false;
        seven.scale.setScalar(0.001);
        return;
      }

      const age = Math.max(0, t - triggerAt);
      if (age < 0.6) wobble += -0.055 * Math.sin(age * 17) * Math.exp(-age * 5);
      rig.rotation.z = wobble;

      // The 6 tumbles off the board and settles in the snow.
      const k = clamp01(age / SIGN_FALL_DUR);
      if (k < 1) {
        const hop = 0.22 * Math.sin(Math.PI * Math.min(k / 0.32, 1)) * (1 - k);
        six.position.set(
          THREE.MathUtils.lerp(sixStart.x, sixGround.x, k),
          sixStart.y + hop - (sixStart.y - sixGround.y) * k * k,
          THREE.MathUtils.lerp(sixStart.z, sixGround.z, k),
        );
        six.rotation.set(
          -Math.PI * 0.5 * k - Math.PI * 2 * smoothstep(0, 1, k),
          0.35 * Math.sin(Math.PI * k) * (1 - k),
          0.3 * k + Math.PI * 2 * k * (1 - k),
        );
      } else {
        const bt = age - SIGN_FALL_DUR;
        const bounce = bt < 0.34 ? Math.sin((bt / 0.34) * Math.PI) * 0.1 : 0;
        six.position.set(sixGround.x, sixGround.y + bounce, sixGround.z);
        six.rotation.set(
          -Math.PI * 0.5 +
            (bt < 0.34 ? Math.sin(bt * 26) * 0.12 * (1 - bt / 0.34) : 0),
          0,
          0.3,
        );
      }

      // The 7 springs into the empty slot the moment the 6 lands.
      if (age >= SIGN_FALL_DUR) {
        if (!revealed) {
          revealed = true;
          seven.visible = true;
          seven.scale.setScalar(0.001);
          if (onReveal) {
            group.updateWorldMatrix(true, false);
            worldOrigin.set(0, SIGN_BOARD_Y + SIGN_BOARD_H * 0.5 + 0.12, 0.08);
            group.localToWorld(worldOrigin);
            onReveal(worldOrigin.clone());
          }
        }
        const a = age - SIGN_FALL_DUR;
        const s = a >= 0.8 ? 1 : Math.max(0.001, 1 - Math.exp(-7.5 * a) * Math.cos(11 * a));
        seven.visible = true;
        seven.position.copy(sevenStart);
        seven.scale.setScalar(s);
        seven.rotation.set(
          0,
          -1.4 * Math.exp(-6 * a) * Math.cos(8 * a),
          Math.sin(a * 15) * 0.16 * Math.exp(-4 * a),
        );
      }
    },
  };

  const hitLocal = new THREE.Vector3(sixStart.x, sixStart.y, 0.26);
  const hitCenter = hitLocal.clone().applyAxisAngle(yAxis, yaw).add(base);
  const hit: PropHit = {
    center: hitCenter,
    radius: 0.56,
    pop: handle.pop,
    id: "sign6",
  };

  return { handle, hit, splat };
}

// ------------------------------------------------------------------ assemble

export function createProps(shared: SharedUniforms): PropsResult {
  const group = new THREE.Group();
  group.name = "props";
  const hits: PropHit[] = [];
  const splats: SplatSpec[] = [];
  const handles: PropHandle[] = [];

  const gifts = getGiftPlacements();

  // 0) letter tucked between the tree branches, peeking from its right flank
  const treeLetter = createTreeLetter(shared);
  group.add(treeLetter.handle.group);
  handles.push(treeLetter.handle);
  hits.push(treeLetter.hit);

  // 1) snow globe bouncing on top of the first gift, centered on the lid
  const globeGift = gifts[0];
  const globeBase = giftTopPoint(globeGift, 0, 0);
  const globe = createSnowGlobe(shared, globeBase);
  const globeScale = 0.92;
  globe.group.scale.setScalar(globeScale);
  group.add(globe.group);
  handles.push(globe);

  // the glass glows warmly now that a light lives inside it
  const domeCenter = globeBase.clone().add(new THREE.Vector3(0, 0.56 * globeScale, 0));
  splats.push({
    position: domeCenter.clone(),
    size: 1.75,
    color: COLORS.goldBright,
    intensity: 0.55,
    phase: 0.6,
  });
  splats.push({
    position: domeCenter.clone(),
    size: 0.85,
    color: COLORS.warmWhite,
    intensity: 0.6,
    phase: 2.1,
  });
  splats.push({
    position: globeBase.clone().add(new THREE.Vector3(0, 0.5 * globeScale, 0)),
    size: 1.1,
    color: COLORS.cyanLight,
    intensity: 0.3,
    phase: 4.4,
  });
  hits.push({
    center: globeBase.clone().add(new THREE.Vector3(0, 0.52, 0)),
    radius: 0.78,
    pop: globe.pop,
    id: "snowGlobe",
  });

  // 2) teddy bear on top of another gift, on the opposite side, centered
  const teddyGift = gifts[3];
  const teddyBase = giftTopPoint(teddyGift, 0, 0);
  const teddyAngle = Math.atan2(teddyGift.z, teddyGift.x);
  const teddy = createTeddy(shared, teddyBase, Math.PI / 2 - teddyAngle);
  const teddyScale = 1.15;
  teddy.group.scale.setScalar(teddyScale);
  group.add(teddy.group);
  handles.push(teddy);

  const teddyCenter = teddyBase.clone().add(new THREE.Vector3(0, 0.62 * teddyScale, 0));
  splats.push({
    position: teddyCenter.clone(),
    size: 1.35,
    color: COLORS.warmWhite,
    intensity: 0.3,
    phase: 3.1,
  });
  hits.push({
    center: teddyCenter.clone(),
    radius: 0.98,
    pop: teddy.pop,
  });

  // 2b) a little pile of toys parked right beside the teddy
  const toyAngle = 1.7;
  const toyRadius = 5.05;
  const toyX = Math.cos(toyAngle) * toyRadius;
  const toyZ = Math.sin(toyAngle) * toyRadius;
  const toyBase = new THREE.Vector3(toyX, terrainHeight(toyX, toyZ), toyZ);
  const toys = createToyPile(shared, toyBase, Math.PI / 2 - toyAngle);
  group.add(toys.group);
  handles.push(toys);

  splats.push({
    position: toyBase.clone().add(new THREE.Vector3(0, 0.3, 0)),
    size: 1.0,
    color: COLORS.goldBright,
    intensity: 0.24,
    phase: 1.9,
  });
  hits.push({
    center: toyBase.clone().add(new THREE.Vector3(0, 0.24, 0)),
    radius: 0.8,
    pop: toys.pop,
    id: "toys",
  });

  // 2c) Olaf out at the edge of the pine line, half tucked behind the side of
  // a pine planted just for him: from the opening camera he is a smaller
  // figure beyond the yard's ring of props, beside the rose rather than in
  // front of the viewer, with the pine's lower branches overlapping his side.
  const olafX = OLAF_SPOT.x;
  const olafZ = OLAF_SPOT.z;
  const olafBase = new THREE.Vector3(olafX, terrainHeight(olafX, olafZ), olafZ);

  // His own pine, a stride behind his left shoulder from the camera's view —
  // the wild forest ring only starts at radius 12 and forest.ts keeps a
  // clearing here so nothing grows into the pair.
  const olafPine = new THREE.Mesh(makePineGeometry(), createDioramaMaterial(shared));
  olafPine.position.set(
    OLAF_PINE.x,
    terrainHeight(OLAF_PINE.x, OLAF_PINE.z) - 0.15,
    OLAF_PINE.z,
  );
  olafPine.rotation.y = 0.6;
  olafPine.scale.setScalar(1.48);
  group.add(olafPine);

  // A low snow bank so his feet sit in fresh snow instead of on the bare plane.
  const driftParts: THREE.BufferGeometry[] = [];
  const driftLumps: Array<[number, number, number, number, string]> = [
    [1.2, 0.0, 0.02, 0.0, COLORS.snowMid],
    [0.75, 0.8, 0.0, 0.3, COLORS.snowBright],
    [0.65, -0.72, 0.0, -0.38, COLORS.snowBright],
  ];
  for (const [size, x, y, z, color] of driftLumps) {
    const lump = new THREE.IcosahedronGeometry(size, 1);
    lump.scale(1, 0.24, 1);
    lump.translate(x, y, z);
    colorize(lump, color);
    driftParts.push(lump);
  }
  const olafDrift = new THREE.Mesh(finishGeometry(driftParts), createDioramaMaterial(shared));
  olafDrift.position.copy(olafBase);
  group.add(olafDrift);

  // The letter he dropped in the snow, standing on its edge a stride away from
  // him — clear of his own snow bank, on open ground — turned to the camera
  // that opens on the yard (azimuth from the letter's spot to it:
  // atan2(16.5 + 10.51, 12.5 − 4.51)). It sits a hand's width high because the
  // faceted plane only *approximates* terrainHeight: the paper's base must
  // never end up under the facets.
  const letterX = olafX + 2.2;
  const letterZ = olafZ + 0.45;
  const olafLetterBase = new THREE.Vector3(
    letterX,
    terrainHeight(letterX, letterZ) + 0.1,
    letterZ,
  );
  group.add(createSnowLetter(shared, olafLetterBase, 0.288));

  // A faint gold gleam so the envelope is noticed out there in the snow.
  splats.push({
    position: olafLetterBase.clone().add(new THREE.Vector3(0, 0.34, 0)),
    size: 0.9,
    color: COLORS.goldBright,
    intensity: 0.28,
    phase: 3.7,
  });

  // Tapping the envelope opens the note he left inside it.
  hits.push({
    center: olafLetterBase.clone().add(new THREE.Vector3(0, 0.4, 0)),
    radius: 0.72,
    pop: () => {},
    id: "olafLetter",
  });

  // A second envelope, hidden behind the cabin: on the far side of the back
  // wall, a step to its right so it peeks out past the corner once the camera
  // orbits around. The paper faces away from the house, so whoever walks
  // behind it finds the flap and the wax seal looking straight at them, and the
  // clearance is measured so its little drift never bites into the log wall.
  const cabinBack = new THREE.Vector3(-Math.sin(CABIN_YAW), 0, -Math.cos(CABIN_YAW));
  const cabinRight = new THREE.Vector3(Math.cos(CABIN_YAW), 0, -Math.sin(CABIN_YAW));
  const cabinLetterSpot = new THREE.Vector3(CABIN_POS.x, 0, CABIN_POS.z)
    .addScaledVector(cabinBack, 2.6)
    .addScaledVector(cabinRight, 1);
  cabinLetterSpot.y = terrainHeight(cabinLetterSpot.x, cabinLetterSpot.z) + 0.1;
  group.add(
    createSnowLetter(shared, cabinLetterSpot, CABIN_YAW + Math.PI),
  );

  splats.push({
    position: cabinLetterSpot.clone().add(new THREE.Vector3(0, 0.34, 0)),
    size: 0.9,
    color: COLORS.goldBright,
    intensity: 0.24,
    phase: 5.1,
  });

  hits.push({
    center: cabinLetterSpot.clone().add(new THREE.Vector3(0, 0.4, 0)),
    radius: 0.72,
    pop: () => {},
    id: "cabinLetter",
  });

  // Staring straight down the lens of the camera that opens on the yard
  // (azimuth from his spot to the camera: atan2(16.5 + 10.96, 12.5 − 2.31)).
  const olafFacing = 1.215;
  const olaf = createOlaf(
    shared,
    `${import.meta.env.BASE_URL}models/olaf.glb`,
    olafBase,
    Math.PI / 2 - olafFacing,
  );
  group.add(olaf.group);
  handles.push(olaf);

  splats.push({
    position: olafBase.clone().add(new THREE.Vector3(0, 0.5, 0)),
    size: 2.7,
    color: COLORS.snowBright,
    intensity: 0.24,
    phase: 2.6,
  });
  hits.push({
    center: olafBase.clone().add(new THREE.Vector3(0, OLAF_HEIGHT * 0.46, 0)),
    radius: OLAF_HEIGHT * 0.58,
    pop: olaf.pop,
    id: "olaf",
  });

  // 3) classic mailbox standing in the snow, with a warm glow behind it
  const mailAngle = 2.85;
  const mailRadius = 5.3;
  const mailX = Math.cos(mailAngle) * mailRadius;
  const mailZ = Math.sin(mailAngle) * mailRadius;
  const mailBase = new THREE.Vector3(mailX, terrainHeight(mailX, mailZ), mailZ);
  const mailbox = createMailbox(shared, mailBase, mailAngle);
  group.add(mailbox.group);
  handles.push(mailbox);

  // glow behind: pushed inward (away from the camera side) and big enough
  // to spill out around the mailbox silhouette
  const mailInward = new THREE.Vector3(-Math.cos(mailAngle), 0, -Math.sin(mailAngle));
  const mailGlow = mailBase
    .clone()
    .addScaledVector(mailInward, 0.4 * MAILBOX_SCALE)
    .add(new THREE.Vector3(0, (1.05 + MAILBOX_LIFT) * MAILBOX_SCALE, 0));
  splats.push({
    position: mailGlow.clone(),
    size: 2.4,
    color: COLORS.gold,
    intensity: 0.48,
    phase: 1.4,
  });
  splats.push({
    position: mailGlow.clone().add(new THREE.Vector3(0, 0.3, 0)),
    size: 1.5,
    color: COLORS.warmWhite,
    intensity: 0.34,
    phase: 4.2,
  });
  addEmitter(group, shared, {
    count: 10,
    seed: 7701,
    origin: mailGlow.clone().add(new THREE.Vector3(0, 0.45, 0)),
    mode: "sparkle",
    colorA: COLORS.goldBright,
    colorB: COLORS.warmWhite,
    spread: 0.5,
    rise: 0.45,
    additive: true,
    size: [1.3, 2.0],
    speed: [0.4, 0.7],
  });
  hits.push({
    center: mailBase
      .clone()
      .add(new THREE.Vector3(0, (1.1 + MAILBOX_LIFT) * MAILBOX_SCALE, 0)),
    radius: 1.05 * MAILBOX_SCALE,
    pop: mailbox.pop,
    id: "mailbox",
  });

  // 4) pink rose growing out of the snow, shedding petals that fly away
  const flowerAngle = 5.15;
  const flowerRadius = 5.2;
  const flowerX = Math.cos(flowerAngle) * flowerRadius;
  const flowerZ = Math.sin(flowerAngle) * flowerRadius;
  const flowerBase = new THREE.Vector3(flowerX, terrainHeight(flowerX, flowerZ) - 0.04, flowerZ);
  const flower = createFlower(shared, flowerBase);
  group.add(flower.group);
  handles.push(flower);

  const flowerHead = new THREE.Vector3(flowerX + 0.06, flowerBase.y + 1.08, flowerZ);
  addEmitter(group, shared, {
    count: 10,
    seed: 8801,
    origin: flowerHead.clone(),
    mode: "petal",
    colorA: PINK_SOFT,
    colorB: PINK_DEEP,
    spread: 0.16,
    rise: 0.32,
    drift: new THREE.Vector3(2.0, 0.25, -0.75),
    additive: false,
    size: [2.0, 2.8],
    speed: [0.14, 0.24],
  });
  splats.push({
    position: flowerHead.clone(),
    size: 1.3,
    color: PINK_SOFT,
    intensity: 0.26,
    phase: 2.3,
  });
  hits.push({
    center: flowerBase.clone().add(new THREE.Vector3(0, 0.8, 0)),
    radius: 1.1,
    pop: flower.pop,
    id: "rose",
  });

  // 5) boombox hopping on an open side (between the mailbox and the rose,
  // clear of the globe at ~0.1 rad and the rose at ~5.15 rad)
  const radioAngle = 3.88;
  const radioRadius = 5.25;
  const radioX = Math.cos(radioAngle) * radioRadius;
  const radioZ = Math.sin(radioAngle) * radioRadius;
  const radioBase = new THREE.Vector3(radioX, terrainHeight(radioX, radioZ), radioZ);
  const radio = createRadio(shared, radioBase, radioAngle);
  group.add(radio.group);
  handles.push(radio);

  let radioOn = false;
  let noteBlend = 0;
  let lastUpdate = 0;

  const radioOut = new THREE.Vector3(Math.cos(radioAngle), 0, Math.sin(radioAngle));
  const radioInward = radioOut.clone().multiplyScalar(-1);
  const radioGlow = radioBase
    .clone()
    .addScaledVector(radioInward, 0.42)
    .add(new THREE.Vector3(0, 0.55, 0));
  splats.push({
    position: radioGlow.clone(),
    size: 2.0,
    color: COLORS.cyanLight,
    intensity: 0.4,
    phase: 5.3,
  });
  const notePts = addEmitter(group, shared, {
    count: 8,
    seed: 9901,
    origin: radioBase.clone().addScaledVector(radioOut, 0.32).add(new THREE.Vector3(0, 0.95, 0)),
    mode: "note",
    colorA: COLORS.cyanLight,
    colorB: COLORS.snowBright,
    spread: 0.2,
    rise: 1.45,
    drift: radioOut.clone().multiplyScalar(1.5),
    additive: false,
    size: [4.5, 6.5],
    speed: [0.26, 0.42],
  });
  const noteMat = notePts.material as THREE.ShaderMaterial;
  noteMat.uniforms.uOpacity.value = 0;
  notePts.visible = false;

  hits.push({
    center: radioBase.clone().add(new THREE.Vector3(0, 0.55, 0)),
    radius: 0.85,
    pop: radio.pop,
    id: "radio",
  });

  // 6) telescope beside the cabin: stands off the house's right wall, clear of
  // the roof, turned so the eyepiece looks back toward the yard camera.
  const { position: scopeSpot, facing: scopeFacing } = getTelescopePlacement();
  const telescope = createTelescope(shared, scopeSpot, scopeFacing);
  group.add(telescope.group);
  handles.push(telescope);

  // Warm glint at the objective lens so the scope reads from across the yard.
  const lensOff = new THREE.Vector3(0, 2.83, -0.815).applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    scopeFacing,
  );
  splats.push({
    position: scopeSpot.clone().add(lensOff),
    size: 1.4,
    color: COLORS.goldBright,
    intensity: 0.42,
    phase: 0.9,
  });
  hits.push({
    center: scopeSpot.clone().add(new THREE.Vector3(0, 1.5, 0)),
    radius: 1.78,
    pop: telescope.pop,
    id: "telescope",
  });

  // 7) nerd-emote toys ringing the base of the tree: tapping any of them
  // makes it hop and sway.
  const nerdToys = createNerdToys(shared);
  group.add(nerdToys.group);
  hits.push(...nerdToys.hits);

  return {
    group,
    hits,
    splats,
    setRadioActive: (on: boolean) => {
      radioOn = on;
      radio.setActive?.(on);
    },
    getNerdBubbleAnchor: nerdToys.getBubbleAnchor,
    update: (elapsed: number) => {
      const dt = Math.min(Math.max(elapsed - lastUpdate, 0), 0.05);
      lastUpdate = elapsed;
      const target = radioOn ? 1 : 0;
      noteBlend += (target - noteBlend) * (1 - Math.exp(-dt * 5));
      if (!radioOn && noteBlend < 0.001) noteBlend = 0;
      noteMat.uniforms.uOpacity.value = noteBlend;
      notePts.visible = noteBlend > 0.001;
      nerdToys.update(elapsed);
      for (const h of handles) h.update(elapsed);
    },
  };
}
