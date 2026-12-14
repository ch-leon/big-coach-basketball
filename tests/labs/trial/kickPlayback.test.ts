import '../../helpers/stagedReplay';
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { flightAt, kickFlight } from '../../../src/match/core/ball';
import type { PlayerSnap, Side, Snapshot } from '../../../src/match/core/snapshot';
import { LiveView } from '../../../src/match/view/liveView';
import { playerPicture } from '../../../src/match/view/playerPicture';
import { TrialView } from '../../../src/labs/art/trial/view';
import { scene, sheet } from './scene';

const sheets = { home: sheet('home'), away: sheet('away') };
const KICKER: Side = 'home';
const SLOT = 4;
const READY = 100;
const STRIKE = 130;
const FROM = { x: 54, y: 38 };
type Flight = Extract<ReturnType<typeof kickFlight>, { kind: 'flight' }>;

function goalFlight(toward: 1 | -1): Flight {
  const flight = kickFlight(FROM, { x: toward > 0 ? 78 : 22, y: FROM.y }, STRIKE, null, 8);
  if (flight.kind !== 'flight') throw new Error('A scheduled kick must produce a flight');
  return flight;
}

function passWindow(): [Snapshot, Snapshot] {
  const start = 200;
  const source = { side: 'home' as const, slot: SLOT, who: `home ${SLOT}` };
  const receiver = { side: 'home' as const, slot: 3, who: 'home 3' };
  const players = (passing: boolean) => actors(1, false).map(p => {
    const copy = { ...p };
    delete copy.goalKick;
    if (p.side === source.side && p.slot === source.slot) {
      copy.pose = passing ? 'pass' : 'carry';
      copy.caughtTick = start - 4;
      copy.poseUntil = start + 5;
    }
    return copy;
  });
  const flight = {
    via: 'pass' as const, from: FROM, to: { x: FROM.x + 8, y: FROM.y - 2 },
    startedTick: start, arrivesTick: start + 6, fromLift: 0.4, receiver,
    source: { player: source, headX: 1, headY: 0, speed: 3, odometer: 10, legs: 1, blown: false },
  };
  const previous: Snapshot = {
    tick: start - 1, players: players(false),
    ball: { x: FROM.x, y: FROM.y, lift: 0.4, holder: source },
    phase: { kind: 'play', since: start - 20 }, label: 'play', events: [],
  };
  const current: Snapshot = {
    tick: start, players: players(true),
    ball: { x: FROM.x, y: FROM.y, lift: 0.4, holder: null, flight },
    phase: { kind: 'play', since: start - 20 }, label: 'play', events: [],
  };
  return [previous, current];
}

function actors(toward: 1 | -1, striking: boolean): PlayerSnap[] {
  return (['home', 'away'] as const).flatMap(side => Array.from({ length: 9 }, (_, slot): PlayerSnap => {
    const who = `${side} ${slot}`;
    const kicker = side === KICKER && slot === SLOT;
    return {
      side, slot, who,
      x: kicker ? FROM.x : 18 + slot + (side === 'away' ? 48 : 0),
      y: kicker ? FROM.y : 15 + slot * 5,
      pose: kicker && striking ? 'kick' : 'idle',
      headX: toward, headY: 0, speed: 0, odometer: 0,
      ...(kicker ? {
        goalKick: { readyTick: READY, strikeTick: STRIKE, toward },
        ...(striking ? { kick: { startedTick: STRIKE, strikeTick: STRIKE, untilTick: STRIKE + 5, kind: 'drop' as const } } : {}),
      } : {}),
    };
  }));
}

function shot(tick: number, toward: 1 | -1, flight: Flight): Snapshot {
  const at = flightAt(flight, tick);
  const striking = tick >= STRIKE;
  return {
    tick,
    players: actors(toward, striking),
    ball: {
      x: at.pos.x, y: at.pos.y, lift: at.lift,
      holder: striking ? null : { side: KICKER, slot: SLOT },
      ...(striking ? { flight: {
        via: 'kick', from: flight.from, to: flight.to, startedTick: STRIKE,
        arrivesTick: STRIKE + flight.ticks, fromLift: flight.fromLift,
      } as const } : {}),
    },
    phase: { kind: 'conversion', since: READY },
    label: 'conversion', events: [],
  };
}

function worldPair() {
  const trialWorld = scene();
  const standardWorld = scene();
  const trial = new TrialView(trialWorld.surface, sheets);
  const standard = new LiveView(standardWorld.surface);
  trial.drawing.select(44);
  return { trialWorld, standardWorld, trial, standard };
}

describe('trial chibi goal kick release', () => {
  it.each([1, -1] as const)('releases the scheduled tee shot at the tee and hands it back to flight (toward %s)', toward => {
    const flight = goalFlight(toward);
    const at = (tick: number) => shot(tick, toward, flight);
    const previous = at(STRIKE - 1), strike = at(STRIKE);
    const { trialWorld, standardWorld, trial, standard } = worldPair();
    try {
      // Goal routines fill the tee in the kicker's picture, so the loose layer stays hidden.
      trial.draw(previous, previous, 1);
      standard.draw(previous, previous, 1);
      expect(trialWorld.ballSprite.visible).toBe(false);
      const striker = trialWorld.actors.get(`${KICKER}/${SLOT}`)!.sprite;
      expect(striker.flipX).toBe(toward < 0);
      // The scheduled strike picture has an empty tee; exactly one loose ball replaces it.
      // Sample the entire interpolation from the held goal routine into the kick tick.
      for (const alpha of [0, 0.5, 1]) {
        trial.draw(previous, strike, alpha);
        standard.draw(previous, strike, alpha);
        expect(trial.drawing.report()).toMatchObject({ reason: 'trial' });
        expect(trialWorld.ballSprite.visible).toBe(true);
        const kickerSnap = strike.players.find(p => p.side === KICKER && p.slot === SLOT)!;
        const previousKicker = previous.players.find(p => p.side === KICKER && p.slot === SLOT)!;
        const screenDir = Math.sign(trialWorld.surface.fieldToWorld(60, 50).x - trialWorld.surface.fieldToWorld(40, 50).x) || 1;
        expect(playerPicture(kickerSnap, previousKicker, STRIKE, null, screenDir)).toMatchObject({
          action: 'teeKick', frame: 3, possession: false,
        });
        const sign = striker.flipX ? -1 : 1;
        expect(trialWorld.ballSprite.x).toBeCloseTo(striker.x + sign * 12.5, 5);
        expect(trialWorld.ballSprite.y).toBeCloseTo(striker.y - 4.5, 5);
        const tip = { x: trialWorld.ballSprite.x, y: trialWorld.ballSprite.y };
        expect(trial.kickTip).toEqual({ ...tip, tick: STRIKE });
        expect(trial.kickPoint(strike, previous)).toEqual(tip);
        expect(standardWorld.ballSprite.visible).toBe(true);
        // Standard playback keeps its existing root/hand placement.
        expect(Math.hypot(standardWorld.ballSprite.x - trialWorld.ballSprite.x, standardWorld.ballSprite.y - trialWorld.ballSprite.y)).toBeGreaterThan(1);
      }

      // Seeking directly into the strike rebuilds the same tee release without prior frames.
      const coldWorld = scene();
      const cold = new TrialView(coldWorld.surface, sheets);
      cold.drawing.select(44);
      try {
        cold.draw(previous, strike, 1);
        const coldStriker = coldWorld.actors.get(`${KICKER}/${SLOT}`)!.sprite;
        expect(coldWorld.ballSprite.visible).toBe(true);
        expect(coldWorld.ballSprite.x).toBeCloseTo(coldStriker.x + (coldStriker.flipX ? -12.5 : 12.5), 5);
        expect(coldWorld.ballSprite.y).toBeCloseTo(coldStriker.y - 4.5, 5);
      } finally {
        cold.drawing.dispose(false);
      }

      // The ball leaves the tee smoothly, then the trial offset is gone by strike + 4.
      let prior = { x: trialWorld.ballSprite.x, y: trialWorld.ballSprite.y };
      for (let tick = STRIKE + 1; tick <= STRIKE + 4; tick++) {
        trial.draw(at(tick - 1), at(tick), 1);
        standard.draw(at(tick - 1), at(tick), 1);
        const current = { x: trialWorld.ballSprite.x, y: trialWorld.ballSprite.y };
        expect(Math.hypot(current.x - prior.x, current.y - prior.y)).toBeGreaterThan(0);
        expect(Math.hypot(current.x - prior.x, current.y - prior.y)).toBeLessThan(20);
        prior = current;
      }
      expect(trialWorld.ballSprite.x).toBeCloseTo(standardWorld.ballSprite.x, 5);
      expect(trialWorld.ballSprite.y).toBeCloseTo(standardWorld.ballSprite.y, 5);
      expect(trialWorld.ballSprite.visible).toBe(true);

      expect(trial.kickTip).toBeUndefined();
      // Cancelling the study restores ordinary release placement immediately.
      trial.drawing.select('game');
      trial.draw(at(STRIKE + 4), at(STRIKE + 5), 1);
      standard.draw(at(STRIKE + 4), at(STRIKE + 5), 1);
      expect(trialWorld.ballSprite.x).toBeCloseTo(standardWorld.ballSprite.x, 5);
      expect(trialWorld.ballSprite.y).toBeCloseTo(standardWorld.ballSprite.y, 5);
    } finally {
      trial.drawing.dispose(false);
    }
  });

  it('cancels the scheduled release offset and does not apply it to an ordinary pass', () => {
    const flight = goalFlight(1);
    const at = (tick: number) => shot(tick, 1, flight);
    const trialWorld = scene(), standardWorld = scene();
    const trial = new TrialView(trialWorld.surface, sheets), standard = new LiveView(standardWorld.surface);
    trial.drawing.select(44);
    try {
      const previous = at(STRIKE - 1), strike = at(STRIKE);
      trial.draw(previous, strike, 1);
      standard.draw(previous, strike, 1);
      // Cancellation on the release tick restores the same loose kick placement as the standard view.
      trial.drawing.select('game');
      trial.draw(previous, strike, 1);
      expect(trial.kickTip).toBeUndefined();
      expect(trial.kickPoint(strike, previous)).toEqual(standard.kickPoint(strike, previous));
      expect(trialWorld.ballSprite.x).toBeCloseTo(standardWorld.ballSprite.x, 5);
      expect(trialWorld.ballSprite.y).toBeCloseTo(standardWorld.ballSprite.y, 5);

      // A live study kick followed by an ordinary pass has no stale tee offset.
      trial.drawing.select(44);
      for (let tick = STRIKE - 1; tick <= STRIKE + 4; tick++) trial.draw(at(tick), at(tick + 1), 1);
      const [passPrevious, pass] = passWindow();
      trial.draw(passPrevious, pass, 1);
      const baselineWorld = scene();
      const baseline = new TrialView(baselineWorld.surface, sheets);
      baseline.drawing.select(44);
      try {
        baseline.draw(passPrevious, pass, 1);
        expect(trial.drawing.report()).toMatchObject({ reason: 'trial' });
        expect(baseline.drawing.report()).toMatchObject({ reason: 'trial' });
        expect(trialWorld.ballSprite.visible).toBe(true);
        expect(trialWorld.ballSprite.x).toBeCloseTo(baselineWorld.ballSprite.x, 5);
        expect(trialWorld.ballSprite.y).toBeCloseTo(baselineWorld.ballSprite.y, 5);
      } finally {
        baseline.drawing.dispose(false);
      }
    } finally {
      trial.drawing.dispose(false);
    }
  });
});
