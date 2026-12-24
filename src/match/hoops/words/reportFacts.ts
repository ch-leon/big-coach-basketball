// src/match/hoops/words/reportFacts.ts — what the Monday back page may say of a match: its
// kind (a comeback, an upset, a buzzer-beater) and the numbers behind it, read off the event
// log, the flow and the box score. Every blank in a line (reportLines.ts) is one of these.
import { otherSide, type Side } from '../court';
import { matchFlow, type MatchFlow } from '../flow';
import type { HoopsEvent, ManView } from '../snapshot';
import { gameScore, type PlayerLine } from '../totals';
import { isDunkMake } from '../view/show/styles';
import { countWord } from './commentary';

/** The first of these that is true is the story. */
export type StoryKind = 'draw' | 'buzzer' | 'upset' | 'comeback' | 'overtime' | 'blowout' | 'close' | 'seesaw' | 'wire' | 'steady';

/** The report's own numbers, in points unless it says otherwise. None is a match knob. */
export const STORY = {
  /** The winners' rating this far under the losers' is an upset. */
  upset: 6,
  /** Won from this far behind, by this many, by no more than this few; and lead changes that make a see-saw. */
  comeback: 8,
  blowout: 12,
  close: 3,
  seesaw: 5,
  /** A last basket this near the end beat the buzzer, seconds. */
  buzzer: 1.2,
  /** What is worth a sentence: a run, a quarter's margin, a man's dunks, and one side's edge in each count. */
  run: 8,
  quarter: 5,
  dunks: 2,
  boards: 5,
  turnovers: 4,
  threes: 3,
  free: 5,
  bench: 7,
} as const;

/** What the report is written from. `ratings` are the two sides' on paper; without them nothing is an upset. */
export interface Told {
  events: readonly HoopsEvent[];
  men: readonly ManView[];
  teams: Readonly<Record<Side, string>>;
  score: Readonly<Record<Side, number>>;
  /** Points by quarter. */
  periods: Readonly<Record<Side, readonly number[]>>;
  /** Quarters before any overtime. */
  quarters: number;
  lines: readonly PlayerLine[];
  best: PlayerLine;
  ratings?: Readonly<Record<Side, number>> | undefined;
}

/** The names and numbers a line can ask for. */
export type Fill = Record<string, string>;

export interface Facts {
  kind: StoryKind;
  /** The winners; home in a draw. */
  won: Side;
  flow: MatchFlow;
  /** What fills the opener and the headline. */
  main: Fill;
  /** How it went: the topics there is something to say of, each with its fill. */
  turns: { topic: Turn; fill: Fill }[];
  /** The player of the match. */
  man: { shape: Shape; fill: Fill };
  /** Anything else worth a line. */
  extras: { topic: Extra; fill: Fill }[];
}
export type Turn = 'run' | 'quarter' | 'changes' | 'half' | 'level-half';
export type Shape = 'scorer' | 'boards' | 'passer' | 'thief' | 'wall';
export type Extra = 'dunks' | 'other' | 'boards' | 'turnovers' | 'threes' | 'free' | 'bench';

const QUARTER = ['first quarter', 'second quarter', 'third quarter', 'fourth quarter'];
/** `third quarter`, `overtime`, `second overtime`. */
const quarterWords = (q: number, quarters: number): string => (q <= quarters ? QUARTER[q - 1] ?? `${q}th quarter` : q === quarters + 1 ? 'first overtime' : `${['second', 'third', 'fourth', 'fifth'][q - quarters - 2] ?? 'last'} overtime`);

/** The basket that won it with nothing after it but the horn, or null. */
export function buzzerBeater(events: readonly HoopsEvent[], score: Readonly<Record<Side, number>>, tickS: number): HoopsEvent | null {
  const end = events.findIndex((e) => e.kind === 'end');
  const last = events.map((e, i) => ({ e, i })).filter(({ e }) => e.kind === 'make').pop();
  if (!last || last.e.free || end < 0) return null;
  const { e } = last;
  const margin = score[e.side] - score[otherSide(e.side)];
  // It won it: they were level or behind before it.
  if (margin <= 0 || margin > e.points!) return null;
  return (events[end]!.tick - e.tick) * tickS <= STORY.buzzer ? e : null;
}

export function reportFacts(t: Told, tickS: number): Facts {
  const flow = matchFlow(t.events);
  const { home, away } = t.score;
  const draw = home === away;
  const won: Side = away > home ? 'away' : 'home';
  const lost = otherSide(won);
  const margin = Math.abs(home - away);
  const name = (id: number): string => t.men[id]!.name;
  const sum = (side: Side, f: (l: PlayerLine) => number): number => t.lines.filter((l) => l.side === side).reduce((a, l) => a + f(l), 0);
  const down = Math.abs(flow.biggestLead[lost]?.lead ?? 0);
  const up = Math.abs(flow.biggestLead[won]?.lead ?? 0);
  const last = buzzerBeater(t.events, t.score, tickS);
  const extra = flow.quarters - t.quarters;
  const kind: StoryKind = draw ? 'draw'
    : last ? 'buzzer'
    : t.ratings && t.ratings[lost] - t.ratings[won] >= STORY.upset ? 'upset'
    : down >= STORY.comeback ? 'comeback'
    : extra > 0 ? 'overtime'
    : margin >= STORY.blowout ? 'blowout'
    : margin <= STORY.close ? 'close'
    : flow.leadChanges.length >= STORY.seesaw ? 'seesaw'
    : down === 0 ? 'wire' : 'steady';
  const main: Fill = {
    winners: t.teams[won], losers: t.teams[lost], score: `${Math.max(home, away)}–${Math.min(home, away)}`, margin: countWord(margin),
    ...(down ? { down: countWord(down) } : {}), ...(up ? { up: countWord(up) } : {}),
    ...(last ? { hero: name(last.man!) } : {}),
    ...(extra > 0 ? { overtimes: extra === 1 ? 'overtime' : `${countWord(extra)} overtimes` } : {}),
  };

  const turns: Facts['turns'] = [];
  const run = flow.biggestRun;
  if (run && run.points >= STORY.run) {
    const [a, b] = [run.from.quarter, run.to.quarter];
    turns.push({ topic: 'run', fill: { side: t.teams[run.side], other: t.teams[otherSide(run.side)], points: countWord(run.points), when: a === b ? `in the ${quarterWords(a, t.quarters)}` : `from the ${quarterWords(a, t.quarters)} into the ${quarterWords(b, t.quarters).replace(' quarter', '')}` } });
  }
  const gaps = t.periods.home.slice(0, t.quarters).map((h, i) => h - t.periods.away[i]!);
  const at = gaps.reduce((x, g, i) => (Math.abs(g) > Math.abs(gaps[x]!) ? i : x), 0);
  if (Math.abs(gaps[at] ?? 0) >= STORY.quarter) {
    const side: Side = gaps[at]! > 0 ? 'home' : 'away';
    turns.push({ topic: 'quarter', fill: { side: t.teams[side], other: t.teams[otherSide(side)], quarter: quarterWords(at + 1, t.quarters), q: `${t.periods[side][at]!}–${t.periods[otherSide(side)][at]!}` } });
  }
  if (flow.leadChanges.length >= 3) turns.push({ topic: 'changes', fill: { times: countWord(flow.leadChanges.length) } });
  // Half-time is between two quarters, so an odd number of them has none.
  if (!turns.length && t.quarters % 2 === 0) {
    const half = (k: Side): number => t.periods[k].slice(0, t.quarters / 2).reduce((a, b) => a + b, 0);
    const [h, a] = [half('home'), half('away')];
    const front: Side = a > h ? 'away' : 'home';
    turns.push(h === a ? { topic: 'level-half', fill: { each: String(h) } } : { topic: 'half', fill: { side: t.teams[front], other: t.teams[otherSide(front)], half: `${Math.max(h, a)}–${Math.min(h, a)}` } });
  }

  const b = t.best;
  const shape: Shape = b.blocks >= 3 ? 'wall' : b.steals >= 3 ? 'thief' : b.assists >= 5 ? 'passer' : b.rebounds >= 7 ? 'boards' : 'scorer';
  const count = (n: number, one: string): string => (n === 1 ? `one ${one}` : `${countWord(n)} ${one}s`);
  const man: Facts['man'] = { shape, fill: {
    man: name(b.id), team: t.teams[b.side], points: count(b.points, 'point'), rebounds: count(b.rebounds, 'rebound'), assists: count(b.assists, 'assist'), steals: count(b.steals, 'steal'), blocks: count(b.blocks, 'block'),
  } };

  const extras: Facts['extras'] = [];
  const slams = new Map<number, number>();
  for (const e of t.events) if (e.man !== undefined && isDunkMake(e, { men: [...t.men], players: [] })) slams.set(e.man, (slams.get(e.man) ?? 0) + 1);
  const [flyer, n] = [...slams].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0] ?? [-1, 0];
  if (n >= STORY.dunks) extras.push({ topic: 'dunks', fill: { flyer: name(flyer), club: t.teams[t.men[flyer]!.side], dunks: countWord(n) } });
  const rival = t.lines.filter((l) => l.side !== b.side).sort((x, y) => y.points - x.points || gameScore(y) - gameScore(x) || x.id - y.id)[0];
  if (rival && rival.points >= 2) extras.push({ topic: 'other', fill: { rival: name(rival.id), theirs: t.teams[rival.side], had: countWord(rival.points) } });
  /** One side's edge in a count: who had more, and the two numbers. */
  const edge = (topic: Extra, least: number, f: (l: PlayerLine) => number): void => {
    const [h, a] = [sum('home', f), sum('away', f)];
    if (Math.abs(h - a) < least) return;
    const more: Side = h > a ? 'home' : 'away';
    extras.push({ topic, fill: { more: t.teams[more], fewer: t.teams[otherSide(more)], count: `${Math.max(h, a)}–${Math.min(h, a)}`, most: String(Math.max(h, a)), least: String(Math.min(h, a)) } });
  };
  edge('boards', STORY.boards, (l) => l.rebounds);
  edge('turnovers', STORY.turnovers, (l) => l.turnovers);
  edge('threes', STORY.threes, (l) => l.threesMade);
  edge('free', STORY.free, (l) => l.freeMade);
  // The first five of each ten started.
  edge('bench', STORY.bench, (l) => (l.id % 10 >= 5 ? l.points : 0));
  return { kind, won, flow, main, turns, man, extras };
}
