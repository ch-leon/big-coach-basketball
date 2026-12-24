// src/match/club/rules.ts — the match rules a competition is played under, as its saved
// definition records them. They are the match's own (hoops/knobs.ts), read here so a
// competition saved under other rules is refused rather than played wrong.
import { HOOPS } from '../hoops/knobs';

export interface MatchRules {
  quarters: number;
  quarterSeconds: number;
  overtimeSeconds: number;
}
export const clubMatchRules = (): MatchRules => ({
  quarters: HOOPS.match.quarters, quarterSeconds: HOOPS.clock.quarter, overtimeSeconds: HOOPS.clock.overtime,
});
