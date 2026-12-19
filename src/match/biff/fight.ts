// BIFF runs on a separate ten-second clock. Only the verdict enters the match.
import type { ChibiLook } from '../../labs/art/chibi/identity';

export type Move = 'tug' | 'jab' | 'heavy';
export type Result = 'win' | 'draw' | 'loss';
export interface Profile extends ChibiLook { name:string; speed:number; power:number }
export interface Action {
  kind:Move; age:number; wind:number; end:number; landed:boolean;
  counter:boolean; repeat:boolean; charged:boolean;
}
export interface Impact { effect:string; kind:Move; side:number; age:number }

// Use the three playtested styles, with each player's own kit and appearance.
export function profile(name:string, look:ChibiLook): Profile {
  const style = look.build === 'lean' ? {speed:1.16, power:.89}
    : look.build === 'stocky' ? {speed:.91, power:1.17} : {speed:1, power:1.04};
  return {...look, name, ...style};
}

export const duration = 10;
export const chargeTime = .34;

const moves = {
  jab: { cost: 18, damage: 14, wind: .145, recovery: .27 },
  heavy: { cost: 31, damage: 30, wind: .32, recovery: .48 },
  tug: { cost: 20, damage: 7, wind: .18, recovery: .29 },
};

function player(profile: Profile) {
  return {
    profile, balance: 100, stamina: 100, move: 0, guard: false,
    action: null as Action | null, stun: 0, dodge: 0, wasBack: false, dodgeCooldown: 0, lean: 0,
    guardBreak: 0, tugCooldown: 0, rest: 0, charging: false, chargeAge: 0,
    guardAge: 0, counter: 0, lastMove: null as Move | null, repeatWindow: 0,
  };
}

export type Player = ReturnType<typeof player>;
export type Fight = ReturnType<typeof createFight>;

export function createFight(mine: Profile, rival: Profile) {
  return {
    you: player(mine), cpu: player(rival), time: duration, result: null as Result | null,
    nextAI: .48, defending: 0, effect: null as Impact | null, anticipating: false as false | Move,
  };
}

export function blocking(p: Player) {
  return p.guard && !p.stun && !p.action && !p.guardBreak && !p.charging;
}

export function attack(p: Player, kind: Move) {
  const move = moves[kind];
  if (p.action || p.stun || p.stamina < move.cost || p.dodge > .13) return false;
  if (kind === 'tug') {
    if (p.tugCooldown) return false;
    p.tugCooldown = 1.45;
  }
  const counter = p.counter > 0 && kind !== 'tug';
  p.counter = 0;
  p.stamina -= move.cost;
  p.rest = .42;
  p.dodge = 0;
  const wind = (counter ? .13 : move.wind) / p.profile.speed;
  const repeat = p.repeatWindow > 0 && kind === p.lastMove && !counter;
  p.lastMove = kind;
  p.repeatWindow = kind === 'heavy' ? 1.55 : .94;
  const charged = kind === 'heavy' && p.chargeAge > .2;
  p.action = { kind, age: 0, wind, end: wind + move.recovery / p.profile.speed, landed: false, counter, repeat, charged };
  return true;
}

function advance(p: Player, dt: number) {
  for (const key of ['stun', 'dodge', 'dodgeCooldown', 'tugCooldown', 'guardBreak', 'rest', 'counter', 'repeatWindow'] as const) {
    p[key] = Math.max(0, p[key] - dt);
  }
  p.guardAge = blocking(p) ? p.guardAge + dt : 0;
  p.chargeAge = p.charging ? p.chargeAge + dt : 0;
  const back = p.move < -.5;
  if (back && !p.wasBack && !p.action && !p.stun && !p.dodgeCooldown && p.stamina >= 10) {
    p.dodge = .38;
    p.dodgeCooldown = .68;
    p.stamina -= 10;
  }
  p.wasBack = back;
  const target = p.stun ? 0 : p.move;
  p.lean += (target - p.lean) * Math.min(1, dt * 17);
  if (p.action) {
    p.action.age += dt;
    if (p.action.age >= p.action.end) p.action = null;
  }
  if (!p.rest && !p.charging) {
    p.stamina = Math.min(100, p.stamina + dt * (blocking(p) ? 10 : 24));
  }
}

function opening(p: Player) {
  p.counter = .74;
  p.stamina = Math.min(100, p.stamina + 12);
  p.repeatWindow = 0;
}

// Each attack crosses its contact frame exactly once, including across a slow frame.
function resolve(fight: Fight, actor: Player, target: Player) {
  const move = actor.action;
  if (!move || move.landed || move.age < move.wind) return;
  move.landed = true;
  const tug = move.kind === 'tug';
  const heavy = move.kind === 'heavy';
  const blocked = blocking(target);
  let effect;
  if (target.dodge && !tug) {
    effect = 'Miss';
    opening(target);
  } else if (blocked && !tug) {
    effect = 'Block';
    target.stamina = Math.max(0, target.stamina - (heavy ? 33 : 16));
    if (!target.stamina) {
      target.guardBreak = .85;
      target.stun = .35;
      effect = 'Guard down';
    } else if (target.guardAge <= .2 || (target === fight.cpu && fight.anticipating)) {
      opening(target);
      effect = 'Parry';
    }
  } else {
    const bonus = move.counter ? 1.35 : actor.lean > .5 ? 1.12 : 1;
    const damage = Math.round(moves[move.kind].damage * actor.profile.power * bonus);
    target.balance = Math.max(0, target.balance - damage);
    effect = tug ? 'Tug' : move.counter ? 'Counter' : heavy ? 'Boom!' : 'Hit';
    target.counter = 0;
    if (tug) {
      target.guardBreak = .86;
      if (blocked) opening(actor);
    }
    // A committed heavy can trade with a jab. A jersey tug interrupts it.
    if (tug || heavy || (!target.action?.counter && target.action?.kind !== 'heavy')) {
      target.stun = tug ? .51 : heavy ? .35 : .15;
      target.action = null;
      target.charging = false;
    }
  }
  fight.effect = { effect, kind: move.kind, side: target === fight.you ? 0 : 1, age: 0 };
  if (target !== fight.cpu || fight.nextAI === Infinity) return;
  if (target.counter > 0) {
    fight.defending = 0;
    fight.nextAI = .055;
    fight.anticipating = false;
  } else if ((move.repeat || heavy && !move.counter) && !target.action && !target.guardBreak && target.stamina > 16) {
    // Commit to the read before the next input. A tug can catch this guard.
    fight.anticipating = move.kind;
    fight.defending = (heavy ? .91 : .72) + target.stun;
    fight.nextAI = fight.defending;
    target.guard = true;
  }
}

// Give the human time to read the rival's shoulder movement.
function windUp(cpu:Player, kind:Move, tell:number) {
  if (!attack(cpu, kind) || !cpu.action) return 0;
  cpu.action.wind += tell;
  cpu.action.end += tell;
  return cpu.action.end;
}

function opponent(f: Fight, dt: number, random: () => number) {
  const { cpu, you } = f;
  f.nextAI -= dt;
  f.defending = Math.max(0, f.defending - dt);
  if (!f.defending) {
    f.anticipating = false;
    cpu.guard = false;
    cpu.move = 0;
  }
  // A second big wind-up is slow enough to see. Lean back as it starts.
  if (f.anticipating === 'heavy' && you.action?.kind === 'heavy' && !you.action.landed &&
      !cpu.stun && !cpu.dodgeCooldown && cpu.stamina >= 10) {
    cpu.move = -1;
    cpu.guard = false;
    f.defending = .42;
    f.anticipating = false;
  }
  if (cpu.action || cpu.stun || f.defending) return;
  if (f.nextAI > 0 || you.counter > 0) return;
  if (cpu.counter) {
    const end = windUp(cpu, cpu.stamina >= 31 ? 'heavy' : 'jab', .19);
    if (end) f.nextAI = end + .3;
    return;
  }
  if (cpu.stamina < 18 || (random() < .23 && !blocking(you))) {
    cpu.guard = true;
    f.defending = .38;
    f.nextAI = .43;
    return;
  }
  const heavyChance = cpu.profile.power > 1.1 ? .72 : cpu.profile.speed > 1.1 ? .28 : .5;
  const kind = blocking(you) && !cpu.tugCooldown && cpu.stamina >= 20 && random() < .8 ? 'tug' :
    cpu.stamina >= 31 && random() < heavyChance ? 'heavy' : 'jab';
  const end = windUp(cpu, kind, kind === 'heavy' ? .29 : .19);
  if (end) f.nextAI = end + .12 + random() * .38;
}

export function step(f: Fight, dt: number, random: () => number) {
  if (f.result) return;
  f.time = Math.max(0, f.time - dt);
  if (f.effect) f.effect.age += dt;
  if (f.nextAI !== Infinity) opponent(f, dt, random);
  advance(f.you, dt);
  advance(f.cpu, dt);
  resolve(f, f.you, f.cpu);
  if (f.cpu.balance) resolve(f, f.cpu, f.you);
  if (f.time <= 1e-6 || !f.you.balance || !f.cpu.balance) {
    const lead = f.you.balance - f.cpu.balance;
    f.result = lead === 0 ? 'draw' : lead > 0 ? 'win' : 'loss';
  }
}
