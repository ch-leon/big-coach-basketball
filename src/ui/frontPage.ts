// src/ui/frontPage.ts — a giant-killing in the Cup makes the front page (docs/specs/basketball-seasons.md
// §3): its headline and opening line, over the rest of the match's Monday page. Pure.
import type { Printed } from '../match/hoops/view/backPage';
import { fillLine } from '../match/hoops/words/commentary';
import { paperNames } from '../match/hoops/words/teamNames';
import type { GiantKilling } from '../systems/giantKilling';
import { hashString } from '../art/match/kit';

export const FRONT_PAGE_MAST = 'The Monday Front Page';

/** True of any win over a club from a higher league. Team names are plural and take no "the". */
export const GIANT_HEADLINES: readonly string[] = [
  'Giants killed! {winners} stun {losers}', '{losers} out! Who are {winners}?', '{winners} dump {losers} out of the Cup',
  'Stop the presses: {winners}', '{losers}, beaten by whom?', 'Cup shock! {winners} did what?',
];
/** The first is for any gap. `{league}` is the winners' league, `{above}` the losers'. */
export const GIANT_LEADS: readonly string[] = [
  '{winners} play in the {league}. {losers} play in the {above}. The Cup does not care: {score}.',
  '{losers} of the {above} are out of the Cup, beaten {score} by {winners} of the {league}.',
  'Somebody ring the {above}. {winners} have knocked {losers} out of the Cup, {score}, and the {league} is unbearable.',
  'On paper it was {above} against {league}. On the scoreboard it was {winners}, {score}, and {losers} had a long bus ride to think about it.',
];

/** The final, won by the smaller club. */
export const FINAL_HEADLINES: readonly string[] = [
  '{winners} win the Cup!', 'The Cup goes to {winners}. Yes, {winners}', 'Giants killed! {winners} lift the Cup',
];
export const FINAL_LEADS: readonly string[] = [
  '{winners} play in the {league} and they have won the Cup, beating {losers} of the {above} {score} in the final.',
  'The Cup is off to the {league}. {winners} beat {losers} {score} in the final, and nobody in the {above} is returning calls.',
];

/** The front page for a giant-killing. `page` is the match's own; its opener gives way to this one's. */
export function frontPage(killing: GiantKilling, names: Readonly<Record<string, string>>, leagues: { winners: string; losers: string },
  fixtureId: string, page?: Printed): Printed {
  const paper = paperNames({ home: names[killing.winnerId] ?? killing.winnerId, away: names[killing.loserId] ?? killing.loserId });
  const issue = hashString(fixtureId);
  const fill: Record<string, string> = { winners: paper.home, losers: paper.away, league: leagues.winners, above: leagues.losers, score: `${killing.score[0]}–${killing.score[1]}` };
  const write = (lines: readonly string[], at: number): string => fillLine(lines[at % lines.length]!, fill)!;
  return {
    mast: FRONT_PAGE_MAST,
    headline: write(killing.final ? FINAL_HEADLINES : GIANT_HEADLINES, issue),
    story: [write(killing.final ? FINAL_LEADS : GIANT_LEADS, issue + (issue >>> 3)), ...(page?.story.slice(1) ?? [])],
  };
}
