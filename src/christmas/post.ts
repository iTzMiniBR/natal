import * as THREE from "three";
import { PALETTE_VECTORS } from "./palette";

// Same nearest-palette snap as the old 58-entry fragment loop, precomputed
// into a tiny 2D atlas (z slices of an RGB cube) so mobile GPUs do one
// texture fetch instead of ~58 weighted distance tests per pixel.
const LUT_SIZE = 40;
const LUT_WIDTH = LUT_SIZE * LUT_SIZE;
const LUT_HEIGHT = LUT_SIZE;

function buildPaletteLut(): THREE.DataTexture {
  const data = new Uint8Array(LUT_WIDTH * LUT_HEIGHT * 4);
  const palette = PALETTE_VECTORS.map((c) => [c.x, c.y, c.z] as const);
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const inv = 1 / (LUT_SIZE - 1);
  for (let iz = 0; iz < LUT_SIZE; iz++) {
    const b = iz * inv;
    for (let iy = 0; iy < LUT_SIZE; iy++) {
      const g = iy * inv;
      for (let ix = 0; ix < LUT_SIZE; ix++) {
        const r = ix * inv;
        let best = Infinity;
        let bestIndex = 0;
        for (let p = 0; p < palette.length; p++) {
          const dr = r - palette[p][0];
          const dg = g - palette[p][1];
          const db = b - palette[p][2];
          const dist = dr * dr * 0.9 + dg * dg * 1.2 + db * db * 0.7;
          if (dist < best) {
            best = dist;
            bestIndex = p;
          }
        }
        const chosen = palette[bestIndex];
        const row = ix;
        const col = iz * LUT_SIZE + iy;
        const idx = (row * LUT_WIDTH + col) * 4;
        data[idx] = toByte(chosen[0]);
        data[idx + 1] = toByte(chosen[1]);
        data[idx + 2] = toByte(chosen[2]);
        data[idx + 3] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(
    data,
    LUT_WIDTH,
    LUT_HEIGHT,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

const FULLSCREEN_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAGMENT = `
precision highp float;
uniform sampler2D tInput;
uniform float uThreshold;
varying vec2 vUv;

void main() {
  vec3 c = texture2D(tInput, vUv).rgb;
  float l = max(max(c.r, c.g), c.b);
  float k = smoothstep(uThreshold, uThreshold + 0.3, l);
  gl_FragColor = vec4(c * k, 1.0);
}
`;

const BLUR_FRAGMENT = `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uDir;
varying vec2 vUv;

void main() {
  vec3 s = texture2D(tInput, vUv).rgb * 0.4;
  s += texture2D(tInput, vUv + uDir * 1.0).rgb * 0.24;
  s += texture2D(tInput, vUv - uDir * 1.0).rgb * 0.24;
  s += texture2D(tInput, vUv + uDir * 2.0).rgb * 0.06;
  s += texture2D(tInput, vUv - uDir * 2.0).rgb * 0.06;
  gl_FragColor = vec4(s, 1.0);
}
`;

const COMPOSITE_FRAGMENT = `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uRes;
uniform float uBloom;
uniform float uTime;
uniform float uFogAmount;
uniform float uBeat;
uniform float uFade;
uniform float uDither;
uniform sampler2D tPaletteLut;
varying vec2 vUv;

float fogHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float fogNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fogHash(i);
  float b = fogHash(i + vec2(1.0, 0.0));
  float c = fogHash(i + vec2(0.0, 1.0));
  float d = fogHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fogFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * fogNoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
float fogFbmLow(vec2 p) {
  return 0.62 * fogNoise(p) + 0.38 * fogNoise(p * 2.07 + vec2(3.1, 5.7));
}
vec3 fogRainbow(float h) {
  vec3 k = abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0;
  return clamp(k, 0.0, 1.0);
}

float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x / 2.0 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) {
  return bayer2(0.5 * a) * 0.25 + bayer2(a);
}
float bayer8(vec2 a) {
  return bayer4(0.5 * a) * 0.25 + bayer2(a);
}

void main() {
  vec3 sceneCol = texture2D(tScene, vUv).rgb;
  vec3 bloom = texture2D(tBloom, vUv).rgb;

  vec3 col = sceneCol + bloom * uBloom;

  // Soft vignette keeps the eye on the tree
  vec2 c = vUv - 0.5;
  float vig = 1.0 - dot(c, c) * 0.85;
  col *= clamp(vig, 0.0, 1.0);

  // Vivid colored fog hugging only the four corners; radio-only.
  if (uFogAmount > 0.001) {
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 fp = vec2(vUv.x * aspect, vUv.y);
    float dx = min(vUv.x, 1.0 - vUv.x) * aspect;
    float dy = min(vUv.y, 1.0 - vUv.y);
    float corner = (1.0 - smoothstep(0.0, 0.36, dx)) * (1.0 - smoothstep(0.0, 0.36, dy));
    corner = pow(corner, 0.75);

    float t = uTime * 1.6;
    vec2 flow = vec2(t * 0.11, -t * 0.09);
    vec2 wq = fp * 2.4 + flow * 0.5;
    float wa = fogFbmLow(wq + vec2(t * 0.17, -t * 0.13));
    float wb = fogFbmLow(wq * 1.15 + vec2(-t * 0.15, t * 0.18) + 6.3);
    vec2 fuv = fp + (vec2(wa, wb) - 0.5) * 0.2;

    float drift = fogFbm(fuv * 4.2 + flow * 1.4);
    float fog = corner * (0.55 + 0.75 * drift);
    fog = smoothstep(0.18, 0.72, fog);

    // Moving rainbow: hue drifts with time, noise and position.
    float hue = fogFbm(fuv * 1.5 + vec2(t * 0.12, -t * 0.09)) * 0.55;
    hue += fogFbm(fuv * 2.3 - vec2(t * 0.08, t * 0.1) + 4.0) * 0.3;
    hue += vUv.x * 0.5 + (1.0 - vUv.y) * 0.32;
    hue += uTime * 0.16;
    vec3 fogCol = fogRainbow(fract(hue));
    float wisp = smoothstep(0.55, 0.9, drift) * fog;
    fogCol = mix(fogCol, vec3(1.0), 0.06 + 0.1 * wisp);
    // Translucent veil: colorful but clearly see-through.
    col = mix(col, fogCol, clamp(fog * (0.24 + 0.11 * wisp) * uFogAmount, 0.0, 0.4));
  }

  // Colored pixel rain ONLY in narrow vertical strips on the left/right
  // camera borders; drops fall with a gentle zigzag and shrink as they go.
  if (uFogAmount > 0.001) {
    float sx = min(vUv.x, 1.0 - vUv.x);
    float border = 1.0 - smoothstep(0.055, 0.105, sx);
    if (border > 0.001) {
      vec2 cellSize = vec2(0.05, 0.13);
      vec2 q = vec2(vUv.x / cellSize.x, vUv.y / cellSize.y);
      vec2 id = floor(q);
      vec2 f = fract(q);
      float seed = fogHash(id + vec2(3.1, 7.7));
      float seed2 = fogHash(id * 1.31 + vec2(11.3, 4.9));
      float alive = step(0.3, seed);
      float fall = fract(seed2 + uTime * (0.28 + 0.35 * seed));
      float dropY = 1.0 - fall;
      // Size shrinks continuously while the drop falls.
      float sizeK = mix(1.2, 0.22, fall) * (1.0 + 0.12 * uBeat);
      float zig = sin(uTime * (2.1 + 1.7 * seed2) + seed * 12.0) * 0.12 * sizeK;
      float dropX = 0.5 + zig + (seed2 - 0.5) * 0.28;
      float dx = abs(f.x - dropX);
      float dy = fract(f.y - dropY + 1.0);
      float w = 0.13 * sizeK;
      float head = step(dx, w) * step(max(dx, abs(fract(dy + 0.5) - 0.5)), w);
      float tl = 0.36 * sizeK;
      float tail = step(dx, 0.09 * sizeK) * step(dy, tl) * (1.0 - dy / max(tl, 0.001)) * 0.55;
      float pAlpha = (head + tail) * alive * border * (0.7 + 0.5 * uBeat);
      float hueP = fract(seed * 3.7 + vUv.x * 1.1 + uTime * 0.1 + uBeat * 0.2);
      vec3 pCol = mix(fogRainbow(hueP), vec3(1.0), 0.15);
      col = mix(col, pCol, clamp(pAlpha * uFogAmount, 0.0, 0.95));
    }
  }

  // Ordered (bayer) dithering right before the palette snap: this is what
  // turns the smooth shading into hand-drawn pixel-art stippling.
  vec2 px = floor(vUv * uRes);
  float dither = bayer8(px) - 0.5;
  col += dither * 0.1 * uDither;

  // Quantize to the atlas grid, then fetch the precomputed palette color.
  vec3 q = floor(clamp(col, 0.0, 1.0) * float(${LUT_SIZE - 1}) + 0.5);
  vec2 lutUv = vec2(
    (q.z * float(${LUT_SIZE}) + q.y + 0.5) / float(${LUT_WIDTH}),
    (q.x + 0.5) / float(${LUT_HEIGHT})
  );
  vec3 outCol = texture2D(tPaletteLut, lutUv).rgb;

  // Cinematic curtain: applied after the palette snap so every pixel,
  // including bloom and fog, reaches true black at uFade = 1.
  outCol *= 1.0 - clamp(uFade, 0.0, 1.0);
  gl_FragColor = vec4(outCol, 1.0);
}
`;

const PRESENT_FRAGMENT = `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uRes;
varying vec2 vUv;

void main() {
  // Snap every output pixel to its low-res texel center so scaling to the
  // real device resolution is always hard-edged, even where the browser
  // ignores CSS image-rendering: pixelated.
  vec2 uv = (floor(vUv * uRes) + 0.5) / uRes;
  gl_FragColor = vec4(texture2D(tInput, uv).rgb, 1.0);
}
`;

function makeTarget(width: number, height: number, depth: boolean) {
  return new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: depth,
    stencilBuffer: false,
    generateMipmaps: false,
  });
}

/** Low-res render + bloom + ordered dither + limited palette snap. */
export class PixelPost {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private rtScene: THREE.WebGLRenderTarget;
  private rtBright: THREE.WebGLRenderTarget;
  private rtBlurA: THREE.WebGLRenderTarget;
  private rtBlurB: THREE.WebGLRenderTarget;
  private rtFinal: THREE.WebGLRenderTarget;
  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private presentMat: THREE.ShaderMaterial;
  private paletteLut: THREE.DataTexture;
  private width: number;
  private height: number;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.paletteLut = buildPaletteLut();

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uThreshold: { value: 0.8 },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uDir: { value: new THREE.Vector2() },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uRes: { value: new THREE.Vector2(width, height) },
        uBloom: { value: 0.72 },
        uTime: { value: 0 },
        uFogAmount: { value: 0 },
        uBeat: { value: 0 },
        uFade: { value: 0 },
        uDither: { value: 1 },
        tPaletteLut: { value: this.paletteLut },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.presentMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uRes: { value: new THREE.Vector2(width, height) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: PRESENT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.brightMat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    this.rtScene = makeTarget(width, height, true);
    this.rtBright = makeTarget(width, height, false);
    this.rtBlurA = makeTarget(width, height, false);
    this.rtBlurB = makeTarget(width, height, false);
    this.rtFinal = makeTarget(width, height, false);
  }

  setSize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.rtScene.setSize(width, height);
    this.rtBright.setSize(width, height);
    this.rtBlurA.setSize(width, height);
    this.rtBlurB.setSize(width, height);
    this.rtFinal.setSize(width, height);
    (this.compositeMat.uniforms.uRes.value as THREE.Vector2).set(width, height);
    (this.presentMat.uniforms.uRes.value as THREE.Vector2).set(width, height);
  }

  render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    time = 0,
    fogAmount = 0,
    beat = 0,
    fade = 0,
    dither = 1,
  ) {
    const r = this.renderer;
    this.compositeMat.uniforms.uTime.value = time;
    this.compositeMat.uniforms.uFogAmount.value = fogAmount;
    this.compositeMat.uniforms.uBeat.value = beat;
    this.compositeMat.uniforms.uFade.value = fade;
    this.compositeMat.uniforms.uDither.value = dither;

    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);

    this.quad.material = this.brightMat;
    this.brightMat.uniforms.tInput.value = this.rtScene.texture;
    r.setRenderTarget(this.rtBright);
    r.render(this.scene, this.camera);

    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tInput.value = this.rtBright.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(1 / this.width, 0);
    r.setRenderTarget(this.rtBlurA);
    r.render(this.scene, this.camera);

    this.blurMat.uniforms.tInput.value = this.rtBlurA.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.height);
    r.setRenderTarget(this.rtBlurB);
    r.render(this.scene, this.camera);

    this.quad.material = this.compositeMat;
    this.compositeMat.uniforms.tScene.value = this.rtScene.texture;
    this.compositeMat.uniforms.tBloom.value = this.rtBlurB.texture;
    r.setRenderTarget(this.rtFinal);
    r.render(this.scene, this.camera);

    // Hard nearest upscale into the device-resolution canvas.
    this.quad.material = this.presentMat;
    this.presentMat.uniforms.tInput.value = this.rtFinal.texture;
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.rtScene.dispose();
    this.rtBright.dispose();
    this.rtBlurA.dispose();
    this.rtBlurB.dispose();
    this.rtFinal.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.presentMat.dispose();
    this.paletteLut.dispose();
    (this.quad.geometry as THREE.BufferGeometry).dispose();
  }
}
