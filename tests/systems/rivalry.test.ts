// tests/systems/rivalry.test.ts — the main rival and the score between the clubs (#90), what
// the coach knows of how a rival plays, and older careers taking the basketball clubs' names.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSlot, migrateState, save } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import type { CompetitionFixture, CompetitionInstance } from '../../src/data/competition';
import { rivalClubStyle } from '../../src/data/rivalClubs';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { currentClubNamesPatch } from '../../src/systems/rename';
import { rivalSheet, rivalStyle } from '../../src/systems/rivalRound';
import { countRivalry, mainRivalId, rivalReason, scoreBetween, scoreBetweenText } from '../../src/systems/rivalry';
import { ownLeague } from '../../src/systems/sponsorFixture';
import { knownStyle, knowsStyle } from '../../src/ui/scoutRead';
import { registerAllSystems } from '../../src/qa/soak';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

async function career(seed = 42): Promise<GameState> {
  const started = await startLeagueCareer({ clubName: 'Rival FC', seed });
  if (!started.ok) throw Error(started.message);
  return getState();
}
const league = (s: GameState): CompetitionInstance => ownLeague(s)!;
const ours = (s: GameState): CompetitionFixture[] => league(s).fixtures.filter((f) => [f.homeId, f.awayId].includes(s.clubId)
  && league(s).definition.stages.find((st) => st.id === f.stageId)!.kind === 'league');
const them = (s: GameState, f: CompetitionFixture): string => (f.homeId === s.clubId ? f.awayId : f.homeId);

/** `f` played: we score `us`, they score `they`. */
function played(s: GameState, f: CompetitionFixture, us: number, they: number, decider: 'score' | 'forfeit' = 'score'): CompetitionFixture {
  const home = f.homeId === s.clubId;
  return { ...f, status: 'completed', result: { homeScore: home ? us : they, awayScore: home ? they : us, winnerId: us > they ? s.clubId : them(s, f), decider } };
}
const count = (s: GameState, f: CompetitionFixture): GameState => countRivalry(s, league(s), f);
const final = (s: GameState, f: CompetitionFixture): CompetitionFixture => {
  const stage = league(s).definition.stages.filter((st) => st.kind === 'knockout').slice(-1)[0]!;
  return { ...f, id: `${f.id}-final`, stageId: stage.id, round: stage.rounds };
};

describe('the main rival', () => {
  it('is nobody until a club beats us in a close one', async () => {
    const s = await career();
    const [a, b, c] = ours(s) as [CompetitionFixture, CompetitionFixture, CompetitionFixture];
    let next = count(s, played(s, a, 30, 20));
    next = count(next, played(s, b, 20, 40));
    expect(mainRivalId(next)).toBeNull();
    expect(scoreBetween(next, them(s, a))).toEqual([1, 0]);
    expect(scoreBetween(next, them(s, b))).toEqual([0, 1]);
    next = count(next, played(s, c, 28, 30));
    expect(mainRivalId(next)).toBe(them(s, c));
    expect(rivalReason(next, them(s, c))).toBe('Beat us 30–28, season 1');
    expect(rivalReason(next, them(s, a))).toBeNull();
    expect(validateInput(next as unknown as Record<string, unknown>)).toBeNull();
  });

  it('stays through another close loss, and gives way to a finals loss', async () => {
    const s = await career();
    const [a, b, c] = ours(s) as [CompetitionFixture, CompetitionFixture, CompetitionFixture];
    let next = count(s, played(s, a, 28, 30));
    next = count(next, played(s, b, 29, 30));
    expect(mainRivalId(next)).toBe(them(s, a));
    next = count(next, played(s, final(s, c), 10, 40));
    expect(mainRivalId(next)).toBe(them(s, c));
    expect(rivalReason(next, them(s, c))).toBe('Beat us 40–10 in the Grand Final, season 1');
    // Beating them back does not end it.
    next = count(next, played(s, c, 30, 20));
    expect(mainRivalId(next)).toBe(them(s, c));
    expect(scoreBetween(next, them(s, c))).toEqual([1, 1]);
  });

  it('gives way to a close loss once it is out of our league', async () => {
    const s = await career();
    const [a] = ours(s) as [CompetitionFixture];
    const away: GameState = { ...s, rivalry: { score: {}, main: { clubId: 'rival-reapers', season: 1, ours: 1, theirs: 2, final: 'Grand Final' } } };
    expect(mainRivalId(count(away, played(s, a, 28, 30)))).toBe(them(s, a));
  });

  it('counts nothing for a forfeit or a match between others', async () => {
    const s = await career();
    const theirs = league(s).fixtures.find((f) => ![f.homeId, f.awayId].includes(s.clubId))!;
    expect(count(s, { ...theirs, status: 'completed', result: { homeScore: 2, awayScore: 1, winnerId: theirs.homeId, decider: 'score' } })).toBe(s);
    expect(count(s, played(s, ours(s)[0]!, 0, 20, 'forfeit'))).toBe(s);
  });

  it('is kept as the season is played, one mark a league match', async () => {
    const s = await career();
    const preview = previewLeagueEntry(s, s.competitions!.world!.divisions[0]!.id);
    if (!preview.ok) throw Error(preview.message);
    const entered = confirmLeagueEntry(preview.preview);
    if (!entered.ok) throw Error(entered.message);
    registerAllSystems();
    const results = () => ours(getState()).filter((f) => f.status === 'completed' && f.result!.decider !== 'forfeit');
    while (results().length < 3) playSlot();
    const now = getState();
    const want: Record<string, [number, number]> = {};
    for (const f of results()) {
      const n = (want[them(now, f)] ??= [0, 0]);
      n[f.result!.winnerId === now.clubId ? 0 : 1]++;
    }
    expect(now.rivalry!.score).toEqual(want);
    const back = loadSlot(1);
    expect(back.status === 'ok' && back.state.rivalry).toEqual(now.rivalry);
  }, 30_000);

  it('says the score plainly', () => {
    expect(scoreBetweenText([3, 2])).toBe('We lead, 3 wins to 2');
    expect(scoreBetweenText([1, 4])).toBe('They lead, 4 wins to 1');
    expect(scoreBetweenText([1, 1])).toBe('Level at 1 win each');
  });

  it('is saved, and a broken one is refused', async () => {
    const s = await career();
    const next = count(s, played(s, ours(s)[0]!, 28, 30));
    loadState(next);
    save(next);
    const back = loadSlot(1);
    expect(back.status === 'ok' && back.state.rivalry).toEqual(next.rivalry);
    for (const rivalry of [{}, { score: { nobody: [1, 0] } }, { score: { player: [1, 0] } }, { score: { 'rival-gulls': [1] } },
      { score: {}, main: { clubId: 'rival-gulls', season: 9, ours: 1, theirs: 2 } }]) {
      expect(validateInput({ ...s, rivalry } as unknown as Record<string, unknown>), JSON.stringify(rivalry)).toMatch(/rivalry/);
    }
  });
});

describe('how a rival plays', () => {
  it('is its club’s own style, whoever is fit', async () => {
    const s = await career();
    for (const c of s.league.clubs.filter((x) => x.id !== s.clubId)) {
      const style = rivalClubStyle(c.id)!;
      const want = { tactics: { offence: style.offence, defence: style.defence }, rotation: style.rotation };
      expect(rivalSheet(c), c.name).toMatchObject(want);
      const crocked = { ...c, squad: c.squad!.map((p) => ({ ...p, injuredWeeks: 3 })) };
      expect(rivalSheet(crocked), c.name).toMatchObject(want);
      expect(rivalStyle(crocked)).toEqual(want.tactics);
    }
  });

  it('is unknown until the Film Room is level 2 or we have met this season', async () => {
    const s = await career();
    const f = ours(s)[0]!;
    const club = s.league.clubs.find((c) => c.id === them(s, f))!;
    expect(knownStyle(s, club)).toBeNull();
    const withRoom = (level: 1 | 2): GameState => ({ ...s, facilities: [...s.facilities, { id: 'film', defId: 'videoRoom', level, x: 0, y: 0 }] });
    expect(knowsStyle(withRoom(1), club.id)).toBe(false);
    expect(knownStyle(withRoom(2), club)).toMatch(/ · /);
    const after = (result: CompetitionFixture): GameState => ({ ...s, competitions: { ...s.competitions!, instances: s.competitions!.instances.map((i) => (i.id !== league(s).id ? i
      : { ...i, fixtures: i.fixtures.map((x) => (x.id === f.id ? result : x)) })) } });
    const met = after(played(s, f, 20, 30));
    expect(knowsStyle(met, club.id)).toBe(true);
    // Nobody saw anything in a forfeit, or last season's match.
    expect(knowsStyle(after(played(s, f, 0, 20, 'forfeit')), club.id)).toBe(false);
    expect(knowsStyle({ ...met, season: 2 }, club.id)).toBe(false);
    expect(knowsStyle(met, them(s, ours(s).find((x) => them(s, x) !== club.id)!))).toBe(false);
  });
});

describe('a trial match', () => {
  it('shows how a club plays, as any match does', () => {
    const read = migrateState(JSON.parse(readFileSync('tests/fixtures/saves/league-career/week-7.json', 'utf8')));
    if (!read.ok) throw Error(read.message);
    const s = read.state;
    const met = s.competitions!.instances.flatMap((i) => i.fixtures.filter((f) => f.status === 'completed' && [f.homeId, f.awayId].includes(s.clubId)
      && i.definition.stages.find((st) => st.id === f.stageId)!.kind === 'exhibition'));
    expect(met.length).toBeGreaterThan(0);
    for (const f of met) expect(knowsStyle(s, them(s, f)), them(s, f)).toBe(true);
  });
});

describe('a career from before the basketball clubs', () => {
  const old = (): GameState => {
    const read = migrateState(JSON.parse(readFileSync('tests/fixtures/saves/league-career/week-7.json', 'utf8')));
    if (!read.ok) throw Error(read.message);
    return read.state;
  };
  const club = (s: GameState, id: string) => s.league.clubs.find((c) => c.id === id)!;

  it('takes their names and colours, and nothing else moves', () => {
    const s = old();
    expect(club(s, 'rival-reapers').name).toBe('Redcliffe Reapers');
    const next = { ...s, ...currentClubNamesPatch(s) };
    expect(club(next, 'rival-reapers')).toEqual({ ...club(s, 'rival-reapers'), name: 'Ballina Big Prawns', colors: ['#e8552d', '#ffe3cf'] });
    expect(club(next, 'rival-au-sandpipers').name).toBe('Wyong Bin Chickens');
    expect({ ...next, league: s.league }).toEqual(s);
    expect(validateInput(next as unknown as Record<string, unknown>)).toBeNull();
    expect(currentClubNamesPatch(next)).toBeNull();
  });

  it('keeps a name or a colour the coach chose', () => {
    const s = old();
    const mine: GameState = { ...s, league: { ...s.league, clubs: s.league.clubs.map((c) => (c.id === 'rival-reapers' ? { ...c, name: 'My Mob' }
      : c.id === 'rival-wolves' ? { ...c, colors: ['#1a1a2e', '#f4d03f'] as [string, string] } : c)) } };
    const next = { ...mine, ...currentClubNamesPatch(mine) };
    expect(club(next, 'rival-reapers').name).toBe('My Mob');
    expect(club(next, 'rival-wolves')).toMatchObject({ name: 'Kingaroy Peanuts', colors: ['#1a1a2e', '#f4d03f'] });
  });
});
