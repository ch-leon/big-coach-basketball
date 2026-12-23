import { halfTimeNumbers } from '../ui/matchupRead';
import { HALF_INTRO_MS, introMs, introsOn, showHalfIntro, showMatchIntro, type IntroHandle } from '../ui/matchIntro';
import { halfLine, matchIntroView, type IntroView } from '../ui/matchIntroView';
import { RUN_OUT_MS } from '../match/view/runOn';
import { baseRingShown } from '../match/view/baseRings';
// src/scenes/MatchScene.ts — isometric rugby-league match day (BAK-189, WU-11;
// playback/overlay WU-12).
//
// Presentation only. Builds a generated pixel-art stadium (src/art/match/*):
// a mown field with full markings, H goalposts, hoardings, a grandstand, a hill
// and near terraces full of bobbing spectators in both teams' colours; persistent
// player characters, shared contact poses and ground shadows; and a ball.
// LivePlayback (src/match/view/livePlayback.ts) plays the match on the live sim
// (BAK-207) and drives the players; this scene only provides sprites through the
// structural PlaybackActor/PlaybackBall interfaces and keeps the camera on the
// ball.
//
// Depth convention (ARCHITECTURE §7): depth = world (screen) y of a thing's
// ground contact + layer. Static layers sit outside the field's y range:
//   BG (field, back stands)  < scoreboard < back crowd < shadows
//   < players/posts/flags/referee/benches/ball (y+1)
//   < particles (10 000) < FG near terraces < front crowd.
//
// Pure geometry lives in ./matchField and src/art/match (Phaser-free, tested).
import { commentaryMode, experimentOn } from '../labs/flags';
import type { PopupView } from '../match/view/popups';
import { ControlsLayer } from '../match/view/controlsLayer';
import Phaser from 'phaser';
import { CameraController } from '../world/camera';
import { cssZoom, screenDensity } from '../world/viewport';
import { toFieldPt } from '../match/core/field';
import { bus } from '../core/events';
import { button, getRoot, mount } from '../ui/dom';
import { haptic } from '../ui/haptics';
import { MATCH_NOT_SAVED_TEXT, MATCH_SAVED_TEXT, SKIPPING_EXIT_TEXT } from '../ui/hud';
import type { TeamSheet, MatchEvent, WeatherKind } from '../sim/events';
import { getState, type Fixture } from '../core/state';
import { setMatchBack } from '../ui/back';
import { SKIP_ARMED_LABEL, SKIP_ARMED_SAY, SKIP_ARM_MS, SKIP_LABEL, TRAY_CALLED_MS, anchoredTrayCells, callForRole, callsUnlockLine, coachBadge, cssHex, lockedNote, matchSettingsOpener, mountMatchOverlay, renderCoachBadge, scrumChoiceTray, showMatchSheet, showPlanCard, showRestartKickCard, skipTap, trayCallsOn, trayHidden, trayPlayEls, trayPlays, trayPlaysKey, trayPlaysOn, trayTap, TRAY_CAP, TRAY_CAP_WITH_PLAYS, trayRowEls, trayRows, trayWithLocked, type MatchOverlayHandle, type PlanCardHandle, type TrayButton, type TrayPlay } from '../ui/screens/matchOverlay';
import { SpecialCards, cardFactsFor, sheetPortrait, specialCardView } from '../match/view/specialCard';
import { SPECIALS_BY_ID, type SpecialId } from '../data/specials';
import { PLAYS_BY_ID, type PlayId } from '../data/plays';
import { setFullTimeExit } from '../ui/screens/matchReport';
import { shortName } from '../match/view/commentary';
import { styleLine, whenBehindLine } from '../ui/tacticsBlurbs';
import { hasStaff } from '../systems/staff';
import { halfTimePlaysLine } from '../ui/playbookText';
import {
  LivePlayback,
  type LivePlaybackOptions,
  LIVE_DEFAULT_SPEED,
  keyMomentsOn,
  playbackSpeedOf,
  nextSpeed,
  type PlaybackBall,
  type PlaybackSpeed,
} from '../match/view/livePlayback';
import { SHOT_HALF_W, SHOT_UP, shotFrame, type TryShot } from '../match/view/tryShot';
import { KICK_BACK_PER_S, KICK_OUT_PER_S, KICK_PAN_MAX_PX_PER_MS, KICK_RETURN_MS, FRAME_MARGIN, cameraFrame, kickFrame, type Frame } from '../match/view/kickLayer';
import { NINES } from '../match/league/rules';
import { ON_FIELD, SET_TACKLES } from '../config';
import type { LiveMatchData } from '../core/events';
import { CALL_RESULT_MS, COACH_CALLS, callIsBench, callMoment, callIsKickoff, callIsPenalty, callResultText, unlockLevel, type CallVerdict, type CoachCall } from '../match/league/calls';
import { runMatch } from '../match/league/match';
import { canUseWorker, playMatchesInWorker } from '../systems/matchJobs';

import { showBiff, type BiffHandle } from '../match/biff/dialog';
import { initAudio } from '../fx/audio';
import { VoiceCommentary } from '../fx/voiceCommentary';
import { attachMatchFx } from '../fx/particles';
import { DEPTH_GLOW, attachMatchAtmosphere } from '../fx/atmosphere';
import { windDirection, type WindDirection } from '../match/league/weather';
import { RING_STYLES, resolveKits } from '../art/match/kitClash';
import { drawRing } from '../match/view/rings';
import { teamLetters, teamLettersOn, teamTags } from '../ui/teamTag';
import { groundForMatch, premierTrophyAtMatch } from '../art/match/ground';
import {
  CLASSIC_GROUND,
  CROSSBAR_Z,
  POST_GX,
  POST_GY,
  cameraWorldBounds,
  crowdSeats,
  type CrowdSeat,
  type GroundLook,
} from '../art/match/stadium';
import { fixtureArtKey, fixtureArtPieces, paintFixtureArt, type FixtureArt } from '../art/match/fixtureArt';
import { CROSSBAR_AX, CROSSBAR_AY, LIGHT_DX, LIGHT_DY, SHADOW_LENGTH, UPRIGHT_H, UPRIGHT_W } from '../art/match/props';
import { lightingForFixture, type Lighting } from '../art/match/atmosphere';
import type { BallMotion, LiveView } from '../match/view/liveView';
import type { Runner } from '../match/core/engine';
import {
  CAST,
  POSE_FRAME,
  poseLift,
  fanSpot,
  flagSpot,
  crowdFrameName,
  crowdPose,
  flagFrameName,
  flipForSeat,
  memberForSeat,
  shirtSide,
  type CrowdMood,
} from '../art/match/crowd';
import { FAN_PX } from '../art/match/fans';
import { fineBlitter } from './fineBlitter';
import { reducedMotion } from '../match/view/impact';
import { isoProject } from '../art/match/iso3d';
import { MatchArtRegistry } from './matchArt';
import { MatchActor, MatchContactLayer, PlayerFrameCache } from './matchPlayers';
import { MatchOfficials } from './matchOfficials';
import { castLooks } from '../art/prototype/player';
export { MatchActor } from './matchPlayers';
import { fixtureArtFor, takeFixtureArt } from './matchArtAhead';
import {
  NAME_TAG_MS,
  ZOOM_DEFAULT,
  easeZoom,
  stepZoom,
  zoomForBeat,
  zoomForEvent,
  type NameTag,
  type TeamSide,
} from '../world/readability';
import {
  fieldToWorldPoint,
  fieldOffsetX,
  panTowards,
  PAN_MAX_PX_PER_MS,
  PAN_RATE_PER_S,
} from './matchField';

// Re-export the pure helpers so tests and playback have a single import site.
export {
  FIELD_LONG,
  FIELD_WIDE,
  IN_GOAL_DEPTH,
  PLAYERS_PER_TEAM,
  colorToInt,
  fieldToGrid,
  fieldToWorldPoint,
  fieldOffsetX,
  fieldWorldBounds,
  panTowards,
} from './matchField';

// Static layer depths (see header).
const DEPTH_BG = -100_000;
const DEPTH_CROWD_BACK = -90_000;
/** The scoreboard on the grandstand roof (#673): over the stand, under its crowd. */
const DEPTH_BOARD = -95_000;
const DEPTH_SHADOW = -80_000;
const DEPTH_FG = 50_000;
/** Name tags sit above the light map and crowd FX (70–72k), below weather (80k). */
const DEPTH_TAG = 73_000;
const DEPTH_CROWD_FRONT = 60_000;

/** How thin a post goes while it stands across a celebrating scorer (#1568), and how long it takes to (a full fade, ms). */
const POST_CLEAR_ALPHA = 0.3;
const POST_CLEAR_MS = 300;
/** Default match zoom (#17), as authored; viewZoom turns a beat's zoom into a whole
 *  number of canvas px per art px for the screen (see world/readability). */
const MATCH_ZOOM = ZOOM_DEFAULT;
/** A close-up is let go by its playback (closeUpDone, the lab's CLOSEUP_MS); past this it goes anyway. */
const CLOSEUP_LIMIT_MS = 4000;
/** Name tag sits this many world px above a player's feet (just over his head). */
const TAG_LIFT = 39;
/** How long a tap on a locked call's tile shows what unlocks it, in the tray's footer (ms). */
const LOCKED_NOTE_MS = 2000;
/** Lead room (#633): the camera runs this far ahead of a sprinting carrier, as a share of the visible width and of the clear band's height. */
const LEAD_X = 0.2;
const LEAD_Y = 0.25;
/** The carrier's travel is smoothed over this long (real ms) and the lead eases to it at this rate (per s), so a change of direction swings the view, never flips it. */
const LEAD_VELOCITY_MS = 280;
const LEAD_RATE_PER_S = 2;
/** The lead builds from a jog (world px a tick) to a sprint (3.9 px a tick is 9 m/s). */
const LEAD_FROM = 0.6;
const LEAD_FULL = 3;
/** Playback speeds the follow keeps pace with: a carrier covers the same screen in the same sim time at ×4, so the ease quickens with the speed up to this. */
const FOLLOW_SPEED_MAX = 4;
/** Automatic zoom (close-ups, kick framing) returns this long after the player's last wheel or pinch (ms). */
const REARM_MS = 3000;
/** A flying ball's shadow is half its size this many px of height up. */
const BALL_SHADOW_REACH = 90;
/** The ball's wobble about its heading (radians) and its rate (radians per tick): a spiral kick's precession. */
const BALL_WOBBLE = 0.35;
const BALL_WOBBLE_RATE = 1.3;
/** Smallest turn the ball is drawn at (radians). */
const BALL_TURN_STEP = Math.PI / 12;
/** The in-match labels (name tag, "Kick-off…") in the HUD's label face (Broadcast Quiet). */
const MATCH_LABEL_FONT = '"Oswald", "Arial Narrow", sans-serif';
/** On screen while a live match waits for its art to be painted or uploaded (N10.5). */
export const KICK_OFF_TEXT = 'Kick-off…';

/** The next animation frame. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
/** Crowd animation tick (real ms). */
const CROWD_TICK_MS = 220;
/** Heads go up while the loose ball is higher than this (metres): a bomb, a kick at goal (#641). */
const CROWD_HEADS_UP_M = 6;
/** A Mexican wave (#641): a side this many points clear, nothing for this long (real ms), round the stands at this share a crowd tick (about 10 s a lap), twice, then a rest. */
const WAVE_MARGIN = 18;
const WAVE_LULL_MS = 9000;
const WAVE_PER_TICK = 0.022;
const WAVE_LAPS = 2;
const WAVE_REST_MS = 40_000;
/** Width (world px) of the team ring under every player (#340); the carrier's ring is 22. */
const CARRIER_RING_W = 22;

/** Optional drawing for this browser only. It observes the same clock as the match. */
export interface MatchArt {
  createView(scene: MatchScene, sheets: { home: TeamSheet; away: TeamSheet }): LiveView;
  onStep(runner: Pick<Runner, 'prev' | 'cur'>): void;
}

/** A half's opening on screen: its cards, and whether they have had their time. */
interface IntroState { half: 1 | 2; final: boolean; cards: IntroHandle | null; ready: boolean }

export interface MatchSceneData {
  playerArt?: MatchArt;
  home: TeamSheet;
  away: TeamSheet;
  fixture?: Fixture; // carried through so `match:finished` can echo it (BAK-194)
  /** The match lab's weather (2f); a real match takes it from `live`. */
  weather?: WeatherKind;
  /** The match (BAK-207, coach calls #73): played on the live sim as the player watches; the result comes at full time. Absent in the match lab, which drives the sprites itself. */
  live?: LiveMatchData;
  /** A career kick-off that gets the match intros (docs/specs/match-intros.md): not the prologue's reunion, which has its own opening. */
  intro?: boolean;
}

/** The ball sprite + its ground shadow (shown while in the air). A kick's one trail is the kick layer's (kickLayer.ts). */
export class MatchBall implements PlaybackBall {
  readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  /** Ground position — what the camera follows. */
  gx = 0;
  gy = 0;
  /** How far the ball moved on screen over the last tick (world px): the carrier's travel, for the camera's lead room. */
  vx = 0;
  vy = 0;

  /** Half the ball's height: it turns about its middle, so it sits that far above its (bottom) rest point. */
  private readonly half: number;
  /** How far the light throws the ball's shadow along the ground per px of height (the day's, dusk's or night's). */
  private readonly throwX: number;
  private readonly throwY: number;

  constructor(scene: Phaser.Scene, key: string, shadowKey: string, lighting: Lighting = 'day') {
    this.shadow = scene.add.image(0, 0, shadowKey).setDepth(DEPTH_SHADOW + 1);
    this.sprite = scene.add.image(0, 0, key).setOrigin(0.5, 0.5);
    this.half = this.sprite.height / 2;
    this.throwX = LIGHT_DX * SHADOW_LENGTH[lighting];
    this.throwY = LIGHT_DY * SHADOW_LENGTH[lighting];
  }

  place(x: number, y: number, lift: number, depth: number, motion?: BallMotion): void {
    this.gx = x;
    this.gy = y;
    const sy = y - lift + 2;
    const tumble = motion?.tumble;
    let support = this.half;
    if (tumble) {
      const angle = Math.round(tumble.angle / BALL_TURN_STEP) * BALL_TURN_STEP;
      // Keep the oval's lower edge at the flight's lift as it rolls onto each tip.
      support = this.half + Math.round(Math.hypot(this.sprite.width / 2 * Math.sin(angle), this.half * Math.cos(angle)) - this.half);
      this.sprite.setRotation(angle).setFlipX(false);
    } else this.turn(motion);
    this.sprite.setPosition(x + (motion?.offsetX ?? 0), sy - support + (motion?.offsetY ?? 0)).setDepth(depth);
    this.vx = motion?.dx ?? 0;
    this.vy = motion?.dy ?? 0;
    // The shadow lies on the ground along the light, shrinking and paling as the ball climbs:
    // a bomb's closes on its landing spot as it falls.
    const near = 1 / (1 + lift / BALL_SHADOW_REACH);
    this.shadow.setPosition(x + lift * this.throwX, y + lift * this.throwY).setScale(near)
      .setAlpha((0.35 + 0.65 * near) * (tumble?.shadowAlpha ?? 1)).setVisible(tumble ? tumble.shadowAlpha > 0 : lift > 3);
  }
  /**
   * Point the ball along its flight and wobble it with the tick (a pure function of the
   * tick, so pause, seek and replay show the same ball). The ball is painted lit side up:
   * heading left, it is flipped rather than turned upside down. Slow or still, it settles flat.
   */
  private turn(motion?: BallMotion): void {
    const speed = motion ? Math.hypot(motion.dx, motion.dy) : 0;
    if (!motion || speed < 0.3) {
      this.sprite.setRotation(0).setFlipX(false);
      return;
    }
    const left = motion.dx < 0;
    const live = Math.min(1, speed / 2);
    const heading = Math.atan2(left ? -motion.dy : motion.dy, Math.abs(motion.dx));
    const wobble = BALL_WOBBLE * Math.sin(motion.t * BALL_WOBBLE_RATE) * live;
    // Steps of 15°: a pixel sprite turned by any angle smears.
    const angle = Math.round(((heading * live) + wobble) / BALL_TURN_STEP) * BALL_TURN_STEP;
    this.sprite.setRotation(angle).setFlipX(left);
  }
  setRendered(visible: boolean): void {
    this.sprite.setVisible(visible);
    if (!visible) this.shadow.setVisible(false);
  }
}

/**
 * MatchScene renders the stadium and exposes the PlaybackScene surface
 * (fieldToWorld, players, ball, cameras, homeId) to LivePlayback.
 */
/** How long the Worker gets for a skipped match before it is played here (ms): about 1–2 s on a phone. */
const SKIP_WORKER_TIMEOUT_MS = 30_000;

export class MatchScene extends Phaser.Scene {
  // ── Public surface consumed by playback (structural PlaybackScene) ─────────
  public readonly players: { home: MatchActor[]; away: MatchActor[] } = { home: [], away: [] };
  public ball!: MatchBall;
  public contact?: MatchContactLayer;
  /** Officials, benches and flags, drawn by LiveView from the same ticks as the players. */
  public officials?: MatchOfficials;
  private playerFrames: PlayerFrameCache | null = null;
  /** Readability hooks driven by playback (#17): name tags + carrier ring. */
  public readonly focus = {
    tag: (t: NameTag): void => this.showTag(t),
    carrier: (t: { side: TeamSide; x: number; y: number } | null): void => this.moveMarker(t),
  };
  public get homeId(): string {
    return this.home.clubId;
  }
  /** The sides' colours (the carrier ring's), for the kick contest's rings (N15.3). */
  public get sideColors(): Readonly<Record<TeamSide, number>> {
    return this.markerColors;
  }

  private home!: TeamSheet;
  private away!: TeamSheet;
  private fixture: Fixture | undefined;
  private weather: WeatherKind | undefined;
  private wind: WindDirection = 0;

  protected stadiumWind(): WindDirection { return this.wind; }

  /** Read at FX emission time so the optional large-player presentation follows playback. */
  protected get largePlayers(): boolean { return this.playback?.largePlayers ?? false; }

  private readonly offsetX = fieldOffsetX();
  /** The ground this match paints: the club's buildings at home, the league's ground away. */
  private ground: GroundLook = CLASSIC_GROUND;
  private art!: MatchArtRegistry;
  /** Staged scenes own the camera but must not tick or reveal a partial first frame. */
  private buildPhase: 'waiting' | 'staged' | 'ready' = 'waiting';
  /** Bumped on each wait and on shutdown (teardown), so art that arrives late builds nothing. */
  private buildToken = 0;
  private camController!: CameraController;
  protected backBtn: HTMLButtonElement | null = null;

  // Crowd.
  private crowdBobs: { bob: Phaser.GameObjects.Bob; seat: CrowdSeat; member: number; side: 'home' | 'away' | null; y: number; flag?: Phaser.GameObjects.Bob; flagY?: number }[] = [];
  private crowdTick = 0;
  private mood: CrowdMood = { home: 0, away: 0 };
  private moodUntil = { home: 0, away: 0 };
  private groanMood = { home: 0, away: 0 };
  private groanUntil = { home: 0, away: 0 };
  private riseMood = 0;
  private riseUntil = 0;
  private upMood = 0;
  /** When something last stirred the crowd (real ms): a Mexican wave waits for a lull. */
  private crowdBusyAt = 0;
  private waveFrom: number | null = null;
  private waveNext = 0;
  private crowdReduced = false;
  private offCrowd: (() => void) | null = null;
  private offZoom: (() => void) | null = null;

  // Readability (#17).
  private tagText: Phaser.GameObjects.Text | null = null;
  private tagActor: MatchActor | null = null;
  private tagUntil = 0;
  private marker: Phaser.GameObjects.Graphics | null = null;
  /** Team letters on players (#371, a setting, off by default): each man's side letter over his head. */
  private letters: { actor: MatchActor; text: Phaser.GameObjects.Text }[] = [];
  /** The side the carrier's ring is drawn for (redrawn only when it changes hands). */
  private markerSide: TeamSide | null = null;
  private markerColors: Record<TeamSide, number> = { home: 0xffffff, away: 0xffffff };
  protected zoomTarget = MATCH_ZOOM;
  /** Authored (desktop) zoom for the current beat; zoomTarget is this scaled for the viewport. */
  protected beatZoom = MATCH_ZOOM;
  /** Until this scene time a big moment's close-up holds against the beats after it (#627); 0 when none is up. */
  private closeUpUntil = 0;
  private onResize = (): void => {
    this.zoomTarget = this.viewZoom(this.beatZoom);
    if (this.autoZoom !== null) this.autoZoom = this.cameras.main.zoom;
  };
  /** Zoom this scene last set; a mismatch means the player zoomed by hand. */
  private autoZoom: number | null = MATCH_ZOOM;
  /** A kick in the air: where the camera holds and at what zoom (N15.3), or null to follow the ball. */
  private kickFrame: Frame | null = null;
  /** The frame is a try scorer's celebration (#1568). */
  private shotOn = false;
  /** The uprights and crossbars. */
  private posts: Phaser.GameObjects.Image[] = [];
  /** Until this loop time the camera eases back from a kick's framing at the quick rate; whether it is doing so this frame. */
  private kickBackUntil = 0;
  private kickBack = false;
  /** Lead room (#633): the carrier's smoothed travel (world px a tick), and the lead the camera gives it (world px). */
  private leadV = { x: 0, y: 0 };
  private lead = { x: 0, y: 0 };
  /** The ball is in a carrier's hands this frame (the ring is on him). */
  private carried = false;
  /** Bodies were placed this tick (a half's restart): the camera goes straight to the ball. */
  private cutPending = false;
  /** The zoom the player left the camera at and when they last changed it (scene ms): automatic zoom returns REARM_MS later. */
  private handZoom = 0;
  private handZoomAt = 0;

  // ── WU-12 playback + overlay ──────────────────────────────────────────────
  private controlsLayer: ControlsLayer | null = null;
  private playback: LivePlayback | null = null;
  private playerArt: MatchArt | undefined;
  private live: LiveMatchData | undefined;
  private overlay: MatchOverlayHandle | null = null;
  private controlsEl: HTMLDivElement | null = null;
  private speedButtons: HTMLButtonElement[] = [];
  private finished = false;

  constructor(key = 'Match') {
    super(key); // scene key per ARCHITECTURE.md §7; the lab subclasses with its own
  }

  init(data: MatchSceneData): void {
    this.playerArt = data.playerArt;
    this.home = data.home;
    this.away = data.away;
    this.fixture = data.fixture;
    this.weather = data.live?.weather ?? data.weather;
    this.wind = windDirection(this.weather, data.live?.seed ?? 0);
    this.live = data.live;
    this.introOn = !!data.intro && !!data.live && introsOn();
    this.introState = null;
    this.players.home = [];
    this.players.away = [];
    this.crowdBobs = [];
    this.mood = { home: 0, away: 0 };
    this.moodUntil = { home: 0, away: 0 };
    this.groanMood = { home: 0, away: 0 };
    this.groanUntil = { home: 0, away: 0 };
    this.riseMood = this.riseUntil = this.upMood = this.crowdBusyAt = this.waveNext = 0;
    this.waveFrom = null;
    this.finished = false;
    this.buildPhase = 'waiting';
    // Phaser keeps this scene between matches: the last match's half-time sheet must
    // not count for this one, or no half-time card shows after a session's first match (#408).
    this.planCardHalf = 0;
    // …nor the last match's call: the badge read it as made from the kick-off, until this
    // match's ticks passed the tick it was made on, and never offered a call (#431).
    this.madeCall = null;
    this.madeAt = 0;
    this.madePlay = null;
    this.madePlayAt = 0;
  }

  /** The saved ground for this fixture. The lab has no save and keeps the full stand. */
  private groundNow(): GroundLook {
    if (!this.fixture) return CLASSIC_GROUND;
    try {
      return groundForMatch(getState(), this.fixture);
    } catch {
      return CLASSIC_GROUND;
    }
  }

  create(): void {
    this.art = new MatchArtRegistry(this);
    this.ground = this.groundNow();
    const kits = resolveKits(this.home, this.away);
    // N10.5 (#154): the stadium, crowd and kit atlases were painted ahead, in the art
    // worker, after last week, and uploaded in idle slices: this only places them. Not
    // ready (the first match of a session, a kit just changed): a live match shows
    // "Kick-off…" while the worker finishes and the rest goes up a texture a frame, so
    // the tap that started it returns at once; the lab paints here.
    const fixtureKitsNow = { home: kits.home, away: kits.away };
    const key = fixtureArtKey(this.offsetX, fixtureKitsNow, this.ground);
    const art = takeFixtureArt(key);
    if (!this.live) {
      this.build(kits, art ?? paintFixtureArt(this.offsetX, fixtureKitsNow, this.ground));
      return;
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.openIntro();
    if (art && fixtureArtPieces(art).every((p) => p.texKey)) {
      // All uploaded ahead: placed in a task of its own. The scene starts inside the
      // Play Week tap, and the week's tick plus the build in one task blocked a ×4
      // phone for close to 300 ms (#627's perf run).
      const token = ++this.buildToken;
      this.art.adopt(fixtureArtPieces(art)); // freed by teardown even if we never build
      setTimeout(() => {
        if (token === this.buildToken) this.build(kits, art, false);
      }, 0);
      return;
    }
    const beat = this.add
      .text(this.cameras.main.width / 2, this.cameras.main.height / 2, KICK_OFF_TEXT, { fontFamily: MATCH_LABEL_FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff', resolution: 2 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setScale(1 / cssZoom(this.cameras.main)); // 22 CSS px on any screen (#627)
    const token = ++this.buildToken;
    // Shutdown bumps the token (teardown). Not isActive(): inside create() the scene
    // is still CREATING, so it reads false and the match would never build.
    const live = (): boolean => token === this.buildToken;
    void (async () => {
      const painted = art ?? (await fixtureArtFor(this.offsetX, fixtureKitsNow, this.ground));
      if (!live()) return;
      takeFixtureArt(painted.key);
      this.art.adopt(fixtureArtPieces(painted)); // freed by teardown even if we never build
      // What didn't go up during the week goes up one texture a frame (a ×4 phone
      // spends about 50–100 ms on each), so no frame freezes; then the match.
      let n = 0;
      for (const piece of fixtureArtPieces(painted)) {
        if (piece.texKey) continue;
        await nextFrame();
        if (!live()) return;
        piece.texKey = this.art.texture(`kick-off-${n++}`, piece.buf);
      }
      await nextFrame();
      if (!live()) return;
      beat.destroy();
      this.build(kits, painted, false);
    })();
  }

  /** Build the stadium, players and playback from the fixture's painted art. */
  private build(kits: ReturnType<typeof resolveKits>, art: FixtureArt, ownTeardown = true): void {
    // Static stadium layers.
    this.art.layer(art.bg, DEPTH_BG);
    this.art.layer(art.fg, DEPTH_FG);
    // The fixture's light sets how long the shadows fall (the same choice the atmosphere makes).
    let season = 1;
    let premierTrophy = false;
    try {
      const state = getState();
      season = state.season;
      premierTrophy = !!this.fixture && premierTrophyAtMatch(state, this.fixture);
    } catch { /* the lab has no save */ }
    const lighting = lightingForFixture(this.fixture, season);
    const props = this.art.props('match', kits.home, lighting);
    this.spawnPosts(props.upright, props.crossbar);
    this.spawnCrowd(this.art.crowd('match-crowd-front', art.crowd.front), this.art.crowd('match-crowd-back', art.crowd.back));

    // Players + ball.
    // The live actors use small reusable textures and a bounded cache of approved character frames.
    const looks = castLooks([this.home, this.away]); // each man's build and height by his own position (#643)
    this.playerFrames = new PlayerFrameCache({ home: kits.home, away: kits.away }, looks);
    this.contact = new MatchContactLayer(this, this.art, { home: kits.home, away: kits.away }, looks);
    const deferPaint = !!this.live && !!this.playerArt;
    for (let i = 0; i < ON_FIELD; i++) {
      const h = this.home.roster?.[i]; const a = this.away.roster?.[i];
      this.players.home.push(new MatchActor(this, this.art, this.playerFrames, 'home', i, h?.id ?? h?.name ?? `home/${i}`, props.shadow, kits.rings.home, kits.ringStyles.home, deferPaint));
      this.players.away.push(new MatchActor(this, this.art, this.playerFrames, 'away', i, a?.id ?? a?.name ?? `away/${i}`, props.shadow, kits.rings.away, kits.ringStyles.away, deferPaint));
    }
    this.showBaseRings(this.live?.coachSide ?? this.live?.planSide);
    this.ball = new MatchBall(this, props.ball, props.ballShadow, lighting);
    this.officials = new MatchOfficials(this, this.art, {
      ...(this.weather === 'wind' ? { wind: () => this.stadiumWind() } : {}),
      kits: { home: kits.home, away: kits.away },
      sheets: { home: this.home, away: this.away },
      look: looks,
      toWorld: (fx, fy) => this.fieldToWorld(fx, fy),
      shadowKey: props.shadow,
      offsetX: this.offsetX,
      carrierDepth: (side, slot) => this.players[side][slot]?.sprite.depth ?? null,
      tags: teamTags(this.home.name, this.away.name),
      boardDepth: DEPTH_BOARD,
      boardGround: this.ground,
      premierTrophy,
      ...(lighting !== 'day' ? { boardGlow: { depth: DEPTH_GLOW, alpha: lighting === 'night' ? 0.85 : 0.55 } } : {}),
    });
    this.markerColors = { home: kits.rings.home, away: kits.rings.away };
    this.marker = this.add.graphics().setVisible(false);
    this.markerSide = null;
    this.marker.setDepth(DEPTH_SHADOW + 2); // above the ground shadows, under every sprite
    this.tagText = this.add
      .text(0, 0, '', {
        fontFamily: MATCH_LABEL_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(5,7,13,0.85)',
        padding: { x: 5, y: 1 },
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH_TAG)
      .setVisible(false);
    const centre = this.fieldToWorld(50, 50);
    this.ball.place(centre.x, centre.y, 0, centre.y + 2);

    this.setupCamera();
    this.buildPhase = 'staged';
    this.mountBackButton();
    if (ownTeardown) this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    // Prepare the stadium lighting and emitters here so they don't compete
    // with the first player draw in the playback task (#1626).
    // Publish sheets for the crowd emitters' kit tints (read by attachMatchFx).
    this.data.set('home', this.home);
    this.data.set('away', this.away);
    attachMatchFx(this, () => this.largePlayers); // BAK-201: pooled try/big-hit/crowd particle FX (WU-14)
    // GitHub #16: rain/wind, dusk/night lighting (per fixture), stand reactions.
    attachMatchAtmosphere(this, { weather: this.weather, fixture: this.fixture, wind: () => this.stadiumWind(), ground: this.ground });

    // Keep the clock stopped and the camera hidden until a complete team is ready.
    // Prepare the fresh fixture here. Resumes restore their own image and HUD together.
    if (!this.live) {
      this.startMatch();
      return;
    }
    // Shown by startMatch: a frame drawn before it would paint the whole stadium at the
    // screen's density with no players on it, the costliest frame of the hand-off.
    this.cameras.main.setVisible(false);
    if (!this.live.resumeAt) {
      this.preparePlayback();
      this.overlay?.setVisible?.(false);
    }
    const token = this.buildToken;
    setTimeout(() => {
      if (token === this.buildToken) this.startMatch();
    }, 0);
  }

  /** Start playback after the stadium and atmosphere are ready. */
  private startMatch(): void {
    if (this.live) {
      if (this.introState) this.playback?.stageRunOn(1); // nobody out yet, behind the cards
      if (this.playback) this.playback.drawOpeningFrame();
      else this.preparePlayback();
      this.connectPlayback();
    }
    this.cameras.main.setVisible(true);
    this.overlay?.setVisible?.(true);
    this.buildPhase = 'ready';
    this.offZoom = bus.on('match:event', (ev) => {
      const beat = zoomForEvent(ev.kind);
      // The close-up holds until the moment ends (#627): the tackle and play-the-ball
      // that follow a big hit within a tick do not pull it straight back out.
      if (beat <= ZOOM_DEFAULT && this.time.now < this.closeUpUntil) return;
      this.closeUpUntil = beat > ZOOM_DEFAULT ? this.time.now + CLOSEUP_LIMIT_MS : 0;
      this.beatZoom = beat;
      this.zoomTarget = this.viewZoom(this.beatZoom);
    });
    // #18: rotating / resizing re-derives the zoom for the new viewport; the
    // CameraController re-clamps scroll on the same event.
    this.scale.on('resize', this.onResize);
  }

  /** The live presentation for an isolated fixture. Without a career fixture
   * no finish event can advance a week or pay a league reward. */
  protected watchScenario(opts: Omit<LivePlaybackOptions, 'fixture'|'overlay'|'closeUpDone'>,
    calls: readonly CoachCall[], pause: () => void): LivePlayback {
    this.overlay = this.makeOverlay(opts.weather, opts.coachSide, opts.knockout);
    this.showBaseRings(opts.coachSide);
    const playback = this.playback = new LivePlayback(this, {
      ...opts, overlay: this.overlay, fixture: undefined, closeUpDone: () => this.endCloseUp(),
      onCallResult: v => this.showCallResult(v),
      onPlayPayoff: how => this.zoomForCalledPlay(how),
    });
    this.mountPlaybackControls(playback.getSpeed(), pause);
    if (opts.coachSide) this.mountCoach(opts.coachSide, calls);
    return playback;
  }

  /** Only the coached side stands on team rings; with nobody coached, both do. */
  private showBaseRings(mine: TeamSide | undefined): void {
    for (const side of ['home', 'away'] as const) {
      for (const actor of this.players[side]) actor.setRingShown(baseRingShown(side, mine));
    }
  }

  private makeOverlay(weather: WeatherKind, mine?: TeamSide, knockout?: boolean) {
    return mountMatchOverlay({
      home: this.home, away: this.away, weather, halfMinutes: NINES.halfMinutes,
      worn: { home: cssHex(this.markerColors.home), away: cssHex(this.markerColors.away) },
      ...(mine ? { mine } : {}),
      ...(knockout ? { occasion: 'final' as const } : {}),
    });
  }

  private preparePlayback(): void {
    if (this.live) {
      // The overlay reads Nines halves and the sim's running clock.
      const live = this.live;
      const mine = live.coachSide ?? live.planSide;
      this.overlay = this.makeOverlay(live.weather, mine, live.knockout);
      const voiceMode = commentaryMode();
      this.playback = new LivePlayback(this, {
        deferKickoffDraw: !live.resumeAt,
        ...(this.playerArt ? { art: {
          view: this.playerArt.createView(this, { home: this.home, away: this.away }),
          onStep: this.playerArt.onStep,
        } } : {}),
        ...(voiceMode === 'off' ? {} : { voice: new VoiceCommentary(voiceMode, initAudio()) }),
        home: this.home,
        away: this.away,
        seed: live.seed,
        weather: live.weather,
        ...(live.injuryRate !== undefined ? { injuryRate: live.injuryRate } : {}),
        ...(live.difficultyEdge ? { difficultyEdge: live.difficultyEdge } : {}),
        calls: live.calls ?? [],
        controls: live.controls ?? [],
        ...(live.scuffles ? { scuffles:live.scuffles } : {}),
        ...(experimentOn('match-controls') && live.planSide ? { controlsSide: live.planSide } : {}),
        ...(live.planSide ? { restartSide: live.planSide } : {}),
        ...(live.plans ? { plans: live.plans } : {}),
        ...(live.aiCoach?.length ? { aiCoach: live.aiCoach } : {}),
        ...(live.aiRival ? { aiRival: live.aiRival } : {}),
        ...(live.breakRuleSides?.length ? { breakRuleSides: live.breakRuleSides } : {}),
        ...(live.goldenPoint ? { goldenPoint: true } : {}),
        ...(live.knockout ? { knockout: true } : {}),
        ...(live.resumeAt ? { resumeAt: live.resumeAt } : {}),
        ...(live.onProgress ? { onProgress: live.onProgress } : {}),
        fixture: this.fixture,
        overlay: this.overlay,
        // N10.4: Skip plays the rest in the Worker, from the match's record, so the page doesn't freeze.
        ...(canUseWorker()
          ? { skipElsewhere: (job) => playMatchesInWorker([job], SKIP_WORKER_TIMEOUT_MS, 'skip').then(([r]) => r ?? runMatch(job.home, job.away, job.opts)) }
          : {}),
        closeUpDone: () => this.endCloseUp(),
        speed: live.playbackSpeed ?? (live.resumeAt ? this.legacyResumeSpeed() : LIVE_DEFAULT_SPEED),
        keyMoments: () => this.keyMomentsOn(),
        onCallResult: (v) => this.showCallResult(v),
        onPlayPayoff: (how) => this.zoomForCalledPlay(how),
        onSpecial: (sp) => this.showSpecialCard(sp),
        ...(mine ? { coachSide: mine, coachCallsOn: () => getState().settings.coachCalls !== false } : {}),
      });
    }
  }

  private connectPlayback(): void {
    const live = this.live;
    if (live && this.playback) {
      this.mountPlaybackControls(this.playback.getSpeed());
      setMatchBack(() => {
        if (this.sheet) this.sheet.close();
        else if (this.planCard) this.planCard.close();
        else this.openPauseSheet();
      });
      // Labs: match controls (Leon, 30 Oct). Snapshot the switch for this match.
      if (experimentOn('match-controls') && live.planSide && this.controlsEl) this.controlsLayer = new ControlsLayer(this, this.playback, live.planSide, this.controlsEl, (held) => this.camController.holdPan(held));
      if (live.coachSide) {
        const unlocked = live.unlockedCalls ?? COACH_CALLS;
        this.mountCoach(live.coachSide, live.planSide ? unlocked.filter((call) => !callIsKickoff(call)) : unlocked);
      }
      if (live.planSide) this.mountPlanChip(live.planSide);
      this.refreshRestartKick();
      bus.on('match:finished', this.onFinished);
      // The full-time card's Back to Club (matchReport.ts) leaves through this scene.
      setFullTimeExit(() => this.exitToGrounds());
      // A phone may kill the app in the background: keep where the match is (#73).
      bus.on('match:save-progress', this.saveProgress);
    }
  }

  /**
   * Map sim field coords (fx 0-100 try-line to try-line, fy 0-100 width) to
   * Phaser world x/y. `fieldToWorld(0,50)` and `fieldToWorld(100,50)` land on
   * the two try-lines.
   */
  fieldToWorld(fx: number, fy: number): { x: number; y: number } {
    return fieldToWorldPoint(fx, fy, this.offsetX);
  }

  update(time: number, delta: number): void {
    if (this.buildPhase !== 'ready') return; // "Kick-off…": the art is still being painted (N10.5)
    // Advance playback (fires due events, steps sprites) before panning so the
    // camera follows the freshly-moved ball this frame.
    if (this.playback) this.playback.update(delta);
    this.refreshScrumTray();
    // A kick goes wide (N15.3): the camera holds the kicker and where the ball comes down
    // while it is up, then comes back to the ball within a second of the catch or the bounce.
    const cam0 = this.cameras.main;
    // A try's replay (N15.5) frames the ball wide, ahead of the live camera's framing.
    const replay = this.playback?.replayFraming() ?? null;
    // The replay's zoom is a CSS one (REPLAY_ZOOM); the camera's is canvas px per art px.
    const replayFrame = replay && { ...replay, zoom: Math.max(1, Math.round(replay.zoom * screenDensity())) };
    const viewport = { width: cam0.width, height: cam0.height };
    const judges = this.officials?.conversionFocus;
    const kick = (this.playback instanceof LivePlayback && this.playback.whistleFraming(viewport, this.viewZoom(ZOOM_DEFAULT))) || (judges ? kickFrame(judges, viewport, this.zoomTarget)
      : this.playback?.kickFraming(viewport, this.zoomTarget) ?? null);
    // A pinch or a wheel has the camera: a kick does not pan it off the ball (note 10).
    // A try's celebration (#1568): in on the scorer where he is drawn. It steps in and out like a close-up (#627), with no slow drift back.
    const scored = this.celebration;
    const scorer = scored && this.players[scored.side][scored.slot];
    const feet = scorer ? { x: scorer.sprite.x, y: scorer.groundY } : null;
    const shot = feet && shotFrame(feet, viewport, this.viewZoom(ZOOM_DEFAULT));
    this.kickFrame = cameraFrame(replayFrame, shot ?? kick, this.autoZoom === null);
    this.shotOn = shot !== null && this.kickFrame === shot;
    this.clearPosts(this.shotOn ? feet : null, delta);
    if (this.shotOn) this.kickBackUntil = 0;
    else if (this.kickFrame) this.kickBackUntil = time + KICK_RETURN_MS;
    this.kickBack = !this.kickFrame && time < this.kickBackUntil;
    // The coach's badge and tray follow the play a few times a second (#73), and at once
    // when the ball changes hands on screen (#348): at ×8 a sixth of a second is two seconds of play.
    this.showSlowed();
    const ball = this.playback instanceof LivePlayback ? this.playback.inPossession : null;
    if ((this.coachBtn || this.planBtn) && (time - this.chipsAt > 150 || ball !== this.chipsBall)) {
      this.chipsAt = time;
      this.chipsBall = ball;
      this.refreshCallChips();
      this.refreshPlan();
    }
    this.refreshRestartKick();
    this.refreshScuffle();
    this.refreshIntro();

    this.updateReadability(delta);

    // Slow auto-pan toward the ball; Phaser clamps scroll to the camera bounds
    // and roundPixels (global config) avoids shimmering.
    if (!this.ball) return;
    const cam = this.cameras.main;
    const kf = this.kickFrame;
    const kicking = kf !== null || this.kickBack;
    this.updateLead(delta * Math.min(FOLLOW_SPEED_MAX, Math.max(1, this.playSpeed())), kicking);
    // The follow centres the ball (and the room ahead of him) on the band the overlay leaves
    // clear, between the score bug and the bottom bar, the way a kick's framing does.
    const shiftY = ((FRAME_MARGIN.top - FRAME_MARGIN.bottom) / 2) * screenDensity();
    const scrum = kf ? null : this.scrumFrame();
    const tx = (kf ? kf.cx : scrum ? scrum.x : this.ball.gx + this.lead.x) - cam.width / 2;
    const ty = (kf ? kf.cy : scrum ? scrum.y - scrum.shiftY / cam.zoom : this.ball.gy + this.lead.y - shiftY / cam.zoom) - cam.height / 2;
    // Frame-rate independent; the speed cap scales with ×2/×4 playback. Going out to a
    // kick and back the ease alone sets the pace, so the return takes under a second at ×1 too.
    const speed = this.playSpeed();
    const maxPx = kicking ? KICK_PAN_MAX_PX_PER_MS : PAN_MAX_PX_PER_MS * speed;
    const rate = kf ? KICK_OUT_PER_S : this.kickBack ? KICK_BACK_PER_S : PAN_RATE_PER_S * Math.min(FOLLOW_SPEED_MAX, Math.max(1, speed));
    if (this.cutPending) {
      // The sides were placed for a restart: no streak across the pitch, the camera is there.
      this.cutPending = false;
      cam.setScroll(tx, ty);
    } else if (!this.camController?.isPanning()) {
      // A finger dragging the view holds it; the follow comes back when it lets go.
      cam.setScroll(panTowards(cam.scrollX, tx, delta, rate, maxPx), panTowards(cam.scrollY, ty, delta, rate, maxPx));
    }
    // A live match's pop-ups and bars sit over the sprites where the camera now has them.
    if (this.playback instanceof LivePlayback) this.playback.late(delta);
  }

  /**
   * Own feed held for the coach: the scrum tray is taller than the bottom bar the follow
   * leaves room for, and a scrum fed from the far side of the ball sits below the half on
   * screen. Frame the bound front rows instead of the ball, centred in the band between the
   * score bug and the tray's top edge, so the tray never covers them. Null when no tray is up.
   */
  private scrumFrame(): { x: number; y: number; shiftY: number } | null {
    const pb = this.playback;
    if (!this.scrumTray || !(pb instanceof LivePlayback) || !pb.scrumDecision) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pb.controlPicture.players) {
      if (p.pose !== 'scrumBind' && p.pose !== 'scrumHook') continue;
      const s = this.players[p.side][p.slot]?.sprite;
      if (!s) continue;
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x);
      y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    if (x0 > x1) return null;
    const cam = this.cameras.main;
    const canvas = this.game.canvas.getBoundingClientRect();
    if (!canvas.height) return null;
    // Canvas px per CSS px; the tray's top edge in camera px.
    const k = cam.height / canvas.height;
    const trayTop = (this.scrumTray.getBoundingClientRect().top - canvas.top) * k;
    const bandTop = FRAME_MARGIN.top * screenDensity();
    if (trayTop <= bandTop) return null;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, shiftY: (bandTop + trayTop) / 2 - cam.height / 2 };
  }

  /** The try scorer to close in on, when the match on screen has one (#1568). */
  protected get celebration(): TryShot | null {
    return this.playback?.celebration ?? null;
  }

  /** How fast the match is playing (1, 2, 4…): the follow keeps pace with it. */
  protected playSpeed(): number {
    return this.playback?.getSpeed() ?? 1;
  }

  /** The sides were put on their spots in one tick: the camera goes with them (LiveView calls this). */
  cut(): void {
    this.cutPending = true;
  }

  /**
   * Lead room: aim a little ahead of the carrier, the way he is running, so the space he runs
   * into gets more of the screen than the space behind him. His travel is smoothed and the
   * lead eases to it, and it is clamped to a share of the view, so it never loses him and
   * never flips when he turns. No lead while the ball is loose or a kick has the camera.
   */
  private updateLead(delta: number, kicking: boolean): void { // delta in sim-time ms (real ms times the playback speed, to ×4)
    const cam = this.cameras.main;
    if (this.cutPending) {
      this.leadV = { x: 0, y: 0 };
      this.lead = { x: 0, y: 0 };
    }
    const run = this.carried && !kicking;
    const k = 1 - Math.exp(-delta / LEAD_VELOCITY_MS);
    this.leadV.x += ((run ? this.ball.vx : 0) - this.leadV.x) * k;
    this.leadV.y += ((run ? this.ball.vy : 0) - this.leadV.y) * k;
    const sp = Math.hypot(this.leadV.x, this.leadV.y);
    const m = Math.max(0, Math.min(1, (sp - LEAD_FROM) / (LEAD_FULL - LEAD_FROM)));
    const d = screenDensity();
    const viewW = cam.width / cam.zoom;
    const bandH = Math.max(0, cam.height - (FRAME_MARGIN.top + FRAME_MARGIN.bottom) * d) / cam.zoom;
    const wantX = sp > 1e-6 ? (this.leadV.x / sp) * m * LEAD_X * viewW : 0;
    const wantY = sp > 1e-6 ? (this.leadV.y / sp) * m * LEAD_Y * bandH : 0;
    const r = 1 - Math.exp((-LEAD_RATE_PER_S * delta) / 1000);
    this.lead.x += (wantX - this.lead.x) * r;
    this.lead.y += (wantY - this.lead.y) * r;
  }

  // ── Readability (#17): name tag, carrier ring, situational zoom ───────────
  private showTag(t: NameTag): void {
    const actor = this.players[t.side][t.slot];
    if (!actor || !this.tagText) return;
    this.tagActor = actor;
    this.tagUntil = this.time.now + NAME_TAG_MS;
    this.tagText.setText(t.text.toUpperCase());
  }

  private moveMarker(t: { side: TeamSide; x: number; y: number } | null): void {
    this.carried = t !== null;
    if (!this.marker) return;
    if (!t) {
      this.marker.setVisible(false);
      return;
    }
    if (t.side !== this.markerSide) {
      this.markerSide = t.side;
      this.marker.clear();
      drawRing(this.marker, 0, 0, CARRIER_RING_W, CARRIER_RING_W / 2, RING_STYLES[t.side], { color: this.markerColors[t.side], width: 2, alpha: 0.95, fillAlpha: 0.3 });
    }
    this.marker.setPosition(t.x, t.y).setVisible(true);
  }

  /** #371: the side's letter (its tag's first, or H and A) over every player, screen-sized like the name tag; or none. */
  private setLetters(on: boolean): void {
    for (const l of this.letters) l.text.destroy();
    this.letters = [];
    if (!on) return;
    const letters = teamLetters(teamTags(this.home.name, this.away.name));
    for (const side of ['home', 'away'] as const) {
      const letter = side === 'home' ? letters[0] : letters[1];
      for (const actor of this.players[side]) {
        const text = this.add
          .text(0, 0, letter, { fontFamily: MATCH_LABEL_FONT, fontSize: '12px', fontStyle: 'bold', color: '#ffffff', backgroundColor: 'rgba(5,7,13,0.7)', padding: { x: 3, y: 0 }, resolution: 2 })
          .setOrigin(0.5, 1)
          .setDepth(DEPTH_TAG - 1);
        this.letters.push({ actor, text });
      }
    }
  }

  /** Use the drawn frame, including airborne balls, substitutions and shared tackles. */
  popupFrame(): { view: PopupView; obstacles: PopupView[] } {
    // Phaser only refreshes worldView at pre-render. Use this frame's scroll
    // and zoom so a close-up doesn't push a label under the score bar.
    const cam = this.cameras.main;
    const width = cam.width / cam.zoom, height = cam.height / cam.zoom;
    const left = (cam.useBounds ? cam.clampX(cam.scrollX) : cam.scrollX) + (cam.width - width) / 2;
    const top = (cam.useBounds ? cam.clampY(cam.scrollY) : cam.scrollY) + (cam.height - height) / 2;
    const blocks: PopupView[] = [];
    const add = (object: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite | Phaser.GameObjects.Text, pad = 0) => {
      if (!object.visible || object.alpha <= 0) return;
      const { x, y, width, height } = object.getBounds();
      blocks.push({ left: x - pad, top: y - pad, width: width + 2 * pad, height: height + 2 * pad });
    };
    for (const side of ['home', 'away'] as const) {
      for (const actor of this.players[side]) {
        add(actor.sprite);
        // The shared texture is mostly transparent. LiveView still places
        // each participant at the hip and sole of the painted tackle.
        if (this.contact?.sprite.visible && actor.inContact) {
          blocks.push({ left: actor.sprite.x - 36, top: actor.groundY - 49, width: 72, height: 61 });
        }
      }
    }
    add(this.ball.sprite, 8);
    this.officials?.eachFigure(add);
    if (this.tagText) add(this.tagText);
    for (const letter of this.letters) add(letter.text);
    return { view: { left, top, width, height }, obstacles: blocks };
  }

  private updateReadability(delta: number): void {
    const cam = this.cameras.main;
    // Team letters follow the Settings switch, the pause sheet's included; off in the lab, which has no save.
    const lettersOn = teamLettersOn(() => getState().settings);
    if (this.buildPhase === 'ready' && lettersOn !== this.letters.length > 0) this.setLetters(lettersOn);
    for (const { actor, text } of this.letters) {
      // The name tag takes the letter's place over its man while it shows.
      const show = actor.sprite.visible && actor !== this.tagActor;
      text.setVisible(show);
      if (show) text.setScale(1 / cssZoom(cam)).setPosition(actor.sprite.x, actor.sprite.y - TAG_LIFT);
    }
    if (this.tagText) {
      const a = this.tagActor;
      if (a && this.time.now < this.tagUntil) {
        // Pinned above the sprite's head, counter-scaled so it stays screen-sized.
        this.tagText
          .setScale(1 / cssZoom(cam))
          .setPosition(a.sprite.x, a.sprite.y - TAG_LIFT)
          .setVisible(true);
      } else {
        this.tagText.setVisible(false);
        this.tagActor = null;
      }
    }
    // Toward this beat's zoom, or a kick's (N15.3), unless the player has taken over (wheel/pinch).
    // A kick eases out and back; a beat (a close-up and back) steps there in a few frames (#627).
    if (this.time.now >= this.closeUpUntil && this.closeUpUntil) this.endCloseUp();
    if (this.autoZoom !== null) {
      if (Math.abs(cam.zoom - this.autoZoom) > 0.01) {
        this.autoZoom = null;
        this.handZoom = cam.zoom;
        this.handZoomAt = this.time.now;
      } else {
        const kf = this.kickFrame;
        if (kf && this.shotOn) cam.setZoom(stepZoom(cam.zoom, kf.zoom, delta));
        else if (kf || this.kickBack) cam.setZoom(easeZoom(cam.zoom, kf ? kf.zoom : this.zoomTarget, delta, kf ? KICK_OUT_PER_S : KICK_BACK_PER_S));
        else cam.setZoom(stepZoom(cam.zoom, this.zoomTarget, delta));
        this.autoZoom = cam.zoom;
      }
    } else if (Math.abs(cam.zoom - this.handZoom) > 0.01) {
      // Still zooming by hand (a wheel turn, a pinch): the clock starts again.
      this.handZoom = cam.zoom;
      this.handZoomAt = this.time.now;
    } else if (this.time.now - this.handZoomAt >= REARM_MS) {
      // Left alone for a few seconds: close-ups and kick framing work again, and the zoom eases back to the beat's.
      this.autoZoom = cam.zoom;
    }
  }

  // ── Stadium pieces ─────────────────────────────────────────────────────────
  private spawnPosts(uprightKey: string, crossbarKey: string): void {
    this.posts = [];
    for (const gx of POST_GX) {
      const a = isoProject(gx, POST_GY[0], 0, this.offsetX);
      const b = isoProject(gx, POST_GY[1], 0, this.offsetX);
      for (const p of [a, b]) {
        this.posts.push(this.add
          .image(p.x, p.y, uprightKey)
          .setOrigin((Math.floor(UPRIGHT_W / 2) + 0.5) / UPRIGHT_W, (UPRIGHT_H - 1) / UPRIGHT_H)
          .setDepth(p.y + 1));
      }
      // Crossbar: its A end pinned to upright A at crossbar height; sorts at the
      // midpoint between the two uprights' bases.
      this.posts.push(this.add
        .image(a.x - CROSSBAR_AX + 0.5, a.y - CROSSBAR_Z - CROSSBAR_AY, crossbarKey)
        .setOrigin(0, 0)
        .setDepth((a.y + b.y) / 2 + 1));
    }
  }

  /** A try under the posts (#1568): an upright or crossbar standing across the scorer thins out while the camera is on him, then comes back. */
  private clearPosts(him: { x: number; y: number } | null, delta: number): void {
    for (const post of this.posts) {
      const { left, right, top, bottom } = post.getBounds();
      const over = him !== null && post.depth > him.y && left < him.x + SHOT_HALF_W / 2 && right > him.x - SHOT_HALF_W / 2 && top < him.y && bottom > him.y - SHOT_UP;
      const to = over ? POST_CLEAR_ALPHA : 1;
      if (post.alpha !== to) post.setAlpha(stepZoom(post.alpha, to, delta, POST_CLEAR_MS));
    }
  }

  /** Seat the crowd: faces in the stands beyond the field, backs on the terraces in front of it. */
  private spawnCrowd(faces: string, backs: string): void {
    const far = fineBlitter(this, faces, FAN_PX).setDepth(DEPTH_CROWD_BACK);
    const near = fineBlitter(this, backs, FAN_PX).setDepth(DEPTH_CROWD_FRONT);
    const seats = crowdSeats(this.ground)
      .map((seat) => ({ seat, w: isoProject(seat.gx, seat.gy, seat.z, this.offsetX) }))
      .sort((p, q) => p.w.y - q.w.y); // bobs draw in insertion order → y-sorted
    for (const { seat, w } of seats) {
      const member = memberForSeat(seat);
      const blitter = seat.view === 'front' ? far : near;
      const spot = fanSpot(w);
      const bob = blitter.create(spot.x, spot.y, crowdFrameName(member, 0));
      bob.setFlipX(flipForSeat(seat));
      // A flag is held up from his hand, in front of him and behind the row in front.
      const pole = flagSpot(spot);
      const flag = seat.flag ? blitter.create(pole.x, pole.y, flagFrameName(0)) : undefined;
      this.crowdBobs.push({ bob, seat, member, side: shirtSide(CAST[member]!.shirt), y: bob.y, ...(flag ? { flag, flagY: flag.y } : {}) });
    }
    this.crowdReduced = reducedMotion();
    this.time.addEvent({ delay: CROWD_TICK_MS, loop: true, callback: () => this.animateCrowd() });
    const offEvent = bus.on('match:event', (ev) => this.crowdReact(ev));
    const offStand = bus.on('match:goal-line-stand', () => this.rise(0.45, 3000));
    const offSave = bus.on('match:try-saved', ({ side }) => {
      this.hype(side, 0.8, 2200);
      this.groan(side === 'home' ? 'away' : 'home', 0.7, 1800);
    });
    this.offCrowd = () => { offEvent(); offStand(); offSave(); };
  }

  /** Raise a side's excitement for a while (decays on the crowd tick). */
  private hype(side: 'home' | 'away', level: number, ms: number): void {
    this.mood[side] = Math.max(this.mood[side], level);
    this.moodUntil[side] = Math.max(this.moodUntil[side], this.time.now + ms);
    this.crowdBusyAt = this.time.now;
  }

  /** A side's fans with their hands on their heads for a while: a try against them, a kick at goal missed (#641). */
  private groan(side: 'home' | 'away', level: number, ms: number): void {
    this.groanMood[side] = Math.max(this.groanMood[side], level);
    this.groanUntil[side] = Math.max(this.groanUntil[side], this.time.now + ms);
    this.crowdBusyAt = this.time.now;
  }

  /** The whole ground on its feet for a while: the kick-off, the whistles (#641). */
  private rise(level: number, ms: number): void {
    this.riseMood = Math.max(this.riseMood, level);
    this.riseUntil = Math.max(this.riseUntil, this.time.now + ms);
    this.crowdBusyAt = this.time.now;
  }

  private crowdReact(ev: MatchEvent): void {
    const side = ev.teamId === this.home.clubId ? 'home' : 'away';
    const other = side === 'home' ? 'away' : 'home';
    switch (ev.kind) {
      case 'try':
        this.hype(side, 0.95, 3200);
        this.groan(other, 0.9, 2600);
        break;
      case 'conversion':
      case 'penalty-goal':
      case 'field-goal':
        if (ev.detail === 'missed') {
          this.groan(side, 0.85, 1800);
          this.hype(other, 0.25, 900);
        } else this.hype(side, 0.7, 1800);
        break;
      case 'break':
        this.hype(side, 0.35, 1200);
        break;
      case 'big-hit':
        this.hype(side, 0.3, 900);
        break;
      case 'kickoff':
        this.rise(1, 2400);
        break;
      case 'half-time':
        this.rise(0.6, 2400);
        break;
      case 'full-time': {
        this.rise(1, 6000);
        const sc = this.officials?.latest?.score;
        if (sc && sc.home !== sc.away) this.hype(sc.home > sc.away ? 'home' : 'away', 0.9, 5000);
        break;
      }
      default:
        break;
    }
  }

  private animateCrowd(): void {
    this.crowdTick++;
    const now = this.time.now;
    for (const s of ['home', 'away'] as const) {
      if (now > this.moodUntil[s]) this.mood[s] = Math.max(0, this.mood[s] - 0.2);
      if (now > this.groanUntil[s]) this.groanMood[s] = Math.max(0, this.groanMood[s] - 0.25);
    }
    if (now > this.riseUntil) this.riseMood = Math.max(0, this.riseMood - 0.25);
    // Heads up while the ball is high (a bomb, a kick at goal), from the picture on screen.
    const ball = this.officials?.latest?.ball;
    const high = !!ball && !ball.holder && ball.lift > CROWD_HEADS_UP_M;
    this.upMood = high ? 1 : Math.max(0, this.upMood - 0.34);
    this.mood.groan = this.groanMood;
    this.mood.up = this.upMood;
    this.mood.rise = this.riseMood;
    this.stepWave(now);
    const homeFlags = this.mood.home >= 0.5;
    for (const c of this.crowdBobs) {
      const pose = crowdPose(c.seat.r, c.side, this.crowdTick, this.mood, c.seat.along ?? -1);
      const lift = poseLift(pose);
      c.bob.setFrame(crowdFrameName(c.member, POSE_FRAME[pose]));
      c.bob.y = c.y - lift;
      if (c.flag) {
        // Furled until the home side scores; then flown, the fan on his feet.
        const waving = homeFlags || (this.mood.wave !== undefined && pose === 3);
        const frame = waving ? (this.crowdReduced ? 2 : 1 + ((this.crowdTick + Math.floor(c.seat.r * 7)) % 3)) : 0;
        c.flag.setFrame(flagFrameName(frame));
        c.flag.y = c.flagY! - (waving ? Math.max(lift, poseLift(2)) : lift);
      }
    }
  }

  /**
   * A Mexican wave round the stands facing the camera (#641): when one side is well
   * clear and nothing has happened for a while, it goes round twice; anything that
   * stirs the crowd stops it. Never under reduced motion.
   */
  private stepWave(now: number): void {
    const sc = this.officials?.latest?.score;
    const quiet = now - this.crowdBusyAt > WAVE_LULL_MS && this.upMood === 0;
    if (this.waveFrom === null) {
      const blowout = !!sc && Math.abs(sc.home - sc.away) >= WAVE_MARGIN;
      if (!this.crowdReduced && blowout && quiet && now >= this.waveNext) this.waveFrom = this.crowdTick;
    } else if (!quiet || (this.crowdTick - this.waveFrom) * WAVE_PER_TICK > WAVE_LAPS) {
      this.waveFrom = null;
      this.waveNext = now + WAVE_REST_MS;
    }
    if (this.waveFrom === null) delete this.mood.wave;
    else this.mood.wave = ((this.crowdTick - this.waveFrom) * WAVE_PER_TICK) % 1;
  }

  // ── Camera ─────────────────────────────────────────────────────────────────
  private setupCamera(): void {
    this.camController = new CameraController(this, { world: cameraWorldBounds(this.offsetX), minZoom: 0.75, maxZoom: 2.5 });
    const cam = this.cameras.main;
    this.beatZoom = MATCH_ZOOM;
    this.zoomTarget = this.viewZoom(MATCH_ZOOM);
    cam.setZoom(this.zoomTarget);
    this.autoZoom = this.zoomTarget;
    const c = this.fieldToWorld(50, 50);
    cam.centerOn(c.x, c.y);
  }

  // ── The speed pill (3m): pause, 1×/2×/4×/8×, SKIP, in the overlay's bottom row ──
  private mountPlaybackControls(start: PlaybackSpeed, onPause = () => this.openPauseSheet()): void {
    const pill = document.createElement('div');
    pill.className = 'nrl-mo-controls';
    pill.setAttribute('role', 'group');
    pill.setAttribute('aria-label', 'Playback');
    // Skip to full time and Save & exit also wait behind the pause (#348 M3).
    const pause = button('❚❚', onPause, { class: 'nrl-mo-pause' });
    pause.setAttribute('aria-label', 'Pause');
    pause.setAttribute('data-pause', '');
    pill.append(pause);
    // One speed button (SuperCOOKED 40): it shows the speed playing and each tap moves it on, 1× → 2× → 4× → 8× → 1×.
    const speed = button(`${start}×`, () => this.setSpeed(nextSpeed(Number(speed.dataset.speed) as PlaybackSpeed)), { class: 'nrl-mo-speed' });
    pill.append(speed);
    this.speedButtons = [speed];
    this.markSpeed(start);
    // SKIP has no undo and sits a finger's width from 8× (#348 M3): the first tap
    // arms it, the second goes. The live sim can only skip to full time (no break in between).
    const skip = button(SKIP_LABEL, () => this.tapSkip(skip, armedSay), { class: 'nrl-mo-skip' });
    skip.setAttribute('data-skip-pill', '');
    skip.title = 'Skip to full time';
    // Armed is said aloud as well (#601): the word on the button is short, and the rest is colour.
    const armedSay = document.createElement('span');
    armedSay.className = 'nrl-mo-sr';
    armedSay.setAttribute('role', 'status');
    pill.append(skip, armedSay);
    this.controlsEl = pill;
    const slot = this.overlay?.slot?.('speed');
    if (slot) slot.append(pill);
    else mount(pill);
  }

  /** SKIP's first tap arms it ("Sure?") for a few seconds; the second skips. */
  private skipArm: ReturnType<typeof setTimeout> | null = null;
  private skipArmedAt = 0;

  private tapSkip(btn: HTMLButtonElement, say: HTMLElement): void {
    const tap = skipTap(this.skipArm ? performance.now() - this.skipArmedAt : null);
    if (tap === 'wait') return;
    if (tap === 'arm') {
      // Armed, the pill keeps its shape (#601): "Full time? ▸▸" was 48px wider, which slid
      // 8× under the finger that had just missed it, so its next tap skipped the match.
      btn.style.width = `${btn.getBoundingClientRect().width}px`;
      btn.textContent = SKIP_ARMED_LABEL;
      btn.setAttribute('aria-label', SKIP_ARMED_SAY);
      btn.setAttribute('data-armed', '');
      say.textContent = SKIP_ARMED_SAY;
      this.skipArmedAt = performance.now();
      this.skipArm = setTimeout(() => this.disarmSkip(btn, say), SKIP_ARM_MS);
      return;
    }
    this.disarmSkip(btn, say);
    this.toggleTray(false);
    this.skipToFullTime();
  }

  private skipToFullTime(): void {
    const playback = this.playback;
    if (!playback) return;
    const skip = this.controlsEl?.querySelector<HTMLButtonElement>('[data-skip-pill]');
    playback.skip(() => {
      if (playback !== this.playback) return;
      if (skip) {
        skip.disabled = false;
        this.disarmSkip(skip);
      }
      bus.emit('ui:notify', { text: 'Couldn’t skip. Keep watching or save and exit.', kind: 'danger', match: true });
    });
    if (skip && !playback.canPark()) {
      skip.disabled = true;
      skip.textContent = 'Skipping…';
      skip.setAttribute('aria-label', SKIPPING_EXIT_TEXT);
    }
  }

  private disarmSkip(btn?: HTMLButtonElement, say?: HTMLElement): void {
    if (this.skipArm) clearTimeout(this.skipArm);
    this.skipArm = null;
    if (!btn) return;
    btn.textContent = SKIP_LABEL;
    btn.style.width = '';
    btn.removeAttribute('aria-label');
    btn.removeAttribute('data-armed');
    if (say) say.textContent = '';
  }

  /** The sheet over the field (the pause menu): the match holds while it is up. */
  private sheet: PlanCardHandle | null = null;

  private openSheet(make: (onDone: () => void) => PlanCardHandle): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback) || this.finished || this.sheet || this.planCard) return;
    this.toggleTray(false);
    pb.hold();
    this.sheet = make(() => {
      this.sheet = null;
      pb.release();
    });
  }

  private openPauseSheet(): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback)) return;
    const s = pb.score;
    const half = pb.half >= 3 ? 'Golden point' : pb.half === 2 ? '2nd half' : '1st half';
    const score = document.createElement('div');
    score.className = 'nrl-mo-sheet-line';
    const pts = document.createElement('span');
    pts.className = 'nrl-mo-sheet-score';
    pts.textContent = `${s.home} – ${s.away}`;
    score.append(`${this.home.name} `, pts, ` ${this.away.name}`);
    const settings = matchSettingsOpener();
    this.openSheet((onDone) =>
      showMatchSheet({
        head: 'Paused',
        lines: [score, half],
        actions: [
          { label: 'Resume', onTap: () => {}, primary: true },
          ...(pb.restartKickPrompt === 'kickoff' && this.planSide && pb.planRefusal() === null
            ? [{ label: 'Change the plan', onTap: () => this.openPlanCard('Change the plan') }]
            : []),
          { label: 'Skip to full time', onTap: () => this.skipToFullTime(), attrs: { 'data-skip': '' } },
          // The Office's Settings dialog (sound, coach calls…), the match still held under it.
          ...(settings ? [{ label: 'Settings', onTap: () => this.openSettings(settings), attrs: { 'data-settings': '' } }] : []),
          // Save & exit: write the resume record and go back to the club. The week
          // stays held, so Advance Week reads Resume match and continues this one.
          { label: 'Save & exit', onTap: () => this.saveAndExit(), attrs: { 'data-save-exit': '', 'aria-label': 'Save and exit to club' } },
        ],
        onDone,
      }),
    );
  }

  /**
   * Watches the Settings dialog opened from the pause sheet. Closing it goes back to
   * the sheet, still paused (#421): only the sheet's Resume plays on. The sheet is
   * built again, so a text size picked in Settings lays it out afresh.
   */
  private settingsWatch: MutationObserver | null = null;

  private openSettings(open: () => void): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback) || this.finished) return;
    pb.hold();
    // The sheet takes its own hold before this one goes, so the clock never runs between.
    const back = (): void => {
      this.openPauseSheet();
      pb.release();
    };
    open();
    const dialog = document.querySelector('.nrl-settings-modal')?.closest('.nrl-modal-backdrop') ?? null;
    if (!dialog) {
      back();
      return;
    }
    // It takes the pause sheet's place over the dimmed field: a swap, with no dialog's entrance (#606).
    dialog.setAttribute('data-swap', '');
    const watch = new MutationObserver(() => {
      if (dialog.isConnected) return;
      watch.disconnect();
      this.settingsWatch = null;
      back();
    });
    watch.observe(getRoot(), { childList: true });
    this.settingsWatch = watch;
  }

  // ── Coach calls (#73, 3o): COACH in the bottom row and its tray of the calls on now ──
  private coachBtn: HTMLButtonElement | null = null;
  private coachBadgeEl: HTMLSpanElement | null = null;
  /** The tray (`.nrl-mo-calls`): only while it is open do its rows exist. */
  private callsEl: HTMLDivElement | null = null;
  private scrumTray: HTMLDivElement | null = null;
  private trayTitle: HTMLSpanElement | null = null;
  /** " · tackle 3" beside the title (41). */
  private trayTackle: HTMLSpanElement | null = null;
  private trayList: HTMLDivElement | null = null;
  private trayFoot: HTMLDivElement | null = null;
  /** The calls the rows were last built for, so a row isn't rebuilt under the finger. */
  private trayKey = '';
  /** The CSS breakpoint, cached so a live tackle update never needs to read styles. */
  private trayGrid: { width: number; height: number; text: string | null; columns: 2 | 3 } | null = null;
  /** The open tray's height when its rows were last looked at: it sits on its bottom edge, so a taller tray has moved every tile. */
  private trayHeight = 0;
  /** When the open tray's rows last changed under the finger (performance.now()); null when they have not since it opened (#608). */
  private trayChangedAt: number | null = null;
  /** A call has gone in and the tray is about to shut (#608): its tiles stay as they were, the one tapped lit, for TRAY_CALLED_MS. */
  private trayShut: ReturnType<typeof setTimeout> | null = null;
  private callSide: 'home' | 'away' = 'home';
  /** The calls his Coach's Office has unlocked (N9.6). */
  private unlocked: readonly CoachCall[] = COACH_CALLS;
  /** The call made this set (the badge names it until the set ends). */
  private madeCall: CoachCall | null = null;
  /** The tick the call was made on (it takes effect on the next). */
  private madeAt = 0;
  /** The set play called this set (#326): the badge names it until the set's play is spent. */
  private madePlay: PlayId | null = null;
  private madePlayAt = 0;
  /** A special the coach called (specials.md) and when: the badge names it until it has run. */
  private madeSpecial: SpecialId | null = null;
  /** The player's card when a special fires (specials.md): one up at a time. */
  protected readonly specialCards = new SpecialCards();
  /** The tray's Plays section (#326): only made for a side that took plays into the match, so a club with no playbook has today's tray. */
  private trayPlaysEl: HTMLDivElement | null = null;
  private trayPlaysList: HTMLDivElement | null = null;
  private trayPlaysKeyNow = '';
  private chipsAt = 0;
  /** The side with the ball on screen when the chips last looked (#348). */
  private chipsBall: 'home' | 'away' | null = null;

  private mountCoach(side: 'home' | 'away', unlocked: readonly CoachCall[]): void {
    this.callSide = side;
    this.unlocked = unlocked;
    // The scene is kept between matches: the last tray's change and its shut still to come are not this one's (#608).
    if (this.trayShut) clearTimeout(this.trayShut);
    this.trayShut = null;
    this.trayChangedAt = null;
    this.trayGrid = null;
    const label = document.createElement('span');
    label.className = 'nrl-mo-coach-label';
    label.textContent = 'COACH';
    const badge = document.createElement('span');
    badge.className = 'nrl-mo-coach-badge';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nrl-mo-coach';
    btn.setAttribute('data-coach', '');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'nrl-mo-tray');
    btn.append(label, badge);
    btn.addEventListener('click', () => this.toggleTray());
    const title = document.createElement('span');
    title.className = 'nrl-mo-tray-title';
    const note = document.createElement('span');
    note.className = 'nrl-mo-tray-note';
    note.textContent = 'One call a set · match paused';
    // 41: a dot, whose ball (the title the checks read) and the tackle, kept apart so a new tackle never rebuilds the tiles.
    const tackle = document.createElement('span');
    tackle.className = 'nrl-mo-tray-tackle';
    const who = document.createElement('span');
    who.className = 'nrl-mo-tray-who';
    who.append(title, tackle);
    const head = document.createElement('div');
    head.className = 'nrl-mo-tray-head';
    head.append(who, note);
    const list = document.createElement('div');
    list.className = 'nrl-mo-tray-list';
    const foot = document.createElement('div');
    foot.className = 'nrl-mo-tray-foot';
    const tray = document.createElement('div');
    tray.className = 'nrl-mo-tray nrl-mo-calls';
    tray.id = 'nrl-mo-tray';
    tray.setAttribute('role', 'dialog');
    tray.setAttribute('aria-label', 'Coach calls');
    tray.hidden = true;
    tray.append(head, foot, list);
    // The Plays section (#326): for a side with plays only. It sits above the
    // anchored call grid so a changing caption never nudges a regular call.
    this.trayPlaysEl = null;
    this.trayPlaysList = null;
    this.trayPlaysKeyNow = '';
    if (this.playback instanceof LivePlayback && this.playback.playsOf(side).length > 0) {
      const label = document.createElement('span');
      label.className = 'nrl-mo-tray-plays-label';
      label.textContent = 'Plays';
      const plays = document.createElement('div');
      plays.className = 'nrl-mo-tray-plays-list';
      const section = document.createElement('div');
      section.className = 'nrl-mo-tray-plays';
      section.setAttribute('data-tray-plays', '');
      section.hidden = true;
      section.append(label, plays);
      tray.insertBefore(section, list);
      this.trayPlaysEl = section;
      this.trayPlaysList = plays;
    }
    this.coachBtn = btn;
    this.coachBadgeEl = badge;
    this.callsEl = tray;
    this.trayTitle = title;
    this.trayTackle = tackle;
    this.trayList = list;
    this.trayFoot = foot;
    const slot = this.overlay?.slot?.('coach');
    if (slot) slot.append(btn);
    else mount(btn);
    mount(tray);
    this.refreshCallChips();
  }

  /** The moment the badge last pulsed for (#639): it pulses once as a penalty, a restart or the last tackle arrives, not again until it has passed. */
  private pulsedFor: string | null = null;

  private pulseCoach(moment: string | null): void {
    if (moment === null || this.madeCall !== null || this.trayOpen()) {
      if (moment === null) this.pulsedFor = null;
      return;
    }
    const badge = this.coachBadgeEl;
    if (!badge || moment === this.pulsedFor) return;
    this.pulsedFor = moment;
    badge.removeAttribute('data-pulse');
    void badge.offsetWidth;
    badge.setAttribute('data-pulse', moment);
  }

  private trayOpen(): boolean {
    return !!this.callsEl && !this.callsEl.hidden;
  }

  /** Own feed: the dedicated tray replaces the ordinary calls until the coach decides. */
  private refreshScrumTray(): void {
    const pb = this.playback;
    const offer = pb?.scrumDecision;
    if (!pb || !offer || this.sheet || this.planCard || this.settingsWatch || this.finished) {
      this.closeScrumTray();
      return;
    }
    if (this.scrumTray) return;
    this.toggleTray(false);
    const plays = this.playTiles(pb, offer.side).filter(p => offer.plays.includes(p.play));
    this.scrumTray = scrumChoiceTray(plays, play => {
      if (pb.scrumDecision?.tick !== offer.tick) return;
      if (play) this.makePlay(play);
      else pb.leaveScrumToHalfback();
      this.refreshScrumTray();
    });
    mount(this.scrumTray);
    this.overlay?.setTrayOpen?.(true);
    this.coachBtn?.setAttribute('aria-controls', this.scrumTray.id);
    this.coachBtn?.setAttribute('aria-expanded', 'true');
    this.scrumTray.focus({ preventScroll: true });
  }

  private closeScrumTray(): void {
    if (!this.scrumTray) return;
    const focused = this.scrumTray.contains(document.activeElement);
    this.scrumTray.remove();
    this.scrumTray = null;
    this.overlay?.setTrayOpen?.(false);
    this.coachBtn?.setAttribute('aria-controls', 'nrl-mo-tray');
    this.coachBtn?.setAttribute('aria-expanded', 'false');
    if (focused && !this.sheet && !this.finished) this.coachBtn?.focus({ preventScroll: true });
  }

  /** Keep the match paused through the call confirmation until the tray shuts. */
  protected toggleTray(open = !this.trayOpen()): void {
    if (!this.callsEl || !this.coachBtn) return;
    if (open && this.playback?.scrumDecision) {
      this.scrumTray?.focus({ preventScroll: true });
      return;
    }
    if (open && (this.finished || this.sheet || this.planCard)) return;
    if (open === this.trayOpen()) return;
    if (this.trayShut) clearTimeout(this.trayShut);
    this.trayShut = null;
    this.callsEl.hidden = !open;
    this.callsEl.removeAttribute('data-changed');
    this.coachBtn.setAttribute('aria-expanded', String(open));
    this.overlay?.setTrayOpen?.(open);
    if (this.playback instanceof LivePlayback) this.playback.setCallsOpen(open);
    this.trayKey = '';
    this.trayPlaysKeyNow = '';
    this.trayChangedAt = null;
    if (open) this.refreshCallChips();
  }

  /**
   * The open tray's tiles changed or moved under the finger (#608): a tap in the next
   * TRAY_SETTLE_MS was aimed at the tile that was there, so it makes no call (trayTap),
   * and the tiles dip and come back so the change reads.
   */
  private trayChanged(): void {
    const tray = this.callsEl;
    if (!tray) return;
    this.trayChangedAt = performance.now();
    tray.removeAttribute('data-changed');
    void tray.offsetWidth; // the fade starts again
    tray.setAttribute('data-changed', '');
  }

  /** A tap on a tile makes no call just after the tiles changed, or once a call has gone in and the tray is shutting (#608). */
  private trayTapWaits(): boolean {
    return this.trayShut !== null || trayTap(this.trayChangedAt === null ? null : performance.now() - this.trayChangedAt) === 'wait';
  }

  /**
   * A call went in (#608): COACH says so at once (its badge names the call), the tile tapped is lit,
   * and the tray shuts TRAY_CALLED_MS later, so the tap is seen to have landed where the finger was.
   */
  private shutTrayCalled(tile: string): void {
    if (!this.callsEl || !this.coachBtn || !this.trayOpen()) return;
    this.callsEl.querySelector(tile)?.setAttribute('data-called', '');
    this.coachBtn.setAttribute('aria-expanded', 'false');
    this.trayShut = setTimeout(() => {
      this.trayShut = null;
      this.toggleTray(false);
    }, TRAY_CALLED_MS);
  }

  private trayColumnCount(list: HTMLElement): 2 | 3 {
    const width = window.innerWidth, height = window.innerHeight;
    const text = document.documentElement.getAttribute('data-text-size');
    if (this.trayGrid?.width === width && this.trayGrid.height === height && this.trayGrid.text === text) return this.trayGrid.columns;
    const columns = getComputedStyle(list).getPropertyValue('--nrl-tray-columns').trim() === '3' ? 3 : 2;
    this.trayGrid = { width, height, text, columns };
    return columns;
  }

  /** The badge and the tray follow the play (a few times a second): the calls the sim takes now. */
  private refreshCallChips(): void {
    if (!this.coachBtn || !(this.playback instanceof LivePlayback)) return;
    const pb = this.playback;
    const side = this.callSide;
    const attacking = pb.inPossession === side;
    const why = new Map(this.unlocked.map((call) => [call, pb.callRefusal(side, call)] as const));
    // The set is over once the call has landed and the side may call again.
    const used = [...why.values()].includes('one call a set');
    if (!used && pb.tick > this.madeAt + 1) this.madeCall = null;
    // His calls for the play now: attack calls with the ball, defence calls without it; Fresh legs (#367) and a penalty won (#396) either way.
    const role = this.unlocked.filter((c) => callForRole(c, attacking));
    // The rows the tray shows (#396): at most five, so it never scrolls.
    const buttons = role.map((call) => ({ call, why: why.get(call) ?? null }));
    // The set plays (#326): a tile each while his side has the ball, none for a club with no playbook.
    // While they show, the calls keep to TRAY_CAP_WITH_PLAYS so the tray never scrolls.
    const plays = this.trayPlaysEl ? trayPlays(this.playTiles(pb, side), attacking) : [];
    const cap = plays.length > 0 ? TRAY_CAP_WITH_PLAYS : TRAY_CAP;
    // The Specials row (specials.md): each man holding one, with his face, greyed with the reason when it can't go.
    const specials = this.specialButtons(pb, side, attacking);
    const usable = trayRows([...buttons, ...specials], attacking, cap);
    if (this.madeSpecial && !specials.some((b) => b.special?.pending)) this.madeSpecial = null;
    if (this.madePlay && pb.pendingPlay(side) === null && pb.callRefusal(side, 'set-play', this.madePlay) !== 'one play a set' && pb.tick > this.madePlayAt + 1) this.madePlay = null;
    const playLatest = this.madePlay !== null && (this.madeCall === null || this.madePlayAt >= this.madeAt);
    const badge = coachBadge(trayCallsOn(usable), attacking, this.madeCall, { on: trayPlaysOn(plays), made: playLatest ? this.madePlay : null, special: this.madeSpecial });
    if (this.coachBadgeEl) renderCoachBadge(this.coachBadgeEl, badge.text);
    if (this.coachBadgeEl) this.coachBadgeEl.dataset.state = badge.state;
    this.pulseCoach(callMoment(buttons.filter((b) => b.why === null).map((b) => b.call), attacking, pb.controlTackle >= SET_TACKLES - 1));
    if (!this.trayOpen() || this.trayShut || !this.callsEl || !this.trayList || !this.trayTitle || !this.trayFoot) return;
    const columns = this.trayColumnCount(this.trayList);
    // The locked calls (N9.6) that fit the moment: ones the sim would take now if his Coach's Office had them,
    // under the usable rows while there is room, the rest in the footer. The sim never sees them as calls.
    const locked = COACH_CALLS.filter((c) => !this.unlocked.includes(c) && callForRole(c, attacking) && pb.callRefusal(side, c) === null)
      .map((call) => ({ call, why: null, locked: unlockLevel(call) }));
    const { rows, overflow } = trayWithLocked(usable, locked, cap);
    // The kick-off pair (#397) is up: the break before his side's kick-off.
    const title = rows.some((r) => r.id === 'kickoff') ? 'Kick-off' : attacking ? 'Your ball' : 'Their ball';
    if (this.trayTitle.textContent !== title) this.trayTitle.textContent = title;
    this.trayTitle.parentElement?.toggleAttribute('data-theirs', !attacking && title !== 'Kick-off');
    const tackleText = title === 'Kick-off' ? '' : ` · tackle ${Math.min(SET_TACKLES, pb.controlTackle + 1)}`;
    if (this.trayTackle && this.trayTackle.textContent !== tackleText) this.trayTackle.textContent = tackleText;
    const key = `${title}:${columns}:${plays.length > 0}:${rows.map((r) => r.buttons.map((b) => `${b.call}${b.locked !== undefined ? '#' : b.why === null ? '' : '-'}${b.special ? `@${b.special.slot}:${b.special.pending ? 'next' : b.why ?? ''}` : ''}`).join('+')).join(',')}`;
    // Just opened, nothing was under the finger yet. From then on new tiles, or the same ones moved, are a change (#608).
    const opened = this.trayKey === '';
    let changed = false;
    if (key !== this.trayKey) {
      this.trayKey = key;
      changed = true;
      const rookieDefence = !attacking && !this.unlocked.includes('rush');
      const cells = anchoredTrayCells(rows, columns, plays.length > 0, rookieDefence);
      const els: HTMLElement[] = trayRowEls(cells ? cells.map(c => c.row) : rows, (call, b) => (b.special ? this.makeSpecial(b) : this.makeCall(call)), (level) => this.noteLocked(level));
      const trackCount = cells ? Math.max(...cells.map(c => c.fromBottom)) : 0;
      this.trayList.toggleAttribute('data-anchored', !!cells);
      this.trayList.style.gridTemplateRows = cells ? `repeat(${trackCount}, var(--nrl-tray-row))` : '';
      cells?.forEach(({ row, col, fromBottom }, i) => {
        els[i]!.style.gridColumn = `${col} / span ${row.buttons.length}`;
        els[i]!.style.gridRow = String(trackCount + 1 - fromBottom);
      });
      if (els.length === 0 && plays.length === 0) {
        const none = document.createElement('div');
        none.className = 'nrl-mo-tray-none';
        none.textContent = 'Nothing to call right now.';
        els.push(none);
      }
      this.trayList.replaceChildren(...els);
    }
    if (this.trayPlaysEl && this.trayPlaysList) {
      const pkey = trayPlaysKey(plays);
      if (pkey !== this.trayPlaysKeyNow) {
        this.trayPlaysKeyNow = pkey;
        changed = true;
        this.trayPlaysList.replaceChildren(...trayPlayEls(plays, (id) => this.makePlay(id)));
      }
      if (this.trayPlaysEl.hidden !== (plays.length === 0)) this.trayPlaysEl.hidden = plays.length === 0;
    }
    // A tap on a locked tile says what unlocks it, in the footer, for a moment.
    const foot = this.time.now < this.lockedNoteUntil
      ? this.lockedNoteText
      : callsUnlockLine(buttons, overflow.map((b) => ({ call: b.call, level: b.locked ?? 0 })), trayHidden([...buttons, ...specials], attacking, rows));
    if (this.trayFoot.textContent !== foot) this.trayFoot.textContent = foot;
    // The Plays section coming or going, or the footer taking another line, moves every tile: the tray sits on its bottom edge.
    const height = this.callsEl.offsetHeight;
    // The note the finger just asked for is not the tiles moving under it (#617): the next tap is aimed at the tray as it now stands.
    if (!opened && (changed || (height !== this.trayHeight && !this.noteAsked))) this.trayChanged();
    this.trayHeight = height;
  }

  /** The note a tap on a locked tile shows in the footer ("Unlocks with Coach's Office 2"), and until when. */
  private lockedNoteText = '';
  private lockedNoteUntil = 0;
  /** Set while a tap's own note redraws the tray, so its footer line does not count as a move (#617). */
  private noteAsked = false;

  private noteLocked(level: number): void {
    this.lockedNoteText = lockedNote(level);
    this.lockedNoteUntil = this.time.now + LOCKED_NOTE_MS;
    this.noteAsked = true;
    this.refreshCallChips();
    this.noteAsked = false;
  }

  /** A call goes in on the next tick. Its tile lights up before the tray closes. */
  private makeCall(call: CoachCall): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback) || this.trayTapWaits()) return;
    if (pb.call(this.callSide, call) === null) {
      // Fresh legs (#367), a penalty call (#396) and a kick-off call (#397) aren't the set's call: the badge keeps the set's own.
      if (!callIsBench(call) && !callIsPenalty(call) && !callIsKickoff(call)) {
        this.madeCall = call;
        this.madeAt = pb.tick;
      }
      this.shutTrayCalled(`[data-call="${call}"]`);
    }
    // A refusal (the play moved on under the finger) just rebuilds the rows.
    this.refreshCallChips();
  }

  /** His side's specials as tray tiles (specials.md): attack specials while his side has the ball, defending ones (Line him up) while it hasn't. */
  private specialButtons(pb: LivePlayback, side: 'home' | 'away', attacking: boolean): TrayButton[] {
    return pb.specialsOf(side).filter((t) => (SPECIALS_BY_ID[t.id].way === 'attack') === attacking).map((t) => ({
      call: 'special' as const,
      why: t.pending ? 'called' : t.why,
      special: { id: t.id, slot: t.slot, name: t.name, portrait: this.portraitOf(side, t.key), level: t.level, pending: t.pending },
    }));
  }

  /** A man's face from his side's sheet, by the sim's key for him (squad id, else name). */
  private portraitOf(side: 'home' | 'away', key: string | undefined): string {
    return sheetPortrait(side === 'home' ? this.home : this.away, key);
  }

  /** The coach calls a special (specials.md): it waits for the next play-the-ball. The tray closes and the badge names it. */
  private makeSpecial(b: TrayButton): void {
    const pb = this.playback;
    const sp = b.special;
    if (!(pb instanceof LivePlayback) || !sp || this.trayTapWaits()) return;
    if (pb.callSpecial(this.callSide, sp.id, sp.slot) === null) {
      this.madeSpecial = sp.id;
      haptic('press');
      this.shutTrayCalled(`[data-special="${sp.id}"][data-slot="${sp.slot}"]`);
    }
    this.refreshCallChips();
  }

  /**
   * A special fired (specials.md, On screen): the player's card from the edge away from the
   * ball, whoever called it, a rival's in his club's colours. The tray tile greys at once.
   */
  private showSpecialCard(sp: { side: 'home' | 'away'; slot: number; name: string; who?: string; id: SpecialId; byCoach: boolean; tick: number }): void {
    if (this.finished) return;
    const cam = this.cameras.main;
    const v = cam.worldView;
    const ballX = v.width > 0 ? (this.ball.sprite.x - v.x) / v.width : 0.5;
    const mine = sp.side === (this.live?.coachSide ?? this.live?.planSide ?? 'home');
    const sheet = sp.side === 'home' ? this.home : this.away;
    this.specialCards.show(specialCardView(cardFactsFor(sheet, sp, mine), ballX), sheetPortrait(sheet, sp.who, sp.name));
    this.refreshCallChips();
  }

  /** His plays as the tray shows them (#326): each with the sim's refusal, the one waiting for the play-the-ball, and its worst man's IQ. */
  private playTiles(pb: LivePlayback, side: 'home' | 'away'): TrayPlay[] {
    const pending = pb.pendingPlay(side);
    return pb.playsOf(side).map((play) => {
      const { worst } = pb.playFit(side, play);
      return { play, why: pb.callRefusal(side, 'set-play', play), pending: play === pending, worst: { name: worst.name, iq: worst.iq, short: worst.short } };
    });
  }

  /** A set play waits for the next play-the-ball. The tray closes and the badge names the play. */
  private makePlay(play: PlayId): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback)) return;
    const scrum = pb.scrumDecision;
    if (!scrum && this.trayTapWaits()) return;
    if (pb.call(scrum?.side ?? this.callSide, 'set-play', play) === null) {
      this.madePlay = play;
      this.madePlayAt = pb.tick;
      const name = PLAYS_BY_ID[play].short;
      // The same turn as the click (#825): the banner, the sting and a buzz. The call itself is unchanged.
      this.overlay?.flashCalled?.(name, scrum ? 'scrum' : 'ptb');
      const at = toFieldPt(pb.controlPicture.ball);
      bus.emit('match:play-called', { x: at.fx, y: at.fy });
      haptic('press');
      this.shutTrayCalled(`[data-play="${play}"]`);
    }
    this.refreshCallChips();
  }

  /**
   * A called play came off (#825): pull in on the carrier for a beat. A try already
   * zooms on its own event. Reduced motion leaves the camera where it is.
   */
  private zoomForCalledPlay(how: 'bust' | 'break' | 'try'): void {
    if (how === 'try' || reducedMotion()) return;
    this.beatZoom = ZOOM_DEFAULT + 1;
    this.zoomTarget = this.viewZoom(this.beatZoom);
    this.closeUpUntil = this.time.now + 900;
  }

  // ── What each call did (#366): a tag over COACH for two seconds ──────────
  private callResultEl: HTMLDivElement | null = null;
  private callResultTimer: ReturnType<typeof setTimeout> | null = null;

  /** Show the latest result of a call made by the player. */
  private showCallResult(v: CallVerdict): void {
    if (!this.coachBtn || v.side !== this.callSide || this.finished) return;
    let tag = this.callResultEl;
    if (!tag) {
      tag = document.createElement('div');
      tag.className = 'nrl-mo-call-result';
      tag.setAttribute('role', 'status');
      this.callResultEl = tag;
      mount(tag);
    }
    tag.textContent = callResultText(v);
    tag.toggleAttribute('data-paid', v.paid);
    // Not over the open tray: its rows are where the finger is.
    tag.hidden = this.trayOpen();
    if (this.callResultTimer) clearTimeout(this.callResultTimer);
    this.callResultTimer = setTimeout(() => this.clearCallResult(), CALL_RESULT_MS);
  }

  private clearCallResult(): void {
    if (this.callResultTimer) clearTimeout(this.callResultTimer);
    this.callResultTimer = null;
    this.callResultEl?.remove();
    this.callResultEl = null;
  }

  // ── Key moments (#366): the pill shows the match slowed for one ───────────
  private slowShown: number | null = null;

  /** Slow down for big moments: on unless the player turned it off (an old save has no setting). */
  private keyMomentsOn(): boolean {
    try {
      return keyMomentsOn(getState().settings);
    } catch {
      return true;
    }
  }

  /** The speed a key moment holds the match at pulses in the pill; the chosen one stays yellow. */
  private showSlowed(): void {
    const pb = this.playback;
    const to = pb instanceof LivePlayback && !this.finished ? pb.slowedTo : null;
    if (to === this.slowShown) return;
    this.slowShown = to;
    // One button: it pulses while a key moment holds the match slower than the speed it shows.
    for (const b of this.speedButtons) b.toggleAttribute('data-slow', to !== null && b.dataset.speed !== String(to));
    this.controlsEl?.toggleAttribute('data-slowed', to !== null);
  }

  /** Older parked matches read speed from the career save. */
  private legacyResumeSpeed(): PlaybackSpeed {
    try {
      return playbackSpeedOf(getState().settings.playbackSpeed);
    } catch {
      return LIVE_DEFAULT_SPEED;
    }
  }

  /** The speed playing now, on its one button (SuperCOOKED 40), and the speed a tap goes to, said aloud. */
  private markSpeed(speed: PlaybackSpeed): void {
    for (const b of this.speedButtons) {
      b.dataset.speed = String(speed);
      b.textContent = `${speed}×`;
      b.setAttribute('aria-label', `Speed ×${speed}. Tap for ×${nextSpeed(speed)}`);
      b.title = `Speed ×${speed}: tap for ×${nextSpeed(speed)}`;
    }
  }

  private setSpeed(speed: PlaybackSpeed): void {
    this.playback?.setSpeed(speed);
    this.markSpeed(speed);
    if (this.playback?.canPark()) this.playback.saveProgress();
  }

  // ── Restart kick selection ────────────────────────────────────────────────
  private scuffleCard: BiffHandle | null = null;

  private refreshScuffle(): void {
    const pb = this.playback;
    if (!this.live || this.scuffleCard || this.finished || !(pb instanceof LivePlayback) || this.sheet) return;
    const prompt = pb.scufflePrompt;
    if (!prompt) return;
    pb.hold();
    this.toggleTray(false);
    this.scuffleCard = showBiff({
      prompt, home:this.home, away:this.away, side:this.live?.coachSide ?? this.live?.planSide ?? 'home',
      save:winner => pb.recordScuffle(winner),
      club:getState(), sound:kind => initAudio().playSfx(kind),
      resume:() => { this.scuffleCard = null; pb.release(); },
    });
  }

  private restartCard: PlanCardHandle | null = null;

  private refreshRestartKick(): void {
    const pb = this.playback;
    const kick = pb instanceof LivePlayback ? pb.restartKickPrompt : null;
    if (!kick || this.finished) {
      this.closeRestartKick();
      return;
    }
    if (this.restartCard || this.planCard || this.sheet || !(pb instanceof LivePlayback)) return;
    this.toggleTray(false);
    this.restartCard = showRestartKickCard(kick, (call, lane) => {
      if (pb.chooseRestartKick(call, lane)) this.closeRestartKick();
    }, () => this.openPauseSheet());
  }

  private closeRestartKick(): void {
    this.restartCard?.close();
    this.restartCard = null;
  }

  // ── The intros (docs/specs/match-intros.md): the cards, then the sides run out ──
  /** This match gets them (init). */
  private introOn = false;
  /** The half being opened: its cards, and whether they have had their time. Null once the sides are out. */
  private introState: IntroState | null = null;
  /** The opener still bursting over a run-out. */
  private introBurst: IntroHandle | null = null;

  /** The cards go up with the scene, over whatever art is still to come; the sides wait behind them. */
  private openIntro(): void {
    const live = this.live;
    const mine = live?.planSide ?? live?.coachSide;
    if (!this.introOn || !live || !mine || live.resumeAt) return;
    let view: IntroView;
    try {
      view = matchIntroView(getState(), { fixture: this.fixture, home: this.home, away: this.away, mine, weather: live.weather, knockout: !!live.knockout });
    } catch (err) {
      console.error('no match intro', err); // the match matters more than its opening
      return;
    }
    const state: IntroState = this.introState = { half: 1, final: view.final, cards: null, ready: false };
    state.cards = showMatchIntro(view, { home: this.home, away: this.away },
      { ground: () => this.buildPhase === 'ready', onDone: () => { state.ready = true; this.refreshIntro(); } });
    bus.emit('match:intro', { half: 1, beat: 'cards', leadMs: introMs(view), final: view.final });
  }

  /** The half-time sheet is done with: the score and a word while the break plays out, then they run back on. */
  private openHalfIntro(pb: LivePlayback, side: 'home' | 'away'): void {
    if (!this.introOn || this.finished || this.introState || !pb.armRunOn()) return;
    const state: IntroState = this.introState = { half: 2, final: false, cards: null, ready: true };
    if (pb.getSpeed() >= 4) return; // in a hurry: straight back out
    state.ready = false;
    const s = pb.score;
    const other = side === 'home' ? 'away' : 'home';
    const mine = side === 'home' ? this.home : this.away;
    state.cards = showHalfIntro({
      home: shortName(this.home.name), away: shortName(this.away.name), score: s,
      line: halfLine(s[side], s[other], halfTimeNumbers(pb.recordedEvents, mine.clubId, pb.planFor(side).attack)),
    }, { home: this.home, away: this.away }, { ground: () => true, onDone: () => { state.ready = true; pb.hurryBreak(); this.refreshIntro(); } });
    bus.emit('match:intro', { half: 2, beat: 'cards', leadMs: HALF_INTRO_MS });
  }

  /** Out they come, once the cards have had their time and the pitch is ready. */
  private refreshIntro(): void {
    const intro = this.introState;
    const pb = this.playback;
    if (!intro?.ready || this.buildPhase !== 'ready' || !pb?.runOnStaged) return;
    // The opener bursts over the first seconds of the run, then takes itself down.
    this.introBurst?.close();
    this.introBurst = intro.cards;
    intro.cards?.open();
    intro.cards = null;
    intro.ready = false;
    this.rise(1, RUN_OUT_MS);
    bus.emit('match:intro', { half: intro.half, beat: 'run-out', final: intro.final });
    // A tap on the pitch sends them straight to their spots.
    const tap = (): void => pb.endRunOn();
    pb.startRunOn(() => {
      this.input.off('pointerup', tap);
      this.introState = null;
    });
    this.input.once('pointerup', tap);
  }

  private closeIntro(): void {
    this.introState?.cards?.close();
    this.introState = null;
    this.introBurst?.close();
    this.introBurst = null;
  }

  // ── The plan at the breaks (N11, 3r): the half-time sheet and the Plan chip after a try ──
  private planSide: 'home' | 'away' | null = null;
  private planBtn: HTMLButtonElement | null = null;
  private planCard: PlanCardHandle | null = null;
  /** The half whose break has had its sheet (one a break). */
  private planCardHalf = 0;

  private mountPlanChip(side: 'home' | 'away'): void {
    this.planSide = side;
    const btn = button('Plan ▸', () => this.openPlanCard('Change the plan'), { class: 'nrl-mo-planchip' });
    btn.setAttribute('data-plan', '');
    btn.title = 'Change the plan from the restart';
    btn.hidden = true;
    this.planBtn = btn;
    const slot = this.overlay?.slot?.('plan');
    if (slot) slot.append(btn);
    else mount(btn);
  }

  /** At half-time the sheet comes up by itself, once; after a try the Plan chip shows until the restart is kicked. */
  private refreshPlan(): void {
    const pb = this.playback;
    if (!this.planSide || !(pb instanceof LivePlayback) || this.finished) return;
    const at = pb.breakKind;
    if (this.planBtn) this.planBtn.hidden = at !== 'try' || this.planCard !== null;
    if (at === 'half-time' && !this.planCard && this.planCardHalf !== pb.half) {
      this.planCardHalf = pb.half;
      // Every speed: the sheet waits for the coach (#341).
      this.openPlanCard(pb.half >= 2 ? 'Golden point' : 'Half-time');
    }
  }

  /** The half-time sheet's one line: who leads, possession, legs, his calls. */
  private planSummary(pb: LivePlayback, side: 'home' | 'away'): string {
    const other = side === 'home' ? 'away' : 'home';
    const s = pb.score;
    const margin = s[side] - s[other];
    const lead = margin > 0 ? `You lead by ${margin}` : margin < 0 ? `You trail by ${-margin}` : 'Level';
    const [ph, pa] = this.overlay?.possession?.() ?? [50, 50];
    const legs = (x: 'home' | 'away'): number => Math.round(pb.legs(x) * 100);
    const c = pb.calls;
    const calls = c.made[side] > 0 ? ` · calls ${c.paid[side]}/${c.made[side]}` : '';
    return `${lead} · ${side === 'home' ? ph : pa}% possession · legs ${legs(side)}% v ${legs(other)}%${calls}`;
  }

  /** The Analyst is on the staff (the half-time sheet then says where the other side goes when behind). The lab has no game: no. */
  private analystHired(): boolean {
    try {
      return hasStaff(getState(), 'analyst');
    } catch {
      return false;
    }
  }

  private openPlanCard(head: string): void {
    const pb = this.playback;
    const side = this.planSide;
    if (!(pb instanceof LivePlayback) || !side || this.planCard) return;
    this.sheet?.close();
    this.toggleTray(false);
    pb.hold(true);
    if (this.planBtn) this.planBtn.hidden = true;
    const other = side === 'home' ? 'away' : 'home';
    const s = pb.score;
    const halftimeFixture = head === 'Half-time' ? this.fixture : undefined;
    this.planCard = showPlanCard({
      head,
      score: `${s.home}–${s.away}`,
      summary: this.planSummary(pb, side),
      // How the other side plays (the ladder shows it too, N11); with the Analyst, where they go when behind (§7 #3).
      opponent: {
        name: shortName(other === 'home' ? this.home.name : this.away.name),
        plan: styleLine(pb.planFor(other)),
        behind: this.analystHired() ? whenBehindLine(pb.planFor(other)) : null,
      },
      // The plays taken in (#326), read-only: a change would re-shape a resumed match's sheet.
      plays: halfTimePlaysLine((side === 'home' ? this.home : this.away).plays) ?? undefined,
      go: head === 'Half-time' ? 'Start 2nd half ▸' : head === 'Golden point' ? 'Golden point ▸' : 'Continue ▸',
      tactics: pb.planFor(side),
      roster: (side === 'home' ? this.home : this.away).roster,
      numbers: head === 'Half-time' ? halfTimeNumbers(pb.recordedEvents, (side === 'home' ? this.home : this.away).clubId, pb.planFor(side).attack) : undefined,
      onPick: (t) => {
        const refusal = pb.setTactics(side, t);
        if (halftimeFixture && refusal === null) bus.emit('match:halftime-plan', { fixture: halftimeFixture, action: 'changed' });
        return refusal;
      },
      onDone: () => {
        this.planCard = null;
        if (head === 'Half-time') this.openHalfIntro(pb, side);
        pb.release(true);
      },
    });
    if (halftimeFixture) bus.emit('match:halftime-plan', { fixture: halftimeFixture, action: 'shown' });
  }

  private closePlan(): void {
    const card = this.planCard;
    this.planCard = null;
    card?.close();
    this.planBtn?.remove();
    this.planBtn = null;
  }

  /** The coach's row and tray go (full time, leaving). */
  private removeCoach(): void {
    this.closeScrumTray();
    this.toggleTray(false);
    this.coachBtn?.remove();
    this.coachBtn = null;
    this.callsEl?.remove();
    this.callsEl = null;
  }

  // ── Back to Club: the full-time card's (matchReport.ts); this one only with no match ──
  private mountBackButton(): void {
    // A live match leaves from its full-time card. The lab removes this one; a scene
    // opened with no match (defensive) shows it at once, clear of the dock.
    const btn = button('Back to Club ▸', () => this.exitToGrounds(), { class: 'nrl-btn-primary nrl-match-back' });
    btn.style.position = 'fixed';
    btn.style.left = '0';
    btn.style.right = '0';
    btn.style.margin = '0 auto';
    btn.style.width = 'max-content';
    const playing = this.live !== undefined;
    btn.style.bottom = playing ? 'calc(12px + var(--nrl-safe-b, 0px))' : 'calc(var(--nrl-nav-h, 0px) + 12px)';
    btn.style.zIndex = '20';
    btn.style.display = playing ? 'none' : '';
    this.backBtn = btn;
    mount(btn);
  }

  /** On full time: the winners' end goes up, the controls go, the full-time card has the way out. */
  private onFinished = ({ result }: { result: { homeScore: number; awayScore: number } }): void => {
    if (this.finished) return;
    this.finished = true;
    setMatchBack(null);
    this.clearCallResult();
    if (result.homeScore !== result.awayScore) this.hype(result.homeScore > result.awayScore ? 'home' : 'away', 0.9, 60_000);
    this.removeCoach();
    this.closePlan();
    this.closeRestartKick();
    this.scuffleCard?.close();
    this.scuffleCard = null;
    this.sheet?.close();
    this.disarmSkip();
    if (this.controlsEl) {
      this.controlsEl.remove();
      this.controlsEl = null;
    }
    // The full-time card opened on the same event (it subscribed first). Without one, the old way out.
    if (this.backBtn && !document.querySelector('.nrl-mo-ft')) this.backBtn.style.display = '';
  };

  private exitToGrounds(): void {
    // Playback owns the single 'match:finished' emission (full time or Skip).
    this.scene.start('Grounds');
  }

  /** Persist the live match and return to the club without finishing the week. */
  private saveAndExit(): void {
    const pb = this.playback;
    if (!(pb instanceof LivePlayback) || this.finished) return;
    if (!pb.canPark()) {
      bus.emit('ui:notify', { text: SKIPPING_EXIT_TEXT, kind: 'info', match: true });
      return;
    }
    // Leave only once the record is actually stored. A failed write would hold
    // the week with nothing for Advance Week to resume.
    if (!pb.saveProgress()) {
      bus.emit('ui:notify', { text: MATCH_NOT_SAVED_TEXT, kind: 'danger', match: true });
      return;
    }
    const tick = pb.tick;
    bus.emit('ui:notify', { text: MATCH_SAVED_TEXT, kind: 'success', match: true });
    bus.emit('match:parked', { tick });
    this.scene.start('Grounds');
  }

  /** A beat's authored zoom as the camera's: whole canvas px per art px for this viewport and screen (#627). */
  protected viewZoom(base: number): number {
    const d = screenDensity();
    return zoomForBeat(base, { width: this.cameras.main.width / d, height: this.cameras.main.height / d }, d);
  }

  /** A big moment's close-up is over: back to the default zoom. */
  protected endCloseUp(): void {
    this.closeUpUntil = 0;
    this.beatZoom = ZOOM_DEFAULT;
    this.zoomTarget = this.viewZoom(ZOOM_DEFAULT);
  }

  /** The app is going to the background: a live match records where it is (#73). */
  private saveProgress = (): void => {
    if (this.playback instanceof LivePlayback) this.playback.saveProgress();
  };

  private teardown(): void {
    this.buildToken++;
    bus.off('match:save-progress', this.saveProgress);
    this.scale.off('resize', this.onResize);
    if (this.buildPhase !== 'waiting') this.camController.destroy();
    bus.off('match:finished', this.onFinished);
    this.offCrowd?.();
    this.offCrowd = null;
    this.offZoom?.();
    this.offZoom = null;
    this.tagText = null;
    this.tagActor = null;
    this.marker = null;
    this.markerSide = null;
    this.letters = [];
    setMatchBack(null);
    this.overlay?.destroy();
    this.overlay = null;
    this.controlsLayer?.destroy();
    this.controlsLayer = null;
    if (this.playback instanceof LivePlayback) this.playback.destroy();
    this.playback = null;
    if (this.controlsEl) {
      this.controlsEl.remove();
      this.controlsEl = null;
    }
    this.introOn = false; // closing the half-time sheet below must not open the second half's
    this.closeIntro();
    this.removeCoach();
    this.closePlan();
    this.closeRestartKick();
    this.scuffleCard?.close();
    this.scuffleCard = null;
    this.sheet?.close();
    this.disarmSkip();
    this.settingsWatch?.disconnect();
    this.settingsWatch = null;
    setFullTimeExit(null);
    this.clearCallResult();
    this.specialCards.clear();
    this.slowShown = null;
    this.speedButtons = [];
    if (this.backBtn) {
      this.backBtn.remove(); // DOM overlay persists across scenes (§7) — clean it up.
      this.backBtn = null;
    }
    // Game objects are destroyed by the scene; free the per-fixture textures
    // and animations once they are no longer displayed.
    this.playerFrames?.clear();
    this.playerFrames = null;
    delete this.contact;
    delete this.officials;
    this.crowdBobs = [];
    this.players.home = [];
    this.players.away = [];
    // Deferred a tick so the scene has finished destroying its game objects.
    const art = this.art;
    setTimeout(() => art.destroy(), 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC SURFACE FOR PLAYBACK (structural, src/match/view/livePlayback.ts):
//   scene.fieldToWorld(fx, fy): { x, y }   — sim field coords -> Phaser world.
//   scene.players.home / .away: PlaybackActor[ON_FIELD] — animated player sprites.
//   scene.ball: PlaybackBall              — ball sprite + shadow.
//   scene.cameras.main.shake(...)          — tackle / big-hit shake.
//   scene.homeId                           — which side an event's teamId is.
// ─────────────────────────────────────────────────────────────────────────────
