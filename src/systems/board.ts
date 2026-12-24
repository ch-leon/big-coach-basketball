// src/systems/board.ts — board objectives, season review and the sacking state
// (GitHub #47, part of #49). Pure functions plus one season hook. Deterministic:
// objectives come from a private RNG seeded by season + club count, so the same
// state always yields the same goals and the main rngSeed stream is untouched.
import { EXPANSION_COPY } from '../ui/expansionCopy';
import { bigThreeOf } from '../content/career/bigThree';
import { coachAddress } from '../ui/coachName';
import { getState, setState, type GameState, type Objective, type SeasonRecord } from '../core/state';
import { bus } from '../core/events';
import { registerSeasonHook } from '../core/time';
import { hasStructuralCalendar } from './competitionCalendar';
import { leagueSeasonView, remainingLeagueFixtures, type LeagueReadState } from './leagueSeasonView';
import { earnMoney } from '../data/club';
import { FACILITY_CATALOG } from '../data/facility';
import { groundSites } from '../data/grounds';
import { validatePlacement } from '../world/facilityOperations';
import { buildPrice } from './buildPrice';
import { isFacilityOpen } from './unlocks';
import { makeRng } from '../utils/rng';
import { fmtMoney } from '../utils/money';
import { BOARD, PRIZE, SEASON_ROUNDS, WEEKS_PER_SEASON, difficultyMultipliers, scaledMoney } from '../config';
import { repayBoardLoan } from './contracts';
import { REP_MAX } from './league';
import { ordinal } from '../utils/ordinal';

/** Facts about the season just played, supplied by the fixtures season hook. */
export interface SeasonOutcome {
  ladderPosition: number;
  /** Final regular-season ladder position of every club, by id (1 = top). */
  positions: Readonly<Record<string, number>>;
  /** Finals matches the player club played this season. */
  finalsPlayed: number;
  playedGrandFinal: boolean;
  premiership: boolean;
}

/** Finals prize money for a season (0 if the club missed the finals). */
export function finalsPrize(o: Pick<SeasonOutcome, 'finalsPlayed' | 'playedGrandFinal' | 'premiership'>): number {
  return o.finalsPlayed * PRIZE.PER_FINALS_WEEK
    + (o.playedGrandFinal ? PRIZE.GRAND_FINAL : 0)
    + (o.premiership ? PRIZE.PREMIERSHIP : 0);
}

/** Ladder position the board demands: tighter for famous clubs, looser on Easy. */
export function finalsTarget(state: Pick<GameState, 'reputation' | 'settings'>): number {
  const shift = state.settings.difficulty === 'easy' ? 1 : state.settings.difficulty === 'hard' ? -1 : 0;
  return Math.max(3, Math.min(12, Math.round(12 - state.reputation / 10) + shift));
}

/** Shown on a finals goal: the table place, or the grand final, or the title. */
export const FINALS_OBJECTIVE_CLAUSE = 'the grand final or the title counts';

export function finalsObjectiveText(top: number): string {
  return `Finish in the top ${top} (${FINALS_OBJECTIVE_CLAUSE})`;
}

function buildCapacity(state: GameState): number {
  const duplicates = state.facilities.length - new Set(state.facilities.map(f => f.defId)).size;
  return Object.keys(FACILITY_CATALOG).length + duplicates;
}

/** Count distinct purchases on open plots at today's prices. Upgrades do not add a building. */
function affordableBuilds(state: GameState): number {
  const options = Object.values(FACILITY_CATALOG)
    .filter(def => isFacilityOpen(state, def.id) && !state.facilities.some(f => f.defId === def.id))
    .map(def => ({ id: def.id, price: buildPrice(state, def) }))
    .sort((a, b) => a.price - b.price);

  // Each plot fits one facility. Reserve it only in this forecast, including on older grounds.
  const plots = new Set<string>();
  let cash = state.money;
  for (const { id, price } of options) {
    if (price > cash || plots.size >= BOARD.BUILD_TARGET_EXTRA) break;
    const site = groundSites(id).find(({ x, y }) =>
      !plots.has(`${x},${y}`) && validatePlacement(state, id, x, y, { cost: price }).ok);
    if (!site) continue;
    plots.add(`${site.x},${site.y}`);
    cash -= price;
  }
  return plots.size;
}

/**
 * The board's goals for `state.season`: a finals target, and a rival or
 * building goal when the club is known enough. Cash solvency is not a goal:
 * a season is not failed because the bank moved.
 */
export function generateObjectives(state: GameState): Objective[] {
  return objectivesForField(state, finalsTarget(state));
}

/** League policy: scale the original 16-club target, never make last place a success.
 * Regions share the policy. Only the accepted field participates in RNG or derbies.
 * The lifecycle calls this at acceptance, never while closing the source year. */
export function generateLeagueObjectives(state: GameState, fieldIds: readonly string[]): Objective[] {
  const clubs = state.league.clubs.filter(c => fieldIds.includes(c.id));
  if (clubs.length !== new Set(fieldIds).size || clubs.length < 2 || !clubs.some(c => c.id === state.clubId)) throw new Error('Invalid League objective field');
  // The board never asks a club to finish above every Big Three club in its field (#840).
  const top = leagueFinalsTop(state, fieldIds);
  return objectivesForField({...state, league: {...state.league, clubs}}, top);
}

/** The ladder place the board asks of a League field at the club's reputation: the 16-club target scaled to the field, never last, never above every Big Three club in it (#840). */
export function leagueFinalsTop(state: Pick<GameState, 'reputation' | 'settings' | 'clubId' | 'competitions'>, fieldIds: readonly string[]): number {
  const size = new Set(fieldIds).size;
  const bigThree = bigThreeOf(state.competitions?.world);
  const giants = [...new Set(fieldIds)].filter(id => id !== state.clubId && bigThree.has(id)).length;
  const scaled = Math.round(finalsTarget(state) * size / 16);
  return Math.max(1, Math.min(size - 1, Math.max(scaled, giants + 1)));
}

/**
 * Where the board's ask next steps up for this field (#987, the Supporters screen):
 * the lowest reputation above today's at which the ladder place asked gets tighter,
 * or null at the top. The ask itself is set when a season starts.
 */
export function leagueAskStepUp(state: Pick<GameState, 'reputation' | 'settings' | 'clubId' | 'competitions'>, fieldIds: readonly string[]): { reputation: number; top: number } | null {
  const now = leagueFinalsTop(state, fieldIds);
  for (let rep = Math.floor(state.reputation) + 1; rep <= REP_MAX; rep++) {
    const top = leagueFinalsTop({ ...state, reputation: rep }, fieldIds);
    if (top < now) return { reputation: rep, top };
  }
  return null;
}

function objectivesForField(state: GameState, top: number): Objective[] {
  const rng = makeRng(state.season * 7919 + state.league.clubs.length * 31 + 17);
  const season = state.season;
  const out: Objective[] = [
    { id: `s${season}-finals`, kind: 'finals', text: finalsObjectiveText(top), target: top, status: 'pending' },
  ];
  if (state.reputation < 25) return out;

  // The Big Three do not get picked for the board’s rival objective.
  const bigThree = bigThreeOf(state.competitions?.world);
  const rivals = state.league.clubs.filter((c) => c.id !== state.clubId && !bigThree.has(c.id))
    .sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
  if (rivals.length > 0 && rng.next() < 0.5) {
    // Reach for a rival a little above the club: better reputation → stronger rival.
    const idx = Math.min(rivals.length - 1, Math.round((1 - state.reputation / 100) * (rivals.length - 1) * 0.7));
    const rival = rivals[idx]!;
    out.push({
      id: `s${season}-rival`, kind: 'beatRival', target: 0, rivalId: rival.id, status: 'pending',
      text: `Finish above ${rival.name}`,
    });
  } else {
    const extra = affordableBuilds(state);
    if (extra > 0) {
      const target = state.facilities.length + extra;
      const goal: Objective = { id: `s${season}-build`, kind: 'build', target, status: 'pending', text: `Have ${target} facilities built` };
      // A later demolition must not erase an achievable goal on older grounds.
      if (target > Object.keys(FACILITY_CATALOG).length) goal.buildCapacity = buildCapacity(state);
      out.push(goal);
    }
  }
  return out;
}

/**
 * Is `o` met, given the end-of-season state and outcome?
 * A finals goal is met by the ladder target, by reaching the grand final
 * (or a League career's final), or by winning the title.
 */
export function evaluateObjective(o: Objective, state: GameState, outcome: SeasonOutcome): boolean {
  switch (o.kind) {
    case 'finals': return outcome.premiership || outcome.playedGrandFinal
      || (outcome.ladderPosition > 0 && outcome.ladderPosition <= o.target);
    case 'solvent': return state.money >= o.target;
    case 'build': return state.facilities.length >= o.target;
    case 'beatRival': {
      const rivalPos = o.rivalId ? outcome.positions[o.rivalId] : undefined;
      return rivalPos !== undefined && outcome.ladderPosition > 0 && outcome.ladderPosition < rivalPos;
    }
  }
}

export interface BoardReview {
  objectives: Objective[];
  met: number;
  missed: number;
  patience: number;
  reputation: number;
  grant: number;
  sacked: boolean;
}

/**
 * Pure season review: mark objectives, move patience/reputation, decide the sack.
 * Patience stays a five-point scale: one off per miss, one back for a clean sweep.
 * A premiership (Classic, or a League career's finals title) is never a sacking,
 * even when another goal is missed and patience lands on zero. The next season
 * starts from that patience.
 */
export function reviewObjectives(state: GameState, outcome: SeasonOutcome): BoardReview {
  // Old saves can already ask for a thirteenth building. Keep any legacy duplicates
  // in the count, but never award a grant or take patience for an impossible target.
  const objectives = state.objectives
    .filter(o => o.kind !== 'build' || o.target <= (o.buildCapacity ?? buildCapacity(state)))
    .map((o): Objective => ({ ...o, status: evaluateObjective(o, state, outcome) ? 'met' : 'missed' }));
  const met = objectives.filter((o) => o.status === 'met').length;
  const missed = objectives.length - met;
  let patience = state.boardPatience - missed;
  if (objectives.length > 0 && missed === 0) patience += 1;
  patience = Math.max(0, Math.min(BOARD.MAX_PATIENCE, patience));
  return {
    objectives, met, missed, patience,
    reputation: Math.min(100, state.reputation + met * BOARD.REP_PER_MET),
    // The cash grant scales with difficulty; the reputation for meeting one does not.
    grant: scaledMoney(met * BOARD.GRANT_PER_MET, difficultyMultipliers(state.settings.difficulty).prize),
    sacked: !outcome.premiership && patience <= 0,
  };
}

/** Why the board pulled the trigger, for the game-over summary. */
export function sackingReason(review: Pick<BoardReview, 'objectives'>): string {
  const missed = review.objectives.filter((o) => o.status === 'missed').map((o) => o.text.toLowerCase());
  return missed.length > 0
    ? `The board's patience ran out after you failed to: ${missed.join('; ')}.`
    : 'The board has lost patience with your results.';
}

/**
 * What a missed goal looked like, as "you …" would finish it. Read from the goal's saved
 * wording (`objectivesForField` above writes it) and the season's own ladder place, so an
 * old review says the same thing. Any other wording falls back to the goal itself.
 */
function missedGoal(text: string, ladderPosition: number): string {
  const top = Number(/^Finish in the top (\d+)/.exec(text)?.[1] ?? 0);
  const short = ladderPosition - top;
  if (top > 0 && short > 0) {
    return `finished ${ordinal(ladderPosition)}, ${short} ${short === 1 ? 'place' : 'places'} short of ${top === 1 ? 'top spot' : `the top ${top}`}`;
  }
  const rival = /^Finish above (.+?)(?:, our derby rival)?$/.exec(text)?.[1];
  if (rival) return `ended up below ${rival}`;
  const facilities = /^Have (\d+) facilities built$/.exec(text)?.[1];
  if (facilities) return `stopped short of ${facilities} facilities`;
  return `didn't ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/**
 * Why the board feels the way it does, in one sentence for the season review (#1776).
 * Built only from that season's saved record, so History never reads today's club.
 * Every miss costs one patience, so every miss is named, the same goals
 * `sackingReason` lists. '' when the board set no goals.
 */
export function boardVerdictReason(entry: Pick<SeasonRecord, 'ladderPosition' | 'premiership' | 'review'>): string {
  const board = entry.review?.board;
  if (!board || board.objectives.length === 0) return '';
  const missed = board.objectives.filter((o) => !o.met).map((o) => missedGoal(o.text, entry.ladderPosition));
  if (missed.length === 0) return "You met every goal the board set, so they've got nothing to grumble about.";
  const last = missed[missed.length - 1]!;
  const what = missed.length === 1 ? last : `${missed.slice(0, -1).join(', ')}, and ${last}`;
  if (board.sacked) return `The board's patience ran out after you ${what}.`;
  // Says what is so, not what would have happened: the #837 trip repair can lower a closed
  // review to 0, so 0 with a title does not prove the title is what stopped a sacking.
  if (entry.premiership && board.patience === 0) return `You ${what} and the board has no patience left, but nobody sacks a title-winning coach.`;
  return `You ${what}, which cost you ${missed.length === 1 ? 'a point' : `${missed.length} points`} of patience.`;
}

/** Game-over summary figures (pure). */
export function sackedSummary(state: GameState): {
  seasons: number; premierships: number; bestFinish: number | null; reputation: number; reason: string; season: number;
} {
  const ranked = state.history.filter((h) => h.ladderPosition > 0);
  return {
    seasons: state.history.length,
    premierships: state.history.filter((h) => h.premiership).length,
    bestFinish: ranked.length ? Math.min(...ranked.map((h) => h.ladderPosition)) : null,
    reputation: state.reputation,
    reason: state.sacked?.reason ?? '',
    season: state.sacked?.season ?? state.season,
  };
}

/**
 * Season-end board work, called by the fixtures season hook while the final
 * ladder still exists: prize money, objective review, grant, patience, sacking.
 * Reputation from objectives is applied here (the fixtures hook has already set
 * its own reputation, which we read live).
 */
export function applyBoardReview(outcome: SeasonOutcome): BoardReview {
  const s = getState();
  if (hasStructuralCalendar(s)) return { objectives: s.objectives, met: 0, missed: 0, patience: s.boardPatience, reputation: s.reputation, grant: 0, sacked: false };
  const prize = scaledMoney(finalsPrize(outcome), difficultyMultipliers(s.settings.difficulty).prize);
  if (prize > 0) {
    earnMoney(prize, 'finals prize money');
    bus.emit('ui:notify', { text: `Finals prize money: ${fmtMoney(prize)}.`, kind: 'success' });
  }

  // The season's board loan (N14.3) is repaid before the board judges the season, so a
  // club is not "solvent" on borrowed money; the prize just paid helps cover it.
  const repaid = repayBoardLoan();
  if (repaid > 0) bus.emit('ui:notify', { text: `Board loan repaid: ${fmtMoney(repaid)}.`, kind: 'info' });

  const after = getState();
  const review = reviewObjectives(after, outcome);
  if (review.grant > 0) earnMoney(review.grant, 'board grant');
  const sacked = review.sacked ? { season: s.season - 1, reason: sackingReason(review) } : undefined;
  setState({
    objectives: review.objectives,
    boardPatience: review.patience,
    reputation: review.reputation,
    ...(sacked ? { sacked } : {}),
  });

  if (review.objectives.length > 0) {
    bus.emit('ui:notify', {
      text: review.missed === 0
        ? `Board: all ${review.met} objectives met. +${fmtMoney(review.grant)} grant, supporters up.`
        : `Board: ${review.met} met, ${review.missed} missed. Patience ${review.patience}/${BOARD.MAX_PATIENCE}.`,
      kind: review.missed === 0 ? 'success' : 'danger',
      quiet: true, // the review's Board line (N14)
    });
  }
  if (sacked) bus.emit('board:sacked', sacked);
  return review;
}

/** Replace this season's objectives with freshly generated ones when missing/stale. */
export function ensureObjectives(): void {
  const s = getState();
  if (hasStructuralCalendar(s)) return;
  if (s.sacked || s.objectives.length > 0 || s.league.clubs.length === 0) return;
  setState({ objectives: generateObjectives(s) });
}

/** Saved League standings keep their published tiebreak order; legacy uses points/difference. */
function ladderOrder(state: LeagueReadState): GameState['league']['ladder'] {
  const view = leagueSeasonView(state);
  if (view) return view.ladder;
  return [...state.league.ladder].sort((a, b) => b.points - a.points
    || (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst));
}

/** One-line status for UI, e.g. "Finish in the top 8 — pending". */
export function objectiveLine(o: Objective, state: GameState): string {
  if (o.status !== 'pending') return `${o.text} — ${o.status === 'met' ? 'met' : 'missed'}`;
  switch (o.kind) {
    case 'solvent': return `${o.text} — now ${fmtMoney(state.money)}`;
    case 'build': return `${o.text} — ${state.facilities.length} now`;
    case 'finals': {
      const ladder = ladderOrder(state);
      const rank = ladder.findIndex((r) => r.clubId === state.clubId) + 1;
      return `${o.text} — ${ladder.some((r) => r.played > 0) && rank > 0 ? `currently ${ordinal(rank)}` : 'season not started'}`;
    }
    default: return `${o.text} — pending`;
  }
}

// ── Objective risk (#368) ────────────────────────────────────────────────────
// How each pending objective stands mid-season, for "The board wants" on the Ladder and
// Staff & Board (#1379). A read only: objectives are still judged at season end.

export type ObjectiveRisk = 'on-track' | 'at-risk' | 'off-track';

/** The word the hub and Staff & Board show for each risk. */
export const RISK_WORD: Readonly<Record<ObjectiveRisk, string>> = {
  'on-track': 'On track', 'at-risk': 'At risk', 'off-track': 'Off track',
};

/** Below the finals target (or the rival) with this many rounds or fewer left: at risk. */
export const RISK_ROUNDS_LEFT = 8;
/** Short of the build target with this many weeks or fewer left: at risk, and off track at the next. */
export const BUILD_RISK_WEEKS = 10;
export const BUILD_OFF_WEEKS = 3;

/** Where the club and the clubs around it stand, and the regular-season rounds it has left. */
export interface LadderStanding {
  /** 1 = top; 0 before a round is in. */
  rank: number;
  points: number;
  /** Points of the club at ladder place `n` (1-based), or 0. */
  pointsAt(n: number): number;
  roundsLeft: number;
}

export function ladderStanding(state: Pick<GameState, 'league' | 'clubId'> & Partial<Pick<GameState, 'week' | 'season' | 'competitions'>>, clubId: string = state.clubId): LadderStanding {
  const order = ladderOrder(state);
  const started = order.some((r) => r.played > 0);
  const view = leagueSeasonView(state);
  const i = order.findIndex((r) => r.clubId === clubId);
  return {
    rank: started && i >= 0 ? i + 1 : 0,
    points: i >= 0 ? order[i]!.points : 0,
    pointsAt: (n) => order[n - 1]?.points ?? 0,
    roundsLeft: view ? remainingLeagueFixtures(view).filter(f => f.fixture.homeId === clubId || f.fixture.awayId === clubId).length : state.league.fixtures.filter((f) => !f.result && f.round > 0 && f.round <= SEASON_ROUNDS
      && (f.homeId === clubId || f.awayId === clubId)).length,
  };
}

/** Behind on the ladder by `gap` points: off track when the rounds left can't make it up (saved win points, legacy 2), at risk late or when it needs more than every other win. */
function ladderRisk(gap: number, roundsLeft: number, winPoints = 2): ObjectiveRisk {
  if (gap > roundsLeft * winPoints) return 'off-track';
  return roundsLeft <= RISK_ROUNDS_LEFT || gap > roundsLeft * winPoints / 2 ? 'at-risk' : 'on-track';
}

/**
 * How a pending objective stands now (#368). Finals and the rival read the ladder
 * against the rounds left; the solvency floor reads the money against the HUD's
 * runway (`runwayWeeks`, null when the club is not losing money) over the weeks
 * left before the season is judged; the build target reads the facilities built
 * against the weeks left. A judged objective is on track (there is nothing left to do).
 */
export function objectiveRisk(o: Objective, state: GameState, runwayWeeks: number | null = null): ObjectiveRisk {
  if (o.status !== 'pending') return 'on-track';
  const view = leagueSeasonView(state);
  const winPoints = view?.instance.definition.standings?.win ?? 2;
  const weeksLeft = view?.choiceRequired ? 0 : Math.max(0, (view?.calendar.slots.length ?? WEEKS_PER_SEASON) - state.week + 1);
  switch (o.kind) {
    case 'finals': {
      const me = ladderStanding(state);
      if (me.rank === 0 || me.rank <= o.target) return 'on-track';
      return ladderRisk(me.pointsAt(o.target) - me.points, me.roundsLeft, winPoints);
    }
    case 'beatRival': {
      if (!o.rivalId) return 'on-track';
      const me = ladderStanding(state);
      const them = ladderStanding(state, o.rivalId);
      if (me.rank === 0 || them.rank === 0 || me.rank < them.rank) return 'on-track';
      // Level on points still counts: he has to finish above.
      return ladderRisk(them.points - me.points, me.roundsLeft, winPoints);
    }
    case 'solvent': {
      const burning = runwayWeeks !== null;
      if (state.money < o.target) return burning ? 'off-track' : 'at-risk';
      if (!burning) return 'on-track';
      // The runway is the balance over the weekly burn: project the season's end.
      const burn = runwayWeeks > 0 ? Math.max(0, state.money) / runwayWeeks : Infinity;
      return state.money - burn * weeksLeft < o.target ? 'at-risk' : 'on-track';
    }
    case 'build': {
      if (state.facilities.length >= o.target) return 'on-track';
      return weeksLeft <= BUILD_OFF_WEEKS ? 'off-track' : weeksLeft <= BUILD_RISK_WEEKS ? 'at-risk' : 'on-track';
    }
  }
}

const RISK_RANK: Readonly<Record<ObjectiveRisk, number>> = { 'on-track': 0, 'at-risk': 1, 'off-track': 2 };

/** The single worst objective that is at risk or worse, or null when every one is on track. Earlier objectives win ties. */
export function worstObjective(state: GameState, runwayWeeks: number | null = null): { objective: Objective; risk: ObjectiveRisk } | null {
  let worst: { objective: Objective; risk: ObjectiveRisk } | null = null;
  for (const o of state.objectives) {
    const risk = objectiveRisk(o, state, runwayWeeks);
    if (risk !== 'on-track' && (!worst || RISK_RANK[risk] > RISK_RANK[worst.risk])) worst = { objective: o, risk };
  }
  return worst;
}

/** Register the new-season hook (after fixtures-season at order 10). */
export function registerBoardSystem(): void {
  const announceObjectives = (quiet = false): void => {
    const s = getState();
    if (s.sacked || hasStructuralCalendar(s)) return;
    const objectives = generateObjectives(s);
    setState({ objectives });
    bus.emit('ui:notify', {
      text: s.season === 1
        ? EXPANSION_COPY.objectives(objectives, coachAddress(s))
        : `${coachAddress(s)}, the board's objectives for season ${s.season}: ${objectives.map((o) => o.text).join(' · ')}.`,
      kind: 'info',
      quiet,
      from: 'coach',
    });
  };
  registerSeasonHook('board-season', 20, () => announceObjectives());
  const s = getState();
  // The first goals belong in News without queuing a toast over the tutorial.
  if (!s.sacked && s.objectives.length === 0 && s.league.clubs.length > 0) announceObjectives(true);
  else ensureObjectives();
}
