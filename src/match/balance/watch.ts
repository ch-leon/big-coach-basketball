// src/match/balance/watch.ts — what makes a match worth watching, counted from
// the events the sim already emits (#648): lead changes and late margins from
// the scoring, how each try came about, and what the play on a last tackle was.
// Nothing here reads a random number or changes the sim: the harness only
// looks (events, plus the ball's x and who holds it, read off the sim). The
// attribution rules are written up in balance/README.md ("Watchability").
import { SET_TACKLES } from '../../config';
import { TICK_S } from '../core/engine';
import { FIELD_LENGTH, MID_X } from '../core/field';
import type { Side, SimEvent } from '../core/snapshot';
import { PLAYS } from '../league/plays';
import { PLAYERS } from '../league/roles';
import type { TapOrigin } from '../league/touch';

/** Per match: lead changes (a count), whether it was close with a minute to play, whether the last minute decided it, and the winner's biggest deficit. */
export const FLOW = ['leadChanges', 'closeLate', 'decidedLate', 'comeback'] as const;
export type FlowKey = (typeof FLOW)[number];

/** How a try came about, in the order the rules try them (first that fits wins; 'other' is the rest). */
export const ORIGINS = ['kick', 'setPlay', 'offload', 'break', 'drive', 'other'] as const;
export type OriginKey = (typeof ORIGINS)[number];

/** What the play on a set's last tackle was. */
export const LAST_TACKLES = ['kick', 'run', 'pass'] as const;
export type LastTackleKey = (typeof LAST_TACKLES)[number];

/** Who took the dummy-half's ball (#649): how often the same man took it on the same tackle of the set (%), and how many slots took it (a side's mean). */
export const RECEIVERS = ['sameMan', 'slots'] as const;
export type ReceiverKey = (typeof RECEIVERS)[number];

/** A try this soon after its side's kick came from it (12 s, as `kickTries`). */
const KICK_TRY_TICKS = 240;
/** The line break must carry the scorer this far (metres) to count as a break try. */
export const BREAK_TRY_M = 20;
/** A play-the-ball this close to the line (metres) makes the try a drive. */
export const DRIVE_M = 5;
/** The kicks a try can come from (a long kick is territory, not a try's origin). */
const ORIGIN_KICKS: ReadonlySet<string> = new Set(['bomb', 'grubber', 'chip', 'cross-field']);
/**
 * Events after which the play (set play, offload, break, play-the-ball spot) is over; a kick survives them unless they are the kicker's own loss.
 * A held-up (#652) restarts with a play-the-ball 10 m out, so the play-the-ball before it no longer makes a try a drive.
 */
const STOPPAGES: ReadonlySet<string> = new Set(['handover', 'intercept', 'strip', 'penalty', 'dead-ball', 'touch', 'on-full', 'drop-out', 'kickoff', 'half-time', 'full-time', 'conversion', 'field-goal', 'penalty-goal', 'held-up']);
/** Losing the ball: ends the kick link only when it is the kicking side that lost it. */
const SPILLS: ReadonlySet<string> = new Set(['error', 'drop', 'loose']);

const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const zero = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/**
 * The score as the match goes: lead changes, the score a minute out, and the
 * winner's biggest deficit. `endS` is the match clock at full time (a stretch's
 * last second); a lead change is a side taking the lead from the side that
 * last held it (going level and then ahead again is not one).
 */
export class ScoreLine {
  readonly pts: Record<Side, number> = { home: 0, away: 0 };
  leadChanges = 0;
  private leader: Side | null = null;
  private readonly worst: Record<Side, number> = { home: 0, away: 0 };
  private late: Record<Side, number> | null = null;
  constructor(private readonly endS: number) {}

  /** A scoring event at match clock `matchS`. */
  note(matchS: number, side: Side, points: number): void {
    // Everything from the last minute on (a conversion taken after the siren, golden point) is "in the last minute".
    if (!this.late && matchS >= this.endS - 60) this.late = { ...this.pts };
    this.pts[side] += points;
    const lead = this.pts.home - this.pts.away;
    if (lead === 0) return;
    const ahead: Side = lead > 0 ? 'home' : 'away';
    if (this.leader !== null && this.leader !== ahead) this.leadChanges++;
    this.leader = ahead;
    const behind = other(ahead);
    this.worst[behind] = Math.max(this.worst[behind], Math.abs(lead));
  }

  /** The per-match numbers once the match is over. */
  result(): Record<FlowKey, number> {
    const late = this.late ?? this.pts;
    const diff = this.pts.home - this.pts.away;
    const winner: Side | null = diff > 0 ? 'home' : diff < 0 ? 'away' : null;
    return {
      leadChanges: this.leadChanges,
      closeLate: Math.abs(late.home - late.away) <= 6 ? 1 : 0,
      // Decided in the last minute: the winner was not in front a minute out.
      decidedLate: winner && (late[winner] <= late[other(winner)]) ? 1 : 0,
      comeback: winner ? this.worst[winner] : 0,
    };
  }
}

/** What the watcher reads off the sim each tick, after the step. */
export interface TickView {
  /** The phase kind ('play', 'tackle', 'ruck'…). */
  phase: string;
  /** The play now (or about to be) the one on the last tackle of the set. */
  lastPlay: boolean;
  /** Who is attacking. */
  attacking: Side;
  /** Index of the man holding the ball, -1 when it is loose or in the air. */
  holder: number;
  /** The ball's x, read only for the few events that need it. */
  x: () => number;
}

export interface TapSample {
  taps: number;
  completed: number;
  metres: number;
  breaks: number;
}

export const TAP_ORIGINS = ['penalty', '20m'] as const satisfies readonly TapOrigin[];
export const TAP_SPEEDS = ['quick', 'ordinary'] as const;
export type TapSamples = Record<TapOrigin, Record<(typeof TAP_SPEEDS)[number], TapSample>>;

export function emptyTapSamples(): TapSamples {
  const empty = (): TapSample => ({ taps: 0, completed: 0, metres: 0, breaks: 0 });
  return { penalty: { quick: empty(), ordinary: empty() }, '20m': { quick: empty(), ordinary: empty() } };
}

const TAP_WINDOW_TICKS = Math.round(8 / TICK_S);

/** First play from a penalty mark or 20 m tap. Retain the last x at which its side held the ball. */
export class TapWatch {
  private tap: { sample: TapSample; side: Side; dir: 1 | -1; x: number; lastX: number; until: number; broke: boolean } | null = null;
  constructor(private readonly samples: TapSamples) {}

  start(tick: number, origin: TapOrigin, quick: boolean, side: Side, x: number, dir: 1 | -1): void {
    this.finish();
    const sample = this.samples[origin][quick ? 'quick' : 'ordinary'];
    sample.taps++;
    this.tap = { sample, side, dir, x, lastX: x, until: tick + TAP_WINDOW_TICKS, broke: false };
  }

  tick(tick: number, events: readonly SimEvent[], view: TickView): void {
    const tap = this.tap;
    if (!tap) return;
    let ended = view.attacking !== tap.side || view.phase !== 'play' && view.phase !== 'tackle';
    for (const e of events) {
      if (e.kind === 'line-break' && e.detail !== 'half' && e.side === tap.side) tap.broke = true;
      if (SPILLS.has(e.kind) || STOPPAGES.has(e.kind) || e.kind === 'try' || e.kind === 'kick'
        || e.kind === 'drop-goal' || e.kind === 'tackle' || e.kind === 'big-hit') ended = true;
    }
    if (view.holder >= 0 && sideOf(view.holder) === tap.side) tap.lastX = view.x();
    if (ended || tick >= tap.until) this.finish();
  }

  private finish(): void {
    const tap = this.tap;
    if (!tap) return;
    tap.sample.completed++;
    tap.sample.metres += (tap.lastX - tap.x) * tap.dir;
    if (tap.broke) tap.sample.breaks++;
    this.tap = null;
  }
}

/** Try origins and last-tackle plays over one match. */
export class PlayWatch {
  readonly origins = zero(ORIGINS);
  readonly lastKicks = { lastLong: 0, lastBomb: 0, lastCross: 0, lastChip: 0, lastGrubber: 0 };
  readonly lastTackles = zero(LAST_TACKLES);
  private kick: { side: Side; tick: number } | null = null;
  private setPlay: { side: Side; tick: number } | null = null;
  private offload: Side | null = null;
  private broke: { side: Side; x: number } | null = null;
  /** Where the side with the ball was last tackled: the play-the-ball the try came off. */
  private contact: { side: Side; x: number } | null = null;
  private prevPhase = '';
  private last: { side: Side; kicked: boolean; holders: Set<number> } | null = null;

  /** One tick: its events (in order) and the view of the sim after it. */
  tick(es: readonly SimEvent[], view: TickView): void {
    if (view.phase === 'play' && this.prevPhase !== 'play' && view.lastPlay && !this.last) {
      this.last = { side: view.attacking, kicked: false, holders: new Set() };
    }
    for (const e of es) this.event(e, view);
    const w = this.last;
    if (w) {
      if (view.holder >= 0) w.holders.add(view.holder);
      if (w.kicked || view.phase !== 'play' || !view.lastPlay) {
        this.lastTackles[w.kicked ? 'kick' : w.holders.size >= 2 ? 'pass' : 'run']++;
        this.last = null;
      }
    }
    this.prevPhase = view.phase;
  }

  /** The match is over: a last-tackle play still open is counted as it stands. */
  finish(): void {
    const w = this.last;
    if (!w) return;
    this.lastTackles[w.kicked ? 'kick' : w.holders.size >= 2 ? 'pass' : 'run']++;
    this.last = null;
  }

  private endPlay(): void {
    this.setPlay = null;
    this.offload = null;
    this.broke = null;
    this.contact = null;
  }

  private event(e: SimEvent, view: TickView): void {
    const side = e.side;
    switch (e.kind) {
      case 'kick':
        if (this.last && side === this.last.side) {
          this.last.kicked = true;
          switch (e.detail) {
            case 'long': this.lastKicks.lastLong++; break;
            case 'bomb': this.lastKicks.lastBomb++; break;
            case 'cross-field': this.lastKicks.lastCross++; break;
            case 'chip': this.lastKicks.lastChip++; break;
            case 'grubber': this.lastKicks.lastGrubber++; break;
          }
        }
        this.endPlay();
        this.kick = side && e.detail && ORIGIN_KICKS.has(e.detail) ? { side, tick: e.tick } : null;
        break;
      case 'drop-goal':
        if (this.last && side === this.last.side) this.last.kicked = true;
        this.endPlay();
        this.kick = null;
        break;
      case 'tackle':
      case 'big-hit':
        // The carrier is the side that is not the tackler's.
        this.kick = null;
        this.setPlay = null;
        this.offload = null;
        this.broke = null;
        this.contact = side ? { side: other(side), x: view.x() } : null;
        break;
      case 'set-play':
        if (side) this.setPlay = { side, tick: e.tick };
        break;
      case 'play-breaks-down':
        this.setPlay = null;
        break;
      case 'offload':
        if (side) this.offload = side;
        break;
      case 'line-break':
        if (side) this.broke = { side, x: view.x() };
        break;
      case 'set-start':
      case 'regather':
        // The other side coming up with the ball ends the kick; the kicker's own regather does not.
        if (this.kick && side !== this.kick.side) this.kick = null;
        if (e.kind === 'set-start') this.endPlay();
        break;
      case 'try':
        if (side) this.origins[this.originOf(side, e.tick, view.x())]++;
        this.kick = null;
        this.endPlay();
        break;
      default:
        if (SPILLS.has(e.kind)) {
          if (this.kick && side === this.kick.side) this.kick = null;
          this.endPlay();
        } else if (STOPPAGES.has(e.kind)) {
          this.kick = null;
          this.endPlay();
        }
        break;
    }
  }

  /** The try's origin, by the first rule that fits (balance/README.md). */
  private originOf(side: Side, tick: number, x: number): OriginKey {
    if (this.kick && this.kick.side === side && tick - this.kick.tick <= KICK_TRY_TICKS) return 'kick';
    if (this.setPlay && this.setPlay.side === side && tick - this.setPlay.tick <= PLAYS.scriptTicks) return 'setPlay';
    if (this.offload === side) return 'offload';
    // Distances are along the pitch to the end the try was scored at.
    const dir = x > MID_X ? 1 : -1;
    const endX = x > MID_X ? FIELD_LENGTH : 0;
    if (this.broke && this.broke.side === side && (x - this.broke.x) * dir >= BREAK_TRY_M) return 'break';
    if (this.contact && this.contact.side === side && Math.abs(endX - this.contact.x) <= DRIVE_M) return 'drive';
    return 'other';
  }
}

/**
 * The first receiver at each play-the-ball (#649): the first man of the
 * attacking side, other than the one who had it at the ruck, to hold the ball
 * in the play that follows. A dart, a tackle or a turnover before anyone else
 * holds it counts nobody. Slots come off the holder's index (home 0..8, away
 * after), so nothing here needs more of the sim than `TickView` gives.
 */
export class FirstReceivers {
  /** Per side, per tackle count at the ruck: how many times each slot took it. */
  private readonly seen: Record<Side, Map<number, Map<number, number>>> = { home: new Map(), away: new Map() };
  private ruck: { side: Side; holder: number; tackle: number } | null = null;

  /** One tick, after the step: the view, and the tackle count the set is on. */
  tick(view: TickView, tackle: number): void {
    if (view.phase === 'ruck') {
      if (view.holder >= 0 && sideOf(view.holder) === view.attacking) this.ruck = { side: view.attacking, holder: view.holder, tackle };
      return;
    }
    const r = this.ruck;
    if (!r) return;
    if (view.phase !== 'play') {
      this.ruck = null;
      return;
    }
    if (view.holder < 0 || view.holder === r.holder) return;
    if (sideOf(view.holder) === r.side) {
      const byTackle = this.seen[r.side];
      const slots = byTackle.get(r.tackle) ?? new Map<number, number>();
      const slot = view.holder % PLAYERS;
      slots.set(slot, (slots.get(slot) ?? 0) + 1);
      byTackle.set(r.tackle, slots);
    }
    this.ruck = null;
  }

  /**
   * The match's numbers. `sameMan`: the chance that two first passes on the
   * same tackle of a set (same side, this match) found the same slot, as a
   * percentage: Σ n(n−1) over slots / Σ N(N−1) over tackles, which small
   * samples do not inflate the way "the most-used man's share" would (0 with
   * no pair to compare). `slots`: how many slots took one, a side's mean.
   */
  result(): Record<ReceiverKey, number> {
    let same = 0;
    let pairs = 0;
    let slots = 0;
    for (const side of ['home', 'away'] as const) {
      const used = new Set<number>();
      for (const bySlot of this.seen[side].values()) {
        let all = 0;
        for (const [slot, n] of bySlot) {
          used.add(slot);
          same += n * (n - 1);
          all += n;
        }
        pairs += all * (all - 1);
      }
      slots += used.size;
    }
    return { sameMan: pairs > 0 ? (100 * same) / pairs : 0, slots: slots / 2 };
  }
}

const sideOf = (holder: number): Side => (holder < PLAYERS ? 'home' : 'away');

/**
 * Where the ball is kicked and where sets start (#650): `earlyKicks`, kicks in
 * play on the second-last tackle of a set, a match (a count); `startM`, the
 * metres to go at the first play-the-ball after the ball changes hands
 * (FIELD_LENGTH is a side's own line: 60 on the default field), the match's mean, 0 with none.
 */
export const TERRITORY = ['earlyKicks', 'startM'] as const;
export type TerritoryKey = (typeof TERRITORY)[number];

export class Territory {
  private kicks = 0;
  private startSum = 0;
  private starts = 0;
  private holding: Side | null = null;
  private pending = false;
  private tackle = 0;

  /**
   * One tick, after the step: its events, the view, the tackle count the set is on and the metres to go
   * for the side with the ball. A kick hands the ball over as it is struck, so its tackle is the one the
   * tick before read.
   */
  tick(es: readonly SimEvent[], view: TickView, tackle: number, toGo: () => number): void {
    for (const e of es) if (e.kind === 'kick' && this.tackle === SET_TACKLES - 2) this.kicks++;
    this.tackle = tackle;
    if (this.holding !== null && view.attacking !== this.holding) this.pending = true;
    this.holding = view.attacking;
    if (this.pending && view.phase === 'ruck') {
      this.startSum += toGo();
      this.starts++;
      this.pending = false;
    }
  }

  result(): Record<TerritoryKey, number> {
    return { earlyKicks: this.kicks, startM: this.starts > 0 ? this.startSum / this.starts : 0 };
  }
}
