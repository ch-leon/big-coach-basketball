import { blocking, type Action, type Fight, type Impact, type Player } from './fight';

const clamp = (n:number) => Math.max(0, Math.min(1, n));
const smooth = (t:number) => t * t * (3 - 2 * t);

// All positions are relative to planted boots, facing right. Separate torso,
// elbow and fist tracks keep the fist moving after the shoulder turns.
function pose(chest:number, dip:number, elbowX:number, elbowY:number, fistX:number, fistY:number, step = 0, tilt = 0) {
  return { chest, dip, elbowX, elbowY, fistX, fistY, step, tilt };
}

const stance = pose(.5, 1, -10, 5, -6, -2);
const guard = pose(-1, 2, 3, 2, 7, -9);
const lean = pose(-6, 1, -6, 4, 4, -3, -2, -2);
const recoil = pose(-3, 1, -9, 6, -9, 1, -2, -3);
const pulled = pose(4, 4, -6, 6, -2, 2, 3, 1);
const loads = {
  jab: pose(-1, 1, -9, 3, -6, -4, -1),
  heavy: pose(-3, 2, -12, 0, -10, -8, -2, -1),
  tug: pose(2, 1, -8, 5, -4, -3, 1),
};
const contacts = {
  jab: pose(3, -1, 6, -3, 13, -7, 2, 1),
  heavy: pose(5, 0, 5, -4, 12, -8, 3, 1),
  tug: pose(-3, 3, -10, 4, -9, -4, -2),
};
const follow = {
  jab: pose(2, 0, 3, 1, 10, -6, 1),
  heavy: pose(5, 3, 6, 0, 10, -3, 3, 1),
  tug: pose(-3, 2, -10, 3, -8, -3, -2),
};

function mix<T extends Record<string,number>>(from:T, to:T, amount:number):T {
  const t = smooth(clamp(amount));
  const result = {} as Record<string, number>;
  for (const k in from) result[k] = from[k] + (to[k] - from[k]) * t;
  return result as T;
}

function swing(action: Action, start: Pose) {
  const { age, kind, wind, end } = action;
  const load = loads[kind];
  const contact = contacts[kind];
  const release = Math.min(wind * .76, kind === 'heavy' ? .19 : .13);
  const ready = wind - release;
  if (age < ready) return mix(start, load, age / ready * 1.5);
  if (age < wind) {
    const t = (age - ready) / release;
    const motion = mix(load, contact, t);
    if (kind === 'heavy') {
      motion.fistY -= Math.sin(Math.PI * t) * 7;
      motion.elbowY -= Math.sin(Math.PI * t) * 5;
    }
    return motion;
  }
  const recovery = (age - wind) / (end - wind);
  if (recovery < .34) return mix(contact, follow[kind], (recovery - .08) / .26);
  return mix(follow[kind], stance, (recovery - .34) / .66);
}

function samplePose(p:Player, side:number, state:string, now:number, effect:Impact|null, ending:number) {
  const rhythm = Math.sin(now * 8 + side * 2);
  const idle = { ...stance, dip: 1 + rhythm * .85, fistY: -2 + Math.cos(now * 9 + side) };
  if (state === 'won') {
    const cheer = pose(-1, -1, -10, -2, -9, -12 + rhythm * 2);
    return mix(stance, cheer, (ending - .12) * 3);
  }
  if (state === 'rest') return mix(stance, pose(1, 2, -7, 4, -6, 8, 0, 2), ending * 3);
  if (state === 'hit') return recoil;
  if (p.stun) {
    const yank = effect?.side === side && effect.effect === 'Tug';
    const age = effect?.side === side ? effect.age : .1;
    const tension = yank ? .55 + age * 7 : age * 17;
    return mix(idle, yank ? pulled : recoil, Math.min(tension, p.stun / .11));
  }
  if (p.dodge) return mix(idle, lean, Math.min((.4 - p.dodge) / .09, p.dodge / .13));
  if (p.action) return swing(p.action, p.action.charged ? loads.heavy : idle);
  if (blocking(p)) return mix(idle, guard, p.guardAge / .09);
  if (p.charging) return mix(idle, loads.heavy, (p.chargeAge - .06) / .24);
  return idle;
}

export const mid = 76;
export const soles = 96;
type Pose = ReturnType<typeof pose>;
type Point = {x:number; y:number};
export interface Body {
  dir:number; state:string; pose:Pose; pull:number;
  chest:Point; hip:Point; head:Point; cheek:Point; front:Point; back:Point;
  collar:Point; shoulder:Point; grip:Point; bend:Point; free:Point; elbow:Point; fist:Point;
}
const point = (x:number, y:number) => ({ x: Math.round(x), y: Math.round(y) });

// Work in one pixel grid so either shoulder can drive the other player's
// hand. The grip and the peak of the stretched jersey share a single point.
export function clinchPose(f:Fight, now:number, ending = 0, reach = 1) {
  const players = [f.you, f.cpu];
  const release = f.result ? smooth(clamp(ending * 4)) : 0;
  const rock = Math.sin(now * 4.3) * (1 - release);
  const sway = rock * 3.5 + Math.sin(now * 8.6) * 1.4;
  const shuffle = Math.sin(now * 4.3 - .8) * (1 - release);
  const pair = players.map((p, side) => {
    const dir = side ? -1 : 1;
    const won = f.result === (side ? 'loss' : 'win');
    const state = !p.balance ? 'hit' : won ? 'won' : f.result ? 'rest' : '';
    const pose = samplePose(p, side, state, now, f.effect, ending);
    const brace = (1 - release) * reach;
    const turn = pose.chest + p.lean * 1.6;
    const base = mid - dir * (27 + release * 9 + (1 - reach) * 4);
    const chest = point(base + dir * (turn * 1.65 + brace * 1.5) + sway, 54 + pose.dip * 1.65 + dir * rock * 1.4);
    const hip = point(base + dir * turn * .8 + shuffle * 2, 72 + pose.dip * 1.1);
    const head = point(chest.x + dir * (2 + brace + pose.tilt * 1.5), chest.y - 15);
    const cheek = point(head.x + dir * 12, head.y + 4);
    const action = p.action;
    const pull = action?.kind === 'tug' ? smooth(clamp((action.age / action.wind - .4) / .6)) *
      smooth(clamp((action.end - action.age) / .22)) : 0;
    const step = pose.step * 1.6;
    const weight = dir * shuffle;
    const front = point(base + dir * (13 + Math.max(0, step)) + shuffle * 2,
      soles - 1 - Math.max(0, weight) * (1 - Math.abs(weight)) * 7);
    const back = point(base + dir * (-16 + Math.min(0, step)) + rock * 2,
      soles - Math.max(0, -weight) * (1 - Math.abs(weight)) * 8);
    return { dir, state, pose, chest, hip, head, cheek, front, back, pull,
      collar:chest, shoulder:chest, grip:chest, bend:chest, free:chest, elbow:chest, fist:chest };
  });

  for (const [side, a] of pair.entries()) {
    const b = pair[1 - side];
    // Pin one hand high and one low, so both thumb wraps remain visible.
    const tension = a.dir * rock * 2 + 5 * b.pull;
    a.collar = point(a.chest.x + a.dir * (15 + tension),
      a.chest.y + (side ? 0 : 9) + b.pull * 3);
    a.shoulder = point(a.chest.x + a.dir * 8, a.chest.y + 3);
  }
  for (const [side, a] of pair.entries()) {
    const b = pair[1 - side];
    const { dir, pose, chest } = a;
    const p = players[side];
    const attached = reach * (1 - release);
    const hand = point(chest.x + dir * 14, chest.y + 8);
    a.grip = attached === 1 ? b.collar : mix(hand, b.collar, attached);
    const distance = Math.abs(a.grip.x - a.shoulder.x);
    const bend = Math.max(1, 14 - distance * .36);
    a.bend = point((a.shoulder.x + a.grip.x) / 2 + dir * (side ? 3 : -2),
      (a.shoulder.y + a.grip.y) / 2 + (side ? bend + 2 : -bend * .55));
    a.free = point(chest.x - dir * 9, chest.y + 3);
    a.elbow = point(chest.x + dir * pose.elbowX * 2, chest.y + pose.elbowY * 2);
    a.fist = point(chest.x + dir * pose.fistX * 2, chest.y + pose.fistY * 2);
    const swing = p.action;
    if (!swing || swing.kind === 'tug' || f.result) continue;
    const t = swing.age - swing.wind;
    const atContact = smooth(clamp(1 + t / .08)) * smooth(clamp(1 - (t - .025) / .12));
    const missed = players[1 - side].dodge || (swing.landed && f.effect?.effect === 'Miss');
    if (missed) continue;
    const target = blocking(players[1 - side]) ? point(b.chest.x + b.dir * 16, b.chest.y - 13) : b.cheek;
    const meet = mix(a.fist, target, atContact);
    a.fist = point(meet.x, meet.y);
    const extension = mix(a.elbow, point((a.free.x + a.fist.x) / 2,
      (a.free.y + a.fist.y) / 2 + (swing.kind === 'heavy' ? -4 : 3)), atContact);
    a.elbow = point(extension.x, extension.y);
  }
  return pair;
}
