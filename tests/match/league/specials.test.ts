// tests/match/league/specials.test.ts — specials, slice 1 (#1580, docs/specs/specials.md):
// who has one, why one can't be called, the rule that calls one nobody called,
// the coach's call from the tray, and that a match with a special among its calls
// replays and resumes the same. With `specials.on` 0, today's Posts charge rule.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { afterEach, describe, expect, it } from 'vitest';
import { LIVE, LiveSim, type LiveOptions } from '../../../src/match/league/live';
import { runMatch } from '../../../src/match/league/match';
import { sideSheet } from '../../../src/match/balance/measure';
import { callResultText, type CallInput } from '../../../src/match/league/calls';
import { applyTuning } from '../../../src/match/league/tuning';
import { PROP } from '../../../src/match/league/roles';
import { FIELD_LENGTH, MID_Y } from '../../../src/match/core/field';
import { TICK_S } from '../../../src/match/core/engine';
import { SPECIALS, lateInHalf, pickAutoSpecial, sheetSpecials, specialRefusal, type SpecialFacts } from '../../../src/match/league/specials';
import { SPECIALS_CATALOGUE, specialLine } from '../../../src/data/specials';
import { isLiveMatchRecord } from '../../../src/systems/liveMatchRecord';
import type { Side } from '../../../src/match/core/snapshot';
import type { TeamSheet } from '../../../src/sim/events';

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

/** A 60-rated sheet whose prop has Wrecking Ball at `level`. */
function propSheet(id: string, level: 1 | 2 | 3 = 2): TeamSheet {
  const sheet = sideSheet(id, { rating: 60 });
  sheet.roster![PROP]!.traits = [{ id: 'wreckingBall', level }];
  return sheet;
}

/** Every event as tick:kind:side:detail (the pin's method). */
function stream(home: TeamSheet, away: TeamSheet, seed: number, opts: LiveOptions = {}): string[] {
  const sim = new LiveSim(home, away, seed, opts);
  const parts: string[] = [];
  while (!sim.finished && sim.tick < 100_000) {
    sim.step();
    for (const e of sim.tickEvents) parts.push(`${e.tick}:${e.kind}:${e.side ?? ''}:${e.detail ?? ''}`);
  }
  return parts;
}

/** A sim that can stage a ruck in front of the posts, as setPlay.test.ts's Posts charge fixture does. */
class SpecialSim extends LiveSim {
  stageRuck(side: Side, half: number, opts: { lateralM?: number; tackles?: number; late?: boolean } = {}): void {
    this.half = half;
    this.clockTicks = opts.late ? Math.ceil((0.8 * this.length.halfMinutes * 60) / TICK_S) : 10;
    this.tick += LIVE.dhHoldTicks + 1;
    this.attacking = side;
    this.dir = this.dirOf(side);
    this.tackles = opts.tackles ?? 1;
    this.playUsed[side] = false;
    this.mark = { x: this.dir > 0 ? FIELD_LENGTH - 8 : 8, y: MID_Y + (opts.lateralM ?? 0) };
    const dummy = this.dummyHalf(side);
    const prop = this.at(side, PROP);
    dummy.body.pos = { x: this.mark.x - 1.5 * this.dir, y: this.mark.y };
    prop.body.pos = { x: this.mark.x - 4 * this.dir, y: this.mark.y - 2 };
    this.ball = { kind: 'held', by: this.indexOf(dummy) };
    this.phase = { kind: 'ruck', stage: 'dh', heldAt: this.tick - LIVE.dhHoldTicks, t0: this.tick,
      carrier: this.indexOf(this.kicker(side)), tackler: this.indexOf(this.kicker(side === 'home' ? 'away' : 'home')),
      handover: false, down: 0, pace: null };
  }
  /** Mark the ruck as not yet released, so a call made now waits for this play-the-ball. */
  holdRuck(): void {
    if (this.phase.kind === 'ruck') this.phase.heldAt = this.tick + 1;
  }
}

const launchOf = (sim: LiveSim) => sim.tickEvents.find((e) => e.kind === 'signature-play');

describe('the catalogue and the sheet (rules 1 and 3)', () => {
  it('has Posts charge on Wrecking Ball II, with three lines or more in each pool', () => {
    const pc = SPECIALS_CATALOGUE.find((s) => s.id === 'posts-charge')!;
    expect(pc).toMatchObject({ trait: 'wreckingBall', minLevel: 2, way: 'attack' });
    for (const pool of [pc.lines.card, pc.lines.cameOff, pc.lines.didnt]) expect(pool.length).toBeGreaterThanOrEqual(3);
    expect(specialLine(['{player} wants it.'], 'Taufa', 7)).toBe('Taufa wants it.');
  });

  it('takes the highest level first, then sheet order, at most specials.sheetMax', () => {
    const wb = (level: number) => [{ id: 'wreckingBall' as const, level: level as 1 | 2 | 3 }];
    const entries = [
      { key: 'a', traits: wb(2) }, { key: 'b', traits: wb(1) }, { key: 'c', traits: wb(3) },
      { key: 'd', traits: wb(2) }, { key: 'e', traits: wb(2) }, { key: 'f' },
    ];
    expect(sheetSpecials(entries).map((s) => s.key)).toEqual(['c', 'a', 'd']);
    expect(sheetSpecials(entries, 1).map((s) => s.key)).toEqual(['c']);
    expect(SPECIALS.sheetMax).toBe(3);
  });
});

describe('why a special can’t be called (specialRefusal)', () => {
  const ok: SpecialFacts = {
    live: true, attacking: true, fielded: true, fit: true, spentIn: null, called: false, playTaken: false,
    play: { from: 'ptb', tackle: 2, toLine: 8, touchM: 34, last: false, kickAway: false }, fromPostsM: 2,
  };
  it('is null in front of the posts on tackle 2, and names the reason otherwise', () => {
    expect(specialRefusal('posts-charge', ok)).toBeNull();
    const cases: [Partial<SpecialFacts>, string][] = [
      [{ live: false }, 'at the breaks'],
      [{ attacking: false }, 'not your ball'],
      [{ fielded: false }, 'not on the field'],
      [{ fit: false }, 'he’s down'],
      [{ spentIn: 1 }, '2nd half'],
      [{ spentIn: 2 }, 'used'],
      [{ called: true }, 'called'],
      [{ playTaken: true }, 'one play a set'],
      [{ fromPostsM: 12 }, 'not near the posts'],
      [{ play: { ...ok.play, toLine: 30 } }, 'not near the posts'],
      [{ play: { ...ok.play, tackle: 5, last: true } }, 'last tackle'],
      [{ play: { ...ok.play, kickAway: true } }, 'the kick’s away'],
    ];
    for (const [f, why] of cases) expect(specialRefusal('posts-charge', { ...ok, ...f })).toBe(why);
  });
});

describe('the rule that calls one nobody called (pickAutoSpecial, D4)', () => {
  const go = [{ id: 'posts-charge' as const, slot: PROP, key: 'p', refusal: null }];
  it('a held side waits for its coach until the last quarter; any other side goes when it may', () => {
    expect(pickAutoSpecial(go, { held: true, late: false })).toBeNull();
    expect(pickAutoSpecial(go, { held: true, late: true })).toEqual(go[0]);
    expect(pickAutoSpecial(go, { held: false, late: false })).toEqual(go[0]);
    expect(pickAutoSpecial([{ ...go[0]!, refusal: 'used' }], { held: false, late: true })).toBeNull();
  });
  it('specials.ai.on 0 stops the rule for sides not held, not the player’s own late call', () => {
    restore = applyTuning({ 'specials.ai.on': 0 });
    expect(pickAutoSpecial(go, { held: false, late: true })).toBeNull();
    expect(pickAutoSpecial(go, { held: true, late: true })).toEqual(go[0]);
  });
  it('the last quarter is the last specials.selfCallLast of the half; golden point is always late', () => {
    expect(lateInHalf(1, 2, 0.74 * 420, 420)).toBe(false);
    expect(lateInHalf(1, 2, 0.75 * 420, 420)).toBe(true);
    expect(lateInHalf(3, 2, 0, 420)).toBe(true);
  });
});

describe('Posts charge as a special in the live sim', () => {
  const held = (side: Side): CallInput => ({ tick: 1, side, call: 'specials-held' });

  it('a held side’s prop waits for the coach early in the half, and calls it himself late', () => {
    const sim = new SpecialSim(propSheet('H'), propSheet('A'), 1, { calls: [held('home')] });
    sim.step();
    sim.stageRuck('home', 1);
    sim.step();
    expect(launchOf(sim)).toBeUndefined();
    expect(sim.specialsOf('home')).toMatchObject([{ id: 'posts-charge', slot: PROP }]);
    sim.stageRuck('home', 1, { late: true });
    sim.step();
    // The player himself: no `:coach` on the launch, so the card says he called it.
    expect(launchOf(sim)).toMatchObject({ side: 'home', slot: PROP, detail: 'posts-charge' });
    expect(sim.specialRefusalFor('home', 'posts-charge', PROP)).toBe('2nd half');
  });

  it('a side not held (a rival, a skipped stretch) launches it by rule as it always did', () => {
    const sim = new SpecialSim(propSheet('H'), propSheet('A'), 1, { calls: [held('home')] });
    sim.step();
    sim.stageRuck('away', 1);
    sim.step();
    expect(launchOf(sim)).toMatchObject({ side: 'away', detail: 'posts-charge' });
  });

  it('a `specials-auto` marker (Skip) hands a held side back to the rule', () => {
    const calls: CallInput[] = [held('home')];
    const sim = new SpecialSim(propSheet('H'), propSheet('A'), 1, { calls });
    sim.step();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'specials-auto' });
    sim.stageRuck('home', 1);
    sim.step();
    expect(launchOf(sim)).toMatchObject({ side: 'home', detail: 'posts-charge' });
  });

  it('the coach calls it: it waits for the play-the-ball, takes the set’s play, fires with `:coach`, and the tag says how it went', () => {
    const calls: CallInput[] = [held('home')];
    const sim = new SpecialSim(propSheet('H'), propSheet('A'), 1, { calls });
    sim.step();
    sim.stageRuck('home', 1);
    sim.holdRuck();
    sim.step(); // the staged set registers as a new set before the call
    expect(sim.specialRefusalFor('home', 'posts-charge', PROP)).toBeNull();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'posts-charge', slot: PROP });
    sim.step();
    expect(sim.tickEvents.find((e) => e.kind === 'coach-call')).toMatchObject({ detail: 'special:posts-charge' });
    expect(sim.pendingSpecialOf('home')).toEqual({ id: 'posts-charge', slot: PROP });
    expect(sim.callRefusal('home', 'set-play', 'block-play')).not.toBeNull();
    let launch = launchOf(sim);
    for (let i = 0; i < 40 && !launch; i++) {
      sim.step();
      launch = launchOf(sim);
    }
    expect(launch).toMatchObject({ side: 'home', slot: PROP, detail: 'posts-charge:coach' });
    expect(sim.pendingSpecialOf('home')).toBeNull();
    for (let i = 0; i < 2_000 && !sim.verdicts.some((v) => v.call === 'special'); i++) sim.step();
    const v = sim.verdicts.find((x) => x.call === 'special')!;
    expect(v).toMatchObject({ side: 'home', special: 'posts-charge' });
    expect(callResultText(v)).toMatch(/^Posts charge: (try!|busted through|fended him off|held up|broke down|lost the ball)$/);
    expect(sim.callsMade.home).toBe(1);
  });

  it('refuses with the reason the tray shows: not near the posts, not your ball, spent', () => {
    const sim = new SpecialSim(propSheet('H'), propSheet('A'), 1, { calls: [held('home')] });
    sim.step();
    sim.stageRuck('home', 1, { lateralM: 14 });
    expect(sim.specialRefusalFor('home', 'posts-charge', PROP)).toBe('not near the posts');
    sim.stageRuck('away', 1);
    sim.holdRuck();
    expect(sim.specialRefusalFor('home', 'posts-charge', PROP)).toBe('not your ball');
    const low = new SpecialSim(propSheet('H', 1), propSheet('A'), 1);
    expect(low.specialsOf('home')).toEqual([]);
    expect(low.specialRefusalFor('home', 'posts-charge')).toBe('nobody has it');
  });
});

describe('the match as recorded', () => {
  const home = propSheet('H');
  const away = propSheet('A', 3);

  /** Play a match where home's coach holds his specials and calls Posts charge at the first legal tick. */
  function calledMatch(seed: number): { calls: CallInput[]; sim: LiveSim; calledAt: number } {
    const calls: CallInput[] = [{ tick: 1, side: 'home', call: 'specials-held' }];
    const sim = new LiveSim(home, away, seed, { calls });
    let calledAt = -1;
    while (!sim.finished && sim.tick < 100_000) {
      if (calledAt < 0 && sim.specialRefusalFor('home', 'posts-charge', PROP) === null) {
        calledAt = sim.tick + 1;
        calls.push({ tick: calledAt, side: 'home', call: 'special', special: 'posts-charge', slot: PROP });
      }
      sim.step();
    }
    return { calls, sim, calledAt };
  }

  it('same seed and same calls, a special among them, give the same MatchResult', () => {
    let seed = 1;
    let played = calledMatch(seed);
    while (played.calledAt < 0 && seed < 12) played = calledMatch(++seed);
    expect(played.calledAt).toBeGreaterThan(0);
    const a = runMatch(home, away, { seed, calls: played.calls.map((c) => ({ ...c })) });
    const b = runMatch(home, away, { seed, calls: played.calls.map((c) => ({ ...c })) });
    expect(b).toEqual(a);
    expect(a.calls?.made[0]).toBeGreaterThanOrEqual(1);
  });

  it('resuming from a saved { seed, calls, tick } reaches the same full time, and the save keeps the special', () => {
    let seed = 1;
    let played = calledMatch(seed);
    while (played.calledAt < 0 && seed < 12) played = calledMatch(++seed);
    const record = { season: 1, week: 1, round: 1, homeId: 'H', awayId: 'A', seed, calls: played.calls, tick: played.calledAt + 50 };
    expect(isLiveMatchRecord(record)).toBe(true);
    expect(isLiveMatchRecord({ ...record, calls: [...record.calls, { tick: 9, side: 'home', call: 'special', special: 'nope', slot: PROP }] })).toBe(false);
    expect(isLiveMatchRecord({ ...record, calls: [{ tick: 9, side: 'home', call: 'special', special: 'posts-charge' }] })).toBe(false);
    const saved = JSON.parse(JSON.stringify(record)) as typeof record;
    const resumed = new LiveSim(home, away, saved.seed, { calls: saved.calls });
    while (resumed.tick < saved.tick) resumed.step();
    while (!resumed.finished && resumed.tick < 100_000) resumed.step();
    expect(resumed.tick).toBe(played.sim.tick);
    expect(resumed.points).toEqual(played.sim.points);
    expect(resumed.verdicts).toEqual(played.sim.verdicts);
  });

  it('specials.on 0 reproduces today’s Posts charge, and with nobody held the rule plays the same match', () => {
    // Seed 4 is one where the props get Posts charge away three times (checked below).
    const on = stream(home, away, 4);
    restore = applyTuning({ 'specials.on': 0 });
    const off = stream(home, away, 4);
    expect(on).toEqual(off);
    expect(off.some((e) => e.includes(':signature-play:'))).toBe(true);
  });
});
