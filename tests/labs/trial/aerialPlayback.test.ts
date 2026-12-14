import '../../helpers/stagedReplay';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { LiveSim } from '../../../src/match/league/live';
import { labSheet } from '../../../src/match/lab/sheets';
import { sideSheet } from '../../../src/match/balance/measure';
import type { Snapshot } from '../../../src/match/core/snapshot';
import { TrialView } from '../../../src/labs/art/trial/view';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { scene } from './scene';

/** Retain only the plant through the first loose samples. */
function landingWindow(sim: LiveSim, test: (now: Snapshot, previous: Snapshot) => boolean) {
  const frames = new Map<number, Snapshot>([[sim.tick, sim.snapshot()]]);
  const at = (tick: number) => {
    const snap = frames.get(tick);
    if (!snap) throw new Error(`Missing aerial snapshot ${tick}`);
    return snap;
  };
  while (!sim.finished && sim.tick < 5000) {
    sim.step();
    const snap = sim.snapshot();
    frames.set(snap.tick, snap);
    frames.delete(snap.tick - 5);
    if (test(snap, at(snap.tick - 1))) {
      for (let i = 0; i < 2; i++) {
        sim.step();
        frames.set(sim.tick, sim.snapshot());
      }
      return { at, landing: snap.tick };
    }
  }
  throw new Error('No contested landing for the recorded fixture');
}

describe('trial chibi aerial playback', () => {
  it('seeks into a real two-player bomb and carries one loose ball into the catcher’s painted hand', () => {
    replayBeforeRunningLines(); // The recorded contested landing comes from the pre-projected-lines runs.
    const sheets = { home: labSheet('rival-diggers'), away: labSheet('rival-scorpions') };
    const { at, landing } = landingWindow(new LiveSim(sheets.home, sheets.away, 27), (now, before) =>
      before.bombContest?.arrivesTick === now.tick && now.events.some(e => e.kind === 'set-start' && e.detail === 'caught'));
    const approach = at(landing - 3), award = at(landing);
    expect(approach.bombContest?.players).toHaveLength(2);
    expect(approach.ball.holder).toBeNull();
    expect(award.ball.holder).not.toBeNull();

    const world = scene();
    const view = new TrialView(world.surface, sheets);
    view.drawing.select(44);
    const pictures = new Map<string, PlayerPicture>();
    for (const side of ['home', 'away'] as const) view.drawing.players[side].forEach((actor, slot) => {
      const paint = actor.paint!;
      actor.paint = picture => { pictures.set(`${side}/${slot}`, picture); paint(picture); };
    });
    try {
      // Cold start in the flight: trial textures must reconstruct the reach from these snapshots.
      view.draw(at(landing - 4), approach, 1);
      for (const contender of approach.bombContest!.players) {
        expect(world.actors.get(`${contender.side}/${contender.slot}`)!.sprite.texture.key).toContain('lab-chibi-');
      }
      expect(view.drawing.report()).toMatchObject({ reason: 'trial', trials: 1 });
      expect(view.largePlayers).toBe(true);
      expect(world.ballSprite.visible).toBe(true);

      // At the crossing, LiveView first draws the airborne oval to the trial hand,
      // then awards possession to exactly the sim's catcher.
      view.draw(at(landing - 1), award, 0.999);
      const lastFree = view.kickTip!;
      expect(lastFree).toBeDefined();
      expect(world.ballSprite.visible).toBe(true);
      expect(world.ballSprite.x).toBeCloseTo(lastFree.x);
      expect(world.ballSprite.y).toBeCloseTo(lastFree.y);
      view.draw(at(landing - 1), award, 1);
      expect(world.ballSprite.visible).toBe(false);
      expect(view.drawing.report()).toMatchObject({ reason: 'trial', trials: 3 });
      const owners = [...pictures].filter(([, picture]) => picture.possession);
      expect(owners).toHaveLength(1);
      expect(owners[0]![0]).toBe(`${award.ball.holder!.side}/${award.ball.holder!.slot}`);
      const finishedHand = view.kickTip!;
      expect(Math.hypot(lastFree.x - finishedHand.x, lastFree.y - finishedHand.y)).toBeLessThanOrEqual(1);

      // A fresh view seeks straight into the catch. No earlier draw may be needed
      // to remember which participant owns the pose or where the ball should land.
      const sought = scene();
      const cold = new TrialView(sought.surface, sheets);
      cold.drawing.select(44);
      try {
        cold.draw(at(landing - 1), award, 1);
        expect(cold.drawing.report()).toMatchObject({ reason: 'trial', trials: 1 });
        expect([...sought.actors.values()].filter(a => a.sprite.texture.key.includes('lab-chibi-'))).toHaveLength(18);
        expect(sought.ballSprite.visible).toBe(false);
        expect(cold.kickTip).toEqual(finishedHand);
        cold.drawing.select('game');
        expect(cold.largePlayers).toBe(false);
        expect([...sought.actors.values()].every(a => !a.sprite.texture.key.includes('lab-chibi-'))).toBe(true);
      } finally {
        cold.drawing.dispose(false);
      }
    } finally {
      view.drawing.dispose(false);
    }
  });

  it('keeps a spilled contested ball loose after the trial landing', () => {
    replayBeforeRunningLines(); // The recorded contested landing comes from the pre-projected-lines runs.
    const sheets = {
      home: sideSheet('H', { rating: 60, tactics: { attack: 'kick-chase' } }),
      away: sideSheet('A', { rating: 60, tactics: { attack: 'kick-chase' } }),
    };
    const { at, landing } = landingWindow(new LiveSim(sheets.home, sheets.away, 34), now => !!now.ball.flight?.spill?.contested);
    const before = at(landing - 1), spill = at(landing);
    expect(before.bombContest?.players).toHaveLength(2);
    expect(spill.ball.holder).toBeNull();
    expect(spill.ball.flight?.spill).toMatchObject({ contested: true });
    const world = scene();
    const view = new TrialView(world.surface, sheets);
    view.drawing.select(44);
    try {
      view.draw(at(landing - 2), before, 1);
      view.draw(before, spill, 1);
      expect(view.drawing.report()).toMatchObject({ reason: 'trial' });
      expect(view.largePlayers).toBe(true);
      expect(world.ballSprite.visible).toBe(true);
      const spillStart = { x: world.ballSprite.x, y: world.ballSprite.y };
      view.draw(at(landing + 1), at(landing + 2), 1);
      expect(world.ballSprite.visible).toBe(true);
      expect(Math.hypot(world.ballSprite.x - spillStart.x, world.ballSprite.y - spillStart.y)).toBeGreaterThan(0);
      view.drawing.select('game');
      expect(view.largePlayers).toBe(false);
      expect([...world.actors.values()].every(a => !a.sprite.texture.key.includes('lab-chibi-'))).toBe(true);
    } finally {
      view.drawing.dispose(false);
    }
  });
});
