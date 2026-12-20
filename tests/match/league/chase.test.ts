// Chasing late (#651, the chasing half): a side behind in the back end of the
// second half throws it about. The level from the margin, the clock and the
// field; the leans it puts on existing decisions; that a match nobody chases
// is the match as before; and that the coach's own call still wins.
import { describe, expect, it } from 'vitest';
import { LiveSim } from '../../../src/match/league/live';
import { CHASE, chaseLastWeights, chaseLevel, goalWontDo, type ChaseRead } from '../../../src/match/league/chase';
import { choosePenalty, PENALTY } from '../../../src/match/league/penalties';
import { chooseKick } from '../../../src/match/league/tactics';
import { applyTuning, listKnobs } from '../../../src/match/league/tuning';
import { labSheet, DEFAULT_HOME, DEFAULT_AWAY } from '../../../src/match/lab/sheets';
import { popupFor } from '../../../src/match/view/popups';
import { Commentator } from '../../../src/match/view/commentary';
import { TICK_S } from '../../../src/match/core/engine';

const read = (over: Partial<ChaseRead> = {}): ChaseRead => ({ margin: -2, finalHalf: true, golden: false, leftS: 70, toLine: 40, fieldM: 80, ...over });

describe('chase: the level', () => {
  it('is on by default (engine revision 30)', () => {
    expect(CHASE.on).toBe(1);
  });

  it('is nothing in the first half, level, in front, in golden point, or before the window', () => {
    expect(chaseLevel(read())).toBeGreaterThan(0);
    expect(chaseLevel(read({ finalHalf: false }))).toBe(0);
    expect(chaseLevel(read({ margin: 0 }))).toBe(0);
    expect(chaseLevel(read({ margin: 4 }))).toBe(0);
    expect(chaseLevel(read({ golden: true }))).toBe(0);
    expect(chaseLevel(read({ leftS: CHASE.windowS + 1 }))).toBe(0);
    expect(chaseLevel(read({ leftS: CHASE.windowS }))).toBeGreaterThan(0);
  });
  it('scales with the scores needed against the time left: 10 behind with 40 s is wilder than 2 behind with 70 s', () => {
    const mild = chaseLevel(read({ margin: -2, leftS: 70 }));
    const wild = chaseLevel(read({ margin: -10, leftS: 40 }));
    expect(mild).toBeCloseTo(CHASE.scoreS / 70);
    expect(wild).toBe(1);
    expect(wild).toBeGreaterThan(mild);
    // One score is one score: 2 or 6 behind needs the same; 7 needs two.
    expect(chaseLevel(read({ margin: -6 }))).toBeCloseTo(mild);
    expect(chaseLevel(read({ margin: -7 }))).toBeCloseTo(2 * mild);
    // Less time, more chase; after the siren it is everything.
    expect(chaseLevel(read({ leftS: 35 }))).toBeGreaterThan(mild);
    expect(chaseLevel(read({ leftS: 0 }))).toBe(1);
  });
  it('is harder from deep, nothing extra from halfway on, on any length of field', () => {
    for (const fieldM of [60, 80, 100]) {
      const half = chaseLevel(read({ leftS: 85, fieldM, toLine: fieldM / 2 }));
      expect(chaseLevel(read({ leftS: 85, fieldM, toLine: 10 }))).toBeCloseTo(half);
      expect(chaseLevel(read({ leftS: 85, fieldM, toLine: fieldM * 0.75 }))).toBeCloseTo(half * (1 + CHASE.deepLean / 2));
      expect(chaseLevel(read({ leftS: 85, fieldM, toLine: fieldM }))).toBeCloseTo(half * (1 + CHASE.deepLean));
    }
  });
  it('off (chase.on 0) is nobody chasing', () => {
    const restore = applyTuning({ 'chase.on': 0 });
    try {
      expect(chaseLevel(read({ margin: -10, leftS: 5 }))).toBe(0);
    } finally {
      restore();
    }
  });
  it('is a set of knobs by name', () => {
    const names = listKnobs().map((k) => k.path);
    for (const k of Object.keys(CHASE)) expect(names).toContain(`chase.${k}`);
  });
});

describe('chase: the leans', () => {
  it('keeps the ball more on the last, and the kick is never long', () => {
    const w = { kick: 1, run: 0.05, pass: 0.06 };
    const leaned = chaseLastWeights(w, 1);
    expect(leaned.kick).toBe(1);
    expect(leaned.run).toBeCloseTo(0.05 * (1 + CHASE.lastKeep));
    expect(leaned.pass).toBeCloseTo(0.06 * (1 + CHASE.lastKeep));
    expect(chaseLastWeights(w, 0)).toEqual(w);
    // From deep a kick is a bomb or a chip, at any roll; with no chip bonus the old kick is unchanged.
    for (const roll of [0, 0.2, 0.5, 0.8, 0.999]) {
      expect(chooseKick(80, roll, { long: 0 }, 0, 0, CHASE.lastChip)).not.toBe('long');
      expect(chooseKick(80, roll, {}, 0, 0, 0)).toBe(chooseKick(80, roll));
    }
    expect(chooseKick(80, 0.999, { long: 0 }, 0, 0, CHASE.lastChip)).toBe('chip');
  });
  it('taps instead of a penalty goal that would still leave it behind; a goal that levels or wins is still taken', () => {
    const pen = { shotChance: 0.9, toLine: 30, matchLeftS: 40, halfLeftS: 40, siren: false };
    expect(choosePenalty({ ...pen, margin: -4 })).toBe('goal');
    expect(choosePenalty({ ...pen, margin: -4, chasing: true })).toBe('tap');
    expect(choosePenalty({ ...pen, margin: -PENALTY.goalPoints, chasing: true })).toBe('goal');
    expect(goalWontDo(-3, PENALTY.goalPoints)).toBe(true);
    expect(goalWontDo(-2, PENALTY.goalPoints)).toBe(false);
  });
  it('is said once, in the commentary and over the half, naming the side', () => {
    const e = { tick: 1, kind: 'chase', text: 'Reapers are 6 behind and chasing it', side: 'home' as const, slot: 5, player: 'Sam Kicker', detail: '6' };
    expect(popupFor(e)?.word).toBe('CHASING!');
    const c = new Commentator(1, { home: 'Reapers', away: 'Wolves' });
    expect(c.line(e, { home: 4, away: 10 })).toContain('Reapers');
  });
});

// ── In the sim ──────────────────────────────────────────────────────────────
type Sim = LiveSim & {
  rng: { next: () => number };
  points: Record<'home' | 'away', number>;
  half: number;
  clockTicks: number;
  attacking: 'home' | 'away';
  callState: Record<'home' | 'away', { attack: string | null }>;
  chaseOf(side: 'home' | 'away', toLine: number): number;
  atkPlan(h: unknown): { pass: number; offload: number; width: number };
  holder(): unknown;
  at(side: 'home' | 'away', slot: number): unknown;
};

const home = labSheet(DEFAULT_HOME, 'gen');
const away = labSheet(DEFAULT_AWAY, 'gen');

/** A whole match: its events, points and rolls, and the chase moments said. */
function play(seed: number): { events: number; home: number; away: number; draws: number; chases: number } {
  const sim = new LiveSim(home, away, seed) as Sim;
  const next = sim.rng.next.bind(sim.rng);
  let draws = 0;
  sim.rng.next = () => { draws++; return next(); };
  let events = 0;
  let chases = 0;
  while (!sim.finished) {
    sim.step();
    events += sim.tickEvents.length;
    chases += sim.tickEvents.filter((e) => e.kind === 'chase').length;
  }
  return { events, home: sim.points.home, away: sim.points.away, draws, chases };
}

/** Put a sim into the second half with `leftS` seconds to go and the score as given. */
function late(sim: Sim, score: { home: number; away: number }, leftS: number): void {
  sim.points.home = score.home;
  sim.points.away = score.away;
  sim.half = 2;
  const length = (sim as unknown as { length: { halfMinutes: number } }).length;
  sim.clockTicks = Math.round((length.halfMinutes * 60 - leftS) / TICK_S);
}

describe('chase: in the sim', () => {
  it('a match in which nobody chases draws no new roll: the same events, points and rolls as off', () => {
    const off = applyTuning({ 'chase.on': 0 });
    let before: ReturnType<typeof play>[];
    try {
      before = [1, 11].map(play);
    } finally {
      off();
    }
    // A window of nothing: the chase is on but nobody is ever in it.
    const never = applyTuning({ 'chase.windowS': -1 });
    try {
      expect([1, 11].map(play)).toEqual(before);
    } finally {
      never();
    }
    expect(before.every((r) => r.chases === 0)).toBe(true);
  }, 30_000);
  it('on, a side behind late chases: the moment is said, and the match moves', () => {
    const off = applyTuning({ 'chase.on': 0 });
    let before: ReturnType<typeof play>[];
    try {
      before = [1, 2, 3, 4, 5, 6].map(play);
    } finally {
      off();
    }
    const on = [1, 2, 3, 4, 5, 6].map(play);
    expect(on.some((r) => r.chases > 0)).toBe(true);
    expect(on).not.toEqual(before);
  }, 30_000);
  it('leans the plan of the side with the ball only while it chases, and not under a coach play call', () => {
    const sim = new LiveSim(home, away, 3) as Sim;
    while (!sim.holder()) sim.step();
    const h = sim.holder();
    const side = sim.attacking;
    const level = sim.atkPlan(h);
    late(sim, side === 'home' ? { home: 0, away: 6 } : { home: 6, away: 0 }, 30);
    expect(sim.chaseOf(side, 50)).toBeGreaterThan(0);
    expect(sim.chaseOf(side === 'home' ? 'away' : 'home', 50)).toBe(0);
    const chasing = sim.atkPlan(h);
    expect(chasing.pass).toBeGreaterThan(level.pass);
    expect(chasing.offload).toBeGreaterThan(level.offload);
    expect(chasing.width).toBeGreaterThan(level.width);
    // The coach's call for the play (#73) is his: no chase lean on top of it.
    sim.callState[side].attack = 'hit-up';
    const called = sim.atkPlan(h);
    sim.callState[side].attack = null;
    late(sim, { home: 0, away: 0 }, 30);
    sim.callState[side].attack = 'hit-up';
    expect(called).toEqual(sim.atkPlan(h));
    sim.callState[side].attack = null;
  });
  it('a chasing side kicks off short; the coach’s own kick-off call wins', () => {
    const kickoff = (call: 'kickoff-long' | null): string | undefined => {
      const sim = new LiveSim(home, away, 5) as Sim & { phase: { kind: string; kicking?: 'home' | 'away' }; kickoffCall: unknown; kickoffPlay: { call: string } | null };
      const kicking = sim.phase.kicking!;
      expect(sim.phase.kind).toBe('restart');
      late(sim, kicking === 'home' ? { home: 0, away: 6 } : { home: 6, away: 0 }, 20);
      if (call) sim.kickoffCall = { side: kicking, call };
      while (sim.phase.kind === 'restart') sim.step();
      return sim.kickoffPlay?.call;
    };
    const restore = applyTuning({ 'chase.shortKickoff': 2 });
    try {
      expect(kickoff(null)).toBe('kickoff-short');
      expect(kickoff('kickoff-long')).toBe('kickoff-long');
    } finally {
      restore();
    }
  });
  it('in front, level or in golden point nobody chases', () => {
    const sim = new LiveSim(home, away, 3) as Sim;
    late(sim, { home: 6, away: 6 }, 10);
    expect(sim.chaseOf('home', 50)).toBe(0);
    expect(sim.chaseOf('away', 50)).toBe(0);
    late(sim, { home: 10, away: 6 }, 10);
    expect(sim.chaseOf('home', 50)).toBe(0);
    expect(sim.chaseOf('away', 50)).toBeGreaterThan(0);
    (sim as unknown as { golden: boolean }).golden = true;
    expect(sim.chaseOf('away', 50)).toBe(0);
  });
});
