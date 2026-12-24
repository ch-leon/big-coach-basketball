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
import { bootMult, TRAIT_PTS } from '../../../src/match/league/traits';
import { traitBoost } from '../../../src/data/traits';
import { FIELD_LENGTH, MID_Y } from '../../../src/match/core/field';
import { TICK_S } from '../../../src/match/core/engine';
import { SPECIALS, flatChatWanted, lateInHalf, pickAutoSpecial, sheetSpecials, specialRefusal, type SpecialFacts } from '../../../src/match/league/specials';
import { type Player } from '../../../src/match/league/live/types';
import { SHEET_SPECIALS_MAX, SPECIALS_CATALOGUE, rankSheetSpecials, specialLine } from '../../../src/data/specials';
import { isLiveMatchRecord } from '../../../src/systems/liveMatchRecord';
import type { Side, SimEvent } from '../../../src/match/core/snapshot';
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
    // The club screens rank from data/specials.ts without the match code: same order, same cap.
    expect(rankSheetSpecials(entries)).toEqual(sheetSpecials(entries));
    expect(SHEET_SPECIALS_MAX).toBe(SPECIALS.sheetMax);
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
  }, 30_000);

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

// ── Flat chat (#1581): the Jets special ─────────────────────────────────────
const WING = 2;

/** A 60-rated sheet whose winger in shirt 2 has Jets at `level`. */
function jetsSheet(id: string, level: 1 | 2 | 3 = 2): TeamSheet {
  const sheet = sideSheet(id, { rating: 60 });
  for (const r of [...sheet.roster!, ...(sheet.bench ?? [])]) r.traits = [];
  sheet.roster![WING]!.traits = [{ id: 'jets', level }];
  return sheet;
}

/** A ruck in midfield with the winger wide, the defence `defM` metres in front of him (and everyone else). */
class FlatSim extends LiveSim {
  stageRuck(side: Side, opts: { tackles?: number; late?: boolean; defM?: number } = {}): Player {
    this.half = 1;
    this.clockTicks = opts.late ? Math.ceil((0.8 * this.length.halfMinutes * 60) / TICK_S) : 10;
    this.tick += LIVE.dhHoldTicks + 1;
    this.attacking = side;
    this.dir = this.dirOf(side);
    this.tackles = opts.tackles ?? 1;
    this.playUsed[side] = false;
    this.mark = { x: FIELD_LENGTH / 2, y: MID_Y };
    const dummy = this.dummyHalf(side);
    dummy.body.pos = { x: this.mark.x - 1.5 * this.dir, y: this.mark.y };
    const wing = this.at(side, WING);
    wing.body.pos = { x: this.mark.x - 6 * this.dir, y: MID_Y + 24 };
    const defM = opts.defM ?? 5;
    for (const d of this.players.filter((q) => q.side !== side)) d.body.pos = { x: this.mark.x + defM * this.dir, y: d.body.pos.y };
    this.ball = { kind: 'held', by: this.indexOf(dummy) };
    this.phase = { kind: 'ruck', stage: 'dh', heldAt: this.tick - LIVE.dhHoldTicks, t0: this.tick,
      carrier: this.indexOf(this.kicker(side)), tackler: this.indexOf(this.kicker(side === 'home' ? 'away' : 'home')),
      handover: false, down: 0, pace: null };
    return wing;
  }
  holdRuck(): void {
    if (this.phase.kind === 'ruck') this.phase.heldAt = this.tick + 1;
  }
  /** The next tick falls inside the dummy-half's decision lead (`dhDecisionLeadTicks`), with the release a few ticks on. */
  intoLead(): void {
    if (this.phase.kind === 'ruck') this.phase.heldAt = this.tick + 1 + LIVE.dhDecisionLeadTicks - LIVE.dhHoldTicks;
  }
  decided(): { flatChat?: true; cancelled?: true; to: unknown } | undefined {
    return this.phase.kind === 'ruck' ? this.phase.decision : undefined;
  }
  /** Let the dummy-half move it on the next tick. */
  releaseRuck(): void {
    if (this.phase.kind === 'ruck') this.phase.heldAt = this.tick - LIVE.dhHoldTicks;
  }
  /** Who the ball is flying to, if it is a pass. */
  passTo(): number | null {
    return this.ball.kind === 'flight' && this.ball.via === 'pass' ? this.ball.receiver : null;
  }
  liftFor(p: Player): number {
    return this.flatChatLift(p);
  }
  prefer(passer: Player): Map<number, number> {
    return new Map(this.candidates(passer).map((c) => [c.idx, c.prefer ?? 0]));
  }
  /** Public reads for the tests below. */
  man(side: Side, slot: number): Player {
    return this.at(side, slot);
  }
  dh(side: Side): Player {
    return this.dummyHalf(side);
  }
  slotIndex(p: Player): number {
    return this.indexOf(p);
  }
  all(): readonly Player[] {
    return this.players;
  }
  /** Put `p` down in the ruck as the man playing the ball. */
  downInRuck(p: Player): void {
    if (this.phase.kind === 'ruck') this.phase.carrier = this.indexOf(p);
  }
  edgeFrom(passer: Player): number {
    return this.flatChatEdge(passer);
  }
  endTheHalf(): void {
    this.endHalf();
  }
  /** One tick's watch of the set's specials without moving anyone (expirePlays, as expireCalls runs it). */
  watch(newSet = false): void {
    this.expirePlays(newSet);
  }
  give(p: Player): void {
    this.ball = { kind: 'held', by: this.indexOf(p) };
    this.phase = { kind: 'play' };
    p.catchTick = this.tick;
  }
}

const fired = (sim: LiveSim) => sim.tickEvents.find((e) => e.kind === 'special');

describe('Flat chat in the catalogue, the tray and the rule', () => {
  const ok: SpecialFacts = {
    live: true, attacking: true, fielded: true, fit: true, spentIn: null, called: false, playTaken: false,
    play: { from: 'ptb', tackle: 2, toLine: 70, touchM: 10, last: false, kickAway: false }, fromPostsM: 30,
    inRuck: false, locked: false, busy: false,
  };

  it('opens on Jets II, lasts the set, and has three lines or more in each pool', () => {
    const fc = SPECIALS_CATALOGUE.find((x) => x.id === 'flat-chat')!;
    expect(fc).toMatchObject({ trait: 'jets', minLevel: 2, way: 'attack', scope: 'set', name: 'Flat chat' });
    for (const pool of [fc.lines.card, fc.lines.cameOff, fc.lines.didnt]) expect(pool.length).toBeGreaterThanOrEqual(3);
    expect(specialLine(fc.lines.card, 'Nofoaluma', 0)).toBe('Find Nofoaluma. Then find a seat.');
    // Posts charge stays first in catalogue order: a sheet over the cap keeps its props at the same level.
    expect(SPECIALS_CATALOGUE[0]!.id).toBe('posts-charge');
  });

  it('is callable anywhere with the ball on tackles 1 to 4, and names the reason otherwise', () => {
    expect(specialRefusal('flat-chat', ok)).toBeNull();
    const cases: [Partial<SpecialFacts>, string][] = [
      [{ attacking: false }, 'not your ball'],
      [{ fielded: false }, 'not on the field'],
      [{ fit: false }, 'he’s down'],
      [{ spentIn: 1 }, '2nd half'],
      [{ playTaken: true }, 'one play a set'],
      [{ play: { ...ok.play, tackle: 5 } }, 'tackles 1–4'],
      [{ play: { ...ok.play, tackle: 6, last: true } }, 'last tackle'],
      [{ play: { ...ok.play, kickAway: true } }, 'the kick’s away'],
      [{ inRuck: true }, 'he’s in the ruck'],
      [{ locked: true }, 'he’s down'],
      [{ busy: true }, 'not yet'],
    ];
    for (const [f, why] of cases) expect(specialRefusal('flat-chat', { ...ok, ...f })).toBe(why);
    // Posts charge ignores Flat chat's facts.
    expect(specialRefusal('posts-charge', { ...ok, play: { ...ok.play, toLine: 8 }, fromPostsM: 2, inRuck: true })).toBeNull();
  });

  it('the rule calls it only with room: the overlap on his edge, or nobody goal-side within specials.flatChat.openM', () => {
    const chance = { id: 'flat-chat' as const, slot: WING, key: 'w', refusal: null };
    const not = { held: false, late: false };
    expect(pickAutoSpecial([{ ...chance, room: { overlap: false, openM: 5 } }], not)).toBeNull();
    expect(pickAutoSpecial([{ ...chance, room: { overlap: true, openM: 5 } }], not)).toMatchObject({ id: 'flat-chat' });
    expect(pickAutoSpecial([{ ...chance, room: { overlap: false, openM: SPECIALS.flatChat.openM } }], not)).toMatchObject({ id: 'flat-chat' });
    expect(pickAutoSpecial([chance], not)).toBeNull();
    expect(flatChatWanted({ overlap: false, openM: Infinity })).toBe(true);
    expect(SPECIALS.flatChat).toEqual({ drain: 0.5, edge: 2, carryM: 20, openM: 12, find: 1, rare: { broken: 0.8, contacts: 1 }, gold: { broken: 0.8, contacts: 9 } });
  });

  it('a Jets II winger has it on the tray; Jets I does not', () => {
    const sim = new FlatSim(jetsSheet('H'), jetsSheet('A', 1), 1);
    expect(sim.specialsOf('home')).toMatchObject([{ id: 'flat-chat', slot: WING, level: 2 }]);
    expect(sim.specialsOf('away')).toEqual([]);
  });
});

describe('Flat chat in the live sim', () => {
  const held = (side: Side): CallInput => ({ tick: 1, side, call: 'specials-held' });

  /** Home holds its specials; the coach calls Flat chat at a staged ruck on tackle 2. Returns the sim and the winger after it fired. */
  function called(opts: { defM?: number } = {}): { sim: FlatSim; wing: Player; calls: CallInput[] } {
    const calls: CallInput[] = [held('home')];
    const sim = new FlatSim(jetsSheet('H'), jetsSheet('A'), 3, { calls });
    sim.step();
    const wing = sim.stageRuck('home', opts);
    sim.holdRuck();
    wing.gas = { gas: 0, blown: true };
    sim.step();
    expect(fired(sim)).toBeUndefined();
    expect(sim.specialRefusalFor('home', 'flat-chat', WING)).toBeNull();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'flat-chat', slot: WING });
    sim.step();
    return { sim, wing, calls };
  }

  it('the coach calls it: at the play-the-ball his tank fills, a blown tank clears, the drain halves, and the card says Coach’s call', () => {
    const { sim, wing } = called();
    expect(sim.tickEvents.find((e) => e.kind === 'coach-call')).toMatchObject({ detail: 'special:flat-chat' });
    expect(fired(sim)).toMatchObject({ side: 'home', slot: WING, detail: 'flat-chat:coach' });
    expect(wing.gas).toEqual({ gas: wing.energy, blown: false });
    expect(wing.sprintDrain).toBe(SPECIALS.flatChat.drain);
    expect(sim.pendingSpecialOf('home')).toBeNull();
    expect(sim.specialRefusalFor('home', 'flat-chat', WING)).toBe('2nd half');
    // It took the set's play (rule 4).
    expect(sim.callRefusal('home', 'set-play', 'block-play')).not.toBeNull();
  });

  it('the next play prefers his edge by specials.flatChat.edge, read from his live y against the passer’s', () => {
    const { sim, wing } = called();
    const dh = sim.dh('home');
    expect(sim.edgeFrom(dh)).toBe(Math.sign(wing.body.pos.y - dh.body.pos.y));
    expect(sim.edgeFrom(wing)).toBe(0);
    // The other winger stands on the far side: the same role, so Shift's widening moves both alike.
    const far = sim.man('home', 1);
    far.body.pos = { x: wing.body.pos.x, y: 2 * dh.body.pos.y - wing.body.pos.y };
    const on = sim.prefer(dh);
    const plain = new FlatSim(jetsSheet('H'), jetsSheet('A'), 3);
    plain.step();
    plain.stageRuck('home');
    for (const p of plain.all()) p.body.pos = { ...sim.all()[plain.slotIndex(p)]!.body.pos };
    const off = plain.prefer(plain.dh('home'));
    const gain = (p: Player) => on.get(sim.slotIndex(p))! - off.get(sim.slotIndex(p))!;
    expect(gain(wing) - gain(far)).toBeCloseTo(SPECIALS.flatChat.edge, 6);
  });

  it('on its play the dummy-half finds him, wide as he is, with no dart roll (specials.flatChat.find)', () => {
    const { sim, wing } = called();
    sim.releaseRuck();
    sim.step();
    expect(sim.passTo()).toBe(sim.slotIndex(wing));
    expect(sim.tickEvents.find((e) => e.kind === 'dart')).toBeUndefined();
    // find 0 (the first version): only his edge, and he is past the usual 12 m window.
    restore = applyTuning({ 'specials.flatChat.find': 0 });
    const off = called();
    off.sim.releaseRuck();
    off.sim.step();
    expect(off.sim.passTo()).not.toBe(off.sim.slotIndex(off.wing));
  });

  it('called inside the dummy-half’s decision lead, the pass still finds him (the earlier choice is made again)', () => {
    const calls: CallInput[] = [held('home')];
    const sim = new FlatSim(jetsSheet('H'), jetsSheet('A'), 3, { calls });
    sim.step();
    const wing = sim.stageRuck('home');
    sim.intoLead();
    sim.step();
    expect(sim.decided()).toBeDefined();
    expect(sim.decided()!.flatChat).toBeUndefined();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'flat-chat', slot: WING });
    let to: number | null = null, went = false;
    for (let i = 0; i < LIVE.dhDecisionLeadTicks + 2 && to === null; i++) {
      sim.step();
      went ||= fired(sim) !== undefined;
      if (sim.tickEvents.some((e) => e.kind === 'dart')) break;
      to = sim.passTo();
    }
    expect(went).toBe(true);
    expect(to).toBe(sim.slotIndex(wing));
  });

  it('a pass to him that he can no longer take at the release (busy, or level with the ball) becomes a carry, never a second draw', () => {
    const { sim, wing } = called();
    sim.intoLead();
    sim.step();
    expect(sim.decided()?.flatChat).toBe(true);
    wing.busyUntil = sim.tick + 50;
    let dart = false;
    for (let i = 0; i < LIVE.dhDecisionLeadTicks + 2 && !dart; i++) {
      sim.step();
      dart = sim.tickEvents.some((e) => e.kind === 'dart');
      expect(sim.passTo()).toBeNull();
    }
    expect(dart).toBe(true);
  });

  it('the bust lift goes by his tier: Jets II on his first contact in the set, Jets III on every one, nobody else (Leon, 17 Dec)', () => {
    const { sim, wing } = called();
    expect(sim.liftFor(sim.dh('home'))).toBe(0);
    expect(sim.liftFor(wing)).toBe(SPECIALS.flatChat.rare.broken);
    expect(sim.liftFor(wing)).toBe(0);
    // Gold: every contact up to gold.contacts (2 here, to see it stop).
    restore = applyTuning({ 'specials.flatChat.gold.broken': 0.3, 'specials.flatChat.gold.contacts': 2 });
    const gold = called();
    gold.wing.traits = [{ id: 'jets', level: 3 }];
    expect(gold.sim.liftFor(gold.wing)).toBe(0.3);
    expect(gold.sim.liftFor(gold.wing)).toBe(0.3);
    expect(gold.sim.liftFor(gold.wing)).toBe(0);
  });

  it('its verdict always settles by the end of the set, and his drain goes back to 1', () => {
    const { sim, wing } = called();
    for (let i = 0; i < 6_000 && !sim.verdicts.some((v) => v.call === 'special'); i++) sim.step();
    const v = sim.verdicts.find((x) => x.call === 'special')!;
    expect(v).toMatchObject({ side: 'home', special: 'flat-chat' });
    expect(callResultText(v)).toMatch(/^Flat chat: (try!|gone(, \d+ m)?|no room|not run)$/);
    for (let i = 0; i < 6_000 && wing.sprintDrain !== 1; i++) sim.step();
    expect(wing.sprintDrain).toBe(1);
    expect(sim.callsMade.home).toBe(1);
  });

  it('came off: specials.flatChat.carryM on one carry of his, settled as that carry ends, with its metres', () => {
    const { sim, wing } = called();
    sim.give(wing);
    sim.watch();
    wing.body.pos = { x: wing.body.pos.x + (SPECIALS.flatChat.carryM + 2) * sim.controlDirection, y: wing.body.pos.y };
    sim.watch();
    expect(sim.verdicts.some((v) => v.call === 'special')).toBe(false);
    sim.give(sim.dh('home'));
    sim.watch();
    const v = sim.verdicts.find((x) => x.call === 'special')!;
    expect(v).toMatchObject({ paid: true, how: 'run', metres: SPECIALS.flatChat.carryM + 2 });
    expect(callResultText(v)).toBe(`Flat chat: gone, ${SPECIALS.flatChat.carryM + 2} m`);
    expect(sim.tickEvents.some((e) => e.kind === 'special-success' && e.detail === 'flat-chat')).toBe(true);
  });

  it('his carry counts from where he caught it, the metres he ran on the catch tick included', () => {
    const { sim, wing } = called();
    sim.watch();
    const caughtAt = wing.body.pos.x, d = sim.controlDirection;
    sim.give(wing);
    // The catch tick's own movement, before the watch sees him holding it.
    wing.body.pos = { x: caughtAt + 1 * d, y: wing.body.pos.y };
    sim.watch();
    wing.body.pos = { x: caughtAt + SPECIALS.flatChat.carryM * d, y: wing.body.pos.y };
    sim.watch();
    sim.give(sim.dh('home'));
    sim.watch();
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ paid: true, how: 'run', metres: SPECIALS.flatChat.carryM });
  });

  it('a short carry and the set ends: it didn’t come off, "no room"', () => {
    const { sim, wing } = called();
    sim.give(wing);
    sim.watch();
    wing.body.pos = { x: wing.body.pos.x + 8 * sim.controlDirection, y: wing.body.pos.y };
    sim.watch();
    sim.watch(true);
    const v = sim.verdicts.find((x) => x.call === 'special')!;
    expect(v).toMatchObject({ paid: false, how: 'held', metres: 8 });
    expect(callResultText(v)).toBe('Flat chat: no room');
  });

  it('half-time cutting into the set settles it too (never left hanging)', () => {
    const { sim, wing } = called();
    expect(sim.verdicts.some((v) => v.call === 'special')).toBe(false);
    sim.endTheHalf();
    expect(sim.verdicts.filter((v) => v.call === 'special')).toHaveLength(1);
    expect(wing.sprintDrain).toBe(1);
  });

  it('a side not held calls it by rule with open paddock, not with the line in his face', () => {
    const open = new FlatSim(jetsSheet('H'), jetsSheet('A'), 1);
    open.step();
    open.stageRuck('away', { defM: 30 });
    open.step();
    expect(open.tickEvents.find((e) => e.kind === 'special')).toMatchObject({ side: 'away', slot: WING, detail: 'flat-chat' });
    const shut = new FlatSim(jetsSheet('H'), jetsSheet('A'), 1);
    shut.step();
    const wing = shut.stageRuck('away', { defM: 4 });
    // The line square in his face and his support well back: no room, no overlap.
    for (const d of shut.all().filter((q) => q.side === 'home')) d.body.pos = { x: wing.body.pos.x + 3 * shut.controlDirection, y: wing.body.pos.y };
    for (const q of shut.all().filter((x) => x.side === 'away' && x !== wing && x !== shut.dh('away'))) q.body.pos = { x: q.body.pos.x - 30 * shut.controlDirection, y: q.body.pos.y };
    shut.step();
    expect(shut.tickEvents.find((e) => e.kind === 'special')).toBeUndefined();
    expect(shut.specialRefusalFor('away', 'flat-chat', WING)).toBeNull();
  });

  it('a held side’s winger waits for the coach early, and calls it himself late in the half', () => {
    const sim = new FlatSim(jetsSheet('H'), jetsSheet('A'), 1, { calls: [held('home')] });
    sim.step();
    sim.stageRuck('home', { defM: 30 });
    sim.step();
    expect(fired(sim)).toBeUndefined();
    sim.stageRuck('home', { defM: 30, late: true });
    sim.step();
    expect(fired(sim)).toMatchObject({ side: 'home', slot: WING, detail: 'flat-chat' });
  });

  it('not on the last tackle, and not for the man in the ruck', () => {
    const sim = new FlatSim(jetsSheet('H'), jetsSheet('A'), 1);
    sim.step();
    // Nines have five tackles: tackle 5 is the last.
    sim.stageRuck('away', { defM: 30, tackles: 4 });
    expect(sim.specialRefusalFor('away', 'flat-chat', WING)).toBe('last tackle');
    sim.step();
    expect(fired(sim)).toBeUndefined();
    const ruck = new FlatSim(jetsSheet('H'), jetsSheet('A'), 1);
    ruck.step();
    ruck.stageRuck('away', { defM: 30 });
    ruck.downInRuck(ruck.man('away', WING));
    expect(ruck.specialRefusalFor('away', 'flat-chat', WING)).toBe('he’s in the ruck');
  });

  it('same seed and same calls, Flat chat among them, give the same match; specials.on 0 runs none', () => {
    const home = jetsSheet('H', 3);
    const away = jetsSheet('A');
    const a = stream(home, away, 5);
    expect(a.some((e) => e.includes(':special:'))).toBe(true);
    expect(stream(home, away, 5)).toEqual(a);
    restore = applyTuning({ 'specials.on': 0 });
    expect(stream(home, away, 5).some((e) => e.includes(':special:'))).toBe(false);
  }, 30_000);
});

// ── The big one and Line him up (#1582) ─────────────────────────────────
const FIVE = 4;
const HOOK = 6;

/** A 60-rated sheet with no traits but `trait` at `level` on the man in shirt `slot`. */
function traitSheet(id: string, slot: number, trait: 'bigBoot' | 'pickpocket' | 'hitman', level: 1 | 2 | 3 = 2): TeamSheet {
  const sheet = sideSheet(id, { rating: 60 });
  for (const r of [...sheet.roster!, ...(sheet.bench ?? [])]) r.traits = [];
  sheet.roster![slot]!.traits = [{ id: trait, level }];
  return sheet;
}

/** Stages rucks and kicks for The big one and Line him up, with public reads of what they did. */
class BootSim extends LiveSim {
  /** A ruck in midfield, the dummy-half holding, `tackles` made; the five-eighth behind him and free. Keeps the set's play as it is. */
  stageRuck(side: Side, opts: { tackles?: number; toLineM?: number; late?: boolean } = {}): void {
    this.half = 1;
    this.clockTicks = opts.late ? Math.ceil((0.8 * this.length.halfMinutes * 60) / TICK_S) : 10;
    this.tick += LIVE.dhHoldTicks + 1;
    this.attacking = side;
    this.dir = this.dirOf(side);
    this.tackles = opts.tackles ?? 4;
    const toLine = opts.toLineM ?? 50;
    this.mark = { x: this.dir > 0 ? FIELD_LENGTH - toLine : toLine, y: MID_Y };
    const dummy = this.dummyHalf(side);
    dummy.body.pos = { x: this.mark.x - 1.5 * this.dir, y: this.mark.y };
    const five = this.at(side, FIVE);
    five.body.pos = { x: this.mark.x - 6 * this.dir, y: MID_Y - 6 };
    five.busyUntil = 0;
    five.lockUntil = 0;
    this.ball = { kind: 'held', by: this.indexOf(dummy) };
    this.phase = { kind: 'ruck', stage: 'dh', heldAt: this.tick + 1, t0: this.tick,
      carrier: this.indexOf(this.at(side, PROP)), tackler: this.indexOf(this.kicker(side === 'home' ? 'away' : 'home')),
      handover: false, down: 0, pace: null };
  }
  releaseRuck(): void {
    if (this.phase.kind === 'ruck') this.phase.heldAt = this.tick - LIVE.dhHoldTicks;
  }
  passTo(): number | null {
    return this.ball.kind === 'flight' && this.ball.via === 'pass' ? this.ball.receiver : null;
  }
  man(side: Side, slot: number): Player {
    return this.at(side, slot);
  }
  slotIndex(p: Player): number {
    return this.indexOf(p);
  }
  boot(h: Player): number {
    return this.bigOneBoot(h);
  }
  kicks(h: Player): boolean {
    return this.bigOneKicks(h);
  }
  /** He has the ball on the last, the kick struck from `x`; then it ends with `side` getting it at `at`. */
  kickAndEnd(p: Player, side: Side, at: { x: number; y: number }, touch = false): void {
    this.lastPlay = true;
    this.ball = { kind: 'held', by: this.indexOf(p) };
    this.bigOneStruck(p);
    this.bigOneKickEnded({ side: p.side, x: p.body.pos.x }, side, at, touch);
  }
  struck(p: Player): void {
    this.bigOneStruck(p);
  }
  dropOut(defender: Side): void {
    this.bigOneDropOut(defender);
  }
  xFromLine(side: Side, toLine: number): number {
    return this.dirOf(side) > 0 ? FIELD_LENGTH - toLine : toLine;
  }
  /** A tick on, with nothing moved. */
  later(): void {
    this.tick += 1;
  }
  watch(newSet = false, atBreak = false): void {
    this.expirePlays(newSet, atBreak);
  }
  /** Every Line him up firing by `side` so far. */
  lineUps(side: Side): SimEvent[] {
    return this.events.filter((e) => e.kind === 'special' && e.side === side && !!e.detail?.startsWith('line-him-up'));
  }
  /** A scrum, `side` to feed, after a knock-on by the other side. */
  scrum(side: Side): void {
    this.startScrum(side, { x: FIELD_LENGTH / 2, y: MID_Y }, 'knock-on');
  }
  /** He goes to the sin bin. */
  bin(p: Player): void {
    p.binUntilS = 0;
  }
  /** `side` has the ball in open play, `tackles` made: their set under way. */
  theirBall(side: Side, tackles: number): void {
    this.attacking = side;
    this.dir = this.dirOf(side);
    this.tackles = tackles;
    this.phase = { kind: 'play' };
    this.ball = { kind: 'held', by: this.indexOf(this.at(side, FIVE)) };
  }
  bonusFor(t: Player, square: boolean): number {
    return this.lineHimUpBonus(t, square);
  }
  hit(t: Player): void {
    this.lineHimUpHit(t);
  }
  reach(side: Side): string | null {
    return this.callRefusal(side, 'forty-twenty');
  }
  /** Late in half `half` (the last fifth), so a held side's rule may fire. */
  lateIn(half: number): void {
    this.half = half;
    this.clockTicks = Math.ceil((0.9 * this.length.halfMinutes * 60) / TICK_S);
  }
  /** The ball dead after the siren, as the sim runs it: the break (live/clock.ts), then the same tick's call bookkeeping. */
  ballDeadAtSiren(): void {
    this.endHalf();
    this.expireCalls();
  }
}

describe('The big one in the catalogue, the refusal and the rule', () => {
  const base: SpecialFacts = {
    live: true, attacking: true, fielded: true, fit: true, spentIn: null, called: false, playTaken: false,
    play: { from: 'ptb', tackle: 5, toLine: 50, touchM: 30, last: true, kickAway: false }, fromPostsM: 0, tacklesDone: 4,
  };

  it('opens on Big Boot II, is one play, and has three lines or more in each pool', () => {
    const def = SPECIALS_CATALOGUE.find((s) => s.id === 'big-one')!;
    expect(def).toMatchObject({ trait: 'bigBoot', minLevel: 2, way: 'attack', scope: 'play', name: 'The big one' });
    for (const pool of Object.values(def.lines)) expect(pool.length).toBeGreaterThanOrEqual(3);
  });

  it('is callable from tackle 4 until the kick is struck, and names the reason otherwise', () => {
    expect(specialRefusal('big-one', base)).toBeNull();
    expect(specialRefusal('big-one', { ...base, tacklesDone: 3 })).toBeNull();
    expect(specialRefusal('big-one', { ...base, tacklesDone: 2 })).toBe('from tackle 4');
    expect(specialRefusal('big-one', { ...base, play: { ...base.play, kickAway: true } })).toBe('the kick’s away');
    expect(specialRefusal('big-one', { ...base, passedBy: true })).toBe('the ball’s gone past him');
    expect(specialRefusal('big-one', { ...base, attacking: false })).toBe('not your ball');
  });

  it('the coach can’t call it inside specials.bigOne.ruleFromM of their line, and the tile says why (Leon, 18 Dec 2026)', () => {
    const at = (toLine: number): SpecialFacts => ({ ...base, play: { ...base.play, toLine } });
    expect(specialRefusal('big-one', at(SPECIALS.bigOne.ruleFromM))).toBeNull();
    expect(specialRefusal('big-one', at(SPECIALS.bigOne.ruleFromM - 0.5))).toBe('from 40 m out');
    expect(specialRefusal('big-one', at(15))).toBe('from 40 m out');
    // Earlier reasons still come first.
    expect(specialRefusal('big-one', { ...at(15), tacklesDone: 2 })).toBe('from tackle 4');
  });

  it('the rule boots it only from specials.bigOne.ruleFromM out', () => {
    const chance = (toLineM: number) => ({ id: 'big-one' as const, slot: FIVE, key: 'k', refusal: null, toLineM });
    expect(pickAutoSpecial([chance(SPECIALS.bigOne.ruleFromM)], { held: false, late: false })).not.toBeNull();
    expect(pickAutoSpecial([chance(SPECIALS.bigOne.ruleFromM - 1)], { held: false, late: false })).toBeNull();
  });

  it('his Big Boot counts `times` over in bootMult; once is today’s', () => {
    const t = [{ id: 'bigBoot' as const, level: 2 as const }];
    expect(bootMult(t)).toEqual(bootMult(t, 1));
    expect(bootMult(t, 2).dist).toBeCloseTo(1 + 0.1 * 1.6 * 2, 10);
    expect(bootMult(t, 2).acc).toBeCloseTo(1 - 0.15 * 1.6 * 2, 10);
    expect(bootMult([], 2)).toEqual({ dist: 1, acc: 1 });
  });
});

describe('The big one in the live sim', () => {
  const held = (side: Side): CallInput => ({ tick: 1, side, call: 'specials-held' });

  /** Home holds its specials; its five-eighth has Big Boot `level`; the coach calls The big one at the last ruck. */
  function called(level: 2 | 3 = 2, toLineM = 50): { sim: BootSim; five: Player; calls: CallInput[] } {
    const calls: CallInput[] = [held('home')];
    const sim = new BootSim(traitSheet('H', FIVE, 'bigBoot', level), traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
    sim.step();
    sim.stageRuck('home', { toLineM });
    // One tick for the staged set to become the sim's own (its new-set read), then the call.
    sim.step();
    expect(fired(sim)).toBeUndefined();
    expect(sim.specialRefusalFor('home', 'big-one', FIVE)).toBeNull();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'big-one', slot: FIVE });
    sim.step();
    return { sim, five: sim.man('home', FIVE), calls };
  }

  it('inside 40 m the tray greys it with “from 40 m out” and the coach’s call is refused; from 40 m it can be called', () => {
    // The staged dummy-half holds the ball about 1.5 m behind the mark, so the ball is that much further out.
    for (const [toLineM, refused] of [[25, true], [35, true], [40, false], [55, false]] as const) {
      const calls: CallInput[] = [held('home')];
      const sim = new BootSim(traitSheet('H', FIVE, 'bigBoot', 2), traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
      sim.step();
      sim.stageRuck('home', { toLineM });
      sim.step();
      const tile = sim.specialsOf('home').find((x) => x.id === 'big-one')!;
      expect(tile.why, `${toLineM} m`).toBe(refused ? 'from 40 m out' : null);
      expect(sim.specialRefusalFor('home', 'big-one', FIVE), `${toLineM} m`).toBe(refused ? 'from 40 m out' : null);
      calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'big-one', slot: FIVE });
      sim.step();
      const made = sim.pendingSpecialOf('home')?.id === 'big-one' || fired(sim) !== undefined;
      expect(made, `${toLineM} m called`).toBe(!refused);
    }
  });

  it('called from 40 m or more, then inside 40 m at the last play-the-ball: the call is dropped and handed back, unspent (Leon, 18 Dec 2026)', () => {
    const calls: CallInput[] = [held('home')];
    const sim = new BootSim(traitSheet('H', FIVE, 'bigBoot', 2), traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
    sim.step();
    sim.stageRuck('home', { tackles: 3, toLineM: 50 });
    sim.step();
    expect(sim.specialRefusalFor('home', 'big-one', FIVE)).toBeNull();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'big-one', slot: FIVE });
    sim.step();
    expect(sim.pendingSpecialOf('home')).toEqual({ id: 'big-one', slot: FIVE });
    // The side gains ground: the last play-the-ball is inside 40 m.
    sim.stageRuck('home', { tackles: 4, toLineM: 25 });
    for (let i = 0; i < 6 && sim.pendingSpecialOf('home'); i++) sim.step();
    expect(fired(sim)).toBeUndefined();
    expect(sim.pendingSpecialOf('home')).toBeNull();
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ side: 'home', special: 'big-one', paid: false, how: 'lapsed' });
    // Handed back: not spent. The set's play stays taken, so next set, outside 40 m in the same half, it can be called again.
    sim.stageRuck('away', { tackles: 1 });
    sim.step();
    sim.stageRuck('home', { tackles: 3, toLineM: 50 });
    sim.step();
    expect(sim.specialRefusalFor('home', 'big-one', FIVE)).toBeNull();
  });

  it('the coach calls it at the last ruck: the card says Coach’s call, the set’s play is taken, and he is spent', () => {
    const { sim } = called();
    expect(sim.tickEvents.find((e) => e.kind === 'coach-call')).toMatchObject({ detail: 'special:big-one' });
    expect(fired(sim)).toMatchObject({ side: 'home', slot: FIVE, detail: 'big-one:coach' });
    expect(sim.specialRefusalFor('home', 'big-one', FIVE)).toBe('2nd half');
    expect(sim.callRefusal('home', 'set-play', 'block-play')).not.toBeNull();
  });

  it('the last-tackle pass finds him, not the halfback, with no dart roll', () => {
    const { sim, five } = called();
    sim.releaseRuck();
    sim.step();
    expect(sim.passTo()).toBe(sim.slotIndex(five));
  });

  it('his kick on the last: Big Boot counts specials.bigOne.rare.boot × at II and .gold.boot × at III, once', () => {
    for (const level of [2, 3] as const) {
      const { sim, five } = called(level);
      sim.kickAndEnd(five, 'away', { x: five.body.pos.x, y: MID_Y });
      // Struck: the next kick is his own again.
      expect(sim.kicks(five)).toBe(false);
      expect(sim.boot(five)).toBe(1);
    }
    const { sim, five } = called(3);
    (sim as unknown as { lastPlay: boolean }).lastPlay = true;
    expect(sim.kicks(five)).toBe(true);
    expect(sim.boot(five)).toBe(SPECIALS.bigOne.gold.boot);
  });

  it('a 40/20 call reaches from deeper with it: the reach refusal reads his doubled boot', () => {
    // Just beyond the plain reach of a no-trait halfback; inside it with The big one's doubled Big Boot II.
    const { sim } = called(2, 70);
    const off = new BootSim(traitSheet('H', FIVE, 'bigBoot'), traitSheet('A', FIVE, 'bigBoot'), 3, {});
    off.step();
    off.stageRuck('home', { toLineM: 70 });
    expect(off.reach('home')).toBe('out of reach of their 20');
    expect(sim.reach('home')).toBeNull();
  });

  it('came off: touch inside their 20, 45 m gained, a drop-out or regathered; else not, with its metres', () => {
    const cases: [string, (sim: BootSim, five: Player) => void, boolean, string][] = [
      ['touch', (sim, p) => sim.kickAndEnd(p, 'away', { x: sim.xFromLine('home', 15), y: 0 }, true), true, 'The big one: touch in their 20'],
      ['gain', (sim, p) => sim.kickAndEnd(p, 'away', { x: p.body.pos.x + 50 * sim.controlDirection, y: MID_Y }), true, 'The big one: +50m'],
      ['short', (sim, p) => sim.kickAndEnd(p, 'away', { x: p.body.pos.x + 30 * sim.controlDirection, y: MID_Y }), false, 'The big one: 30 m, their ball'],
      ['ours', (sim, p) => sim.kickAndEnd(p, 'home', { x: p.body.pos.x + 20 * sim.controlDirection, y: MID_Y }), true, 'The big one: regathered'],
      ['drop-out', (sim, p) => { sim.kickAndEnd(p, 'away', { x: p.body.pos.x, y: MID_Y }); }, false, ''],
    ];
    for (const [name, act, paid, text] of cases) {
      const { sim, five } = called();
      if (name === 'drop-out') {
        (sim as unknown as { lastPlay: boolean }).lastPlay = true;
        sim.struck(five);
        sim.dropOut('away');
        const v = sim.verdicts.find((x) => x.call === 'special')!;
        expect(v).toMatchObject({ paid: true, how: 'drop-out' });
        expect(callResultText(v)).toBe('The big one: won a drop-out');
        continue;
      }
      act(sim, five);
      const v = sim.verdicts.find((x) => x.call === 'special')!;
      expect(v, name).toMatchObject({ side: 'home', special: 'big-one', paid });
      expect(callResultText(v), name).toBe(text);
      expect(sim.tickEvents.some((e) => e.kind === 'special-success' && e.detail === 'big-one'), name).toBe(paid);
    }
  });

  it('a kick that was never his (the set ends first) is "no kick"; the new set the kick itself makes is not its end', () => {
    const { sim, five } = called();
    sim.watch(true);
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ paid: false, how: 'no-kick' });
    const again = called();
    (again.sim as unknown as { lastPlay: boolean }).lastPlay = true;
    again.sim.struck(again.five);
    again.sim.watch(true);
    expect(again.sim.verdicts.some((x) => x.call === 'special')).toBe(false);
    expect(five).toBeDefined();
  });

  it('the rule boots it at the last ruck from ruleFromM out for a side not held, not closer in', () => {
    const sim = new BootSim(traitSheet('H', FIVE, 'bigBoot'), traitSheet('A', FIVE, 'bigBoot'), 3, {});
    sim.step();
    sim.stageRuck('home', { toLineM: SPECIALS.bigOne.ruleFromM - 5 });
    sim.step();
    expect(fired(sim)).toBeUndefined();
    sim.stageRuck('home', { toLineM: SPECIALS.bigOne.ruleFromM + 5 });
    sim.step();
    expect(fired(sim)).toMatchObject({ side: 'home', slot: FIVE, detail: 'big-one' });
  });
});

describe('Line him up in the catalogue and the refusal', () => {
  it('says “called” on the man whose run is live, and “one at a time” on another Hitman (#1661)', () => {
    const ok: SpecialFacts = {
      live: true, attacking: false, fielded: true, fit: true, spentIn: null, called: false, playTaken: false,
      play: { from: 'ptb', tackle: 2, toLine: 50, touchM: 34, last: false, kickAway: false }, fromPostsM: 2,
    };
    expect(specialRefusal('line-him-up', ok)).toBeNull();
    // Spent as it fires, but still running.
    expect(specialRefusal('line-him-up', { ...ok, called: true, spentIn: 1 })).toBe('called');
    expect(specialRefusal('line-him-up', { ...ok, mateCalled: true })).toBe('one at a time');
    // One who has had his own this half hears that first.
    expect(specialRefusal('line-him-up', { ...ok, mateCalled: true, spentIn: 1 })).toBe('2nd half');
  });

  it('opens on Hitman II, defends to the end of the half, and has three lines or more in each pool', () => {
    const def = SPECIALS_CATALOGUE.find((s) => s.id === 'line-him-up')!;
    expect(def).toMatchObject({ trait: 'hitman', minLevel: 2, way: 'defence', scope: 'half', name: 'Line him up' });
    for (const pool of Object.values(def.lines)) expect(pool.length).toBeGreaterThanOrEqual(3);
  });

  it('the Hitman III knob lifts as much as Hitman II’s (Leon, 19 Dec 2026)', () => {
    expect(SPECIALS.lineHimUp.rare.hit).toBe(2);
    expect(SPECIALS.lineHimUp.gold.hit).toBe(SPECIALS.lineHimUp.rare.hit);
  });
});

describe('Line him up in the live sim', () => {
  const held = (side: Side): CallInput => ({ tick: 1, side, call: 'specials-held' });

  /** Away has the ball mid-set; home (holding its specials) has Hitman `level` on the hooker. */
  function defending(level: 2 | 3 = 2, calls: CallInput[] = [held('home')]): { sim: BootSim; hook: Player; calls: CallInput[] } {
    const sim = new BootSim(traitSheet('H', HOOK, 'hitman', level), traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
    sim.step();
    sim.theirBall('away', 2);
    return { sim, hook: sim.man('home', HOOK), calls };
  }

  /** The extra big-hit chance he gets from Line him up: his Hitman bonus × (`hit` − 1), by tier. */
  const extra = (level: 2 | 3): number => TRAIT_PTS.hitman * traitBoost([{ id: 'hitman', level }], 'hitman')
    * ((level === 3 ? SPECIALS.lineHimUp.gold : SPECIALS.lineHimUp.rare).hit - 1);

  it('is refused with the ball, and called while defending it waits for their next set', () => {
    const { sim, hook, calls } = defending();
    sim.theirBall('home', 1);
    expect(sim.specialRefusalFor('home', 'line-him-up', HOOK)).toBe('not while you have the ball');
    sim.theirBall('away', 2);
    expect(sim.specialRefusalFor('home', 'line-him-up', HOOK)).toBeNull();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    expect(sim.pendingSpecialOf('home')).toEqual({ id: 'line-him-up', slot: HOOK });
    expect(sim.specialsOf('home').find((t) => t.id === 'line-him-up')).toMatchObject({ pending: true, why: 'called' });
    expect(fired(sim)).toBeUndefined();
    // Their next set starts: it fires, with the card.
    sim.theirBall('away', 0);
    sim.watch(true);
    expect(sim.tickEvents.find((e) => e.kind === 'special')).toMatchObject({ side: 'home', slot: HOOK, detail: 'line-him-up:coach' });
    // Live: his tile still says called. Once it has come off, he has had his one for the half.
    expect(sim.specialRefusalFor('home', 'line-him-up', HOOK)).toBe('called');
    expect(sim.bonusFor(hook, true)).toBeCloseTo(extra(2), 10);
    sim.hit(hook);
    expect(sim.specialRefusalFor('home', 'line-him-up', HOOK)).toBe('2nd half');
  });

  it('called before their set has a tackle, it fires at once', () => {
    const { sim, calls } = defending();
    sim.theirBall('away', 0);
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    expect(fired(sim)).toMatchObject({ detail: 'line-him-up:coach' });
  });

  it('only his own square tackles get the lift, by tier; a big hit of his comes off, and the lift stops with it', () => {
    for (const level of [2, 3] as const) {
      const { sim, hook, calls } = defending(level);
      sim.theirBall('away', 0);
      calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
      sim.step();
      expect(sim.bonusFor(hook, true)).toBeCloseTo(extra(level), 10);
      // Not a square tackle: Hitman gives nothing there, and neither does Line him up.
      expect(sim.bonusFor(hook, false)).toBe(0);
      // Another defender's tackle gets nothing.
      expect(sim.bonusFor(sim.man('home', PROP), true)).toBe(0);
      // Their big hit is not his.
      sim.hit(sim.man('away', FIVE));
      expect(sim.tickEvents.some((e) => e.kind === 'special-success')).toBe(false);
      sim.hit(hook);
      const v = sim.verdicts.find((x) => x.call === 'special')!;
      expect(v).toMatchObject({ side: 'home', special: 'line-him-up', paid: true, how: 'big-hit' });
      expect(callResultText(v)).toBe('Line him up: big hit!');
      expect(sim.tickEvents.some((e) => e.kind === 'special-success' && e.detail === 'line-him-up')).toBe(true);
      // Settled: no more lift.
      expect(sim.bonusFor(hook, true)).toBe(0);
    }
  });

  it('runs on past the end of their set, and ends at the break with “no big hit” if he never landed one', () => {
    const { sim, hook, calls } = defending();
    sim.theirBall('away', 0);
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    for (const t of [1, 2]) {
      sim.theirBall('away', 3);
      sim.later();
      sim.watch(true);
      expect(sim.bonusFor(hook, true), `set ${t}`).toBeCloseTo(extra(2), 10);
    }
    expect(sim.verdicts.find((x) => x.call === 'special')).toBeUndefined();
    sim.watch(true, true);
    const v = sim.verdicts.find((x) => x.call === 'special')!;
    expect(v).toMatchObject({ paid: false, how: 'no-big-hit' });
    expect(callResultText(v)).toBe('Line him up: no big hit');
    expect(sim.bonusFor(hook, true)).toBe(0);
  });

  it('nothing fires or arms at the siren: half-time through the real break then the same tick’s calls, and full time', () => {
    for (const half of [1, 2]) {
      // Held, and late in the half, so the rule would fire at any other new set of theirs.
      const { sim } = defending();
      sim.lateIn(half);
      sim.step();
      sim.theirBall('away', 2);
      const before = sim.tickEvents.length;
      sim.ballDeadAtSiren();
      expect(sim.tickEvents.slice(before).some((e) => e.kind === 'special'), `half ${half}`).toBe(false);
      expect(sim.pendingSpecialOf('home'), `half ${half}`).toBeNull();
      expect(sim.bonusFor(sim.man('home', HOOK), true), `half ${half}`).toBe(0);
    }
  });

  it('a running one ends at the real siren and the rule does not fire another over the break', () => {
    const { sim, calls } = defending();
    sim.lateIn(1);
    sim.theirBall('away', 0);
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    expect(fired(sim)).toMatchObject({ detail: 'line-him-up:coach' });
    sim.theirBall('away', 2);
    const before = sim.tickEvents.length;
    sim.ballDeadAtSiren();
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ paid: false, how: 'no-big-hit' });
    expect(sim.tickEvents.slice(before).some((e) => e.kind === 'special')).toBe(false);
  });

  it('once his run has settled, a second Hitman on the sheet can be called, and the rule can fire him', () => {
    for (const byCoach of [true, false]) {
      const sheet = traitSheet('H', HOOK, 'hitman', 2);
      sheet.roster![PROP]!.traits = [{ id: 'hitman', level: 2 }];
      const calls: CallInput[] = byCoach ? [held('home')] : [];
      const sim = new BootSim(sheet, traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
      sim.step();
      sim.theirBall('away', 0);
      if (byCoach) {
        calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
        sim.step();
      } else {
        // Not held: the rule fires one as their set starts.
        sim.later();
        sim.watch(true);
      }
      const first = sim.tickEvents.filter((e) => e.kind === 'special' && e.side === 'home');
      expect(first.length, `by coach ${byCoach}`).toBe(1);
      const firstMan = sim.man('home', first[0]!.slot!);
      const secondSlot = first[0]!.slot === HOOK ? PROP : HOOK;
      // While his run is live, the other Hitman can't be called (one live run a side, #1661).
      const why = (slot: number) => sim.specialsOf('home').find((t) => t.slot === slot)!.why;
      expect(why(first[0]!.slot!)).toBe('called');
      expect(why(secondSlot)).toBe('one at a time');
      expect(sim.specialRefusalFor('home', 'line-him-up', secondSlot)).toBe('one at a time');
      sim.hit(firstMan);
      expect(sim.bonusFor(firstMan, true)).toBe(0);
      sim.theirBall('away', 2);
      if (byCoach) {
        expect(sim.specialRefusalFor('home', 'line-him-up', secondSlot)).toBeNull();
        calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: secondSlot });
        sim.step();
        expect(sim.pendingSpecialOf('home')).toEqual({ id: 'line-him-up', slot: secondSlot });
        // Called and waiting for their set: it reads the same way round.
        expect(why(secondSlot)).toBe('called');
        expect(why(first[0]!.slot!)).toBe('2nd half');
      }
      // Their next set: the second one fires (the coach's waiting call, or the rule).
      sim.theirBall('away', 0);
      sim.later();
      sim.watch(true);
      expect(sim.tickEvents.filter((e) => e.kind === 'special' && e.side === 'home').slice(-1)[0], `by coach ${byCoach}`)
        .toMatchObject({ slot: secondSlot, detail: byCoach ? 'line-him-up:coach' : 'line-him-up' });
      expect(sim.bonusFor(sim.man('home', secondSlot), true)).toBeCloseTo(extra(2), 10);
    }
  });

  const fires = (s: BootSim, side: Side) => s.lineUps(side).length;

  it('a scrum checks it once the feeding side has the ball: the side now defending fires it, the feeding side does not', () => {
    // The side with the ball knocks on, so the scrum goes to the other side and the ball changes hands.
    // Home knocks on, so away feeds: home now defends, and its waiting call fires.
    const calls: CallInput[] = [held('home')];
    const sim = new BootSim(traitSheet('H', HOOK, 'hitman', 2), traitSheet('A', FIVE, 'bigBoot'), 3, { calls });
    sim.step();
    sim.theirBall('away', 2);
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    sim.theirBall('home', 2);
    expect(sim.pendingSpecialOf('home')).toEqual({ id: 'line-him-up', slot: HOOK });
    const homeBefore = fires(sim, 'home');
    sim.scrum('away');
    expect(fires(sim, 'home')).toBe(homeBefore + 1);
    expect(sim.lineUps('home').slice(-1)[0]).toMatchObject({ slot: HOOK, detail: 'line-him-up:coach' });

    // Away knocks on, so home feeds: away now defends. Away's Hitman hooker has Line him up by rule.
    const away = new BootSim(traitSheet('H', FIVE, 'bigBoot'), traitSheet('A', HOOK, 'hitman', 2), 3);
    away.step();
    away.theirBall('away', 2);
    const awayBefore = fires(away, 'away');
    away.scrum('home');
    expect(fires(away, 'away')).toBe(awayBefore + 1);
    expect(away.lineUps('away').slice(-1)[0]).toMatchObject({ slot: HOOK, detail: 'line-him-up' });

    // Home knocks on, so away feeds: home's own Hitman, now attacking, does not fire it.
    const feed = new BootSim(traitSheet('H', HOOK, 'hitman', 2), traitSheet('A', FIVE, 'bigBoot'), 3);
    feed.step();
    feed.theirBall('home', 2);
    const feedBefore = fires(feed, 'home');
    feed.scrum('away');
    expect(fires(feed, 'home')).toBe(feedBefore);
  });

  it('ends when he leaves the field (the sin bin), with “no big hit” if he never landed one', () => {
    const { sim, hook, calls } = defending();
    sim.theirBall('away', 0);
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    expect(sim.bonusFor(hook, true)).toBeCloseTo(extra(2), 10);
    sim.bin(hook);
    sim.later();
    sim.watch();
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ side: 'home', paid: false, how: 'no-big-hit' });
    hook.binUntilS = -1;
    expect(sim.bonusFor(hook, true)).toBe(0);
  });

  it('a call still waiting lapses at the break, unspent', () => {
    const { sim, calls } = defending();
    calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: 'line-him-up', slot: HOOK });
    sim.step();
    sim.watch(true, true);
    expect(sim.verdicts.find((x) => x.call === 'special')).toMatchObject({ paid: false, how: 'lapsed' });
    expect(sim.pendingSpecialOf('home')).toBeNull();
  });
});

describe('The big one and Line him up, whole matches', () => {
  /** Both sides: a Big Boot `level` five-eighth and a Hitman `level` hooker. */
  function both(id: string, level: 2 | 3): TeamSheet {
    const sheet = traitSheet(id, FIVE, 'bigBoot', level);
    sheet.roster![HOOK]!.traits = [{ id: 'hitman', level }];
    return sheet;
  }

  it('same seed, same match; both fire by rule; specials.on 0 runs neither', () => {
    for (const seed of [5, 6]) {
      const a = stream(both('H', 2), both('A', 3), seed);
      expect(a.some((e) => e.endsWith(':special:home:big-one') || e.endsWith(':special:away:big-one'))).toBe(true);
      expect(a.some((e) => e.includes(':special:') && e.includes('line-him-up'))).toBe(true);
      expect(stream(both('H', 2), both('A', 3), seed)).toEqual(a);
    }
    restore = applyTuning({ 'specials.on': 0 });
    expect(stream(both('H', 2), both('A', 3), 5).some((e) => e.includes(':special:'))).toBe(false);
  }, 30_000);

  it('a called big one keeps the side’s kick for the last, as a called Grubber does: no early kick or chip while it waits', () => {
    let waited = 0;
    let fired = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const calls: CallInput[] = [{ tick: 1, side: 'home', call: 'specials-held' }];
      const sim = new LiveSim(traitSheet('H', FIVE, 'bigBoot', 2), traitSheet('A', FIVE, 'bigBoot', 1), seed, { calls });
      while (!sim.finished && sim.tick < 40000) {
        const t = sim.specialsOf('home').find((x) => x.id === 'big-one' && x.why === null);
        if (t) calls.push({ tick: sim.tick + 1, side: 'home', call: 'special', special: t.id, slot: t.slot });
        // Waiting before the last tackle (on the last, a man not ready to take it leaves the kick to the usual kicker).
        const waiting = sim.pendingSpecialOf('home')?.id === 'big-one' && sim.tackleCount < 4;
        sim.step();
        for (const e of sim.tickEvents) {
          if (e.kind === 'special' && e.side === 'home') fired++;
          if (waiting && e.kind === 'kick' && e.side === 'home') expect(`${seed}:${e.tick}:${e.detail}`).toBe('no kick');
        }
        if (waiting && sim.tackleCount === 3) waited++;
      }
    }
    expect(fired).toBeGreaterThan(0);
    expect(waited).toBeGreaterThan(0);
  }, 60_000);

  it('Big Boot and Hitman at level I open no special: the match is the one specials.on 0 plays', () => {
    const one = (id: string) => {
      const sheet = traitSheet(id, FIVE, 'bigBoot', 1);
      sheet.roster![HOOK]!.traits = [{ id: 'hitman', level: 1 }];
      return sheet;
    };
    const on = stream(one('H'), one('A'), 7);
    restore = applyTuning({ 'specials.on': 0 });
    expect(stream(one('H'), one('A'), 7)).toEqual(on);
  });
});
