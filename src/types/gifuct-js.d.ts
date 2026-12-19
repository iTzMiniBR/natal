declare module "gifuct-js" {
  export type GifFrame = {
    patch: Uint8ClampedArray;
    delay: number;
    dims: { top: number; left: number; width: number; height: number };
    disposalType: number;
  };
  export function parseGIF(data: ArrayBuffer): unknown;
  export function decompressFrames(gif: unknown, buildImagePatches: boolean): GifFrame[];
}
