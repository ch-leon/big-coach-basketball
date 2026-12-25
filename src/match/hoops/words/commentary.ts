// src/match/hoops/words/commentary.ts — the basketball match's commentator: which moment an
// event is, which of its lines is said, and when. The lines are commentaryLines.ts; the strip
// they show in is view/ticker.ts. Pure, and it only reads the match: the lines are dealt from
// its own generator, seeded from the match seed, so nothing here reaches the match's dice.
//
// Call hear() with every snapshot in order (a Runner's onStep does, through a seek too). The
// same match then always gets the same words, however it was reached: played, stepped or
// scrubbed. Much more happens than anybody could say, so each event has a weight. A line
// keeps the strip long enough to read, a bigger moment may cut in sooner, and what is waiting
// goes stale. A line is not said twice in a match: a routine moment that has used up its
// lines goes without, and only a big one starts its pile again.
import { TICK_S } from '../../core/engine';
import { makeRng } from '../../../utils/rng';
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import { hashId } from '../sheets';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { DEFENCE_NAMES, OFFENCE_NAMES } from '../tactics';
import { isDunk } from '../view/anim';
import { LINES } from './commentaryLines';

/** The longest line, names and all, that sits on one row of the ticker on a phone. */
export const TICKER_FIT_CHARS = 56;
/** The longest player and side names that budget allows for: a twelve-letter club playing itself is `Bin Chickens B`. */
export const NAME_FIT = { player: 10, team: 14 } as const;

/** 0 filler, 1 play, 2 a basket or a steal, 3 a big one, 4 cannot wait. */
export type Weight = 0 | 1 | 2 | 3 | 4;

/** What may be said, and who is in it. */
export interface Moment {
  key: string;
  weight: Weight;
  fill: Fill;
}

export interface Fill {
  player?: string | undefined;
  on?: string | undefined;
  team?: string | undefined;
  other?: string | undefined;
  leader?: string | undefined;
  trailer?: string | undefined;
  hi?: string | undefined;
  lo?: string | undefined;
  margin?: string | undefined;
  n?: string | undefined;
  /** What a side changed to: `Perimeter, Press`. */
  plan?: string | undefined;
}

/** A line as said. */
export interface Call {
  /** The tick it was said on, and the tick of what it is about. */
  tick: number;
  of: number;
  key: string;
  weight: Weight;
  text: string;
}

/** When a thing is worth saying. */
export const CALLS = {
  /** A line stays at least this long, seconds, before a bigger one, an equal or a smaller one takes over. */
  hold: { bigger: 0.7, equal: 1.8, smaller: 2.6 },
  /** What is waiting is dropped after this long, seconds; a big one waits longer. */
  stale: 1.6,
  staleBig: 5,
  /** The last seconds of the match in which a lead, a level score or a miss is news of its own. */
  lateS: 60,
  /** … for a miss, when the sides are this close. */
  closeBy: 3,
  /** A shot is late with this many seconds or fewer on the shot clock. */
  shotLateS: 3,
  /** Unanswered points that are a run, and how many more before it is said again. */
  run: 8,
  runStep: 4,
  /** A man's points are read out as he passes each of these. */
  tally: 10,
  tallyStep: 5,
  /** A margin that is a hiding, one that is worth reading out, and one that was close at the end. */
  hiding: 15,
  margin: 10,
  close: 3,
  /** Passes in one trip before anybody counts them. */
  passes: 6,
  /** Screens are most of a set: one is spoken of at most this often, seconds. */
  screenGap: 120,
  /** A man has stood with the ball this long, seconds, before he is said to be holding it for the clock. */
  holding: 1.5,
} as const;

const ticksIn = (s: number): number => Math.round(s / TICK_S);
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** A count in words, up to twenty. */
export const countWord = (n: number): string => WORDS[n] ?? String(n);

/** The line with its names in and a capital first; null when it asks for something the moment has not got. */
export function fillLine(line: string, fill: Fill): string | null {
  let whole = true;
  const text = line.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = fill[k as keyof Fill];
    if (!v) whole = false;
    return v ?? '';
  });
  // A count can open a sentence in the middle of a line as well as at its start; three dots only pause one.
  return whole ? text.replace(/(^|(?<!\.\.)[.!?] )([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase()) : null;
}

/** What the commentator keeps in his head: only what the events and the score have said. */
interface Memory {
  run: { side: Side | null; points: number; told: number };
  /** Who was last in front. */
  led: Side | null;
  /** Points by man. */
  points: Map<number, number>;
  /** The shot in the air: how hard it was guarded, late, and going down as a dunk. */
  shot: { contest: string | undefined; late: boolean; dunk: boolean };
  /** Passes this trip, and free throws made this trip to the line. */
  passes: number;
  freeMade: number;
  /** The tick of the last screen offered a line. */
  screen: number;
  /** Who is standing with the ball letting the clock go, since when, and whether this trip has been told of it. */
  hold: { by: number; since: number; told: boolean };
}
const freshMemory = (): Memory => ({ run: { side: null, points: 0, told: 0 }, led: null, points: new Map(), shot: { contest: undefined, late: false, dunk: false }, passes: 0, freeMade: 0, screen: -Infinity, hold: { by: -1, since: 0, told: false } });

const otherOf = (side: Side): Side => (side === 'home' ? 'away' : 'home');
const has = (key: string): boolean => key in LINES;

interface Waiting extends Moment {
  tick: number;
}

export class Commentary {
  /** Everything said so far, or since a reel's last cut, oldest first. */
  readonly calls: Call[] = [];
  private tick = -1;
  private memory = freshMemory();
  private waiting: Waiting[] = [];
  /** The lines left for each moment, next one last. */
  private piles = new Map<string, string[]>();
  private deals = 0;
  private tallied: number | undefined;

  constructor(private readonly seed: number) {}

  /** The line up now. */
  get now(): Call | null {
    return this.calls[this.calls.length - 1] ?? null;
  }

  /** Forget the match (a seek plays it again from the tip). */
  reset(): void {
    this.calls.length = 0;
    this.tick = -1;
    this.memory = freshMemory();
    this.waiting = [];
    this.piles.clear();
    this.deals = 0;
  }

  /**
   * The next tick of the match. An earlier tick than the last one is the match begun again.
   * One a reel skips (not `seen`) is remembered and not spoken of, and what was said before
   * it is wiped. `tallied` is the man whose points are up on a banner.
   */
  hear(s: HoopsSnapshot, seen = true, tallied?: number): void {
    if (s.tick === this.tick) return;
    if (s.tick < this.tick) this.reset();
    this.tick = s.tick;
    this.tallied = tallied;
    if (!seen) {
      for (const e of s.events) this.moment(e, s);
      this.holding(s);
      this.waiting = [];
      this.calls.length = 0;
      return;
    }
    for (const e of s.events) {
      // The ball is up: a word on how it got there is old news.
      if (e.kind === 'shot') this.waiting = this.waiting.filter((w) => !/^(pass|drive|screen|post|play|hold|inbound|possession)\b/.test(w.key) || w.key === 'post:shoots');
      const m = this.moment(e, s);
      if (m) this.waiting.push({ ...m, tick: s.tick });
    }
    const held = this.holding(s);
    if (held) this.waiting.push({ ...held, tick: s.tick });
    this.speak(s.tick);
  }

  /** Say the biggest thing waiting, if the line up now has had its time. */
  private speak(tick: number): void {
    this.waiting = this.waiting.filter((w) => tick - w.tick <= ticksIn(w.weight >= 3 ? CALLS.staleBig : CALLS.stale));
    while (this.waiting.length) {
      const next = this.waiting.reduce((a, b) => (b.weight >= a.weight ? b : a));
      const { now } = this;
      if (now) {
        const { bigger, equal, smaller } = CALLS.hold;
        const hold = next.weight === 4 ? 0 : next.weight > now.weight ? bigger : next.weight === now.weight ? equal : smaller;
        if (tick - now.tick < ticksIn(hold)) return;
      }
      const text = this.deal(next);
      // What happened before it, or with it, has been passed over; a big one still gets its turn.
      this.waiting = this.waiting.filter((w) => w !== next && (text === null || w.weight >= 3 || w.tick > next.tick));
      if (text === null) continue;
      this.calls.push({ tick, of: next.tick, key: next.key, weight: next.weight, text });
      return;
    }
  }

  /** The next line for a moment, or null when a routine one has none left. */
  private deal(m: Moment): string | null {
    const lines = LINES[m.key];
    if (!lines) return null;
    let pile = this.piles.get(m.key);
    if (!pile || (!pile.length && m.weight >= 2)) {
      pile = makeRng(hashId(`${this.seed}:${m.key}:${pile ? ++this.deals : 0}`)).shuffle(lines);
      this.piles.set(m.key, pile);
    }
    const line = pile.pop();
    return line === undefined ? null : fillLine(line, m.fill);
  }

  /** One of several true things to say of an event: which, by the seed and the tick. */
  private either(keys: readonly string[], tick: number): string {
    return makeRng(hashId(`${this.seed}@${tick}`)).pick(keys);
  }

  /**
   * The match sends nothing when a side plays the clock, so it is read off the clocks, the score
   * and the man standing there with the ball, by the rules he does it by (endgame.ts). Once a trip.
   */
  private holding(s: HoopsSnapshot): Moment | null {
    const { hold } = this.memory;
    const e = HOOPS.endgame;
    const { quarter, quarters, game, running } = s.clock;
    const by = s.ball.kind === 'held' && s.phase === 'half-court' && running && s.players[s.ball.by]!.job === 'handle' ? s.ball.by : -1;
    // No shot clock on the board: there is less than that left in the quarter.
    const shot = s.clock.shot ?? Infinity;
    const last = quarter >= quarters;
    const up = s.score[s.offence] - s.score[otherOf(s.offence)];
    const late = last && up > 0 && game <= e.leadFrom;
    const sitting = last && up > 0 && (game <= shot || (late && shot > e.leadShot));
    // In front that late they only run the shot clock down: once it is, they shoot.
    const waiting = !late && game <= shot + e.spare && game > e.lastShot && (!last || up >= -e.holdBehind);
    if (by < 0 || (!sitting && !waiting)) {
      hold.by = -1;
      return null;
    }
    if (hold.by !== by) {
      hold.by = by;
      hold.since = s.tick;
    }
    if (hold.told || s.tick - hold.since < ticksIn(CALLS.holding)) return null;
    hold.told = true;
    return { key: sitting ? 'hold:lead' : 'hold:last-shot', weight: 1, fill: { player: s.players[by]!.name, team: s.teams[s.offence], other: s.teams[otherOf(s.offence)] } };
  }

  /** What an event is worth saying, given the score and the time; null for nothing. */
  private moment(e: HoopsEvent, s: HoopsSnapshot): Moment | null {
    const { memory } = this;
    const nameOf = (man: number | undefined, place: number | undefined): string | undefined => (man === undefined ? undefined : s.men[man]?.name) ?? (place === undefined ? undefined : s.players[place]?.name);
    const { home, away } = s.score;
    const ahead: Side = home >= away ? 'home' : 'away';
    const margin = Math.abs(home - away);
    const fill: Fill = {
      player: nameOf(e.man, e.player),
      on: nameOf(undefined, e.to),
      team: s.teams[e.side],
      other: s.teams[otherOf(e.side)],
      hi: String(Math.max(home, away)),
      lo: String(Math.min(home, away)),
      ...(margin ? { leader: s.teams[ahead], trailer: s.teams[otherOf(ahead)], margin: countWord(margin) } : {}),
    };
    const say = (key: string, weight: Weight, more: Fill = {}): Moment => ({ key, weight, fill: { ...fill, ...more } });
    const { quarter, quarters } = s.clock;
    const overtime = quarter > HOOPS.match.quarters;
    const late = quarter >= quarters && s.clock.game <= CALLS.lateS;

    switch (e.kind) {
      case 'tip-off':
        return say('tip-off', 3);
      case 'quarter-start':
        memory.passes = 0;
        if (e.change) return say('plan:behind', 3, { team: s.teams[e.change.side], plan: `${OFFENCE_NAMES[e.change.offence]}, ${DEFENCE_NAMES[e.change.defence]}` });
        return say(overtime ? 'overtime:start' : quarter === quarters ? 'quarter-start:last' : 'quarter-start', 3);
      case 'quarter-end':
        // The end of the match has its own words, on this same tick.
        if (s.finished) return null;
        if (quarter >= HOOPS.match.quarters) return say(overtime ? 'overtime:again' : 'overtime:coming', 4);
        if (e.detail === 'half-time') return say(margin === 0 ? 'half-time:level' : margin >= CALLS.hiding ? 'half-time:blowout' : 'half-time', 3);
        return say(margin === 0 ? 'quarter-end:level' : 'quarter-end', 3);
      case 'end': {
        const last = s.events.find((x) => x.kind === 'make' && !x.free && x.side === ahead);
        if (last && margin > 0 && margin <= (last.points ?? 0)) return say('end:buzzer', 4, { player: nameOf(last.man, last.player), team: s.teams[ahead] });
        return say(margin === 0 ? 'end:level' : overtime ? 'end:overtime' : margin <= CALLS.close ? 'end:close' : margin >= CALLS.hiding ? 'end:blowout' : 'end', 4);
      }
      case 'possession':
        memory.passes = 0;
        memory.hold.told = false;
        return say('possession', 0);
      case 'inbound':
        return e.detail === 'deflected' || e.detail === 'intercepted' ? say('inbound:touched', 1) : e.detail ? null : say('inbound', 0);
      case 'pass':
        memory.passes++;
        if (e.detail) return e.detail === 'thrown-away' ? null : say('pass:touched', 1);
        if (e.lob) return say('pass:lob', 1);
        return memory.passes >= CALLS.passes ? say('pass:swing', 1, { n: countWord(memory.passes) }) : say('pass', 0);
      case 'drive':
        // The rest are called as what they turned into: a foul, a charge, a steal.
        return has(`drive:${e.detail}`) ? say(`drive:${e.detail}`, e.detail === 'blow-by' ? 1 : 0) : null;
      case 'screen':
        if (s.tick - memory.screen < ticksIn(CALLS.screenGap)) return null;
        memory.screen = s.tick;
        return say(`screen:${e.detail}`, 0);
      case 'play':
        // One that just comes to nothing is called as what became of it.
        return has(`play:${e.detail}`) ? say(`play:${e.detail}`, 1) : null;
      case 'post':
        // Fouled, or stripped: that is the call.
        return has(`post:${e.detail}`) ? say(`post:${e.detail}`, 1) : null;
      case 'fast-break':
        return say('fast-break', 1);
      case 'shot': {
        const shotLate = s.clock.shot !== null && s.clock.shot <= CALLS.shotLateS;
        memory.shot = { contest: e.contest, late: shotLate, dunk: isDunk(s) };
        // The lob has been called on its way up.
        if (e.fouled || e.oop) return null;
        return e.zone === 'heave' ? say('shot:heave', 1) : shotLate ? say('shot:late', 1) : say(e.contest === 'open' ? 'shot:open' : 'shot', 0);
      }
      case 'make':
        return this.make(e, s, say, late);
      case 'miss': {
        if (e.free) {
          if (e.free.n === 1) memory.freeMade = 0;
          const none = e.free.of > 1 && e.free.n === e.free.of && memory.freeMade === 0;
          return say(none ? 'free:duck' : 'free:miss', 1);
        }
        // Fouled: he goes to the line, and that is the call.
        if (e.fouled) return null;
        const { contest, late: rushed } = memory.shot;
        if (e.oop) return say('miss:alley-oop', 2);
        if (e.zone === 'heave') return say('miss:heave', 1);
        if (late && margin <= CALLS.closeBy) return say('miss:clutch', 2);
        const where = e.zone === 'three' || e.zone === 'corner' ? 'miss:three' : e.zone === 'rim' ? (contest === 'open' ? 'miss:rim-open' : 'miss:rim') : 'miss:other';
        const also = [...(contest === 'open' ? ['miss:open'] : []), ...(contest === 'tight' ? ['miss:tight'] : []), ...(rushed ? ['miss:late'] : [])];
        return say(this.either([where, ...also], s.tick), 1);
      }
      case 'block':
        return say('block', 2);
      case 'rebound':
        return e.offensive ? say('rebound:offence', 1) : say('rebound:defence', 1);
      case 'loose-ball':
        return say('loose-ball', 1);
      case 'steal':
        return say('steal', 2);
      case 'turnover':
        // Stolen, on this same tick: that is the call.
        if (s.events.some((x) => x.kind === 'steal')) return null;
        return has(`turnover:${e.detail}`) ? say(`turnover:${e.detail}`, 2) : null;
      case 'foul': {
        // The one that puts him out, and a charge, are called as those.
        if (e.detail === 'charge' || e.personal === HOOPS.foul.out) return null;
        if (e.personal === HOOPS.foul.out - 1) return say('foul:last', 1, { n: countWord(e.personal) });
        return has(`foul:${e.detail}`) ? say(`foul:${e.detail}`, e.detail === 'late' ? 2 : 1) : null;
      }
      case 'foul-out':
        return say('foul-out', 3);
      case 'injury':
        return say('injury', 3);
      case 'timeout':
        return say('timeout', 2);
      case 'call':
        return has(`call:${e.detail}`) ? say(`call:${e.detail}`, 2) : null;
      case 'free-throws':
        memory.freeMade = 0;
        // One after a basket: that call has said there is a shot to come.
        return e.shots === 1 ? null : say('free-throws', 1);
      case 'substitution': {
        // A man who fouled out, or was hurt, has had his line.
        if (!has(`sub:${e.detail}`)) return null;
        return say(`sub:${e.detail}`, e.detail === 'rotation' ? 0 : 1, { on: nameOf(e.off, undefined) });
      }
      default:
        return null;
    }
  }

  /** A basket: the biggest true thing to say of it. */
  private make(e: HoopsEvent, s: HoopsSnapshot, say: (key: string, weight: Weight, more?: Fill) => Moment, late: boolean): Moment {
    const { memory } = this;
    const points = e.points ?? 1;
    const us = s.score[e.side];
    const them = s.score[otherOf(e.side)];
    const before = us - points;
    const { run } = memory;
    if (run.side !== e.side) memory.run = { side: e.side, points, told: 0 };
    else run.points += points;
    const man = e.man ?? -1;
    const had = memory.points.get(man) ?? 0;
    const tally = had + points;
    memory.points.set(man, tally);

    const step = (p: number): number => (p < CALLS.tally ? 0 : 1 + Math.floor((p - CALLS.tally) / CALLS.tallyStep));
    // Already up on a banner: say something else of it.
    const milestone = step(tally) > step(had) && man !== this.tallied;
    const ledBefore = memory.led;
    if (us > them) memory.led = e.side;

    if (e.free) {
      if (e.free.n === 1) memory.freeMade = 0;
      memory.freeMade++;
      if (milestone) return say('make:tally', 2, { n: countWord(tally) });
      const swept = e.free.of > 1 && memory.freeMade === e.free.of;
      return say(swept ? 'free:swept' : 'free:good', 1);
    }
    const level = us === them;
    const led = before <= them && us > them;
    const passer = e.assist === undefined ? undefined : (e.assistMan === undefined ? undefined : s.men[e.assistMan]?.name) ?? s.players[e.assist]?.name;
    if (s.clock.game <= 0) return say('make:buzzer', 4);
    if (e.zone === 'heave') return say('make:heave', 4);
    if (late && led) return say('make:lead-late', 4);
    if (late && level) return say('make:level-late', 4);
    if (e.oop) return say('make:alley-oop', 3);
    if (e.fouled) return say('make:and-one', 3);
    if (memory.shot.dunk) return say('make:dunk', 3);
    const { points: straight, told } = memory.run;
    if (straight >= (told ? told + CALLS.runStep : CALLS.run)) {
      memory.run.told = straight;
      return say('make:run', 3, { n: countWord(straight) });
    }
    if (milestone) return say('make:tally', 2, { n: countWord(tally) });
    // The opening basket puts a side in front too, but nobody would call it that.
    if (led && them > 0) return say(ledBefore === e.side ? 'make:lead-again' : 'make:lead', 2);
    if (level) return say('make:level', 2);

    const three = e.zone === 'three' || e.zone === 'corner';
    const { contest, late: rushed } = memory.shot;
    const where = e.zone === 'three' ? 'make:three' : e.zone === 'corner' ? 'make:corner' : e.zone === 'mid' ? 'make:mid' : e.zone === 'short' ? 'make:short' : 'make:rim';
    const also = [
      ...(e.fast ? [three ? 'make:fast-three' : 'make:fast'] : []),
      ...(passer ? ['make:assist'] : []),
      ...(contest === 'tight' ? ['make:tight'] : []),
      ...(contest === 'open' && three ? ['make:open'] : []),
      ...(rushed ? ['make:late'] : []),
      ...(us - them >= CALLS.margin ? ['make:ahead'] : them - us >= CALLS.margin ? ['make:behind'] : []),
    ];
    return say(this.either([where, ...also], s.tick), 2, passer ? { on: passer } : {});
  }
}
