// scripts/cup-hosting.ts — what the Cup pays each league's clubs when the draw picks the host, and
// when the lower-league club hosts (docs/specs/basketball-seasons.md §3).
// `npx vite-node scripts/cup-hosting.ts -- 4000`: that many cups under each rule, on the opening
// clubs' strengths and the quick score rival ties are played with. No buildings, no home edge.
import { readFileSync } from 'node:fs';
import { AU_CAREER_PROFILE } from '../src/content/career/au';
import { migrateState } from '../src/core/save';
import type { RivalClub } from '../src/core/state';
import { CUP_PRIZES, cupDefinition, cupLeagueRanks, type CupHosting } from '../src/data/openCupEntry';
import { FINANCE_TIERS, matchCashQuote, tierForRank } from '../src/data/financeRules';
import { advanceOpenCup, drawOpenCup, openCupResult } from '../src/systems/openCup';
import { giantKilling } from '../src/systems/giantKilling';
import { cheapSimScore } from '../src/systems/fixtures';
import { makeRng } from '../src/utils/rng';

const cups = Number(process.argv.at(-1)) || 4000;
const save = migrateState(JSON.parse(readFileSync(new URL('../tests/fixtures/saves/league-career/week-6.json', import.meta.url), 'utf8')));
if (!save.ok) throw new Error(save.message);
const career = save.state.competitions!;
const leagueRanks = cupLeagueRanks(career, save.state.season);
const clubIds = Object.keys(leagueRanks);
const club = new Map(AU_CAREER_PROFILE.divisions.flatMap((d) => d.entrants.map((e) => [e.clubId, { strength: e.strength } as RivalClub] as const)));
const base = (id: string): number => FINANCE_TIERS[tierForRank(leagueRanks[id]!)].matchBase;

/** Each league's money a club a cup: the Cup's own prize, the ordinary pay for the ties, and its spread between cups. */
function play(hosting: CupHosting) {
  const definition = cupDefinition(career, hosting);
  const prize = [0, 0, 0], squares = [0, 0, 0], ordinary = [0, 0, 0], home = [0, 0, 0], titles = [0, 0, 0];
  let kills = 0;
  for (let seed = 1; seed <= cups; seed++) {
    const rng = makeRng(seed * 7919);
    const won = [0, 0, 0];
    let cup = drawOpenCup({ definition, season: 1, seed, clubIds, currentSlot: 6, leagueRanks }).instance;
    while (cup.status !== 'completed') {
      cup = { ...cup, status: 'active', fixtures: cup.fixtures.map((f) => {
        if (f.status === 'completed') return f;
        const result = openCupResult(cup, f.id, cheapSimScore(club.get(f.homeId)!, club.get(f.awayId)!, rng));
        const m = f.neutral ? Math.min(base(f.homeId), base(f.awayId)) : base(f.homeId);
        won[leagueRanks[result.winnerId!]!]! += m * CUP_PRIZES[hosting][f.round - 1]!;
        for (const id of [f.homeId, f.awayId]) {
          const venue = f.neutral ? 'neutral' : id === f.homeId ? 'home' : 'away';
          ordinary[leagueRanks[id]!]! += matchCashQuote({ matchBase: m, kind: 'played', venue, result: id === result.winnerId ? 'win' : 'loss' }).total;
          if (venue === 'home') home[leagueRanks[id]!]!++;
        }
        return { ...f, status: 'completed' as const, result };
      }) };
      cup = advanceOpenCup(cup).instance;
    }
    if (hosting === 'lower-league-home') kills += cup.fixtures.filter((f) => giantKilling(cup, f)).length;
    titles[leagueRanks[cup.winnerId!]!]!++;
    won.forEach((w, r) => { prize[r]! += w; squares[r]! += w * w; });
  }
  return { prize, squares, ordinary, home, titles, kills };
}

const clubsIn = [0, 1, 2].map((r) => clubIds.filter((id) => leagueRanks[id] === r).length);
for (const hosting of ['drawn-home', 'lower-league-home'] as const) {
  const t = play(hosting);
  console.log(`\n${hosting}: ${cups} cups${t.kills ? `, ${(t.kills / cups).toFixed(2)} giant-killings a cup` : ''}`);
  console.log('league        prize  ±95%   match pay   home ties   titles   (a club a season)');
  [0, 1, 2].forEach((r) => {
    const mean = t.prize[r]! / cups, sd = Math.sqrt(t.squares[r]! / cups - mean * mean);
    console.log(`${tierForRank(r).padEnd(12)} ${(mean / clubsIn[r]!).toFixed(0).padStart(6)} ${((1.96 * sd) / Math.sqrt(cups) / clubsIn[r]!).toFixed(0).padStart(5)} ${(t.ordinary[r]! / cups / clubsIn[r]!).toFixed(0).padStart(10)} ${(t.home[r]! / cups / clubsIn[r]!).toFixed(2).padStart(10)} ${((100 * t.titles[r]!) / cups).toFixed(1).padStart(8)}%`);
  });
}
