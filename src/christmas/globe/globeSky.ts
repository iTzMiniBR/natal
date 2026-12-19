import * as THREE from "three";
import { makeRng } from "../utils";

export type GlobeSky = {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
};

const DOME_RADIUS = 44;

export function createGlobeSky(): GlobeSky {
  const group = new THREE.Group();
  group.name = "globe-sky";
  const time = { value: 0 };
  const rng = makeRng(14022026);

  const domeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uTop: { value: new THREE.Color("#03041a") },
      uMid: { value: new THREE.Color("#0c1236") },
      uLow: { value: new THREE.Color("#202b60") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uLow;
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
          p = p * 2.03 + vec2(8.2, 3.7);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uLow, uMid, smoothstep(0.15, 0.66, h));
        col = mix(col, uTop, smoothstep(0.52, 1.0, h));

        float t = uTime * 0.008;
        float n = fbm(d.xz * 2.7 + vec2(t, 3.4));
        float bandQ = (d.y - 0.18 * d.x + 0.32) * 2.6;
        float band = exp(-bandQ * bandQ);
        col += vec3(0.035, 0.09, 0.17) * band * (0.3 + 0.7 * n);

        float violet = smoothstep(0.58, 0.88, fbm(d.xy * 1.8 + vec2(6.7, -t * 0.4)));
        col += vec3(0.075, 0.03, 0.12) * violet * 0.7;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 28, 18), domeMaterial);
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  group.add(dome);

  // ---- Stars: mostly cool white, a handful of champagne and rose ----
  const STAR_COUNT = window.innerWidth < 700 ? 520 : 720;
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const kinds = new Float32Array(STAR_COUNT);
  const palette = ["#ffffff", "#e7eeff", "#c8d5f2", "#fff3bf", "#a6b6e2", "#86e3e0", "#ff9fd8"];
  const color = new THREE.Color();

  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = rng.range(0, Math.PI * 2);
    const u = rng.range(-0.12, 1);
    const rxz = Math.sqrt(Math.max(0, 1 - u * u));
    const radius = rng.range(27, 41);
    positions[i * 3] = Math.cos(theta) * rxz * radius;
    positions[i * 3 + 1] = u * radius * 0.92 + 5;
    positions[i * 3 + 2] = Math.sin(theta) * rxz * radius;

    const bright = rng.next() < 0.055;
    sizes[i] = bright ? rng.range(3.2, 4.5) : rng.range(1.1, 2.5);
    phases[i] = rng.range(0, Math.PI * 2);
    kinds[i] = bright ? 1 : 0;
    color.set(bright ? rng.pick(["#ffffff", "#fff3bf", "#ffe89b"]) : rng.pick(palette));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  starGeo.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));

  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aKind;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * (0.5 + aPhase * 0.25) + aPhase * 7.0);
        float slow = 0.72 + 0.28 * sin(uTime * 0.19 + aPhase * 2.3);
        vAlpha = (0.35 + 0.65 * tw) * slow;
        vColor = aColor;
        vKind = aKind;
        gl_PointSize = aSize * (0.82 + 0.3 * tw);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float mask;
        if (vKind > 0.5) {
          float arm = exp(-abs(p.x) * 13.0) * pow(max(0.0, 1.0 - abs(p.y)), 2.4)
                   + exp(-abs(p.y) * 13.0) * pow(max(0.0, 1.0 - abs(p.x)), 2.4);
          float core = smoothstep(0.45, 0.04, length(p));
          mask = clamp(arm + core, 0.0, 1.0);
        } else {
          mask = smoothstep(1.0, 0.25, length(p));
        }
        if (mask < 0.035) discard;
        gl_FragColor = vec4(vColor, vAlpha * mask);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(starGeo, starMaterial);
  stars.renderOrder = -12;
  stars.frustumCulled = false;
  group.add(stars);

  // ---- A soft astral halo behind the globe, never competing with it ----
  const auraMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uColor: { value: new THREE.Color("#9fbaff") },
      uWarm: { value: new THREE.Color("#f5d28b") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uWarm;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float halo = pow(max(0.0, 1.0 - d), 2.4);
        float ringQ = (d - 0.6) * 7.0;
        float ring = exp(-ringQ * ringQ) * 0.16;
        float breathe = 0.84 + 0.16 * sin(uTime * 0.5);
        vec3 col = mix(uColor, uWarm, smoothstep(0.15, 0.85, p.y * 0.5 + 0.5));
        float a = (halo * 0.2 + ring * 0.15) * breathe;
        gl_FragColor = vec4(col * (halo * 0.7 + ring), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 7.4), auraMaterial);
  aura.position.set(0, 1.62, -4.8);
  aura.renderOrder = -8;
  group.add(aura);

  // ---- A few nearer dust motes for depth; still quiet and sparse ----
  const DUST_COUNT = window.innerWidth < 700 ? 28 : 42;
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustPhases = new Float32Array(DUST_COUNT);
  const dustSizes = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = rng.range(-8, 8);
    dustPositions[i * 3 + 1] = rng.range(0.2, 6.6);
    dustPositions[i * 3 + 2] = rng.range(-7, 4);
    dustPhases[i] = rng.range(0, Math.PI * 2);
    dustSizes[i] = rng.range(0.8, 1.55);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute("aPhase", new THREE.BufferAttribute(dustPhases, 1));
  dustGeo.setAttribute("aSize", new THREE.BufferAttribute(dustSizes, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.12 + aPhase) * 0.24;
        p.y += sin(uTime * 0.16 + aPhase * 1.7) * 0.18;
        p.z += cos(uTime * 0.11 + aPhase * 1.3) * 0.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * 0.7 + aPhase * 5.0);
        vAlpha = 0.12 + 0.28 * tw;
        gl_PointSize = aSize * (0.8 + 0.2 * tw);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord * 2.0 - 1.0);
        if (d > 1.0) discard;
        gl_FragColor = vec4(vec3(0.82, 0.88, 1.0), vAlpha * (1.0 - d));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.renderOrder = -6;
  dust.frustumCulled = false;
  group.add(dust);

  const update = (elapsed: number) => {
    time.value = elapsed;
  };

  const dispose = () => {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, update, dispose };
}
