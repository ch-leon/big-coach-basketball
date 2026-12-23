// src/match/hoops/insight/reasons.ts — why a match went the way it did: the margin split
// into parts, in points, and the biggest of them in plain words with the numbers behind them.
//
// The method. A shot here is worth the match's average: the points both sides scored from
// the floor over the shots they took. Against that,
//   - twos and threes: the gap in points a shot, over the average number each side took;
//   - fast breaks (twos only; a three on the break is with the threes): points scored on
//     them, less what as many average shots bring;
//   - the line: free throws made, less an average shot for each trip that took a shot's
//     place (an "and one" did not: the shot counted);
//   - turnovers and offensive rebounds: one average shot lost or gained for each.
// What is left is `rest`: how each side mixed its twos and threes, the possessions one had
// more of, and those that ended with no shot. With it the parts add up to the margin exactly.
//
// The bench is not one of the parts. Its points are already in them, scored by other men, so
// it is measured apart (points a minute, over the average bench time), never added in and
// never one of the three reasons: it has a line of its own.
//
// The parts say where the points came from, not what caused them: a steal that ends in a
// lay-up is a turnover for one side and a fast break for the other.
import type { Side } from '../court';
import type { HoopsEvent } from '../snapshot';
import { THREES } from '../totals';

const SIDES = ['home', 'away'] as const;
export type PartKey = 'twos' | 'threes' | 'breaks' | 'line' | 'turnovers' | 'rebounds' | 'rest';
/** What can be put in words: every part with a name, and the bench. */
export type ReasonKey = Exclude<PartKey, 'rest'> | 'bench';

/** What the split needs of a finished match. */
export interface Played {
  events: readonly HoopsEvent[];
  /** The twenty, by id: whose they are and their seconds on the floor. The first five of each side started. */
  men: readonly { id: number; side: Side; played: number }[];
}

interface Shots {
  made: number;
  taken: number;
}
/** One side's counts, as the method uses them. */
export interface Tally {
  points: number;
  /** Shots from the floor, each in one of the three. */
  twos: Shots;
  threes: Shots;
  breaks: Shots;
  free: Shots;
  /** Trips to the line that took a shot's place. */
  trips: number;
  turnovers: number;
  offReb: number;
  bench: { points: number; seconds: number };
}

export interface Split {
  tally: Record<Side, Tally>;
  /** What the average shot from the floor brought in this match. */
  perShot: number;
  /** Home's points less away's. */
  margin: number;
  /** Points each part was worth to home; below 0, to away. They add up to the margin. */
  parts: Record<PartKey, number>;
  /** What the bench was worth to home, on the same scale. Not to be added to the parts. */
  bench: number;
}

const taken = (t: Tally): number => t.twos.taken + t.threes.taken + t.breaks.taken;
const missed = (t: Tally): number => taken(t) - t.twos.made - t.threes.made - t.breaks.made;
const fromFloor = (t: Tally): number => 2 * (t.twos.made + t.breaks.made) + 3 * t.threes.made;

function count({ events, men }: Played): Record<Side, Tally> {
  const none = (): Shots => ({ made: 0, taken: 0 });
  const side = (k: Side): Tally => ({
    points: 0, twos: none(), threes: none(), breaks: none(), free: none(), trips: 0, turnovers: 0, offReb: 0,
    bench: { points: 0, seconds: men.filter((m) => m.side === k).slice(5).reduce((a, m) => a + m.played, 0) },
  });
  const out = { home: side('home'), away: side('away') };
  const bench = new Set(SIDES.flatMap((k) => men.filter((m) => m.side === k).slice(5).map((m) => m.id)));
  for (const e of events) {
    const t = out[e.side];
    if (e.kind === 'free-throws') t.trips++;
    else if (e.kind === 'turnover') t.turnovers++;
    else if (e.kind === 'rebound' && e.offensive) t.offReb++;
    if (e.kind === 'make') {
      t.points += e.points!;
      if (e.man !== undefined && bench.has(e.man)) t.bench.points += e.points!;
    }
    if (e.free) {
      if (e.kind !== 'make' && e.kind !== 'miss') continue;
      t.free.taken++;
      if (e.kind === 'make') t.free.made++;
      continue;
    }
    if (e.kind !== 'shot' && e.kind !== 'make') continue;
    const shots = THREES.includes(e.zone!) ? t.threes : e.fast ? t.breaks : t.twos;
    // One he was fouled on is a shot taken only if it goes in, as in totals.ts.
    if (e.kind === 'shot' ? !e.fouled : e.fouled) shots.taken++;
    if (e.kind === 'make') {
      shots.made++;
      if (e.fouled) t.trips--;
    }
  }
  return out;
}

export function splitMargin(p: Played): Split {
  const tally = count(p);
  const { home: h, away: a } = tally;
  const shots = taken(h) + taken(a);
  const perShot = shots ? (fromFloor(h) + fromFloor(a)) / shots : 0;
  /** A kind of shot: what shooting it better was worth, and what taking more of it was. */
  const kind = (x: Shots, y: Shots, points: number): { better: number; more: number } => {
    const each = [x, y].filter((s) => s.taken).map((s) => (points * s.made) / s.taken);
    const mean = each.length ? each.reduce((m, v) => m + v, 0) / each.length : 0;
    const better = each.length === 2 ? ((each[0]! - each[1]!) * (x.taken + y.taken)) / 2 : 0;
    return { better, more: (x.taken - y.taken) * (each.length ? mean - perShot : 0) };
  };
  const twos = kind(h.twos, a.twos, 2);
  const threes = kind(h.threes, a.threes, 3);
  /** Shots, trips and turnovers, less the goes that offensive rebounds added: about the possessions a side had. */
  const goes = (t: Tally): number => taken(t) + t.trips + t.turnovers - t.offReb;
  const [hb, ab] = [h.bench, a.bench];
  return {
    tally,
    perShot,
    margin: h.points - a.points,
    parts: {
      twos: twos.better,
      threes: threes.better,
      breaks: breakWorth(h, perShot) - breakWorth(a, perShot),
      line: lineWorth(h, perShot) - lineWorth(a, perShot),
      turnovers: perShot * (a.turnovers - h.turnovers),
      rebounds: perShot * (h.offReb - a.offReb),
      rest: twos.more + threes.more + perShot * (goes(h) - goes(a)),
    },
    bench: hb.seconds && ab.seconds ? (hb.points / hb.seconds - ab.points / ab.seconds) * ((hb.seconds + ab.seconds) / 2) : 0,
  };
}
/** Points over what average shots would have brought: on the break, and at the line. */
const breakWorth = (t: Tally, perShot: number): number => 2 * t.breaks.made - perShot * t.breaks.taken;
const lineWorth = (t: Tally, perShot: number): number => t.free.made - perShot * t.trips;

// ── The words ────────────────────────────────────────────────────────────────

export interface Reason {
  key: ReasonKey;
  /** Who it helped, and by how many points (above 0). */
  side: Side;
  points: number;
  text: string;
}

export interface Reasons {
  /** The result in a line: what won it, or that it was close. */
  verdict: string;
  close: boolean;
  /** The biggest first, three at most. In a close match they may point either way; otherwise all of them helped the winner. */
  top: Reason[];
  /** The biggest thing that went the loser's way, when the match was not close. */
  against: Reason | null;
  /** The bench, when one side's did better by enough to say. Its points are in the parts already, so it is never in `top` or `against`. */
  bench: Reason | null;
  split: Split;
}

/** Won by this or less, one more shot would have levelled it. */
const CLOSE = 3;
/** Under a basket is not a reason. */
const WORTH_SAYING = 2;

/** One reason in words. Each says only what the counts show, whichever way the result went. */
function words(key: ReasonKey, side: Side, s: Split, names: Readonly<Record<Side, string>>): string {
  const other: Side = side === 'home' ? 'away' : 'home';
  const [us, them] = [names[side], names[other]];
  const [t, o] = [s.tally[side], s.tally[other]];
  const of = (x: Shots): string => (x.taken ? `${x.made}/${x.taken}` : 'none');
  const minutes = (x: Tally): string => `${x.bench.points} in ${Math.round(x.bench.seconds / 60)}`;
  switch (key) {
    case 'twos':
      return `${us} shot their twos better: ${of(t.twos)}, ${them} ${of(o.twos)} (not counting fast breaks).`;
    case 'threes':
      return `${us} shot the three better: ${of(t.threes)}, ${them} ${of(o.threes)}.`;
    // These two can be won by doing well or by the other side doing badly: say whichever was more of it.
    case 'breaks':
      return breakWorth(t, s.perShot) >= -breakWorth(o, s.perShot)
        ? `${us} made the fast break pay: ${of(t.breaks)} on twos, ${them} ${of(o.breaks)}.`
        : `${them} got little from their fast breaks: ${of(o.breaks)} on twos, ${us} ${of(t.breaks)}.`;
    case 'line':
      return lineWorth(t, s.perShot) >= -lineWorth(o, s.perShot)
        ? `${us} made the free throw line pay: ${of(t.free)}, ${them} ${of(o.free)}.`
        : `${them} got little from the free throw line: ${of(o.free)}, ${us} ${of(t.free)}.`;
    case 'turnovers':
      return `${us} looked after the ball: ${t.turnovers} lost, ${them} ${o.turnovers}.`;
    // A side that misses more has more to get back, so its misses go beside them.
    case 'rebounds':
      return `${us} got more second goes: ${t.offReb} offensive rebounds after missing ${missed(t)} shots, ${them} ${o.offReb} after missing ${missed(o)}.`;
    case 'bench':
      return `${us}'s bench scored faster: ${minutes(t)} minutes between them, ${them}'s ${minutes(o)}.`;
  }
}

const COUNT = ['No one thing', 'One thing', 'Two things', 'Three things'];

export function reasons(p: Played, names: Readonly<Record<Side, string>>): Reasons {
  const split = splitMargin(p);
  const { rest: _, ...named } = split.parts;
  const say = (key: ReasonKey, v: number): Reason[] => {
    const side: Side = v > 0 ? 'home' : 'away';
    return Math.abs(v) >= WORTH_SAYING ? [{ key, side, points: Math.abs(v), text: words(key, side, split, names) }] : [];
  };
  const all = (Object.entries(named) as [ReasonKey, number][]).flatMap(([k, v]) => say(k, v)).sort((a, b) => b.points - a.points);
  const bench = say('bench', split.bench)[0] ?? null;
  const { margin } = split;
  if (Math.abs(margin) <= CLOSE) {
    const top = all.slice(0, 3);
    const how = margin === 0 ? 'All square.' : 'It was close: one more shot would have levelled it.';
    return { verdict: `${how} ${top.length ? 'What mattered most, either way:' : 'Nothing stood out for either side.'}`, close: true, top, against: null, bench, split };
  }
  const winner: Side = margin > 0 ? 'home' : 'away';
  const top = all.filter((r) => r.side === winner).slice(0, 3);
  return { verdict: `${COUNT[top.length]} won it for ${names[winner]}${top.length ? ':' : '.'}`, close: false, top, against: all.find((r) => r.side !== winner) ?? null, bench, split };
}
