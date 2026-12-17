import { PixelBuffer } from '../pixel';

const LEAF_POSES = [
  ['......hh', '....hhss', '..hhllss', '.hlllls.', 'hllss...', 'sss.....'],
  ['.......h', '.....hhs', '...hhls.', '.hhlls..', 'hllss...', 'sss.....'],
  ['hhs.....', '.hls....', '..hls...', '...hls..', '....hls.', '.....hss'],
  ['hhll....', 'ssllhh..', '..ssllh.', '....sslh', '......ss'],
] as const;

export const LEAF_FRAMES = LEAF_POSES.length;

export function leafArt(frame: number): PixelBuffer {
  const buf = new PixelBuffer(12, 10);
  buf.sprite(LEAF_POSES[frame]!, { h: 0xe4be75, l: 0xc58e47, s: 0x885a38 }, 2, 2);
  return buf;
}
