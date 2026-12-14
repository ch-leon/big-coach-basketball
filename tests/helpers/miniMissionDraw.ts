import { onTestFinished, vi } from 'vitest';
import type { MiniMissionKind } from '../../src/data/miniMissions';
import * as offers from '../../src/systems/miniMissions/offers';

const candidates = offers.miniMissionCandidates;

/** These scenario tests need a particular Decision before they can exercise
 * its terms. Keep the draw pool they were written against for the setup
 * weeks only. The card window, eligibility, seeded pick, subject and real
 * weekly settlement still run. Full career tests use the unrestricted deck. */
export function limitMissionDraws(throughWeek: number, pool: readonly MiniMissionKind[]) {
  const draw = vi.spyOn(offers, 'miniMissionCandidates').mockImplementation((s, now, cards) => {
    const eligible = candidates(s, now, cards);
    if (s.season !== 1 || s.week > throughWeek) return eligible;
    return eligible.filter(c => pool.some(kind => kind === c.card.id));
  });
  onTestFinished(() => { draw.mockRestore(); });
}

export const initialStories = ['unhappyTalk', 'veteranMentor', 'rivalUnsettled'] as const;
