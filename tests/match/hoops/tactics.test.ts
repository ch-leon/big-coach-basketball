// tests/match/hoops/tactics.test.ts — the plans (spec §6): a team id can carry one, Balanced and Man lean
// on nothing, and each of the others looks on the floor like what it is called.
import { beforeAll, describe, expect, it } from 'vitest';
import { dist } from '../../../src/match/core/vec';
import { attackDir, depthFrom, hoopOf, otherSide } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { shotSituationFor } from '../../../src/match/hoops/phases/shot';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { BUILT, labSides, parseTeamId } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { DEFENCES, OFFENCES, zoneSpot, type Defence, type Offence } from '../../../src/match/hoops/tactics';
import { shooting, THREES, teamTotals, type TeamTotals } from '../../../src/match/hoops/totals';

const N = 60;
/** Home attacks with `offence` against `defence`; what the home side did, added up over many matches. */
function played(offence: Offence, defence: Defence): TeamTotals[] {
  return Array.from({ length: N }, (_, i) => {
    const s = labSides(`h${i + 1}x60.${offence}`, `a${i + 1}x60.${defence}`);
    return teamTotals(runMatch(s.home, s.away, { seed: i + 1 }).events).home;
  });
}
const sum = (ts: TeamTotals[], f: (t: TeamTotals) => number): number => ts.reduce((a, t) => a + f(t), 0);
const threeShare = (ts: TeamTotals[]): number => sum(ts, (t) => shooting(t, THREES).taken) / sum(ts, (t) => shooting(t).taken);
const rimShare = (ts: TeamTotals[]): number => sum(ts, (t) => t.shots.rim) / sum(ts, (t) => shooting(t).taken);

describe('a plan', () => {
  it('comes with the team id; the usual ones otherwise', () => {
    expect(parseTeamId('red.inside.zone')).toEqual({ id: 'red', rating: 60, offence: 'inside', defence: 'zone' });
    expect(parseTeamId('red.inside.down8gun-press')).toEqual({ id: 'red', rating: 60, offence: 'inside', behind: { offence: 'gun', defence: 'press', by: 8 } });
    expect(parseTeamId('red.down8gun-bluff').behind).toBeUndefined();
    const { home, away } = labSides('red.gun.press', 'blue');
    expect([home.offence, home.defence, away.offence, away.defence]).toEqual(['gun', 'press', 'balanced', 'man']);
  });

  it('Balanced and Man lean on nothing', () => {
    for (const [k, v] of Object.entries(HOOPS.offence.balanced)) expect([k, v]).toEqual([k, ['caught', 'passes', 'push', 'boards', 'loose', 'glass', 'gaps', 'run'].includes(k) ? 0 : 1]);
    const { over, under, switch: sw, hedge } = HOOPS.cover.man;
    expect(over + under + sw + hedge).toBe(100);
  });

  it('a squad built for a plan is no better a squad: as many points gained as given up', () => {
    const total = (id: string): number => [...labSides(id, 'blue').home.players].reduce((a, p) => a + Object.values(p.stats).reduce((x, v) => x + v, 0), 0);
    for (const k of Object.keys(BUILT)) {
      expect(parseTeamId(`red.for${k}`).built).toBe(k);
      expect(total(`red.for${k}`)).toBe(total('red'));
    }
    expect(labSides('red.forpress', 'blue').home.players[0]!.stats.speed).toBe(labSides('red', 'blue').home.players[0]!.stats.speed + HOOPS.sheet.built);
  });

  it('every pair plays a whole match', () => {
    for (const o of OFFENCES)
      for (const d of DEFENCES) {
        const s = labSides(`red.${o}.${d}`, `blue.${o}.${d}`);
        expect(runMatch(s.home, s.away, { seed: 7 }).score.home).toBeGreaterThan(5);
      }
  }, 60_000);
});

describe('where a plan leaves a shot', () => {
  /** Points of make % the plans give a shot at the rim or a three, taken off the catch or not after `passes`. */
  const plan = (offence: Offence, defence: Defence, where: 'rim' | 'three', style: 'catch' | 'set', passes = 2): number => {
    const { home, away } = labSides(`red.${offence}`, `blue.${defence}`);
    const st = new HoopsSim(home, away, 1).state;
    st.offence = 'home';
    st.passes = passes;
    const p = st.players[4]!;
    const hoop = hoopOf('home');
    return shotSituationFor(st, p, { x: hoop.x - (where === 'rim' ? 1 : 7.5), y: hoop.y }, style, false).plan! + 0;
  };
  it('a Zone smothers the key, less so a cutter, and Motion finds its gaps', () => {
    expect(plan('balanced', 'man', 'rim', 'set')).toBe(0);
    expect(plan('balanced', 'zone', 'rim', 'set')).toBeLessThan(-5);
    expect(plan('balanced', 'zone', 'rim', 'catch')).toBeGreaterThan(plan('balanced', 'zone', 'rim', 'set'));
    for (const where of ['rim', 'three'] as const) expect(plan('motion', 'zone', where, 'catch')).toBeGreaterThan(plan('balanced', 'zone', where, 'catch'));
    expect(plan('motion', 'press', 'three', 'catch')).toBe(plan('balanced', 'press', 'three', 'catch'));
  });
  it('Run and gun gets quick men away early; a Zone with strong men in it is harder to score inside on', () => {
    const at = (home: string, away: string, where: number, passes: number): number => {
      const sides = labSides(home, away);
      const st = new HoopsSim(sides.home, sides.away, 1).state;
      st.offence = 'home';
      st.passes = passes;
      const hoop = hoopOf('home');
      st.players[9]!.body.pos = { x: hoop.x - 0.5, y: hoop.y };
      return shotSituationFor(st, st.players[4]!, { x: hoop.x - where, y: hoop.y }, 'set', false).plan! + 0;
    };
    expect(at('red.gun.speed15', 'blue', 7.5, 0)).toBeGreaterThan(at('red.gun', 'blue', 7.5, 0) + 1);
    expect(at('red.gun.speed15', 'blue', 7.5, 2)).toBe(at('red.gun', 'blue', 7.5, 2));
    expect(at('red', 'blue.zone.strength15', 1, 2)).toBeLessThan(at('red', 'blue.zone', 1, 2) - 1);
  });
  it('both give up the early shot, and a Press jumps the cutter', () => {
    for (const d of ['zone', 'press'] as const) expect(plan('balanced', d, 'three', 'set', 0)).toBeGreaterThan(plan('balanced', d, 'three', 'set', 2));
    expect(plan('balanced', 'press', 'rim', 'catch')).toBeLessThan(0);
  });
});

describe('the offence', () => {
  let by: Record<Offence, TeamTotals[]>;
  beforeAll(() => {
    by = Object.fromEntries(OFFENCES.map((o) => [o, played(o, 'man')])) as Record<Offence, TeamTotals[]>;
  }, 120_000);

  it('Inside posts up and gets to the rim; Perimeter shoots threes', () => {
    expect(sum(by.inside, (t) => t.posts)).toBeGreaterThan(1.4 * sum(by.balanced, (t) => t.posts));
    expect(rimShare(by.inside)).toBeGreaterThan(rimShare(by.balanced));
    expect(threeShare(by.inside)).toBeLessThan(threeShare(by.balanced));
    expect(threeShare(by.perimeter)).toBeGreaterThan(threeShare(by.balanced) + 0.08);
  });

  it('Run and gun runs more and has more of the ball; Motion passes more', () => {
    expect(sum(by.gun, (t) => t.breaks)).toBeGreaterThan(1.3 * sum(by.balanced, (t) => t.breaks));
    expect(sum(by.gun, (t) => t.possessions)).toBeGreaterThan(sum(by.balanced, (t) => t.possessions));
    expect(sum(by.motion, (t) => t.passes)).toBeGreaterThan(1.03 * sum(by.balanced, (t) => t.passes));
  });
});

describe('the defence', () => {
  it('Press costs the men who play it their legs', () => {
    const legs = (d: Defence): number => Array.from({ length: 12 }, (_, i) => {
      const s = labSides(`h${i}x60`, `a${i}x60.${d}`);
      return runMatch(s.home, s.away, { seed: i + 1 }).legs.away;
    }).reduce((a, b) => a + b, 0) / 12;
    expect(legs('press')).toBeLessThan(legs('man') - 2);
  }, 60_000);

  /** How far the four defenders off the ball are, on average, from the zone's places. */
  const off = (defence: Defence): number => {
    const { home, away } = labSides('red', `blue.${defence}`);
    let [n, d] = [0, 0];
    for (let seed = 1; seed <= 3; seed++) {
      const sim = new HoopsSim(home, away, seed);
      while (!sim.finished) {
        sim.step();
        const st = sim.state;
        if (st.phase.kind !== 'half-court' || st.offence !== 'home' || st.ball.kind !== 'held' || st.phase.drive) continue;
        const h = st.players[st.ball.by]!;
        for (const p of st.players) if (p.side === 'away' && p.slot !== h.slot) [n, d] = [n + 1, d + dist(p.body.pos, zoneSpot('home', p.slot, h.body.pos))];
      }
    }
    return d / n;
  };

  it('Zone packs the key: two up top, three across the back, sliding toward the ball', () => {
    expect(off('zone')).toBeLessThan(off('man') - 0.4);
    const mid = { x: 14, y: HOOPS.court.width / 2 };
    const at = [0, 1, 2, 3, 4].map((k) => zoneSpot('home', k, mid));
    const out = at.map((p) => depthFrom(p, attackDir('home')));
    expect(Math.min(out[0]!, out[1]!)).toBeGreaterThan(Math.max(out[2]!, out[3]!, out[4]!) + 2);
    expect(zoneSpot('home', 4, { x: 14, y: mid.y + 4 }).y).toBeGreaterThan(at[4]!.y);
  });

  it('gives up threes and offensive rebounds, and Press takes the ball more', () => {
    const both = (d: Defence): TeamTotals[] => Array.from({ length: N }, (_, i) => {
      const s = labSides(`h${i + 1}x60.${d}`, `a${i + 1}x60.${d}`);
      const t = teamTotals(runMatch(s.home, s.away, { seed: i + 1 }).events);
      return [t.home, t.away];
    }).flat();
    const [man, zone, press] = [both('man'), both('zone'), both('press')];
    expect(threeShare(zone)).toBeGreaterThan(threeShare(man));
    expect(rimShare(zone)).toBeLessThan(rimShare(man));
    expect(sum(press, (t) => t.turnovers)).toBeGreaterThan(sum(man, (t) => t.turnovers));
    expect(sum(press, (t) => t.breaks)).toBeGreaterThan(1.5 * sum(man, (t) => t.breaks));
  }, 120_000);

  it('Press is beaten only on a trip that came out of the back court', () => {
    const { home, away } = labSides('red.inside.zone', 'blue.balanced.press');
    let [rolled, wrong] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new HoopsSim(home, away, seed);
      let [trip, back, was] = [-1, false, false];
      while (!sim.finished) {
        sim.step();
        const st = sim.state;
        if (st.possession !== trip) [trip, back, was] = [st.possession, false, false];
        if (st.pressed && !was) [rolled, wrong] = [rolled + 1, wrong + (back ? 0 : 1)];
        was = st.pressed;
        if (st.ball.kind === 'held' && depthFrom(st.players[st.ball.by]!.body.pos, attackDir(st.offence)) > HOOPS.court.length / 2) back = true;
      }
    }
    expect(rolled).toBeGreaterThan(50);
    expect(wrong).toBe(0);
  }, 120_000);

  it('Press meets the ball in the back court with two men', () => {
    const near = (defence: Defence): number => {
      const { home, away } = labSides('red', `blue.${defence}`);
      let [n, two] = [0, 0];
      // Over a few matches: one match's trips up the floor are too few to go by.
      for (let seed = 1; seed <= 8; seed++) for (const sim = new HoopsSim(home, away, seed); !sim.finished; ) {
        sim.step();
        const st = sim.state;
        const b = st.ball;
        if (st.phase.kind !== 'bring-up' || st.offence !== 'home' || b.kind !== 'held') continue;
        const h = st.players[b.by]!.body.pos;
        if (depthFrom(h, attackDir('home')) < HOOPS.court.length / 2 + 2) continue;
        n++;
        if (st.players.filter((p) => p.side === otherSide('home') && Math.hypot(p.body.pos.x - h.x, p.body.pos.y - h.y) < 2.5).length >= 2) two++;
      }
      return two / n;
    };
    expect(near('press')).toBeGreaterThan(near('man') + 0.1);
  }, 60_000);
});
