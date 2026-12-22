// Expansion wording is kept together for future content packs. No simulation rules.
import type { GameState, Objective } from '../core/state';
import { fmtMoney } from '../utils/money';
import { coachAddress } from './coachName';

export const EXPANSION_COPY = {
  title: "You're in the league",
  admitted: (club: string): string => `${club} is in the league. You've got the first crack at coaching them.`,
  bank: (money: number): string => `There's ${fmtMoney(money)} in the tin. Cover the weekly bills before anyone starts talking about a Friday shout.`,
  objectives: (goals: readonly Objective[], address?: string): string => `${address ? `${address}, here's` : "Here's"} what the board wants in our first season in the league. ${goals.map((o) => o.text).join(' · ')}.`,
  work: "Righto, let's get to work",
  skip: 'Skip intro',
  review: "First season in the league done. Let's see how we pulled up.",
} as const;

/** Mick is glad to be in the league. The bank and the goals he says straight. */
export const expansionIntroMood = (line: number): { mood?: 'pleased' } => (line === 0 ? { mood: 'pleased' } : {});

export function expansionIntroLines(state: GameState, objectives: readonly Objective[]): string[] {
  return [EXPANSION_COPY.admitted(state.clubName), EXPANSION_COPY.bank(state.money), EXPANSION_COPY.objectives(objectives, coachAddress(state))];
}
