// One practical next step, derived from the club as it stands. Never saved.
import type { GameState } from '../core/state';
import type { CoachMood } from '../art/coachFace';
import { FACILITY_CATALOG } from '../data/facility';
import { positionLabel } from '../data/player';
import { worstObjective } from '../systems/board';
import { isFieldable, LINEUP_SLOTS } from '../systems/lineup';
import { BENCH } from '../match/club/plans';
import { isScreenOpen } from '../systems/unlocks';
import { leagueSeasonView, nextSeasonFixture } from '../systems/leagueSeasonView';
import { decisionViews } from './decisions';
import { runwayLevel } from './hud';

export interface CoachContext {
  decisions: number;
  runwayWeeks: number | null;
}
export interface CoachSuggestion {
  text: string;
  screen: string | null;
  /** His face when it is a worry (#1726). A straight one otherwise. */
  mood?: CoachMood;
}

/** First match wins; slot order breaks ties, with no state writes or dice. */
export function coachSays(state: GameState, ctx: CoachContext): CoachSuggestion {
  const league = leagueSeasonView(state);
  if (league?.choiceRequired && !state.sacked) return { text: "Choose your league before we kick off next season.", screen: 'ladder' };
  if (ctx.decisions > 0) {
    const card = decisionViews(state)[0];
    if (card) return { text: `Sort out the ${card.title} card before we run out.`, screen: 'news' };
  }
  const spots = [
    ...LINEUP_SLOTS.map((position, i) => ({ id: state.lineup.starters[i], position })),
    ...Array.from({ length: BENCH.size }, (_, i) => ({ id: state.lineup.bench[i], position: 'bench' })),
  ];
  for (const spot of spots) {
    const player = state.squad.find((p) => p.id === spot.id);
    if (!player) return { text: `Fill that empty ${spot.position === 'bench' ? 'bench' : positionLabel(spot.position).toLowerCase()} spot in Lineup, coach.`, screen: 'lineup' };
    if (!isFieldable(player)) return { text: `${player.name} can't play. Get someone else in the lineup.`, screen: 'lineup', mood: 'worried' };
  }
  if (isScreenOpen(state, 'finance') && runwayLevel(ctx.runwayWeeks) !== 'ok') {
    const weeks = Math.max(0, Math.floor(ctx.runwayWeeks!));
    return { text: `${weeks} weeks of cash in the tin. Put the building plans away till that's sorted.`, screen: 'finance', mood: 'worried' };
  }
  const board = worstObjective(state, ctx.runwayWeeks);
  if (board && isScreenOpen(state, 'staff')) return { text: `The board's getting twitchy about this one. ${board.objective.text}.`, screen: 'staff', mood: 'worried' };
  for (const position of new Set(LINEUP_SLOTS)) {
    const needed = LINEUP_SLOTS.filter((p) => p === position).length;
    if (state.squad.filter((p) => p.position === position && isFieldable(p)).length < needed) {
      return { text: `We're short at ${positionLabel(position).toLowerCase()}. See who's on the recruit list.`, screen: 'recruit' };
    }
  }
  const trainingBuilt = state.facilities.some((f) => FACILITY_CATALOG[f.defId].training);
  if (!trainingBuilt && state.money >= FACILITY_CATALOG.trainingPaddock.cost) {
    return { text: "Get a court down, coach. The boys can't train on a promise.", screen: 'build' };
  }
  const fixture = nextSeasonFixture(state);
  const opponent = fixture && state.league.clubs.find((c) => c.id === (fixture.homeId === 'player' ? fixture.awayId : fixture.homeId));
  return { text: opponent ? `${opponent.name} next${league?.next ? ` · ${league.next.dateLabel} · ${league.next.stageLabel}` : ''}. All yours, coach. Play Week when you're set.` : "All yours, coach. Play Week when you're set.", screen: null };
}
