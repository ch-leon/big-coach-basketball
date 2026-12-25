// src/systems/rivalRound.ts — the rival-v-rival fixtures of a round, played on the same match as
// the player's own (N9.2), so the whole league is on one engine. A match takes about 50 ms
// headless; the round runs off the main thread (matchWorker.ts) while the player watches his own
// match, and the week waits for both. Fast-forward keeps the cheap sim (fixtures.ts, on the live
// match's scale). Pure apart from the Worker glue at the bottom: jobs from state, results back into state.
import { currentRound } from '../core/season';
import type { GameState, RivalClub } from '../core/state';
import type { MatchResult, TeamSheet } from '../sim/events';
import type { Rng } from '../utils/rng';
import { DEFAULT_PLAYER_COLORS, ON_FIELD } from '../config';
import { canUseWorker, playMatchJob, playMatchesInWorker, type MatchJob } from './matchJobs';
import { hashString, teamSheetFromRival, teamSheetFromSquad, withRivalStyle } from '../match/club/sheets';
import { quickBox } from '../match/club/quickBox';
import { DEFAULT_TACTICS, type TeamTactics } from '../match/club/plans';
import { kickoffSquad } from './kickoffFitness';
import { withLentGear } from './gear';
import { withMatchMorale } from '../data/morale';
import { weekHeld } from '../core/time';
import { lineupAbsences } from './playerAvailability';
import { autoPick, isFieldable, isSelectable, learningCentre, resolveLineup, type LineupAvailability } from './lineup';
import { applyMatchStats } from './stats';
import { injureRivalPlayers } from './rivals';
import { calendarFixtureContext, currentCalendarFixtures, finaliseCalendarRound, fixtureBridge, hasStructuralCalendar, sameFixtureIdentity, type RoundResult } from './competitionCalendar';

/** One rival fixture to play: the sheets and the seed. */
export interface RivalJob {
  fixture?: GameState['league']['fixtures'][number];
  round: number;
  homeId: string;
  awayId: string;
  home: TeamSheet;
  away: TeamSheet;
  seed: number;
}

/**
 * A rival's side for a match against another rival: its own fit players
 * through the sheet builder with its coach's auto-pick (#69, #74), or the
 * strength-built sheet when it has fewer than five fit. Either way it plays its
 * club's own style (#90). No difficulty scaling: that is for the sides the
 * player faces.
 */
export function rivalSheet(club: RivalClub): TeamSheet {
  const fit = (club.squad ?? []).filter(isFieldable);
  return fit.length >= ON_FIELD
    ? withRivalStyle(teamSheetFromSquad(fit, club.id, club.name, club.colors, resolveLineup(autoPick(fit), fit)), club)
    : teamSheetFromRival(club);
}

// Scouting runs before recovery. Matchday supplies its actual, already healed roster.
// A held week has already run recovery, so use the squad as it is (same as Lineup).
// A curfew omission sits out and a signed trainee uses the kick-off precision (#1360, #1361).
export function kickoffRoster(state: GameState, absent?: LineupAvailability) {
  return kickoffSheet(state, absent)?.roster ?? [];
}

/** The whole side kickoffRoster reads (the five and the bench, lent gear included), or null with nobody fit. */
export function kickoffSheet(state: GameState, absent?: LineupAvailability): TeamSheet | null {
  const away = lineupAbsences(state, absent);
  const squad = weekHeld() ? state.squad : kickoffSquad(state);
  if (!squad.some(p => isSelectable(p, away))) return null;
  const side = resolveLineup(state.lineup ?? autoPick(squad), squad, away);
  // The same five the match will field, lent gear (Specials, #1583) and morale included, so scouting and kick-off agree.
  return withMatchMorale(state, withLentGear(state, teamSheetFromSquad(squad, state.clubId, state.clubName, DEFAULT_PLAYER_COLORS,
    side, away, undefined, learningCentre(state))));
}

/** The plan a rival plays. */
export function rivalStyle(club: RivalClub): TeamTactics {
  return rivalSheet(club).tactics ?? { ...DEFAULT_TACTICS };
}

/** The round's unplayed rival-v-rival fixtures as jobs, one seed each from `rng` in fixture order. */
export function rivalJobs(state: GameState, rng: Rng, playerId: string): RivalJob[] {
  const round = currentRound(state);
  const byId = new Map(state.league.clubs.map((c) => [c.id, c] as const));
  const jobs: RivalJob[] = [];
  const structural = hasStructuralCalendar(state);
  const fixtures = structural ? currentCalendarFixtures(state).map(fixtureBridge) : state.league.fixtures;
  for (const f of fixtures) {
    if ((!structural && f.round !== round) || f.result || f.homeId === playerId || f.awayId === playerId) continue;
    const home = byId.get(f.homeId);
    const away = byId.get(f.awayId);
    if (!home || !away) continue;
    if (structural) {
      const minimum = calendarFixtureContext(state, f)!.instance.definition.lineup.onField;
      // Let the cheap path record a forfeit; never manufacture a replacement sheet.
      if ([home, away].some(c => (c.squad ?? []).filter(isFieldable).length < minimum)) continue;
    }
    jobs.push({
      round: f.round, ...(structural ? { fixture: f } : {}), homeId: f.homeId, awayId: f.awayId, home: rivalSheet(home), away: rivalSheet(away),
      seed: rng.int(1, 2 ** 31),
    });
  }
  return jobs;
}

/** Play one job, headless. */
export function playRivalJob(job: RivalJob): MatchResult {
  return playMatchJob(rivalMatchJob(job));
}

/**
 * The round's results into the league: the scores (a League career's as one round, so the
 * save is checked once and not once a result, #739; otherwise each through `applyResult`),
 * then the injuries onto the rivals' squads and the players' match stats onto their records.
 */
export function applyRivalResults(
  state: GameState,
  jobs: readonly RivalJob[],
  results: readonly MatchResult[],
  applyResult: (s: GameState, f: GameState['league']['fixtures'][number], r: { homeScore: number; awayScore: number }) => GameState,
): GameState {
  let next = state;
  const structural = hasStructuralCalendar(state);
  const open = (s: GameState, job: RivalJob) => {
    const f = structural
      ? currentCalendarFixtures(s).map(fixtureBridge).find(x => job.fixture && sameFixtureIdentity(x, job.fixture))
      : s.league.fixtures.find((x) => x.round === job.round && x.homeId === job.homeId && x.awayId === job.awayId);
    return f && !f.result ? f : undefined;
  };
  if (structural) {
    const round = jobs.flatMap((job, i): RoundResult[] => {
      const r = results[i], bridge = open(state, job);
      return r && bridge ? [{ bridge, score: { homeScore: r.homeScore, awayScore: r.awayScore } }] : [];
    });
    next = finaliseCalendarRound(state, round);
    if (next === state) return state;
  }
  jobs.forEach((job, i) => {
    const r = results[i];
    const f = r && open(structural ? state : next, job);
    if (!r || !f || (structural && open(next, job))) return; // no result, or one the calendar refused
    if (!structural) {
      const applied = applyResult(next, f, { homeScore: r.homeScore, awayScore: r.awayScore });
      if (applied === next) return;
      next = applied;
    }
    let clubs = injureRivalPlayers(next.league.clubs, r.injuries.filter((x) => x.playerId));
    clubs = clubs.map((c) => {
      const sheet = c.id === job.homeId ? job.home : c.id === job.awayId ? job.away : null;
      if (!sheet || !c.squad) return c;
      return { ...c, squad: applyMatchStats(c.squad, r.players, sheet, next.season) };
    });
    next = { ...next, league: { ...next.league, clubs } };
  });
  return next;
}

/** A rival fixture that got a quick score, and the clubs as they were for it. */
export interface ScoredFixture {
  fixture: GameState['league']['fixtures'][number];
  home: RivalClub;
  away: RivalClub;
  score: { homeScore: number; awayScore: number };
}

/**
 * The players' numbers from fixtures nobody played out (#111): a box score to fit each quick score
 * (match/club/quickBox.ts), onto the same records a played match adds to. Its dice are its own,
 * from the career and the fixture, so nothing else in the week moves.
 */
export function applyQuickBoxes(state: GameState, played: readonly ScoredFixture[]): GameState {
  if (!played.length) return state;
  const squads = new Map(state.league.clubs.map((c) => [c.id, c.squad]));
  for (const { fixture: f, home, away, score } of played) {
    const sheets = [rivalSheet(home), rivalSheet(away)] as const;
    const seed = hashString(`box:${state.season}:${f.id ?? f.round}:${f.homeId}:${f.awayId}:${score.homeScore}:${score.awayScore}`);
    const box = quickBox(...sheets, score, seed);
    for (const sheet of sheets) {
      const squad = squads.get(sheet.clubId);
      if (squad) squads.set(sheet.clubId, applyMatchStats(squad, box, sheet, state.season));
    }
  }
  return { ...state, league: { ...state.league, clubs: state.league.clubs.map((c) => (squads.get(c.id) === c.squad ? c : { ...c, squad: squads.get(c.id)! })) } };
}

// ── Off the main thread ─────────────────────────────────────────────────────

/** A rival job as a match job for the shared worker (matchJobs.ts, N10.3). */
export function rivalMatchJob(job: RivalJob): MatchJob {
  return { home: job.home, away: job.away, opts: { seed: job.seed } };
}

/** How long the worker gets before the round is played on the main thread instead (ms): a round takes a few seconds on a phone, so this only catches one that has hung. */
export const RIVAL_WORKER_TIMEOUT_MS = 120_000;

/** Play the jobs in a Web Worker; on any failure or silence, play them here instead. */
export function playRivalJobsInWorker(jobs: readonly RivalJob[], timeoutMs = RIVAL_WORKER_TIMEOUT_MS): Promise<MatchResult[]> {
  return playMatchesInWorker(jobs.map(rivalMatchJob), timeoutMs);
}

export { canUseWorker };
