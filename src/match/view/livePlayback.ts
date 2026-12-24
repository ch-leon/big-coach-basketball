// src/match/view/livePlayback.ts — a real match played on the live sim as the
// player watches (BAK-207 §5.1 2g; coach calls #73: the match on screen is the
// match). Matchday holds the week at kick-off; this plays the sheets on the
// match seed tick by tick, records the MatchResult as it goes (MatchRecorder,
// exactly as runMatch would), takes the coach's calls, and hands the result
// over with 'match:finished' at full time. In the Match scene it drives the
// overlay, score banners, crowd and FX, the lab's pop-ups, wrestle bar and
// sprint streaks, speed buttons and Skip. Where the scene offers somewhere else to
// play (the Worker, N10.4), Skip posts the match's record (seed, sheets, calls,
// weather) there and finishes from its result, so the page never freezes; the
// match is deterministic from that record, so the result is the one playing on
// would have given.
import { SET_TACKLES } from '../../config';
import type { Scuffle, ScuffleRecord, ScuffleWinner } from '../league/scuffle';
import { type ControlInput, type ControlKind, roundedAim } from '../league/controls';
import type Phaser from 'phaser';
import { bus } from '../../core/events';
import type { Fixture } from '../../core/state';
import type { TeamSheet, WeatherKind } from '../../sim/events';
import type { PlayerAnim } from '../../art/match/players';
import type { MatchOverlayHandle, TimedMatchEvents } from '../../ui/screens/matchOverlay';
import { replayRange, Runner, TICK_MS, type SimFactory } from '../core/engine';
import { copySnapshot, type Side, type SimEvent, type Snapshot } from '../core/snapshot';
import { LiveSim, type LiveOptions, type PlanInput } from '../league/live';
import { MatchRecorder, type MatchClock, type MatchRunReply, type RunMatchOptions } from '../league/match';
import { callIsBench, callIsPenalty, callResultText, type CallInput, type CallVerdict, type CoachCall } from '../league/calls';
import type { PlayId } from '../../data/plays';
import type { SpecialId } from '../../data/specials';
import { SPECIALS } from '../league/specials';
import type { SpecialTile } from '../league/live/setPlays';
import { SPECIAL_CARD_MS, specialFired } from './specialCard';
import type { KickoffCall, RestartLane } from '../league/kickoff';
import type { PlayFit } from '../league/plays';
import type { DifficultyEdge } from '../league/spread';
import type { TeamTactics } from '../league/presets';
import { NINES } from '../league/rules';
import { LiveView, type ViewSurface } from './liveView';
import { heldUpCarrier } from './contactAnimation';
import { BreakClock, breakKind, fullTimeBeat, whistleFrame, whistlePicture } from './walkOff';
import { RUN_DONE, runOnMs, type RunOn } from './runOn';
import { PopupLayer } from './popupLayer';
import { callPaidPopup, popupFor } from './popups';
import { impactTier, playImpact, reducedMotion, saveKind } from './impact';
import { GroundMarks, SprintLayer } from './sprintLayer';
import { WrestleBar } from './wrestleBar';
import { ZoneLayer, bonusTryEnd } from './zoneLayer';
import type { VoiceCommentary } from '../../fx/voiceCommentary';
import { Commentator, lessonCommentary, lineKey, type PlayHit } from './commentary';
import { HighlightCalls, finishCall, type ReplayCall } from './highlights';
import { HALF_BREAK, shownBreak } from './lineBreak';
import { SHOT_MAX_SPEED, shotHeld, shotPace, tryShot, type TryShot } from './tryShot';
import { FRAME_MARGIN, KickLayer, KickWatch, framingHeld, kickCaught, kickFrame, kickPoints, type Frame } from './kickLayer';
import { TRAIT_FAST_FROM, TRAIT_SLOW_FACTOR, TRAIT_SLOW_MS, TraitLayer, TraitRoster } from './traitLayer';
import { ContestLayer } from './contestLayer';
import { SetPlayLayer } from './setPlayLayer';
import { DuelTimeline } from './duels';
import { DuelLayer } from './duelLayer';
import type { PopupView } from './popups';
import { replayFrame, replayFrom, REPLAY_WORKER_MS } from './replay';
import { toFieldPt } from '../core/field';
import { canUseWorker, playReplayInWorker } from '../../systems/matchJobs';
import { liveMatchSaveDue } from '../../systems/liveMatchRecord';
import { cssZoom, screenDensity } from '../../world/viewport';

export type PlaybackSpeed = 1 | 2 | 4 | 8;

/** The speeds offered on the match controls, slowest first. */
export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [1, 2, 4, 8];

/** The speed the match's one speed button goes to next (SuperCOOKED 40): 1 → 2 → 4 → 8 → 1. Pure. */
export function nextSpeed(speed: PlaybackSpeed): PlaybackSpeed {
  const i = PLAYBACK_SPEEDS.indexOf(speed);
  return PLAYBACK_SPEEDS[(i + 1) % PLAYBACK_SPEEDS.length]!;
}

/** One player sprite (+ its shadow), positioned by its feet. */
export interface PlaybackActor {
  place(x: number, y: number, depth: number): void;
  /** Play a player animation; no-op when it's already playing. */
  play(anim: PlayerAnim, faceLeft: boolean, timeScale: number): void;
}

/** The ball sprite: ground position + height above it (for passes/kicks). */
export interface PlaybackBall {
  place(x: number, y: number, lift: number, depth: number): void;
}

/** The selected speed at a fresh kick-off. */
export const LIVE_DEFAULT_SPEED: PlaybackSpeed = 1;

/**
 * Dead time on screen plays at twice the chosen speed. Open play stays at the
 * chosen speed, and so does contact (#628): the tackle is what the player came
 * to see. A ruck includes the play-the-ball. A set piece is a tap restart,
 * a penalty the kick being lined up, a goal the field-goal celebration.
 */
const FAST_PHASES: ReadonlySet<string> = new Set(['restart', 'set-piece', 'conversion', 'try', 'penalty', 'goal']);

/** Keep the play-the-ball readable at ×1 and ×2. Fast-forward still skips through rucks. */
export function playbackPace(phase: string, speed: number = 1): 1 | 2 {
  if (phase === 'ruck') return speed <= 2 ? 1 : 2;
  return FAST_PHASES.has(phase) ? 2 : 1;
}

/**
 * The side with the ball on screen (#348): whoever holds it on the tick drawn,
 * else (a kick in the air, a loose ball) the side the sim has attacking. The sim
 * hands a kick-off or drop-out to the receivers as the kicker lines it up, so
 * through a restart the two differ: the coach tray goes by the picture.
 */
export function shownPossession(shown: Pick<Snapshot, 'ball'>, simAttacking: Side): Side {
  return shown.ball.holder?.side ?? simAttacking;
}

/** What the tackle count chip holds: the side with the ball and its completed tackles. */
export interface ShownTackle { side: Side; count: number }

/** The phases where the sim's count is the set being played. */
const SET_PHASES: ReadonlySet<string> = new Set(['play', 'tackle', 'ruck', 'scrum']);

/**
 * The tackle count on screen, held steady (Leon on iPhone: the chip flashed). In
 * open play, a tackle and a ruck it is the sim's count, the ball in hand or passed;
 * the tackle that makes it SET_TACKLES is already the other side's first. The sim
 * hands a kick to the receivers as it leaves the boot, so with the ball in the air
 * and the sim's possession changed, it holds the kicking side's count until someone
 * has the ball. Through a try, a conversion, a restart or a set piece it holds,
 * unless the ball has changed hands: then it is the new side's first. Pure, and the
 * same object back while nothing changed.
 */
export function holdTackle(held: ShownTackle | null, phase: string, side: Side, count: number, inHand: boolean): ShownTackle {
  let next: ShownTackle;
  if (phase === 'play' && !inHand && held && held.side !== side) return held;
  if (SET_PHASES.has(phase)) next = count >= SET_TACKLES ? { side: side === 'home' ? 'away' : 'home', count: 0 } : { side, count };
  else if (!held || held.side !== side) next = { side, count: 0 };
  else return held;
  return held && held.side === next.side && held.count === next.count ? held : next;
}

/** How quickly the pace eases between ×1 and ×2. Most of the gap closes in about 0.4 s, so a phase change does not lurch. */
export const PACE_BLEND_MS = 400;

/** A key moment's cap arrives quickly (#631): the time constant is 35 ms, so it has settled in about 100 ms and the break is not under way before the slow-down. */
export const KEY_CAP_IN_MS = 35;
/** And is released slowly, so the match does not lurch back up to speed. */
export const KEY_CAP_OUT_MS = 600;

/** Move `current` toward `target` over `deltaMs` of real time. A huge frame snaps; a 16 ms frame barely moves. */
export function blendPace(current: number, target: number, deltaMs: number, tauMs: number = PACE_BLEND_MS): number {
  if (!(deltaMs > 0)) return current;
  const k = 1 - Math.exp(-deltaMs / tauMs);
  return current + (target - current) * k;
}

/**
 * Key moments (#366): the last this-many minutes of the second half, and golden
 * point, play at no more than ×2. Leon asked for the last five; that is over a
 * third of a 14-minute Nines match, so it is two.
 */
export const KEY_MOMENT_LATE_MIN = 2;
/** The fastest a line break or a try plays while it lasts; the fastest late in the match. */
export const KEY_MOMENT_SPEED = 1;
export const KEY_MOMENT_LATE_SPEED = 2;

/**
 * Key moments (#366), screen-only: from a line break to the next tackle or
 * play-the-ball (or the try it becomes), and from a try to its conversion,
 * the match plays at ×1; the last two minutes and golden point at ×2 at most.
 * An override: the chosen speed is never changed, and a tap on a speed button
 * ends the moment it is in. Pure, so the playback's tests drive it directly.
 */
export class KeyMoments {
  private moment: 'break' | 'try' | null = null;
  /** The half whose late cap a speed tap ended (golden point is a moment of its own). */
  private lateWaived = 0;

  /** A sim event on screen (not a skipped or resumed stretch). */
  note(e: { kind: string; detail?: string }): void {
    if (e.kind === 'line-break') {
      // A half break (#638) is the plain thing it sounds like: no slow-down.
      if (e.detail !== HALF_BREAK) this.moment ??= 'break';
    }
    else if (e.kind === 'try') this.moment = 'try';
    else if (this.moment === 'try' && (e.kind === 'conversion' || e.kind === 'full-time' || e.kind === 'half-time')) this.moment = null;
  }

  /** The phase on screen: a break is over once the carrier is tackled (a tackle, the play-the-ball, a restart). */
  phase(kind: string): void {
    if (this.moment === 'break' && kind !== 'play') this.moment = kind === 'try' ? 'try' : null;
  }

  /** The cap now, or null: ×1 in a break or a try, ×2 late in the second half and in golden point. */
  cap(clock: { half: number; seconds: number; finished?: boolean } | undefined, halfMinutes: number): number | null {
    if (this.moment) return KEY_MOMENT_SPEED;
    if (!clock || clock.finished || this.lateWaived === clock.half) return null;
    const late = clock.half >= 3 || (clock.half === 2 && clock.seconds >= (halfMinutes - KEY_MOMENT_LATE_MIN) * 60);
    return late ? KEY_MOMENT_LATE_SPEED : null;
  }

  /** A speed button was tapped: the moment it is in plays at the chosen speed (a break or try, and the late minutes if it is in them). */
  waive(clock: { half: number; seconds: number; finished?: boolean } | undefined, halfMinutes: number): void {
    this.moment = null;
    if (clock && this.cap(clock, halfMinutes) !== null) this.lateWaived = clock.half;
  }

  /** Skip, and anything else that jumps the match on: no moment carries over. */
  clear(): void {
    this.moment = null;
  }
}

/** Slow down for big moments (#366): on unless turned off, so a save from before the setting has it on. */
export function keyMomentsOn(settings: { keyMoments?: boolean }): boolean {
  return settings.keyMoments !== false;
}

/** A saved speed, with the kick-off speed as the fallback. */
export function playbackSpeedOf(raw: unknown): PlaybackSpeed {
  return raw === 1 || raw === 2 || raw === 4 || raw === 8 ? raw : LIVE_DEFAULT_SPEED;
}
/** Pop-ups sit above the name tag (73k) and below the weather (80k), as in the lab. */
const DEPTH_POPUP = 74_000;
/** The bonus zone's glow lies on the ground: over the field (−100k), under the shadows (−80k) and every sprite. */
const DEPTH_ZONE = -85_000;
/** A kick's landing mark, skids and contest rings lie on the ground: over the shadows (−80k), under the carrier's ring (−79,998) and every sprite. Its trail is in the air, over the players and under the pop-ups. */
const DEPTH_KICK_GROUND = -79_999;
const DEPTH_KICK_AIR = DEPTH_POPUP - 2;
/** The rest of a match to play elsewhere: its sheets and runMatch's options (all structured-cloneable). */
export interface SkipJob {
  home: TeamSheet;
  away: TeamSheet;
  opts: RunMatchOptions;
}

/** A big moment's close-up lasts this long before easing back out. */
const CLOSEUP_MS = 1500;
// Labs: match controls (Leon, 30 Oct). Presentation only.
export const CONTROLS_ENGAGE_MS = 600;
export const CONTROLS_ENGAGE_FACTOR = 0.35;
export const CONTROLS_SKIP_MAX_TICKS = 30_000;

interface Sprite {
  x: number;
  y: number;
  flipX: boolean;
}

/** What the live playback needs of the Match scene. */
export interface LivePlaybackScene extends ViewSurface {
  popupFrame?(): { view: PopupView; obstacles: PopupView[] };
  players: Record<Side, readonly (ViewSurface['players'][Side][number] & { sprite: Sprite })[]>;
  cameras: { main: { zoom: number; width?: number; worldView: { x: number; y: number; width: number; height: number }; shake?(ms: number, intensity: number): unknown } };
  /** The sides' colours (the carrier ring's), for the kick contest's rings. */
  readonly sideColors?: Readonly<Record<Side, number>>;
}

export interface LivePlaybackOptions {
  /** Optional art still uses the live runner, including the seek on resume. */
  art?: { view: LiveView; onStep(runner: Pick<Runner, 'prev' | 'cur'>): void };
  home: TeamSheet;
  away: TeamSheet;
  /** The match: its seed, weather and injury rate from matchday, and the coach's calls so far (a resumed match brings its own). */
  seed: number;
  weather: WeatherKind;
  injuryRate?: number;
  /** The difficulty's edge to the rival, after the rating spread (N12.2); absent on Normal. */
  difficultyEdge?: DifficultyEdge;
  calls: CallInput[];
  /** Plan changes at the breaks so far (N11); a resumed match brings its own. */
  plans?: PlanInput[];
  controls?: ControlInput[];
  scuffles?: ScuffleRecord;
  /** A standalone fixture can direct situations while using this same
   * camera, recorder, calls, key moments and deterministic replay. */
  scenario?: {
    create: (seed: number, opts: LiveOptions) => LiveSim;
    waiting: (sim: LiveSim) => boolean;
  };
  controlsSide?: Side;
  /** The side whose restarts wait for the player to choose a kick. */
  restartSide?: Side;
  /** The side the player coaches (#639): its calls paying off are shouted over the field and sounded. */
  coachSide?: Side;
  /** Settings can switch Coach calls off while the pause sheet is open. */
  coachCallsOn?: () => boolean;
  /** The rival's AI coach (N9.6). */
  aiCoach?: ('home' | 'away')[];
  /** Sides whose plan changes at the breaks (N13.5). The watched match, a resume and a Skip all use it. */
  breakRuleSides?: ('home' | 'away')[];
  /** Rival-only difficulty context; serialisable for workers and replays (#469). */
  aiRival?: { side: 'home' | 'away'; difficulty: import('../../config').Difficulty };
  /** A league round or a final (N9.4): golden point if level at full time. */
  goldenPoint?: boolean;
  /** A final or other knockout: finals commentary. Not implied by golden point. */
  knockout?: boolean;
  /** The selected speed for a resumed match. */
  speed?: PlaybackSpeed;
  /** Spoken commentary for this watched match. */
  voice?: VoiceCommentary;
  /** Slow down for big moments (#366), read as the match plays so the setting can change mid-match. Absent: off. */
  keyMoments?: () => boolean;
  /** A call was judged, paid or not (#366): every side's, as it happens on screen. */
  onCallResult?: (v: CallVerdict) => void;
  /** The coach's set play came off (#825): a brief zoom. Reduced motion is the scene's to drop. */
  onPlayPayoff?: (how: PlayHit) => void;
  /**
   * A special fired (specials.md): every side's, whoever called it, as it happens on
   * screen (not a skipped or resumed stretch). The scene shows the player's card.
   */
  onSpecial?: (s: { side: Side; slot: number; name: string; who?: string; id: SpecialId; byCoach: boolean; tick: number }) => void;
  /** A live scene can draw kick-off in its next task before it starts the clock. */
  deferKickoffDraw?: boolean;
  /** A resumed match: reconstruct the current view at this tick before the player takes over. */
  resumeAt?: number;
  /** A call, a plan change, the periodic write, Save & exit, or the app going to the background. False when the write did not land. */
  onProgress?: (calls: readonly CallInput[], tick: number, plans: readonly PlanInput[], controls?: readonly ControlInput[], playbackSpeed?: PlaybackSpeed) => boolean;
  fixture: Fixture | undefined;
  overlay: MatchOverlayHandle | null;
  /** Ease the camera back out after a big moment's close-up. */
  closeUpDone: () => void;
  /**
   * Somewhere else to play a skipped match from its record (the Worker, N10.4).
   * Absent (Node, the tests), Skip plays the rest here, as it always did.
   */
  skipElsewhere?: (job: SkipJob) => Promise<MatchRunReply>;
}

export class LivePlayback {
  private readonly runner: Runner;
  private readonly view: LiveView;
  get largePlayers(): boolean { return this.view.largePlayers; }
  /** Ticks a break has stood still on screen (#675): the walk-off goes on behind the card and after full time. */
  private readonly breakClock = new BreakClock();
  /** The whistle's own picture (#1728): after a Skip played elsewhere this match stopped where it was, and a man still holding the ball puts it down to react. */
  private whistle: Snapshot | null = null;
  /** The speed the reactions play at: the one chosen, or the key moments' if they had slowed it. Dead time's own quicker pace (a late conversion) is not carried into them. */
  private whistleSpeed = 1;
  private whistleShot: { view: { width: number; height: number }; frame: Frame | null } | null = null;
  private readonly popups: PopupLayer;
  private readonly wrestleBar: WrestleBar;
  private readonly sprintLayer: SprintLayer;
  /** Reused only when large-player art is selected; normal matches allocate no ground canvas. */
  private readonly groundMarks = new GroundMarks();
  private readonly zone: ZoneLayer;
  /** Kicks go wide (N15.3): the kick being watched, and its trail and contest. */
  private readonly kicks = new KickWatch();
  private readonly kickLayer: KickLayer;
  /** Traits you can see (N15.4): the arm, the cut, the cut-out line, the drive, the shock. */
  private readonly traits: TraitLayer;
  /** Line-break flash and the driven tackle's dust (N15.6). */
  private readonly contest: ContestLayer;
  private readonly setPlayInk: SetPlayLayer;
  private readonly duels = new DuelTimeline();
  private readonly duelLayer: DuelLayer;
  private readonly recorder: MatchRecorder;
  private readonly commentator: Commentator;
  private readonly controls: ControlInput[];
  private engaged = '';
  private speed: PlaybackSpeed = LIVE_DEFAULT_SPEED;
  /** 1 in open play, easing toward 2 in dead time. Multiplies `speed` for the runner only. */
  private pace = 1;
  /** Key moments (#366), and the speed one holds the runner at, easing to its cap and back (null: not held, `speed * pace` as ever). */
  private readonly keyMoments = new KeyMoments();
  private keySpeed: number | null = null;
  /** Verdicts already passed on (LiveSim.verdicts, #366). */
  private verdictsSeen = 0;
  private finishEmitted = false;
  private skipping = false;
  /** Skip has posted the match elsewhere and waits for its result (N10.4). */
  private awaitingSkip = false;
  private now = 0;
  /** A special's card is up (specials.md): the playback holds at ×1 for this many more real ms. */
  private specialHoldMs = 0;
  /** Whether the coach's specials are held for him now (the last marker this playback wrote). */
  private specialsHeld = false;
  private closeupUntil = 0;
  private readonly plans: PlanInput[];
  /** Tick last written to the resume record (calls, hide, the periodic write, Save & exit). */
  private lastSavedTick = 0;
  /** The sim the runner plays, so a replay can build the same one from the seed. */
  private readonly factory: SimFactory;
  private readonly simOpts: LiveOptions;
  /** Half-time (and a plan card) holds the match; a replay does not resume over one. */
  private holds = 0;
  /**
   * The sides running out for a half (runOn.ts), the match held on its kick-off tick (a card hold): staged with
   * nobody out yet, then run. `armed`: the break is playing out, and the second half's first tick stages it.
   */
  private runOn: { state: 'armed' } | { state: 'staged' | 'running'; half: 1 | 2; picture: RunOn; done: () => void } | null = null;
  /** They have run back on for the second half: its kick-off is not faded in as well. */
  private ranOn = false;
  /** The kick-off tick they ran out on. Until the match leaves it they are drawn where it has them, not on the way there from the break. */
  private ranOnTick = -1;
  /** How many of those holds are a card the match waits behind (the half-time plan card), not the player's own pause (#682). */
  private cardHolds = 0;
  /** The coach's own bound scrum waits here, independently of a pause sheet's hold. */
  private heldScrum: LiveSim['scrumOffer'] = null;
  /** off, waiting on the re-sim, or playing the snaps. */
  private replayGate: 'off' | 'loading' | 'playing' = 'off';
  /** Bumped to drop a re-sim that comes back after Skip or destroy. */
  private replayGen = 0;
  private replay: { snaps: Snapshot[]; index: number; acc: number } | null = null;
  /** The replay's own kick watch: the live one only goes forward (N15.3's note). */
  private readonly replayKicks = new KickWatch();
  private readonly highlights: HighlightCalls;
  /** Finish the dive before offering it. A replay can only show ticks already played. */
  private pendingSave: ReplayCall | null = null;
  private standsSeen = 0;
  /** The tackle count on the chip (holdTackle), null until the first frame. */
  private shownTackle: ShownTackle | null = null;

  constructor(
    private readonly scene: LivePlaybackScene & Phaser.Scene,
    private readonly opts: LivePlaybackOptions,
  ) {
    const { home, away } = opts;
    this.plans = opts.plans ?? [];
    this.controls = opts.controls ?? [];
    this.recorder = new MatchRecorder({ home: home.clubId, away: away.clubId }, home.mission ?? away.mission, { home, away });
    this.highlights = new HighlightCalls(opts.seed);
    this.commentator = new Commentator(opts.seed, { home: home.name, away: away.name }, { home, away }, { knockout: !!opts.knockout });
    // Exactly the sim runMatch would play: same sheets, seed, weather, injury rate, difficulty and calls.
    const simOpts: LiveOptions = { touchJudges: true, ...(opts.scuffles ? { scuffles:opts.scuffles } : {}), weather: opts.weather, calls: opts.calls, plans: this.plans, controls: this.controls, ...(opts.injuryRate !== undefined ? { injuryRate: opts.injuryRate } : {}), ...(opts.difficultyEdge ? { difficultyEdge: opts.difficultyEdge } : {}), ...(opts.aiCoach?.length ? { aiCoach: opts.aiCoach } : {}), ...(opts.aiRival ? { aiRival: opts.aiRival } : {}), ...(opts.breakRuleSides?.length ? { breakRuleSides: opts.breakRuleSides } : {}), ...(opts.goldenPoint ? { goldenPoint: true } : {}) };
    this.simOpts = simOpts;
    // The coach's specials wait for his call in a match he is watching (specials.md, rule 7): a marker in the
    // call list, so a resume, a replay, Skip and a Flag code all play them the same. A resumed match brings its own.
    const marked = opts.calls.some((c) => c.side === opts.coachSide && (c.call === 'specials-held' || c.call === 'specials-auto'));
    if (opts.coachSide && SPECIALS.on > 0 && !opts.resumeAt && !marked && opts.coachCallsOn?.() !== false) {
      opts.calls.unshift({ tick: 1, side: opts.coachSide, call: 'specials-held' });
    }
    this.specialsHeld = this.lastSpecialsMarker() === 'specials-held';
    this.factory = (seed) => opts.scenario?.create(seed, simOpts) ?? new LiveSim(home, away, seed, simOpts);
    // Over the kick's trail, under the pop-ups. Built before a resume steps the sim, which clears it.
    this.traits = new TraitLayer(scene, DEPTH_POPUP - 0.5);
    this.traits.setRoster(new TraitRoster({ home, away }));
    this.contest = new ContestLayer(scene, DEPTH_POPUP - 3, DEPTH_KICK_GROUND);
    this.setPlayInk = new SetPlayLayer(scene, (fx, fy) => scene.fieldToWorld(fx, fy));
    this.duelLayer = new DuelLayer(scene, DEPTH_POPUP - 3);
    this.speed = playbackSpeedOf(opts.speed);
    opts.voice?.setSpeed(this.speed);
    this.runner = new Runner(this.factory, opts.seed);
    this.runner.onStep = () => {
      opts.art?.onStep(this.runner);
      this.recorder.clock(this.sim.matchSeconds);
      // Compatible recovery loses at most one interval (liveMatchRecord.ts).
      // An engine update may restart the whole fixture; matchday explains it.
      this.maybePersist();
      // The commentator watches the ball land: a kick picked up off the ground is a scoop, not a catch.
      this.commentator.ball(this.runner.cur.ball, this.runner.cur.tick);
      if (!this.skipping) this.kicks.tick(this.runner.cur, this.view.kickPoint(this.runner.cur, this.runner.prev));
      // Every tick, so a break ends on its tackle however many ticks a frame steps.
      if (!this.skipping) this.keyMoments.phase(this.sim.phaseKind);
      this.finishHighlights();
      this.passVerdicts();
      if (this.runOn?.state === 'armed' && this.sim.phaseKind === 'restart' && this.half === 2) this.stageRunOn(2);
      this.checkScrum();
      if (!this.skipping && (this.scufflePrompt || this.waitingForCoach)) {
        this.runner.pause();
        this.persistProgress();
      }
      if (!this.skipping && this.restartKickPrompt) this.runner.pause();
      if (opts.controlsSide && !this.skipping && this.sim.inPossession === opts.controlsSide) {
        this.runner.setSpeed(Math.min(1, this.runner.speed));
        const key = this.sim.controlEngagement;
        if (key && key !== this.engaged) {
          this.engaged = key;
          this.runner.slowMo(CONTROLS_ENGAGE_MS, CONTROLS_ENGAGE_FACTOR);
        }
      }
    };
    this.runner.setSpeed(this.speed);
    // Rebuild from the same ticks as live play, then publish the current view once.
    const restored: TimedMatchEvents[] = [];
    if (opts.resumeAt) {
      this.skipping = true;
      this.runner.onEvents = (events) => this.onSimEvents(events, restored);
      while (!this.runner.finished && this.runner.tick < opts.resumeAt) {
        this.runner.step();
        this.tallyTackle();
      }
      opts.overlay?.caughtUp?.();
      this.skipping = false;
    }
    this.runner.onEvents = (events) => this.onSimEvents(events);
    // Kick-off and a resume already wrote this tick; the next write is one interval on.
    this.lastSavedTick = this.runner.tick;
    this.playWhenReady();
    this.checkScrum();
    this.view = opts.art?.view ?? new LiveView(scene);
    this.popups = new PopupLayer(scene, DEPTH_POPUP);
    this.wrestleBar = new WrestleBar(scene, DEPTH_POPUP);
    this.sprintLayer = new SprintLayer(scene, DEPTH_POPUP - 1);
    this.sprintLayer.setRoster(new TraitRoster({ home, away }));
    this.zone = new ZoneLayer(scene, DEPTH_ZONE, (fx, fy) => scene.fieldToWorld(fx, fy));
    this.kickLayer = new KickLayer(scene, { air: DEPTH_KICK_AIR, ground: DEPTH_KICK_GROUND }, () => scene.sideColors ?? { home: 0xffffff, away: 0xffffff });
    if (!opts.deferKickoffDraw || opts.resumeAt) this.drawOpeningFrame();
    const clock = this.runner.cur.clock;
    if (opts.resumeAt && clock) {
      this.showTackle();
      opts.overlay?.restore?.(restored, clock, this.calls);
      if (opts.fixture) bus.emit('match:resumed', { fixture: opts.fixture, events: this.recordedEvents, clock });
    }
  }

  drawOpeningFrame(): void {
    this.view.draw(this.runner.prev, this.runner.cur, this.heldScrum ? 1 : 0, 1, 0, this.runPicture);
  }

  // ── The run-out (docs/specs/match-intros.md) ──────────────────────────────
  /** Hold the match on this kick-off with nobody out yet, until `startRunOn`. */
  stageRunOn(half: 1 | 2): void {
    if (this.finishEmitted || this.awaitingSkip || this.skipping) { this.runOn = null; return; }
    if (this.runOn && this.runOn.state !== 'armed') return;
    this.runOn = { state: 'staged', half, picture: { ms: null, total: 1 }, done: () => {} };
    this.hold(true);
  }
  /** The half-time sheet is done with: stage the run-out when the second half's kick-off comes. */
  armRunOn(): boolean {
    if (this.runOn || this.sim.phaseKind !== 'half-time' || this.finishEmitted || this.awaitingSkip) return false;
    this.runOn = { state: 'armed' };
    return true;
  }
  /** The break has been seen: play what is left of it at once, up to the held kick-off. */
  hurryBreak(): void {
    if (this.runOn?.state !== 'armed') return;
    while (this.runOn?.state === 'armed' && this.sim.phaseKind === 'half-time' && !this.runner.finished) this.runner.step();
  }
  /** The held kick-off is waiting for them to run out. */
  get runOnStaged(): boolean { return this.runOn?.state === 'staged'; }
  /** They are waiting to run out, or on their way: no kick-off choice or plan chip yet. */
  get runningOn(): boolean { return this.runOn !== null && this.runOn.state !== 'armed'; }
  private get runPicture(): RunOn | null { return this.runOn && this.runOn.state !== 'armed' ? this.runOn.picture : null; }
  private get onSpots(): boolean { return this.runPicture !== null || this.runner.cur.tick === this.ranOnTick; }
  /** Out they come; `done` once the last man is on his spot and the match plays on. */
  startRunOn(done: () => void = () => {}): void {
    const run = this.runOn;
    if (run?.state !== 'staged') return;
    const still = reducedMotion();
    this.runOn = { ...run, state: 'running', picture: { ms: 0, total: runOnMs(run.half, this.speed, still), ...(still ? { still } : {}) }, done };
  }
  /** Straight to the kick-off: a tap, Skip, or the end of the run. */
  endRunOn(): void {
    const run = this.runOn;
    this.runOn = null;
    if (!run || run.state === 'armed') return;
    this.ranOn = run.half === 2;
    this.ranOnTick = this.runner.cur.tick;
    this.release(true);
    run.done();
  }

  /** Events already recorded, for UI readouts only. */
  get recordedEvents(): readonly import('../../sim/events').MatchEvent[] { return this.recorder.events; }

  get finished(): boolean {
    return this.finishEmitted;
  }

  private get sim(): LiveSim {
    return this.runner.current as LiveSim;
  }

  /** Labs: match controls (Leon, 30 Oct). The same list is read by seek and the worker. */
  control(kind: ControlKind, aim?: { x: number; y: number }): void {
    const side = this.opts.controlsSide;
    if (!side || !this.controlsAvailable || this.sim.inPossession !== side) return;
    this.controls.push({ tick: this.runner.tick + 1, side, kind, ...(aim ? { aim: roundedAim(aim) } : {}) });
    this.persistProgress();
  }
  get controlsAvailable(): boolean {
    return !this.finishEmitted && !this.awaitingSkip && !this.replay && this.holds === 0 && this.runner.playing;
  }
  get controlPicture(): Snapshot { return this.runner.cur; }
  get controlAttacking(): Side { return this.sim.inPossession; }
  get controlPhase(): string { return this.sim.phaseKind; }
  get controlTackle(): number { return this.sim.tackleCount; }
  get controlDirection(): 1 | -1 { return this.sim.controlDirection; }
  get scrumDecision(): LiveSim['scrumOffer'] { return this.heldScrum; }

  /** A saved tap belongs to this bound pack, including a tap for the very next tick. */
  private recordedScrumChoice(offer: NonNullable<LiveSim['scrumOffer']>): CallInput | undefined {
    return this.opts.calls.find(c => c.side === offer.side && c.tick > offer.tick && c.tick <= this.tick + 1
      && (c.call === 'scrum-delegate' || c.call === 'set-play'));
  }

  private unansweredScrum(): LiveSim['scrumOffer'] {
    if (!this.opts.coachSide) return null;
    const offer = this.sim.scrumOffer;
    return offer?.side === this.opts.coachSide && this.opts.coachCallsOn?.() !== false && !this.recordedScrumChoice(offer) ? offer : null;
  }

  private checkScrum(): void {
    if (this.skipping || this.heldScrum) return;
    const offer = this.unansweredScrum();
    if (!offer) return;
    this.heldScrum = offer;
    this.hold();
    if (this.lastSavedTick !== this.tick) this.persistProgress();
  }

  private releaseScrum(): void {
    if (!this.heldScrum) return;
    this.heldScrum = null;
    this.release();
  }

  /** The halfback makes the ordinary automatic choice. The marker restores that decision on resume. */
  leaveScrumToHalfback(): boolean {
    if (!this.heldScrum) return false;
    this.opts.calls.push({ tick: this.tick + 1, side: this.heldScrum.side, call: 'scrum-delegate' });
    this.releaseScrum();
    this.persistProgress();
    return true;
  }
  /** Fast-forward with the recorder still connected. Never writes an intent. */
  skipSet(): void {
    const side = this.opts.controlsSide;
    if (!side || !this.controlsAvailable) return;
    const attacking = this.sim.inPossession === side;
    const lastAlready = this.sim.tackleCount >= SET_TACKLES - 1;
    const half = this.runner.cur.clock?.half;
    const start = this.runner.tick;
    this.keyMoments.clear();
    this.opts.voice?.stop();
    this.skipping = true;
    try {
      do {
        this.runner.step();
        if (this.waitingForCoach || this.scufflePrompt || this.restartKickPrompt || this.sim.phaseKind === 'half-time' || this.runner.cur.clock?.half !== half || this.unansweredScrum()) break;
        if (attacking) {
          if (this.sim.inPossession !== side || (!lastAlready && this.sim.tackleCount >= SET_TACKLES - 1) || this.sim.tickEvents.some((e) => e.kind === 'try' || e.kind === 'set-start')) break;
        } else if (this.sim.inPossession === side && (this.sim.phaseKind === 'play' || this.sim.phaseKind === 'ruck' || this.sim.tickEvents.some((e) => e.kind === 'set-start'))) break;
      } while (!this.runner.finished && this.runner.tick - start < CONTROLS_SKIP_MAX_TICKS);
    } finally { this.skipping = false; this.playWhenReady(); }
    this.checkScrum();
    this.view.draw(this.runner.prev, this.runner.cur, 1, 0.001);
    const ball = this.runner.cur.ball;
    const f = toFieldPt(ball);
    const at = this.scene.fieldToWorld(f.fx, f.fy);
    this.scene.cameras.main.centerOn(at.x, at.y);
    this.showClock();
    this.persistProgress();
    if (this.runner.finished) this.finish();
  }

  /** The coach's side's last specials marker in the call list, or null. */
  private lastSpecialsMarker(): 'specials-held' | 'specials-auto' | null {
    for (let i = this.opts.calls.length - 1; i >= 0; i--) {
      const c = this.opts.calls[i]!;
      if (c.side === this.opts.coachSide && (c.call === 'specials-held' || c.call === 'specials-auto')) return c.call;
    }
    return null;
  }

  /** From the next tick the coach's specials wait for him (`held`) or the rule calls them (Skip, calls switched off). */
  private markSpecials(held: boolean): void {
    const side = this.opts.coachSide;
    if (!side || held === this.specialsHeld || SPECIALS.on <= 0) return;
    this.specialsHeld = held;
    this.opts.calls.push({ tick: this.runner.tick + 1, side, call: held ? 'specials-held' : 'specials-auto' });
  }

  /** `side`'s specials as the tray shows them (specials.md): the man, the move, and why not now. A tap this tick shows as called. */
  specialsOf(side: Side): SpecialTile[] {
    const queued = this.opts.calls.find((c) => c.tick > this.runner.tick && c.side === side && c.call === 'special');
    return this.sim.specialsOf(side).map((t) => (queued && queued.slot === t.slot && queued.special === t.id ? { ...t, why: 'called', pending: true } : queued ? { ...t, why: t.why ?? 'called' } : t));
  }

  /** The coach calls `id` for the man in `slot`: it takes effect on the next tick and waits for the play-the-ball. Returns why not, or null. */
  callSpecial(side: Side, id: SpecialId, slot: number): string | null {
    if (this.finishEmitted || this.awaitingSkip) return 'full time';
    if (this.opts.calls.some((c) => c.tick > this.runner.tick && c.side === side && c.call === 'special')) return 'called';
    const why = this.sim.specialRefusalFor(side, id, slot);
    if (why) return why;
    this.opts.calls.push({ tick: this.runner.tick + 1, side, call: 'special', special: id, slot });
    this.persistProgress();
    if (this.opts.fixture && side === this.opts.coachSide) bus.emit('match:coach-called', { fixture: this.opts.fixture });
    return null;
  }

  /** Why `side`'s coach can't make `call` now, or null (#73). A set play (#326) names the play. */
  callRefusal(side: Side, call: CoachCall, play?: PlayId): string | null {
    if (this.finishEmitted || this.awaitingSkip) return 'full time';
    // A set play tapped (#326), and the sim takes it on the next tick: one a set.
    if (call === 'set-play' && this.queuedCall(side, 'set-play')) return 'one play a set';
    if (call === 'set-play') {
      const offer = this.sim.scrumOffer;
      if (offer?.side === side && this.recordedScrumChoice(offer)?.call === 'scrum-delegate') return 'left to halfback';
      return this.sim.callRefusal(side, call, play);
    }
    // Fresh legs (#367) tapped, and the sim takes it on the next tick: not twice.
    if (callIsBench(call) && this.queuedCall(side, call)) return 'used this half';
    // A penalty call (#396) tapped: one a penalty, whichever.
    if (callIsPenalty(call) && (this.queuedCall(side, 'take-two') || this.queuedCall(side, 'tap-go'))) return 'one call a penalty';
    return this.sim.callRefusal(side, call);
  }

  /** `side`'s set plays (#326): its sheet's three as the sim runs them, none for a club with no playbook. */
  playsOf(side: Side): readonly PlayId[] {
    return this.sim.playsOf(side);
  }

  /** The play `side`'s coach has called that is still to run (#326): tapped this tick, or waiting in the sim for the play-the-ball. */
  pendingPlay(side: Side): PlayId | null {
    const queued = this.opts.calls.find((c) => c.tick > this.runner.tick && c.side === side && c.call === 'set-play');
    return queued?.play ?? this.sim.pendingPlayOf(side);
  }

  /** `side`'s worst man against `play`'s footy IQ needs (#326, the tray's caption). */
  playFit(side: Side, play: PlayId): PlayFit {
    return this.sim.playFitOf(side, play);
  }

  /** Fresh legs (#367) called and its swap still to come: tapped this tick, or waiting in the sim. */
  freshLegsPending(side: Side): boolean {
    return this.queuedCall(side, 'fresh-legs') || this.sim.freshLegsPending(side);
  }

  /** A call made for a tick the sim hasn't reached yet. */
  private queuedCall(side: Side, call: CoachCall): boolean {
    return this.opts.calls.some((c) => c.tick > this.runner.tick && c.side === side && c.call === call);
  }

  /** The coach makes a call: it takes effect on the next tick. Returns why not, or null. */
  call(side: Side, call: CoachCall, play?: PlayId): string | null {
    const why = this.callRefusal(side, call, play);
    if (why) return why;
    this.opts.calls.push({ tick: this.runner.tick + 1, side, call, ...(call === 'set-play' && play ? { play } : {}) });
    if (call === 'set-play' && this.heldScrum?.side === side) this.releaseScrum();
    this.persistProgress();
    if (this.opts.fixture && side === this.opts.coachSide) bus.emit('match:coach-called', { fixture: this.opts.fixture });
    return null;
  }

  private get waitingForCoach(): boolean {
    return this.opts.scenario?.waiting(this.sim) ?? false;
  }

  get scufflePrompt(): Scuffle | null {
    const offer = this.sim.pendingScuffle;
    const log = this.opts.scuffles;
    return log && offer && log.decision?.tick !== offer.tick && !this.awaitingSkip ? offer : null;
  }

  /** The presentation holds the match until the coach dismisses the whistle. */
  recordScuffle(winner: ScuffleWinner): boolean {
    const prompt = this.scufflePrompt;
    const log = this.opts.scuffles;
    if (!prompt || !log) return false;
    log.decision = { tick:prompt.tick, winner };
    if (this.persistProgress()) return true;
    delete log.decision;
    return false;
  }

  get restartKickPrompt(): 'kickoff' | 'drop-out' | null {
    const side = this.opts.restartSide;
    if (!side || this.finishEmitted || this.awaitingSkip || this.runningOn) return null;
    const restart = this.sim.restartKickOf(side);
    if (!restart || this.queuedCall(side, 'kickoff-short') || this.queuedCall(side, 'kickoff-long')) return null;
    return restart;
  }

  chooseRestartKick(call: KickoffCall, lane: RestartLane): boolean {
    const side = this.opts.restartSide;
    if (!side || !this.restartKickPrompt || this.sim.callRefusal(side, call, undefined, lane)) return false;
    this.opts.calls.push({ tick: this.runner.tick + 1, side, call, restartLane: lane });
    this.persistProgress();
    this.playWhenReady();
    return true;
  }

  /** Why the coach can't change the plan now (N11: only at the breaks), or null. */
  planRefusal(): string | null {
    return this.finishEmitted || this.awaitingSkip ? 'full time' : this.sim.planRefusal();
  }

  /** The coach changes the plan: recorded for the next tick, in force from the restart (N11). Returns why not, or null. */
  setTactics(side: Side, tactics: TeamTactics): string | null {
    const why = this.planRefusal();
    if (why) return why;
    this.plans.push({ tick: this.runner.tick + 1, side, tactics: { ...tactics } });
    this.persistProgress();
    return null;
  }

  /** The plan a side plays from the restart: a change waiting for it (this tick's or the next), else the one in force. */
  planFor(side: Side): TeamTactics {
    const waiting = [...this.plans].reverse().find((p) => p.side === side && p.tick > this.runner.tick);
    return waiting ? waiting.tactics : this.sim.planFor(side);
  }

  /** The break the match is at: the half-time (or golden point) break, a score or kick-off ('try'), or neither (N11's half-time card and Plan chip). */
  get breakKind(): 'half-time' | 'try' | null {
    if (this.finishEmitted || this.awaitingSkip || this.runningOn) return null;
    const k = this.sim.phaseKind;
    if (k === 'half-time') return 'half-time';
    return this.sim.planRefusal() === null ? 'try' : null;
  }

  /** The half being played (1, 2, then golden point). */
  get half(): number {
    return this.runner.cur.clock?.half ?? 1;
  }

  /** The score, and each side's legs on the field (0..1, BAK-208 §8): the half-time card's numbers. */
  get score(): Record<Side, number> {
    return this.runner.cur.score ?? { home: 0, away: 0 };
  }
  legs(side: Side): number {
    const on = this.runner.cur.players.filter((p) => p.side === side && p.legs !== undefined);
    return on.length ? on.reduce((a, p) => a + p.legs!, 0) / on.length : 1;
  }
  /** Calls made and paid off (#73), for the card. */
  get calls(): { made: Readonly<Record<Side, number>>; paid: Readonly<Record<Side, number>> } {
    return { made: this.sim.callsMade, paid: this.sim.callsPaid };
  }

  /**
   * Hold the match (the half-time card is up, the coach is changing the plan), and let it go on.
   * `card`: the hold is a card the match waits behind, so the walk-off plays on under it; any other
   * hold (the pause sheet, Settings, a control hint) is the player's pause, and freezes the picture
   * (#682). `release` takes the same kind back.
   */
  hold(card = false): void {
    this.holds++;
    if (card) this.cardHolds++;
    else this.opts.voice?.stop();
    this.runner.pause();
  }
  release(card = false): void {
    this.holds = Math.max(0, this.holds - 1);
    if (card) this.cardHolds = Math.max(0, this.cardHolds - 1);
    this.playWhenReady();
  }

  private playWhenReady(): void {
    if (this.holds === 0 && this.replayGate === 'off' && !this.runner.finished && !this.finishEmitted && !this.awaitingSkip && !this.waitingForCoach && !this.scufflePrompt && !this.restartKickPrompt) {
      this.runner.play();
    }
  }

  /** Who has the ball in the picture on screen, the replay's while one plays (the coach tray shows attack or defence calls, #348). */
  get inPossession(): Side {
    return shownPossession(this.replay ? this.replay.snaps[this.replay.index]! : this.runner.cur, this.sim.inPossession);
  }

  /** The tick the match is at (for the resume record). */
  get tick(): number {
    return this.runner.tick;
  }

  /**
   * Keep the resume record up to date (the app is going to the background, or Save & exit).
   * False when the write did not land.
   */
  saveProgress(): boolean {
    return this.persistProgress();
  }

  /**
   * Save & exit can park the match. Not while Skip is waiting on the Worker:
   * that result still lands as full time, and parking as well would finish the
   * week out from under the club.
   */
  canPark(): boolean {
    return !this.finishEmitted && !this.awaitingSkip;
  }

  /** Write the record now and start the interval again from this tick. False when the write did not land. */
  private persistProgress(): boolean {
    if (this.finishEmitted) return false;
    const wrote = this.opts.onProgress?.(this.opts.calls, this.runner.tick, this.plans, this.controls, this.speed) ?? true;
    if (!wrote) return false;
    this.lastSavedTick = this.runner.tick;
    return true;
  }

  /**
   * While the match is actually playing (not the silent catch-up, not Skip's
   * tight loop), write the record once a save interval. A frame that steps
   * several ticks still writes on the tick that falls due.
   */
  private maybePersist(): void {
    if (this.finishEmitted || this.skipping || this.awaitingSkip) return;
    if (!liveMatchSaveDue(this.runner.tick, this.lastSavedTick)) return;
    // A failed write backs off a whole interval, so a full disk is not hit every tick.
    if (!this.persistProgress()) this.lastSavedTick = this.runner.tick;
  }

  getSpeed(): PlaybackSpeed {
    return this.speed;
  }

  /** A speed button: the chosen speed, and the key moment it was tapped in is over (#366). */
  setSpeed(speed: PlaybackSpeed): void {
    this.keyMoments.waive(this.runner.cur.clock, NINES.halfMinutes);
    this.keySpeed = null;
    this.speed = speed;
    this.opts.voice?.setSpeed(speed);
    this.runner.setSpeed(speed * this.pace);
  }

  /** The speed the runner is playing at now: the chosen one, its dead-time pace and any key moment's cap. */
  get runSpeed(): number {
    return this.runner.speed;
  }

  /** A key moment is slowing the match to this speed now (the speed row shows it, #366), or null. */
  get slowedTo(): number | null {
    const cap = this.keyCap();
    return cap !== null && cap < this.speed * playbackPace(this.sim.phaseKind, this.speed) ? cap : null;
  }

  /** The tray owns one presentation hold, independent of cards and other pauses (#1631). */
  private callsOpen = false;
  setCallsOpen(open: boolean): void {
    if (open === this.callsOpen) return;
    this.callsOpen = open;
    if (open) this.hold();
    else this.release();
  }

  /** The key moment or special's cap, when the match is playing on screen. */
  private keyCap(): number | null {
    if (this.skipping || this.awaitingSkip || this.finishEmitted) return null;
    if (this.specialHoldMs > 0) return KEY_MOMENT_SPEED;
    if (!this.opts.keyMoments?.()) return null;
    return this.keyMoments.cap(this.runner.cur.clock, NINES.halfMinutes);
  }

  /** Ease the runner between the chosen speed and twice that, from the phase on screen, and down to a key moment's cap (#366). */
  private applyPace(deltaMs: number): void {
    this.pace = blendPace(this.pace, playbackPace(this.sim.phaseKind, this.speed), deltaMs);
    const free = this.speed * this.pace;
    const cap = this.keyCap();
    if (cap !== null || this.keySpeed !== null) {
      // Eased from the speed on screen to the cap, never above the speed it would play at anyway; then back up to it.
      const held = Math.min(this.keySpeed ?? free, free);
      const to = cap === null ? free : Math.min(cap, free);
      this.keySpeed = blendPace(held, to, deltaMs, to < held ? KEY_CAP_IN_MS : KEY_CAP_OUT_MS);
      if (cap === null && this.keySpeed > free * 0.99) this.keySpeed = null;
    }
    const attacking = this.opts.controlsSide && this.sim.inPossession === this.opts.controlsSide;
    this.runner.setSpeed((attacking ? Math.min(1, this.keySpeed ?? free) : this.keySpeed ?? free) * this.tryStretch(cap));
  }

  /** At ×1 the scorer's reaction is given time to be read (#1568). Not at a faster speed, nor with key moments off or waived. */
  private tryStretch(cap: number | null): number {
    if (this.speed !== 1 || cap !== KEY_MOMENT_SPEED) return 1;
    const shot = tryShot(this.runner.cur);
    return shot ? shotPace(shot.age) : 1;
  }

  /** The celebration can be played past now: a try on screen, long enough to tap at, with nothing else holding the match. */
  get canPlayOn(): boolean {
    return this.controlsAvailable && this.replayGate === 'off' && this.runner.speed <= SHOT_MAX_SPEED + 0.01 && tryShot(this.runner.cur) !== null;
  }

  /** "Play on" (#1568): straight to the conversion. Every tick between is still played and its events still go out. */
  playOn(): void {
    if (!this.canPlayOn) return;
    while (this.sim.phaseKind === 'try' && this.holds === 0 && !this.runner.finished) this.runner.step();
    this.runner.endBeat();
    if (this.closeupUntil) {
      this.closeupUntil = 0;
      this.opts.closeUpDone();
    }
    this.playWhenReady();
  }

  /** The calls judged since the last tick go to the screen; a skipped or resumed stretch shows none. */
  private passVerdicts(): void {
    const vs = this.sim.verdicts;
    if (this.skipping) {
      this.verdictsSeen = vs.length;
      return;
    }
    while (this.verdictsSeen < vs.length) {
      const v = vs[this.verdictsSeen++]!;
      this.opts.onCallResult?.(v);
      // The player's own call paying off: a pop-up over the man who made it count, and the rising tone (#639).
      if (v.paid && v.side === this.opts.coachSide) {
        const who = this.lastActor[v.side];
        if (who !== undefined) this.popups.show(callPaidPopup(callResultText(v)), v.side, who);
        bus.emit('match:call-paid', { call: v.call, ...(this.opts.fixture ? { fixture: this.opts.fixture } : {}) });
      }
    }
  }

  /** The slot each side's latest named event was about: who a call that pays off is shouted over (#639). */
  private readonly lastActor: Partial<Record<Side, number>> = {};

  /** A bust, break or try off the play the coach called (#825): slow a bust, ask for the zoom, swell the crowd. */
  private playPayoff(how: PlayHit): void {
    if (how === 'bust' && !reducedMotion()) this.runner.slowMo(480, 0.45, 80);
    this.opts.onPlayPayoff?.(how);
    const at = toFieldPt(this.runner.cur.ball);
    bus.emit('match:play-hit', { how, x: at.fx, y: at.fy });
  }

  /** The play broke down (#825): a quiet read, no zoom and no swell. */
  private playMissed(): void {
    const at = toFieldPt(this.runner.cur.ball);
    bus.emit('match:play-hit', { how: 'miss', x: at.fx, y: at.fy });
  }

  /**
   * Play the rest of the match at once: every event still reaches the overlay (the
   * full-time score), no pop-ups. With somewhere else to play, the match goes there
   * from its record and the screen holds on "Skipping…" until the result is back;
   * if both the worker and its local attempt fail, keep watching from this tick.
   */
  skip(onFailure?: () => void): void {
    if (this.finishEmitted || this.awaitingSkip) return;
    // A skipped stretch: the rule calls the coach's specials from here (specials.md, rule 7).
    this.markSpecials(false);
    this.specialHoldMs = 0;
    this.endRunOn();
    this.releaseScrum();
    this.abortReplay();
    this.opts.voice?.stop();
    this.keyMoments.clear();
    // A kill while Skip is away resumes here, not from the previous interval.
    this.persistProgress();
    const elsewhere = this.opts.skipElsewhere;
    if (!elsewhere) {
      this.skipHere();
      return;
    }
    this.awaitingSkip = true;
    this.skipping = true;
    this.kicks.clear();
    this.runner.pause();
    void elsewhere({ home: this.opts.home, away: this.opts.away, opts: this.runOptions() })
      .then((result) => {
        if (this.awaitingSkip) this.finishFrom(result);
      })
      .catch((err: unknown) => {
        // Only a failed computation can resume at the saved tick. Once full
        // time is published, playing those events again would duplicate them.
        if (this.finishEmitted) {
          console.error('a full-time observer failed after Skip', err);
          return;
        }
        if (!this.awaitingSkip) return;
        console.error('could not skip the rest of the match', err);
        this.awaitingSkip = false;
        this.skipping = false;
        this.playWhenReady();
        onFailure?.();
      });
  }

  /** The match's record as runMatch options: the same sheets, seed, weather, injury rate, difficulty, calls and plan changes (N11). */
  private runOptions(): RunMatchOptions {
    const o = this.opts;
    return {
      seed: o.seed,
      weather: o.weather,
      includeFinalClock: true,
      includeWhatWon: true,
      calls: [...o.calls],
      ...(o.scuffles ? { scuffles:structuredClone(o.scuffles) } : {}),
      ...(this.controls.length ? { controls: [...this.controls] } : {}),
      ...(this.plans.length ? { plans: this.plans.map((p) => ({ ...p, tactics: { ...p.tactics } })) } : {}),
      ...(o.injuryRate !== undefined ? { injuryRate: o.injuryRate } : {}),
      ...(o.difficultyEdge ? { difficultyEdge: o.difficultyEdge } : {}),
      ...(o.aiCoach?.length ? { aiCoach: o.aiCoach } : {}),
      ...(o.aiRival ? { aiRival: o.aiRival } : {}),
      ...(o.breakRuleSides?.length ? { breakRuleSides: o.breakRuleSides } : {}),
      ...(o.goldenPoint ? { goldenPoint: true } : {}),
    };
  }

  /**
   * Finish from the result played elsewhere: the events still to come reach the
   * overlay (the score, the full-time whistle) in order, the call tallies are set,
   * and the result goes out with 'match:finished'.
   */
  private finishFrom({ finalClock, whatWon, ...result }: MatchRunReply): void {
    if (this.finishEmitted) return;
    // The score is final. A failed display observer must not rewind to the
    // parked tick and deliver part of this event stream a second time.
    const current = () => this.awaitingSkip;
    for (const ev of result.events.slice(this.recorder.events.length)) {
      if (!current()) return;
      bus.emitSettled('match:event', ev, current);
    }
    if (!current()) return;
    try {
      if (result.calls) {
        const [mh, ma] = result.calls.made;
        const [ph, pa] = result.calls.paid;
        this.opts.overlay?.setCalls?.({ home: mh, away: ma }, { home: ph, away: pa });
      }
      if (finalClock) this.showClockFrom(finalClock);
      // Older replies kept the parked clock for a golden-point winner.
      else if (!result.events.some((e) => e.kind === 'full-time' && e.detail === 'golden-point')) {
        this.opts.overlay?.setClock(2 * NINES.halfMinutes * 60, 2);
      }
    } catch (error) {
      console.error('could not update the full-time overlay after Skip', error);
    }
    if (!current()) return;
    this.awaitingSkip = false;
    this.skipping = false;
    this.finishEmitted = true;
    this.whistle = whistlePicture(this.runner.cur, { home: result.homeScore, away: result.awayScore });
    if (this.opts.fixture) bus.emit('match:finished', { fixture: this.opts.fixture, result, skipped: true, ...(whatWon ? { whatWon } : {}) });
  }

  /** Skip on the main thread: step the sim to full time. */
  private skipHere(): void {
    if (this.finishEmitted) return;
    this.skipping = true;
    while (!this.runner.finished) this.runner.step();
    this.skipping = false;
    this.view.draw(this.runner.prev, this.runner.cur, 1, 0.001);
    this.showClock();
    this.finish(true);
  }

  /** Step the sim by real time and place the sprites (before the camera follows the ball). */
  update(deltaMs: number): void {
    this.now += deltaMs;
    if (this.replay) {
      // Replays advance on their own clock while the live runner is paused.
      if (!this.callsOpen) this.stepReplay(deltaMs);
      return;
    }
    const r = this.runner;
    if (this.heldScrum && this.opts.coachCallsOn?.() === false) this.leaveScrumToHalfback();
    // Calls switched off mid-match hand the coach's specials to the rule; switched back on, they wait for him again.
    if (this.opts.coachSide && !this.awaitingSkip && !this.finishEmitted) this.markSpecials(this.opts.coachCallsOn?.() !== false);
    if (this.specialHoldMs > 0) this.specialHoldMs = Math.max(0, this.specialHoldMs - deltaMs);
    this.applyPace(deltaMs);
    r.update(deltaMs);
    // On its own clock, but stood still by the player's own pause, as the walk-off is.
    if (this.runOn?.state === 'running' && this.cardHolds === this.holds) {
      const picture = this.runOn.picture;
      picture.ms = (picture.ms ?? 0) + deltaMs;
      if (picture.ms >= picture.total) this.endRunOn();
    }
    this.opts.voice?.flush();
    // The walk-off and the huddle play on behind the half-time card and after the full-time whistle (#675),
    // but not under the player's own pause: the sim is stood still then, and the picture with it (#682).
    const behindCard = !r.playing && this.cardHolds > 0 && this.cardHolds === this.holds;
    const cur = this.whistle ?? r.cur;
    const run = this.runPicture ?? (this.ranOn && breakKind(cur) === 'walk-on' ? RUN_DONE : null);
    this.view.draw(this.whistle ?? r.prev, cur, this.heldScrum || this.whistle || this.onSpots ? 1 : r.alpha, r.playing ? r.speed : 0.001, this.breakClock.advance(cur, deltaMs, this.finishEmitted ? this.whistleSpeed : r.speed, behindCard || r.finished || cur === this.whistle), run);
    this.showClock();
    if (this.closeupUntil && this.now > this.closeupUntil) {
      this.closeupUntil = 0;
      this.opts.closeUpDone();
    }
    this.opts.overlay?.setPlayOn?.(this.canPlayOn ? this.playOnTap : null);
    if (r.finished) this.finish();
  }

  private readonly playOnTap = (): void => this.playOn();

  /** The overlay's clock off a snapshot: match seconds and the half. */
  private showClockFrom(c: MatchClock | undefined): void {
    // Golden point (N9.4) counts its own clock.
    if (c) this.opts.overlay?.setClock(c.half > 2 ? c.seconds : (c.half - 1) * NINES.halfMinutes * 60 + c.seconds, c.half === 1 ? 1 : c.half === 2 ? 2 : 'gp');
  }

  /** The sim's own count and possession, Labs or not: held through kicks in the air and dead time. */
  private tallyTackle(): void {
    this.shownTackle = holdTackle(this.shownTackle, this.controlPhase, this.controlAttacking, this.controlTackle, !!this.runner.cur.ball.holder);
  }

  private showTackle(): void {
    const shown = this.shownTackle;
    if (!shown) return;
    const picture = this.runner.cur;
    const shot = this.controlPhase === 'conversion' ? picture.conversion ? 'Conversion' : 'Penalty goal' : undefined;
    this.opts.overlay?.setTackle?.(this.finished || this.replay ? null : shown.count, shown.side,
      this.controlPhase === 'scrum', finishCall(picture, shown.side), shot);
  }

  /** The overlay's clock off the sim's: match seconds and the half. */
  private showClock(): void {
    this.tallyTackle();
    this.showTackle();
    this.showClockFrom(this.runner.cur.clock);
  }

  /** Pop-ups, the wrestle bar and sprint streaks, once the camera has moved this frame. */
  late(deltaMs: number): void {
    const cam = this.scene.cameras.main;
    // Screen-sized layers take the zoom in CSS terms; the canvas renders at the screen's density (#627).
    const zoom = cssZoom(cam);
    const ground = this.groundMarks.frame(this.scene, this.view.largePlayers);
    const feet = (side: Side, slot: number): { x: number; y: number } | null => {
      const a = this.scene.players[side][slot];
      return a ? { x: a.sprite.x, y: a.sprite.y } : null;
    };
    if (this.popups.active) {
      const frame = this.scene.popupFrame?.();
      const v = cam.worldView;
      const view = frame?.view ?? { left: v.x, top: v.y, width: v.width, height: v.height };
      // Keep the match controls clear. The standalone lab has no bottom tray.
      const bottom = Math.min(FRAME_MARGIN.bottom / zoom, view.height / 4);
      this.popups.update(deltaMs, zoom, feet, { ...view, height: view.height - bottom },
        this.view.largePlayers, frame?.obstacles);
    }
    this.zone.update(deltaMs);
    const kick = this.replay ? this.replayKicks.kick : this.kicks.kick;
    this.kickLayer.update(kick, deltaMs, zoom, (fx, fy) => this.scene.fieldToWorld(fx, fy), (side, slot) => {
      const actor = this.scene.players[side][slot];
      return actor ? { x: actor.sprite.x, y: actor.groundY ?? actor.sprite.y } : null;
    }, this.view.kickTip, this.view.largePlayers);
    this.traits.update(deltaMs, zoom, (fx, fy) => this.scene.fieldToWorld(fx, fy), feet, this.replay ? 1 : this.runner.speed, ground);
    this.contest.update(deltaMs, zoom, (fx, fy) => this.scene.fieldToWorld(fx, fy), feet);
    // The picture on screen is the replay's tick, not the live match still paused underneath.
    const shown = this.replay ? this.replay.snaps[this.replay.index]! : this.whistle ?? this.runner.cur;
    this.setPlayInk.update(shown, zoom, (side, slot) => {
      const a = this.scene.players[side][slot];
      return a ? { x: a.sprite.x, y: a.groundY ?? a.sprite.y } : null;
    });
    if (this.replay) this.duelLayer.clear();
    else this.duelLayer.update(deltaMs, zoom, shown, (side, slot) => {
      const actor = this.scene.players[side][slot];
      return actor ? { x: actor.sprite.x, y: actor.groundY ?? actor.sprite.y } : null;
    });
    this.wrestleBar.update(shown.wrestle, zoom, (w) => feet(w.side, w.slot));
    // Nobody is on his spot while they run out: no legs or streaks where he will be.
    this.sprintLayer.update(this.runPicture ? { ...shown, players: [] } : shown, zoom, (side, slot) => {
      const a = this.scene.players[side][slot];
      return a ? { x: a.sprite.x, y: a.sprite.y, faceLeft: a.sprite.flipX } : null;
    }, ground);
  }

  destroy(): void {
    this.awaitingSkip = false;
    this.opts.voice?.destroy();
    this.abortReplay();
    this.runner.onEvents = null;
    this.popups.destroy();
    this.wrestleBar.destroy();
    this.sprintLayer.destroy();
    this.groundMarks.destroy();
    this.zone.destroy();
    this.kickLayer.destroy();
    this.traits.destroy();
    this.contest.destroy();
    this.setPlayInk.destroy();
    this.duelLayer.destroy();
  }

  /**
   * The framing a kick asks of the camera (N15.3): where it comes down, the kicker and
   * the top of its flight, at the widest whole-number zoom from `base` they need, while
   * it is up and for a moment after it comes down; null otherwise (the camera follows
   * the ball again).
   */
  kickFraming(view: { width: number; height: number }, base: number): Frame | null {
    if (this.replay) return null;
    const k = this.kicks.kick;
    if (!k || !this.kickLayer.active || !framingHeld(this.kickLayer.msSinceDown)) return null;
    return kickFrame(kickPoints(k, (fx, fy) => this.scene.fieldToWorld(fx, fy)), view, base);
  }

  /** The camera on the reactions at full time (#1728), or null before it. The men stand still for them, so it is worked out once for a screen. */
  whistleFraming(view: { width: number; height: number }, zoom: number): Frame | null {
    if (!this.finishEmitted || this.replay) return null;
    if (this.whistleShot?.view.width === view.width && this.whistleShot.view.height === view.height) return this.whistleShot.frame;
    const world = (p: { x: number; y: number }) => { const f = toFieldPt(p); return this.scene.fieldToWorld(f.fx, f.fy); };
    this.whistleShot = { view: { ...view }, frame: whistleFrame(this.whistle ?? this.runner.cur, world, view, zoom, screenDensity()) };
    return this.whistleShot.frame;
  }

  /** The try scorer the camera closes in on now (#1568), or null: not in a replay, once Skip or full time has the match, or under reduced motion. */
  get celebration(): TryShot | null {
    if (this.replay || this.awaitingSkip || this.finishEmitted || reducedMotion()) return null;
    const shot = tryShot(this.runner.cur);
    return shotHeld(shot, this.runner.speed) ? shot : null;
  }

  /**
   * The replay's wider framing, centred on the ball it is showing (N15.5).
   * Null while the live match is on screen. The live kick watch is not rewound.
   */
  replayFraming(): Frame | null {
    const replay = this.replay;
    if (!replay) return null;
    const cur = replay.snaps[replay.index];
    const prev = replay.snaps[Math.max(0, replay.index - 1)];
    if (!cur || !prev) return null;
    const a = replay.index === 0 ? 0 : Math.min(0.999, replay.acc / TICK_MS);
    // Stay on the wrap when the restart has already been awarded ten metres back.
    const ball = heldUpCarrier(cur) ?? cur.ball;
    const f = toFieldPt({ x: prev.ball.x + (ball.x - prev.ball.x) * a, y: prev.ball.y + (ball.y - prev.ball.y) * a });
    const w = this.scene.fieldToWorld(f.fx, f.fy);
    return replayFrame(w);
  }

  private onSimEvents(events: readonly SimEvent[], restoring?: TimedMatchEvents[]): void {
    const cur = this.runner.cur;
    this.duels.sync(this.runner.history);
    for (const sim of events) {
      if (sim.kind === 'offload-caught') continue; // Receipt only, never a second offload animation.
      // A line break the view calls half (#638) reads and plays as a plain line; the recorded events below are the sim's own.
      const e = shownBreak(sim, cur);
      const duel = this.duels.result(sim);
      if (e.side !== undefined && e.slot !== undefined && e.kind !== 'call-paid' && e.kind !== 'coach-call' && e.kind !== 'goal-line-stand') this.lastActor[e.side] = e.slot;
      // The whoosh and the crowd (audio); a skipped or resumed stretch is not heard.
      if (!this.skipping && e.kind === 'line-break' && e.detail !== HALF_BREAK) bus.emit('match:clean-break', { tick: e.tick });
      if (!this.skipping && kickCaught(sim, cur)) bus.emit('match:kick-caught', { tick: e.tick });
      // A kick struck or brought down (N15.3); a skipped or resumed stretch shows none.
      if (this.skipping) {
        if (!restoring) {
          this.kicks.clear();
          this.traits.clear();
          this.contest.clear();
          this.duelLayer.clear();
        }
        this.traits.tally(e, cur); // a Workhorse's set is still counted
      } else {
        this.duelLayer.note(duel);
        this.kicks.event(e, cur);
        // At ×4 and ×8 a one-second move is gone before it can be read. Ease the match; the mark also holds longer.
        const cue = this.traits.note(e, cur);
        if (cue && !cue.ordinary && this.runner.speed >= TRAIT_FAST_FROM) this.runner.slowMo(TRAIT_SLOW_MS, TRAIT_SLOW_FACTOR);
        // A cue that earns a beat its own event lacks (Last Line's held frame): note() asks for one only when the moment has none.
        if (cue?.tier && playImpact(cue.tier, { runner: this.runner, camera: this.scene.cameras.main })) this.closeupUntil = this.now + CLOSEUP_MS;
        this.contest.note(e, cur);
        if (this.opts.keyMoments?.()) this.keyMoments.note(e);
        // A special fired: the player's card, whoever called it, and the match eased to ×1 while it is up.
        const special = !restoring ? specialFired(e) : null;
        if (special && e.side !== undefined && e.slot !== undefined && SPECIALS.on > 0) {
          this.specialHoldMs = SPECIAL_CARD_MS;
          const who = cur.players.find((q) => q.side === e.side && q.slot === e.slot)?.who;
          this.opts.onSpecial?.({ side: e.side, slot: e.slot, name: e.player ?? '', ...(who ? { who } : {}), id: special.id, byCoach: special.byCoach, tick: e.tick });
        }
      }
      // Rebuild the commentator's match memory through a resume or Skip.
      const said = this.commentator.said(e, cur.score, cur.clock?.minute, cur.ball.y);
      if (!this.skipping) {
        const first = said[0];
        const line = duel && duel.wins > 1 && !first?.important && !first?.counter ? duel.text : first?.text;
        // The spoken set only uses event and score keys.
        if (line && this.opts.voice) this.opts.voice.offer(lineKey(e, false, cur.score), line);
        if (e.side === this.opts.coachSide) for (const cue of said) {
          if (cue.playHit) this.playPayoff(cue.playHit);
          if (cue.playMiss) this.playMissed();
        }
      }
      const memory = said[1]?.playHit ? undefined : said[1]?.text;
      const call = this.highlights.note(e, cur, memory);
      if (call && !this.skipping) {
        if (e.kind === 'tackle') this.pendingSave = call;
        else this.offerHighlight(e.tick, call);
      }
      if (!restoring && (e.kind === 'coach-call' || e.kind === 'call-paid')) this.opts.overlay?.setCalls?.(this.sim.callsMade, this.sim.callsPaid);
      const p = this.skipping || e.kind === 'goal-line-stand' ? null : popupFor(e, events);
      // A bonus try: the zone it was grounded in lights up under the pop-up (#77).
      const end = this.skipping ? null : bonusTryEnd(e, cur);
      if (end) this.zone.flash(end);
      if (p && e.side !== undefined && e.slot !== undefined) {
        this.popups.show(p, e.side, e.slot);
        const tier = impactTier(e, p);
        if (tier && playImpact(tier, { runner: this.runner, camera: this.scene.cameras.main })) this.closeupUntil = this.now + CLOSEUP_MS;
      }
    }
    // Restore the overlay from these ticks without sending historical events to live listeners.
    const { missionEvidence } = this.recorder;
    const before = missionEvidence.length;
    const recorded = this.recorder.add(events, cur, this.sim.matchSeconds);
    if (restoring) {
      if (recorded.length) restoring.push({ events: recorded, minute: this.sim.matchSeconds / 60 });
    } else for (const ev of recorded) bus.emit('match:event', ev);
    if (!this.skipping && missionEvidence.length > before) {
      const fixture = this.opts.home.mission ?? this.opts.away.mission;
      if (fixture) for (const play of missionEvidence.slice(before)) {
        const line = lessonCommentary(fixture, play);
        if (line) this.opts.overlay?.lesson?.(line);
      }
    }
    // The whistle (audio; the contract has no penalty event). Not through a skipped or resumed stretch.
    if (!this.skipping) for (const e of events) if (e.kind === 'penalty') bus.emit('match:penalty', { tick: e.tick });
    if (!this.skipping) for (const e of events) {
      if (e.kind === 'goal-line-stand' && e.side) bus.emit('match:goal-line-stand', { side: e.side, x: toFieldPt(cur.ball).fx });
      if (saveKind(e) && e.side) bus.emit('match:try-saved', { side: e.side, teamId: this.opts[e.side].clubId });
    }
  }

  private finishHighlights(): void {
    if (this.pendingSave && (this.skipping || this.sim.phaseKind !== 'tackle')) {
      if (!this.skipping) this.offerHighlight(this.runner.tick, this.pendingSave);
      this.pendingSave = null;
    }
    const stands = this.sim.goalLineStands;
    while (this.standsSeen < stands.length) {
      const { side, sets, outcome } = stands[this.standsSeen++]!;
      const heldOnLast = outcome === 'held-up' && this.runner.cur.events.some(e => e.kind === 'handover');
      if (!this.skipping && (heldOnLast || outcome === 'turnover' || outcome === 'strip' || outcome === 'error')) {
        this.opts.overlay?.lineHeld?.(side === 'home' ? 'away' : 'home', sets);
      }
    }
  }

  private offerHighlight(tick: number, call: ReplayCall): void {
    this.opts.overlay?.offerReplay(() => void this.beginReplay(tick), call);
  }

  /** Pause and replay the last eight seconds up to the finish of the move. */
  private async beginReplay(endTick: number): Promise<void> {
    // Full time does not cancel the offer: at ×8 the siren often beats the eight seconds.
    if (this.replayGate !== 'off' || this.awaitingSkip || this.heldScrum) return;
    const gen = ++this.replayGen;
    this.replayGate = 'loading';
    this.opts.voice?.stop();
    this.runner.pause();
    const from = replayFrom(endTick);
    const req = { home: this.opts.home, away: this.opts.away, opts: this.simOpts, seed: this.opts.seed, from, to: endTick };
    let snaps: Snapshot[] | null = null;
    let block = 0;
    if (canUseWorker()) {
      // The Worker's time is not main-thread block: time only the hand-off, and the fallback if it fails.
      const t0 = performance.now();
      const pending = playReplayInWorker(req, REPLAY_WORKER_MS);
      block = performance.now() - t0;
      snaps = await pending;
    } else snaps = null;
    // Skip or leaving the match bumps the generation. The siren, during the wait, does not.
    if (gen !== this.replayGen) {
      if (this.replayGate === 'loading') this.replayGate = 'off';
      return;
    }
    if (snaps === null) {
      const t1 = performance.now();
      snaps = replayRange(this.factory, this.opts.seed, from, endTick, copySnapshot);
      block = performance.now() - t1;
    }
    this.opts.overlay?.noteReplayBlock(block);
    if (snaps.length === 0) {
      this.replayGate = 'off';
      this.playWhenReady();
      return;
    }
    this.replayKicks.clear();
    this.traits.clear();
    this.popups.clear();
    this.contest.clear();
    this.replay = { snaps, index: 0, acc: 0 };
    this.feedReplay(snaps[0]!);
    this.replayGate = 'playing';
    this.opts.overlay?.setPlayOn?.(null);
    this.opts.overlay?.setReplaying(true);
    this.showReplayPicture();
  }

  /** One replayed tick: its kicks and trait moves, on the replay's own watch. */
  private feedReplay(snap: Snapshot): void {
    for (const sim of snap.events) {
      const e = shownBreak(sim, snap);
      this.replayKicks.event(e, snap);
      this.traits.note(e, snap);
      this.contest.note(e, snap);
    }
    this.replayKicks.tick(snap, this.view.kickPoint(snap));
  }

  /** Draw the replay's current tick and put its clock and score on the overlay. */
  private showReplayPicture(): void {
    const replay = this.replay;
    if (!replay) return;
    const cur = replay.snaps[replay.index]!;
    const prev = replay.snaps[Math.max(0, replay.index - 1)]!;
    const a = replay.index === 0 ? 0 : Math.min(0.999, replay.acc / TICK_MS);
    // The siren or handover can end the clip on the very tick the defence gets under the ball.
    const finish = replay.index === replay.snaps.length - 1 && cur.contact?.outcome === 'held-up';
    this.view.draw(prev, cur, a, 1, finish ? replay.acc / TICK_MS : 0);
    this.opts.overlay?.setTackle?.(null);
    this.showClockFrom(cur.clock);
    if (cur.score) this.opts.overlay?.setScore(cur.score.home, cur.score.away);
  }

  /** Play the stored ticks at ×1 (real time, not the live match's speed). */
  private stepReplay(deltaMs: number): void {
    const replay = this.replay;
    if (!replay) return;
    replay.acc += deltaMs;
    while (replay.acc >= TICK_MS && replay.index < replay.snaps.length - 1) {
      replay.acc -= TICK_MS;
      replay.index++;
      this.feedReplay(replay.snaps[replay.index]!);
    }
    this.showReplayPicture();
    if (replay.index === replay.snaps.length - 1) {
      const end = replay.snaps[replay.index]!;
      const tail = end.contact?.outcome === 'held-up' && end.contact.releaseTick ? end.contact.releaseTick - end.tick : 1;
      if (replay.acc >= tail * TICK_MS) this.endReplay();
    }
  }

  /** Back to the live picture, the live clock and the speed the match was on. */
  private endReplay(): void {
    this.replay = null;
    this.replayKicks.clear();
    this.traits.clear();
    this.contest.clear();
    this.replayGate = 'off';
    this.opts.overlay?.setReplaying(false);
    this.opts.overlay?.showLiveScore();
    const r = this.runner;
    this.view.draw(r.prev, r.cur, this.onSpots ? 1 : r.alpha, r.playing ? r.speed : 0.001, 0, this.runPicture);
    this.showClock();
    this.playWhenReady();
  }

  /** Drop a replay (Skip, leaving the match) without starting the live clock. */
  private abortReplay(): void {
    this.replayGen++;
    const was = this.replayGate;
    this.replay = null;
    this.replayKicks.clear();
    this.replayGate = 'off';
    if (was === 'off') return;
    this.traits.clear();
    this.popups.clear();
    this.contest.clear();
    this.opts.overlay?.setReplaying(false);
    this.opts.overlay?.showLiveScore();
  }

  private finish(skipped = false): void {
    if (this.finishEmitted) return;
    const clock = this.runner.cur.clock;
    const late = this.opts.keyMoments?.() && clock ? this.keyMoments.cap({ ...clock, finished: false }, NINES.halfMinutes) : null;
    this.finishEmitted = true;
    const cur = this.runner.cur;
    if (cur.ball.holder && cur.score) this.whistle = whistlePicture(cur, cur.score);
    if (!skipped) this.whistleSpeed = Math.min(this.speed, late ?? this.speed);
    const result = this.recorder.result(this.sim);
    const whatWon = this.recorder.whatWon();
    if (this.opts.fixture) bus.emit('match:finished', { fixture: this.opts.fixture, result, ...(skipped ? { skipped: true } : { beatMs: fullTimeBeat(this.whistleSpeed) }), ...(whatWon ? { whatWon } : {}) });
  }
}
