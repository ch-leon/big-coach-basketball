// src/match/hoops/phases/quarter.ts — the shape of the match (spec §2): the tip-off, the
// buzzer at the end of each quarter, the break between, and full time. The side that
// lost the tip has the ball to open the second quarter, and they alternate from there.
// Both sides attack the same way all match. Level at full time, they play overtimes, each a
// quarter in all but its length, until one ends with a side ahead.
import type { Vec } from '../../core/vec';
import { ballPlace } from '../ball';
import { callsAtBreak } from '../calls';
import { attackDir, otherSide, type Side } from '../court';
import { tipChance } from '../contests';
import { lastPeriod, periodName, periodTicks, stopClocks, touchedIn } from '../clock';
import { restAtBreak } from '../fatigue';
import { sinCos } from '../exact';
import { HOOPS } from '../knobs';
import { send, setShape } from '../positions';
import { callSubs, leaving } from '../rotation';
import { reboundingRating } from '../sheets';
import { emit, inSlot, nearest, scoreLine, sideOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { startBringUp } from './bringUp';
import { sidelineInbound, sidelineSpots } from './inbound';
import { launchPass } from './pass';
import { newPossession } from './possession';

const PG = 0;
const C = 4;

/** Everyone placed for the tip: the centres either side of the ball, the rest around the circle, each beside his man. */
export function startTip(st: HoopsState): void {
  const c = HOOPS.court;
  const t = HOOPS.tip;
  const mid = { x: c.length / 2, y: c.width / 2 };
  for (const p of st.players) {
    const back = -attackDir(p.side);
    if (p.slot === C) p.body.pos = { x: mid.x + back * t.gap, y: mid.y };
    else {
      // Four men a side, from one end of their half of the ring to the other.
      const a = ((p.slot - 1.5) / 3) * Math.PI * 0.8;
      const { sin, cos } = sinCos(a);
      p.body.pos = { x: mid.x + back * cos * t.ring, y: mid.y + sin * t.ring };
    }
    p.target = { ...p.body.pos };
  }
  const men = (['home', 'away'] as const).map((s) => inSlot(st, s, C).sheet).map((s) => ({ rating: reboundingRating(s.stats), heightCm: s.heightCm }));
  const winner = inSlot(st, st.rng.next() < tipChance(men[0]!, men[1]!) ? 'home' : 'away', C);
  st.ball = { kind: 'toss', at: mid, t0: st.tick, ticks: ticks(t.toss) };
  st.phase = { kind: 'tip', start: st.tick, winner: winner.id };
}

export function stepTip(st: HoopsState): void {
  const ph = st.phase;
  const b = st.ball;
  if (ph.kind !== 'tip' || b.kind !== 'toss') return;
  for (const p of st.players) send(p, p.target, HOOPS.move.jog, p.slot === C ? 'jump' : 'space');
  if (st.tick < b.t0 + b.ticks) return;
  const winner = st.players[ph.winner]!;
  st.tipWinner = winner.side;
  emit(st, 'tip-off', winner.side, `Tip-off: ${tag(winner)} wins it for ${st.teams[winner.side].name}`, { player: winner.id, quarter: 1 });
  newPossession(st, winner.side);
  touchedIn(st);
  startBringUp(st);
  launchPass(st, winner, inSlot(st, winner.side, PG), 'tap');
}

/** Who opens quarter `q` (from the second): the side that lost the tip, then turn about. */
export const opensQuarter = (tipWinner: Side, q: number): Side => (q % 2 === 0 ? otherSide(tipWinner) : tipWinner);

const quarterWords = (st: HoopsState): string => {
  const { quarter: q, quarters: n } = st.clock;
  return n % 2 === 0 && q === n / 2 ? 'Half-time' : `End of ${periodName(st.clock, q)}`;
};

/** The side due the ball goes to get it from where it is. */
function dropBall(st: HoopsState, chaser: HoopsPlayer, to: Vec, time: number): void {
  const now = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
  st.ball = { kind: 'loose', from: now.at, to: { ...to }, t0: st.tick, ticks: ticks(time), fromLift: now.lift, chaser: chaser.id };
  send(chaser, to, HOOPS.move.jog, 'chase');
}

/** The buzzer, with no shot in the air. */
export function endQuarter(st: HoopsState): void {
  const c = st.clock;
  stopClocks(st);
  st.fast = false;
  st.tripAt = null;
  const last = lastPeriod(c) && (st.score.home !== st.score.away || HOOPS.clock.overtime <= 0);
  const words = quarterWords(st);
  emit(st, 'quarter-end', st.offence, `${last ? `End of ${periodName(c, c.quarter)}` : words}: ${scoreLine(st)}`, { quarter: c.quarter, ...(words === 'Half-time' && !last ? { detail: 'half-time' } : {}) });
  if (last) {
    st.finished = true;
    if (st.ball.kind === 'shot') dropBall(st, nearest(sideOf(st, otherSide(st.offence)), st.ball.to)!.p, st.ball.to, HOOPS.inbound.netDrop);
    st.phase = { kind: 'over', start: st.tick };
    const { home, away } = st.score;
    emit(st, 'end', home >= away ? 'home' : 'away', home === away ? `Full time, all square: ${scoreLine(st)}` : `Full time: ${scoreLine(st)}`, { quarter: c.quarter });
    return;
  }
  const change = changePlans(st);
  restAtBreak(st, c.quarters % 2 === 0 && c.quarter === c.quarters / 2);
  callSubs(st, null, { quarter: c.quarter + 1, left: periodTicks(c, c.quarter + 1) });
  const next = opensQuarter(st.tipWinner, c.quarter + 1);
  st.offence = next;
  const { out } = sidelineSpots(next, halfWay());
  dropBall(st, ballMan(st, next, out), out, HOOPS.clock.interval);
  st.phase = { kind: 'interval', start: st.tick, ...(change ? { change } : {}) };
}

/** What the coaches settled on before the match for this break (§6.3): the plan for being behind first, else the break's own. The side that turned to the first, if one did. */
function changePlans(st: HoopsState): Side | null {
  let turned: Side | null = null;
  for (const side of ['home', 'away'] as const) {
    const { breaks, behind } = st.teams[side];
    const down = st.score[otherSide(side)] - st.score[side];
    const to = behind && down >= behind.by ? behind : breaks?.[st.clock.quarter - 1];
    if (!to) continue;
    const was = st.plan[side];
    st.plan[side] = { offence: to.offence ?? st.plan[side].offence, defence: to.defence ?? st.plan[side].defence };
    if (to.rotation) {
      st.rotation[side] = to.rotation;
      st.minutes[side] = null;
    }
    const { offence, defence } = st.plan[side];
    if (to === behind && (offence !== was.offence || defence !== was.defence)) turned = side;
  }
  return turned;
}

/** The man who goes for a dead ball at `at`: the nearest who is not the point guard, nor on his way off. */
const ballMan = (st: HoopsState, side: Side, at: Vec): HoopsPlayer => {
  const men = sideOf(st, side).filter((p) => p.slot !== PG);
  const staying = men.filter((p) => !leaving(st, p.id));
  return nearest(staying.length ? staying : men, at)!.p;
};

const halfWay = (): Vec => ({ x: HOOPS.court.length / 2, y: 0 });

/** The break: both sides walk to where the next quarter starts. */
export function stepInterval(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  const b = st.ball;
  if (ph.kind !== 'interval' || b.kind !== 'loose') return;
  setShape(st, ballAt, new Set([b.chaser]));
  send(st.players[b.chaser]!, b.to, HOOPS.move.jog, 'chase');
  if (st.subs.length || st.tick - ph.start < ticks(HOOPS.clock.interval)) return;
  const c = st.clock;
  c.quarter++;
  callsAtBreak(st, c.quarter);
  c.game = periodTicks(c, c.quarter);
  // The team fouls start again with the second half.
  if (c.quarters % 2 === 0 && c.quarter === c.quarters / 2 + 1) st.teamFouls = { home: 0, away: 0 };
  st.periods.home.push(0);
  st.periods.away.push(0);
  emit(st, 'quarter-start', st.offence, `${c.quarter > c.quarters ? 'Overtime' : periodName(c, c.quarter)} starts`, { quarter: c.quarter, ...(ph.change ? { change: { side: ph.change, ...st.plan[ph.change] } } : {}) });
  newPossession(st, st.offence);
  sidelineInbound(st, st.offence, halfWay());
}
