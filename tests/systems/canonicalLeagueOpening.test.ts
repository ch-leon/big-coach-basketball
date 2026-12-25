import { describe, expect, it } from 'vitest';
import { CAPTAIN_ID, OPENING_CATALOGUE, RIVAL_REGULARS } from '../../src/content/career/playerCatalogue';
import { exportSave, importSave } from '../../src/core/save';
import { overallRating } from '../../src/data/player';
import { prepareLeagueCareer, type LeagueCareerOptions } from '../../src/systems/leagueCareerSetup';
import { archiveRetirees, validatePlayerPopulation } from '../../src/systems/playerCareer';

const prepare = (options: Partial<LeagueCareerOptions> = {}) => prepareLeagueCareer({ clubName: 'Seed Test', seed: 19, ...options });

describe('canonical League Career openings', () => {
  it('records the selected fixed players, deals different clubs and saves identities', async () => {
    const opening = await prepare();
    const same = await prepare();
    const other = await prepare({ seed: 27, difficulty: 'hard' });
    expect(opening.squad).toEqual(same.squad);
    expect(opening.squad.map(p => p.catalogueId)).not.toEqual(other.squad.map(p => p.catalogueId));
    expect(opening.freeAgents).toHaveLength(18); // twelve locals and six imports
    expect(opening.freeAgents.every(p => overallRating(p) < 82)).toBe(true);
    const players = [...opening.squad, ...opening.freeAgents, ...opening.league.clubs.flatMap(club => club.squad ?? [])];
    const ids = players.map(p => p.catalogueId);
    expect(new Set(ids).size).toBe(298);
    expect(opening.playerPopulation.catalogue).toEqual({ openingVersion: 1, openingSeed: 19, intakeVersion: 1, admittedIds: expect.any(Array) });
    expect([...opening.playerPopulation.catalogue!.admittedIds].sort()).toEqual([...ids].sort()); // imports are admitted last
    const captain = opening.squad.find(p => p.id === opening.lineup.captain);
    expect(captain?.catalogueId).toBe(CAPTAIN_ID);
    expect(other.squad.find(p => p.id === other.lineup.captain)?.stats).toEqual(captain?.stats);
    for (const club of opening.league.clubs) {
      if (club.id !== opening.clubId) expect(club.squad?.some(p => p.catalogueId === RIVAL_REGULARS[club.id])).toBe(true);
    }
    const fromIntake = new Set(opening.freeAgents.slice(12));
    expect([...fromIntake].every(p => p.import)).toBe(true);
    for (const p of players) if (!fromIntake.has(p)) expect(p.stats).toEqual(OPENING_CATALOGUE.find(entry => entry.id === p.catalogueId)?.stats);
    const restored = importSave(exportSave(opening));
    expect(restored.ok && restored.state.playerPopulation.catalogue).toEqual(opening.playerPopulation.catalogue);
    const captainId = opening.squad[0]!.catalogueId!;
    opening.freeAgents[0]!.catalogueId = captainId;
    expect(validatePlayerPopulation(opening)).toMatch(/catalogue ownership/i);
  });

  it('can show the same fixed person in Recruit or on a rival roster in different openings', async () => {
    const market = new Set<string>();
    const rivals = new Set<string>();
    for (let seed = 1; seed <= 48; seed++) {
      const opening = await prepare({ seed });
      for (const player of opening.freeAgents) market.add(player.catalogueId!);
      for (const club of opening.league.clubs) for (const player of club.squad ?? []) rivals.add(player.catalogueId!);
    }
    expect([...market].filter(id => rivals.has(id)).length).toBeGreaterThan(4);
  });

  it('keeps the same opening competition schedule when the roster settings vary', async () => {
    const easy = await prepare({ difficulty: 'easy' });
    const hard = await prepare({ difficulty: 'hard' });
    expect(easy.squad).not.toEqual(hard.squad);
    expect(easy.competitions?.instances).toEqual(hard.competitions?.instances);
  });

  it('retains admissions and identity when a player retires', async () => {
    const opening = await prepare();
    const captain = opening.squad.find(p => p.catalogueId === CAPTAIN_ID)!;
    const state = { ...opening, squad: opening.squad.filter(p => p.id !== captain.id) };
    const retired = archiveRetirees(state, [captain], { season: 1, week: 1 });
    expect(retired.playerPopulation.retired[0]).toMatchObject({ id: captain.id, catalogueId: CAPTAIN_ID });
    expect(retired.playerPopulation.catalogue?.admittedIds).toContain(CAPTAIN_ID);
    expect(validatePlayerPopulation(retired)).toBeNull();
    retired.freeAgents[0]!.catalogueId = CAPTAIN_ID;
    expect(validatePlayerPopulation(retired)).toMatch(/catalogue ownership/i);
  });
});
