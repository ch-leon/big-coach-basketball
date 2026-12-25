// tests/systems/cupGiants.test.ts — the Cup's lower-league host and what a giant-killing is worth (#108).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrateState } from '../../src/core/save';
import type { GameState } from '../../src/core/state';
import { underdogOf, type CompetitionInstance } from '../../src/data/competition';
import { CUP_PRIZES, cupDefinition, cupLeagueRanks, GIANT_KILLING_REPUTATION } from '../../src/data/openCupEntry';
import { competitionRewardsProblem } from '../../src/data/competitionRewards';
import { finaliseCalendarFixture, fixtureBridge } from '../../src/systems/competitionCalendar';
import { competitionHonours } from '../../src/systems/competitionRewards';
import { giantKilling, giantKillingNews, giantKillingReputation } from '../../src/systems/giantKilling';
import { matchVenue } from '../../src/systems/homeCourt';
import { freezeMatchEffects } from '../../src/systems/matchIncome';
import { advanceOpenCup, drawOpenCup, openCupProblem } from '../../src/systems/openCup';
import { closeOpenCupRegistration, chooseOpenCupEntry, createOpenCupOffer, previewOpenCupEntry } from '../../src/systems/openCupEntry';
import { FRONT_PAGE_MAST, frontPage, GIANT_HEADLINES, GIANT_LEADS } from '../../src/ui/frontPage';

const read = (name: string): GameState => {
  const saved = migrateState(JSON.parse(readFileSync(new URL(`../fixtures/saves/league-career/${name}.json`, import.meta.url), 'utf8')));
  if (!saved.ok) throw Error(saved.message);
  return saved.state;
};
const reload = (s: GameState) => migrateState(JSON.parse(JSON.stringify(s)));

/** Week 7 with the season's offer made afresh, the club entered in week 6 and the cup drawn. */
function entered(): GameState {
  const s = read('week-6');
  delete s.competitions!.openCupEntry;
  const offered = createOpenCupOffer(s);
  const p = previewOpenCupEntry(offered);
  if (!p.ok) throw Error(p.message);
  const chosen = chooseOpenCupEntry(offered, { ...p.preview, choice: 'enter' });
  if (!chosen.ok) throw Error(chosen.message);
  const drawn = closeOpenCupRegistration(chosen.state).competitions!;
  const next = read('week-7'), c = next.competitions!;
  // The week-7 save has the cup its own week 6 drew: this one takes its place.
  const cup = drawn.instances.find(i => i.id === drawn.openCupEntry!.current.instanceId)!;
  return { ...next, competitions: { ...c, openCupEntry: drawn.openCupEntry!, instances: c.instances.map(i => i.id === cup.id ? cup : i) } };
}
const cupOf = (s: GameState): CompetitionInstance => s.competitions!.instances.find(i => i.id === s.competitions!.openCupEntry!.current.instanceId)!;

describe('the lower-league club hosts', () => {
  let drawn: GameState;
  beforeAll(() => { drawn = entered(); });

  it('in every round but the neutral final, whoever wins, and the draw decides within a league', () => {
    const c = drawn.competitions!;
    const definition = cupDefinition(c), leagueRanks = cupLeagueRanks(c, 1);
    let sameLeague = 0, mixed = 0;
    for (let seed = 0; seed < 12; seed++) {
      let cup = drawOpenCup({ definition, season: 1, seed, clubIds: Object.keys(leagueRanks), currentSlot: 6, leagueRanks }).instance;
      while (cup.status !== 'completed') {
        cup = { ...cup, status: 'active', fixtures: cup.fixtures.map(f => {
          if (f.status === 'completed') return f;
          const homeWins = (f.homeId.length + seed) % 2 === 0;
          return { ...f, status: 'completed' as const, result: { homeScore: homeWins ? 30 : 20, awayScore: homeWins ? 20 : 30, winnerId: homeWins ? f.homeId : f.awayId, decider: 'score' as const } };
        }) };
        cup = advanceOpenCup(cup).instance;
      }
      for (const f of cup.fixtures) {
        const gap = leagueRanks[f.awayId]! - leagueRanks[f.homeId]!;
        if (f.round === 5) expect(f.neutral).toBe(true);
        else { expect(f.neutral).toBe(false); expect(gap).toBeGreaterThanOrEqual(0); if (gap) mixed++; else sameLeague++; }
      }
      expect(openCupProblem(cup)).toBeNull();
    }
    expect(mixed).toBeGreaterThan(20);
    expect(sameLeague).toBeGreaterThan(20);
  });

  it('is saved with the draw, and a save that says otherwise is refused', () => {
    expect(cupOf(drawn).leagueRanks).toEqual(expect.objectContaining({ player: 0 }));
    expect(reload(drawn).ok).toBe(true);
    const tampers: ((c: CompetitionInstance) => void)[] = [
      c => { delete c.leagueRanks; },
      c => { c.leagueRanks!.player = 2; },
      c => { const f = c.fixtures.find(x => underdogOf(c, x))!; [f.homeId, f.awayId] = [f.awayId, f.homeId]; },
    ];
    for (const tamper of tampers) {
      const bad = structuredClone(drawn);
      tamper(cupOf(bad));
      expect(reload(bad).ok).toBe(false);
    }
  });

  it('leaves a cup already offered or drawn under the old rule as it was, and next season takes the new one', () => {
    const old = read('week-7');
    expect(cupOf(old).definition.venues.rounds).toBe('drawn-home');
    expect(cupOf(old)).not.toHaveProperty('leagueRanks');
    expect(createOpenCupOffer(old)).toBe(old);
    expect(createOpenCupOffer({ ...old, season: 2 }).competitions!.openCupEntry!.current.definition.venues.rounds).toBe('lower-league-home');
    // The prizes go with the hosting rule: an old Cup keeps its old ones.
    const paid = (d: { rewards: readonly { kind: string }[] }) => d.rewards.flatMap(r => ('matchBaseMultiplier' in r ? [r.matchBaseMultiplier] : []));
    expect(paid(cupOf(old).definition)).toEqual(CUP_PRIZES['drawn-home']);
    expect(paid(createOpenCupOffer({ ...old, season: 2 }).competitions!.openCupEntry!.current.definition)).toEqual([1, 2, 3, 4, 7]);
  });
});

describe('a giant-killing', () => {
  /** The first tie with an underdog played in week 7, won by one side or the other. */
  function played(underdogWins: boolean, forfeit = false, reputation?: number) {
    let s = entered();
    const instance = cupOf(s);
    const fixture = instance.fixtures.find(f => f.round === 1 && underdogOf(instance, f) && f.homeId !== s.clubId)!;
    const small = underdogOf(instance, fixture)!;
    if (reputation !== undefined) s = { ...s, league: { ...s.league, clubs: s.league.clubs.map(c => c.id === small ? { ...c, reputation } : c) } };
    const bridge = fixtureBridge({ instance, fixture });
    s = freezeMatchEffects(s, bridge);
    const homeWins = (fixture.homeId === small) === underdogWins;
    const before = s.league.clubs.find(c => c.id === small)!.reputation ?? 30;
    const done = finaliseCalendarFixture(s, bridge, homeWins ? { homeScore: 31, awayScore: 24 } : { homeScore: 24, awayScore: 31 }, forfeit);
    return { done, small, before, fixtureId: fixture.id, tie: cupOf(done).fixtures.find(f => f.id === fixture.id)! };
  }

  it('pays the winners extra supporters once, on top of the win', () => {
    const { done, small, before, fixtureId, tie } = played(true);
    expect(giantKilling(cupOf(done), tie)).toMatchObject({ winnerId: small, score: [31, 24] });
    expect(giantKillingReputation(done, fixtureId)).toBe(GIANT_KILLING_REPUTATION);
    expect(done.league.clubs.find(c => c.id === small)!.reputation).toBe(before + 1 + GIANT_KILLING_REPUTATION);
    expect(competitionRewardsProblem(done.competitionRewards, done)).toBeNull();
    const forged = structuredClone(done);
    forged.competitionRewards.find(r => r.fixtureId === fixtureId)!.underdogId = tie.awayId === small ? tie.homeId : tie.awayId;
    expect(competitionRewardsProblem(forged.competitionRewards, forged)).not.toBeNull();
  });

  it('is not one when the favourites win, or on a walkover, and says what was paid near the top', () => {
    for (const { done, fixtureId, tie } of [played(false), played(true, true)]) {
      expect(giantKilling(cupOf(done), tie)).toBeUndefined();
      expect(giantKillingReputation(done, fixtureId)).toBe(0);
      expect(competitionRewardsProblem(done.competitionRewards, done)).toBeNull();
    }
    const top = played(true, false, 98);
    expect(giantKillingReputation(top.done, top.fixtureId)).toBe(1);
  });

  it('makes the front page, with every blank filled and the rest of the match under it', () => {
    const { done, small, tie } = played(true);
    const killing = giantKilling(cupOf(done), tie)!;
    const names = { [small]: 'Yass Peanuts', [killing.loserId]: 'Bondi Big Prawns' };
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const page = frontPage(killing, names, { winners: 'Local League', losers: 'Premier League' }, `tie-${i}`, { headline: 'x', story: ['opener', 'turn', 'man'] });
      expect(page.mast).toBe(FRONT_PAGE_MAST);
      expect(page.story.slice(1)).toEqual(['turn', 'man']);
      expect(`${page.headline} ${page.story[0]}`).not.toMatch(/[{}]|undefined/);
      expect(page.story[0]).toContain('31–24');
      seen.add(page.headline); seen.add(page.story[0]!);
    }
    expect(seen.size).toBe(GIANT_HEADLINES.length + GIANT_LEADS.length);
  });

  it('says who won the Cup when it is the final, and who went out when it is not', () => {
    const { done, small, tie } = played(true);
    const killing = giantKilling(cupOf(done), tie)!;
    expect(killing.final).toBe(false);
    const last = Math.max(...cupOf(done).definition.stages.map(s => s.rounds));
    expect(giantKilling(cupOf(done), { ...tie, round: last })!.final).toBe(true);
    const names = { [small]: 'Yass Peanuts', [killing.loserId]: 'Bondi Big Prawns' };
    for (let i = 0; i < 40; i++) {
      const page = frontPage({ ...killing, final: true }, names, { winners: 'Local League', losers: 'Premier League' }, `tie-${i}`);
      expect(`${page.headline} ${page.story[0]}`).not.toMatch(/[{}]|undefined|out of the Cup/);
    }
    const us = { id: small, name: 'Peanuts' }, them = { id: killing.loserId, name: 'Prawns' };
    expect(giantKillingNews(killing, us, 'Prawns', 'Premier League', '+60 supporters')).toBe('FRONT PAGE: Giant-killers! Peanuts knock Prawns of the Premier League out of the Cup. +60 supporters for the upset.');
    expect(giantKillingNews({ ...killing, final: true }, us, 'Prawns', 'Premier League', '')).toBe('FRONT PAGE: Giant-killers! Peanuts beat Prawns of the Premier League to win the Cup.');
    expect(giantKillingNews(killing, them, 'Peanuts', 'Premier League', '')).toContain('knock us out');
    expect(giantKillingNews({ ...killing, final: true }, them, 'Peanuts', 'Premier League', '')).toContain('Peanuts win the Cup');
  });
});

it('a Cup won stands in the home court, and nowhere else', () => {
  const s = read('week-6');
  const home = { round: 3, homeId: s.clubId, awayId: 'rival-scorpions' };
  expect(matchVenue(s, home)).not.toHaveProperty('cups');
  const receipt = { id: 'r', outcomeId: 'o', policyId: 'title-honour', clubId: s.clubId, kind: 'honour', title: 'Open Cup', squad: { clubId: s.clubId, clubName: s.clubName, players: [] } };
  const won = { ...s, competitionRewards: [{ status: 'settled', receipts: [receipt] }] } as unknown as GameState;
  expect(competitionHonours(won, s.clubId)).toHaveLength(1);
  expect(matchVenue(won, home).cups).toBe(1);
  expect(matchVenue(won, { ...home, homeId: home.awayId, awayId: s.clubId })).not.toHaveProperty('cups');
});
