// src/core/events.ts — tiny typed event bus. See ARCHITECTURE §5. No Phaser.
// Systems publish; scenes/UI subscribe. This is the only cross-system channel.

import { type ControlInput } from '../match/league/controls';
import type {
  GameState, MissionOffer, PlacedFacility, Player, Fixture, LadderRow,
} from './state';

// MatchResult / MatchEvent are the canonical match-sim contract types, exported
// from src/sim/events.ts (WU-6, ARCHITECTURE §6).
import type { MatchResult, MatchEvent, TeamSheet, WeatherKind } from '../sim/events';
import type { CallInput, CoachCall } from '../match/league/calls';
import type { ClubLoopPayment } from '../systems/clubLoop';
import type { PlanInput } from '../match/league/live';
import type { DifficultyEdge } from '../match/league/spread';
import type { PlaybackSpeed } from '../match/view/livePlayback';
import type { ClockSnap } from '../match/core/snapshot';

/** The match handed to the Match scene (BAK-207, coach calls #73). */
export interface LiveMatchData {
  seed: number;
  weather: WeatherKind;
  injuryRate?: number;
  /** Calls already made (a resumed match), and where it was. */
  calls?: CallInput[];
  /** Plan changes already made at the breaks (N11). */
  plans?: PlanInput[];
  controls?: ControlInput[];
  scuffles?: import('../match/league/scuffle').ScuffleRecord;
  resumeAt?: number;
  /** The selected speed from this match's progress record. */
  playbackSpeed?: PlaybackSpeed;
  /**
   * Keep the resume record: on each call or plan change, every couple of seconds of
   * match time, on Save & exit, and when the app goes to the background.
   * False when the write did not land (storage full or blocked).
   */
  onProgress?: (calls: readonly CallInput[], tick: number, plans: readonly PlanInput[], controls?: readonly ControlInput[], playbackSpeed?: PlaybackSpeed) => boolean;
  /** The player's side: he may change the plan at the breaks (N11). */
  planSide?: 'home' | 'away';
  /** The player's side, when he has the coach-call chips (#73; the Coach calls setting). */
  coachSide?: 'home' | 'away';
  /** The chips his Coach's Office has unlocked (N9.6). */
  unlockedCalls?: CoachCall[];
  /** The rival's AI coach (N9.6), when the game gives rivals one. Hard's rival has one (N14.1). */
  aiCoach?: ('home' | 'away')[];
  /**
   * Sides whose plan changes at the breaks (N13.5). The rival, in every match
   * the player plays (N14.1). A list, so a resume and a Skip replay the same match.
   */
  breakRuleSides?: ('home' | 'away')[];
  /** Rival-only difficulty context; serialisable for workers and replays (#469). */
  aiRival?: { side: 'home' | 'away'; difficulty: import('../config').Difficulty };
  /** A league round or a final (N9.4): golden point if level at full time. */
  goldenPoint?: boolean;
  /** A final or other knockout: the FINAL tag and finals commentary. Not implied by golden point. */
  knockout?: boolean;
  /** The difficulty's edge to the rival, after the rating spread (N12.2); absent on Normal. */
  difficultyEdge?: DifficultyEdge;
}

/** Event name -> payload type map (verbatim from ARCHITECTURE §5). */
export interface Events {
  'state:changed': GameState;
  'clubLoop:paid': ClubLoopPayment;
  'week:advanced': { week: number; season: number };
  'week:blocked': { week: number; season: number; reason: string };
  'season:ended': { season: number; ladderPosition: number; premiership: boolean; unlockedLeagueId?: string };
  'career:completed': NonNullable<GameState['careerCompletion']>;
  'season:minorPremier': NonNullable<ReturnType<typeof import('../systems/minorPremiership').settleMinorPremiership>['celebration']>;
  'money:changed': { delta: number; reason: string; balance: number; booked?: boolean; stamp?: { season: number; week: number } };
  'facility:placed': PlacedFacility;
  'facility:built': undefined;
  'lineup:starters-edited': undefined;
  /** Settled player fixtures, including walkovers and fast-forward. The final week uses its pre-rollover calendar. */
  'league:fixtures-settled': { before: GameState; after: GameState };
  /** A facility taken off the grounds by an Undo (#370); `undo` is always true today. */
  'facility:removed': { facility: PlacedFacility; undo: boolean };
  'player:signed': Player;
  /** A signing taken back by an Undo (#370): he is a free agent again. */
  'player:unsigned': { player: Player };
  // home/away sheets ride along so the Match scene can render kits/names
  // without re-deriving them (wave-4 integration extension).
  // `live` (BAK-207, coach calls #73): no result yet — the Match scene plays the
  // live sim on this seed and the result comes with 'match:finished'.
  'match:started': { fixture: Fixture; home: TeamSheet; away: TeamSheet; live: LiveMatchData; reunion?: import('../prologue/reunion').Reunion; weekStartLadder?: readonly LadderRow[] };
  /**
   * The broadcast opening of a half, on screen (docs/specs/match-intros.md). `cards`: they are up and the sides
   * run out in `leadMs`; `run-out`: they are running out now, on time or skipped to. Presentation only, for the music.
   */
  'match:intro': { half: 1 | 2; beat: 'cards' | 'run-out'; leadMs?: number; final?: boolean };
  'match:event': MatchEvent; // re-emitted during playback pacing
  /** A saved match's current position, for starting the native ticker quietly. */
  'match:resumed': { fixture: Fixture; events: readonly MatchEvent[]; clock: ClockSnap };
  /** One of the player's own calls paid off, on screen (not in a skipped stretch): the rising tone (#639). */
  'match:call-paid': { call: string; fixture?: Fixture };
  'match:coach-called': { fixture: Fixture };
  'match:halftime-plan': { fixture: Fixture; action: 'shown' | 'changed' };
  /** The coach tapped a set play (#825). Presentation only: a sting and a spark. It does not make the call. */
  'match:play-called': { x: number; y: number };
  /** The coach's set play came off, or broke down (#825). Presentation only. */
  'match:play-hit': { how: 'bust' | 'break' | 'try' | 'miss'; x: number; y: number };
  // `whatWon` (#1585) is the trait and special tally for the report, beside the result so the result keeps its bytes.
  // `beatMs` (#1728): how long the full-time card leaves the pitch in view first. The result itself is final, and saved, now.
  'match:finished': { fixture: Fixture; result: MatchResult; skipped?: boolean; whatWon?: import('../sim/events').WhatWon; beatMs?: number };
  /** The coached club has just won a Grand Final (#977): the full-time report's premiership. Presentation only (the anthem). */
  'match:premiership': { fixture: Fixture };
  /** Structural fixture accepted once; report subscribers are presentation-only. */
  'match:committed': { fixture: Fixture; result: MatchResult };
  /** Save & exit left a live match parked: the week stays held and the club's Advance Week resumes it. */
  'match:parked': { tick: number };
  /** Checkpoint a live match synchronously before autosave releases the slot. */
  'match:save-progress': void;
  /** The referee awards a penalty (the contract MatchEvent has no kind for one): presentation only, for the whistle. */
  'match:penalty': { tick: number };
  /** A kick taken on the full, by either side: presentation only, for the sound of the catch. One off the bounce sends none. */
  'match:kick-caught': { tick: number };
  /** A line break the view calls clean (#638): open grass ahead. Presentation only, for the whoosh and the crowd; a half break sends none. */
  'match:clean-break': { tick: number };
  /** The defending end celebrates a try-saving tackle or a hold over the line. */
  'match:try-saved': { side: 'home' | 'away'; teamId: string };
  /** Repeat sets on the line. The attacking side has kept the ball. */
  'match:goal-line-stand': { side: 'home' | 'away'; x: number };
  'board:sacked': { season: number; reason: string };
  // forcedSales (N12.5): who the week's forced sales let go, so a multi-week advance
  // can stop on a sale; the economy emits the warning after the sales.
  'bankruptcy:warning': { balance: number; forcedSales?: string[] };
  /**
   * A message for the player. `quiet` (N14): it is already on screen elsewhere (the
   * season review shows the rollover's retirements, juniors, verdict, prize and
   * movers), so the news inbox keeps it but no toast pops. `match`: about the match on
   * screen; any other toast waits while a live match plays and shows back at the club (#339).
   * `kind` is what it means (#339): `danger` only for a real problem (an error, an injury or
   * ban that keeps a man out, money in the red), `success` for good news, `info` for the
   * rest. `ms`: how long its toast stays in view, when not the default for its length.
   * `action` (#370): a button in the toast (the 5-second Undo). Such a toast jumps the
   * queue, keeps its `ms` and closes only on its ✕ or its timer; `enabled` false hides the button.
   * `id` (#1645): the message's own id; the toast lane shows one toast per id, once.
   * `about` (#1645): what it is about, so a toast still queued goes once that is settled.
   */
  'ui:openScreen': { id: string };
  'ui:notify': {
    from?: 'coach';
    /** `from` the coach: his face in the inbox, where `kind` doesn't already say it (#1726). */
    mood?: 'pleased' | 'worried';
    text: string; kind: 'info' | 'success' | 'danger'; quiet?: boolean; match?: boolean; ms?: number;
    action?: { label: string; screen?: string; run: () => void; enabled?: () => boolean };
    missionOffer?: Pick<MissionOffer, 'missionId' | 'offeredAt'>;
    miniMissionKey?: string;
    id?: string;
    about?: NoticeSubject;
  };
  /** Local licence has both durable receipts (#1327). */
  'commercial:clubReady': undefined;
  /** A demo blocked an advance (#362). */
  'commercial:demoEnded': { season: number; week: number };
}

/**
 * What a notice is about (#1645): a decision card (its pending id) or a player's ban
 * (his id). Plain data, so it rides in a system's news; the toast lane asks whether
 * it is settled (answered or gone, ban served) before it shows the toast.
 */
export type NoticeSubject = { decision: string } | { ban: string };

export type EventName = keyof Events;

type Handler<K extends EventName> = (payload: Events[K]) => void;

export class EventEmitter {
  private listeners = new Map<EventName, Set<Handler<EventName>>>();
  private watchedLeagueMatches = new WeakMap<Fixture, () => boolean>();
  private leagueWork?: {current: () => boolean; retired: symbol} | undefined;

  /** Full-time comes from playback outside the tick. Its original subscribers
   * can finish after settlement, but never against a replacement installation. */
  bindLeaguePlayback(fixture: Fixture, current: () => boolean): void {
    this.watchedLeagueMatches.set(fixture, current);
  }

  /** A League result publishes several changes synchronously. If a subscriber
   * installs another career, finish that subscriber (and the new career's
   * nested events), then unwind the old producer before it publishes again. */
  runLeagueWork(current: () => boolean, work: () => void): void {
    const previous = this.leagueWork;
    const scope = {current, retired: Symbol('retired League interval')};
    this.leagueWork = scope;
    try { if (current()) work(); }
    catch (error) { if (error !== scope.retired) throw error; }
    finally { this.leagueWork = previous; }
  }

  /** Subscribe; returns an unsubscribe closure. */
  on<K extends EventName>(k: K, fn: Handler<K>): () => void {
    let set = this.listeners.get(k);
    if (!set) {
      set = new Set();
      this.listeners.set(k, set);
    }
    set.add(fn as Handler<EventName>);
    return () => this.off(k, fn);
  }

  off<K extends EventName>(k: K, fn: Handler<K>): void {
    const set = this.listeners.get(k);
    if (set) set.delete(fn as Handler<EventName>);
  }

  /** Dispatch to a snapshot of listeners so handlers may off() themselves. */
  emit<K extends EventName>(k: K, payload: Events[K]): void {
    const set = this.listeners.get(k);
    if (!set) return;
    const scope = this.leagueWork?.current() ? this.leagueWork : undefined;
    const playback = k === 'match:finished' ? this.watchedLeagueMatches.get((payload as Events['match:finished']).fixture) : undefined;
    for (const fn of [...set]) {
      if (playback && !playback()) return;
      (fn as Handler<K>)(payload);
      if (scope && !scope.current()) throw scope.retired;
    }
  }

  /** A settled result or committed League interval must reach every observer, including a waiting advance or Skip overlay. */
  emitSettled<K extends 'league:fixtures-settled' | 'match:event' | 'state:changed' | 'season:ended' | 'career:completed' | 'season:minorPremier' | 'board:sacked' | 'week:advanced' | 'clubLoop:paid' | 'week:blocked' | 'ui:notify'>(
    k: K, payload: Events[K], current: () => boolean,
  ): void {
    for (const fn of [...(this.listeners.get(k) ?? [])]) {
      if (!current()) return;
      try { (fn as Handler<K>)(payload); }
      catch (error) {
        if (this.leagueWork && error === this.leagueWork.retired) return;
        console.error(`nrl-sim: ${k} observer failed`, error);
      }
    }
  }

  /** Test helper: remove all listeners. */
  clear(): void {
    this.listeners.clear();
  }
}

export const bus = new EventEmitter();
