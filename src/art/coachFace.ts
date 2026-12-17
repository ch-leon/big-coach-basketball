// A 16×16 portrait of the manager who walks the grounds.
import { fromGrid, type PixelBuffer } from './pixel';
import { MANAGER_APPEARANCE as M } from './grounds/manager';
import { CLUB, OUTLINE } from './grounds/palette';
import { encodeCanvas, type PortraitEncoder } from './portrait';

const FACE = [
  'xxxxxxxxxxxxxxxx',
  'xnyyyyyyyyyyyynx',
  'xnyyyllccyyyyynx',
  'xnyylccccdyyyynx',
  'xnylccccccddnynx',
  'xnyccccccddddynx',
  'xnyccgdgddggdynx',
  'xnyhghssssSghynx',
  'xnyghssessesSnnx',
  'xnyhSsbesebsSnnx',
  'xnyygSssnssSnnnx',
  'xnyydSSmmsSnnnnx',
  'xnyPPcSsscdpnynx',
  'xyyPppccdppdpynx',
  'xypPPppbpdpddpnx',
  'xxxxxxxxxxxxxxxx',
] as const;

export function buildCoachFace(): PixelBuffer {
  return fromGrid(FACE, {
    x: 0x181726, n: 0x37414c, y: 0x4a5862,
    c: M.cap, d: M.capShade, l: M.capLight, g: M.capTrim, h: M.hair,
    s: M.skin, S: M.skinShade, b: M.blush, e: OUTLINE, m: 0x9d5d55, p: CLUB.gold, P: 0xffdc6c,
  });
}

const cache = new Map<PortraitEncoder, string>();

/** Encode only once, as with player portraits. The encoder is injectable for node tests. */
export function coachFaceDataUrl(encode: PortraitEncoder = encodeCanvas): string {
  let url = cache.get(encode);
  if (url === undefined) {
    url = encode(buildCoachFace());
    cache.set(encode, url);
  }
  return url;
}
