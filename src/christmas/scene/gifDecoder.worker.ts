/// <reference lib="webworker" />

import { decompressFrames, parseGIF } from "gifuct-js";

type GifDecodeRequest = { id: number; buffer: ArrayBuffer };
type GifWireFrame = {
  dims: { width: number; height: number; top: number; left: number };
  delay: number;
  disposalType: number;
  patchBuffer: ArrayBuffer;
  patchByteOffset: number;
  patchByteLength: number;
};

self.addEventListener("message", (event: MessageEvent<GifDecodeRequest>) => {
  try {
    const gif = parseGIF(event.data.buffer) as {
      lsd: { width: number; height: number };
    };
    const frames = decompressFrames(gif, true);
    const transferables = new Set<ArrayBuffer>();
    const wireFrames: GifWireFrame[] = frames.map((frame) => {
      const patchBuffer = frame.patch.buffer;
      if (!(patchBuffer instanceof ArrayBuffer)) {
        throw new Error("GIF frame patch is not transferable");
      }
      transferables.add(patchBuffer);
      return {
        dims: frame.dims,
        delay: frame.delay,
        disposalType: frame.disposalType,
        patchBuffer,
        patchByteOffset: frame.patch.byteOffset,
        patchByteLength: frame.patch.byteLength,
      };
    });

    self.postMessage(
      {
        id: event.data.id,
        width: gif.lsd.width,
        height: gif.lsd.height,
        frames: wireFrames,
      },
      [...transferables],
    );
  } catch (error) {
    self.postMessage({
      id: event.data.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
