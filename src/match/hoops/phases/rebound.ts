// src/match/hoops/phases/rebound.ts — the rebound (spec §5.6). A miss comes off the
// rim and lands where the shot says it should (long shots miss long). Everyone near
// the landing has a claim from Rebounding, height, distance and inside position; one
// roll picks the winner, who goes and gets it. The offence keeps the ball and goes
// again with 7 s on the shot clock; the defence takes it the other way.
import { dist, norm, sub, type Vec } from '../../core/vec';
import { hoopOf, otherSide } from '../court';
import { reboundContest, reboundContested, reboundFoul, type ReboundCandidate } from '../contests';
import { sinCos } from '../exact';
import { HOOPS } from '../knobs';
import { boxOutSpot, send, spotOf, toward } from '../positions';
import { reboundingRating } from '../sheets';
import { attack, cover } from '../tactics';
import { defenceOf, emit, giveBall, markOf, nearest, offenceOf, sideOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { floorFoul } from './foul';
import { enterHalfCourt } from './halfCourt';
import { liveChange, newPossession } from './possession';
import { goAgain } from '../clock';

const PF = 3;
const C = 4;

/** `p`, or the nearest point to it that is not near a line. */
function inBounds(p: Vec): Vec {
  const c = HOOPS.court;
  const m = HOOPS.rebound.inBounds;
  return { x: Math.max(m, Math.min(c.length - m, p.x)), y: Math.max(m, Math.min(c.width - m, p.y)) };
}

/** Where a miss from `shotFrom` comes down: on past the rim, longer for a longer shot, spread by one roll. */
export function caromLanding(st: HoopsState, shotFrom: Vec): Vec {
  const r = HOOPS.rebound;
  const hoop = hoopOf(st.offence);
  const along = norm(sub(hoop, shotFrom));
  const spread = ((st.rng.next() * 2 - 1) * r.caromSpread * Math.PI) / 180;
  const { sin, cos } = sinCos(spread);
  const dirv = { x: along.x * cos - along.y * sin, y: along.x * sin + along.y * cos };
  const len = Math.min(r.caromMax, r.caromBase + r.caromPerM * dist(shotFrom, hoop));
  return inBounds({ x: hoop.x + dirv.x * len, y: hoop.y + dirv.y * len });
}

/** A man's claim on the miss, as the contest sees it. */
function candidates(st: HoopsState, landing: Vec): ReboundCandidate[] {
  const hoop = hoopOf(st.offence);
  return st.players.map((p) => {
    const offence = p.side === st.offence;
    // Inside position: nearer the hoop than the man he is matched with.
    const other = markOf(st, p);
    const inside = dist(p.body.pos, hoop) < dist(other.body.pos, hoop);
    return { offence, rating: reboundingRating(p.sheet.stats), heightCm: p.sheet.heightCm, dist: dist(p.body.pos, landing), inside };
  });
}

export function startRebound(st: HoopsState, shotFrom: Vec): void {
  const r = HOOPS.rebound;
  const hoop = hoopOf(st.offence);
  const landing = caromLanding(st, shotFrom);
  const men = candidates(st, landing);
  const winner = st.players[reboundContest(st.rng.next(), men, attack(st).glass + cover(st).glass)]!;
  // Under a crowd the side that lost it may foul him (§5.8); the whistle goes when he has it.
  const fouled = reboundContested(men) && reboundFoul(st.rng.next());
  st.ball = { kind: 'loose', from: { ...hoop }, to: landing, t0: st.tick, ticks: ticks(r.caromTime), fromLift: HOOPS.court.rimHeight, chaser: winner.id };
  st.phase = { kind: 'rebound', start: st.tick, winner: winner.id, offensive: winner.side === st.offence, long: dist(landing, hoop) >= HOOPS.fastBreak.longM, fouled };
  send(winner, landing, HOOPS.move.crash, 'chase');
}

/**
 * `by` gets a hand to `shooter`'s shot as it leaves him (§5.7). It never reaches the rim, so the shot
 * clock runs on. One roll says which side gets to it, and the nearest of them does.
 */
export function startBlocked(st: HoopsState, by: HoopsPlayer, shooter: HoopsPlayer, from: Vec): void {
  const k = HOOPS.block;
  const away = norm(sub(shooter.body.pos, by.body.pos));
  const { sin, cos } = sinCos(((st.rng.next() * 2 - 1) * k.spread * Math.PI) / 180);
  const far = k.outMin + st.rng.next() * (k.outMax - k.outMin);
  const to = inBounds({ x: from.x + (away.x * cos - away.y * sin) * far, y: from.y + (away.x * sin + away.y * cos) * far });
  const side = st.rng.next() * 100 < k.recovered ? by.side : shooter.side;
  const winner = nearest(sideOf(st, side), to)!.p;
  emit(st, 'block', by.side, `${tag(by)} blocks ${tag(shooter)}`, { player: by.id, to: shooter.id });
  st.clock.shotRunning = true;
  st.ball = { kind: 'loose', from: { ...from }, to, t0: st.tick, ticks: ticks(k.time), fromLift: HOOPS.shot.releaseLift, chaser: winner.id };
  st.phase = { kind: 'rebound', start: st.tick, winner: winner.id, offensive: side === st.offence, long: dist(to, hoopOf(st.offence)) >= HOOPS.fastBreak.longM, fouled: false, blocked: shooter.id };
  send(winner, to, HOOPS.move.crash, 'chase');
}

export function stepRebound(st: HoopsState): void {
  const ph = st.phase;
  const b = st.ball;
  if (ph.kind !== 'rebound' || b.kind !== 'loose') return;
  const r = HOOPS.rebound;
  const m = HOOPS.move;
  let winner = st.players[ph.winner]!;
  // The bigs keep crashing, the guards hold back, the defence keeps its men behind it.
  for (const p of offenceOf(st)) {
    if (p.slot === PF || p.slot === C) send(p, toward(b.to, p.body.pos, r.boxOut), m.crash, 'crash');
    else send(p, spotOf(p.side, p.slot, HOOPS.spots.getBack), m.jog, 'get-back');
  }
  for (const d of defenceOf(st)) send(d, boxOutSpot(st, d), m.guard, 'box-out');
  send(winner, b.to, m.crash, 'chase');
  const landed = st.tick >= b.t0 + b.ticks;
  if (!landed) return;
  if (dist(winner.body.pos, b.to) > r.reach) {
    // Too long getting there: a team-mate who is there takes it.
    const since = st.tick - b.t0 - b.ticks;
    const mate = nearest(sideOf(st, winner.side), b.to)!;
    if (since < ticks(r.gatherBy) || (mate.d > r.reach && since < 3 * ticks(r.gatherBy))) return;
    winner = mate.p;
  }
  giveBall(st, winner);
  const fouler = ph.fouled ? nearest(sideOf(st, otherSide(winner.side)), winner.body.pos)!.p : null;
  if (ph.offensive) {
    emit(st, 'rebound', winner.side, `${tag(winner)} offensive rebound`, { player: winner.id, offensive: true });
    st.fast = false;
    if (ph.blocked === undefined) goAgain(st);
    if (fouler) return floorFoul(st, fouler, winner, 'rebound');
    enterHalfCourt(st, HOOPS.decide.putBackLook);
    return;
  }
  emit(st, 'rebound', winner.side, `${tag(winner)} defensive rebound`, { player: winner.id, offensive: false });
  if (fouler) {
    newPossession(st, winner.side);
    return floorFoul(st, fouler, winner, 'rebound');
  }
  liveChange(st, otherSide(st.offence), ph.long ? 'long-rebound' : 'rebound');
}
