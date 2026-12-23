// tests/match/league/morale.test.ts — a player's morale in the match: his own
// Handling and Footy IQ, after the rating spread, and never his legs. The last
// block plays the real thing: morale once moved numbers no match read.
import { afterEach, describe, expect, it } from 'vitest';
import { MORALE_EFFECT, moraleFactor, moralePoints, withMorale, withSquadMorale } from '../../../src/data/morale';
import { moraleSheets } from '../../../src/match/league/morale';
import { applyTuning } from '../../../src/match/league/tuning';
import { scenarioSides, sideSheet } from '../../../src/match/balance/measure';
import { LiveSim } from '../../../src/match/league/live';
import { createNewGame, getState, newCardWeek, type GameState } from '../../../src/core/state';
import { startCardWeek } from '../../../src/systems/cardWeek';
import { resolveLineup } from '../../../src/systems/lineup';
import { playerMatchSheet } from '../../../src/systems/playerMatchSheet';

let undo: (() => void) | null = null;
afterEach(() => { undo?.(); undo = null; });

describe('morale on a stat (pure)', () => {
  it('is nothing at neutral and up to 15% either way', () => {
    expect(moraleFactor(50)).toBe(1);
    expect(moraleFactor(100)).toBeCloseTo(1.15);
    expect(moraleFactor(0)).toBeCloseTo(0.85);
    expect(moraleFactor(70)).toBeCloseTo(1.06);
  });
  it('reads as whole points for the player page', () => {
    const stats = { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 80 };
    expect(moralePoints({ morale: 30, stats })).toEqual({ handling: -4, footyIQ: -5 });
    expect(moralePoints({ morale: 90, stats })).toEqual({ handling: 7, footyIQ: 10 });
    expect(moralePoints({ morale: 50, stats })).toEqual({ handling: 0, footyIQ: 0 });
    expect(moralePoints({ morale: 100, stats: { ...stats, handling: 98 } }).handling).toBe(2); // never past 100
  });
});

describe('morale on the sheets', () => {
  it('moves Handling and Footy IQ, starters and bench, and leaves his body alone', () => {
    const flat = withMorale(sideSheet('H', { rating: 60 }), () => 30);
    const other = sideSheet('A', { rating: 60 });
    const [h, a] = moraleSheets(flat, other);
    for (const e of [...h.roster!, ...h.bench!]) {
      expect(e.stats!.handling).toBeCloseTo(56.4);
      expect(e.stats!.footyIQ).toBeCloseTo(56.4);
      expect(e.stats).toMatchObject({ speed: 60, strength: 60, stamina: 60, kicking: 60 });
    }
    expect(a).toBe(other); // no morale on the sheet: the very same sheet
    expect(flat.roster![0]!.stats!.handling).toBe(60); // the sheet passed in is not touched
  });
  it('is each man’s own: one sulker drags nobody else down', () => {
    const sheet = sideSheet('H', { rating: 60 });
    const [h] = moraleSheets(withMorale(sheet, (e) => (e === sheet.roster![3] ? 10 : 50)), sideSheet('A', {}));
    expect(h.roster![3]!.stats!.handling).toBeCloseTo(52.8);
    expect(h.roster![4]!.stats!.handling).toBe(60);
  });
  it('is a knob by name, and off at 0', () => {
    const flat = withMorale(sideSheet('H', { rating: 60 }), () => 30);
    undo = applyTuning({ 'morale.swing': 0 });
    expect(MORALE_EFFECT.swing).toBe(0);
    expect(moraleSheets(flat, flat)[0]).toBe(flat);
  });
  it('can be set on a balance scenario', () => {
    const { home, away } = scenarioSides({ morale: 70 }, {}, 1);
    expect(home.roster!.every((e) => e.morale === 70)).toBe(true);
    expect(away.roster!.every((e) => e.morale === undefined)).toBe(true);
  });
});

describe('morale on the club’s sheet', () => {
  const at = (morale: number, cardWeek = false) => {
    createNewGame('Test FC', 11);
    const s = cardWeek ? startCardWeek(getState(), newCardWeek(573)) : getState();
    const state: GameState = { ...s, squad: s.squad.map((p) => ({ ...p, morale })) };
    return { state, sheet: playerMatchSheet(state, resolveLineup(state.lineup, state.squad), new Set()) };
  };
  it('goes on beside the stats, which every Lineup read still sees as they are', () => {
    const low = at(20).sheet;
    const neutral = at(50).sheet;
    expect([...low.roster!, ...low.bench!].every((e) => e.morale === 20)).toBe(true);
    expect(withMorale(neutral, () => 20)).toEqual(low); // nothing else on the sheet moved, the ratings included
    expect(neutral.roster!.some((e) => 'morale' in e)).toBe(false);
  });
  it('stays off a Card Week sheet', () => {
    const { state, sheet } = at(20, true);
    expect(state.cardWeek).toBeTruthy();
    expect([...sheet.roster!, ...sheet.bench!].some((e) => 'morale' in e)).toBe(false);
  });
  it('leaves a man off the squad’s books alone', () => {
    const sheet = sideSheet('H', {});
    expect(withSquadMorale(sheet, getState().squad)).toEqual(sheet);
  });
});

describe('morale in the match', () => {
  /** Two minutes of play, tick for tick. */
  const play = (home: number, seed: number): string => {
    const sim = new LiveSim(withMorale(sideSheet('H', { rating: 60 }), () => home), sideSheet('A', { rating: 60 }), seed);
    const seen: unknown[] = [];
    while (sim.tick < 2400) { sim.step(); if (sim.tick % 200 === 0) seen.push(sim.snapshot().ball); }
    return JSON.stringify(seen);
  };
  it('changes how it plays: the same seed with cranky and happy sides is a different match', () => {
    for (const seed of [1, 2, 3]) expect(play(10, seed)).not.toBe(play(90, seed));
  });
  it('and a neutral side plays the match it always did', () => {
    expect(play(50, 4)).toBe(play(50, 4));
    undo = applyTuning({ 'morale.swing': 0 });
    const off = play(10, 4);
    undo(); undo = null;
    expect(off).toBe(play(50, 4));
  });
});
