// A standing man's small movements (#1724): he shifts his weight, looks for the ball, shakes his
// arms out, puts his hands on his hips or points out his man. A pure function of the snapshot and
// each player's own clock, so pause, seek and replay agree. Nothing the sim reads.
import type { PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import { hashString } from '../../../art/match/kit';
import { screenHeading } from '../../../match/view/screenFacing';
import type { CarryPose } from '../chibi/carry';
import { sum, type P } from '../chibi/ink';
import type { PitchPicture } from './pose';

/** Every extra picture a standing man can ask the frame cache for. Shared by all the gestures (#1708). */
export type Stand = 'nearFoot' | 'farFoot' | 'lookAhead' | 'lookBehind' | 'shakeIn' | 'shakeOut'
  | 'hipsUp' | 'hips' | 'pointUp' | 'point';
type Gesture = 'shift' | 'look' | 'shake' | 'hips' | 'point';

export const STANDING = {
  /** The ball is dead and nobody is about to run at him: the whole repertoire. */
  dead: ['restart', 'conversion', 'penalty', 'goal', 'half-time'] as readonly string[],
  /** The ball is live or about to be: a man this far (m) from it may still shift his weight or look across. */
  quiet: ['play', 'ruck', 'tackle', 'scrum', 'set-piece'] as readonly string[],
  quietM: 15,
  /** Slower than this (m/s) on both ticks is standing still, rather than the last step of a run. */
  stillSpeed: .05,
  /** A man's own clock: ticks from one gesture to the next, the shortest and the spread between men. */
  every: 40, spread: 25,
  /** When the ball goes dead the men start their clocks over this many ticks. */
  settle: 22,
  /** Points only at a team-mate this near and far (m). */
  mateM: [4, 25] as readonly [number, number],
} as const;

/** Ticks each gesture takes. He stands and breathes for the rest of his clock. */
const LASTS: Record<Gesture, number> = { shift: 32, look: 22, shake: 18, hips: 30, point: 18 };
const DEAD: readonly Gesture[] = ['shift', 'look', 'shake', 'hips', 'point', 'shift', 'look'];
const WEARY: readonly Gesture[] = ['hips', 'shake', 'shift', 'hips', 'look'];
const QUIET: readonly Gesture[] = ['shift', 'look'];

function beat(g: Gesture, age: number, flip: boolean): Stand | undefined {
  if (g === 'shift') return (age < 17) !== flip ? 'nearFoot' : 'farFoot';
  if (g === 'shake') return Math.floor(age / 3) % 2 ? 'shakeOut' : 'shakeIn';
  if (g === 'look') return;
  const raising = age < 2 || age >= LASTS[g] - 2;
  return g === 'hips' ? raising ? 'hipsUp' : 'hips' : raising ? 'pointUp' : 'point';
}

/** Which way he turns his head to find the ball, or nothing when he is already facing it. */
function look(p: PitchPicture, to: { x: number; y: number }): Stand | undefined {
  if (p.facing === 'side' || Math.abs(to.x) < .35) return;
  return (to.x > 0) !== p.left ? 'lookAhead' : 'lookBehind';
}

/** A team-mate on the side his free arm is on. Never a man with the ball in his hands. */
function mate(p: PitchPicture, player: PlayerSnap, s: Snapshot, screenDir: number): boolean {
  return s.players.some(q => {
    if (q.side !== player.side || q.slot === player.slot || q.absent || q.binned) return false;
    const dx = q.x - player.x, dy = q.y - player.y, far = Math.hypot(dx, dy);
    if (far < STANDING.mateM[0] || far > STANDING.mateM[1]) return false;
    const x = screenHeading(dx, dy, screenDir).x;
    return Math.abs(x) > .6 && x < 0 === p.left;
  });
}

/** Standing pictures that only breathe, bounce, heave or nod. */
const LOOPS: ReadonlySet<PitchPicture['action']> = new Set(['idle', 'carry', 'ready', 'blowing', 'handsOnHead', 'handsOnHips', 'armsFolded']);

/** Reduced motion: anyone on his feet and going nowhere holds one picture, with the ball or without it. */
function held(p: PitchPicture): PitchPicture {
  if (!LOOPS.has(p.action) || (p.strideFrame ?? -1) >= 0) return p;
  const { blink: _blink, breathe: _breathe, ...still } = p;
  // The line coming up as the ball clears the ruck (ready, frame 2) is play, not fidgeting.
  return { ...still, frame: p.action === 'ready' && p.frame === 2 ? 2 : 0 };
}

export function standing(p: PitchPicture, player: PlayerSnap, previous: PlayerSnap | undefined, s: Snapshot,
  screenDir: number, reduced: boolean): PitchPicture {
  if (reduced) return held(p);
  if (p.action !== 'idle' || p.possession) return p;
  if (p.stop || p.lookUp || p.movement || p.turn || player.kick || player.goalKick || player.binned) return p;
  if (player.speed > STANDING.stillSpeed || (previous?.speed ?? 0) > STANDING.stillSpeed) return p;
  const kind = s.phase?.kind ?? '';
  const { ball } = s;
  const dead = STANDING.dead.includes(kind);
  if (!dead && !STANDING.quiet.includes(kind)) return p;
  // Everyone is in the game once a ball is on its way, except a kick for goal or touch: nobody can contest that.
  if (ball.flight && (!dead || kind === 'restart')) return p;
  const dx = ball.x - player.x, dy = ball.y - player.y;
  if (!dead && Math.hypot(dx, dy) < STANDING.quietM) return p;

  const who = `${player.side}/${player.slot}/${p.who}`;
  const own = hashString(who) >>> 7;
  const every = STANDING.every + own % STANDING.spread;
  // A dead ball starts everyone's clock, each man a little after the last, so men already
  // standing begin a gesture at its start. Live phases come and go too fast for that: he keeps his own time.
  const clock = dead ? s.tick - s.phase!.since - (own >>> 5) % STANDING.settle : s.tick + (own >>> 5) % every;
  if (clock < 0) return p;
  const age = clock % every;
  const roll = hashString(`${Math.floor(clock / every)}/${dead ? s.phase!.since : ''}/${who}`) >>> 7;
  const choices = !dead ? QUIET : p.tired ? WEARY : DEAD;
  let gesture = choices[roll % choices.length]!;
  // An arm out from the side with the ball could be read as a call for it (#672).
  const attacking = ball.holder?.side ?? s.attacking;
  if (gesture === 'point' && (!attacking || attacking === player.side || !mate(p, player, s, screenDir))) gesture = 'look';
  const turned = gesture === 'look' ? look(p, screenHeading(dx, dy, screenDir)) : undefined;
  if (gesture === 'look' && !turned) gesture = 'shift';
  if (age >= LASTS[gesture]) return p;
  const stand = turned ?? beat(gesture, age, !!(roll & 256));
  if (!stand) return p;
  // The breath and the blink wait, so a gesture is one picture rather than four.
  const { blink: _, ...rest } = p;
  return { ...rest, frame: 0, stand };
}

function bend(limb: CarryPose['carry'], wrist: P, out: number) {
  const s = limb.shoulder;
  limb.elbow = [(s[0] + wrist[0]) / 2 + out, (s[1] + wrist[1]) / 2 + 2];
  limb.wrist = wrist;
}

/** Move the body over boots that stay where they were. */
export function standPose(q: CarryPose, p: PitchPicture) {
  const { stand } = p;
  if (!stand) return;
  if (stand === 'lookAhead' || stand === 'lookBehind') {
    q.look = stand === 'lookAhead' ? 'ahead' : 'behind';
    return;
  }
  const { carry: near, free: far } = q;
  if (stand === 'nearFoot' || stand === 'farFoot') {
    // The hip rides out over the standing leg and the shoulder on that side drops.
    const side = stand === 'nearFoot' ? -1 : 1;
    const loaded = side < 0 ? q.near : q.far, loose = side < 0 ? q.far : q.near;
    q.hip = sum(q.hip, side * 4, 0);
    for (const leg of [q.near, q.far]) leg.hip = sum(leg.hip, side * 4, 0);
    loaded.knee = sum(loaded.knee, side * 3, 0);
    loose.knee = sum(loose.knee, -side, 2);
    q.neck = sum(q.neck, side * 5, 1);
    for (const arm of [near, far]) {
      const drop = (arm === near) === (side < 0) ? 4 : -1;
      arm.shoulder = sum(arm.shoulder, side * 5, drop);
      arm.elbow = sum(arm.elbow, side * 5, drop);
      arm.wrist = sum(arm.wrist, side * 7, drop);
    }
    return;
  }
  if (stand === 'shakeIn' || stand === 'shakeOut') {
    // Loose wrists flick out from hanging arms, three ticks in and three out.
    const out = stand === 'shakeOut';
    q.neck = sum(q.neck, 0, out ? 0 : 2);
    bend(near, sum(near.shoulder, out ? -15 : -7, out ? 25 : 31), out ? -5 : -3);
    bend(far, sum(far.shoulder, out ? 17 : 9, out ? 25 : 31), out ? 5 : 3);
    q.nearHand = q.farHand = 'palm';
    q.nearAngle = out ? 125 : 95;
    q.freeAngle = out ? 55 : 85;
    return;
  }
  if (stand === 'hips' || stand === 'hipsUp') {
    const up = stand === 'hipsUp';
    bend(near, sum(q.hip, up ? -21 : -16, up ? 4 : -5), up ? -6 : -13);
    bend(far, sum(q.hip, up ? 22 : 16, up ? 4 : -5), up ? 6 : 13);
    return;
  }
  const up = stand === 'pointUp';
  bend(far, sum(far.shoulder, up ? 20 : 32, up ? 16 : -1), 0);
  q.farHand = 'point';
  // The finger is drawn up the page at 0 degrees.
  q.freeAngle = up ? 130 : 88;
}
