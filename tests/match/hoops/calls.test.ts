// tests/match/hoops/calls.test.ts — timeouts, the live calls and the rival coach (spec §8).
import { beforeAll, describe, expect, it } from 'vitest';
import { callsText, cannot, cannotCall, COACH, LIVE_CALLS, lookAt, makeCall, parseCalls, type CallAllowance, type CallInput, type LiveCall } from '../../../src/match/hoops/calls';
import { holds } from '../../../src/match/hoops/endgame';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { askForPlay } from '../../../src/match/hoops/plays/run';
import { runMatch, type HoopsResult } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { wanted } from '../../../src/match/hoops/rotation';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { ticks } from '../../../src/match/hoops/state';
import { callMenu, fiveChoices, swapIn } from '../../../src/match/hoops/view/callSheet';
import { attack, cover } from '../../../src/match/hoops/tactics';
import { shooting, THREES } from '../../../src/match/hoops/totals';

const { home: RED, away: BLUE } = labSides('red', 'blue');
const withCalls = (allow: CallAllowance = COACH) => ({ ...RED, calls: allow });
/** Play on until `when`. */
const until = (sim: HoopsSim, when: (s: HoopsSim) => boolean): void => {
  while (!sim.finished && !when(sim)) sim.step();
  expect(sim.finished).toBe(false);
};
const inHand = (sim: HoopsSim, side: 'home' | 'away'): boolean => sim.state.offence === side && sim.state.phase.kind === 'bring-up' && sim.state.ball.kind === 'held';

describe('a call that has nothing left to change', () => {
  it('Hold and Foul are for the quarter going on: not at a break, and not carried into the next', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new HoopsSim(withCalls(), BLUE, seed);
      const st = sim.state;
      until(sim, (s) => s.state.phase.kind === 'interval');
      expect(cannot(st, 'home', 'hold')).not.toBeNull();
      st.calls.home!.active = { call: 'hold', man: null, from: st.possession + 1, trips: 1 };
      until(sim, (s) => s.state.clock.quarter === 3);
      expect(st.calls.home!.active).toBeNull();
    }
  }, 60_000);

  it('Double him and Clear out are over when their man goes off', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    const st = sim.state;
    until(sim, (s) => s.state.clock.quarter === 2 && inHand(s, 'home'));
    expect(makeCall(st, { side: 'home', call: 'double', man: 12 })).toBe(true);
    st.men[12]!.fouls = HOOPS.foul.out;
    until(sim, () => st.players.every((p) => p.man.id !== 12));
    expect(st.calls.home!.active).toBeNull();
  }, 60_000);
});

describe('a live call and a set play', () => {
  it('Clear out, Go inside and Let it fly come before a play; one the coach asked for waits for the next trip', () => {
    for (const call of ['clear', 'inside', 'three'] as const) {
      const sim = new HoopsSim({ ...withCalls(), plays: [] }, BLUE, 4);
      const st = sim.state;
      until(sim, (s) => s.state.clock.quarter === 2 && inHand(s, 'home'));
      askForPlay(st, 'highscreen');
      expect(makeCall(st, { side: 'home', call, ...(call === 'clear' ? { man: 0 } : {}) })).toBe(true);
      st.calls.home!.active!.trips = 1;
      let started = 0;
      until(sim, (s) => { started += s.state.events.filter((e) => e.kind === 'play').length; return s.state.calls.home!.active === null; });
      expect(started, call).toBe(0);
      expect(st.asked.home, call).toBe('highscreen');
      until(sim, (s) => s.state.events.some((e) => e.kind === 'play' && e.side === 'home'));
      expect(st.asked.home, call).toBeNull();
    }
  }, 60_000);
});

describe('a timeout', () => {
  it('stops both clocks, rests the ten, ends their run, changes the plan and the five, and play goes on from the side', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => s.state.clock.quarter === 2 && inHand(s, 'home'));
    const st = sim.state;
    st.run = { side: 'away', points: 9 };
    for (const p of st.players) p.man.legs = 50;
    const { game, shot } = st.clock;
    expect(makeCall(st, { side: 'home', call: 'timeout', plan: { offence: 'inside', defence: 'zone' }, five: [5, 1, 2, 3, 9] })).toBe(true);
    sim.step();
    expect(st.phase.kind).toBe('timeout');
    expect(st.events.map((e) => e.kind)).toContain('timeout');
    expect(st.run).toEqual({ side: null, points: 0 });
    expect(st.plan.home).toEqual({ offence: 'inside', defence: 'zone' });
    expect(st.men[0]!.legs).toBeCloseTo(50 + HOOPS.call.timeout.legs, 0);
    let lasted = 0;
    while (st.phase.kind === 'timeout') {
      expect([st.clock.running, st.clock.shotRunning]).toEqual([false, false]);
      sim.step();
      lasted++;
    }
    expect(lasted).toBeGreaterThanOrEqual(ticks(HOOPS.call.timeout.lasts));
    // One tick ran before it was called.
    expect(game - st.clock.game).toBeLessThanOrEqual(1);
    expect(shot - st.clock.shot).toBeLessThanOrEqual(1);
    expect(st.players.slice(0, 5).map((p) => p.man.id)).toEqual([5, 1, 2, 3, 9]);
    expect(st.phase.kind).toBe('inbound');
    expect(st.offence).toBe('home');
    expect(st.calls.home!.timeouts).toBe(1);
  });

  it('can call a set play, which his side runs the next time it comes to a set, in its book or not', () => {
    for (const seed of [1, 2, 3]) {
      const sim = new HoopsSim(withCalls(), BLUE, seed);
      until(sim, (s) => s.state.phase.kind === 'half-court' && s.state.offence === 'home');
      expect(makeCall(sim.state, { side: 'home', call: 'timeout', play: 'stagger' })).toBe(true);
      until(sim, (s) => s.state.phase.kind === 'timeout');
      expect(sim.state.asked.home).toBe('stagger');
      until(sim, (s) => s.state.events.some((e) => e.kind === 'play'));
      expect(sim.state.events.find((e) => e.kind === 'play')).toMatchObject({ side: 'home', play: 'stagger', detail: 'start' });
      expect(sim.state.asked.home).toBeNull();
    }
  });

  it('of a coach the match plays for calls the play that suits his five, and he has none to call without a book', () => {
    for (const [plays, want] of [[['stagger', 'feed'], 'feed'], [undefined, null]] as const) {
      const { home } = labSides('red.forinside', 'blue');
      const sim = new HoopsSim({ ...home, calls: { ...COACH, auto: true }, ...(plays ? { plays } : {}) }, BLUE, 4);
      until(sim, (s) => inHand(s, 'home'));
      expect(makeCall(sim.state, { side: 'home', call: 'timeout' })).toBe(true);
      until(sim, (s) => s.state.phase.kind === 'timeout');
      expect(sim.state.asked.home).toBe(want);
    }
  }, 60_000);

  /** The five on the floor by position after a timeout with these picks. */
  const after = (side: 'home' | 'away', five: number[], set: (sim: HoopsSim) => void = () => {}): { sim: HoopsSim; five: number[] } => {
    const sim = new HoopsSim(withCalls(), { ...BLUE, calls: COACH }, 4);
    until(sim, (s) => s.state.clock.quarter === 2 && inHand(s, side));
    set(sim);
    expect(makeCall(sim.state, { side, call: 'timeout', five })).toBe(true);
    until(sim, (s) => s.state.phase.kind === 'timeout');
    until(sim, (s) => s.state.phase.kind !== 'timeout');
    return { sim, five: sim.state.players.filter((p) => p.side === side).map((p) => p.man.id) };
  };

  it('the five on the floor are the five picked, each in the place he was picked for', () => {
    for (const five of [[5, 0, 2, 3, 4], [1, 0, 2, 3, 4], [4, 3, 2, 1, 0], [1, 6, 0, 9, 3], [5, 6, 7, 8, 9]]) {
      expect(after('home', five).five).toEqual(five);
      expect(after('away', five.map((m) => m + 10)).five).toEqual(five.map((m) => m + 10));
    }
  }, 60_000);

  it('a pick who cannot play, or is picked twice, leaves the place to the man in it', () => {
    const hurt = after('home', [5, 1, 2, 2, 14], (sim) => { sim.state.men[5]!.hurt = true; }).five;
    expect(hurt).toEqual([0, 1, 2, 3, 4]);
    // The man in the place is the one who is hurt: the best man left comes on.
    const both = after('home', [0, 1, 2, 3, 4], (sim) => { sim.state.men[0]!.hurt = true; }).five;
    expect(both.slice(1)).toEqual([1, 2, 3, 4]);
    expect(both[0]).toBeGreaterThan(4);
  }, 60_000);

  it('his five stay for the rest of the quarter, close finish or not, unless they are tired, hurt or in foul trouble', () => {
    const { sim } = after('home', [5, 6, 2, 3, 4], (s) => { s.state.clock.game = ticks(50); });
    const st = sim.state;
    const now = { quarter: 2, left: ticks(20) };
    for (const m of st.men) Object.assign(m, { legs: 95, since: ticks(200) });
    expect(wanted(st, 'home', now)).toEqual([]);
    st.men[6]!.legs = HOOPS.rotation.off - 1;
    expect(wanted(st, 'home', now).map((c) => [c.p.man.id, c.reason])).toEqual([[6, 'legs']]);
    st.men[6]!.legs = 95;
    expect(wanted(st, 'home', { quarter: 3, left: ticks(120) }).length).toBeGreaterThan(0);
  }, 60_000);

  it('comes up the floor in the last seconds, waits for the ball, and there are two a half', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => inHand(s, 'away'));
    // Not theirs to stop: it waits until it is.
    expect(makeCall(sim.state, { side: 'home', call: 'timeout' })).toBe(true);
    expect(cannot(sim.state, 'home', 'timeout')).toBe('It is coming');
    sim.step();
    expect(sim.state.phase.kind).not.toBe('timeout');
    until(sim, (s) => s.state.phase.kind === 'timeout');
    until(sim, (s) => inHand(s, 'home'));
    expect(makeCall(sim.state, { side: 'home', call: 'timeout' })).toBe(true);
    until(sim, (s) => s.state.phase.kind === 'timeout');
    expect(cannot(sim.state, 'home', 'timeout')).toBe('No timeouts left this half');
    until(sim, (s) => s.state.clock.quarter === 3);
    expect(sim.state.calls.home!.timeouts).toBe(2);
    until(sim, (s) => s.state.clock.quarter === 4 && inHand(s, 'home'));
    sim.state.clock.game = ticks(15);
    makeCall(sim.state, { side: 'home', call: 'timeout' });
    sim.step();
    const ph = sim.state.phase;
    expect(ph.kind === 'timeout' && ph.at.x).toBeCloseTo(HOOPS.court.length - HOOPS.call.timeout.advanceTo);
  }, 60_000);
});

describe('the live calls', () => {
  it('keep to their limits: one on at a time, twice a half each, and only when they fit', () => {
    const sim = new HoopsSim(withCalls({ timeouts: 1, live: 3, each: 2 }), BLUE, 4);
    until(sim, (s) => inHand(s, 'home'));
    const st = sim.state;
    expect(cannot(st, 'home', 'hold')).toBe('For your ball, late in a quarter');
    expect(cannot(st, 'home', 'foul')).toBe('For when you are behind, late in the match');
    expect(cannot(st, 'home', 'double', 0)).toBe('Pick one of their five');
    expect(cannot(st, 'home', 'clear', 10)).toBe('Pick one of your five');
    expect(makeCall(st, { side: 'home', call: 'inside' })).toBe(true);
    expect(cannot(st, 'home', 'three')).toBe('Go inside is on');
    const trip = st.possession;
    until(sim, (s) => s.state.possession > trip);
    expect(st.calls.home!.active).toBeNull();
    expect(makeCall(st, { side: 'home', call: 'inside' })).toBe(true);
    until(sim, (s) => s.state.calls.home!.active === null);
    expect(cannot(st, 'home', 'inside')).toBe('You have used that this half');
    expect(makeCall(st, { side: 'home', call: 'three' })).toBe(true);
    until(sim, (s) => s.state.calls.home!.active === null);
    expect(cannot(st, 'home', 'pace')).toBe('No calls left this half');
    expect(cannot(st, 'away', 'pace')).toBe('No calls in this match');
  });

  it('last as many trips as they say', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => inHand(s, 'home'));
    const from = sim.state.possession;
    makeCall(sim.state, { side: 'home', call: 'press' });
    expect(sim.state.calls.home!.active).toMatchObject({ from: from + 1 });
    const pressed = new Set<number>();
    until(sim, (s) => {
      if (s.state.offence === 'away' && cover(s.state) === HOOPS.cover.press) pressed.add(s.state.possession);
      return s.state.calls.home!.active === null;
    });
    expect(pressed.size).toBe(HOOPS.call.press.trips);
  });

  it('lean on the choices of the trip they are for', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => inHand(s, 'home'));
    const plain = attack(sim.state);
    makeCall(sim.state, { side: 'home', call: 'three' });
    expect(attack(sim.state).three).toBeGreaterThan(plain.three);
    expect(attack(sim.state).rim).toBeLessThan(plain.rim);
    // Their attack is not touched by it.
    sim.state.offence = 'away';
    expect(attack(sim.state)).toBe(HOOPS.offence.balanced);
  });

  it('holding for the last shot runs the clock down, for a side that would not have waited', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => s.state.clock.quarter === 4 && inHand(s, 'home'));
    const st = sim.state;
    Object.assign(st, { score: { home: 20, away: 30 } });
    st.clock.game = st.clock.shot = ticks(14);
    expect(holds(st)).toBe(false);
    expect(makeCall(st, { side: 'home', call: 'hold' })).toBe(true);
    expect(holds(st)).toBe(true);
    st.clock.game = ticks(HOOPS.call.hold.until);
    expect(holds(st)).toBe(false);
  });

  /** Even matches in which the home side makes one call at every chance, or none. */
  const N = 40;
  const play = (call?: LiveCall): HoopsResult[] => Array.from({ length: N }, (_, i) => {
    const s = labSides(`h${i + 1}x60${call ? `.call${call}` : ''}`, `a${i + 1}x60`);
    return runMatch(s.home, s.away, { seed: i + 1 });
  });
  const total = (rs: readonly HoopsResult[], f: (r: HoopsResult) => number): number => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  let plain: HoopsResult[] = [];
  beforeAll(() => void (plain = play()), 60_000);

  const SEEN: readonly [LiveCall, string, (r: HoopsResult) => number, number][] = [
    ['inside', 'shots near the hoop', (r) => r.totals.home.shots.rim + r.totals.home.shots.short, 1.15],
    ['three', 'threes', (r) => shooting(r.totals.home, THREES).taken, 1.2],
    ['pace', 'points on the break', (r) => r.totals.home.breakPoints, 1.1],
    ['press', 'turnovers forced', (r) => r.totals.away.turnovers, 1],
    ['clear', 'shots nobody set up', (r) => shooting(r.totals.home).made - r.totals.home.assists, 1.1],
  ];
  it.each(SEEN)('%s can be seen: more %s', (call, _what, f, times) => {
    expect(total(play(call), f)).toBeGreaterThan(total(plain, f) * times);
  }, 60_000);

  it('doubling a man cuts his shots', () => {
    let [with2, without] = [0, 0];
    play('double').forEach((r, i) => {
      // The man they went at first, in this match and in the same one without the call.
      const { man } = r.events.find((e) => e.kind === 'call')!;
      with2 += r.players[man!]!.shotsTaken;
      without += plain[i]!.players[man!]!.shotsTaken;
    });
    expect(with2).toBeLessThan(without);
  }, 60_000);

  it('told to foul, they go for the worst shooter from the line', () => {
    let lines = 0;
    for (const r of play('foul')) {
      const late = r.events.filter((e, i) => e.kind === 'foul' && e.side === 'home' && e.detail === 'late' && r.events[i]!.shots! > 0);
      lines += late.length;
    }
    expect(lines).toBeGreaterThan(plain.reduce((a, r) => a + r.events.filter((e) => e.kind === 'foul' && e.side === 'home' && e.detail === 'late' && e.shots! > 0).length, 0));
  }, 60_000);
});

describe('the coach on the other bench', () => {
  it('uses the same calls inside the same limits, and stops a run', () => {
    const used = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = labSides(`h${seed}x60.coach`, `a${seed}x60`);
      const r = runMatch(s.home, s.away, { seed });
      const half = { calls: 0, timeouts: 0, by: new Map<string, number>() };
      for (const e of r.events) {
        if (e.kind === 'quarter-start' && e.quarter === 3) Object.assign(half, { calls: 0, timeouts: 0, by: new Map() });
        if (e.kind !== 'call' && e.kind !== 'timeout') continue;
        expect(e.side).toBe('home');
        used.add(e.detail ?? e.kind);
        if (e.kind === 'timeout') expect(++half.timeouts).toBeLessThanOrEqual(COACH.timeouts + Math.max(0, r.periods.home.length - 4));
        else {
          half.by.set(e.detail!, (half.by.get(e.detail!) ?? 0) + 1);
          expect(half.by.get(e.detail!)).toBeLessThanOrEqual(COACH.each);
          expect(++half.calls).toBeLessThanOrEqual(COACH.live);
        }
      }
    }
    expect(used).toContain('timeout');
    expect([...used].filter((c) => LIVE_CALLS.includes(c as LiveCall)).length).toBeGreaterThan(4);
  }, 60_000);
});

describe('a match is its seed, sheets and calls', () => {
  it('nothing changes for a side that may call and does not, and a replay from the calls is the same match', () => {
    expect(runMatch(withCalls(), BLUE, { seed: 3 })).toEqual(runMatch(RED, BLUE, { seed: 3 }));
    const live: CallInput[] = [];
    const first = new HoopsSim(withCalls(), BLUE, 3, live);
    const add = (input: Omit<CallInput, 'tick'>): void => void live.push({ ...input, tick: first.tick });
    while (!first.finished) {
      if (first.tick === 1500) add({ side: 'home', call: 'timeout', plan: { defence: 'zone' } });
      if (first.tick === 3000) add({ side: 'home', call: 'pace' });
      if (first.tick === 6000) add({ side: 'home', call: 'double', man: first.state.players[7]!.man.id });
      first.step();
    }
    const again = new HoopsSim(withCalls(), BLUE, 3, live);
    while (!again.finished) again.step();
    expect(again.snapshot()).toEqual(first.snapshot());
    expect(first.state.calls.home!.used.pace).toBeLessThanOrEqual(1);
    expect(again.tick).not.toBe(runMatch(RED, BLUE, { seed: 3 }).ticks);
  }, 60_000);
});

describe('the coach\'s card', () => {
  it('says what can be called and why not, and agrees with the match on every tick', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    const lines = new Set<string>();
    while (!sim.finished) {
      if (sim.tick % 900 === 0) makeCall(sim.state, { side: 'home', call: (['pace', 'inside', 'timeout'] as const)[(sim.tick / 900) % 3]! });
      sim.step();
      if (sim.tick % 20) continue;
      const s = sim.snapshot();
      for (const call of [...LIVE_CALLS, 'timeout'] as const) for (const man of [undefined, 1, 8, 12, 17]) expect(cannotCall(lookAt(s), 'home', call, man)).toBe(cannot(sim.state, 'home', call, man));
      for (const c of callMenu(s, 'home')!.choices) if (!c.ok) lines.add(c.line);
    }
    expect(lines.size).toBeGreaterThan(4);
    expect(callMenu(sim.snapshot(), 'away')).toBeNull();
    expect(callMenu(sim.snapshot(), 'home')!.choices.every((c) => !c.ok)).toBe(true);
  }, 60_000);

  it('counts what is left, and a call made on this tick is already on it', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    until(sim, (s) => inHand(s, 'home'));
    const s = sim.snapshot();
    const menu = callMenu(s, 'home')!;
    expect([menu.label, menu.left]).toEqual(['Make a call (10)', '8 calls and 2 timeouts left this half']);
    expect(menu.choices.map((c) => c.call)).toEqual(['timeout', ...LIVE_CALLS]);
    const made = callMenu(s, 'home', [{ call: 'pace' }, { call: 'timeout' }])!;
    expect(made.label).toBe('Timeout coming');
    expect(made.choices.every((c) => !c.ok)).toBe(true);
  });

  it('offers the ten who can play, and puts a man in one place only', () => {
    const sim = new HoopsSim(withCalls(), BLUE, 4);
    sim.state.men[6]!.hurt = true;
    const { now, can } = fiveChoices(sim.snapshot().men, 'home');
    expect(now).toEqual([0, 1, 2, 3, 4]);
    expect(can.map((m) => m.id)).toEqual([0, 1, 2, 3, 4, 5, 7, 8, 9]);
    expect(swapIn(now, 1, 9)).toEqual([0, 9, 2, 3, 4]);
    expect(swapIn(now, 1, 3)).toEqual([0, 3, 2, 1, 4]);
  });

  it('writes calls as text and reads them back, and drops what makes no sense', () => {
    const calls: CallInput[] = [{ tick: 120, side: 'home', call: 'pace' }, { tick: 3000, side: 'away', call: 'double', man: 7 }, { tick: 4100, side: 'home', call: 'timeout', plan: { offence: 'inside', defence: 'zone' }, five: [0, 1, 2, 8, 9], play: 'feed' }];
    expect(parseCalls(callsText(calls))).toEqual(calls);
    expect(parseCalls('12h.nonsense,x.pace,5h.pace.m1000,-4h.pace,')).toEqual([{ tick: 5, side: 'home', call: 'pace' }]);
    expect(parseCalls(null)).toEqual([]);
  });
});
