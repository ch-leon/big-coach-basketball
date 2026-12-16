import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { LiveSim, LIVE } from '../../../src/match/league/live';
import type { Snapshot } from '../../../src/match/core/snapshot';
import type { TeamSheet } from '../../../src/sim/events';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { matchCast, hand } from '../../../src/labs/art/trial/frame';
import { TrialView } from '../../../src/labs/art/trial/view';
import { watchRoll } from '../../../src/labs/art/trial/heel';
import { scene, sheet } from './scene';

interface RollClip { direction: -1 | 1; release: number; frames: Map<number, Snapshot> }

/** Find one ordinary play-the-ball roll each way, plus its pickup, pass and arrival. */
function recordedRolls(sheets: { home: TeamSheet; away: TeamSheet }): RollClip[] {
  const sim = new LiveSim(sheets.home, sheets.away, 14211, { length: { halves: 2, halfMinutes: 1 } });
  let previous = sim.snapshot();
  const ring = new Map<number, Snapshot>([[previous.tick, previous]]);
  const clips = new Map<number, RollClip>();
  while (!sim.finished && sim.tick < 4000) {
    sim.step();
    const current = sim.snapshot();
    watchRoll({ prev: previous, cur: current });
    ring.set(current.tick, current);
    ring.delete(current.tick - 40);

    const flight = current.ball.flight;
    if (current.phase?.kind === 'ruck' && flight?.via === 'roll' && flight.startedTick === current.tick) {
      const direction = Math.sign(flight.to.x - flight.from.x) as -1 | 1;
      if (direction && !clips.has(direction)) {
        const frames = new Map<number, Snapshot>();
        const start = current.tick - LIVE.ptbTicks - 1;
        for (let tick = start; tick <= current.tick; tick++) {
          const snap = ring.get(tick);
          if (snap) frames.set(tick, snap);
        }
        clips.set(direction, { direction, release: current.tick, frames });
      }
    }
    for (const clip of clips.values()) if (current.tick <= clip.release + 40) clip.frames.set(current.tick, current);
    previous = current;
    if (clips.size === 2 && [...clips.values()].every(clip => sim.tick >= clip.release + 40)) break;
  }
  expect([...clips.keys()].sort()).toEqual([-1, 1]);
  return [...clips.values()].sort((a, b) => a.direction - b.direction);
}

describe('trial chibi play-the-ball roll playback', () => {
  it('keeps one visible ball through PTB, both roll directions, pickup and the dummy-half pass', () => {
    replayBeforeRunningLines(); // Recorded before projected running lines (revision 37).
    const sheets = { home: sheet('H'), away: sheet('A') };
    const cast = matchCast(sheets);
    const clips = recordedRolls(sheets);

    for (const clip of clips) {
      const output = scene({ contact: true });
      const view = new TrialView(output.surface, sheets);
      view.drawing.select(88);
      const pictures = new Map<string, PlayerPicture>();
      for (const side of ['home', 'away'] as const) view.drawing.players[side].forEach((actor, slot) => {
        const paint = actor.paint!;
        actor.paint = picture => { pictures.set(`${side}/${slot}`, picture); paint(picture); };
      });
      const tick = (n: number) => {
        const prev = clip.frames.get(n - 1), cur = clip.frames.get(n);
        if (!prev || !cur) throw new Error(`Missing roll playback tick ${n}`);
        pictures.clear();
        view.draw(prev, cur, 1);
        expect(view.drawing.report().reason, `direction ${clip.direction}, tick ${n}`).toBe('trial');
        expect(pictures.size).toBe(18);
      };
      const owners = () => [...pictures].filter(([, picture]) => picture.possession);
      const oneVisibleBall = (at: number) => {
        const pictureOwners = owners();
        const visibleOwners = pictureOwners.filter(([key]) => output.actors.get(key)!.sprite.visible);
        expect(pictureOwners.length, `possession pictures at ${at}`).toBe(clip.frames.get(at)!.ball.holder ? 1 : 0);
        expect(visibleOwners.length + Number(output.ballSprite.visible), `visible ball at ${at}`).toBe(1);
        if (clip.frames.get(at)!.ball.holder) {
          const holder = clip.frames.get(at)!.ball.holder!;
          expect(visibleOwners.map(([key]) => key)).toEqual([`${holder.side}/${holder.slot}`]);
        }
      };

      try {
        const ptbStart = clip.release - LIVE.ptbTicks;
        tick(ptbStart);
        const carrier = clip.frames.get(ptbStart)!.contact?.carrier;
        expect(carrier).toBeDefined();
        const carrierKey = `${carrier!.side}/${carrier!.slot}`;
        expect(pictures.get(carrierKey)).toMatchObject({ action: 'ptb', possession: true });
        expect(output.pairSprite.visible).toBe(false);
        expect([...output.actors.values()].filter(a => a.sprite.visible)).toHaveLength(18);

        // The last PTB pose holds the one ball in the carrier; release switches to one loose roll.
        tick(clip.release - 1);
        oneVisibleBall(clip.release - 1);
        expect(pictures.get(carrierKey)?.action).toBe('ptb');

        const placeDuringPlayback = vi.spyOn(output.surface.ball, 'place');
        for (let at = clip.release; at < clip.release + LIVE.rollTicks; at++) {
          tick(at);
          const snap = clip.frames.get(at)!;
          expect(snap.ball.holder).toBeNull();
          expect(snap.ball.flight?.via).toBe('roll');
          expect(output.ballSprite.visible).toBe(true);
          expect(owners()).toHaveLength(0);
          oneVisibleBall(at);
          for (const alpha of [0, 0.25, 0.5, 0.75, 0.999, 1]) {
            view.draw(clip.frames.get(at - 1)!, snap, alpha);
            expect(output.ballSprite.visible).toBe(true);
            expect(placeDuringPlayback.mock.lastCall?.[2]).toBe(0);
          }
        }

        const arrival = clip.release + LIVE.rollTicks;
        tick(arrival);
        const arrivalSnap = clip.frames.get(arrival)!;
        const dh = arrivalSnap.ball.holder!;
        expect(dh.slot).toBe(6);
        const dhKey = `${dh.side}/${dh.slot}`;
        const pickup = pictures.get(dhKey)!;
        expect(pickup).toMatchObject({ action: 'dummyHalf', frame: 0, possession: true });
        const anchor = hand(cast[dh.side].get(pickup.who)!, pickup, 0);
        expect(anchor.y).toBe(-2);
        expect(output.ballSprite.visible).toBe(false);
        oneVisibleBall(arrival);

        // The real loose sprite is still moving on the last fraction of a
        // tick. Inspect the prepared hands, after the trial's adjustments.
        const preparing = vi.spyOn(view.drawing.tiles!, 'prepare');
        for (const alpha of [0, .5, .999]) {
          preparing.mockClear();
          view.draw(clip.frames.get(arrival - 1)!, arrivalSnap, alpha);
          expect(output.ballSprite.visible).toBe(true);
          expect(preparing.mock.calls.some(([, , picture]) => picture.possession)).toBe(false);
          expect(placeDuringPlayback.mock.lastCall?.[2]).toBe(0);
        }
        const feet = output.actors.get(dhKey)!.sprite;
        expect(Math.abs(output.ballSprite.x - feet.x - anchor.x)).toBeLessThan(1);
        expect(Math.abs(output.ballSprite.y - feet.y - anchor.y)).toBeLessThan(1);
        tick(arrival);
        expect(output.ballSprite.visible).toBe(false);
        preparing.mockRestore();

        // Rises for the six-tick hold, then releases a pass to a different player.
        for (let at = arrival + 1; at < clip.release + LIVE.rollTicks + LIVE.dhHoldTicks; at++) {
          tick(at);
          oneVisibleBall(at);
        }
        const passTick = clip.release + LIVE.rollTicks + LIVE.dhHoldTicks;
        tick(passTick);
        const pass = clip.frames.get(passTick)!;
        expect(pass.ball.holder).toBeNull();
        expect(pass.ball.flight?.via).toBe('pass');
        expect(pass.ball.flight?.source?.player).toMatchObject(dh);
        expect(pass.ball.flight?.receiver).toBeDefined();
        expect(pass.ball.flight!.receiver).not.toMatchObject(dh);
        expect(pictures.get(dhKey)?.action).toBe('pass');
        oneVisibleBall(passTick);

        const catchTick = pass.ball.flight!.arrivesTick;
        tick(catchTick);
        expect(clip.frames.get(catchTick)!.ball.holder).toMatchObject({
          side: pass.ball.flight!.receiver!.side, slot: pass.ball.flight!.receiver!.slot,
        });
        oneVisibleBall(catchTick);

        // A fresh view seeks into each live roll without ever drawing its held source.
        const cold = scene({ contact: true });
        const coldView = new TrialView(cold.surface, sheets);
        coldView.drawing.select(88);
        const coldPictures = new Map<string, PlayerPicture>();
        for (const side of ['home', 'away'] as const) coldView.drawing.players[side].forEach((actor, slot) => {
          const paint = actor.paint!;
          actor.paint = picture => { coldPictures.set(`${side}/${slot}`, picture); paint(picture); };
        });
        try {
          const sought = clip.frames.get(clip.release + 1)!;
          coldView.draw(clip.frames.get(clip.release)!, sought, 0.5);
          expect(coldView.drawing.report().reason).toBe('trial');
          expect(cold.ballSprite.visible).toBe(true);
          expect([...cold.actors.values()].every(a => a.sprite.texture.key.includes('lab-chibi-'))).toBe(true);
          expect([...coldPictures.values()].filter(picture => picture.possession)).toHaveLength(0);
          // The independent ball must be on the turf even at the first interpolant.
          const place = vi.spyOn(cold.surface.ball, 'place');
          coldView.draw(clip.frames.get(clip.release - 1)!, clip.frames.get(clip.release)!, 0);
          expect(cold.ballSprite.visible).toBe(true);
          expect(place.mock.lastCall?.[2]).toBe(0);
        } finally {
          coldView.drawing.dispose(false);
        }
      } finally {
        view.drawing.dispose(false);
      }
    }
  });
});
