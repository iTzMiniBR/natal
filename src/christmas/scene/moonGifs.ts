import * as THREE from "three";
import type { GifFrame } from "gifuct-js";

/**
 * Tiny animated GIF "stickers" pasted on the moon's visible hemisphere. At
 * normal distance they are sub-pixel specks; once the moon grows and the
 * telescope zooms in they become clearly readable. Loading/animation starts
 * only when the stickers are actually big enough to see, keeping startup and
 * steady-state phone cost low.
 */

const MEDIA: Array<{
  file: string;
  animated: boolean;
  opacity?: number;
  onTop?: boolean;
}> = [
  { file: "nerd-dance.gif", animated: true },
  { file: "popcat.gif", animated: true },
  { file: "cat.gif", animated: true },
  { file: "rat.gif", animated: true },
  { file: "baby.gif", animated: true },
  { file: "dog.gif", animated: true },
  { file: "cat-yawn.gif", animated: true },
  { file: "cat-blurry.jpg", animated: false },
  { file: "cat-stare.jpg", animated: false },
  { file: "mike.webp", animated: false },
  { file: "vclegal.webp", animated: false, opacity: 0.25, onTop: true },
  { file: "brega.webp", animated: false, opacity: 0.25, onTop: true },
  { file: "msgs.webp", animated: false, opacity: 0.25, onTop: true },
  { file: "nsei.webp", animated: false, opacity: 0.25, onTop: true },
];

// Scattered across the moon's upper half (angles 0..PI sweep from the right
// limb, over the top, to the left limb) so none fall below the horizon line
// the telescope can actually reach. Sizes stay tiny on purpose.
const PLACEMENTS: Array<{ angle: number; dist: number; size: number }> = [
  { angle: 0.12, dist: 0.74, size: 0.76 },
  { angle: 0.44, dist: 0.3, size: 0.68 },
  { angle: 0.75, dist: 0.66, size: 0.82 },
  { angle: 1.06, dist: 0.34, size: 0.7 },
  { angle: 1.38, dist: 0.8, size: 0.8 },
  { angle: 1.7, dist: 0.28, size: 0.72 },
  { angle: 2.0, dist: 0.7, size: 0.84 },
  { angle: 2.32, dist: 0.36, size: 0.66 },
  { angle: 2.64, dist: 0.78, size: 0.78 },
  { angle: 2.95, dist: 0.32, size: 0.7 },
];

// Extra stickers land in random spots across the same upper band, kept apart
// from the fixed spots and from each other. Seeded so the layout stays stable
// between reloads.
function makeRandomPlacements(
  count: number,
  fixed: Array<{ angle: number; dist: number; size: number }>,
): Array<{ angle: number; dist: number; size: number }> {
  let seed = 0x5c3a1f27;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const out = [...fixed];
  const taken = fixed.map((p) => ({
    x: Math.cos(p.angle) * p.dist,
    y: Math.sin(p.angle) * p.dist,
  }));
  for (let n = 0; n < count; n++) {
    for (let tries = 0; tries < 600; tries++) {
      const angle = 0.2 + rand() * (Math.PI - 0.4);
      const dist = 0.2 + rand() * 0.6;
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist;
      if (taken.some((p) => Math.hypot(p.x - x, p.y - y) < 0.18)) continue;
      taken.push({ x, y });
      out.push({ angle, dist, size: 0.68 + Math.round(rand() * 12) / 100 });
      break;
    }
  }
  return out;
}

const ALL_PLACEMENTS = makeRandomPlacements(
  MEDIA.length - PLACEMENTS.length,
  PLACEMENTS,
);

type GifFramePatch = Pick<GifFrame, "dims" | "delay" | "disposalType" | "patch">;

type GifAsset = {
  frames: GifFramePatch[];
  width: number;
  height: number;
  starts: number[];
  duration: number;
};

const assetCache = new Map<string, Promise<GifAsset>>();
type GifWireFrame = Omit<GifFramePatch, "patch"> & {
  patchBuffer: ArrayBuffer;
  patchByteOffset: number;
  patchByteLength: number;
};
type GifDecodeResponse =
  | { id: number; error: string }
  | { id: number; width: number; height: number; frames: GifWireFrame[] };

const pendingGifDecodes = new Map<
  number,
  { resolve: (asset: Pick<GifAsset, "frames" | "width" | "height">) => void; reject: (error: Error) => void }
>();
let gifDecoder: Worker | null = null;
let nextGifDecodeId = 0;

function getGifDecoder() {
  if (gifDecoder) return gifDecoder;

  const worker = new Worker(new URL("./gifDecoder.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (event: MessageEvent<GifDecodeResponse>) => {
    const request = pendingGifDecodes.get(event.data.id);
    if (!request) return;
    pendingGifDecodes.delete(event.data.id);

    if ("error" in event.data) {
      request.reject(new Error(event.data.error));
      return;
    }

    request.resolve({
      width: event.data.width,
      height: event.data.height,
      frames: event.data.frames.map((frame) => ({
        dims: frame.dims,
        delay: frame.delay,
        disposalType: frame.disposalType,
        patch: new Uint8ClampedArray(
          frame.patchBuffer,
          frame.patchByteOffset,
          frame.patchByteLength,
        ),
      })),
    });
  };
  worker.onerror = (event) => {
    const error = new Error(event.message || "GIF decoder worker failed");
    for (const request of pendingGifDecodes.values()) request.reject(error);
    pendingGifDecodes.clear();
    worker.terminate();
    if (gifDecoder === worker) gifDecoder = null;
  };
  gifDecoder = worker;
  return worker;
}

function decodeGif(buffer: ArrayBuffer): Promise<Pick<GifAsset, "frames" | "width" | "height">> {
  const id = ++nextGifDecodeId;
  return new Promise((resolve, reject) => {
    pendingGifDecodes.set(id, { resolve, reject });
    try {
      getGifDecoder().postMessage({ id, buffer }, [buffer]);
    } catch (error) {
      pendingGifDecodes.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function loadGifAsset(url: string): Promise<GifAsset> {
  const cached = assetCache.get(url);
  if (cached) return cached;
  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`GIF ${url} failed with ${res.status}`);
      return res.arrayBuffer();
    })
    .then(decodeGif)
    .then(({ frames, width, height }) => {
      if (!frames.length) throw new Error(`GIF ${url} has no frames`);
      const starts: number[] = [];
      let total = 0;
      for (const frame of frames) {
        starts.push(total);
        const delay = Number.isFinite(frame.delay) ? frame.delay : 80;
        total += Math.max(20, Math.min(500, delay));
      }
      return {
        frames,
        width,
        height,
        starts,
        duration: Math.max(20, total),
      };
    })
    .catch((error) => {
      assetCache.delete(url);
      throw error;
    });
  assetCache.set(url, promise);
  return promise;
}

type StaticAsset = { texture: THREE.Texture; width: number; height: number };

const staticCache = new Map<string, Promise<StaticAsset>>();
const imageLoader = new THREE.ImageLoader();

/** Static sticker image: one frame, with the same brightness as the GIFs. */
function loadStaticAsset(url: string): Promise<StaticAsset> {
  const cached = staticCache.get(url);
  if (cached) return cached;
  const promise = imageLoader.loadAsync(url).then((image) => {
    const texture = new THREE.Texture(image);
    // Renderer writes linear color, so raw sRGB pixels pass through as-is.
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    // Text stickers are minified a lot on the moon; mipmaps + anisotropy keep
    // thin strokes from breaking up as the camera pans.
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return { texture, width: image.width, height: image.height };
  });
  staticCache.set(url, promise);
  return promise;
}

type Player = {
  asset: GifAsset;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  patch: HTMLCanvasElement;
  patchCtx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  frameIndex: number;
  elapsed: number;
  timeSinceDraw: number;
  prev: GifFramePatch | null;
  saved: ImageData | null;
  drawn: boolean;
};

/** Frame pixels only need to be copied once per GIF frame globally. */
const patchImageCache = new WeakMap<GifFramePatch, ImageData>();

function drawFrame(player: Player) {
  const { asset, ctx, canvas } = player;
  const frame = asset.frames[player.frameIndex];
  if (!frame) return;

  if (player.prev) {
    if (player.prev.disposalType === 2) {
      ctx.clearRect(
        player.prev.dims.left,
        player.prev.dims.top,
        player.prev.dims.width,
        player.prev.dims.height,
      );
    } else if (player.prev.disposalType === 3 && player.saved) {
      ctx.putImageData(player.saved, 0, 0);
    }
  }
  if (frame.disposalType === 3) {
    player.saved = ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  const { width, height, left, top } = frame.dims;
  let patchImage = patchImageCache.get(frame);
  if (!patchImage) {
    patchImage = new ImageData(new Uint8ClampedArray(frame.patch), width, height);
    patchImageCache.set(frame, patchImage);
  }
  player.patchCtx.clearRect(0, 0, asset.width, asset.height);
  player.patchCtx.putImageData(patchImage, left, top);
  ctx.drawImage(player.patch, 0, 0);
  player.prev = frame;
  player.texture.needsUpdate = true;
  player.drawn = true;
}

export type MoonGifsHandle = {
  group: THREE.Group;
  /** `active` gates loading and animation; callers enable it only when the
   *  stickers are large enough to read. */
  update: (dt: number, camera: THREE.Camera, active?: boolean) => void;
};

export function createMoonGifs(
  moon: THREE.Mesh,
  radius: number,
  moonDir: THREE.Vector3,
): MoonGifsHandle {
  const group = new THREE.Group();
  group.name = "moonGifs";
  moon.add(group);

  const rot = new THREE.Euler(0.4, 0.8, 0.1);
  const invRot = new THREE.Quaternion().setFromEuler(rot).invert();

  // Tangent frame around the moon face that looks back at the yard (-moonDir):
  // "up" follows the world vertical, so offsets with positive sin stay above
  // the horizon the telescope can actually reach.
  const center = moonDir.clone().multiplyScalar(-1).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, center).normalize();
  const up = new THREE.Vector3().crossVectors(center, right).normalize();
  const plane = new THREE.PlaneGeometry(1, 1);
  const players: Player[] = [];
  const billboards: THREE.Mesh[] = [];
  const base = `${import.meta.env.BASE_URL}gifs/`;

  type Sticker = {
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    placement: { size: number };
    media: (typeof MEDIA)[number];
  };
  const stickers: Sticker[] = [];

  const applyAspect = (mesh: THREE.Mesh, size: number, width: number, height: number) => {
    const aspect = Math.max(0.5, Math.min(1.8, width / height));
    mesh.scale.set(size * aspect, size, 1);
  };

  ALL_PLACEMENTS.forEach((placement, i) => {
    const media = MEDIA[i % MEDIA.length];
    const file = media.file;
    const dir = center
      .clone()
      .addScaledVector(right, Math.cos(placement.angle) * placement.dist)
      .addScaledVector(up, Math.sin(placement.angle) * placement.dist)
      .normalize()
      .applyQuaternion(invRot)
      .normalize();

    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: media.opacity ?? 1,
      alphaTest: 0.08,
      depthWrite: false,
      // The note stickers sit above the moon and should never be clipped by the
      // foreground yard passing in front of it while the camera pans.
      depthTest: !media.onTop,
      fog: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(plane, material);
    mesh.position.copy(dir).multiplyScalar(radius * 1.02);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    mesh.frustumCulled = false;
    mesh.renderOrder = media.onTop ? 8 : 0;
    mesh.scale.set(placement.size, placement.size, 1);
    // Hidden until its lazy-loaded texture is ready.
    mesh.visible = false;
    group.add(mesh);
    if (!media.animated) billboards.push(mesh);
    stickers.push({ mesh, material, placement, media });
  });

  let assetsStarted = false;
  const startAssets = () => {
    if (assetsStarted) return;
    assetsStarted = true;
    for (const sticker of stickers) {
      const { mesh, material, placement, media } = sticker;
      const url = `${base}${media.file}`;
      if (!media.animated) {
        loadStaticAsset(url)
          .then((asset) => {
            material.map = asset.texture;
            material.needsUpdate = true;
            applyAspect(mesh, placement.size, asset.width, asset.height);
            mesh.visible = true;
          })
          .catch((error) => {
            console.warn("Não foi possível carregar a imagem da lua:", error);
          });
        continue;
      }

      loadGifAsset(url)
        .then((asset) => {
          const canvas = document.createElement("canvas");
          canvas.width = asset.width;
          canvas.height = asset.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          const patch = document.createElement("canvas");
          patch.width = asset.width;
          patch.height = asset.height;
          const patchCtx = patch.getContext("2d");
          if (!patchCtx) return;
          const texture = new THREE.CanvasTexture(canvas);
          // Renderer writes linear color, so raw sRGB pixels pass through as-is:
          // the GIFs stay as bright as the original files instead of darkening.
          texture.colorSpace = THREE.LinearSRGBColorSpace;
          texture.generateMipmaps = false;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;

          const player: Player = {
            asset,
            canvas,
            ctx,
            patch,
            patchCtx,
            texture,
            frameIndex: 0,
            elapsed: 0,
            timeSinceDraw: 0,
            prev: null,
            saved: null,
            drawn: false,
          };
          drawFrame(player);
          material.map = texture;
          material.needsUpdate = true;
          applyAspect(mesh, placement.size, asset.width, asset.height);
          mesh.visible = true;
          players.push(player);
        })
        .catch((error) => {
          console.warn("Não foi possível carregar o GIF da lua:", error);
        });
    }
  };

  return {
    group,
    update: (dt, camera, active = true) => {
      if (!active) return;
      if (!assetsStarted) startAssets();
      for (const mesh of billboards) {
        if (mesh.visible) mesh.lookAt(camera.position);
      }
      for (const player of players) {
        const dtMs = dt * 1000;
        player.elapsed = (player.elapsed + dtMs) % player.asset.duration;
        player.timeSinceDraw += dtMs;
        let index = 0;
        for (let i = 0; i < player.asset.starts.length; i++) {
          if (player.elapsed >= player.asset.starts[i]) index = i;
          else break;
        }
        if (
          !player.drawn ||
          (index !== player.frameIndex && player.timeSinceDraw >= 50)
        ) {
          player.frameIndex = index;
          player.timeSinceDraw = 0;
          drawFrame(player);
        }
      }
    },
  };
}
