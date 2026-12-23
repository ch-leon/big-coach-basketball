// Specials 5/6 (#1584): the Lineup lists under the nine the specials its match sheet carries,
// lent gear included, and the next rival's when their squad is on record, each with its tier.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/art/portrait', async original => ({ ...await original<typeof import('../../src/art/portrait')>(), portraitDataUrl: () => '' }));
import { stubDocument, type StubNode } from './stubDom';
import { bus } from '../../src/core/events';
import { getState, setState, type Player, type RivalClub } from '../../src/core/state';
import * as saves from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { gearDef } from '../../src/data/gear';
import type { TraitInstance } from '../../src/data/traits';
import { applyGear, grantGear, previewGear, wornGear } from '../../src/systems/gear';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { lineupSpecials, nextOpponent, sheetSpecialRows } from '../../src/ui/lineupSpecials';
import { openLineupScreen } from '../../src/ui/screens/lineup';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();

const body = (): StubNode => document.body as unknown as StubNode;
const setTraits = (traits: (p: Player) => TraitInstance[]): void =>
  setState({ squad: getState().squad.map((p) => ({ ...p, traits: traits(p) })) });
const setRival = (club: RivalClub): void =>
  setState({ league: { ...getState().league, clubs: getState().league.clubs.map((c) => (c.id === club.id ? club : c)) } });

describe('sheetSpecialRows', () => {
  it("names each holder, the move, his trait and its tier, in the sim's order and up to the sheet's three", () => {
    const rows = sheetSpecialRows({
      roster: [
        { name: 'Kai Lui', position: 'prop', id: 'a', traits: [{ id: 'wreckingBall', level: 2 }] },
        { name: 'Jo Mere', position: 'winger', id: 'b', traits: [{ id: 'jets', level: 3 }] },
        { name: 'Ben Tau', position: 'centre', traits: [{ id: 'jets', level: 1 }] },
      ],
      bench: [{ name: 'Sam Ika', position: 'second-row', id: 'd', traits: [{ id: 'hitman', level: 2 }] }],
    });
    expect(rows).toEqual([
      { name: 'Jo Mere', id: 'flat-chat', special: 'Flat chat', trait: 'Jets III', tier: 'gold', tierLabel: 'Gold' },
      { name: 'Kai Lui', id: 'posts-charge', special: 'Posts charge', trait: 'Wrecking Ball II', tier: 'rare', tierLabel: 'Rare' },
      { name: 'Sam Ika', id: 'line-him-up', special: 'Line him up', trait: 'Hitman II', tier: 'rare', tierLabel: 'Rare' },
    ]);
    expect(sheetSpecialRows({})).toEqual([]);
  });
});

describe('the Lineup specials', () => {
  let wearer: string;
  beforeEach(async () => {
    bus.clear(); setCareerNamespace(null);
    vi.spyOn(saves, 'save').mockImplementation(() => {});
    await leagueCareer();
    while (getState().week < 4) playSlot();
    setTraits(() => []);
    wearer = getState().lineup.starters[0]!;
    const state = grantGear(getState(), 'goFasters', gearDef('goFasters').source).state;
    const put = previewGear(state, 'goFasters', wearer);
    if (!put.ok) throw Error(put.message);
    setState({ clubLoop: applyGear(state, put.preview).clubLoop });
    playSlot();
    expect(wornGear(getState(), wearer)?.wornIn).toBe(true);
    setTraits(() => []);
    stubDocument();
  });
  afterEach(() => { closeModal(); closeScreen(); bus.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("lists the Go-Fasters' Flat chat on our sheet, Gold, though he holds no trait of his own", () => {
    const name = getState().squad.find((p) => p.id === wearer)!.name;
    expect(lineupSpecials(getState()).own).toEqual([
      { name, id: 'flat-chat', special: 'Flat chat', trait: 'Jets III', tier: 'gold', tierLabel: 'Gold' },
    ]);
  });

  it("lists the rival's own specials when their squad is on record, and none without one", () => {
    const opp = nextOpponent(getState())!;
    expect(opp).toBeDefined();
    setRival({ ...opp, squad: opp.squad!.map((p) => ({ ...p, traits: [{ id: 'hitman', level: 2 }] })) });
    const v = lineupSpecials(getState());
    expect(v.rival?.name).toBe(opp.name);
    expect(v.rival!.rows.map((r) => [r.id, r.tier])).toEqual([['line-him-up', 'rare'], ['line-him-up', 'rare'], ['line-him-up', 'rare']]);
    // Their traits stay theirs: our list is unchanged by the rival's.
    expect(v.own.map((r) => r.id)).toEqual(['flat-chat']);
    setRival({ ...opp, squad: opp.squad!.map((p) => ({ ...p, traits: [] })) });
    expect(lineupSpecials(getState()).rival).toEqual({ name: opp.name, rows: [] });
    const { squad: _gone, ...unknown } = opp;
    setRival(unknown as RivalClub);
    expect(lineupSpecials(getState()).rival).toBeNull();
  });

  it('draws both lists under the nine, each special with its tier', () => {
    const opp = nextOpponent(getState())!;
    setRival({ ...opp, squad: opp.squad!.map((p) => ({ ...p, traits: [{ id: 'bigBoot', level: 3 }] })) });
    openLineupScreen();
    const panel = body().querySelector('[data-lineup-specials]')!;
    expect(panel).not.toBeNull();
    expect(panel.querySelector('summary')!.textContent).toBe('Specials · 1 ours · 3 theirs');
    const side = (who: string) => panel.querySelectorAll('[data-lineup-specials-side]').find((n) => n.attrs['data-lineup-specials-side'] === who)!;
    const ours = side('own').querySelectorAll('[data-lineup-special]');
    expect(ours.map((li) => [li.attrs['data-lineup-special'], li.attrs['data-tier']])).toEqual([['flat-chat', 'gold']]);
    expect(ours[0]!.textContent).toContain('Flat chat · Jets III');
    expect(ours[0]!.querySelector('.nrl-chip')!.textContent).toBe('Gold');
    expect(side('rival').querySelector('h3')!.textContent).toBe(opp.name);
    expect(side('rival').querySelectorAll('[data-lineup-special]').map((li) => li.attrs['aria-label']))
      .toEqual(expect.arrayContaining([expect.stringMatching(/, The big one, Big Boot III, Gold$/)]));
    // His card wears the frame of the trait his sheet carries: the lent Jets III.
    expect(body().querySelector(`[data-player-open="${wearer}"]`)!.attrs['data-tier']).toBe('gold');
  });
});
