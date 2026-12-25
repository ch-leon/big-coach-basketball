// src/core/events.ts — tiny typed event bus. See ARCHITECTURE §5. No Phaser.
// Systems publish; scenes/UI subscribe. This is the only cross-system channel.

import type {
  GameState, MissionOffer, PlacedFacility, Player, Fixture, LadderRow,
} from './state';

// MatchResult / MatchEvent are the canonical match-sim contract types, exported
// from src/sim/events.ts (WU-6, ARCHITECTURE §6).
import type { MatchResult, MatchEvent, TeamSheet } from '../sim/events';
import type { ClubLoopPayment } from '../systems/clubLoop';
import type { CallInput, PlanInput } from '../match/club/plans';
import type { DifficultyEdge } from '../match/club/sheets';

/** How fast a watched match plays. */
export type PlaybackSpeed = NonNullable<GameState['settings']['playbackSpeed']>;

/** The match handed to the match scene (BAK-207). */
export interface LiveMatchData {
  seed: number;
  injuryRate?: number;
  /** Plan changes already made (a resumed match), in tick order, and where it was. */
  plans?: PlanInput[];
  /** The timeouts and live calls already made. */
  calls?: CallInput[];
  resumeAt?: number;
  /** The selected speed from this match's progress record. */
  playbackSpeed?: PlaybackSpeed;
  /** How he was watching it, from the same record. */
  watch?: GameState['settings']['watch'];
  /** Mick has said his word on making a call, from the same record. */
  hinted?: boolean;
  /**
   * Keep the resume record: on each plan change or call, every couple of seconds of
   * match time, on Save & exit, and when the app goes to the background.
   * False when the write did not land (storage full or blocked).
   */
  onProgress?: (tick: number, plans: readonly PlanInput[], playbackSpeed?: PlaybackSpeed, calls?: readonly CallInput[], watch?: GameState['settings']['watch'], hinted?: boolean) => boolean;
  /** The player's side: his plan is the one he may change. */
  planSide: 'home' | 'away';
  /** A final or other knockout: the FINAL tag. */
  knockout?: boolean;
  /** The difficulty's edge to the rival (N12.2); absent on Normal. */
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
  // `live` (BAK-207): no result yet. The match scene plays the
  // match on this seed and the result comes with 'match:finished'.
  'match:started': { fixture: Fixture; home: TeamSheet; away: TeamSheet; live: LiveMatchData; weekStartLadder?: readonly LadderRow[] };
  'match:event': MatchEvent; // re-emitted during playback pacing
  /** A saved match's current position, for starting the native ticker quietly. */
  'match:resumed': { fixture: Fixture; events: readonly MatchEvent[]; t: number; quarter: number };
  'match:finished': { fixture: Fixture; result: MatchResult; skipped?: boolean };
  /** The coached club has just won a Grand Final (#977): the full-time report's premiership. Presentation only (the anthem). */
  'match:premiership': { fixture: Fixture };
  /** Structural fixture accepted once; report subscribers are presentation-only. */
  'match:committed': { fixture: Fixture; result: MatchResult };
  /** Save & exit left a live match parked: the week stays held and the club's Advance Week resumes it. */
  'match:parked': { tick: number };
  /** Checkpoint a live match synchronously before autosave releases the slot. */
  'match:save-progress': void;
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
  /** The coach is off to an All-Star contest his man is entered in (systems/allStar.ts). */
  'allStar:started': { event: import('../match/hoops/allstar/words').StarEvent };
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
        console.error(`game: ${k} observer failed`, error);
      }
    }
  }

  /** Test helper: remove all listeners. */
  clear(): void {
    this.listeners.clear();
  }
}

export const bus = new EventEmitter();
