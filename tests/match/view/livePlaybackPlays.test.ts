// tests/match/view/livePlaybackPlays.test.ts — a set play called from the match
// screen (#326, phase 3), through LivePlayback as the coach tray calls it: the call
// is recorded with its play (so a resumed or skipped match replays it), a second is
// refused ("one play a set"), the tray sees it waiting ("next play"), it is run at the
// next play-the-ball as the coach's play, and its verdict comes back for the tag over
// COACH. A side with no plays sees none of it.
// Seed 2's scrums with a move on were found on the 100m field.
import '../../helpers/stagedReplay';
import { describe, it, expect, vi } from 'vitest';
import { LivePlayback, type LivePlaybackOptions, type LivePlaybackScene } from '../../../src/match/view/livePlayback';
import { applyTuning } from '../../../src/match/league/tuning';
import type { ScuffleRecord } from '../../../src/match/league/scuffle';
import { LiveSim } from '../../../src/match/league/live';
import { runMatch } from '../../../src/match/league/match';
import { sideSheet } from '../../../src/match/balance/measure';
import { bus } from '../../../src/core/events';
import { createNewGame } from '../../../src/core/state';
import { callResultText, isSpecialsHold, type CallInput, type CallVerdict } from '../../../src/match/league/calls';

/** The calls made, without the specials markers (specials.md) a watched match records for its own side. */
const made = (calls: readonly CallInput[]): CallInput[] => calls.filter((c) => !isSpecialsHold(c.call));
import type { PlayId } from '../../../src/data/plays';
import type { Side, SimEvent } from '../../../src/match/core/snapshot';
import type Phaser from 'phaser';

/** Anything a Phaser layer asks of the scene: a callable that returns itself. */
const noop: unknown = new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });

function fakeScene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place() {}, play() {} });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {}, centerOn() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
    sideColors: { home: 0xffffff, away: 0 },
  };
  return new Proxy(base, { get: (t, p) => (p in t ? (t as Record<string | symbol, unknown>)[p] : noop) }) as unknown as LivePlaybackScene & Phaser.Scene;
}

it('stops even at ×8 for BIFF and restores either side of the whistle (#329)', () => {
  const undo = applyTuning({ 'scuffle.high': 1, 'scuffle.bigHit': 1, 'scuffle.ruck': 1 });
  const scuffles: ScuffleRecord = { mode: 'occasional' };
  const save = vi.fn(() => true);
  const open = (resumeAt = 0) => new LivePlayback(fakeScene(), {
    home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }),
    seed: 54, weather: 'clear', speed: 8, calls: [], fixture: undefined, overlay: null,
    closeUpDone: () => {}, scuffles, onProgress: save, resumeAt,
  });
  const active = open();
  try {
    for (let n = 0; n < 200 && !active.scufflePrompt; n++) active.update(500);
    const prompt = active.scufflePrompt!;
    expect(prompt).toBeTruthy();
    active.update(2_000);
    expect(active.tick).toBe(prompt.tick);
    const recovered = open(prompt.tick);
    expect(recovered.scufflePrompt).toEqual(prompt);
    recovered.hold();
    save.mockReturnValueOnce(false);
    expect(recovered.recordScuffle('away')).toBe(false);
    expect(scuffles.decision).toBeUndefined();
    expect(recovered.recordScuffle('away')).toBe(true);
    expect(scuffles.decision).toEqual({ tick: prompt.tick, winner: 'away' });
    expect(recovered.recordScuffle('draw')).toBe(false);
    const replay = open(prompt.tick);
    expect(replay.scufflePrompt).toBeNull();
    recovered.release();
    recovered.update(100);
    replay.update(100);
    expect(recovered.tick).toBeGreaterThan(prompt.tick);
    expect(replay.controlPicture).toEqual(recovered.controlPicture);
    replay.destroy();
    recovered.destroy();
  } finally {
    active.destroy();
    undo();
  }
});

it('resumes a match saved under COACH without restoring the tray hold (#1631)', () => {
  const options: LivePlaybackOptions = {
    home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }),
    seed: 5, weather: 'clear', speed: 4, calls: [], fixture: undefined, overlay: null,
    closeUpDone: () => {},
  };
  let savedTick = -1;
  const live = new LivePlayback(fakeScene(), {
    ...options, onProgress: (_, tick) => { savedTick = tick; return true; },
  });
  live.update(200);
  live.setCallsOpen(true);
  expect(live.saveProgress()).toBe(true);
  expect(savedTick).toBe(live.tick);
  live.destroy();

  const resumed = new LivePlayback(fakeScene(), { ...options, resumeAt: savedTick });
  resumed.update(200);
  expect(resumed.tick).toBeGreaterThan(savedTick);
  resumed.destroy();
});

describe('Skip while a worker is away', () => {
  it.each(['event', 'clock'])('publishes a successful Skip once despite a throwing %s observer', async failure => {
    const home = sideSheet('H', { rating: 60 }), away = sideSheet('A', { rating: 60 });
    const result = runMatch(home, away, { seed: 5, weather: 'clear' });
    const fixture = { round: 1, homeId: 'H', awayId: 'A' };
    const setClock = vi.fn(), restore = vi.fn(), finished = vi.fn();
    const before = vi.fn(), after = vi.fn();
    const skipElsewhere = vi.fn(async () => result);
    const pb = new LivePlayback(fakeScene(), {
      home, away, seed: 5, weather: 'clear', calls: [], speed: 1, fixture,
      overlay: { setClock } as unknown as LivePlaybackOptions['overlay'],
      closeUpDone: () => {}, skipElsewhere,
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const off = [
      bus.on('match:event', before),
      bus.on('match:event', () => {
        if (failure === 'event' && before.mock.calls.length === 2) throw new Error('listener unavailable');
      }),
      bus.on('match:event', after),
      bus.on('match:finished', finished),
    ];
    try {
      if (failure === 'clock') setClock.mockImplementationOnce(() => { throw new Error('overlay unavailable'); });
      pb.skip(restore);
      expect(pb.canPark()).toBe(false);
      await vi.waitFor(() => expect(log).toHaveBeenCalled());
      // A second tap must not replay the score, even if a display callback threw.
      pb.skip(restore);
      await Promise.resolve();
      expect(skipElsewhere).toHaveBeenCalledOnce();
      expect(restore).not.toHaveBeenCalled();
      expect(pb.finished).toBe(true);
      expect(finished).toHaveBeenCalledOnce();
      expect(finished).toHaveBeenCalledWith({ fixture, result, skipped: true });
      for (const observer of [before, after]) expect(observer.mock.calls.map(([ev]) => ev)).toEqual(result.events);
    } finally {
      for (const remove of off) remove();
      log.mockRestore();
      pb.destroy();
    }
  });

  it('ignores a successful result after the scene has been destroyed', async () => {
    const home = sideSheet('H', { rating: 60 }), away = sideSheet('A', { rating: 60 });
    const result = Promise.resolve(runMatch(home, away, { seed: 5, weather: 'clear' }));
    const pb = new LivePlayback(fakeScene(), {
      home, away, seed: 5, weather: 'clear', calls: [], speed: 1, fixture: undefined, overlay: null,
      closeUpDone: () => {}, skipElsewhere: () => result,
    });
    pb.skip();
    pb.destroy();
    await result;
    expect(pb.finished).toBe(false);
  });

  it.each(['playing', 'held', 'destroyed'] as const)('keeps the checkpoint and respects a %s scene', async state => {
    const restore = vi.fn();
    const save = vi.fn(() => true);
    const skipElsewhere = vi.fn(async () => { throw new Error('local fallback failed'); });
    const pb = new LivePlayback(fakeScene(), {
      home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }),
      seed: 5, weather: 'clear', calls: [], speed: 1, fixture: undefined, overlay: null,
      closeUpDone: () => {}, onProgress: save, skipElsewhere,
    });
    pb.update(500);
    const tick = pb.tick;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      pb.skip(restore);
      expect(pb.canPark()).toBe(false);
      if (state === 'held') pb.hold();
      if (state === 'destroyed') pb.destroy();
      await vi.waitFor(() => expect(pb.canPark()).toBe(true));
      expect(skipElsewhere).toHaveBeenCalledOnce();
      expect(save).toHaveBeenCalledOnce();
      expect(restore).toHaveBeenCalledTimes(state === 'destroyed' ? 0 : 1);
      expect(pb.tick).toBe(tick);
      expect(pb.finished).toBe(false);
      if (state === 'destroyed') return;
      if (state === 'held') {
        pb.update(500);
        expect(pb.tick).toBe(tick);
        pb.release();
      }
      pb.update(500);
      expect(pb.tick).toBeGreaterThan(tick);
    } finally {
      log.mockRestore();
      if (state !== 'destroyed') pb.destroy();
    }
  });
});

const PLAYS: PlayId[] = ['second-man', 'block-play', 'cut-out-winger'];

it('waits at an opening restart and preserves the queued choice on resume', () => {
  const calls: CallInput[] = [];
  const opts = {
    home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }),
    seed: 1, weather: 'clear' as const, speed: 8 as const,
    fixture: undefined, overlay: null, closeUpDone: () => {},
    restartSide: 'home' as const, calls,
  };
  const pb = new LivePlayback(fakeScene(), opts);
  expect(pb.restartKickPrompt).toBe('kickoff');
  pb.update(2_000);
  expect(pb.tick).toBe(0);
  expect(pb.chooseRestartKick('kickoff-short', 'right')).toBe(true);
  expect(pb.chooseRestartKick('kickoff-long', 'middle')).toBe(false);
  expect(calls).toEqual([{ tick: 1, side: 'home', call: 'kickoff-short', restartLane: 'right' }]);
  const resumed = new LivePlayback(fakeScene(), opts);
  expect(resumed.restartKickPrompt).toBeNull();
  resumed.update(2_000);
  pb.update(2_000);
  expect(resumed.controlPicture).toEqual(pb.controlPicture);
  expect(pb.tick).toBeGreaterThan(0);
  resumed.destroy();
  pb.destroy();
});

function playback(plays: PlayId[] | null, verdicts: CallVerdict[]) {
  const home = { ...sideSheet('H', { rating: 60 }), ...(plays ? { plays } : {}) };
  return new LivePlayback(fakeScene(), {
    home,
    away: sideSheet('A', { rating: 60 }),
    seed: 5,
    weather: 'clear',
    calls: [],
    speed: 8,
    keyMoments: () => false,
    fixture: undefined,
    overlay: null,
    closeUpDone: () => {},
    onCallResult: (v) => verdicts.push(v),
  });
}

/** Frames of 16 ms until `until` holds or the match ends. */
function frames(pb: LivePlayback, until: () => boolean, max = 400_000): void {
  let n = 0;
  while (!pb.finished && !until() && n < max) {
    pb.update(16);
    n++;
  }
}

/** Every sim event the playback hears, in order. */
function heard(pb: LivePlayback): SimEvent[] {
  const out: SimEvent[] = [];
  const runner = (pb as unknown as { runner: { onEvents: ((e: SimEvent[]) => void) | null } }).runner;
  const inner = runner.onEvents!;
  runner.onEvents = (events) => {
    out.push(...events);
    inner(events);
  };
  return out;
}

const sim = (pb: LivePlayback) => (pb as unknown as { sim: { phaseKind: string; tackleCount: number } }).sim;
const opts = (pb: LivePlayback) => (pb as unknown as { opts: { calls: { tick: number; side: string; call: string; play?: PlayId }[] } }).opts;

describe('a set play from the tray (#326, phase 3)', () => {
  it('is recorded with its play, waits for the next play-the-ball, runs as the coach’s and comes back as a verdict', () => {
    createNewGame('Plays', 6);
    const verdicts: CallVerdict[] = [];
    const pb = playback(PLAYS, verdicts);
    const events = heard(pb);
    expect(pb.playsOf('home')).toEqual(PLAYS);
    expect(pb.playsOf('away')).toEqual([]);
    // The tray's caption: each play's worst man against its IQ needs.
    for (const id of PLAYS) {
      const fit = pb.playFit('home', id);
      expect(fit.roles.length).toBeGreaterThan(0);
      expect(fit.worst.short).toBe(Math.max(...fit.roles.map((r) => r.short)));
    }
    // At a completed tackle, with the second-man play on: call it before the play-the-ball.
    // An open-play call can legitimately lapse if the carrier turns it over first.
    frames(pb, () => pb.inPossession === 'home' && sim(pb).phaseKind === 'ruck' && pb.callRefusal('home', 'set-play', 'second-man') === null);
    expect(pb.callRefusal('home', 'set-play', 'second-man')).toBeNull();
    // Defending, the other side can't call one of ours; nor a play not taken in.
    expect(pb.callRefusal('away', 'set-play', 'second-man')).not.toBeNull();
    expect(pb.callRefusal('home', 'set-play', 'kick-pass')).toBe('not in your three');
    pb.setCallsOpen(true);
    expect(pb.call('home', 'set-play', 'second-man')).toBeNull();
    pb.update(500);
    const all = opts(pb).calls;
    const rec = all[all.length - 1]!;
    expect(rec).toMatchObject({ side: 'home', call: 'set-play', play: 'second-man' });
    expect(rec.tick).toBe(pb.tick + 1);
    // Waiting: the tray shows it as the next play; a second play this set is refused, tapped or not yet taken.
    expect(pb.pendingPlay('home')).toBe('second-man');
    expect(pb.callRefusal('home', 'set-play', 'block-play')).toBe('one play a set');
    expect(pb.call('home', 'set-play', 'block-play')).toBe('one play a set');
    const tackleAtCall = sim(pb).tackleCount;
    pb.setCallsOpen(false);
    // The sim takes it on the next tick and holds it for the play-the-ball.
    frames(pb, () => pb.tick > rec.tick);
    const launch = () => events.find((e) => e.kind === 'set-play' && e.side === 'home' && e.tick >= rec.tick);
    frames(pb, () => !!launch() || verdicts.some((v) => v.call === 'set-play'));
    const run = launch();
    expect(run, `ticks ${pb.tick}, verdicts ${JSON.stringify(verdicts)}`).toBeDefined();
    {
      // Run at the next play-the-ball, as the coach's play (its text names the team, not the half).
      expect(run!.detail).toBe('second-man');
      expect(run!.text).toMatch(/run the second-man play/);
      expect(sim(pb).tackleCount).toBeGreaterThanOrEqual(tackleAtCall);
      expect(events.some((e) => e.kind === 'coach-call' && e.detail === 'set-play:second-man')).toBe(true);
      expect(pb.pendingPlay('home')).toBeNull();
    }
    // Its verdict comes back for the tag over COACH, named for the play.
    frames(pb, () => verdicts.some((v) => v.call === 'set-play'));
    const v = verdicts.find((x) => x.call === 'set-play')!;
    expect(v.play).toBe('second-man');
    expect(callResultText(v).startsWith('Second man')).toBe(true);
  }, 120_000);

  it('a side with no plays: nothing to call, nothing waiting', () => {
    createNewGame('No plays', 6);
    const pb = playback(null, []);
    expect(pb.playsOf('home')).toEqual([]);
    expect(pb.pendingPlay('home')).toBeNull();
    frames(pb, () => pb.inPossession === 'home' && sim(pb).phaseKind === 'play');
    expect(pb.callRefusal('home', 'set-play', 'second-man')).toBe('not in your three');
    expect(pb.call('home', 'set-play', 'second-man')).toBe('not in your three');
    expect(opts(pb).calls).toEqual([]);
  }, 60_000);
});

describe('the watched scrum feed (#327)', () => {
  const moves: PlayId[] = ['long-ball', 'tap-rambo', 'second-man'];
  function fixture(): LivePlaybackOptions {
    createNewGame('Scrum', 6);
    return {
      home: { ...sideSheet('H', { rating: 60 }), plays: moves },
      away: { ...sideSheet('A', { rating: 60 }), plays: moves },
      seed: 2, weather: 'clear', calls: [], speed: 8, coachSide: 'home',
      fixture: undefined, overlay: null, closeUpDone: () => {},
    };
  }

  /** Find the same bound pack in a headless match, independent of the view's frame length. */
  function firstOffer(o: LivePlaybackOptions, side: Side) {
    const sim = new LiveSim(o.home, o.away, o.seed, { touchJudges: true, weather: o.weather });
    while (!sim.finished) {
      sim.step();
      if (sim.scrumOffer?.side === side) return sim.scrumOffer;
    }
    throw new Error(`Expected a scrum with a move on for ${side} on seed ${o.seed}`);
  }

  it.each(['coach', 'halfback'] as const)('waits for the %s decision at 8× and resumes from its saved call', (who) => {
    const o = fixture();
    const offer = firstOffer(o, 'home');
    const pb = new LivePlayback(fakeScene(), { ...o, resumeAt: offer.tick - 1 });
    pb.update(1000);
    expect(pb.tick).toBe(offer.tick);
    expect(pb.scrumDecision).toEqual(offer);
    const held = pb.controlPicture.clock;
    pb.hold(); // the pause sheet can open and close on top of the decision
    pb.release();
    pb.update(600_000);
    expect(pb.tick).toBe(offer.tick);
    expect(pb.controlPicture.clock).toEqual(held);

    // An unresolved Save & exit brings back the identical choice before any tick runs.
    const parked = new LivePlayback(fakeScene(), { ...o, resumeAt: pb.tick });
    expect(parked.scrumDecision).toEqual(offer);
    parked.destroy();
    expect(pb.call('home', 'set-play', 'second-man')).not.toBeNull();
    expect(pb.scrumDecision).toEqual(offer);

    const play = offer.plays[0]!;
    if (who === 'coach') expect(pb.call('home', 'set-play', play)).toBeNull();
    else expect(pb.leaveScrumToHalfback()).toBe(true);
    const decision: CallInput = who === 'coach'
      ? { tick: offer.tick + 1, side: 'home', call: 'set-play', play }
      : { tick: offer.tick + 1, side: 'home', call: 'scrum-delegate' };
    expect(made(o.calls)).toEqual([decision]);
    expect(pb.scrumDecision).toBeNull();
    expect(pb.leaveScrumToHalfback()).toBe(false);
    expect(pb.getSpeed()).toBe(8);

    // A kill immediately after the tap has the call for the next tick in its record.
    const resumed = new LivePlayback(fakeScene(), { ...o, calls: [...o.calls], resumeAt: pb.tick });
    expect(resumed.scrumDecision).toBeNull();
    for (let frame = 0; frame < 6; frame++) {
      pb.update(16);
      resumed.update(16);
      expect(resumed.scrumDecision).toBeNull();
    }
    expect(pb.tick).toBeGreaterThan(offer.tick);
    expect(resumed.controlPicture).toEqual(pb.controlPicture);
    pb.skip();
    const headless = runMatch(o.home, o.away, { seed: o.seed, weather: o.weather, calls: [decision] });
    expect(pb.finished).toBe(true);
    expect(pb.recordedEvents).toEqual(headless.events);
    pb.destroy();
    resumed.destroy();
  }, 30_000);

  it('plays through the other side’s feed and an own feed with Coach calls off', () => {
    const o = fixture();
    for (const side of ['away', 'home'] as const) {
      const offer = firstOffer(o, side);
      const pb = new LivePlayback(fakeScene(), { ...o, resumeAt: offer.tick - 1, coachCallsOn: () => side === 'away' });
      pb.update(100);
      expect(pb.tick).toBeGreaterThan(offer.tick);
      expect(pb.scrumDecision).toBeNull();
      expect(made(o.calls)).toEqual([]);
      pb.destroy();
    }
  });

  it('holds an away coach’s own feed at every playback speed', () => {
    const o = fixture();
    const offer = firstOffer(o, 'away');
    for (const speed of [1, 2, 4, 8] as const) {
      const calls: CallInput[] = [];
      const pb = new LivePlayback(fakeScene(), { ...o, coachSide: 'away', speed, calls, resumeAt: offer.tick - 1 });
      pb.update(250);
      pb.update(600_000);
      expect(pb.tick).toBe(offer.tick);
      expect(pb.scrumDecision).toEqual(offer);
      expect(pb.leaveScrumToHalfback()).toBe(true);
      expect(made(calls)).toEqual([{ side: 'away', tick: offer.tick + 1, call: 'scrum-delegate' }]);
      expect(pb.getSpeed()).toBe(speed);
      pb.destroy();
    }
  }, 30_000);

  it('plays an own scrum automatically when none of the equipped plays fits', () => {
    const o = fixture();
    o.home.plays = ['second-man'];
    const sim = new LiveSim(o.home, o.away, o.seed, { touchJudges: true, weather: o.weather });
    while (!sim.finished) {
      sim.step();
      if (sim.phaseKind === 'scrum' && sim.inPossession === 'home' && sim.snapshot().players.some(p => p.pose === 'scrumBind')) break;
    }
    expect(sim.finished).toBe(false);
    expect(sim.scrumOffer).toBeNull();
    const pb = new LivePlayback(fakeScene(), { ...o, resumeAt: sim.tick - 1 });
    pb.update(100);
    expect(pb.tick).toBeGreaterThan(sim.tick);
    expect(pb.scrumDecision).toBeNull();
    expect(made(o.calls)).toEqual([]);
    pb.destroy();
  });

  it('hands a waiting scrum to the halfback if Coach calls are switched off during a pause', () => {
    const o = fixture();
    const offer = firstOffer(o, 'home');
    let enabled = true;
    const pb = new LivePlayback(fakeScene(), { ...o, resumeAt: offer.tick, coachCallsOn: () => enabled });
    pb.hold();
    enabled = false;
    pb.update(100);
    expect(pb.scrumDecision).toBeNull();
    expect(pb.tick).toBe(offer.tick);
    expect(made(o.calls)).toEqual([{ tick: offer.tick + 1, side: 'home', call: 'scrum-delegate' }]);
    pb.release();
    pb.update(100);
    expect(pb.tick).toBeGreaterThan(offer.tick);
    pb.destroy();
  });

  it('a set skip plays through an own bound scrum when Coach calls are off', () => {
    const o = fixture();
    const offer = firstOffer(o, 'home');
    const pb = new LivePlayback(fakeScene(), { ...o, controlsSide: 'home', coachCallsOn: () => false, resumeAt: offer.tick - 1 });
    pb.skipSet();
    expect(pb.tick).toBeGreaterThan(offer.tick);
    expect(pb.scrumDecision).toBeNull();
    pb.destroy();
  });

  it('lets Skip play an unanswered scrum automatically', () => {
    const o = fixture();
    const offer = firstOffer(o, 'home');
    const pb = new LivePlayback(fakeScene(), { ...o, resumeAt: offer.tick });
    expect(pb.scrumDecision).toEqual(offer);
    pb.skip();
    expect(pb.finished).toBe(true);
    expect(pb.scrumDecision).toBeNull();
    expect(made(o.calls)).toEqual([]);
    expect(pb.recordedEvents).toEqual(runMatch(o.home, o.away, { seed: o.seed, weather: o.weather, calls: [] }).events);
    pb.destroy();
  });
});
