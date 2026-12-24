import { afterEach, describe, expect, it } from 'vitest';
import { migrateState, __setStorage, __unlockSaves, importIntoSlot, slotKey, writeSlot } from '../../src/core/save';
import { careerFixture } from '../helpers/playerCareer';
import type { GameState } from '../../src/core/state';
import { validatePlayerPopulation } from '../../src/systems/playerCareer';

afterEach(() => __setStorage(null));

describe('v30 population save boundary', () => {
  it.each([
    (s: GameState) => { delete s.squad[0]!.clubHistory; },
    (s: GameState) => { s.squad[0]!.clubHistory!.spells[0]!.clubId = 'unknown'; },
    (s: GameState) => { s.squad[0]!.clubHistory!.spells[0]!.clubId = s.league.clubs.find(c => c.squad)!.id; },
    (s: GameState) => { s.squad[0]!.clubHistory!.spells[0]!.start.week = 0; },
    (s: GameState) => { s.squad[0]!.clubHistory!.spells[0]!.start.season = 2; },
    (s: GameState) => { s.freeAgents[0]!.clubHistory!.spells = s.squad[0]!.clubHistory!.spells; },
    (s: GameState) => { s.playerPopulation.shortlistIds.push(s.squad[0]!.id); },
    (s: GameState) => { s.playerPopulation.shortlistIds.push(s.playerPopulation.shortlistIds[0]!); },
    (s: GameState) => { s.playerPopulation.nextPlayerOrdinal = 0; },
    (s: GameState) => { s.playerPopulation.lastMarketIntakeSeason = 2; },
    (s: GameState) => { s.playerPopulation.lastAcademyIntakeSeason = -1; },
    (s: GameState) => { s.squad[0]!.clubHistory!.academyDiscountUsed = false; },
  ])('rejects invalid ownership/history/population without editing an occupied save', mutate => {
    const bytes = new Map<string, string>();
    __setStorage({ getItem: k => bytes.get(k) ?? null, setItem: (k,v) => { bytes.set(k,v); }, removeItem: k => { bytes.delete(k); } });
    __unlockSaves(); const s = careerFixture(); writeSlot(1, s);
    const original = bytes.get(slotKey(1)); const invalid = structuredClone(s); mutate(invalid);
    expect(validatePlayerPopulation(invalid)).not.toBeNull();
    expect(migrateState(invalid).ok).toBe(false);
    expect(importIntoSlot(JSON.stringify(invalid), 1)).toBeNull();
    expect(bytes.get(slotKey(1))).toBe(original);
  });
});

import { archiveRetirees, closeClubSpell, openClubSpell } from '../../src/systems/playerCareer';

it('rejects a second player-club roster instead of treating it as another canonical owner', () => {
  const s = careerFixture();
  const p = openClubSpell(s.freeAgents[0]!, s.clubId, s, 'signing');
  s.freeAgents = s.freeAgents.slice(1); s.playerPopulation.shortlistIds = s.freeAgents.map(p => p.id);
  s.league.clubs[0]!.squad = [p];
  expect(validatePlayerPopulation(s)).not.toBeNull();
});

it('rejects overlapping spells, malformed dates, fee metadata and multiple open spells', () => {
  const s = careerFixture(); const p = s.squad[0]!;
  const released = closeClubSpell(p, { season: 1, week: 2 }, 'release');
  const returned = openClubSpell(released, 'player', { season: 1, week: 3 }, 'signing');
  s.week = 4; s.squad[0] = returned;
  expect(validatePlayerPopulation(s)).toBeNull();
  const history = returned.clubHistory!;
  for (const spells of [
    [{ ...history.spells[0]!, end: { season: 1, week: 4 } }, history.spells[1]!],
    [{ ...history.spells[0]!, transferFee: -1 }, history.spells[1]!],
    [{ ...history.spells[0]!, end: { season: 1, week: 1.5 } }, history.spells[1]!],
    [history.spells[1]!, history.spells[1]!],
  ]) {
    expect(validatePlayerPopulation({ ...s, squad: [{ ...returned, clubHistory: { ...history, spells } }, ...s.squad.slice(1)] })).not.toBeNull();
  }
});

it('archives cannot collide, carry future retirement dates, open spells or malformed progression', () => {
  const s = careerFixture(); const p = s.squad[0]!;
  const archived = archiveRetirees({ ...s, squad: s.squad.slice(1) }, [p], s);
  for (const patch of [
    { id: s.squad[1]!.id }, { retiredAt: { season: 2, week: 1 } }, { retiredAt: { season: 1, week: 0 } },
    { clubHistory: p.clubHistory }, { xp: -1 }, { level: 0 }, { unspentPoints: 1.5 }, { stats: {} }, { ceilings: {} }, { traits: [{ id: 'made-up', level: 1 }] },
  ]) {
    const invalid = { ...archived, playerPopulation: { ...archived.playerPopulation, retired: [{ ...archived.playerPopulation.retired[0]!, ...patch }] } } as GameState;
    expect(migrateState(invalid).ok).toBe(false);
  }
});
