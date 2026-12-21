// src/match/core/snapshot.ts — what the renderer draws: a plain-data picture of
// one tick (BAK-207 §3.1). The view keeps the last two and interpolates between
// them, so drawing never touches live sim state and frame rate can't change an
// outcome. `pose` is a sprite animation name owned by the sport layer.
export type Side = 'home' | 'away';

/** Exact contact participants, in arrival order. Nearby defenders are not joiners. */
export interface ContactPlayer { side: Side; slot: number; who: string }
/** A confirmed pass take and the direction back along its flight. */
export interface InterceptionSnap {
  player: ContactPlayer;
  tick: number;
  fromX: number;
  fromY: number;
}
export const INTERCEPT_TICKS = 4;
export interface DuelPlayer extends ContactPlayer { name: string }
export interface AttackShapeSnap {
  kind: 'spread' | 'pod' | 'edge' | 'back-door'; side: Side; dir: 1 | -1; edge: 1 | -1; startedTick: number; linkSlot?: 4 | 5;
  backDoor?: { caller: ContactPlayer; lead: ContactPlayer; support: ContactPlayer; originY: number };
}
/** Players in a launched move. The runner is carrying the ball or is the target of the actual pass. */
export interface SetPlaySnap {
  runner: ContactPlayer;
  next?: ContactPlayer;
  decoys: ContactPlayer[];
}
/** A pass motion on an open-play carry. The held ball stays with the carrier. */
export interface DummyPassSnap {
  carrier: ContactPlayer;
  receiver: ContactPlayer;
  defender: ContactPlayer;
  startedTick: number;
  untilTick: number;
  towardY: 1 | -1;
  bit: boolean;
}
export interface ContactSnap {
  startedTick: number;
  carrier: ContactPlayer;
  defenders: ContactPlayer[];
  /** Self-contained timing so seeking and fast playback do not lose a join or result. */
  joinedTicks?: number[];
  /** A committed low dive at the carrier's legs. */
  technique?: 'ankle';
  outcome?: 'tackle' | 'big-hit' | 'break-tackle' | 'strip' | 'offload' | 'held-up';
  resolvedTick?: number;
  phaseTick?: number;
  releaseTick?: number;
  /** The flight that actually left this contact, including a lane intercept. */
  offload?: { to: BallFlightSnap['to']; arrivesTick: number };
}

/** A successful open-play step, timed to the jink or the beaten defender's lock. */
export type StepSnap = {
  startedTick: number;
  untilTick: number;
} & ({
  role: 'carrier';
  /** The carrier's across-field jink, in metres. */
  lateral: number;
} | {
  role: 'defender';
  /** Direction from the defender to the carrier before the jink, in field metres. */
  reachX: number;
  reachY: number;
});

/** Presentation facts captured before a won duel stops the defender's body. */
export interface MissSnap {
  move: 'step' | 'fend';
  tick: number;
  x: number; y: number;
  approachX: number; approachY: number;
  runX: number; runY: number;
  carrier: ContactPlayer;
  speed: number;
  special: boolean;
  consecutive: boolean;
}

/** Presentation anchor for a tackler going down after a shoulder bump or a wrestle. */
export interface FallSnap {
  tick: number;
  x: number; y: number;
  runX: number; runY: number;
  carrier: ContactPlayer;
  wrestle: boolean;
  index: number;
  behind: boolean;
}

export interface PlayerSnap {
  side: Side;
  slot: number;
  /** Field metres (see field.ts). */
  x: number;
  y: number;
  /** Animation to show (the view maps it onto its sprite set). */
  pose: string;
  /** Unit heading x component: faces screen-left or -right from this. */
  headX: number;
  headY?: number;
  /** Ground speed m/s. */
  speed: number;
  /** Metres run so far (#630): the view takes the stride from it, so feet advance with distance. Presentation only; the sim never reads it back. */
  odometer?: number;
  /** Who is in this slot (squad id or name), when the sim can swap players: the look he wears. */
  who?: string;
  poseUntil?: number;
  caughtTick?: number;
  /** Presentation facts only; deadlines and outcomes still belong to the sim. */
  step?: StepSnap;
  /** Only the defender drawn out of the line by a successful dummy. */
  dummyBite?: Pick<DummyPassSnap, 'startedTick' | 'towardY'>;
  miss?: MissSnap;
  fall?: FallSnap;
  kick?: {
    startedTick: number; strikeTick: number; untilTick: number; kind: 'punt' | 'grubber' | 'drop';
    /** On kick-offs and goal-line drop-outs the approach heading can still point back at the mark. */
    restartDir?: 1 | -1;
  };
  /**
   * A shot at goal (#669), on the kicker from the tick he is on his spot (`readyTick`) to the end of the
   * conversion: the tick the boot meets the ball (the kick's `startedTick` and `strikeTick`) and the way
   * the posts are along the field (+1 toward x = 100). The view plays his routine between the two. Presentation only.
   */
  goalKick?: { readyTick: number; strikeTick: number; toward: 1 | -1 };
  aerialCatchTick?: number;
  tryTick?: number;
  celebrationTick?: number;
  /** His error (knock-on, spill, stripped), missed goal or sin bin, for a short reaction (#667): reported for REACT_SNAP_TICKS after it. Presentation only. */
  reactTick?: number;
  react?: 'error' | 'miss' | 'bin';
  /** Sprint and gas (BAK-208 §8.2): going flat out this tick, ran his gas dry, gas left 0..1. */
  sprint?: boolean;
  blown?: boolean;
  gas?: number;
  /** Legs left 0..1 (BAK-208 §8): the whole-match fatigue the gas bar sits on top of. */
  legs?: number;
  /** In the sin bin (#71): standing on the touchline, out of the play. */
  binned?: boolean;
  /** A place the side has no man for (a short-handed squad): counted as binned, but not drawn at all. */
  absent?: boolean;
  /** Jogging toward the touchline on spent legs to be interchanged. */
  interchanging?: boolean;
}

/** Ticks a reaction stays on the snapshot (#667): the view holds it for less, once he is free to show it. */
export const REACT_SNAP_TICKS = 40;

/** Current engine flight, already launched. Receiver follows the actual flight, including interceptions. */
export interface BallFlightSnap {
  via: 'pass' | 'kick' | 'roll' | 'bounce';
  from: { x: number; y: number };
  to: { x: number; y: number };
  startedTick: number;
  arrivesTick: number;
  fromLift: number;
  /** Hops of an actual low kick, for drawing the same curve between ticks. */
  grubber?: { peak: number; bounces: number };
  /** Hands the kick actually came off. Kept with that bounce, including after the player moves. */
  spill?: { player: ContactPlayer; x: number; y: number; headX: number; headY: number; contested: boolean };
  receiver?: ContactPlayer;
  /** Written only for an actual pass launch, never used by match decisions. */
  source?: { player: ContactPlayer; headX: number; headY: number; speed: number; odometer: number; legs: number; blown: boolean };
}

export interface BallSnap {
  flight?: BallFlightSnap;
  x: number;
  y: number;
  /** Height above the ground, metres. */
  lift: number;
  /** Who holds it, if anyone. */
  holder: { side: Side; slot: number } | null;
}

/** Presentation timing around the tick a fieldable kick comes down (20 Hz). */
export const BOMB_PLANT_TICKS = 4;
export const BOMB_TAKEOFF_LEAD = 3;
export const BOMB_RECOVERY_TICKS = 5;

export type PlantedPlayer = ContactPlayer & {
  x: number; y: number;
  /** A lone receiver faces the incoming kick even when its landing spot is just behind his feet. */
  headX?: number; headY?: number;
};

export function plantedHeading(plant: PlantedPlayer, at: { x: number; y: number }) {
  return { headX: plant.headX ?? at.x - plant.x, headY: plant.headY ?? at.y - plant.y };
}

export interface HighCatchSnap {
  at: { x: number; y: number };
  plantTick: number;
  arrivesTick: number;
  /** In space there is one fielder. Under pressure the chaser is first, the receiver second. */
  players: [PlantedPlayer] | [PlantedPlayer, PlantedPlayer];
  /** Intended reach at the plant. Possession still comes from the real ball on arrival. */
  primary?: ContactPlayer;
  /** One of the players left reach before the ball came down. */
  releasedTick?: number;
}
export interface BombContestSnap extends HighCatchSnap {
  players: [PlantedPlayer, PlantedPlayer];
}

/** A player has gathered the ball from the turf in open play. These positions only align the picture. */
export interface GroundPickupSnap {
  tick: number;
  at: { x: number; y: number };
  player: ContactPlayer;
  feet: { x: number; y: number };
}

/** The boot touch and gather on a quick tap. The sim keeps ordinary possession throughout. */
export interface QuickTapSnap {
  tick: number;
  player: ContactPlayer;
  dir: 1 | -1;
}
export const QUICK_TAP_PICTURE_TICKS = 12;

/** A try's conversion at the end it attacks. The outcome appears only on the official decision tick. */
export interface ConversionSnap {
  readonly toward: 1 | -1;
  readonly spot: Readonly<{ x: number; y: number }>;
  readonly decision?: Readonly<{ tick: number; good: boolean }>;
}

/** Presentation only. Displacement on the last tick gives facing, and cumulative metres give the jog frame. */
export interface TouchJudgeSnap {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly distance: number;
  readonly alpha: number;
}

/** Keep the cue through the last interpolation into the ordinary carry. */
export const GROUND_PICKUP_TICKS = 6;

/** Something that happened on this tick, for the lab log / commentary. */
export interface SimEvent {
  /** The actor's sheet ID as it was when the event happened. */
  playerId?: string;
  /** Resolved at the contest or actual catch, before a substitute can take the slot. */
  missionPlay?: import('../../sim/events').MissionPlay;
  cardWeekPlay?: import('../league/cardWeekPlay').CardWeekPlay;
  tick: number;
  kind: string;
  /** Commentary line. */
  text: string;
  /** The player the event is about (the tackler for a tackle, the carrier for a bust). */
  side?: Side;
  slot?: number;
  player?: string;
  /** A special skill that made the difference, named for the pop-up ("Dancing Feet II"). */
  trait?: string;
  /** Flavour of the kind (a kick's type: long, bomb, grubber, chip, cross-field). */
  detail?: string;
  /** The receiver's slot, when a cut-out names the man it was thrown to (N15.4). The view draws the line; the sim does not read it. */
  toSlot?: number;
  /** A penalty called back to the original mark after advantage. */
  recalled?: true;
  /** Read-only animation context for this contact outcome. */
  contact?: ContactSnap;
  /** The two actual players in a one-on-one result, for match presentation. */
  duel?: { winner: DuelPlayer; loser: DuelPlayer };
}

/** The outgoing player's feet at the handoff, for the bench picture. */
export interface InterchangeExit {
  side: Side;
  who: string;
  from: { x: number; y: number };
  tick: number;
  tired: 0 | 1 | 2;
}

export const INTERCHANGE_EXIT_TICKS = 230;

export interface Snapshot {
  dummyPass?: DummyPassSnap;
  /** Presentation history for a defender gathering the pass into his return. */
  interception?: InterceptionSnap;
  /** Recently replaced players taking their seats off the field. */
  interchangeExits?: InterchangeExit[];
  /** Actual structure prepared during contact (or a standalone PTB); renderers still use real positions. */
  attackShape?: AttackShapeSnap;
  setPlay?: SetPlaySnap;
  /** The ordinary dummy-half's committed intended recipient, before release. Interceptions/spills can prevent the catch. */
  passCall?: { from: ContactPlayer; to: ContactPlayer; startedTick: number; releasesTick: number };
  tick: number;
  /** Side currently attacking, including passes/kicks in flight and loose balls. View context only. */
  attacking?: Side;
  players: PlayerSnap[];
  ball: BallSnap;
  /** Short visual reach and landing around a contested bomb. Possession comes from the ball. */
  bombContest?: BombContestSnap;
  /** A lone high take, or a pair closing on another fieldable aerial. */
  highCatch?: HighCatchSnap;
  groundPickup?: GroundPickupSnap;
  quickTap?: QuickTapSnap;
  conversion?: ConversionSnap;
  /** The far and near touch judges, in that order at both ends of the pitch. */
  touchJudges?: readonly [TouchJudgeSnap, TouchJudgeSnap];
  /** The referee's current advantage signal, reconstructed on every tick. */
  advantage?: { side: Side; dir: 1 | -1 };
  /** Short state label for the lab readout (phase, set, tackle count...). */
  label: string;
  /** Events emitted on this tick. */
  events: SimEvent[];
  /** Tick of a six-again call during the current passage of play. Presentation only. */
  sixAgainTick?: number;
  /** A wrestle in progress (BAK-208 §8.1): the carrier, the fight left in him (1 → 0) and how many men are on him. */
  wrestle?: WrestleSnap;
  /** Participants in the current contact, including their persistent appearances. */
  contact?: ContactSnap;
  /** The match clock, when the sim keeps one. */
  clock?: ClockSnap;
  /** Points, when the sim keeps score. */
  score?: Record<Side, number>;
  /**
   * The phase of play and the tick it began (#675), so the view can time the whistle's pictures
   * (the walk-off, the huddle before golden point) against it; `golden` once golden point is on.
   * Presentation only: the sim never reads it back.
   */
  phase?: { kind: string; since: number; golden?: boolean };
}

export interface ClockSnap {
  half: number;
  /** Seconds gone in this half. */
  seconds: number;
  /** Match minute from the kick-off (the second half carries on from the first). */
  minute: number;
  /** Time is up: play on until the ball is dead. */
  siren: boolean;
  /** The match is over. */
  finished: boolean;
}

export interface WrestleSnap {
  side: Side;
  slot: number;
  fight: number;
  men: number;
}

/**
 * A copy of `s` that the sim cannot change afterwards: the players, the ball and
 * its holder, the events, the clock, the score and the wrestle are copied a level
 * deep. A replay keeps these after its sim is gone (`replayRange` in engine.ts).
 */
export function copySnapshot(s: Snapshot): Snapshot {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p })),
    ball: { ...s.ball, holder: s.ball.holder ? { ...s.ball.holder } : null },
    events: s.events.map((e) => ({ ...e })),
    ...(s.clock ? { clock: { ...s.clock } } : {}),
    ...(s.score ? { score: { ...s.score } } : {}),
    ...(s.wrestle ? { wrestle: { ...s.wrestle } } : {}),
  };
}
