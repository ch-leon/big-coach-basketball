// Stage 4's gear catalogue and grantGear (#1006, docs/specs/club-loop-stage-4.md,
// The first set and Where gear comes from).
import { describe, expect, it } from 'vitest';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, openGear, SAVE_VERSION, type GameState } from '../../src/core/state';
import { GEAR, GEAR_IDS, GEAR_SOURCE_TEXT, GEAR_SOURCES, gearDef, WHITE_BOOTS_PAYS_A_SEASON } from '../../src/data/gear';
import { grantGear } from '../../src/systems/gear';

describe('the first set', () => {
  it('lists every item with its own source', () => {
    expect(GEAR.map(g => [g.name, g.kind, g.source])).toEqual([
      ['The Noggin Bucket', 'headgear', 'openCupTie'],
      ['The Quiet Mouthguard', 'odd', 'breakTheLine'],
      ['White Boots', 'boots', 'micksInvitational'],
      ['The Moon Boot', 'boots', 'longInjury'],
      ["Old Bluey's Scrum Cap", 'headgear', 'leagueTitle'],
      ['Sports Store Specials', 'boots', 'sportsStoreSponsor'],
      ['Industrial Strapping Tape', 'odd', 'physioClinicSponsor'],
      ["Nan's Scarf", 'odd', 'showAndTell'],
      ['Gold Laces', 'boots', 'minorPremiership'],
      ["Kev's Last Pair", 'boots', 'kevSession'],
      ['The Go-Fasters', 'boots', 'openCupTitle'],
    ]);
    expect(GEAR.map(g => g.id)).toEqual([...GEAR_IDS]);
    expect(GEAR.map(g => g.source)).toEqual([...GEAR_SOURCES]);
    expect(Object.keys(GEAR_SOURCE_TEXT)).toEqual([...GEAR_SOURCES]);
    expect(GEAR.every(g => g.effect.length > 0 && gearDef(g.id) === g)).toBe(true);
    expect(WHITE_BOOTS_PAYS_A_SEASON).toBe(2);
  });
});

/** A career on season 2, calendar count 5. */
function career(): GameState {
  const s = createNewGame('Kit FC', 1006);
  return { ...s, season: 2, clubLoop: { ...s.clubLoop, gear: openGear(2) },
    competitions: { ...s.competitions, calendar: { elapsedIntervals: 5 } } as unknown as NonNullable<GameState['competitions']> };
}

describe('grantGear', () => {
  it('puts the item in the kit bag, unworn, at the slot the career is on, with its source', () => {
    const s = career();
    const before = JSON.stringify(s);
    const r = grantGear(s, 'nogginBucket', 'openCupTie');
    expect(r.alreadyOwned).toBe(false);
    expect(r.state.clubLoop.gear).toEqual({ ...openGear(2),
      owned: [{ gearId: 'nogginBucket', season: 2, elapsedIntervals: 5, source: 'openCupTie' }] });
    // Nothing else changes, and the career it was given is untouched.
    expect({ ...r.state, clubLoop: { ...r.state.clubLoop, gear: openGear(2) } }).toEqual(s);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('adds an item once and reports alreadyOwned the second time, with the career unchanged', () => {
    const once = grantGear(career(), 'whiteBoots', 'micksInvitational').state;
    const twice = grantGear(once, 'whiteBoots', 'micksInvitational');
    expect(twice.alreadyOwned).toBe(true);
    expect(twice.state).toBe(once);
    // Another source for an owned item hands out nothing either.
    expect(grantGear(once, 'whiteBoots', 'leagueTitle')).toEqual({ state: once, alreadyOwned: true });
  });

  it('keeps items in the order they arrived', () => {
    let s = career();
    for (const g of [...GEAR].reverse()) s = grantGear(s, g.id, g.source).state;
    expect(s.clubLoop.gear.owned.map(o => o.gearId)).toEqual([...GEAR_IDS].reverse());
  });

  it('counts a career with no calendar as count 0, and leaves a career the save boundary accepts', () => {
    const s = createNewGame('Kit FC', 1006);
    const r = grantGear(s, 'scrumCap', 'leagueTitle');
    expect(r.state.clubLoop.gear.owned).toEqual([{ gearId: 'scrumCap', season: 1, elapsedIntervals: 0, source: 'leagueTitle' }]);
    expect(validateInput(r.state as never, SAVE_VERSION)).toBeNull();
  });
});
