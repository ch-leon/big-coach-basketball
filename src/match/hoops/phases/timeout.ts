// src/match/hoops/phases/timeout.ts — a timeout (spec §8). It is taken as soon as play allows: by the side
// with the ball while it is in hand and nothing is on, by either on a dead ball. The clocks stop, both fives
// go to their benches and get a little of their legs back, the other side's run is over, and the coach's
// change of plan, his five and his set play take effect. The side with the ball puts it in from the side.
import type { Vec } from '../../core/vec';
import { ballPlace } from '../ball';
import { mustShoot, lastPeriod, stopClocks } from '../clock';
import { attackDir, fromBaseline, otherSide, type Side } from '../court';
import { HOOPS } from '../knobs';
import { send } from '../positions';
import { askForPlay, bestPlay } from '../plays/run';
import { callSubs, sendOn } from '../rotation';
import type { PlanChange } from '../sheets';
import { emit, holder, nearest, sideOf, ticks, type HoopsState } from '../state';
import { sidelineInbound, sidelineSpots } from './inbound';

/** Can `side` stop it now? */
function allows(st: HoopsState, side: Side): boolean {
  const ph = st.phase;
  if (st.subs.length) return false;
  if (ph.kind === 'inbound') return st.ball.kind !== 'pass' && (side === st.offence || !st.clock.running);
  if (side !== st.offence || !holder(st) || mustShoot(st)) return false;
  return ph.kind === 'bring-up' || (ph.kind === 'half-court' && !ph.drive && !ph.post);
}

/** A timeout that has been asked for, if this is the moment. True when it has been taken. */
export function takesTimeout(st: HoopsState): boolean {
  for (const side of [st.offence, otherSide(st.offence)]) {
    const c = st.calls[side];
    const ask = c?.asked;
    if (!ask || !allows(st, side)) continue;
    c.asked = null;
    c.timeouts--;
    start(st, side, ask.plan, ask.five);
    // He draws one up. A coach the match plays for takes the one that suits his five.
    const play = ask.play ?? (c.allow.auto ? bestPlay(st, side) : undefined);
    if (play) askForPlay(st, play, side);
    return true;
  }
  return false;
}

function start(st: HoopsState, side: Side, plan?: PlanChange, five?: readonly number[]): void {
  const t = HOOPS.call.timeout;
  stopClocks(st);
  st.tripAt = null;
  st.fast = false;
  st.drove = false;
  const b = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
  if (five) sendOn(st, side, five);
  // With the match nearly gone it comes up the floor.
  const up = lastPeriod(st.clock) && st.clock.game <= ticks(t.advanceFrom);
  const at = up ? fromBaseline(attackDir(st.offence), t.advanceTo, 0) : { ...b.at };
  const { out } = sidelineSpots(st.offence, at);
  st.ball = { kind: 'loose', from: b.at, to: out, t0: st.tick, ticks: ticks(HOOPS.inbound.whistle), fromLift: b.lift, chaser: nearest(sideOf(st, st.offence).filter((p) => p.slot !== 0), out)!.p.id };
  st.phase = { kind: 'timeout', start: st.tick, side, at };
  emit(st, 'timeout', side, `Timeout, ${st.teams[side].name}`);
  for (const p of st.players) {
    p.man.legs = Math.min(100, p.man.legs + t.legs);
    p.man.gas = 100;
  }
  if (st.run.side !== side) st.run = { side: null, points: 0 };
  if (plan) {
    st.plan[side] = { offence: plan.offence ?? st.plan[side].offence, defence: plan.defence ?? st.plan[side].defence };
    if (plan.rotation) {
      st.rotation[side] = plan.rotation;
      st.minutes[side] = null;
    }
  }
  callSubs(st, null, undefined, five ? side : null);
}

/** Where a man stands in his huddle: a ring in front of his own bench. */
function huddle(side: Side, slot: number): Vec {
  const t = HOOPS.call.timeout;
  const c = HOOPS.court;
  const mid = { x: c.length / 2 + (side === 'home' ? -1 : 1) * t.fromHalf, y: c.width - t.inFrom };
  const ring = [[0, -1], [1, -0.3], [0.6, 0.8], [-0.6, 0.8], [-1, -0.3]] as const;
  return { x: mid.x + ring[slot]![0] * t.ring, y: mid.y + ring[slot]![1] * t.ring };
}

export function stepTimeout(st: HoopsState): void {
  const ph = st.phase;
  if (ph.kind !== 'timeout') return;
  for (const p of st.players) send(p, huddle(p.side, p.slot), HOOPS.move.jog, 'space');
  if (st.subs.length || st.tick - ph.start < ticks(HOOPS.call.timeout.lasts)) return;
  sidelineInbound(st, st.offence, ph.at);
}
