// tests/match/hoops/bench.test.ts — M3's second half: fouling out, the bench and its
// rotations (§6.3), legs and gas (§9), and what a coach is shown of them (§10).
import { beforeAll, describe, expect, it } from 'vitest';
import { shotChance, type ShotSituation } from '../../../src/match/hoops/contests';
import { drainRate, shotPenalty, speedNow, tiredness } from '../../../src/match/hoops/fatigue';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { floorFoul } from '../../../src/match/hoops/phases/foul';
import { charge } from '../../../src/match/hoops/phases/turnover';
import { callSubs, inTrouble, wanted } from '../../../src/match/hoops/rotation';
import { runMatch, type HoopsResult } from '../../../src/match/hoops/runMatch';
import { labSides, labTeam, overall, parseTeamId, type Rotation } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { ticks, type HoopsState } from '../../../src/match/hoops/state';
import { popupFor } from '../../../src/match/hoops/view/popups';
import { boardModel } from '../../../src/match/hoops/view/scoreboard';
import { summaryModel } from '../../../src/match/hoops/view/summary';

const { home: RED, away: BLUE } = labSides('red', 'blue');
interface Game {
  snaps: HoopsSnapshot[];
  events: HoopsEvent[];
}
let games: Game[] = [];
beforeAll(() => {
  games = [1, 2, 3, 4, 5, 6].map((seed) => {
    const sim = new HoopsSim(RED, BLUE, seed);
    const g: Game = { snaps: [], events: [] };
    while (!sim.finished && g.snaps.length < 60_000) {
      sim.step();
      g.snaps.push(sim.snapshot());
      g.events.push(...sim.state.events);
    }
    return g;
  });
}, 120_000);

/** A match under way, with the clock where a test wants it. */
function at(quarter: number, left: number): HoopsState {
  const st = new HoopsSim(RED, BLUE, 5).state;
  st.clock.quarter = quarter;
  st.clock.game = ticks(left);
  return st;
}
/** Runs over every tick of six matches: what is wrong is collected and looked at once, because calling `expect` for every man on every tick is slow enough to time out in CI. */
const wrong: string[] = [];
const must = (ok: boolean, what: () => string): void => void (ok || wrong.length > 9 || wrong.push(what()));
const none = (): void => expect(wrong.splice(0)).toEqual([]);

const asks = (st: HoopsState, keep: number | null = null): [number, number, string][] =>
  wanted(st, 'home', { quarter: st.clock.quarter, left: st.clock.game }, keep).map((c) => [c.p.id, c.on.id, c.reason]);

describe('the bench', () => {
  it('ten a side, twenty numbers, a bench a little behind its starters; a lab id can carry a rotation and legs', () => {
    for (const [h, a] of [['red', 'blue'], ['red', 'red'], ['red.deep', 'blue72.tight.legs40'], ['x1', 'x2']] as const) {
      const s = labSides(h, a);
      const all = [s.home, s.away].flatMap((t) => [...t.players, ...t.bench]);
      expect(new Set(all.map((p) => p.num)).size).toBe(20);
    }
    const mean = (xs: number[]): number => xs.reduce((x, y) => x + y, 0) / xs.length;
    const teams = Array.from({ length: 80 }, (_, i) => labTeam(`t${i}`));
    const gap = mean(teams.flatMap((t) => t.players.map(overall))) - mean(teams.flatMap((t) => t.bench.map(overall)));
    expect(Math.abs(gap - HOOPS.sheet.benchDrop)).toBeLessThan(1.5);
    expect(parseTeamId('blue72.tight.legs40')).toEqual({ id: 'blue', rating: 72, rotation: 'tight', legs: 40 });
    expect(labSides('red.deep', 'blue.legs40').home.rotation).toBe('deep');
    expect(labSides('red.deep', 'blue.legs40').away.bench.every((p) => p.legs === 40)).toBe(true);
    expect(labSides('red.deep', 'blue').home.players).toEqual(RED.players);
  });

  it('men change only while the clock is stopped, at the table, and take their fouls and legs with them', () => {
    let changes = 0;
    for (const { snaps } of games)
      for (let i = 1; i < snaps.length; i++) {
        const [a, b] = [snaps[i - 1]!, snaps[i]!];
        must(new Set(b.players.map((p) => p.man)).size === 10, () => `tick ${b.tick}: a man in two places`);
        for (const p of b.players) {
          const q = a.players[p.id]!;
          const m = b.men[p.man]!;
          must(m.side === p.side && m.place === p.id && m.num === p.num && m.name === p.name && m.fouls === p.fouls, () => `tick ${b.tick}: place ${p.id} is not man ${p.man}`);
          if (p.man === q.man) continue;
          changes++;
          expect(b.clock.running).toBe(false);
          expect(p.at.y).toBeGreaterThan(HOOPS.court.width - 0.5);
          expect(b.events.some((e) => e.kind === 'substitution' && e.player === p.id && e.man === p.man && e.off === q.man)).toBe(true);
          expect(b.men[q.man]!.fouls).toBe(a.men[q.man]!.fouls);
        }
      }
    none();
    expect(changes).toBeGreaterThan(40);
  });

  it('play waits for the change: nobody is on his way off once the clock runs', () => {
    for (const { snaps } of games) for (const s of snaps) must(!s.clock.running || !s.players.some((p) => p.job === 'sub'), () => `tick ${s.tick}`);
    none();
  });

  it('points, fouls and the rest go to the man, not to his place', () => {
    for (const seed of [1, 2, 3]) {
      const r = runMatch(RED, BLUE, { seed });
      expect(r.players.length).toBe(20);
      for (const side of ['home', 'away'] as const) {
        const mine = r.players.filter((p) => p.side === side);
        expect(mine.reduce((a, p) => a + p.points, 0)).toBe(r.score[side]);
        expect(mine.reduce((a, p) => a + p.fouls, 0)).toBe(r.totals[side].fouls);
        // Five men on the floor for the whole match.
        const played = r.men.filter((m) => m.side === side).reduce((a, m) => a + m.played, 0);
        const extra = r.periods.home.length - HOOPS.match.quarters;
        expect(Math.abs(played - 5 * (HOOPS.match.quarters * HOOPS.clock.quarter + extra * HOOPS.clock.overtime))).toBeLessThan(1.5 + extra);
      }
      expect(r.players.some((p) => !r.men[p.id]!.starter && p.points > 0)).toBe(true);
    }
  });
});

describe('who comes off, and for whom (§6.3)', () => {
  it('on his 4th foul a man is out: he is replaced and never comes back', () => {
    const st = at(4, 90);
    st.players[2]!.man.fouls = 4;
    expect(asks(st)).toEqual([[2, 7, 'fouled-out']]);
    // Even the bench in his position gone: the nearest position covers.
    st.men[7]!.fouls = 4;
    expect(asks(st)[0]![1]).not.toBe(7);
    st.players[2]!.man = st.men[8]!;
    expect(asks(st).some((c) => c[1] === 2)).toBe(false);
  });

  it('two fouls in the first half sit him until the break; one short of out, until the last quarter', () => {
    expect([inTrouble(2, 1, 4), inTrouble(2, 2, 4), inTrouble(2, 3, 4), inTrouble(3, 3, 4), inTrouble(3, 4, 4)]).toEqual([true, true, false, true, false]);
    const st = at(2, 60);
    st.players[0]!.man.fouls = 2;
    expect(asks(st)).toEqual([[0, 5, 'foul-trouble']]);
    // The man at the line shoots first.
    expect(asks(st, 0)).toEqual([]);
  });

  it('legs under 45 bring him off for a fresher man; over 75 and rested he is back', () => {
    const st = at(3, 100);
    st.players[4]!.man.legs = 44;
    expect(asks(st)).toEqual([[4, 9, 'legs']]);
    for (const m of st.men) if (m.place >= 5) m.legs = 50;
    expect(asks(st)).toEqual([]);
    const off = st.men[4]!;
    st.players[4]!.man = st.men[9]!;
    off.since = ticks(HOOPS.rotation.standard.rest);
    off.legs = HOOPS.rotation.back - 1;
    expect(asks(st)).toEqual([]);
    off.legs = HOOPS.rotation.back;
    expect(asks(st)).toEqual([[4, 4, 'rotation']]);
  });

  it('a man with more Stamina stays on longer before his planned rest', () => {
    const st = at(2, 100);
    const m = st.players[1]!.man;
    const longest = (stamina: number): number => {
      m.sheet = { ...m.sheet, stats: { ...m.sheet.stats, stamina } };
      for (m.since = 0; !asks(st).length; ) m.since += ticks(1);
      return m.since;
    };
    const usual = longest(60);
    expect(usual).toBeGreaterThan(ticks(HOOPS.rotation.standard.stint));
    expect(longest(66)).toBeGreaterThan(usual);
    // Nobody is hurried off for want of it: his legs see to that.
    expect(longest(54)).toBe(ticks(HOOPS.rotation.standard.stint));
    expect(longest(48)).toBe(ticks(HOOPS.rotation.standard.stint));
  });

  it('the bench finishes a blowout; a close one is finished by the starters', () => {
    const st = at(4, 30);
    st.score.home = 40;
    st.score.away = 40 - HOOPS.rotation.blowoutMargin;
    expect(asks(st).map((c) => c[1]).sort()).toEqual([5, 6, 7, 8, 9]);
    st.score.away = 38;
    expect(asks(st)).toEqual([]);
    st.players[1]!.man = st.men[6]!;
    expect(asks(st)).toEqual([[1, 1, 'rotation']]);
  });

  it('a call at a whistle sends both sides\' changes to their own end of the table', () => {
    const st = at(2, 60);
    st.players[0]!.man.fouls = 2;
    st.players[7]!.man.fouls = 2;
    callSubs(st);
    expect(st.subs.map((s) => s.player)).toEqual([0, 7]);
    expect(st.subs[0]!.at.x).toBeLessThan(HOOPS.court.length / 2);
    expect(st.subs[1]!.at.x).toBeGreaterThan(HOOPS.court.length / 2);
  });

  it('Tight plays its starters most, Deep least', () => {
    const share = (rotation: Rotation): number => {
      let s = 0;
      let all = 0;
      for (let seed = 1; seed <= 24; seed++) for (const m of runMatch({ ...RED, rotation }, { ...BLUE, rotation }, { seed }).men) {
        all += m.played;
        if (m.starter) s += m.played;
      }
      return s / all;
    };
    const [tight, standard, deep] = [share('tight'), share('standard'), share('deep')];
    console.log(`Starters' minutes: Tight ${(100 * tight).toFixed(0)}%, Standard ${(100 * standard).toFixed(0)}%, Deep ${(100 * deep).toFixed(0)}%`);
    // About 6 points apart over many matches, give or take 2 over the 24 here.
    expect(tight).toBeGreaterThan(standard);
    expect(standard).toBeGreaterThan(deep + 0.05);
  }, 120_000);

  it('nobody who has fouled out is on the floor with the clock running', () => {
    let gone = 0;
    for (let seed = 1; seed <= 60 && gone < 3; seed++) {
      const sim = new HoopsSim(RED, BLUE, seed);
      while (!sim.finished) {
        sim.step();
        if (sim.state.events.some((e) => e.kind === 'foul-out')) gone++;
        // A shot already up when he fouled is still in the air; the clock is stopped for that too.
        must(!sim.state.clock.running || sim.state.players.every((p) => p.man.fouls < HOOPS.foul.out), () => `seed ${seed}, tick ${sim.tick}`);
      }
    }
    none();
    expect(gone).toBeGreaterThan(0);
  }, 120_000);
});

describe('legs and gas (§9)', () => {
  it('fresh legs cost nothing; tired ones take most off a three, and speed, and less Stamina drains faster', () => {
    expect([tiredness(100), tiredness(HOOPS.legs.fresh), tiredness(0)]).toEqual([0, 0, 1]);
    const t = tiredness(30);
    expect(shotPenalty(t, 'three')).toBeGreaterThan(shotPenalty(t, 'mid'));
    expect(shotPenalty(t, 'mid')).toBeGreaterThan(shotPenalty(t, 'rim'));
    expect(shotPenalty(t, 'rim')).toBeGreaterThan(0);
    expect(drainRate(40)).toBeGreaterThan(drainRate(60));
    expect(drainRate(60)).toBe(1);
    const sit: ShotSituation = { zone: 'three', skill: 60, heightCm: 200, defender: { dist: 1.5, heightCm: 200, set: false }, style: 'set', late: false };
    expect(shotChance({ ...sit, tired: t })).toBeLessThan(shotChance(sit));
    expect(shotChance({ ...sit, defender: { ...sit.defender!, tired: t } })).toBeGreaterThan(shotChance(sit));
    const m = new HoopsSim(RED, BLUE, 1).state.men[0]!;
    const fresh = speedNow(m);
    expect(speedNow({ ...m, legs: 30 })).toBeLessThan(fresh);
    expect(speedNow({ ...m, gas: 0 })).toBeLessThan(fresh);
  }, 120_000);

  it('legs go down on the floor and come back on the bench and at the breaks, half-time most; gas goes in a sprint and returns', () => {
    let up = 0;
    let down = 0;
    let lowGas = 100;
    const rests: Record<number, number[]> = { 1: [], 2: [], 3: [] };
    for (const { snaps } of games)
      for (let i = 1; i < snaps.length; i++) {
        const [a, b] = [snaps[i - 1]!, snaps[i]!];
        const end = b.events.find((e) => e.kind === 'quarter-end');
        b.men.forEach((m, k) => {
          const was = a.men[k]!;
          must(m.legs >= 0 && m.legs <= 100, () => `tick ${b.tick}: man ${k} on ${m.legs} legs`);
          lowGas = Math.min(lowGas, m.gas);
          if (end) {
            if (end.quarter! < 4 && was.legs < 80) rests[end.quarter!]!.push(m.legs - was.legs);
          } else if (m.place !== null && was.place !== null) {
            must(m.legs <= was.legs, () => `tick ${b.tick}: man ${k} gains legs on the floor`);
            if (m.legs < was.legs) down++;
          } else if (m.legs > was.legs) up++;
        });
      }
    none();
    expect(up).toBeGreaterThan(1000);
    expect(down).toBeGreaterThan(1000);
    expect(lowGas).toBeLessThan(60);
    const least = (q: number): number => Math.min(...rests[q]!);
    expect(least(1)).toBeGreaterThan(0);
    expect(least(2)).toBeGreaterThan(Math.max(...rests[1]!, ...rests[3]!));
  });

  it('a tired side is slower, shoots worse and loses more: ten men on 30 legs against ten fresh', () => {
    const N = 60;
    const run = (h: string, a: string): HoopsResult[] => Array.from({ length: N }, (_, i) => {
      const s = labSides(`h${i + 1}x60${h}`, `a${i + 1}x60${a}`);
      return runMatch(s.home, s.away, { seed: i + 1 });
    });
    const edge = (rs: HoopsResult[]): number => rs.reduce((x, r) => x + r.score.home - r.score.away, 0) / N;
    const [tired, fresh] = [edge(run('.legs30', '')), edge(run('', '.legs30'))];
    console.log(`Home margin: tired ${tired.toFixed(1)}, against a tired side ${fresh.toFixed(1)}`);
    // Worth about 3.5 points a match (1,000 seeds). Sixty matches each way say which way, not how much.
    expect(fresh - tired).toBeGreaterThan(2.5);
    const slow = labSides('red.legs30', 'blue');
    const sim = new HoopsSim(slow.home, slow.away, 1).state;
    const quick = new HoopsSim(RED, BLUE, 1).state;
    for (let i = 0; i < 5; i++) expect(sim.players[i]!.body.maxSpeed).toBeLessThan(quick.players[i]!.body.maxSpeed * 0.95);
  }, 120_000);

  it('the same seed gives the same match, whatever the rotations and the legs', () => {
    const s = labSides('red.deep.legs60', 'blue.tight');
    const [a, b] = [runMatch(s.home, s.away, { seed: 9 }), runMatch(s.home, s.away, { seed: 9 })];
    expect(a).toEqual(b);
    expect(a.events).not.toEqual(runMatch(RED, BLUE, { seed: 9 }).events);
  });
});

describe('what the coach is shown (§10)', () => {
  it('a change and a man fouled out have their pop-ups', () => {
    const { snaps } = games[0]!;
    const s = snaps.find((x) => x.events.some((e) => e.kind === 'substitution'))!;
    const e = s.events.find((x) => x.kind === 'substitution')!;
    const m = s.men[e.man!]!;
    expect(popupFor(e, s.players)).toEqual({ text: `ON: #${m.num} ${m.name}`, player: e.player, big: false });
    expect(popupFor({ ...e, kind: 'foul-out' }, s.players)!.text).toMatch(/^FOULED OUT! #/);
  });

  it('FOULED OUT! is what is left over him once the tick is drawn, on a charge too: the scene keeps the newest pop-up a man', () => {
    for (const by of ['charge', 'defence'] as const) {
      const sim = new HoopsSim(RED, BLUE, 5);
      while (sim.state.phase.kind !== 'half-court') sim.step();
      const st = sim.state;
      const off = st.players.filter((p) => p.side === st.offence);
      const [att, def] = [off[1]!, st.players.find((p) => p.side !== st.offence && p.slot === 1)!];
      const last = by === 'charge' ? att : def;
      last.man.fouls = HOOPS.foul.out - 1;
      st.events = [];
      if (by === 'charge') charge(st, att, def);
      else floorFoul(st, def, att, 'drive');
      const over = st.events.map((e) => popupFor(e, sim.snapshot().players)).filter((p) => p?.player === last.id);
      expect(over[over.length - 1]!.text, by).toMatch(/^FOULED OUT!/);
    }
  });

  it('the scoreboard has a bar for each man on the floor: his legs, and a mark in foul trouble', () => {
    const { snaps } = games[0]!;
    const b = boardModel(snaps[0]!);
    expect(b.home.five.map((f) => f.num)).toEqual(RED.players.map((p) => p.num));
    expect(b.home.five.every((f) => f.state === 'fresh' && !f.trouble && f.legs > 95)).toBe(true);
    const late = structuredClone(snaps[snaps.length - 1]!);
    late.men[late.players[0]!.man]!.legs = 20;
    late.men[late.players[1]!.man]!.trouble = true;
    expect(boardModel(late).home.five[0]).toMatchObject({ state: 'spent', legs: 20 });
    expect(boardModel(late).home.five[1]!.trouble).toBe(true);
  });

  it('the full-time card says who had the most fouls, who went out and what legs were left', () => {
    const { snaps, events } = games[0]!;
    const last = snaps[snaps.length - 1]!;
    const row = (label: string): string[] => summaryModel(last, events).rows.find((r) => r[0] === label)!;
    const most = Math.max(...last.men.filter((m) => m.side === 'home').map((m) => m.fouls));
    expect(row('Most fouls')[1]).toMatch(new RegExp(` ${most}$`));
    expect(row('Fouled out')).toHaveLength(3);
    expect(row('Starters\' legs left')[1]).toMatch(/^\d+%$/);
  });
});
