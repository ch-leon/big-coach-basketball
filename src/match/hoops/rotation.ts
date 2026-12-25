// src/match/hoops/rotation.ts — who is on the floor (spec §6.3): Tight, Standard and Deep are
// how long a starter plays before a planned rest (longer with more Stamina) and how long he
// rests; or a sheet gives each man his minutes, and a place changes hands when it is far enough off them. On top of the plan a man comes off hurt, for tired legs or foul trouble, a blowout is finished by the bench, and
// the starters are back for a close finish. It decides on a whistle, from the state alone:
// no rolls. The man coming off runs to the scorer's table, the new man takes his place
// there and runs on; play waits for them.
import { TICK_S } from '../core/engine';
import { dist, type Vec } from '../core/vec';
import { callsWithout } from './calls';
import type { Side } from './court';
import { HOOPS } from './knobs';
import { send } from './positions';
import { overall, wholeMatch, type Rotation } from './sheets';
import type { SubReason } from './snapshot';
import { emit, sideOf, ticks, type HoopsPlayer, type HoopsState, type Man } from './state';

export const planOf = (r: Rotation): { stint: number; rest: number } => HOOPS.rotation[r];

/** The moment a five is picked for: the quarter it will play in and the time left in that quarter, ticks. */
interface When {
  quarter: number;
  left: number;
}
const isLast = (st: HoopsState, w: When): boolean => w.quarter >= st.clock.quarters;

/** How long `m` plays before his planned rest, ticks: longer with more Stamina. */
const stintOf = (m: Man, stint: number): number => ticks(stint * (1 + HOOPS.rotation.perStamina * Math.max(0, m.sheet.stats.stamina - HOOPS.rotation.fitFrom)));

export const fouledOut = (m: { fouls: number }): boolean => m.fouls >= HOOPS.foul.out;

/** He cannot play on: hurt, or fouled out. */
const done = (m: Man): boolean => m.hurt || fouledOut(m);

/** Too many fouls for now: two in the first half until the break, one short of out until the last quarter. */
export function inTrouble(fouls: number, quarter: number, quarters: number): boolean {
  if (quarter <= quarters / 2 && fouls >= HOOPS.rotation.halfFouls) return true;
  return quarter < quarters && fouls >= HOOPS.foul.out - 1;
}

/** Is it settled: a big margin late in the last quarter? */
export function blowout(st: HoopsState, w: When): boolean {
  const r = HOOPS.rotation;
  return isLast(st, w) && w.left <= ticks(r.blowoutTime) && Math.abs(st.score.home - st.score.away) >= r.blowoutMargin;
}

const isStarter = (m: Man): boolean => m.place < 5;
const sits = (st: HoopsState, m: Man, w: When): boolean => done(m) || inTrouble(m.fouls, w.quarter, st.clock.quarters);

/** The best man on `bench` for `slot`: his own position first, then the nearest one, then the better player. */
function pickFor(slot: number, bench: readonly Man[]): Man | undefined {
  const cost = (m: Man): number => Math.abs((m.place % 5) - slot) * HOOPS.rotation.perPosition - overall(m.sheet);
  return [...bench].sort((a, b) => cost(a) - cost(b) || a.id - b.id)[0];
}

/** How far `m`, on the bench, is ahead of his share of the minutes plan, s: he has them all in before his starter's finish. */
function ahead(m: Man, minutes: readonly number[], w: When): number {
  const c = HOOPS.clock.quarter;
  const whole = wholeMatch();
  const his = minutes[m.place]!;
  const gone = w.quarter * c - w.left * TICK_S;
  const open = whole - Math.min(HOOPS.rotation.finish, (whole - his) / 2);
  return m.played * TICK_S - his * Math.min(1, gone / open);
}

/** To a minutes plan, who should have this place now: its starter or the man behind him. The plan is for the four quarters; overtime is the starter's. */
function dueAt(side: readonly Man[], slot: number, now: Man, minutes: readonly number[], w: When): Man {
  const r = HOOPS.rotation;
  const starter = side.find((m) => m.place === slot)!;
  if (w.quarter > HOOPS.match.quarters) return starter;
  const behind = side.find((m) => m.place === slot + 5)!;
  const [first, second] = [minutes[slot]!, minutes[slot + 5]!];
  const lead = ahead(behind, minutes, w);
  const swing = Math.min(r.swing, second / 2, first / 4);
  // The next whistle is a while off, so he makes way a little before his minutes are up.
  const spent = behind.played * TICK_S >= Math.max(0, second - r.early);
  if (now === starter) return !spent && lead <= -swing ? behind : starter;
  if (now === behind) return spent || lead >= swing ? starter : behind;
  return spent || lead >= 0 ? starter : behind;
}

interface Change {
  p: HoopsPlayer;
  on: Man;
  reason: SubReason;
}

/** The changes `side` wants now. `keep` stays on whatever happens (he is going to the line). */
export function wanted(st: HoopsState, side: Side, w: When, keep: number | null = null): Change[] {
  const r = HOOPS.rotation;
  const plan = planOf(st.rotation[side]);
  const on = sideOf(st, side);
  const bench = st.men.filter((m) => m.side === side && !on.some((p) => p.man === m) && !done(m));
  const out: Change[] = [];
  const change = (p: HoopsPlayer, m: Man | undefined, reason: SubReason): boolean => {
    if (!m) return false;
    out.push({ p, on: m, reason });
    bench.splice(bench.indexOf(m), 1);
    return true;
  };
  const minutes = st.minutes[side];
  const settled = blowout(st, w);
  const closing = !settled && isLast(st, w) && w.left <= ticks(r.finish);
  // The longest on the floor first, so the plan's rests are taken in turn.
  const order = on.filter((p) => p.id !== keep).sort((a, b) => b.man.since - a.man.since || a.slot - b.slot);
  // First the men who cannot stay.
  for (const p of order) {
    const m = p.man;
    const able = bench.filter((b) => !sits(st, b, w));
    if (done(m)) change(p, pickFor(p.slot, able.length ? able : bench), m.hurt ? 'hurt' : 'fouled-out');
    else if (sits(st, m, w)) change(p, pickFor(p.slot, able.filter((b) => b.legs >= r.off)), 'foul-trouble');
  }
  // The plan makes a few changes at a time, rests and returns together; a close finish brings everyone back.
  let planned = 0;
  const room = (): boolean => planned < Math.round(r.atOnce);
  for (const p of order) {
    const m = p.man;
    if (out.some((c) => c.p === p)) continue;
    const able = bench.filter((b) => !sits(st, b, w));
    if (settled) {
      if (isStarter(m)) change(p, pickFor(p.slot, able.filter((b) => !isStarter(b))), 'blowout');
      continue;
    }
    if (m.legs < r.off && change(p, pickFor(p.slot, able.filter((b) => b.legs >= m.legs + r.fresher)), 'legs')) continue;
    // The five he sent on in a timeout are his for the quarter.
    if (st.picked[side] === w.quarter) continue;
    if (minutes) {
      const due = dueAt(st.men.filter((x) => x.side === side), p.slot, m, minutes, w);
      if (due !== m && able.includes(due) && due.legs >= r.off + r.fresher && (isStarter(due) || room()) && change(p, due, 'rotation')) planned++;
      continue;
    }
    if (!isStarter(m)) {
      // His place's starter comes back once he has had his rest, or for a close finish.
      const s = able.find((b) => b.place === p.slot);
      if (s && (closing ? s.legs >= r.off : room() && s.legs >= r.back && s.since >= ticks(plan.rest)) && change(p, s, 'rotation')) planned++;
    } else if (!closing && room() && m.since >= stintOf(m, plan.stint)) {
      if (change(p, pickFor(p.slot, able.filter((b) => !isStarter(b) && b.legs >= r.back)), 'rotation')) planned++;
    }
  }
  return out;
}

/** A whistle: both sides send for their changes (all `but` one, whose coach has picked). */
export function callSubs(st: HoopsState, keep: number | null = null, w: When = { quarter: st.clock.quarter, left: st.clock.game }, but: Side | null = null): void {
  for (const side of ['home', 'away'] as const) {
    if (side === but) continue;
    wanted(st, side, w, keep).forEach((c, k) => st.subs.push({ player: c.p.id, on: c.on.id, reason: c.reason, start: st.tick, at: tableSpot(side, k) }));
  }
}

/**
 * The five their coach picked in a timeout, by position (ids of the twenty). Men already out there change places
 * where they stand, and the rest come on. A pick who cannot play, or is picked twice, leaves the place to the man in
 * it, or to the best man left. They are his five for the rest of the quarter.
 */
export function sendOn(st: HoopsState, side: Side, five: readonly number[]): void {
  const on = sideOf(st, side);
  const used = new Set<Man>();
  const use = (m: Man | undefined): Man | null => {
    if (!m || m.side !== side || done(m) || used.has(m)) return null;
    used.add(m);
    return m;
  };
  const picked = on.map((p) => use(st.men[five[p.slot] ?? -1]));
  const kept = on.map((p, i) => picked[i] ?? use(p.man));
  const left = (): Man[] => st.men.filter((m) => m.side === side && !done(m) && !used.has(m));
  // With nobody left who can play, a man who has plays on.
  const want = on.map((p, i) => kept[i] ?? use(pickFor(p.slot, left())) ?? on.map((q) => q.man).find((m) => !used.has(m) && used.add(m))!);
  // Those who stay go to their new places, and those going off take what is left.
  const was = on.map((p) => ({ man: p.man, body: p.body }));
  const going = was.filter((x) => !used.has(x.man));
  on.forEach((p, i) => Object.assign(p, was.find((x) => x.man === want[i]) ?? going.shift()!));
  on.filter((p, i) => p.man !== want[i]).forEach((p, k) => st.subs.push({ player: p.id, on: want[on.indexOf(p)]!.id, reason: 'coach', start: st.tick, at: tableSpot(side, k) }));
  st.picked[side] = st.clock.quarter;
}

/** Where a side's `k`th change is made: beside the scorer's table, on its own bench's side. */
function tableSpot(side: Side, k: number): Vec {
  const c = HOOPS.court;
  const s = HOOPS.subs;
  return { x: c.length / 2 + (side === 'home' ? -1 : 1) * (s.fromHalf + k * s.apart), y: c.width + s.out };
}

export const leaving = (st: HoopsState, id: number): boolean => st.subs.some((s) => s.player === id);

/** Run the changes on their way; play waits while there are any. After the phase has said where everyone goes. */
export function stepSubs(st: HoopsState): void {
  if (!st.subs.length) return;
  const s = HOOPS.subs;
  st.subs = st.subs.filter((c) => {
    const p = st.players[c.player]!;
    send(p, c.at, HOOPS.move.run, 'sub');
    if (dist(p.body.pos, c.at) > s.reach && st.tick - c.start < ticks(s.by)) return true;
    const off = p.man;
    const on = st.men[c.on]!;
    off.since = 0;
    on.since = 0;
    p.man = on;
    p.flatUntil = 0;
    callsWithout(st, off.id);
    emit(st, 'substitution', p.side, `${st.teams[p.side].name}: #${on.sheet.num} ${on.sheet.name} on for #${off.sheet.num} ${off.sheet.name}${SUB_WORDS[c.reason]}`, { player: p.id, off: off.id, detail: c.reason });
    return false;
  });
}

const SUB_WORDS: Readonly<Record<SubReason, string>> = { hurt: ' (hurt)', 'fouled-out': ' (fouled out)', 'foul-trouble': ' (foul trouble)', legs: ' (tired legs)', rotation: '', blowout: '', coach: '' };
