// Compare saved controlled League Career snapshots at two revisions with this same script.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newCardWeek, type GameState, type Player } from '../src/core/state';
import { cardDefById } from '../src/data/cards';
import { overallRating, shownStats, starsForOverall } from '../src/data/player';
import { capRoomFor, freshCapAccount, salaryDemand } from '../src/systems/cap';
import { cardPlayPrice, drawOffer, playPickCard, plantCard } from '../src/systems/cardWeek';
import { signingFee } from '../src/systems/freeagency';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the directory containing the controlled League Career snapshots.');

function snapshot(season: number): GameState {
  return JSON.parse(readFileSync(join(directory!, `au-season-${season}-accepted.json`), 'utf8'));
}

function distribution(players: readonly Player[]) {
  const ratings = players.map(overallRating);
  return { count: ratings.length,
    mean: ratings.reduce((sum, rating) => sum + rating, 0) / Math.max(1, ratings.length),
    range: [Math.min(...ratings), Math.max(...ratings)],
    positions: new Set(players.map(p => p.position)).size,
    fiveStars: ratings.filter(rating => starsForOverall(rating) === 5).length };
}

function quote(player: Player) {
  const rating = overallRating(player);
  const bars = shownStats(player.position);
  return { position: player.position, rating, age: player.age, iq: player.stats.hoopsIQ,
    potential: bars.reduce((sum, stat) => sum + player.ceilings[stat]!, 0) / bars.length,
    demand: salaryDemand(player), traits: player.traits, catalogueId: player.catalogueId, stars: starsForOverall(rating) };
}

const opening = snapshot(1);
const cards = [1, 5, 10].map(season => {
  const saved = snapshot(season);
  // The controlled rollover witness deliberately does not sign players.
  // Give its late-year offer probe a full contracted lineup at that stage.
  const lift = season === 5 ? 13 : 27;
  const base = season === 1 ? saved : { ...saved, capAccount: freshCapAccount('premier'), lineup: opening.lineup,
    squad: opening.squad.map(player => {
      const stats = { ...player.stats };
      const ceilings = { ...player.ceilings };
      for (const stat of shownStats(player.position)) {
        stats[stat] = Math.min(99, stats[stat] + lift);
        ceilings[stat] = Math.max(stats[stat], Math.min(100, ceilings[stat]! + lift));
      }
      return { ...player, age: Math.min(30, player.age + season - 1), stats, ceilings,
        deal: { salary: salaryDemand({ ...player, stats, ceilings }), startSeason: season, endSeason: season } };
    }),
  };
  const rows = [];
  for (let seed = 1; seed <= 96; seed++) {
    const cw = { ...newCardWeek(seed), starterLeft: 0, owed: 0, grants: 0, offers: [] };
    const state = { ...base, cardWeek: cw };
    const drawn = drawOffer(state);
    const live = drawn.offer ? { ...state, cardWeek: { ...cw, owed: 1, grants: 1, offers: [drawn.offer] } } : state;
    const faces = (drawn.offer?.cards ?? []).map((card, index) => {
      if (card.kind !== 'player' && card.kind !== 'dilemma') return { id: card.cardId };
      const played = playPickCard(live, index);
      return { id: card.cardId, ...quote(card.player),
        salary: card.salary, fee: cardPlayPrice(state, cardDefById(card.cardId)!, card),
        replaces: card.replacesId, refusal: typeof played === 'string' ? played : undefined };
    });
    const forced = ['halfbackSigning', 'propSigning', 'marqueeGamble'].map(id => {
      const placed = plantCard(state, id);
      if (typeof placed === 'string') return { id, refusal: placed };
      const card = placed.cardWeek!.offers[0]!.cards[0]!;
      if (card.kind !== 'player' && card.kind !== 'dilemma') throw new Error('Expected a recruit');
      return { id, ...quote(card.player), salary: card.salary, replaces: card.replacesId,
        fee: cardPlayPrice(state, cardDefById(id)!, card) };
    });
    rows.push({ seed, rng: drawn.rng, faces, forced });
  }
  return { season, rows };
});

const market = Array.from({ length: 10 }, (_, i) => {
  const state = snapshot(i + 1);
  const ordinary = state.freeAgents.filter(player => !player.junior);
  const fees = ordinary.map(player => signingFee(state, player));
  const rivals = state.league.clubs.flatMap(club => club.squad ?? []);
  const previous = i ? new Set(snapshot(i).league.clubs.flatMap(club => club.squad ?? []).map(p => p.id)) : undefined;
  return { season: i + 1, ordinary: distribution(ordinary), rival: distribution(rivals),
    feeRange: [Math.min(...fees), Math.max(...fees)],
    affordable: ordinary.filter((p, j) => fees[j]! <= state.money
      && capRoomFor(state.squad, state.capAccount, state.season, salaryDemand(p))).length,
    newRivals: previous ? rivals.filter(p => !previous.has(p.id)).length : 0,
    academy: state.competitions?.leagueCareer?.accepted?.annualChanges?.academyBirths ?? 0,
    scholarships: rivals.filter(p => p.emergencyDealEndSeason === state.season).length,
    fixedScholarships: rivals.filter(p => p.emergencyDealEndSeason === state.season && p.catalogueId?.startsWith('v1-emergency-')).length };
});
console.log(JSON.stringify({ cards, market }, null, 2));
