import * as THREE from "three";
import type { GifFrame } from "gifuct-js";
import { terrainHeight } from "../utils";

/**
 * Dancing skeleton GIF planted on the slope beside the cabin, tucked behind
 * the wild pines. The plane always faces the telescope camera, so the dance
 * reads clearly no matter where the player pans.
 */

const SKELETON_POS = { x: -24, z: -16.2 };
const SKELETON_HEIGHT = 3.4;
const SKELETON_FILE = "skeleton.gif";

type GifAsset = {
  frames: GifFrame[];
  width: number;
  height: number;
  starts: number[];
  duration: number;
};

type Player = {
  asset: GifAsset;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  patch: HTMLCanvasElement;
  patchCtx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  frameIndex: number;
  elapsed: number;
  prev: GifFrame | null;
  saved: ImageData | null;
};

/** Reuse decoded frame buffers instead of allocating ImageData every frame. */
const frameImageCache = new WeakMap<GifFrame, ImageData>();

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
  let patchImage = frameImageCache.get(frame);
  if (!patchImage) {
    patchImage = new ImageData(new Uint8ClampedArray(frame.patch), width, height);
    frameImageCache.set(frame, patchImage);
  }
  player.patchCtx.clearRect(0, 0, asset.width, asset.height);
  player.patchCtx.putImageData(patchImage, left, top);
  ctx.drawImage(player.patch, 0, 0);
  player.prev = frame;
  player.texture.needsUpdate = true;
}

export type SkeletonStickerHandle = {
  group: THREE.Group;
  update: (dt: number) => void;
};

export function createCabinSkeleton(cameraPosition: THREE.Vector3): SkeletonStickerHandle {
  const group = new THREE.Group();
  group.name = "cabinSkeleton";

  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.position.set(
    SKELETON_POS.x,
    terrainHeight(SKELETON_POS.x, SKELETON_POS.z) + SKELETON_HEIGHT / 2 - 0.1,
    SKELETON_POS.z,
  );
  mesh.scale.set(SKELETON_HEIGHT, SKELETON_HEIGHT, 1);
  mesh.lookAt(cameraPosition);
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);

  let player: Player | null = null;
  const url = `${import.meta.env.BASE_URL}gifs/${SKELETON_FILE}`;

  fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`GIF ${url} failed with ${res.status}`);
      return res.arrayBuffer();
    })
    .then(async (buffer) => {
      const { parseGIF, decompressFrames } = await import("gifuct-js");
      const gif = parseGIF(buffer) as { lsd: { width: number; height: number } };
      const frames = decompressFrames(gif, true);
      if (!frames.length) throw new Error(`GIF ${url} has no frames`);
      const starts: number[] = [];
      let total = 0;
      for (const frame of frames) {
        starts.push(total);
        const delay = Number.isFinite(frame.delay) ? frame.delay : 80;
        total += Math.max(20, Math.min(500, delay));
      }
      const asset: GifAsset = {
        frames,
        width: gif.lsd.width,
        height: gif.lsd.height,
        starts,
        duration: Math.max(20, total),
      };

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
      // Same brightness convention as the moon GIFs: raw sRGB pixels pass through.
      texture.colorSpace = THREE.LinearSRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;

      player = {
        asset,
        canvas,
        ctx,
        patch,
        patchCtx,
        texture,
        frameIndex: 0,
        elapsed: 0,
        prev: null,
        saved: null,
      };
      drawFrame(player);
      material.map = texture;
      material.needsUpdate = true;

      const aspect = Math.max(0.5, Math.min(1.8, asset.width / asset.height));
      mesh.scale.set(SKELETON_HEIGHT * aspect, SKELETON_HEIGHT, 1);
      mesh.visible = true;
    })
    .catch((error) => {
      console.warn("Não foi possível carregar o GIF do esqueleto:", error);
    });

  return {
    group,
    update: (dt) => {
      if (!player) return;
      player.elapsed = (player.elapsed + dt * 1000) % player.asset.duration;
      let index = 0;
      for (let i = 0; i < player.asset.starts.length; i++) {
        if (player.elapsed >= player.asset.starts[i]) index = i;
        else break;
      }
      if (index !== player.frameIndex) {
        player.frameIndex = index;
        drawFrame(player);
      }
    },
  };
}
