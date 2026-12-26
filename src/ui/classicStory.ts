// src/ui/classicStory.ts — the two lines under the Concrete Classic's scores
// (docs/specs/basketball-3x3.md §4): how the day went, then the man of the day. Pure, no dice.
import { hashString } from '../art/match/kit';
import { CLASSIC, wonGame, type ClassicRun, type ClassicStyle } from '../data/classic';

export const STYLE_NAME: Readonly<Record<ClassicStyle, string>> = { inside: 'Inside', outside: 'Outside', fast: 'Fast' };

/** By how many of the three were won. `{rival}` is the last club played. */
export const DAY_LINES: Readonly<Record<0 | 1 | 2 | 3, readonly string[]>> = {
  0: ['Three games, three losses, and one very quiet car ride home.', 'The concrete won. So did everybody else.', 'We came for the run and got exactly that.'],
  1: ['One win. We are telling people it was the important one.', 'Beat somebody, lost to two others, all home before dark.', 'One from three. The sausage sizzle was a clear highlight.'],
  2: ['Two wins from three. Not bad for a car park with a hoop in it.', 'Two from three. {rival} will remember the day too.', 'Won two and argued about the other one all the way home.'],
  3: ['Three from three. The trophy is a painted milk crate and it is ours.', 'Nobody got near us. The milk crate goes on the shelf.', 'Unbeaten. {rival} asked for a rematch and were told next year.'],
};
/** On the way they played, naming one of the four. */
export const STYLE_LINES: Readonly<Record<ClassicStyle, readonly string[]>> = {
  inside: ['{man} set up under the hoop and would not be moved.', '{man} spent the day backing people into the fence.'],
  outside: ['{man} kept launching from the driveway side, and enough of them dropped.', '{man} shot it like the hoop owed him money.'],
  fast: ['{man} ran until the other lot asked for water.', '{man} was gone before anyone had checked the ball.'],
};

export function classicStory(run: ClassicRun): [string, string] {
  const issue = hashString(`${run.season}:${run.games.map(g => `${g.us}-${g.them}`).join()}`);
  const pick = (lines: readonly string[], at: number): string => lines[at % lines.length]!;
  const wins = run.games.filter(wonGame).length as 0 | 1 | 2 | 3;
  return [
    pick(DAY_LINES[wins], issue).replace('{rival}', run.games[CLASSIC.rounds - 1]!.rivalName),
    pick(STYLE_LINES[run.style], issue >>> 4).replace('{man}', run.men[(issue >>> 8) % (CLASSIC.men - 1)]!.name),
  ];
}
