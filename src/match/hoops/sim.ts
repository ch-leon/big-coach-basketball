// src/match/hoops/sim.ts — the basketball match as a MatchSim for the shared engine:
// one tick runs the clocks, steps the current phase (phases/) and moves every body, and
// the snapshot is a plain-data copy. Deterministic: every roll comes from the one Rng made from the seed.
import { TICK_S, type MatchSim } from '../core/engine';
import type { Vec } from '../core/vec';
import { makeRng } from '../../utils/rng';
import { attackDir, type Side } from './court';
import { makeClocks, runClocks } from './clock';
import { ballPlace } from './ball';
import { moveBodies } from './positions';
import { makeMen, makePlayers, type HoopsState, type Man } from './state';
import { stepFatigue } from './fatigue';
import { drawInjuries, stepInjuries, stopsForHurt } from './injuries';
import { makeCall, makeCalls, stepCalls, type CallInput } from './calls';
import { fouledOut, inTrouble, stepSubs } from './rotation';
import type { HoopsTeamSheet } from './sheets';
import type { ClockView, HoopsSnapshot, ManView } from './snapshot';
import { startTip, stepInterval, stepTip, endQuarter } from './phases/quarter';
import { stepTimeout, takesTimeout } from './phases/timeout';
import { stepInbound } from './phases/inbound';
import { stepBringUp } from './phases/bringUp';
import { stepFastBreak } from './phases/fastBreak';
import { stepHalfCourt } from './phases/halfCourt';
import { stepShot } from './phases/shot';
import { stepRebound } from './phases/rebound';
import { stepLoose } from './phases/loose';
import { stepFreeThrows } from './phases/freeThrows';
import { inPenalty } from './phases/foul';
import { violation } from './phases/turnover';
import { judgePlay } from './plays/run';
import { playView } from './plays/show';

export class HoopsSim implements MatchSim<HoopsSnapshot> {
  readonly state: HoopsState;
  // Presentation history only. A seek can skip building all the early snapshots
  // of a miss. Keep the chaser's distance on each tick until the ball lands.
  private readonly reboundApproach: number[] = [];

  /** `calls` are the coach's, in the order he made them. It is read live, so one can be added as the match is played. */
  constructor(home: HoopsTeamSheet, away: HoopsTeamSheet, seed: number, private readonly calls: readonly CallInput[] = []) {
    const teams: Record<Side, HoopsTeamSheet> = { home, away };
    const men = makeMen(teams);
    this.state = {
      tick: 0,
      rng: makeRng(seed),
      teams,
      players: makePlayers(men),
      men,
      subs: [],
      ball: { kind: 'held', by: 0, dribbling: false },
      offence: 'home',
      score: { home: 0, away: 0 },
      periods: { home: [0], away: [0] },
      clock: makeClocks(),
      swap: null,
      plan: { home: { offence: home.offence, defence: home.defence }, away: { offence: away.offence, defence: away.defence } },
      rotation: { home: home.rotation, away: away.rotation },
      play: null,
      asked: { home: null, away: null },
      shownPlays: { home: {}, away: {} },
      minutes: { home: home.minutes ?? null, away: away.minutes ?? null },
      calls: { home: makeCalls(home.calls), away: makeCalls(away.calls) },
      run: { side: null, points: 0 },
      points: men.map(() => 0),
      picked: { home: null, away: null },
      pressAt: 0,
      pressed: false,
      cameUp: false,
      tipWinner: 'home',
      possession: 0,
      tripAt: null,
      phase: { kind: 'over', start: 0 },
      teamFouls: { home: 0, away: 0 },
      events: [],
      finished: false,
      passes: 0,
      drove: false,
      fast: false,
      caught: null,
    };
    drawInjuries(men, seed);
    startTip(this.state);
  }

  get tick(): number {
    return this.state.tick;
  }
  get finished(): boolean {
    return this.state.finished;
  }

  private ballAt(): Vec {
    const st = this.state;
    return ballPlace(st.ball, st.tick, (id) => st.players[id]!.body).at;
  }

  step(): void {
    const st = this.state;
    if (st.finished) return;
    st.events = [];
    for (const c of this.calls) if (c.tick === st.tick) makeCall(st, c);
    st.tick++;
    const buzzer = runClocks(st);
    // A shot already in the air plays out; the shot's phase ends the quarter when it comes down.
    if (buzzer === 'quarter' && st.ball.kind !== 'shot') endQuarter(st);
    else if (buzzer === 'shot') this.shotClockOut();
    else if (!stopsForHurt(st) && !takesTimeout(st)) this.stepPhase(this.ballAt());
    judgePlay(st);
    stepSubs(st);
    moveBodies(st);
    stepFatigue(st);
    stepInjuries(st);
    stepCalls(st);
    const b = st.ball;
    if (st.phase.kind === 'rebound' && b.kind === 'loose') {
      if (b.t0 === st.tick) this.reboundApproach.length = 0;
      if (st.tick - b.t0 < b.ticks) {
        const at = st.players[b.chaser]!.body.pos;
        this.reboundApproach.push(Math.hypot(b.to.x - at.x, b.to.y - at.y));
      }
    } else this.reboundApproach.length = 0;
  }

  /** Still in the offence's hands (or loose, or between them) when the shot clock runs out. */
  private shotClockOut(): void {
    const st = this.state;
    const b = st.ball;
    const last = b.kind === 'held' ? b.by : b.kind === 'pass' ? b.passer : st.phase.kind === 'loose' ? st.phase.passer : st.phase.kind === 'rebound' ? (st.phase.blocked ?? null) : null;
    if (last !== null) violation(st, st.players[last]!, 'shot-clock', this.ballAt());
  }

  private stepPhase(at: Vec): void {
    const st = this.state;
    switch (st.phase.kind) {
      case 'tip':
        return stepTip(st);
      case 'inbound':
        return stepInbound(st, at);
      case 'bring-up':
        return stepBringUp(st, at);
      case 'fast-break':
        return stepFastBreak(st, at);
      case 'half-court':
        return stepHalfCourt(st, at);
      case 'shot':
        return stepShot(st, at);
      case 'rebound':
        return stepRebound(st);
      case 'loose':
        return stepLoose(st, at);
      case 'free-throws':
        return stepFreeThrows(st);
      case 'interval':
        return stepInterval(st, at);
      case 'timeout':
        return stepTimeout(st);
      case 'over':
        return;
    }
  }

  private clockView(): ClockView {
    const st = this.state;
    const c = st.clock;
    const off = st.phase.kind === 'free-throws' || st.phase.kind === 'tip' || st.phase.kind === 'interval' || st.phase.kind === 'over' || c.game < c.shot;
    return { quarter: c.quarter, quarters: c.quarters, game: c.game * TICK_S, running: c.running, shot: off ? null : c.shot * TICK_S };
  }

  private manView(m: Man): ManView {
    const { quarter, quarters } = this.state.clock;
    return {
      id: m.id,
      side: m.side,
      pos: m.sheet.pos,
      num: m.sheet.num,
      name: m.sheet.name,
      rosterKey: `${this.state.teams[m.side].id}/${m.place}`,
      heightCm: m.sheet.heightCm,
      fouls: m.fouls,
      trouble: inTrouble(m.fouls, quarter, quarters),
      out: fouledOut(m),
      hurt: m.hurt,
      legs: m.legs,
      gas: m.gas,
      played: m.played * TICK_S,
      place: this.state.players.find((p) => p.man === m)?.id ?? null,
    };
  }

  snapshot(): HoopsSnapshot {
    const st = this.state;
    const place = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
    return {
      tick: st.tick,
      events: st.events.map((e) => (e.at ? { ...e, at: { ...e.at } } : { ...e })),
      players: st.players.map((p) => ({
        id: p.id,
        side: p.side,
        slot: p.slot,
        pos: p.sheet.pos,
        num: p.sheet.num,
        name: p.sheet.name,
        at: { ...p.body.pos },
        heading: { ...p.body.heading },
        job: p.job,
        fouls: p.man.fouls,
        man: p.man.id,
      })),
      men: st.men.map((m) => this.manView(m)),
      changes: st.subs.map((c) => ({ player: c.player, on: c.on, at: { ...c.at } })),
      ball: structuredClone(st.ball),
      ...(this.reboundApproach.length && { reboundApproach: this.reboundApproach.slice() }),
      ballAt: place.at,
      ballLift: place.lift,
      score: { ...st.score },
      periods: { home: [...st.periods.home], away: [...st.periods.away] },
      clock: this.clockView(),
      offence: st.offence,
      dir: attackDir(st.offence),
      possession: st.possession,
      play: playView(st),
      phase: st.phase.kind === 'free-throws' ? (st.phase.stage === 'gather' || st.phase.stage === 'flight' ? 'shot' : 'free-throw') : st.phase.kind,
      finished: st.finished,
      teamFouls: { ...st.teamFouls },
      penalty: { home: inPenalty(st, 'home'), away: inPenalty(st, 'away') },
      teams: { home: st.teams.home.name, away: st.teams.away.name },
      calls: structuredClone(st.calls),
    };
  }
}

/** The factory the Runner rebuilds from (seek, reseed, a Flag code). */
export function hoopsFactory(home: HoopsTeamSheet, away: HoopsTeamSheet, calls?: readonly CallInput[]): (seed: number) => HoopsSim {
  return (seed) => new HoopsSim(home, away, seed, calls);
}
