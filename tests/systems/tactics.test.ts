// tests/systems/tactics.test.ts — team tactics on the Lineup screen (N11 item 1):
// the coach's offence and defence live on the lineup, survive Auto pick and
// the day's resolve, and ride on the sheet into the match. Untouched, a side plays
// Balanced / Man to man exactly as before.
import { describe, it, expect } from 'vitest';
import { createNewGame, SAVE_VERSION } from '../../src/core/state';
import { migrateState } from '../../src/core/save';
import { autoPick, resolveLineup, setTactics, validTactics } from '../../src/systems/lineup';
import { teamSheetFromSquad } from '../../src/match/club/sheets';
import { teamSheetFromRival } from '../../src/match/club/sheets';
import { runMatch } from '../../src/match/club/match';
import { DEFAULT_TACTICS, tacticsLabel, type TeamTactics } from '../../src/match/club/plans';

const game = () => createNewGame('Tactics FC', 21);
const sheetWith = (tactics?: TeamTactics) => {
  const s = game();
  const lineup = tactics ? setTactics(s.lineup, tactics) : s.lineup;
  return teamSheetFromSquad(s.squad, 'player', s.clubName, ['#111', '#eee'], resolveLineup(lineup, s.squad));
};

describe('team tactics (N11.1)', () => {
  it('a new club plays Balanced / Man to man; picks change one half of the plan at a time', () => {
    const s = game();
    expect(s.lineup.tactics).toEqual(DEFAULT_TACTICS);
    const a = setTactics(s.lineup, { offence: 'perimeter' });
    expect(a.tactics).toEqual({ offence: 'perimeter', defence: 'man' });
    expect(setTactics(a, { defence: 'zone' }).tactics).toEqual({ offence: 'perimeter', defence: 'zone' });
    expect(setTactics(a, { offence: 'perimeter' })).toBe(a); // no change, same object
    expect(validTactics({ offence: 'nonsense' as never, defence: 'man' })).toEqual(DEFAULT_TACTICS);
  });

  it('Auto pick and the day’s resolve keep the coach’s presets', () => {
    const s = game();
    const picked = setTactics(s.lineup, { offence: 'inside', defence: 'press' });
    expect(autoPick(s.squad, picked.rotation, picked.tactics).tactics).toEqual({ offence: 'inside', defence: 'press' });
    const day = resolveLineup(picked, s.squad);
    expect(day.tactics).toEqual({ offence: 'inside', defence: 'press' });
    expect(day.changed).toBe(false);
  });

  it('a lineup with presets it does not know is put back to Balanced / Man to man on the day, once', () => {
    const s = game();
    const bad = { ...s.lineup, tactics: { offence: 'route-one', defence: 'man' } as never };
    const day = resolveLineup(bad, s.squad);
    expect(day.tactics).toEqual(DEFAULT_TACTICS);
    expect(day.changed).toBe(true);
    expect(resolveLineup(day.lineup, s.squad).changed).toBe(false);
  });

  it('the sheet carries the pick, and the pick changes the match', () => {
    expect(sheetWith({ offence: 'perimeter', defence: 'zone' }).tactics).toEqual({ offence: 'perimeter', defence: 'zone' });
    const away = teamSheetFromRival({ id: 'rival-gulls', name: 'Gulls', strength: 60, colors: ['#222', '#ddd'] } as never);
    const plain = runMatch(sheetWith(), away, { seed: 9 });
    const expansive = runMatch(sheetWith({ offence: 'perimeter', defence: 'zone' }), away, { seed: 9 });
    expect(expansive.events.length === plain.events.length && expansive.homeScore === plain.homeScore && expansive.awayScore === plain.awayScore).toBe(false);
  }, 120_000);

  it('a current save keeps the plan it was written with', () => {
    const base = game();
    const raw = JSON.parse(JSON.stringify({ ...base, version: SAVE_VERSION,
      lineup: setTactics(base.lineup, { offence: 'inside', defence: 'press' }),
    }));
    const res = migrateState(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('old save did not load');
    expect(res.state.version).toBe(SAVE_VERSION);
    expect(res.state.lineup.tactics).toEqual({ offence: 'inside', defence: 'press' });
    expect(tacticsLabel(res.state.lineup.tactics)).toMatch(/Inside/);
  });
});
