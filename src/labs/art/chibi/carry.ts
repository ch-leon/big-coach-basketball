// The Player study's standing carry. Every joint is in the 4× drawing's local pixels.
import { buildKit } from '../../../art/match/kit';
import { drawLivePlayer } from '../../../art/match/livePlayer';
import { appearanceFor, CENTRE, FOOT, HEIGHT, WIDTH, type Appearance } from '../../../art/prototype/player';
import { ball, grasp } from './ball';
import { head } from './head';
import { PixelBuffer, cloth, ink, palette, sum, tools, type P } from './ink';
import { jersey } from './jersey';
import { distant, fist, forearm, leg, upperArm, type Leg } from './limbs';
import { littleHead } from './mini';
import { reduce } from './scale';

export const CARRIERS = [
  { id: 'demo-792', position: 'halfback' },
  { id: 'demo-978', position: 'prop' },
  { id: 'demo-132', position: 'winger' },
  { id: 'demo-38', position: 'hooker' },
] as const;
export type Carrier = typeof CARRIERS[number];
export type Resolution = 44 | 88 | 176;

const harbour = buildKit(0x263f73, 0xe43146, 'v');
const pearl = 0xf6f5fd;
const X = 4 * CENTRE;
const Y = 4 * FOOT;

export function releasedCarry({ id, position }: Carrier): PixelBuffer {
  return drawLivePlayer(appearanceFor(id, position), harbour, 'carry', 0, 'front', true, -1);
}

function stance(a: Appearance, crouch: boolean) {
  const w = a.build === 'stocky' ? 4 : a.build === 'lean' ? -2 : 0;
  const dip = crouch ? 9 : 0, lean = crouch ? 10 : 3;
  const hip: P = [X, 98 + dip - 2 * a.stature];
  const neck = sum(hip, lean, -39);
  const limb = (side: -1 | 1): Leg => ({
    hip: sum(hip, side * (8 + 0.5 * w), 1),
    knee: [X + side * (14 + w) + 5, hip[1] + 20 + a.stature - dip * 0.28],
    ankle: [X + side * (16 + w), Y - (side === -1 ? 11 : 13)],
    angle: 0,
  });
  const centre = sum(hip, -19 - w + lean * 0.5, -11);
  const farShoulder = sum(neck, 18 + w, 9);
  return {
    hip, neck, centre, near: limb(-1), far: limb(1),
    carry: { shoulder: sum(neck, -20 - w, 9), elbow: sum(centre, -13, -4), wrist: sum(centre, -8, 8) },
    free: { shoulder: farShoulder, elbow: sum(farShoulder, 7, 18), wrist: sum(farShoulder, 9, 32) },
  };
}

export function chibiCarry({ id, position }: Carrier, resolution: Resolution): PixelBuffer {
  const a = appearanceFor(id, position);
  const { hip, neck, centre, near, far, carry, free } = stance(a, position === 'hooker');
  const out = new PixelBuffer(4 * WIDTH, 4 * HEIGHT);
  const c = palette(a, harbour, pearl), shade = distant(c);
  upperArm(out, free.shoulder, free.elbow, shade, a);
  forearm(out, free.elbow, free.wrist, shade, a);
  fist(out, free.wrist, 176, shade);
  leg(out, far, shade, a, false);
  const { f, g } = tools(out, ...hip);
  const w = a.build === 'stocky' ? 20 : a.build === 'lean' ? 15 : 17;
  g(c.pants[1], ink, -w, -6, w - 2, -5, w, 5, 9, 12, -11, 11, -w, 5);
  f(c.pants[2], -w + 5, -4, w - 3, -4, w - 2, 5, 9, 9, -9, 8);
  leg(out, near, c, a, true);
  jersey(out, hip, neck, c, a);
  upperArm(out, carry.shoulder, carry.elbow, c, a);

  // Snap the face to the final grid. Leave room for the native head's keyline.
  const step = out.w / resolution;
  const x = Math.round((neck[0] - 26) / step) * step;
  const y = Math.max(2, Math.round((neck[1] - 54) / step)) * step;
  if (resolution === 44) {
    const tiny = littleHead(a, c);
    for (let v = 0; v < tiny.h; v++) {
      for (let u = 0; u < tiny.w; u++) {
        const { color, alpha } = tiny.get(u, v);
        if (alpha) out.fillRect(x + u * 4, y + v * 4, 4, 4, color);
      }
    }
  } else out.blit(head(a, c), x, y);

  // One ball tucked under the near arm, with the thumb and fingers above it.
  ball(out, centre, -43);
  forearm(out, carry.elbow, carry.wrist, c, a);
  grasp(out, carry.wrist, c, -6);
  out.outline(ink);
  if (resolution === 176) return out;
  const sprite = reduce(out, resolution === 88 ? 2 : 4);
  // The narrow band on the free wrist falls between rows at native size.
  if (a.tape && resolution === 44) {
    const [wx, wy] = free.wrist.map(n => Math.floor(n / 4));
    sprite.fillRect(wx - 1, wy - 2, 3, 1, cloth[3]);
    sprite.set(wx - 1, wy - 2, cloth[1]);
  }
  return sprite;
}
