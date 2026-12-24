// src/match/hoops/words/report.ts — the Monday back page: a headline and a few sentences on a
// finished match. Pure. It says what happened, how it went, who was best and one more
// thing, each only when the match has it (reportFacts.ts), in the lines of reportLines.ts.
import { TICK_S } from '../../core/engine';
import { fillLine } from './commentary';
import { reportFacts, type Fill, type StoryKind, type Told } from './reportFacts';
import { EXTRAS, HEADLINES, MEN, OPENERS, TURNS } from './reportLines';

/** A sentence as it was written: the list its line came from, the line, and what went in the blanks. */
export interface Written {
  from: string;
  line: string;
  fill: Fill;
  text: string;
}

export interface Report {
  kind: StoryKind;
  headline: Written;
  story: Written[];
}

/** A kind of match whose opener has told it already, so how it went says something else when it can. */
const TOLD: Partial<Record<StoryKind, string>> = { seesaw: 'changes' };

/**
 * The report. `number` is its issue (the match's seed will do). Headlines and openers are dealt in
 * turn, so the next one never has this one's. So are the rest, each a little out of step, so
 * that a line does not keep the same company.
 */
export function backPage(t: Told, number: number): Report {
  const issue = number >>> 0;
  const f = reportFacts(t, TICK_S);
  const write = (from: string, lines: readonly string[], fill: Fill, at = issue): Written => {
    const line = lines[at % lines.length]!;
    const text = fillLine(line, fill);
    if (text === null) throw new Error(`The back page has a blank it cannot fill: ${line}`);
    return { from, line, fill, text };
  };
  const turns = f.turns.length > 1 ? f.turns.filter((x) => x.topic !== TOLD[f.kind]) : f.turns;
  const turn = turns[issue % Math.max(1, turns.length)];
  const story = [write(`open:${f.kind}`, OPENERS[f.kind], f.main), ...(turn ? [write(`turn:${turn.topic}`, TURNS[turn.topic], turn.fill, issue + (issue >>> 2))] : []), write(`man:${f.man.shape}`, MEN[f.man.shape], f.man.fill, issue + (issue >>> 3))];
  const more = f.extras[issue % Math.max(1, f.extras.length)];
  if (more) story.push(write(`extra:${more.topic}`, EXTRAS[more.topic], more.fill, issue + (issue >>> 1)));
  return { kind: f.kind, headline: write(`head:${f.kind}`, HEADLINES[f.kind], f.main), story };
}
