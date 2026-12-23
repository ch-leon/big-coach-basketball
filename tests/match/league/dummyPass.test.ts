// The dummy-and-go plays are found on seeds chosen on the 100m field.
import '../../helpers/beforeGoldStars';
import '../../helpers/stagedReplay';
import '../../helpers/beforeSpecials';
import '../../helpers/onField100';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { describe, expect, it } from 'vitest';
import type { ContactPlayer, Snapshot } from '../../../src/match/core/snapshot';
import { labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { pictureContext, playerPicture } from '../../../src/match/view/playerPicture';

function sim(seed: number) {
  return new LiveSim(labSheet('rival-reapers'), labSheet('rival-crocs'), seed);
}

function toTick(game: LiveSim, tick: number) {
  while (game.tick < tick) game.step();
  return game.snapshot();
}

function actor(s: Snapshot, ref: ContactPlayer) {
  return s.players.find(p => p.side === ref.side && p.slot === ref.slot && p.who === ref.who)!;
}

describe('dummy-and-go in ordinary play', () => {
  function breaksLine(seed: number, fake: number, breakTick: number) {
    const game = sim(seed);
    const s = toTick(game, fake);
    expect(s.events).toContainEqual(expect.objectContaining({ kind: 'dummy-pass', detail: 'bite' }));
    const cue = s.dummyPass!;
    expect(cue.bit).toBe(true);
    const carrier = actor(s, cue.carrier);
    const defender = actor(s, cue.defender);
    expect(defender.dummyBite).toEqual({ startedTick: fake, towardY: cue.towardY });
    expect(s.players.filter(p => p.dummyBite)).toHaveLength(1);
    expect(actor(s, cue.receiver).side).toBe(carrier.side);

    for (let tick = s.tick; tick < cue.untilTick; tick++) {
      const f = toTick(game, tick);
      const h = actor(f, cue.carrier);
      expect(f.ball.holder).toEqual({ side: h.side, slot: h.slot });
      expect(f.ball.flight).toBeUndefined();
      const picture = playerPicture(h, carrier, f.tick, f.ball.holder, 1, pictureContext(f));
      const reaching = f.dummyPass && tick - fake < (f.dummyPass.untilTick - fake) * 2 / 3;
      expect(picture).toMatchObject({ action: reaching ? 'dummyPass' : 'carry', possession: true });
      expect(picture.strideFrame).toBeGreaterThanOrEqual(0);
    }
    const recovering = toTick(game, cue.untilTick);
    expect(recovering.dummyPass).toBeUndefined();
    expect(actor(recovering, cue.defender).dummyBite?.startedTick).toBe(fake);
    const after = toTick(game, breakTick);
    expect(after.dummyPass).toBeUndefined();
    expect((actor(after, cue.defender).y - defender.y) * cue.towardY).toBeGreaterThan(1);
    expect(after.events).toContainEqual(expect.objectContaining({ kind: 'line-break', slot: carrier.slot, side: carrier.side }));
  }

  it('keeps the ball in the reaching hands while drawing the defender across and breaking the line', () => {
    replayBeforeRunningLines();
    // Chasing late (#651, engine revision 30) moved seed 27's late fake (7584, break at 7600); the first
    // bite that draws its defender across and breaks the line in seeds 1–80 is now seed 3 at 2842 (break at 2875).
    breaksLine(3, 2842, 2875);
    const beforeScrums = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0 });
    try { breaksLine(2, 2607, 2616); } finally { beforeScrums(); }
  });

  it('lets a defender who stayed square make a normal tackle and finish the fake at contact', () => {
    replayBeforeRunningLines();
    // Seed 1's square at 4695 was the draft's witness. On the previous engine seed 6 stayed square at 4050.
    // Seeds 1–12, Reapers v Crocs: the first square dummy that is tackled by that defender is seed 5 at 1077
    // (contact at 1080, tackle at 1092). With only the shift off, seed 6 at 4050 is still that tackle
    // (contact at 4055, tackle at 4062).
    const square = (seed: number, fakeTick: number, contactTick: number, tackleTick: number) => {
      const game = sim(seed);
      const fake = toTick(game, fakeTick);
      const cue = fake.dummyPass!;
      expect(cue.bit).toBe(false);
      expect(fake.players.some(p => p.dummyBite)).toBe(false);
      expect(fake.events).toContainEqual(expect.objectContaining({ kind: 'dummy-pass', detail: 'square' }));
      const contact = toTick(game, contactTick);
      expect(contact.dummyPass).toBeUndefined();
      expect(contact.contact?.defenders[0]).toEqual(cue.defender);
      expect(toTick(game, tackleTick).events).toContainEqual(expect.objectContaining({ kind: 'tackle', slot: cue.defender.slot, side: cue.defender.side }));
    };
    // Chasing late (#651, engine revision 30) moved seed 2's square at 6366; the first in seeds 1–60 is now
    // seed 1 at 1681 (contact at 1688, tackle at 1701).
    square(1, 1681, 1688, 1701);
    const beforeScrums = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0 });
    try {
      square(5, 1077, 1080, 1092);
      const shiftOff = applyTuning({ 'shapes.openSide.on': 0 });
      try { square(6, 4050, 4055, 4062); } finally { shiftOff(); }
    } finally { beforeScrums(); }
  });

  it('restores the ordinary carry when the attempt knob is off', () => {
    replayBeforeRunningLines();
    const restore = applyTuning({ 'live.dummyChance': 0 });
    try {
      for (const [seed, tick] of [[27, 7584], [2, 6366], [2, 2607], [5, 1077], [6, 4050]] as const) {
        const s = toTick(sim(seed), tick);
        expect(s.dummyPass).toBeUndefined();
        expect(s.events.some(e => e.kind === 'dummy-pass')).toBe(false);
      }
    } finally {
      restore();
    }
  });
});
