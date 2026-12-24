// #987 review: the board's ask and where it steps up for an eight-club field on Normal,
// the Supporters screen's board line once the count has passed a step mid-season, the
// weekly payout's milestone notice (once, from the slot that reached it), and the
// Office tile that only shows in a club loop career.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { getState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { divisionForClub } from '../../src/data/competitionDivisions';
import { leagueAskStepUp, leagueFinalsTop } from '../../src/systems/board';
import { clubLoopOn } from '../../src/systems/clubLoop';
import { boardAskText } from '../../src/ui/screens/supporters';
import { navTileShown, ScreenRegistry } from '../../src/ui/nav';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));
const repFor = (count: number): number => (count - 300) / 30;
const field = (s: GameState): readonly string[] => {
  const c = s.competitions!;
  return divisionForClub(c.world!, c.instances, s.clubId)!.instance.entrantIds;
};

describe('the board ask in the bottom league (eight clubs, Normal)', () => {
  it('steps up at 1,380, 1,980 and 2,580 supporters, to top 4, 3 and 2', async () => {
    await leagueCareer(42);
    const s = getState();
    expect(new Set(field(s)).size).toBe(8);
    expect(s.settings.difficulty ?? 'normal').toBe('normal');
    const at = (count: number) => ({ ...s, reputation: repFor(count) });
    expect(leagueFinalsTop(at(1200), field(s))).toBe(5);
    expect(leagueAskStepUp(at(1200), field(s))).toEqual({ reputation: repFor(1380), top: 4 });
    expect(leagueAskStepUp(at(1380), field(s))).toEqual({ reputation: repFor(1980), top: 3 });
    expect(leagueAskStepUp(at(1980), field(s))).toEqual({ reputation: repFor(2580), top: 2 });
    expect(leagueFinalsTop(at(3300), field(s))).toBe(2);
    expect(leagueAskStepUp(at(2580), field(s))).toBeNull();
    // A repeated id in the field counts once.
    expect(leagueFinalsTop(at(1200), [...field(s), field(s)[0]!])).toBe(5);
  });

  it('the Supporters line says when the count has already passed a step since the season\'s ask was set', async () => {
    await leagueCareer(42);
    const s = getState();
    const finals = s.objectives.find(o => o.kind === 'finals')!;
    expect(finals.target).toBe(5);
    expect(boardAskText({ ...s, reputation: repFor(1200) })).toBe('The board asks for top 5 this season. At 1,380 supporters the ask steps up to top 4.');
    expect(boardAskText({ ...s, reputation: repFor(1380) })).toBe('The board asks for top 5 this season. At today\'s count it would be top 4, and at 1,980 supporters top 3.');
    expect(boardAskText({ ...s, reputation: repFor(3300) })).toBe('The board asks for top 5 this season. At today\'s count it would be top 2.');
  });
});

describe('the weekly payout\'s milestone notice', () => {
  it('posts The Hill Has Regulars once, from the slot that marks it', async () => {
    await leagueCareer(42);
    setState({ reputation: repFor(1380) });
    const notices: string[] = [];
    bus.on('ui:notify', n => { notices.push(n.text); });
    playSlot();
    expect(getState().clubLoop.supporters.reached).toContain('regulars');
    const regulars = notices.filter(t => t.includes('The Hill Has Regulars'));
    expect(regulars).toEqual(['1,350 supporters. The Hill Has Regulars. The supporters\' club passed the hat: 20 Snags.']);
    playSlot();
    expect(notices.filter(t => t.includes('The Hill Has Regulars'))).toHaveLength(1);
  });
});

describe('the Supporters tile in Office', () => {
  it('shows in a League career and is hidden before a game loads', async () => {
    const r = new ScreenRegistry();
    r.set('supporters', 'Supporters', () => {}, { more: true, shown: () => clubLoopOn(getState()) });
    const tile = r.get('supporters')!;
    await leagueCareer(42);
    expect(navTileShown(tile)).toBe(true);
    expect(navTileShown({ shown: () => { throw Error('no game'); } })).toBe(false);
    expect(navTileShown({})).toBe(true);
  });
});
