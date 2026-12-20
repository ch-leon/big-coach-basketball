/** The offline icon and art tools provide one RGBA byte tuple per pixel. */
export function encodePng(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  opaque?: boolean,
): Buffer;

export function decodePng(png: Buffer): { width: number; height: number; rgba: Uint8Array };
