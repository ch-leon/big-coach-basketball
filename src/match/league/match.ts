// src/match/league/match.ts — a whole match on the live sim, headless, to full
// time (BAK-207 §3.5, §5.1 2a). Returns the same MatchResult the old engine
// does, so the season, ladder, player stats and overlay can take it as is.
// Event minutes are Nines minutes (0–14) off the match clock.
import { type ControlInput } from './controls';
import type { MatchEvent, MatchResult, TeamSheet, WeatherKind, MissionFixture, MissionEvidence, WhatWon } from '../../sim/events';
import { applyMomentumEvent, decayMomentum } from '../../sim/weather';
import { MAX_MATCH_TICKS } from '../core/engine';
import type { Side, SimEvent, Snapshot } from '../core/snapshot';
import type { CallInput } from './calls';
import { recordMissionPlay, toMatchEvent, type MatchEventFrame } from './events';
import { WhatWonTally } from './whatWon';
import type { PlanChange } from './breaks';
import { LiveSim, type PlanInput } from './live';
import type { DifficultyEdge } from './spread';
import type { MatchLength } from './rules';

export interface RunMatchOptions {
  seed: number;
  /** Rain and wind change handling and kicking (2f); clear unless told. */
  weather?: WeatherKind;
  /** Multiplier on big-hit injury chance (the difficulty's, as the old engine takes it). */
  injuryRate?: number;
  /** Two Nines halves unless told otherwise. */
  length?: MatchLength;
  /** Coach calls by tick (#73): the match as the player called it. */
  calls?: CallInput[];
  scuffles?: import('./scuffle').ScuffleRecord;
  controls?: ControlInput[] | undefined;
  /** Sides with an AI coach (N9.6). */
  aiCoach?: ('home' | 'away')[];
  /** A league round or a final (N9.4): golden point if level at full time. */
  goldenPoint?: boolean;
  /** Plan changes at the breaks by tick (N11). */
  plans?: PlanInput[];
  /**
   * Sides that change plan at the breaks by the default rule (N13.5).
   * A list, not a function: the worker and a replay have to clone it.
   * Absent: no rule, and the match is unchanged.
   */
  breakRuleSides?: readonly ('home' | 'away')[];
  /** Rival-only difficulty context; serialisable for workers and replays (#469). */
  aiRival?: { side: 'home' | 'away'; difficulty: import('../../config').Difficulty };
  /** The difficulty's edge to the player's rival, after the spread (N12.2); absent on Normal. */
  difficultyEdge?: DifficultyEdge;
  /** Live Skip asks for the final display clock alongside its recorded result. */
  includeFinalClock?: true;
  /**
   * The match report's "What won it" (#1585) asks for the trait and special tally beside the result. Off unless
   * asked, so a result's bytes (the pinned fingerprints hash all of it) are what they were; Skip asks.
   */
  includeWhatWon?: true;
}

export type MatchClock = Pick<NonNullable<Snapshot['clock']>, 'half' | 'seconds'>;

/** Optional clock data for the caller's display, carried outside the recorded match. */
export interface MatchRunReply extends MatchResult {
  finalClock?: MatchClock;
  /** The trait and special tally (#1585), when `includeWhatWon` asked. Not part of the result a match records. */
  whatWon?: WhatWon;
}

/**
 * Builds a match's MatchResult as it plays: the contract's events off each
 * tick's sim events, the momentum line, the stats at the end. runMatch uses it
 * headless; the live match screen uses it as the player watches (coach calls
 * #73: the match on screen is the match), so the two agree exactly.
 */
export class MatchRecorder {
  readonly events: MatchEvent[] = [];
  private momentum = 0;
  private readonly momentumTimeline = [{ t: 0, value: 0 }];
  private minute = 0;
  /** What the traits and specials did (#1585): read off the same sim events, kept off the recorded ones. */
  private readonly tally: WhatWonTally;

  readonly missionEvidence: MissionEvidence[] = [];
  constructor(private readonly ids: Record<Side, string>, private readonly mission?: MissionFixture,
    sheets?: Readonly<Record<Side, TeamSheet>>) {
    this.tally = new WhatWonTally(sheets);
  }

  /** A tick's sim events, read off the snapshot taken after it: the contract events they make. */
  add(es: readonly SimEvent[], snap: MatchEventFrame, matchSeconds?: number): MatchEvent[] {
    const out: MatchEvent[] = [];
    for (const e of es) {
      this.tally.note(e);
      // Snapshot seconds restart each period. The live clock includes the length of every previous half.
      if (e.missionPlay && this.mission && e.side && matchSeconds !== undefined)
        recordMissionPlay(this.missionEvidence, this.mission, this.ids[e.side], e, matchSeconds);
      const ev = toMatchEvent(e, snap, this.ids);
      if (!ev) continue;
      out.push(ev);
      this.events.push(ev);
      if (ev.kind === 'scuffle-win') this.momentum = applyMomentumEvent(this.momentum, 'big-hit', ev.teamId === this.ids.home);
      if (ev.kind === 'try' || ev.kind === 'big-hit' || ev.kind === 'error') this.momentum = applyMomentumEvent(this.momentum, ev.kind, ev.teamId === this.ids.home);
      else if (ev.kind === 'set-start') this.momentum = decayMomentum(this.momentum);
    }
    return out;
  }

  /** Every tick, the match clock: the momentum line takes a reading each minute. */
  clock(matchSeconds: number): void {
    const m = Math.floor(matchSeconds / 60);
    if (m > this.minute) {
      this.minute = m;
      this.momentumTimeline.push({ t: m, value: Math.round(this.momentum) });
    }
  }

  /** What the traits and specials did so far, for the report's "What won it" (#1585); undefined when nothing did. Kept beside the result, not in it. */
  whatWon(): WhatWon | undefined {
    return this.tally.result();
  }

  /** The result at full time. */
  result(sim: LiveSim): MatchResult {
    return {
      homeScore: sim.points.home,
      awayScore: sim.points.away,
      events: this.events,
      ...(this.missionEvidence.length ? {missionEvidence:this.missionEvidence} : {}),
      stats: tallyStats(this.events, this.ids.home),
      weather: sim.weather,
      momentumTimeline: this.momentumTimeline,
      injuries: [...sim.injuries],
      ...(sim.benchPlayed.home || sim.benchPlayed.away
        ? { benchPlayed: [...(sim.benchPlayed.home ?? []), ...(sim.benchPlayed.away ?? [])] }
        : {}),
      ...(sim.callsMade.home + sim.callsMade.away > 0
        ? { calls: { made: [sim.callsMade.home, sim.callsMade.away] as [number, number], paid: [sim.callsPaid.home, sim.callsPaid.away] as [number, number] } }
        : {}),
      ...(sim.planChanges.length ? { planChanges: sim.planChanges.map((p): PlanChange => ({ ...p })) } : {}),
    };
  }
}

/** Play a match to full time and report it. Same sheets and seed, same result. */
export function runMatch(home: TeamSheet, away: TeamSheet, opts: RunMatchOptions): MatchRunReply {
  const sim = new LiveSim(home, away, opts.seed, {
    ...(opts.scuffles ? { scuffles:opts.scuffles } : {}),
    ...(opts.length ? { length: opts.length } : {}),
    ...(opts.weather ? { weather: opts.weather } : {}),
    ...(opts.injuryRate !== undefined ? { injuryRate: opts.injuryRate } : {}),
    ...(opts.controls?.length ? { controls: opts.controls } : {}),
    ...(opts.calls ? { calls: opts.calls } : {}),
    ...(opts.aiCoach?.length ? { aiCoach: opts.aiCoach } : {}),
    ...(opts.goldenPoint ? { goldenPoint: true } : {}),
    ...(opts.plans?.length ? { plans: opts.plans } : {}),
    ...(opts.aiRival ? { aiRival: opts.aiRival } : {}),
    ...(opts.breakRuleSides?.length ? { breakRuleSides: opts.breakRuleSides } : {}),
    ...(opts.difficultyEdge ? { difficultyEdge: opts.difficultyEdge } : {}),
  });
  const rec = new MatchRecorder({ home: home.clubId, away: away.clubId }, home.mission ?? away.mission, { home, away });
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`runMatch: seed ${opts.seed} did not finish in ${MAX_MATCH_TICKS} ticks`);
    sim.step();
    const es = sim.tickEvents;
    const seconds = sim.matchSeconds;
    if (es.length) rec.add(es, sim.eventFrame(), seconds);
    rec.clock(seconds);
  }
  const result = rec.result(sim);
  const clock = opts.includeFinalClock ? sim.matchClock : undefined;
  const whatWon = opts.includeWhatWon ? rec.whatWon() : undefined;
  return clock || whatWon
    ? { ...result, ...(clock ? { finalClock: { half: clock.half, seconds: clock.seconds } } : {}), ...(whatWon ? { whatWon } : {}) }
    : result;
}

/**
 * The result's stats, counted from its own event log the way the match overlay
 * counts them as they happen (reduceEvent, ui/screens/matchOverlay.ts), so the
 * two always agree: tries and errors by the side named; a "tackle" is one carry
 * of the side in possession (ended by a tackle, a bust or a fend); possession
 * is each side's share of those carries.
 */
export function tallyStats(events: readonly MatchEvent[], homeId: string): MatchResult['stats'] {
  const tries: [number, number] = [0, 0];
  const errors: [number, number] = [0, 0];
  const tackles: [number, number] = [0, 0];
  let prevBigHit = false;
  for (const ev of events) {
    if (ev.kind === 'card-week-play') continue; // A recap adds no new contest.
    const i = ev.teamId === homeId ? 0 : 1;
    const them = i === 0 ? 1 : 0;
    if (ev.kind === 'try') tries[i]++;
    if (ev.kind === 'error') errors[i]++;
    if (ev.kind === 'set-start') prevBigHit = false;
    else if (ev.kind === 'run' || ev.kind === 'break' || ev.kind === 'fend' || ev.kind === 'break-tackle' || ev.kind === 'penalty') {
      tackles[i]++;
      prevBigHit = false;
    } else if (ev.kind === 'big-hit' || ev.kind === 'tackle') {
      // Named for the defender; the carry was the other side's.
      tackles[them]++;
      prevBigHit = ev.kind === 'big-hit';
    } else if (ev.kind === 'error') {
      if (!prevBigHit) tackles[i]++;
      prevBigHit = false;
    } else prevBigHit = false;
  }
  const sum = tackles[0] + tackles[1];
  const home = sum === 0 ? 50 : Math.round((tackles[0] / sum) * 100);
  return { possession: [home, 100 - home], tackles, errors, tries };
}
