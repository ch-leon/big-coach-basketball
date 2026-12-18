import { highlight } from './highlights';
import { noise2 } from '../../../art/pixel';
import type { MissSnap, PlayerSnap } from '../../../match/core/snapshot';
import { screenHeading } from '../../../match/view/screenFacing';
import { toFieldPt } from '../../../match/core/field';
import type { Vec } from '../../../match/core/vec';
import type { Project } from './plant';

export type Reaction = 'shoulder' | 'collapse' | 'airWrap' | 'skid' | 'knee' | 'dive' | 'sprawl' | 'stagger' | 'sit' | 'toss' | 'bounce' | 'boot' | 'glass' | 'crater';

export interface MissFrame {
  reaction: Reaction;
  frame: number;
  back: boolean;
  fend: boolean;
  left: boolean;
  x: number;
  y: number;
  ground: boolean;
  highlight?: boolean;
}

/** Keep the low cut and downward palm paired with the corresponding landing. */
export function lowEscape(kind: Reaction) {
  return kind === 'skid' || kind === 'sprawl' || kind === 'sit' || kind === 'bounce' || kind === 'crater';
}

const length: Record<Reaction, number> = {
  shoulder: 16, collapse: 16, airWrap: 16, skid: 14, knee: 14, dive: 18, sprawl: 18, stagger: 14, sit: 15, toss: 19, bounce: 19,
  boot: 24, glass: 23, crater: 23,
};

/** Stable for a direct seek or replay, including when the camera has changed ends. */
export function reactionFor(m: MissSnap): Reaction {
  const step = m.move === 'step';
  const roll = noise2(m.tick, m.carrier.slot, m.carrier.side === 'home' ? 17 : 31);
  // A signature, another win in the same carry, or a full-speed break can earn a highlight.
  if ((m.special || m.consecutive || m.speed >= 7.75) && roll < .28) {
    if (step && roll < .12) return 'boot';
    const glass = step ? roll < .24 : roll < .07;
    return glass ? 'glass' : 'crater';
  }
  const second = noise2(m.tick, m.carrier.slot, 7) < .5;
  if (roll > .76) return step ? (second ? 'skid' : 'knee') : (second ? 'stagger' : 'sit');
  return step ? (second ? 'sprawl' : 'dive') : (second ? 'bounce' : 'toss');
}

const limit = (t: number) => Math.max(0, Math.min(1, t));

/** A miss follows the defender's own momentum. A fend pushes him away from the palm.
 * Project both axes before mirroring. The sim's post-contest slide can run the other way. */
export function missFrame(m: MissSnap, time: number, screenDir: number, actual: Vec, project: Project): MissFrame | undefined {
  const reaction = reactionFor(m);
  const age = time - m.tick, duration = length[reaction];
  if (age < 0 || age >= duration) return;
  const step = m.move === 'step';
  const incoming = screenHeading(m.approachX, m.approachY, screenDir);
  const run = screenHeading(m.runX, m.runY, screenDir);
  const travel = step ? incoming : run;
  const left = step ? incoming.x < 0 : run.x > 0;
  const back = step ? incoming.y < -.28 : run.y > .28;
  const anchor = toFieldPt(m), origin = project(anchor.fx, anchor.fy);
  const short = duration <= 15, big = reaction === 'glass' || reaction === 'crater';
  const stride = step ? (big ? 9 : short ? 10 : 19) : (short ? 13 : 22);
  const slide = stride * (1 - (1 - limit(age / (big ? 3 : short ? 5 : 8))) ** 2);
  const recover = limit((age - duration + 5) / 5);
  const follow = recover * recover * (3 - 2 * recover);
  const x = origin.x + travel.x * slide;
  const y = origin.y + travel.y * slide * .8;
  return {
    reaction, left, back, fend: !step, frame: Math.round(40 * age / duration),
    x: Math.round(x + (actual.x - x) * follow), y: Math.round(y + (actual.y - y) * follow),
    ground: big && age >= 7 && recover === 0,
  };
}

/** Give him two beats to read the show, then close both arms on the empty passing lane.
 * The sim already steers him across. Add a short lunge and settle on his live feet. */
export function emptyTackle(bite: NonNullable<PlayerSnap['dummyBite']>, time: number, screenDir: number,
  actual: Vec): MissFrame | undefined {
  const age = time - bite.startedTick - 2;
  const duration = length.airWrap;
  if (age < 0 || age >= duration) return;
  const toward = screenHeading(0, bite.towardY, screenDir);
  const push = limit((age - 1) / 5), recover = limit((age - 8) / 8);
  const reach = 12 * push * (2 - push) * (1 - recover * recover * (3 - 2 * recover));
  return {
    reaction: 'airWrap', frame: Math.round(40 * age / duration), left: toward.x < 0, back: toward.y < 0,
    x: Math.round(actual.x + toward.x * reach), y: Math.round(actual.y + toward.y * reach),
    fend: false, ground: false,
  };
}

/** A separate ground track lasts through the handoff from the shared contact
 * to the individual player. Never steer a fall from the runner's new position. */
export function fallenTackler(f: NonNullable<PlayerSnap['fall']>, time: number, screenDir: number,
  actual: Vec, project: Project, advantage: number): MissFrame {
  const run = screenHeading(f.runX, f.runY, screenDir);
  const dir = run.x < 0 ? -1 : 1;
  const side = f.behind ? -dir : dir;
  const across = (run.y < 0 ? 1 : -1) * (f.index === 1 ? -1 : 1);
  const point = toFieldPt(f), origin = project(point.fx, point.fy);
  const reaction = f.wrestle ? 'collapse' : 'shoulder';
  const last = length[reaction] - 1;
  const age = Math.max(0, time - f.tick);
  const t = limit((age - f.index * .6) / 5);
  const settle = t * (2 - t);
  // A shrug sends the tackler diagonally out of the running lane. A clinging
  // defender instead folds forward from the hips where he lost his grip.
  const dx = f.wrestle ? -dir * (13 + f.index * 4 + 8 * settle) : side * (13 + (9 + advantage) * settle);
  const dy = across * (f.wrestle ? 1 + 2 * settle : (10 + advantage) * settle);
  const stand = limit((age - (last - 6)) / 6);
  const recover = stand * stand * (3 - 2 * stand);
  const x = origin.x + dx, y = origin.y + dy;
  return {
    highlight: f.index === 0 && highlight(f.wrestle ? 'wrestle' : 'bump', f.tick, f.carrier),
    reaction, frame: Math.round(40 * limit((age - f.index * .6) / (last - f.index * .6))),
    left: f.wrestle ? dir < 0 : side > 0, back: f.wrestle || f.behind ? run.y < 0 : run.y > 0,
    x: Math.round(x + (actual.x - x) * recover), y: Math.round(y + (actual.y - y) * recover),
    ground: false, fend: false,
  };
}
