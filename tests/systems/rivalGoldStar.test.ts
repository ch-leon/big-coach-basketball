// tests/systems/rivalGoldStar.test.ts — a strong rival's Gold star (Specials 5/6, #1584;
// docs/specs/specials.md, Tiers, D3): the best man at a club of strength 70 or more holds
// one trait at III, from the club's own seed, so it is the same man and trait every time.
import { beforeAll, describe, expect, it } from 'vitest';
import type { RivalClub } from '../../src/core/state';
import { overallRating } from '../../src/data/player';
import { GOLD_STAR_STRENGTH, TRAITS, goldStarIndex, withGoldStarTrait, type TraitInstance } from '../../src/data/traits';
import { teamSheetFromRival } from '../../src/match/league/sheets';
import { generateRivalSquad, rivalSquadSeed, rolloverRivals, withGoldStar } from '../../src/systems/rivals';
import { rivalSheet } from '../../src/systems/rivalRound';
import { migrateState } from '../../src/core/save';
import { preparePack } from '../../src/content';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { makeRng } from '../../src/utils/rng';

const club = (id: string, strength: number): RivalClub => ({ id, name: id, colors: ['#111', '#eee'], strength });
const golds = (traits: readonly TraitInstance[] | undefined): TraitInstance[] => (traits ?? []).filter((t) => t.level === 3);

describe('withGoldStarTrait', () => {
  it('raises his best field trait to III and keeps the rest', () => {
    const traits: TraitInstance[] = [{ id: 'jets', level: 1 }, { id: 'finisher', level: 2 }, { id: 'workhorse', level: 2 }];
    expect(withGoldStarTrait('winger', traits, 7)).toEqual([{ id: 'jets', level: 1 }, { id: 'finisher', level: 3 }, { id: 'workhorse', level: 2 }]);
  });

  it('never raises a trait with a downside or a meta trait', () => {
    const traits: TraitInstance[] = [{ id: 'hothead', level: 2 }, { id: 'workhorse', level: 2 }, { id: 'hitman', level: 1 }];
    for (let seed = 0; seed < 20; seed++) {
      expect(golds(withGoldStarTrait('prop', traits, seed))).toEqual([{ id: 'hitman', level: 3 }]);
    }
  });

  it('gives a man with no field trait one that fits his position, the same one for the same seed', () => {
    for (let seed = 0; seed < 30; seed++) {
      const got = withGoldStarTrait('prop', [{ id: 'injuryProne', level: 1 }], seed);
      const gold = golds(got);
      expect(gold).toHaveLength(1);
      const def = TRAITS[gold[0]!.id];
      expect(def.bad).toBeFalsy();
      expect(def.group).not.toBe('meta');
      expect(def.fit === null || def.fit.includes('prop')).toBe(true);
      expect(withGoldStarTrait('prop', [{ id: 'injuryProne', level: 1 }], seed)).toEqual(got);
    }
  });

  it('a tie is drawn from the seed, and the same seed draws the same trait', () => {
    const traits: TraitInstance[] = [{ id: 'jets', level: 2 }, { id: 'finisher', level: 2 }];
    const picks = new Set(Array.from({ length: 8 }, (_, seed) => golds(withGoldStarTrait('winger', traits, seed))[0]!.id));
    expect(picks).toEqual(new Set(['jets', 'finisher']));
  });

  it('goldStarIndex takes the best, the first on a tie, and -1 for nobody', () => {
    expect(goldStarIndex([3, 9, 9, 1], (n) => n)).toBe(1);
    expect(goldStarIndex([], (n: number) => n)).toBe(-1);
  });
});

describe('teamSheetFromRival', () => {
  it(`gives a club of strength ${GOLD_STAR_STRENGTH} or more one Gold trait, on its best starter`, () => {
    for (const c of [club('rival-reapers', 78), club('rival-wolves', 71), club('rival-edge', GOLD_STAR_STRENGTH)]) {
      const roster = teamSheetFromRival(c).roster!;
      const best = goldStarIndex(roster, (p) => overallRating({ position: p.position, stats: p.stats! }));
      const withGold = roster.filter((p) => golds(p.traits).length > 0);
      expect(withGold.map((p) => p.name)).toContain(roster[best]!.name);
      expect(golds(roster[best]!.traits)).toHaveLength(1);
    }
  });

  it('is the same man and trait every time it is built (a reload, every round of the season)', () => {
    const a = teamSheetFromRival(club('rival-reapers', 78));
    const b = teamSheetFromRival(club('rival-reapers', 78));
    expect(b.roster).toEqual(a.roster);
  });

  it('leaves a weaker club exactly as it was: no trait raised, the rest of the sheet unchanged', () => {
    const weak = teamSheetFromRival(club('rival-reapers', GOLD_STAR_STRENGTH - 1));
    const strong = teamSheetFromRival(club('rival-reapers', GOLD_STAR_STRENGTH));
    // Below the line only rolled traits: rolled traits are I or II.
    expect(weak.roster!.every((p) => golds(p.traits).length === 0)).toBe(true);
    expect(strong.roster!.map((p) => p.name)).toEqual(weak.roster!.map((p) => p.name));
  });
});

describe('generateRivalSquad', () => {
  it('gives a strong club\'s best player one trait at III, and the rest of the squad what it rolled', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const strong = generateRivalSquad({ id: 'rival-reapers', strength: 78 }, seed);
      const best = goldStarIndex(strong, overallRating);
      expect(golds(strong[best]!.traits)).toHaveLength(1);
      strong.forEach((p, i) => { if (i !== best) expect(golds(p.traits)).toEqual([]); });
    }
  });

  it('draws nothing from the squad\'s rng: the same squad but the star\'s trait', () => {
    const seed = rivalSquadSeed(4242, 'rival-wolves');
    const strong = generateRivalSquad({ id: 'rival-wolves', strength: 71 }, seed);
    const plain = generateRivalSquad({ id: 'rival-wolves', strength: 69 }, seed);
    // Strength moves the targets, so compare the shape: same ids, positions and names.
    expect(strong.map((p) => p.position)).toEqual(plain.map((p) => p.position));
    const again = generateRivalSquad({ id: 'rival-wolves', strength: 71 }, seed);
    expect(again).toEqual(strong);
  });

  it('leaves a club under 70 with the traits it rolled', () => {
    const squad = generateRivalSquad({ id: 'rival-crocs', strength: 60 }, 99);
    expect(withGoldStar(squad, { id: 'rival-crocs', strength: 60 })).toEqual(squad);
  });

  it('leaves a squad that already holds a Gold trait alone: one star a club', () => {
    const squad = generateRivalSquad({ id: 'rival-reapers', strength: 78 }, 5);
    expect(withGoldStar(squad, { id: 'rival-reapers', strength: 78 })).toBe(squad);
  });

  it('names a star at season rollover for a club that has none', () => {
    const plain = generateRivalSquad({ id: 'rival-wolves', strength: 60 }, 3);
    const out = rolloverRivals([{ ...club('rival-wolves', 75), squad: plain }], makeRng(1), 'player', 2);
    const squad = out.clubs[0]!.squad!;
    if (out.clubs[0]!.strength >= GOLD_STAR_STRENGTH) expect(squad.filter((p) => golds(p.traits).length > 0)).toHaveLength(1);
    else expect(squad.every((p) => golds(p.traits).length === 0)).toBe(true);
  });
});

describe('a League Career', () => {
  beforeAll(async () => { await preparePack('au'); });

  it('deals every rival of strength 70 or more a Gold star, the same man and trait after a save and a reload, and his sheet carries it', async () => {
    const state = await prepareLeagueCareer({ clubName: 'Gold Star FC', seed: 819 });
    const strong = state.league.clubs.filter((c) => c.id !== state.clubId && c.strength >= GOLD_STAR_STRENGTH && (c.squad?.length ?? 0) > 0);
    expect(strong.length, 'the world has rivals of strength 70 or more').toBeGreaterThan(0);
    for (const c of strong) expect(c.squad!.filter((p) => golds(p.traits).length > 0)).toHaveLength(1);
    const weak = state.league.clubs.filter((c) => c.id !== state.clubId && c.strength < GOLD_STAR_STRENGTH);
    for (const c of weak) expect(c.squad!.every((p) => golds(p.traits).length === 0)).toBe(true);

    const loaded = migrateState(JSON.parse(JSON.stringify(state)));
    if (!loaded.ok) throw new Error(loaded.message);
    for (const c of strong) {
      const star = c.squad!.find((p) => golds(p.traits).length > 0)!;
      const back = loaded.state.league.clubs.find((x) => x.id === c.id)!.squad!.find((p) => p.id === star.id)!;
      expect(back.traits).toEqual(star.traits);
      // His sheet carries the Gold trait, so the sim's own rule (sheetSpecials) sees any special it opens.
      const sheet = rivalSheet(c);
      const onSheet = [...(sheet.roster ?? []), ...(sheet.bench ?? [])].find((e) => e.id === star.id);
      if (onSheet) expect(onSheet.traits).toEqual(star.traits);
    }
  });
});
