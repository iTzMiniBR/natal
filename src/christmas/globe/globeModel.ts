import * as THREE from "three";

/**
 * Proportions shared by the model, the glitter simulation and the camera fit.
 * Everything is authored in "globe units"; the scene can be dropped into any
 * viewport without changing the asset itself.
 */
export const GLOBE_GEOMETRY = {
  sphereRadius: 1.22,
  sphereCenterY: 1.73,
  baseHeight: 0.69,
  snowTopY: 1.054,
  modelWidth: 2.72,
  modelHeight: 2.96,
  modelCenterY: 1.49,
  // Depth of the artwork plane: the glitter uses it to decide which flecks
  // rest in front of the picture and which ones stay behind it.
  artworkZ: 0.16,
} as const;

const GOLD = "#c9973f";
const LACQUER = "#4a1524";
// The mound inside the glass is grass now: four tones so it reads as turf
// rather than one flat disc of green.
const GRASS = ["#2f7d38", "#44943f", "#5cae4a", "#7bc95e"];

/**
 * The artwork ships with a flat black plate behind it. Instead of a black
 * rectangle inside the glass, we rebuild it as pixel art with a real alpha
 * channel: only the dark area connected to the border is cleared, so dark
 * details inside the drawing (outlines, shadows) survive.
 */
function keyOutBackground(image: HTMLImageElement) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // `max` channel reads near-black reliably, whatever the background tint is.
  const lum = (i: number) => Math.max(data[i], data[i + 1], data[i + 2]);
  const DARK = 58;
  const clear = new Uint8Array(width * height);
  const stack: number[] = [];

  // A pixel joins the plate if it is dark, or if the file already marked it as
  // transparent (some exports keep a bright colour under alpha 0).
  const visit = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (clear[p]) return;
    const i = p * 4;
    if (data[i + 3] >= 40 && lum(i) > DARK) return;
    clear[p] = 1;
    stack.push(p);
  };

  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    visit(0, y);
    visit(width - 1, y);
  }

  while (stack.length) {
    const p = stack.pop() as number;
    const x = p % width;
    const y = (p - x) / width;
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }

  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    if (clear[p]) {
      data[i + 3] = 0;
      continue;
    }
    // Anti-aliased edge pixels were blended against the black plate; lift them
    // so the artwork does not keep a dark halo inside the glass.
    const x = p % width;
    const y = (p - x) / width;
    const touchesCut =
      (x > 0 && clear[p - 1]) ||
      (x < width - 1 && clear[p + 1]) ||
      (y > 0 && clear[p - width]) ||
      (y < height - 1 && clear[p + width]);
    if (touchesCut && lum(i) < 150) {
      data[i] = Math.min(255, data[i] * 1.3 + 14);
      data[i + 1] = Math.min(255, data[i + 1] * 1.3 + 14);
      data[i + 2] = Math.min(255, data[i + 2] * 1.3 + 14);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function createEnvironmentMap() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#070a23");
  sky.addColorStop(0.46, "#111842");
  sky.addColorStop(0.72, "#293369");
  sky.addColorStop(1, "#080a24");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  const glow = (
    x: number,
    y: number,
    r: number,
    color: string,
    alpha: number,
  ) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(0.36, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };

  // Soft studio windows: the large warm one becomes the glass highlight.
  glow(176, 104, 238, "rgba(255,247,220,1)", 0.95);
  glow(770, 254, 188, "rgba(137,190,255,1)", 0.62);
  glow(930, 404, 210, "rgba(245,190,105,1)", 0.54);
  glow(536, 40, 140, "rgba(255,255,255,1)", 0.45);
  glow(70, 430, 170, "rgba(104,82,180,1)", 0.46);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

function goldMaterial(envMap: THREE.Texture | null) {
  return new THREE.MeshStandardMaterial({
    color: GOLD,
    metalness: 0.82,
    roughness: 0.3,
    envMap,
    envMapIntensity: 1.4,
    emissive: new THREE.Color("#2a1505"),
    emissiveIntensity: 0.18,
    flatShading: true,
  });
}

function createGlassMaterial(envMap: THREE.Texture | null) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnv: { value: envMap },
      uKeyDir: { value: new THREE.Vector3(-0.52, 0.72, 0.46).normalize() },
      uFillDir: { value: new THREE.Vector3(0.66, 0.24, 0.72).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform sampler2D uEnv;
      uniform vec3 uKeyDir;
      uniform vec3 uFillDir;
      varying vec3 vWorld;
      varying vec3 vNormalW;

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(cameraPosition - vWorld);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.35);
        vec3 r = reflect(-v, n);

        // Equirectangular environment lookup: broad, convincing reflections.
        float envU = atan(r.z, r.x) / 6.2831853 + 0.5;
        float envV = acos(clamp(r.y, -1.0, 1.0)) / 3.1415926;
        vec3 env = texture2D(uEnv, vec2(envU, envV)).rgb;

        float key = pow(max(dot(r, uKeyDir), 0.0), 115.0);
        float fill = pow(max(dot(r, uFillDir), 0.0), 42.0);
        float halo = pow(max(dot(r, uKeyDir), 0.0), 7.0);

        vec3 coolTint = vec3(0.58, 0.73, 0.96);
        vec3 warmTint = vec3(1.0, 0.91, 0.73);
        vec3 tint = mix(coolTint, warmTint, smoothstep(-0.35, 0.85, n.y));
        vec3 col = env * tint * 1.22;
        col += vec3(1.0, 0.97, 0.88) * key * 0.92;
        col += vec3(0.62, 0.82, 1.0) * fill * 0.48;
        col += vec3(0.9, 0.8, 1.0) * halo * 0.035;
        col += vec3(1.0, 0.77, 0.4) * pow(1.0 - ndv, 5.0) * 0.12;

        // A barely-there travelling shimmer keeps the glass alive.
        float shimmer = pow(max(0.0, sin(envU * 18.85 + uTime * 0.42 + envV * 8.0)), 18.0);
        col += vec3(1.0, 0.96, 0.84) * shimmer * 0.035;

        float alpha = 0.032 + fresnel * 0.47 + key * 0.48 + fill * 0.13;
        alpha = clamp(alpha, 0.0, 0.76);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

function createBase(envMap: THREE.Texture | null) {
  const group = new THREE.Group();
  group.name = "globe-base";

  // A dozen flat facets, like the rest of the diorama: the base is carved, not
  // polished. Flat shading keeps every plane readable as its own piece of turf.
  const RADIAL = 12;
  // Half a facet off, so a flat face (not a corner) greets the viewer.
  group.rotation.y = Math.PI / RADIAL;

  const bodyProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(1.06, 0),
    new THREE.Vector2(1.34, 0.08),
    new THREE.Vector2(1.28, 0.16),
    new THREE.Vector2(1.05, 0.25),
    new THREE.Vector2(1.02, 0.41),
    new THREE.Vector2(1.16, 0.54),
    new THREE.Vector2(1.24, 0.63),
    new THREE.Vector2(1.02, 0.7),
  ];
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(bodyProfile, RADIAL),
    new THREE.MeshStandardMaterial({
      color: LACQUER,
      metalness: 0.14,
      roughness: 0.5,
      envMap,
      envMapIntensity: 0.7,
      flatShading: true,
    }),
  );
  body.castShadow = false;
  group.add(body);

  // One plain ivory band where the glass is seated.
  const seat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.96, 0.07, RADIAL),
    new THREE.MeshStandardMaterial({
      color: "#ded0b0",
      metalness: 0.12,
      roughness: 0.72,
      envMap,
      envMapIntensity: 0.4,
      flatShading: true,
    }),
  );
  seat.position.y = 0.7;
  group.add(seat);

  const gold = goldMaterial(envMap);

  // Two chunky brass bands: one rimming the glass seat, one around the foot.
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.05, 5, RADIAL + 2),
    gold,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.715;
  group.add(collar);

  const footRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.31, 0.055, 5, RADIAL + 2),
    gold,
  );
  footRing.rotation.x = Math.PI / 2;
  footRing.position.y = 0.1;
  group.add(footRing);

  // A quiet red velvet cord, tied once towards the back.
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: "#7c1e2e",
    metalness: 0.04,
    roughness: 0.8,
    envMap,
    envMapIntensity: 0.35,
    flatShading: true,
  });
  const ribbon = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.075, 4, RADIAL + 2),
    ribbonMat,
  );
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.y = 0.33;
  group.add(ribbon);
  const bowKnot = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.12, 0),
    ribbonMat,
  );
  bowKnot.position.set(0, 0.35, 1.13);
  bowKnot.scale.set(1.35, 0.8, 0.75);
  group.add(bowKnot);

  // Grass mound just inside the glass: the picture stands on it and the glitter
  // settles into it. Four tones are quantised up its height so the turf keeps a
  // low-poly palette instead of one flat wash of green.
  const snowGeometry = new THREE.SphereGeometry(0.9, 16, 10);
  const snowPosition = snowGeometry.attributes.position;
  const snowColors = new Float32Array(snowPosition.count * 3);
  const tone = new THREE.Color();
  for (let i = 0; i < snowPosition.count; i++) {
    const t = (snowPosition.getY(i) / 0.9 + 1) * 0.5;
    const level = Math.min(
      GRASS.length - 1,
      Math.max(0, Math.floor(t * GRASS.length)),
    );
    tone.set(GRASS[level]);
    snowColors[i * 3] = tone.r;
    snowColors[i * 3 + 1] = tone.g;
    snowColors[i * 3 + 2] = tone.b;
  }
  snowGeometry.setAttribute("color", new THREE.BufferAttribute(snowColors, 3));

  const snow = new THREE.Mesh(
    snowGeometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.92,
      envMap,
      envMapIntensity: 0.24,
      emissive: new THREE.Color("#1f2f1c"),
      emissiveIntensity: 0.16,
      flatShading: true,
    }),
  );
  snow.scale.set(1, 0.16, 1);
  snow.position.y = 0.91;
  group.add(snow);

  // Loose tufts of turf around the mound, each its own green.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const drift = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.23 + (i % 2) * 0.045, 0),
      new THREE.MeshStandardMaterial({
        color: GRASS[i % GRASS.length],
        metalness: 0,
        roughness: 0.94,
        envMap,
        envMapIntensity: 0.2,
        flatShading: true,
      }),
    );
    drift.scale.set(1.4, 0.3, 1.05);
    drift.position.set(Math.cos(a) * 0.56, 0.985, Math.sin(a) * 0.56);
    group.add(drift);
  }

  return group;
}

export type GlobeModel = {
  group: THREE.Group;
  image: THREE.Mesh;
  glass: THREE.Mesh;
  update: (elapsed: number) => void;
  dispose: () => void;
};

export function createGlobeModel(): GlobeModel {
  const group = new THREE.Group();
  group.name = "snow-globe";
  const envMap = createEnvironmentMap();

  group.add(createBase(envMap));

  // The user's artwork is kept as a flat, un-deformed plane with nearest
  // sampling. It is grounded on the inner snow and framed by the curved glass.
  // alphaTest keeps the artwork in the opaque pass: hard pixel edges, correct
  // depth, and no sorting surprises with the glass in front of it.
  const imageMaterial = new THREE.MeshBasicMaterial({
    transparent: false,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    depthWrite: true,
    toneMapped: false,
  });
  const image = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), imageMaterial);
  image.visible = false;
  image.position.set(0, 1.6, GLOBE_GEOMETRY.artworkZ);
  image.rotation.x = -0.035;
  // Drawn after the back layer of glitter (renderOrder 1), so the picture
  // always covers the flecks resting behind it.
  image.renderOrder = 2;
  group.add(image);

  // Faint contact shadow where the artwork meets the snow. It is sized to the
  // picture once the file reports its dimensions.
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 128;
  shadowCanvas.height = 64;
  const shadowCtx = shadowCanvas.getContext("2d");
  if (shadowCtx) {
    const g = shadowCtx.createRadialGradient(64, 32, 2, 64, 32, 58);
    g.addColorStop(0, "rgba(8,8,22,0.5)");
    g.addColorStop(0.52, "rgba(8,8,22,0.2)");
    g.addColorStop(1, "rgba(8,8,22,0)");
    shadowCtx.fillStyle = g;
    shadowCtx.fillRect(0, 0, 128, 64);
  }
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 2;
  shadow.visible = false;
  group.add(shadow);

  const textureLoader = new THREE.TextureLoader();
  textureLoader.load(
    `${import.meta.env.BASE_URL}images/globo-canarana.webp`,
    (loaded) => {
      const source = loaded.image as HTMLImageElement | undefined;
      let texture: THREE.Texture = loaded;
      if (source) {
        let cut: HTMLCanvasElement | null = null;
        try {
          cut = keyOutBackground(source);
        } catch {
          cut = null;
        }
        if (cut) {
          const canvasTexture = new THREE.CanvasTexture(cut);
          loaded.dispose();
          texture = canvasTexture;
        }
      }

      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.colorSpace = THREE.NoColorSpace;
      texture.needsUpdate = true;
      imageMaterial.map = texture;
      imageMaterial.needsUpdate = true;

      const source0 = texture.image as { width: number; height: number };
      const aspect = (source0?.width || 1) / Math.max(1, source0?.height || 1);

      // Grow the artwork until its four corners just touch the inside of the
      // glass sphere, and pin its bottom to the snow so it stands on the
      // pedestal instead of hovering in the middle of the globe.
      const sphereCenterY = GLOBE_GEOMETRY.sphereCenterY;
      const planeZ = GLOBE_GEOMETRY.artworkZ;
      const radius = GLOBE_GEOMETRY.sphereRadius - 0.03;
      const crossR2 = radius * radius - planeZ * planeZ;
      const bottomY = GLOBE_GEOMETRY.snowTopY - 0.02;
      const dy = bottomY - sphereCenterY;
      const quad = (aspect * aspect) / 4 + 1;
      const discriminant = dy * dy - quad * (dy * dy - crossR2);
      const h = (-dy + Math.sqrt(Math.max(0.04, discriminant))) / quad;
      const w = aspect * h;

      image.scale.set(w, h, 1);
      image.position.set(0, bottomY + h / 2, planeZ);
      image.rotation.x = -0.03;
      image.visible = true;

      shadow.scale.set(w * 0.98, 0.5, 1);
      shadow.position.set(0, GLOBE_GEOMETRY.snowTopY + 0.006, planeZ + 0.02);
      shadow.visible = true;
    },
    undefined,
    () => {
      image.visible = false;
    },
  );

  const glassMaterial = createGlassMaterial(envMap);
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_GEOMETRY.sphereRadius, 44, 30),
    glassMaterial,
  );
  glass.position.y = GLOBE_GEOMETRY.sphereCenterY;
  glass.renderOrder = 6;
  group.add(glass);

  // A barely visible inner shell adds the optical weight of real glass.
  const innerShell = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_GEOMETRY.sphereRadius * 0.976, 30, 20),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#b8d8ff"),
      transparent: true,
      opacity: 0.045,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  innerShell.position.y = GLOBE_GEOMETRY.sphereCenterY;
  innerShell.renderOrder = 4;
  group.add(innerShell);

  const update = (elapsed: number) => {
    glassMaterial.uniforms.uTime.value = elapsed;
  };

  const dispose = () => {
    envMap?.dispose();
    shadowTexture.dispose();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    imageMaterial.map?.dispose();
  };

  return { group, image, glass, update, dispose };
}
