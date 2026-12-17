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
import { SPECIALS, flatChatWanted, lateInHalf, pickAutoSpecial, sheetSpecials, specialRefusal, type SpecialFacts } from '../../../src/match/league/specials';
import { type Player } from '../../../src/match/league/live/types';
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
  });
});
