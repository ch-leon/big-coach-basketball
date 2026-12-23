// The launch demo's club (#1321): the Redcliffe Reapers on the eve of a Premier
// semi-final. Every rule sees an ordinary League career two titles old, so the
// real Grounds, team sheet, match, report and week settlement run on it. It only
// ever lives under FINALS_PREFIX (finalsTrial.ts), never in a career slot.
//
// The sporting past is authored here: controlled regular-season scores, never a
// simulated match. The semi-finals and the grand final are not. Nobody's score
// in them exists until it has been played.
import { AU_PACK } from '../content/au';
import { BIG_THREE_CAP } from '../content/career/bigThree';
import {
  emptyFinance, openClubLoop, openMiniMissions, type GameState, type PlacedFacility, type Player, type SeasonFinance,
} from '../core/state';
import { elapsedInterval } from '../core/season';
import { standingsOrder, type CompetitionFixture, type CompetitionInstance, type CompetitionResult } from '../data/competition';
import { cardById, EVENT_CARDS } from '../data/events';
import type { FacilityDefId } from '../data/facility';
import { FACILITY_PLOTS, STADIUM_SITE } from '../data/grounds';
import { leagueCloseFacts, leagueEntryReceiptId, leagueHistoryFacts, leagueTitlePrize, type LeagueEntryReceipt } from '../data/leagueCareer';
import { buildSavedLeagueSchedule } from '../data/leagueSchedule';
import type { BasePlayId } from '../data/plays';
import { generateLeagueObjectives } from '../systems/board';
import { competitionLadder } from '../systems/competitionCalendar';
import { prepareDivisionFinals } from '../systems/divisionCareer';
import { acceptLeagueEntry, previewLeagueEntry } from '../systems/leagueEntry';
import { entryQuote } from '../systems/leagueEntryQuote';
import { leagueCareerStateProblem } from '../systems/leagueEntryValidation';
import { prepareLeagueCareer } from '../systems/leagueCareerSetup';
import { allocateLeagueFields, leagueAccessFromClose, leagueEntryAccount } from '../systems/leagueSelection';
import { createOpenCupOffer } from '../systems/openCupEntry';
import { autoPick, setCaptain, setKicker } from '../systems/lineup';
import { newStaffMember } from '../systems/staff';
import { makeRng, type Rng } from '../utils/rng';
import { FINAL_WEEK, FINALS_EVENT, SEMI_WEEK, TRIAL_SEASON } from './finalsTrial';

const PLAYER = 'player';
const REAPERS = AU_PACK.clubs.find(c => c.id === 'rival-reapers')!;
/** The club the coach runs cannot also be a rival. This side takes its old seat and drops out of the Premier League. */
const STAND_IN = { name: 'Wagga Wobblers', colors: ['#5b4b8a', '#f0e2b6'] as [string, string] };

/** Ladder places that have to hold: the coach's two titles, and this season's top four.
 * The Reapers finish second, so they host Toowoomba. Southport and Woolloomooloo play off for the other spot. */
const PLACES: readonly Readonly<Record<string, number>>[] = [
  { [PLAYER]: 1 },
  { [PLAYER]: 1, 'rival-reapers': 8 },
  { 'rival-stingrays': 1, [PLAYER]: 2, 'rival-thunder': 3, 'rival-wolves': 4 },
];

const BUILT: readonly [FacilityDefId, 1 | 2 | 3, number][] = [
  ['trainingPaddock', 3, 0], ['weightsRoom', 3, 1], ['physioCentre', 2, 2], ['videoRoom', 2, 3],
  ['coachsOffice', 3, 4], ['canteen', 2, 5], ['sponsorBoard', 2, 6], ['scoutOffice', 1, 8], ['academy', 2, 10],
];
const PLAYBOOK: BasePlayId[] = ['second-man', 'cut-out-winger', 'block-shift'];

/** A believable full-time score. Tries are worth four and goals two. */
function score(rng: Rng, homeWins: boolean): { homeScore: number; awayScore: number } {
  const loser = rng.int(2, 10) * 2, winner = loser + rng.int(1, 8) * 2;
  return homeWins ? { homeScore: winner, awayScore: loser } : { homeScore: loser, awayScore: winner };
}
function played(fixture: CompetitionFixture, rng: Rng, homeWins: boolean): CompetitionFixture {
  const result: CompetitionResult = { ...score(rng, homeWins), winnerId: homeWins ? fixture.homeId : fixture.awayId, decider: 'score' };
  return { ...fixture, status: 'completed', result };
}

/** Redraw the season's scores until the places the story needs come out of the real ladder rules. */
function regularSeason(instance: CompetitionInstance, strength: ReadonlyMap<string, number>, places: Readonly<Record<string, number>>, rng: Rng): CompetitionInstance {
  const stage = instance.definition.stages[0]!;
  const form = (id: string): number => {
    const place = places[id];
    return place === undefined ? strength.get(id)! : 82 - place * 5;
  };
  for (let attempt = 0; attempt < 4000; attempt++) {
    const fixtures = instance.fixtures.map(f => {
      const chance = Math.min(0.94, Math.max(0.06, 0.53 + (form(f.homeId) - form(f.awayId)) / 40));
      return played(f, rng, rng.next() < chance);
    });
    const order = standingsOrder(instance.entrantIds, fixtures, instance.definition.standings!, instance.tieOrder);
    if (instance.entrantIds.every(id => places[id] === undefined || order[places[id]! - 1] === id))
      return { ...instance, fixtures, status: 'active', stageId: stage.id };
  }
  throw new Error('The finals season could not be drawn.');
}

/** Every trial and regular round of the current season, with the first finals drawn by the game's own bracket. */
function playRegularSeason(state: GameState, rng: Rng): GameState {
  const c = state.competitions!;
  const strength = new Map(state.league.clubs.map(club => [club.id, club.strength]));
  const instances = c.instances.map(i => {
    if (i.season !== state.season) return i;
    if (i.definition.format.kind === 'league') return regularSeason(i, strength, PLACES[state.season - 1]!, rng);
    const trial = played(i.fixtures[0]!, rng, rng.next() < 0.5);
    return { ...i, status: 'completed' as const, stageId: trial.stageId, fixtures: [trial], winnerId: trial.result!.winnerId! };
  });
  const elapsedIntervals = c.leagueCareer!.accepted!.startInterval + SEMI_WEEK - 1;
  // The Open Cup's dates have been and gone by finals week, so its entry form is already marked as missed.
  const { openCupEntry: _cup, ...competitions } = c;
  return prepareDivisionFinals(createOpenCupOffer({ ...state, week: SEMI_WEEK,
    competitions: { ...competitions, instances, calendar: { ...c.calendar!, elapsedIntervals } } }));
}

/** A past season's finals. The coach won both of these titles; every other tie falls as it falls. */
function playPastFinals(state: GameState, rng: Rng): GameState {
  for (const week of [SEMI_WEEK, FINAL_WEEK]) {
    const c = state.competitions!;
    const instances = c.instances.map(i => {
      if (i.season !== state.season || i.definition.format.kind !== 'league') return i;
      const fixtures = i.fixtures.map(f => f.slot !== week || f.status === 'completed' ? f
        : played(f, rng, f.homeId === PLAYER || (f.awayId !== PLAYER && rng.next() < 0.6)));
      const last = fixtures.find(f => f.slot === week)!;
      return { ...i, fixtures, stageId: last.stageId,
        ...(week === FINAL_WEEK ? { status: 'completed' as const, winnerId: last.result!.winnerId! } : {}) };
    });
    state = { ...state, week, competitions: { ...c, instances,
      calendar: { ...c.calendar!, elapsedIntervals: c.leagueCareer!.accepted!.startInterval + week - 1 } } };
    if (week === SEMI_WEEK) state = prepareDivisionFinals(state);
  }
  return state;
}

function closeSeason(state: GameState): GameState {
  const c = state.competitions!, progress = c.leagueCareer!, { season } = state;
  const close = leagueCloseFacts(c.world!, c.instances, season, progress.accepted!.startInterval);
  const own = close.leagues.find(l => l.leagueId === progress.accepted!.leagueId)!;
  const instance = c.instances.find(i => i.id === own.instanceId)!;
  const row = competitionLadder(instance).find(r => r.clubId === PLAYER)!;
  const award = leagueTitlePrize(c.world!, state.history.map(h => h.league!.leagueId), own.leagueId)!;
  const books: SeasonFinance = { ...emptyFinance(season), gate: 38_000 * season, sponsor: 26_000 * season,
    prize: award.amount, facilities: -34_000 * season, contracts: -9_000 * season };
  const lines = Object.entries(books).flatMap(([line, n]) => line === 'season' ? [] : [n as number]);
  const to = Math.min(85, 40 + season * 18);
  return { ...state,
    reputation: to, finance: [...state.finance.filter(f => f.season !== season), books],
    history: [...state.history, {
      season, ladderPosition: own.standings.find(s => s.clubId === PLAYER)!.position, premiership: true,
      wins: row.wins, losses: row.losses, draws: row.draws, pointsFor: row.pointsFor, pointsAgainst: row.pointsAgainst,
      league: { ...leagueHistoryFacts(close, instance, own.leagueId, PLAYER), titlePrize: { ...award, prizeBefore: 0 } },
      review: { reputation: { from: to - 18, to },
        money: { in: lines.reduce((n, v) => n + Math.max(0, v), 0), out: lines.reduce((n, v) => n - Math.min(0, v), 0) } },
    }],
    competitions: { ...c,
      calendar: { ...c.calendar!, status: 'awaiting-next-season', elapsedIntervals: close.endingInterval },
      leagueCareer: { ...progress, phase: 'next-season-choice', close, access: leagueAccessFromClose(progress, close, c.world!, c.instances) } },
  };
}

/** Next season in the league above, without the annual birthdays, transfers and births. The squads are authored for this week. */
function enterNextLeague(source: GameState): GameState {
  const c = source.competitions!, progress = c.leagueCareer!, season = source.season + 1;
  const target = c.world!.divisions.find(d => d.rank === season - 1)!;
  const { fields, movements } = allocateLeagueFields(c.world!, progress.close!, PLAYER, target.id, c.instances);
  const quote = entryQuote(source, season, target.id, fields, movements);
  const draw = buildSavedLeagueSchedule(c, season, fields, progress.scheduleSeed, source.league.clubs.map(club => club.id));
  const ranks = new Map(draw.world.divisions.flatMap(d => fields[d.id]!.map(id => [id, d.rank] as const)));
  const accepted: LeagueEntryReceipt = { season, leagueId: target.id, quote, movements, allocationPolicy: 'adjacent-vacancy-v1',
    receiptId: leagueEntryReceiptId(c.world!.profile.id, season, PLAYER, target.id),
    startInterval: c.calendar!.elapsedIntervals, annualChanges: null };
  const next: GameState = { ...source, season, week: 1,
    capAccount: leagueEntryAccount(source.capAccount, target.rank),
    finance: [...source.finance, emptyFinance(season)],
    playerPopulation: { ...source.playerPopulation, lastAcademyIntakeSeason: season, lastMarketIntakeSeason: season },
    league: { ...source.league, clubs: source.league.clubs.map(club => club.id === PLAYER ? club
      : { ...club, capAccount: leagueEntryAccount(club.capAccount!, ranks.get(club.id)!) }) },
    competitions: { ...c, world: draw.world, instances: [...c.instances.filter(i => i.season === source.season), ...draw.instances],
      calendar: { ...c.calendar!, season, status: 'active', slots: draw.slots }, leagueCareer: { ...progress, phase: 'active', accepted } },
  };
  const after = entryQuote(next, season, target.id, fields, movements);
  next.competitions!.leagueCareer!.accepted = { ...accepted, annualChanges: {
    opponents: after.opponents, commitments: after.commitments, retirements: 0, academyBirths: 0, marketBirths: 0, rivalRenewals: 0 } };
  return next;
}

/** Everybody's agreement covers this season. Nobody in the finals squad is one week from walking out. */
function currentDeal(player: Player, owner: string): Player {
  const { deal } = player;
  const spells = player.clubHistory?.spells.map(s => ({ ...s, clubId: owner }));
  return { ...player, ...(player.clubHistory && spells ? { clubHistory: { ...player.clubHistory, spells } } : {}),
    ...(deal ? { deal: { salary: deal.salary, startSeason: TRIAL_SEASON,
      endSeason: TRIAL_SEASON + (owner === PLAYER ? Math.max(1, deal.endSeason - deal.startSeason) : deal.endSeason - deal.startSeason) } } : {}) };
}

/** Hand the coach the authored Redcliffe side, and its seat in the world to the stand-in. */
function takeOverRedcliffe(state: GameState): GameState {
  const rival = state.league.clubs.find(c => c.id === REAPERS.id)!;
  const squad = rival.squad!.map(p => ({ ...currentDeal(p, PLAYER), morale: 65 }));
  const c = state.competitions!;
  const { [REAPERS.id]: _own, ...bigThree } = c.world!.bigThree ?? {};
  return { ...state, squad,
    capAccount: { ...state.capAccount, ...BIG_THREE_CAP, lastPurchaseSeason: 2 },
    league: { ...state.league, clubs: state.league.clubs.map(club => club.id === PLAYER ? { ...club, strength: rival.strength }
      : club.id === REAPERS.id
        ? { ...club, ...STAND_IN, squad: state.squad.map(p => currentDeal(p, club.id)), strength: 44,
            capAccount: { ...club.capAccount!, purchasedLevel: 0, earnedBasisPoints: 0, lastPurchaseSeason: null } }
        : { ...club, squad: club.squad!.map(p => currentDeal(p, club.id)) }) },
    competitions: { ...c, world: { ...c.world!, bigThree } },
  };
}

function establishedClub(state: GameState, rng: Rng): GameState {
  const facilities: PlacedFacility[] = BUILT.map(([defId, level, plot]) => ({ id: `finals-${defId}`, defId, level, ...FACILITY_PLOTS[plot]! }));
  facilities.push({ id: 'finals-grandstand', defId: 'grandstand', level: 2, ...STADIUM_SITE });
  const id = (number: number): string | undefined => state.squad.find(p => p.catalogueId === `v1-premier-${number}`)?.id;
  let lineup = autoPick(state.squad);
  const captain = id(140), kicker = id(137);
  if (captain) lineup = setCaptain(lineup, captain);
  if (kicker) lineup = setKicker(lineup, kicker);
  const { unlocks: _unlocks, ...open } = state;
  const club: GameState = { ...open, facilities, reputation: 85, boardPatience: 2, money: 120_000,
    clubLoop: openClubLoop(state.season), miniMissions: openMiniMissions(state.season),
    playbook: { owned: [...PLAYBOOK] }, lineup: { ...lineup, tactics: { attack: 'expansive', defence: 'slide' }, plays: ['second-man'] },
    finance: state.finance.map(f => f.season === state.season ? { ...f, gate: 142_000, sponsor: 96_000, facilities: -118_000 } : f),
    settings: { ...state.settings, tutorialDone: true, hintsSeen: [] },
  };
  const name = () => `${rng.pick(AU_PACK.names.first)} ${rng.pick(AU_PACK.names.last)}`;
  return { ...club, staff: [newStaffMember(club, 'assistantCoach', name()), newStaffMember(club, { attackCoach: 'width' }, name())] };
}

/** The demo's one club event: the rival coach's go at the captain, waiting when the coach walks in.
 * It is an ordinary card from the deck. No answer by the semi takes its default, so it cannot trail
 * into the final. The deck's own gap between cards keeps a second one out of the trial, and the
 * season-end trip is off: there is no next season here to take it into. */
function radioSpray(state: GameState): GameState {
  const now = elapsedInterval(state), { eventDeck: deck, season, week } = state;
  const off = [cardById(FINALS_EVENT)!, ...EVENT_CARDS.filter(c => c.when?.offer === 'rollover')];
  return { ...state, eventDeck: { ...deck, lastDrawn: now,
    pending: [{ id: `${FINALS_EVENT}-s${season}w${week}`, cardId: FINALS_EVENT, season, week, expiresAt: now }],
    cooldowns: { ...deck.cooldowns, ...Object.fromEntries(off.map(c => [c.id, now + c.cooldown])) },
    drawnSeason: { ...deck.drawnSeason, [FINALS_EVENT]: season } } };
}

/** `runSeed` is the attempt's own: a replay meets the same club and a fresh match. */
export async function buildFinalsCareer(coachName: string, runSeed: number): Promise<GameState> {
  const base = await prepareLeagueCareer({ clubName: REAPERS.name, colors: [...REAPERS.colors], groundName: 'Reaper Park',
    ...(coachName ? { coachName } : {}), seed: 0, pinnedPlaytest: true });
  const quote = previewLeagueEntry(base, base.competitions!.world!.profile.startingDivisionId);
  if (!quote.ok) throw new Error(quote.message);
  const entry = acceptLeagueEntry(base, quote.preview);
  if (!entry.ok) throw new Error(entry.message);
  const rng = makeRng(0x1321);
  let state = entry.state;
  state = enterNextLeague(closeSeason(playPastFinals(playRegularSeason(state, rng), rng)));
  state = closeSeason(playPastFinals(playRegularSeason(state, rng), rng));
  state = playRegularSeason(enterNextLeague(takeOverRedcliffe(state)), rng);
  state = establishedClub(state, rng);
  const own = state.competitions!.instances.find(i => i.season === TRIAL_SEASON && i.entrantIds.includes(PLAYER) && i.definition.format.kind === 'league')!;
  state = { ...state, rngSeed: runSeed >>> 0, eventDeck: { ...state.eventDeck, rng: (runSeed ^ 0x9e3779b9) >>> 0 },
    objectives: generateLeagueObjectives(state, own.entrantIds),
    league: { ...state.league, fixtures: [], ladder: competitionLadder(own) } };
  state = radioSpray(state);
  const problem = leagueCareerStateProblem(state);
  if (problem) throw new Error(problem.message);
  return state;
}
