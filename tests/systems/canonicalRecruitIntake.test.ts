import { createHash } from 'node:crypto';
import { chooseIntakeProfileV1, materializeIntakeProfileV1 } from '../../src/content/career/intakeProfiles.v1';
import { johnSampsonV1 } from '../../src/content/career/johnSampson.v1';
import { makeRng } from '../../src/utils/rng';
import { describe, expect, it } from 'vitest';
import type { GameState, Player } from '../../src/core/state';
import { overallRating, POSITION_GROUPS } from '../../src/data/player';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { bushBusRecruit } from '../../src/systems/missions';
import { archiveRetirees, intakeUnsignedMarket, sampleMarketIntake, validatePlayerPopulation } from '../../src/systems/playerCareer';
import { applyRefresh, previewRefresh } from '../../src/systems/recruitRefresh';
import { applyAnnualYouth, generateProspects } from '../../src/systems/youth';

async function setup(seed = 573): Promise<GameState> {
  const state = await prepareLeagueCareer({ seed, clubName: 'Intake Test' });
  return { ...state, season: 2, week: 1, freeAgents: [], playerPopulation: { ...state.playerPopulation, shortlistIds: [] } };
}

function fixedProfile(player: Player) {
  const { catalogueId, name, age, position, stats, ceilings, traits, injuryRisk } = player;
  return { catalogueId, name, age, position, stats, ceilings, traits, injuryRisk };
}

describe('fixed later-season recruitment', () => {
  it('fills just the annual deficit, with a durable identity and idempotent receipt', async () => {
    const state = await setup();
    const opening = await prepareLeagueCareer({ seed: 573, clubName: 'Intake Test' });
    const retained = opening.freeAgents.slice(0, 10);
    const source = { ...state, freeAgents: retained };
    const next = intakeUnsignedMarket(source);
    const fresh = next.freeAgents.slice(10);
    expect(next.freeAgents.slice(0, 10)).toEqual(retained);
    expect(fresh).toHaveLength(8);
    expect(fresh.map(player => player.import === true)).toEqual([false, false, true, true, true, true, true, true]);
    expect(fresh.every(player => player.catalogueId)).toBe(true);
    expect(next.playerPopulation.catalogue?.admittedIds).toEqual([
      ...source.playerPopulation.catalogue!.admittedIds, ...fresh.map(player => player.catalogueId),
    ]);
    expect(intakeUnsignedMarket(next)).toBe(next);
    expect(intakeUnsignedMarket(source).freeAgents.slice(10).map(fixedProfile)).toEqual(fresh.map(fixedProfile));
    expect(validatePlayerPopulation(next)).toBeNull();
  });

  it('pins admissions when a compatible older AU save first uses the fixed intake', async () => {
    const state = await setup();
    const { catalogue, ...population } = state.playerPopulation;
    const legacy = ({ catalogueId: _id, ...player }: Player): Player => player;
    const next = intakeUnsignedMarket({ ...state, squad: state.squad.map(legacy),
      league: { ...state.league, clubs: state.league.clubs.map(club => club.squad ? { ...club, squad: club.squad.map(legacy) } : club) },
      playerPopulation: population });
    expect(next.freeAgents).toHaveLength(18);
    expect(next.playerPopulation.catalogue?.admittedIds).toEqual(next.freeAgents.map(p => p.catalogueId));
    expect(next.playerPopulation.catalogue?.openingVersion).toBeUndefined();
    expect(validatePlayerPopulation(next)).toBeNull();
    expect(catalogue!.admittedIds).toHaveLength(298);
  });

  it('adds five fixed L3 juniors age 17–19 with the Academy terms only once', async () => {
    const state = await setup();
    state.facilities = [{ defId: 'academy', level: 3, id: 'academy-intake', x: 0, y: 0 }];
    const result = applyAnnualYouth(state);
    expect(result.ok).toBe(true);
    const juniors = result.state.freeAgents;
    expect(juniors).toHaveLength(5);
    for (const p of juniors) {
      expect(p.catalogueId).toBeTruthy();
      expect(p.junior).toBe(true);
      expect(p.age).toBeGreaterThanOrEqual(17);
      expect(p.age).toBeLessThanOrEqual(19);
      expect(p.traits.some(trait => trait.id === 'youngGun')).toBe(true);
      expect(p.clubHistory?.academyDiscountUsed).toBe(false);
    }
    expect(validatePlayerPopulation(result.state)).toBeNull();
    expect(applyAnnualYouth(result.state).state).toBe(result.state);
  });

  it('keeps a scout preview pure and skips previously admitted people after they retire', async () => {
    const state = await setup();
    state.facilities = [{ defId: 'scoutOffice', level: 3, id: 'scout-intake', x: 0, y: 0 }];
    state.clubLoop = { ...state.clubLoop, smarts: 1000 };
    const result = previewRefresh(state);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const preview = result.preview;
    expect(preview.players).toHaveLength(8);
    expect(preview.price).toBe(40);
    expect(preview.players.every(p => p.catalogueId)).toBe(true);
    expect(previewRefresh(state)).toEqual(result);
    expect(state.playerPopulation.catalogue!.admittedIds).toHaveLength(298);
    const confirmed = applyRefresh(state, preview);
    expect(confirmed.freeAgents.map(fixedProfile)).toEqual(preview.players.map(fixedProfile));
    expect(confirmed.playerPopulation.catalogue?.admittedIds).toHaveLength(306);
    expect(validatePlayerPopulation(confirmed)).toBeNull();

    const retired = archiveRetirees({ ...confirmed, freeAgents: [] }, confirmed.freeAgents, confirmed);
    const sameConditions = { ...retired, clubLoop: state.clubLoop };
    const again = previewRefresh(sameConditions);
    expect(again.ok).toBe(true);
    if (!again.ok) throw new Error(again.message);
    const used = new Set(preview.players.map(p => p.catalogueId));
    expect(again.preview.players.every(p => p.catalogueId && !used.has(p.catalogueId))).toBe(true);
  });

  it('finds a fixed Bush Bus recruit within the promised level-three age and position', async () => {
    const state = await setup();
    state.facilities = [{ defId: 'scoutOffice', level: 3, id: 'scout-intake', x: 0, y: 0 }];
    const player = state.squad[0]!;
    const out = { missionId: 'bushBus', playerId: player.id, playerName: player.name, season: 2,
      leftAt: 5, weeksToGo: 1, ask: 'forwards', smartsPaid: 16, recruitTerms: { target: 61, maxAge: 21 } } as const;
    const found = bushBusRecruit(state, out);
    expect(found.player.catalogueId).toBeTruthy();
    expect(found.playerPopulation.catalogue?.admittedIds).toContain(found.player.catalogueId);
    expect(POSITION_GROUPS[found.player.position]).toBe('forwards');
    expect(found.player.age).toBeLessThanOrEqual(21);
    expect(overallRating(found.player)).toBeGreaterThanOrEqual(39);
    expect(overallRating(found.player)).toBeLessThanOrEqual(83);
    expect(bushBusRecruit(state, out)).toEqual(found);
    const changed = { ...state, facilities: [], reputation: 100 };
    expect(bushBusRecruit(changed, out)).toEqual(found);
    const { recruitTerms: _terms, ...legacyTrip } = out;
    expect(bushBusRecruit(state, legacyTrip).player.catalogueId).toBeUndefined();
  });
});

describe('version-one intake stock', () => {
  it('pins the names, attributes, traits and potential of the fixed extension keys', () => {
    const rng = makeRng(1151);
    const samples = [52, 61, 68.5, 75.5].flatMap(target =>
      Array.from({ length: 100 }, () => sampleMarketIntake(rng, target)));
    for (const level of [0, 1, 2, 3]) {
      for (let i = 0; i < 25; i++) {
        samples.push(...generateProspects(rng, level).map(player => ({ player, cohort: { kind: 'academy', level } } as const)));
      }
    }
    const profiles = samples.map((sample, index) => fixedProfile(materializeIntakeProfileV1(sample, index % 9)));
    const digest = createHash('sha256').update(JSON.stringify(profiles)).digest('hex');
    expect(digest).toBe('2e4dd5d475d2d44fbfa3f59c6ff2c9f7c812cfe0ad5123656a24b6c1b5d1aedf');
  });

  it('extends a thin bucket without reusing a player or changing the entry role', () => {
    const sample = sampleMarketIntake(makeRng(573), 52);
    const admitted = new Set<string>();
    const names = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const player = chooseIntakeProfileV1(sample, 573, admitted, names);
      expect(admitted.has(player.catalogueId)).toBe(false);
      expect(player.position).toBe(sample.player.position);
      expect(player.age).toBe(sample.player.age);
      expect(overallRating(player)).toBe(overallRating(sample.player));
      admitted.add(player.catalogueId);
      names.add(player.name);
    }
    expect(admitted.size).toBe(80);
  });

  it('only offers John Sampson on a matching mature draw and uses his fixed entry profile', () => {
    const rng = makeRng(573);
    const names = new Set<string>();
    const admitted = new Set<string>();
    const namedDraws = Array.from({ length: 20000 }, (_, index) => {
      const sample = sampleMarketIntake(rng, 75.5);
      return chooseIntakeProfileV1(sample, index, admitted, names);
    }).filter(player => player.catalogueId === johnSampsonV1.id);
    expect(namedDraws.length).toBeGreaterThan(0);
    expect(namedDraws.every(player => player.name === 'John Sampson' && player.age === 24
      && player.position === 'SF' && overallRating(player) === 84)).toBe(true);
    for (const player of namedDraws) expect(fixedProfile(player)).toEqual(fixedProfile(namedDraws[0]!));
  });
});
