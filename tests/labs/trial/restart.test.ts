import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CONTACT_H, CONTACT_W, contactPoseAt } from '../../../src/art/prototype/contact';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import { PixelBuffer } from '../../../src/art/pixel';
import { readFrame, storeFrame } from '../../../src/labs/art/trial/codec';
import { drawPair, type Wearer } from '../../../src/labs/art/trial/duo';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose } from '../../../src/labs/art/trial/pose';
import { ruckPose } from '../../../src/labs/art/trial/ruck';
import type { ContactAnimation } from '../../../src/match/view/contactAnimation';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';

const carrier = { side: 'home', slot: 0, who: 'first' } as const;
const defender = { side: 'away', slot: 4, who: 'second' } as const;
const blue = uniform('home', 'first', buildKit(0x143153, 0xe9b438, 'hoops'),
  { ...appearanceFor('first', 'prop'), number: 10 });
const red = uniform('away', 'second', buildKit(0xab3523, 0xffffff, 'v'),
  { ...appearanceFor('second', 'winger'), number: 5 });
const wear: Wearer = p => p.side === 'home' ? blue : red;
const animation: ContactAnimation = {
  joined: [{ player: defender, tick: 40 }], kind: 'wrap', variant: 'square', approach: 'front',
  contact: { startedTick: 40, carrier, defenders: [defender], outcome: 'tackle', resolvedTick: 68, releaseTick: 86 },
  resolvedTick: 68, phase: 'ground', phaseTick: 68, tick: 75, holder: carrier,
};
const get = (action: PlayerPicture['action'], frame: number, left = false): PlayerPicture => ({
  who: carrier.who, action, frame, left, facing: 'front', possession: action !== 'ready',
});

describe('trial tackle and restart', () => {
  it('samples a fall without a previous frame, draws one oval and preserves every byte in the cache', () => {
    const layout = contactPoseAt(animation), original = JSON.stringify(layout);
    for (const size of [44, 88] as const) for (const facing of ['front','back'] as const) for (const left of [true,false]) {
      const a = drawPair(layout, wear, facing, left, size);
      const b = drawPair(layout, wear, facing, left, size, false);
      expect([a.w,a.h]).toEqual([CONTACT_W * size / 44, CONTACT_H * size / 44]);
      const av = new Uint32Array(a.data.buffer), bv = new Uint32Array(b.data.buffer);
      let changes = 0;
      for (let i = 0; i < av.length; i++) if (av[i] !== bv[i]) changes++;
      expect(changes).toBeGreaterThan(5);
      expect(changes).toBeLessThan(140 * (size / 44) ** 2);
      const stored = storeFrame(a);
      const out = new PixelBuffer(a.w, a.h);
      readFrame(stored, out);
      expect(out.data.every((v,i) => v === a.data[i])).toBe(true);
      const reread = drawPair(contactPoseAt(animation), wear, facing, left, size);
      expect(reread.data.every((v,i) => v === a.data[i])).toBe(true);
    }
    expect(JSON.stringify(layout)).toBe(original);
  });

  it('draws each joined defender in fixture colours and never leaves a ball behind an offload', () => {
    const defenders = [defender, { ...defender, who: 'third', slot: 6 }, { ...defender, who: 'fourth', slot: 7 }];
    const crowd: ContactAnimation = {
      ...animation, tick: 55, phase: 'contact', resolvedTick: null,
      contact: { startedTick: 40, carrier, defenders },
      joined: defenders.map((player, i) => ({ player, tick: 40 + 2 * i })),
    };
    const pose = contactPoseAt(crowd);
    expect(pose.defenders.map(d => d.player)).toEqual(defenders);
    const all = drawPair(pose, wear, 'front', false, 44);
    for (const participant of defenders) {
      const change: Wearer = p => p.who === participant.who ? blue : wear(p);
      const altered = drawPair(pose, change, 'front', false, 44);
      expect(altered.data.some((v, i) => v !== all.data[i]), participant.who).toBe(true);
    }
    const flick = contactPoseAt({
      ...animation, kind: 'offload', holder: null, tick: 41, phase: 'contact', resolvedTick: 40,
      contact: { ...animation.contact, outcome: 'offload', resolvedTick: 40, offload: { to: { x: 2, y: 5 }, arrivesTick: 46 } },
    }, { aim: [24, 8], gather: 1, carrierLeft: false });
    expect(flick.offloadRelease).toBeDefined();
    const actual = drawPair(flick, wear, 'back', true, 88);
    const noBall = drawPair(flick, wear, 'back', true, 88, false);
    expect(actual.data.every((v, i) => v === noBall.data[i])).toBe(true);
  });

  it('keeps a planted support and rakes the oval back to the game’s loose-ball offset', () => {
    const q = [0,1,2,3,4,5].map(frame => matchPose(blue.look, get('ptb', frame), 0));
    const plant = q[0]!.far.ankle;
    for (const f of q) expect(f.far.ankle).toEqual(plant);
    expect(q[3]!.near.ankle[1]).toBeLessThan(q[0]!.near.ankle[1]);
    expect(q[5]!.near.ankle[0]).toBeLessThan(q[2]!.near.ankle[0]);
    expect(q[5]!.centre).toEqual([(CENTRE + 4) * 4, (FOOT - 2) * 4]);
    for (const left of [true, false]) {
      expect(hand(blue, get('ptb', 5, left), 0)).toEqual({ x: left ? -4 : 4, y: -2 });
    }
  });

  it('lifts the hands clear before the studs rake back over the visible ball', () => {
    for (const wearer of [blue, red]) for (const facing of ['front', 'back', 'side'] as const) {
      const poses = Array.from({ length: 6 }, (_, frame) => matchPose(wearer.look, { ...get('ptb', frame), facing }, 0));
      expect(poses[2]!.headAngle).toBeGreaterThan(poses[0]!.headAngle!);
      expect(poses[2]!.carry.wrist[1]).toBeGreaterThan(poses[2]!.centre[1]);
      for (const frame of [3, 4, 5]) {
        const q = poses[frame]!;
        const previous = poses[frame - 1]!;
        expect(q.near.ankle[0]).toBeLessThan(previous.near.ankle[0]);
        expect(q.near.knee[1]).toBeLessThan(q.near.ankle[1]);
        // In the 4× pose the studs extend ten texels below the ankle.
        expect(Math.abs(q.near.ankle[1] + 10 - (q.centre[1] - 11))).toBeLessThanOrEqual(3);
        for (const arm of [q.carry, q.free]) expect(arm.wrist[1]).toBeLessThan(q.centre[1] - 18);
        const pic = { ...get('ptb', frame), facing };
        const withBall = drawFrame(wearer, pic, 0, 88);
        const without = drawFrame(wearer, { ...pic, possession: false }, 0, 88);
        const visible = new Uint32Array(withBall.data.buffer);
        const empty = new Uint32Array(without.data.buffer);
        expect(visible.filter((pixel, i) => pixel !== empty[i]).length).toBeGreaterThan(100);
      }
    }
  });

  it('picks up at the feet in either direction and arrives on the regular carry before release', () => {
    for (const wearer of [blue, red]) for (const left of [true, false]) {
      const states = [0,1,2,3,4,5].map(f => hand(wearer, get('dummyHalf', f, left), 0));
      expect(Math.abs(states[0]!.x)).toBe(0);
      expect(states[0]!.y).toBe(-2);
      for (let i = 1; i < states.length; i++) expect(states[i]!.y).toBeLessThan(states[i-1]!.y);
      expect(states[5]).toEqual(hand(wearer, get('carry', 0, left), 0));
      expect(ruckPose(wearer.look, get('pass', 1))).toBeUndefined();
    }
  });

  it('keeps the same hands on both sides of the pickup while only the holder paints the oval', () => {
    const waiting = { ...get('dummyHalf', 0), possession: false }, caught = get('dummyHalf', 0);
    expect(matchPose(blue.look, waiting, 0)).toEqual(matchPose(blue.look, caught, 0));
    for (const size of [44, 88] as const) {
      const a = drawFrame(blue, waiting, 0, size), b = drawFrame(blue, caught, 0, size);
      expect(a.data.some((v, i) => v !== b.data[i])).toBe(true);
    }
  });
});
