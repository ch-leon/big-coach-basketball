import { describe, expect, it } from 'vitest';
import { motionFor } from '../../../src/art/playerFigure';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import { emptyMoments, newPick, pickAnim, readMoments } from '../../../src/match/hoops/view/anim';
import { hooperLook } from '../../../src/match/hoops/view/art/hooper/cast';
import { VIEWS } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const look = hooperLook({ name: 'Test', side: 'home', num: 12, pos: 'PF' });

describe('individual reactions', () => {
  for (const view of VIEWS) {
    it(view + ' keeps the chest tap grounded and gives the leaper open hands and a lifted knee', () => {
      const pose = (action: ReturnType<typeof motionFor>['action'], frame: number) =>
        hooperPose({ ...look, motion: { ...motionFor(), action } }, { anim: 'celebrate', frame, view, moving: false, left: false, ball: false });
      const tap = pose('power', 3);
      expect(tap.nearArm.hand).toBe('fist');
      expect(Math.abs(tap.nearArm.wrist[0] - tap.neck[0])).toBeLessThan(15);
      const high = pose('spring', 3);
      expect(high.nearArm.hand).toBe('open');
      expect(high.farArm.wrist[1]).toBeLessThan(high.neck[1]);
      expect(high.near.ankle[1]).toBeLessThan(pose('spring', 0).near.ankle[1] - 15);
      for (let i = 7; i >= 0; --i) {
        const p = pose('power', i);
        expect(p.near.ankle).toEqual(tap.near.ankle);
        expect(p.far.ankle).toEqual(tap.far.ankle);
        expect(p).not.toEqual(pose('standard', i));
        expect(pose('spring', i)).not.toEqual(pose('spark', i));
      }
    });
  }

  it('only the confirmed scorer and passer react, never their replacements or a new ball carrier', () => {
    const { home, away } = labSides('red', 'blue');
    const snap = new HoopsSim(home, away, 7).snapshot();
    const moments = emptyMoments();
    const history = [{ kind: 'make' as const, tick: 20, text: '', side: 'home' as const, player: 1, man: snap.players[1]!.man, assist: 2, assistMan: snap.players[2]!.man }];
    const pick = (i: number, time: number) => {
      readMoments(history, time, moments);
      const motion = { speed: 0, cycle: 0, gather: -1, atRim: false, boarding: false, lift: 0, moving: false };
      return pickAnim(i, motion, { snap, moments, time }, newPick());
    };
    for (const slot of [1, 2]) {
      expect(pick(slot, 19.99).anim).not.toBe('celebrate');
      expect(pick(slot, 20).anim).toBe('celebrate');
      const old = snap.players[slot]!.man;
      snap.players[slot]!.man = snap.players[3]!.man;
      expect(pick(slot, 21).anim).not.toBe('celebrate');
      snap.players[slot]!.man = old;
      expect(pick(slot, 20).anim).toBe('celebrate');
    }
    snap.ball = { kind: 'held', by: 1, dribbling: false };
    expect(pick(1, 21)).toMatchObject({ anim: 'hold', ball: true });
  });
});
