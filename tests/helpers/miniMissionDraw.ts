import { onTestFinished, vi } from 'vitest';
import type { MiniMissionKind } from '../../src/data/miniMissions';
import { getState, setState } from '../../src/core/state';
import { EVENTS } from '../../src/config';
import { makeRng } from '../../src/utils/rng';
import * as offers from '../../src/systems/miniMissions/offers';

const candidates = offers.miniMissionCandidates;

/** These scenario tests need a particular Decision before they can exercise
 * its terms. Keep the draw pool they were written against for the setup
 * weeks only. The card window, eligibility, seeded pick, subject and real
 * weekly settlement still run. `who` narrows it to one player's story. Full career tests use the unrestricted deck. */
export function limitMissionDraws(throughWeek: number, pool: readonly MiniMissionKind[], who?: string) {
  const draw = vi.spyOn(offers, 'miniMissionCandidates').mockImplementation((s, now, cards) => {
    const eligible = candidates(s, now, cards);
    if (s.season !== 1 || s.week > throughWeek) return eligible;
    return eligible.filter(c => pool.some(kind => kind === c.card.id))
      .map(c => who ? { ...c, options: c.options.filter(t => t.people[0]!.id === who) } : c).filter(c => c.options.length);
  });
  onTestFinished(() => { draw.mockRestore(); });
}

export const initialStories = ['unhappyTalk', 'veteranMentor', 'rivalUnsettled'] as const;

/** Make this week's draw land and carry a mini mission: the deck is clear, the weekly roll hits, and two
 * eligible draws have already passed. Who is eligible still decides whose mission it is. */
export function dueMissionDraw() {
  const { eventDeck, miniMissions } = getState();
  let rng = 0;
  while (makeRng(rng).next() >= EVENTS.WEEKLY_CHANCE) rng++;
  setState({ eventDeck: { ...eventDeck, pending: [], lastDrawn: 0, rng }, miniMissions: { ...miniMissions, eligibleDrawsPassed: 2 } });
}
