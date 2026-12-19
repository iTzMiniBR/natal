import * as THREE from "three";
import { LEO_EDGES, LEO_STARS, type LeoStar } from "../leoData";
import type { SharedUniforms } from "../shaders/common";
import { clamp01, makeRng, smoothstep } from "../utils";

/** The whole constellation lives far above the diorama. */
export const LEO_ORIGIN = new THREE.Vector3(0, 620, 0);

const DOME_RADIUS = 520;

const HALO_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  float g = pow(clamp(1.0 - d, 0.0, 1.0), 2.8);
  float core = pow(clamp(1.0 - d * 1.9, 0.0, 1.0), 3.0);
  vec3 col = uColor * (g * 0.72 + core * 0.6) * uIntensity;
  gl_FragColor = vec4(col, g * uIntensity);
}
`;

const STAR_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uReveal;
attribute float aSize;
attribute float aPhase;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.5 + 0.5 * sin(uTime * (1.3 + aPhase * 2.2) + aPhase * 31.0);
  vAlpha = uReveal * (0.22 + 0.78 * tw);
  float tint = fract(aPhase * 13.7);
  vColor = tint < 0.5
    ? mix(vec3(0.58, 0.72, 1.0), vec3(0.86, 0.92, 1.0), tint * 2.0)
    : mix(vec3(1.0, 0.82, 0.58), vec3(0.82, 0.96, 1.0), (tint - 0.5) * 2.0);
  gl_PointSize = aSize * (0.65 + 0.55 * tw);
}
`;

const STAR_FRAGMENT = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float f = pow(1.0 - d, 1.4);
  if (vAlpha * f < 0.04) discard;
  gl_FragColor = vec4(vColor, clamp(vAlpha * f, 0.0, 1.0));
}
`;

/** Procedural round star: soft halo, crisp disc and 4-point flare (never a quad). */
const HERO_STAR_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uIntensity;
uniform float uFlare;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  float halo = pow(clamp(1.0 - d, 0.0, 1.0), 2.6);
  float disc = smoothstep(0.34, 0.13, d);
  float sx = exp(-abs(p.y) * 19.0) * pow(clamp(1.0 - abs(p.x), 0.0, 1.0), 2.2);
  float sy = exp(-abs(p.x) * 19.0) * pow(clamp(1.0 - abs(p.y), 0.0, 1.0), 2.2);
  float sd1 = exp(-abs(p.x - p.y) * 24.0) * pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
  float sd2 = exp(-abs(p.x + p.y) * 24.0) * pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
  float spikes = (sx + sy) * uFlare + (sd1 + sd2) * 0.2 * uFlare;
  float core = smoothstep(0.1, 0.0, d);
  vec3 col = mix(uColor, uCoreColor, clamp(core * 0.9 + disc * 0.65 + spikes * 0.25, 0.0, 1.0));
  float b = (halo * 0.5 + disc * 1.0 + core * 0.85 + spikes * 0.8) * uIntensity;
  gl_FragColor = vec4(col * uIntensity * 1.15, clamp(b, 0.0, 1.0));
}
`;

const DOME_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
varying vec3 vDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += noise(p) * a;
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 deepA = vec3(0.008, 0.014, 0.055);
  vec3 deepB = vec3(0.035, 0.055, 0.17);
  vec3 col = mix(deepA, deepB, smoothstep(-0.5, 0.85, d.y));

  // Broad teal wash low on the dome, rose-violet higher up
  col += vec3(0.04, 0.14, 0.2) * smoothstep(0.25, -0.8, d.y) * 0.65;
  col += vec3(0.1, 0.03, 0.14) * smoothstep(0.1, 0.9, d.y) * 0.5;

  float t = uTime * 0.006;
  float n = fbm(d.xz * 2.8 + vec2(t, 1.7));
  float n2 = fbm(d.xy * 2.1 + vec2(4.2, 1.1 - t * 0.6));
  float n3 = fbm(d.yz * 3.6 + vec2(t * 1.4, 7.3));

  // Main river of nebula light running along the constellation diagonal
  float band1 = exp(-pow((d.y - 0.3 * d.x + 0.04) * 3.0, 2.0));
  vec3 neb1 = mix(vec3(0.1, 0.42, 0.62), vec3(0.28, 0.2, 0.72), n2);
  neb1 = mix(neb1, vec3(0.72, 0.24, 0.56), smoothstep(0.55, 0.9, n3) * 0.7);
  col += neb1 * band1 * (0.18 + 0.62 * n) * 0.95;

  // Secondary rose band crossing behind the sickle
  float band2 = exp(-pow((d.y + 0.45 * d.x - 0.2) * 4.4, 2.0));
  col += vec3(0.55, 0.18, 0.5) * band2 * (0.15 + 0.55 * n2) * 0.45;

  // Bright wisps: thin high-contrast cloud streaks inside the main band
  float wisp = smoothstep(0.58, 0.86, n3) * band1;
  col += vec3(0.55, 0.72, 0.95) * wisp * 0.35;

  // Soft horizon glow of the dome
  float haze = smoothstep(0.05, 0.95, d.y) * (0.4 + 0.6 * n2);
  col += vec3(0.16, 0.09, 0.32) * haze * 0.55;

  gl_FragColor = vec4(col, 1.0);
}
`;

export type LeoHit = {
  id: string;
  position: THREE.Vector3;
};

export type LeoHandle = {
  group: THREE.Group;
  center: THREE.Vector3;
  regulusWorld: THREE.Vector3;
  setReveal: (v: number, snap?: boolean) => void;
  setRegulusVisible: (v: boolean) => void;
  setHover: (id: string | null) => void;
  setSelected: (id: string | null) => void;
  triggerRegulusFlash: () => void;
  getHits: () => LeoHit[];
  update: (time: number, dt: number, camera: THREE.Camera) => void;
};

type StarNode = {
  data: LeoStar;
  node: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  haloMat: THREE.ShaderMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  phase: number;
  order: number;
};

/** Camera pose that frames the whole lion head-and-body for a given aspect. */
export function getLeoCameraPose(aspect: number) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of LEO_STARS) {
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y);
    maxY = Math.max(maxY, s.y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const halfW = (maxX - minX) / 2;
  const halfH = (maxY - minY) / 2;
  const tanHalf = Math.tan((45 * Math.PI) / 180 / 2);
  const margin = 1.1;
  const dist =
    Math.max((halfW * margin) / (tanHalf * Math.max(aspect, 0.35)), (halfH * margin) / tanHalf) + 4;
  const target = new THREE.Vector3(LEO_ORIGIN.x + cx, LEO_ORIGIN.y + cy, LEO_ORIGIN.z);
  const position = new THREE.Vector3(target.x, target.y + 1.2, target.z + dist);
  return { position, target, distance: dist };
}

export function createLeo(shared: SharedUniforms): LeoHandle {
  const group = new THREE.Group();
  group.name = "leo";
  group.position.copy(LEO_ORIGIN);
  group.visible = false;

  const rng = makeRng(20260723);

  // ---- Deep-space dome ----
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: DOME_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 32, 20), domeMat);
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  group.add(dome);

  // ---- Distant field stars (tiny, most only a pixel or two) ----
  const STAR_BG = 840;
  const bgPos = new Float32Array(STAR_BG * 3);
  const bgSize = new Float32Array(STAR_BG);
  const bgPhase = new Float32Array(STAR_BG);
  for (let i = 0; i < STAR_BG; i++) {
    const u = rng.range(-1, 1);
    const ang = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - u * u);
    const radius = rng.range(150, 430);
    bgPos[i * 3] = Math.cos(ang) * r * radius;
    bgPos[i * 3 + 1] = u * radius;
    bgPos[i * 3 + 2] = Math.sin(ang) * r * radius;
    const bright = rng.next() > 0.9;
    bgSize[i] = bright ? rng.range(3.2, 4.3) : rng.range(1.4, 2.7);
    bgPhase[i] = rng.next();
  }
  const bgGeo = new THREE.BufferGeometry();
  bgGeo.setAttribute("position", new THREE.BufferAttribute(bgPos, 3));
  bgGeo.setAttribute("aSize", new THREE.BufferAttribute(bgSize, 1));
  bgGeo.setAttribute("aPhase", new THREE.BufferAttribute(bgPhase, 1));
  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uReveal: { value: 0 },
    },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const bgStars = new THREE.Points(bgGeo, bgMat);
  bgStars.renderOrder = -10;
  bgStars.frustumCulled = false;
  group.add(bgStars);

  // ---- Stick figure lines ----
  const linePositions: number[] = [];
  for (const [a, b] of LEO_EDGES) {
    const sa = LEO_STARS.find((s) => s.id === a);
    const sb = LEO_STARS.find((s) => s.id === b);
    if (!sa || !sb) continue;
    linePositions.push(sa.x, sa.y, 0, sb.x, sb.y, 0);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color("#8ea8ff"),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.renderOrder = -2;
  group.add(lines);

  // ---- Hero stars ----
  const nodes: StarNode[] = [];
  let regulusNode: StarNode | null = null;
  for (let i = 0; i < LEO_STARS.length; i++) {
    const data = LEO_STARS[i];
    const node = new THREE.Group();
    node.position.set(data.x, data.y, 0);

    const isMain = data.interactive;
    // Small faceted 3D glint (unit-ish radius, scaled per star in update)
    const coreGeo = new THREE.IcosahedronGeometry(isMain ? 0.68 : 0.46, isMain ? 1 : 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isMain ? "#ffffff" : data.color),
      fog: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    node.add(core);

    const haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(data.glow) },
        uCoreColor: { value: new THREE.Color(isMain ? "#fff8e6" : data.color) },
        uIntensity: { value: 0 },
        uFlare: { value: isMain ? 1 : 0.2 },
      },
      vertexShader: HALO_VERTEX,
      fragmentShader: HERO_STAR_FRAGMENT,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat);
    const haloBase = data.size * (isMain ? 8.2 : 4.0);
    halo.scale.setScalar(haloBase);
    halo.userData.base = haloBase;
    halo.renderOrder = 2;
    node.add(halo);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ffe89b"),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 28), ringMat);
    ring.scale.setScalar(data.size * 2.3);
    ring.visible = false;
    ring.renderOrder = 4;
    node.add(ring);

    group.add(node);
    const starNode: StarNode = {
      data,
      node,
      core,
      halo,
      haloMat,
      ring,
      ringMat,
      phase: rng.range(0, Math.PI * 2),
      order: i,
    };
    nodes.push(starNode);
    if (data.id === "regulus") regulusNode = starNode;
  }

  // ---- Arrival flash at Regulus ----
  const flashMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color("#fff3bf") },
      uIntensity: { value: 0 },
    },
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashMat);
  flash.position.set(0, 0, 0.5);
  flash.renderOrder = 6;
  flash.visible = false;
  if (regulusNode) regulusNode.node.add(flash);

  let targetReveal = 0;
  let reveal = 0;
  let hovered: string | null = null;
  let selected: string | null = null;
  let regulusVisible = false;
  let flashT = -1;
  const FLASH_DUR = 1.0;

  const regulusWorld = new THREE.Vector3(
    LEO_ORIGIN.x + (regulusNode?.data.x ?? 0),
    LEO_ORIGIN.y + (regulusNode?.data.y ?? 0),
    LEO_ORIGIN.z,
  );
  const center = new THREE.Vector3(LEO_ORIGIN.x + 0.5, LEO_ORIGIN.y - 1.5, LEO_ORIGIN.z);

  const setRegulusVisible = (v: boolean) => {
    regulusVisible = v;
    if (!regulusNode) return;
    regulusNode.core.visible = v;
    regulusNode.halo.visible = v;
    if (!v) regulusNode.ring.visible = false;
  };
  setRegulusVisible(false);

  const setHover = (id: string | null) => {
    hovered = id;
  };
  const setSelected = (id: string | null) => {
    selected = id;
  };
  const triggerRegulusFlash = () => {
    flashT = 0;
    flash.visible = true;
  };
  const setReveal = (v: number, snap = false) => {
    targetReveal = clamp01(v);
    if (snap) reveal = targetReveal;
  };

  const getHits = (): LeoHit[] => {
    const out: LeoHit[] = [];
    if (!group.visible) return out;
    for (const n of nodes) {
      if (!n.data.interactive) continue;
      if (n.data.id === "regulus" && !regulusVisible) continue;
      if (!n.node.visible || reveal < 0.15) continue;
      out.push({
        id: n.data.id,
        position: new THREE.Vector3(
          LEO_ORIGIN.x + n.data.x,
          LEO_ORIGIN.y + n.data.y,
          LEO_ORIGIN.z,
        ),
      });
    }
    return out;
  };

  const update = (time: number, dt: number, camera: THREE.Camera) => {
    // Ease reveal progress
    reveal += (targetReveal - reveal) * Math.min(1, dt * 2.4);
    if (Math.abs(targetReveal - reveal) < 0.001) reveal = targetReveal;

    bgMat.uniforms.uReveal.value = clamp01(reveal * 0.9);
    lineMat.opacity = 0.56 * smoothstep(0.12, 0.82, reveal);

    const q = camera.quaternion;
    for (const n of nodes) {
      const stag = smoothstep(0, 0.55, reveal * 1.45 - n.order * 0.045);
      const scale = (0.45 + 0.55 * stag) * n.data.size;
      const isMain = n.data.interactive;
      const isHover = hovered === n.data.id && isMain;
      const isSel = selected === n.data.id;

      // Twinkle
      const pulse = 1 + (isMain ? 0.13 : 0.22) * Math.sin(time * (isMain ? 1.9 : 2.4) + n.phase);

      // Faceted 3D glint gently tumbles so facets catch the "light"
      n.core.rotation.y = time * (0.35 + 0.08 * n.order) + n.phase;
      n.core.rotation.x = 0.4 + 0.2 * Math.sin(time * 0.8 + n.phase);
      n.core.scale.setScalar(scale * pulse * pulse * (isHover ? 1.2 : 1) * (isSel ? 1.06 : 1));
      n.core.visible = stag > 0.02 && (n.data.id !== "regulus" || regulusVisible);

      const haloBase = n.halo.userData.base as number;
      n.halo.quaternion.copy(q);
      const beat = Math.sin(time * (isMain ? 1.9 : 2.4) + n.phase);
      const haloGain = isMain
        ? 0.72 + 0.32 * beat
        : 0.42 + 0.28 * beat;
      n.haloMat.uniforms.uIntensity.value =
        stag * haloGain * (isHover ? 1.55 : 1) * (isSel ? 1.22 : 1);
      n.halo.scale.setScalar(
        haloBase * (0.9 + 0.1 * stag) * (0.82 + 0.18 * pulse) *
          (isHover ? 1.26 : isSel ? 1.08 : 1),
      );

      // Selection ring
      const showRing = isSel && isMain;
      n.ring.visible = showRing;
      if (showRing) {
        n.ring.quaternion.copy(q);
        n.ring.rotateZ(time * 0.35);
        const rs = n.data.size * 3.6 * (1 + 0.06 * Math.sin(time * 3.2));
        n.ring.scale.setScalar(rs);
        n.ringMat.opacity = 0.65 + 0.3 * Math.sin(time * 3.2);
      }

      // Regulus visibility
      if (n.data.id === "regulus") {
        n.core.visible = regulusVisible;
        n.halo.visible = regulusVisible;
        if (!regulusVisible) n.ring.visible = false;
      }
    }

    // Flash animation
    if (flashT >= 0) {
      flashT += dt;
      const k = clamp01(flashT / FLASH_DUR);
      flashMat.uniforms.uIntensity.value = (1 - k) * (1 - k) * 2.6;
      flash.scale.setScalar(3 + 16 * (1 - Math.pow(1 - k, 2.2)));
      flash.quaternion.copy(q);
      if (k >= 1) {
        flashT = -1;
        flash.visible = false;
      }
    }
  };

  return {
    group,
    center,
    regulusWorld,
    setReveal,
    setRegulusVisible,
    setHover,
    setSelected,
    triggerRegulusFlash,
    getHits,
    update,
  };
}
