import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, openClubLoop, type GameState, type Player } from '../../src/core/state';
import { DRILLS, drillDef, drillsFor, type DrillId } from '../../src/data/drills';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import {
  applyDrill, drillBlock, drillCandidates, drillClub, drillCost, drillPriceView, drillGain, drillPlaces, previewDrill, samePreview, type DrillClub, type DrillPreview,
} from '../../src/systems/drills';

function mkPlayer(id: string, over: Partial<Player> = {}): Player {
  const p = getState().squad[0]!;
  return { ...p, id, name: `Player ${id}`, age: 25, position: 'PF', traits: [], injuredWeeks: 0, suspendedWeeks: 0,
    stats: { speed: 50, strength: 50, stamina: 50, handling: 20, shooting: 20, hoopsIQ: 50 },
    ceilings: { speed: 60, strength: 60, stamina: 60, hoopsIQ: 60 }, xp: 30, level: 4, unspentPoints: 2, ...over };
}

function club(squad: Player[], over: Partial<DrillClub> = {}): DrillClub {
  return {
    squad,
    facilities: (['trainingPaddock', 'weightsRoom', 'teamGym', 'videoRoom', 'coachsOffice', 'physioCentre'] as FacilityDefId[]).map(defId => ({ defId })),
    balance: { electrolytes: 100, smarts: 100, snags: 0 },
    away: new Set(),
    ...over,
  };
}

function preview(c: DrillClub, drillId: DrillId, ids: string[]): DrillPreview {
  const r = previewDrill(c, drillId, ids);
  if (!r.ok) throw new Error(r.message);
  return r.preview;
}

/** A career-shaped holder for applyDrill, with its balances. */
function career(c: DrillClub): Pick<GameState, 'squad' | 'clubLoop'> {
  return { squad: [...c.squad], clubLoop: { ...openClubLoop(1), ...c.balance } };
}

beforeEach(() => { createNewGame('Drills', 964); });

describe('drill catalogue (#964)', () => {
  it('matches the Stage 1 table: building, price and effect', () => {
    expect(DRILLS.map(d => [FACILITY_CATALOG[d.building].name, d.name, d.cost, d.effect])).toEqual([
      ['Outdoor Court', 'Chase the Ute', { electrolytes: 8 }, { kind: 'stat', stat: 'speed', gain: 0.5 }],
      ['Outdoor Court', 'Hot Potato', { electrolytes: 4, smarts: 4 }, { kind: 'stat', stat: 'handling', gain: 0.5 }],
      ['Weights Room', 'Milk Crate Max-Out', { electrolytes: 8 }, { kind: 'stat', stat: 'strength', gain: 0.5 }],
      ['Home Court', 'The Stairwell of Regret', { electrolytes: 8 }, { kind: 'stat', stat: 'stamina', gain: 0.5 }],
      ['Film Room', 'Pause It There, Gaz', { smarts: 8 }, { kind: 'stat', stat: 'hoopsIQ', gain: 0.5 }],
      ['Shooting Cage', 'Shoot It Past the Bins', { smarts: 8 }, { kind: 'stat', stat: 'shooting', gain: 0.5 }],
      ['Physio Centre', 'Ice baths', { electrolytes: 8 }, { kind: 'recovery', weeks: 1 }],
    ]);
    expect(drillsFor('academy')).toEqual([]);
    expect(drillsFor('scoutOffice')).toEqual([]);
    expect(drillsFor('trainingPaddock').map(d => d.id)).toEqual(['chaseTheUte', 'hotPotato']);
  });

  it('takes 3, 4 and 5 players by the building\'s level, and 2 in the Tin Shed', () => {
    const squad = Array.from({ length: 6 }, (_, i) => mkPlayer(`p${i}`, { position: 'C' }));
    const ids = squad.map(p => p.id);
    const run = (n: number, facilities: DrillClub['facilities'], drill: DrillId = 'milkCrateMaxOut') => previewDrill(club(squad, { facilities }), drill, ids.slice(0, n));
    for (const level of [1, 2, 3] as const) {
      const at = [{ defId: 'weightsRoom' as const, level }];
      expect(run(level + 2, at).ok).toBe(true);
      expect(run(level + 3, at)).toMatchObject({ ok: false, reason: 'selection', message: `Pick one to ${['three', 'four', 'five'][level - 1]} different players.` });
    }
    expect(drillPlaces([], drillDef('milkCrateMaxOut')!)).toBe(0);
    expect(run(2, [], 'stairwellOfRegret')).toMatchObject({ ok: true });
    expect(run(3, [], 'stairwellOfRegret')).toMatchObject({ ok: false, message: 'Pick one to two different players.' });
    expect(run(5, [{ defId: 'grandstand', level: 3 }], 'stairwellOfRegret').ok).toBe(true);
  });

  it('unlocks with any placed copy, locks when the last goes, and costs the same at every level', () => {
    const squad = [mkPlayer('a')];
    const at = (levels: (1 | 2 | 3)[]) => previewDrill(club(squad, { facilities: levels.map(level => ({ defId: 'weightsRoom', level })) }), 'milkCrateMaxOut', ['a']);
    expect(at([])).toMatchObject({ ok: false, reason: 'locked', message: 'Build a Weights Room to unlock Milk Crate Max-Out.' });
    const one = at([1]), three = at([3]), two = at([1, 2]);
    expect(one.ok && three.ok && two.ok).toBe(true);
    expect(three).toEqual(one);
    expect(two).toEqual(one);
  });
});

describe('who can train', () => {
  it('needs a fit player with the club, on one of his four shown stats, under its ceiling; a suspension is fine', () => {
    const fit = mkPlayer('fit', { suspendedWeeks: 2 });
    const injured = mkPlayer('injured', { injuredWeeks: 3 });
    const away = mkPlayer('away');
    const capped = mkPlayer('capped', { stats: { ...fit.stats, speed: 60 } });
    const forward = mkPlayer('forward');
    const c = club([fit, injured, away, capped, forward], { away: new Set(['away']) });
    expect(drillCandidates(c, 'chaseTheUte').map(r => [r.player.id, r.block])).toEqual([
      ['fit', null], ['injured', 'injured'], ['away', 'away'], ['capped', 'at-ceiling'], ['forward', null],
    ]);
    // A lock (forward) shows strength, stamina, speed and Hoops IQ, never handling.
    expect(drillBlock(c, drillDef('hotPotato')!, forward)).toBe('not-shown');
    expect(drillBlock(c, drillDef('hotPotato')!, forward)).toBe('not-shown');
    expect(drillBlock(c, drillDef('hotPotato')!, mkPlayer('half', { position: 'SG', ceilings: { handling: 30, shooting: 30, hoopsIQ: 60, speed: 60 } }))).toBeNull();
    const refused = previewDrill(c, 'chaseTheUte', ['fit', 'injured', 'capped']);
    expect(refused).toMatchObject({ ok: false, reason: 'ineligible', blocked: [{ playerId: 'injured', block: 'injured' }, { playerId: 'capped', block: 'at-ceiling' }] });
    expect(refused.ok || refused.message).toBe('Player injured: Injured. Player capped: At his Speed ceiling.');
    expect(previewDrill(c, 'chaseTheUte', ['away'])).toMatchObject({ ok: false, reason: 'ineligible', blocked: [{ playerId: 'away', block: 'away' }] });
  });

  it('reads away players from the career', () => {
    const state = getState();
    expect(drillClub(state)).toMatchObject({ squad: state.squad, facilities: state.facilities, balance: { electrolytes: 0, smarts: 0, snags: 0 } });
    expect(drillClub(state).away.size).toBe(0);
  });

  it('takes one to three different squad players', () => {
    const squad = ['a', 'b', 'c', 'd'].map(id => mkPlayer(id));
    const c = club(squad);
    for (const ids of [[], ['a', 'b', 'c', 'd'], ['a', 'a'], ['a', 'nobody']]) {
      expect(previewDrill(c, 'chaseTheUte', ids)).toMatchObject({ ok: false, reason: 'selection' });
    }
    expect(previewDrill(c, 'nope' as DrillId, ['a'])).toMatchObject({ ok: false, reason: 'unknown' });
  });
});

describe('the gain', () => {
  it('scales by age and by room under eight, from the issue examples', () => {
    const full = { speed: 50, strength: 50, stamina: 50, handling: 20, shooting: 20, hoopsIQ: 50 };
    expect(drillGain(mkPlayer('a', { age: 20 }), 'speed', 0.5)).toBe(0.75);
    expect(drillGain(mkPlayer('a', { age: 29 }), 'speed', 0.5)).toBe(0.3);
    expect(drillGain(mkPlayer('a', { age: 25, stats: { ...full, speed: 56 } }), 'speed', 0.5)).toBe(0.25);
    expect(drillGain(mkPlayer('a', { age: 25 }), 'speed', 0.5)).toBe(0.5);
    // 0.5 × 0.25 = 0.125 rounds to hundredths.
    expect(drillGain(mkPlayer('a', { age: 33 }), 'speed', 0.5)).toBe(0.13);
  });

  it('gives at least 0.01 where there is room, never passes the ceiling, and nothing at it', () => {
    const near = (speed: number, age = 31) => mkPlayer('a', { age, stats: { speed, strength: 50, stamina: 50, handling: 20, shooting: 20, hoopsIQ: 50 } });
    expect(drillGain(near(59.9), 'speed', 0.5)).toBe(0.01);
    expect(drillGain(near(59.996, 20), 'speed', 0.5)).toBeCloseTo(0.004, 10);
    expect(drillGain(near(60), 'speed', 0.5)).toBe(0);
    const c = club([near(59.996, 20)]);
    expect(preview(c, 'chaseTheUte', ['a']).players[0]!.after).toBe(60);
  });

  it('one price however many players, and the debit and stat changes land together', () => {
    const squad = [mkPlayer('a', { age: 20 }), mkPlayer('b', { age: 29 }), mkPlayer('c')];
    const c = club(squad);
    const one = preview(c, 'chaseTheUte', ['a']);
    const three = preview(c, 'chaseTheUte', ['a', 'b', 'c']);
    expect(one.cost).toEqual(three.cost);
    expect(three.balanceAfter).toEqual({ electrolytes: 92, smarts: 100, snags: 0 });
    expect(three.players.map(p => [p.playerId, p.stat, p.before, p.gain, p.after])).toEqual([
      ['a', 'speed', 50, 0.75, 50.75], ['b', 'speed', 50, 0.3, 50.3], ['c', 'speed', 50, 0.5, 50.5],
    ]);
    const after = applyDrill(career(c), three);
    expect(after.clubLoop).toMatchObject({ electrolytes: 92, smarts: 100, snags: 0 });
    expect(after.squad.map(p => p.stats.speed)).toEqual([50.75, 50.3, 50.5]);
    // No XP, levels or level points move; other stats and players are untouched.
    for (const [i, p] of after.squad.entries()) {
      expect({ ...p, stats: { ...p.stats, speed: squad[i]!.stats.speed } }).toEqual(squad[i]);
    }
  });

  it('repeat sessions shrink the gain as room runs out and stop at the ceiling', () => {
    let state = career(club([mkPlayer('a', { stats: { speed: 57, strength: 50, stamina: 50, handling: 20, shooting: 20, hoopsIQ: 50 } })],
      { balance: { electrolytes: 1000, smarts: 0, snags: 0 } }));
    const gains: number[] = [];
    for (;;) {
      const r = previewDrill(club(state.squad as Player[], { balance: state.clubLoop }), 'chaseTheUte', ['a']);
      if (!r.ok) { expect(r.reason).toBe('ineligible'); break; }
      gains.push(r.preview.players[0]!.gain);
      state = applyDrill(state, r.preview);
      expect(state.squad[0]!.stats.speed).toBeLessThanOrEqual(60);
    }
    expect(gains.slice(0, 3)).toEqual([0.19, 0.18, 0.16]);
    expect(gains[gains.length - 1]).toBeLessThanOrEqual(0.01);
    expect(gains.every((g, i) => i === 0 || g <= gains[i - 1]!)).toBe(true);
    expect(state.squad[0]!.stats.speed).toBe(60);
    expect(state.clubLoop.electrolytes).toBe(1000 - 8 * gains.length);
  });

  it('is pure: the same career gives the same preview, and previewing changes nothing', () => {
    const squad = [mkPlayer('a'), mkPlayer('b')];
    const c = club(squad);
    const before = JSON.stringify(c.squad);
    expect(samePreview(preview(c, 'milkCrateMaxOut', ['a', 'b']), preview(club(squad), 'milkCrateMaxOut', ['a', 'b']))).toBe(true);
    expect(JSON.stringify(c.squad)).toBe(before);
    expect(samePreview(preview(c, 'milkCrateMaxOut', ['a']), preview(c, 'milkCrateMaxOut', ['a', 'b']))).toBe(false);
  });
});

describe('currency', () => {
  it('Hot Potato takes both currencies, and too little of either refuses', () => {
    const half = mkPlayer('h', { position: 'SG', ceilings: { handling: 30, shooting: 30, hoopsIQ: 60, speed: 60 } });
    expect(preview(club([half], { balance: { electrolytes: 4, smarts: 4, snags: 0 } }), 'hotPotato', ['h']).balanceAfter)
      .toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    for (const balance of [{ electrolytes: 8, smarts: 3, snags: 0 }, { electrolytes: 3, smarts: 8, snags: 0 }]) {
      expect(previewDrill(club([half], { balance }), 'hotPotato', ['h'])).toMatchObject({ ok: false, reason: 'funds', message: 'Hot Potato costs 4 Protein and 4 Electrolytes.' });
    }
    expect(previewDrill(club([half], { balance: { electrolytes: 100, smarts: 7, snags: 99 } }), 'pauseItThereGaz', ['h']))
      .toMatchObject({ ok: false, reason: 'funds', message: 'Pause It There, Gaz costs 8 Electrolytes.' });
  });
});

describe('Ice baths', () => {
  it('takes injured players with the club and takes a week off each, down to zero, whatever their age or ceilings', () => {
    const long = mkPlayer('long', { injuredWeeks: 4, age: 34 });
    const short = mkPlayer('short', { injuredWeeks: 1, stats: { speed: 60, strength: 60, stamina: 60, handling: 20, shooting: 20, hoopsIQ: 60 } });
    const fit = mkPlayer('fit');
    const away = mkPlayer('away', { injuredWeeks: 2 });
    const c = club([long, short, fit, away], { away: new Set(['away']) });
    expect(drillCandidates(c, 'iceBaths').map(r => r.block)).toEqual([null, null, 'not-injured', 'away']);
    const p = preview(c, 'iceBaths', ['long', 'short']);
    expect(p.players.map(x => [x.stat, x.before, x.after, x.gain])).toEqual([[null, 4, 3, 1], [null, 1, 0, 1]]);
    const after = applyDrill(career(c), p);
    expect(after.squad.map(x => x.injuredWeeks)).toEqual([3, 0, 0, 2]);
    expect(after.squad.map(x => x.stats)).toEqual(c.squad.map(x => x.stats));
    expect(after.clubLoop.electrolytes).toBe(92);
  });
});

it.each([
  ['local', 8, 4, 6],
  ['championship', 10, 5, 8],
  ['premier', 12, 6, 9],
] as const)('prices both currencies and sponsor discounts in %s', (tier, full, half, dazza) => {
  const chase = drillDef('chaseTheUte')!;
  expect(drillCost(chase).electrolytes).toBe(8);
  expect(drillPriceView(chase, { tier })).toMatchObject({ cost: { electrolytes: full }, was: null });
  expect(drillCost(drillDef('hotPotato')!, { tier })).toEqual({ electrolytes: half, smarts: half, snags: 0 });
  const c = club([mkPlayer('fit')], { tier, perkPrice: { chaseTheUte: 6, iceBaths: 4 } });
  expect(drillPriceView(drillDef('iceBaths')!, c)).toMatchObject({ cost: { electrolytes: half }, was: { electrolytes: full } });
  const session = preview(c, chase.id, ['fit']);
  expect(session).toMatchObject({ cost: { electrolytes: dazza }, usualCost: { electrolytes: full } });
  expect(applyDrill(career(c), session).clubLoop.electrolytes).toBe(100 - dazza);
  expect(previewDrill({ ...c, balance: { ...c.balance, electrolytes: dazza - 1 } }, chase.id, ['fit']))
    .toMatchObject({ ok: false, reason: 'funds' });
});
