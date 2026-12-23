// src/systems/sponsorQuests.ts — the three sponsor quests, counted (#1018,
// docs/specs/club-loop-stage-3b-sponsors.md, Quests). Pure: each count is written
// into the same state change as the thing counted (a committed fixture result, a
// confirmed outreach day, a settled slot), so it saves or fails with it. Club loop
// careers only; no dice, no deadline, and nothing the match engine reads. A quest
// that is done stays done. Showing and announcing quests is #1023.
import type { GameState } from '../core/state';
import type { CompetitionFixture, CompetitionInstance } from '../data/competition';
import { SPONSOR_QUESTS, sponsorQuestFull, type SponsorQuestId } from '../data/sponsors';
import { clubLoopOn } from './clubLoopRules';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from './sponsorFixture';

type QuestState = Pick<GameState, 'clubLoop'>;
/** A quest is done once its saved count is full, and stays done. */
export function sponsorQuestDone(state: QuestState, id: SponsorQuestId): boolean {
  return state.clubLoop.sponsors.quests[id] >= sponsorQuestFull(id);
}

/** A quest as its sponsor's row will read it (#1023): the ask and current count. */
export interface SponsorQuestProgress {
  id: SponsorQuestId;
  name: string;
  count: number;
  target: number;
  done: boolean;
}

export function sponsorQuestProgress(state: QuestState, id: SponsorQuestId): SponsorQuestProgress {
  const quest = SPONSOR_QUESTS[id];
  const done = sponsorQuestDone(state, id);
  const saved = state.clubLoop.sponsors.quests[id];
  return { id, name: quest.name, count: Math.min(saved, quest.target), target: quest.target, done };
}

function withCount(state: GameState, id: SponsorQuestId, count: number): GameState {
  const sponsors = state.clubLoop.sponsors;
  const next = Math.min(sponsorQuestFull(id), count);
  if (next <= sponsors.quests[id]) return state;
  return { ...state, clubLoop: { ...state.clubLoop, sponsors: { ...sponsors, quests: { ...sponsors.quests, [id]: next } } } };
}

/**
 * Counts a played win by the player's club in its own league or finals.
 * Walkovers, forfeits, trials, Cup ties, losses and draws do not count.
 */
export function countSponsorQuestFixture(state: GameState, instance: CompetitionInstance, fixture: CompetitionFixture): GameState {
  const result = fixture.result;
  if (!clubLoopOn(state) || sponsorQuestDone(state, 'winDerby') || !ownsFixture(state, fixture)
    || fixture.status !== 'completed' || !result || !playedResult(result) || result.winnerId !== state.clubId
    || instance.id !== ownLeague(state)?.id || !isLeagueMatch(instance, fixture)) return state;
  return withCount(state, 'winDerby', state.clubLoop.sponsors.quests.winDerby + 1);
}

/** The radio's quest: one more outreach day, counted in the change that confirms the day. */
export function countSponsorQuestOutreach(state: GameState): GameState {
  if (!clubLoopOn(state)) return state;
  return withCount(state, 'outreachDays', state.clubLoop.sponsors.quests.outreachDays + 1);
}

/** The physio's quest: done when a slot settles with a Physio Centre placed (any copy, any level). */
export function settleSponsorQuestSlot(state: GameState): GameState {
  if (!clubLoopOn(state) || !state.facilities.some(f => f.defId === 'physioCentre')) return state;
  return withCount(state, 'physioCentre', sponsorQuestFull('physioCentre'));
}
