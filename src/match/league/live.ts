// src/match/league/live.ts — the live Nines set (BAK-207 #85, Phase 1).
//
// One continuous simulation the view draws: kick-off, carries at the gaps in
// the line, defenders committing and tackling when they actually reach the
// carrier, a stats-driven contest (held / big hit / broken / fend / offload),
// tackled → down → play-the-ball → heel → dummy-half → pass, markers and a
// line that retreats 10 m and rushes up again, the last-tackle kick with a
// chase and catch, handovers, errors, tries and the restart. Nothing is
// implied: every transition is something a player physically does on the
// field, and every carry ends in exactly one of tackle / break / error / kick.
//
// Legs (BAK-208 §8, F): every player's energy drains with metres run and
// contact and costs him pace and contest odds when low; a held tackle is a
// wrestle whose length sets the play-the-ball speed. Players cruise and sprint
// only when it matters, spending gas (BAK-208 §8.2, F2).
//
// The match (BAK-207 §5.1, 2a): a clock that runs while the ball is in play,
// two halves with the ends swapped and legs part-restored at half-time, the
// siren and play on to the next dead ball, full time, points. Interchanges
// (2b): after a try the coach takes off his most tired men, who jog to the
// sideline as the fresh ones jog on; at half-time they swap in the sheds.
// Goal kicking (2c): every try is followed by a drop-kick conversion from in
// line with it, and late on a kicker in range with the scores close drops for
// a field goal.
// Touch and dead ball (2d): the ball can go into touch or dead; the side that
// touched it last loses it. Restarts are a play-the-ball 10 m in from touch, a
// tap on the 20 or for a 40/20, or a goal-line drop-out.
// Penalties (2e): ruck offences give six again; offside and high shots give a
// penalty, and the captain takes the shot, taps or kicks for touch.
// Weather, injuries and the ball lost in contact (2f): rain makes the ball
// slippery, wind carries kicks and blows goal kicks off line; a big hit can
// injure, and the hurt man comes off at the next stoppage.
// Sin bins (#71): a penalty can send the offender to the touchline for five
// minutes of match clock; his side plays a man short and stand-ins take his
// duties until he is back.
import { SET_TACKLES } from '../../config';
import type { TeamSheet } from '../../sim/events';
import { TICK_S, type MatchSim } from '../core/engine';
import { speedOf } from '../core/body';
import { CARRY_LIFT, flightAt, landed } from '../core/ball';
import { BENCH } from './bench';
import { GROUND_PICKUP_TICKS, INTERCEPT_TICKS, INTERCHANGE_EXIT_TICKS, QUICK_TAP_PICTURE_TICKS, REACT_SNAP_TICKS, type ClockSnap, type GroundPickupSnap, type PlayerSnap, type Snapshot } from '../core/snapshot';
import type { Vec } from '../core/vec';
import { clockText } from './rules';
import { isSpecialsHold } from './calls';
import type { MatchEventFrame } from './events';
import { goalStrikeTick } from './goals';
import { LIVE } from './live/knobs';
import { LivePositioning } from './live/positioning';
import { CONVERSION_SIGNAL_TICKS, startingTouchJudges, stepTouchJudges } from './live/touchJudges';
import type { LiveOptions, Phase, Player } from './live/types';
export type { ControlInput } from './controls';
export { LIVE, runOn } from './live/knobs';
export type { LiveOptions, PlanInput } from './live/types';

export class LiveSim extends LivePositioning implements MatchSim {
  /**
   * The phase as it stood after the last tick, and the tick it began (#675): presentation only, the sim never
   * reads them. Taken at the first tick, not at the build, so a kick-off set again before play starts (the
   * balance harness's fit fixtures) still began at tick 0.
   */
  private phaseSeen: Phase | null = null;
  private phaseSince = 0;
  /** Retain the real call for the referee picture, including on a seek into the signal. */
  private sixAgainTick: number | undefined;
  private groundPickup?: GroundPickupSnap;
  private touchJudges?: ReturnType<typeof startingTouchJudges>;

  constructor(home: TeamSheet, away: TeamSheet, seed: number, opts: LiveOptions = {}) {
    super(home, away, seed, opts);
    if (opts.touchJudges) this.touchJudges = startingTouchJudges();
  }

  // ── Tick ──────────────────────────────────────────────────────────────────
  step(): void {
    if (this.phaseSeen === null) this.phaseSeen = this.phase;
    if (this.finished) {
      // The last tick's events stay until the next step replaces them. A step
      // after full time replaces them with nothing, so they cannot be recorded again.
      this.events = [];
      return;
    }
    this.observeRivalPlay();
    this.tick++;
    this.events = [];
    if (this.pendingScuffle) this.settleScuffle();
    const beforeSide = this.attacking;
    const beforeTackles = this.tackles;
    // Labs: match controls (Leon, 30 Oct). One pending intent per attacking side.
    while (this.controlRead < this.controlList.length && this.controlList[this.controlRead]!.tick <= this.tick) {
      const c = this.controlList[this.controlRead++]!;
      if (c.tick === this.tick && c.side === this.attacking && (c.kind !== 'kick' || this.tackles === SET_TACKLES - 1)) {
        this.pendingControl[c.side] = c;
        this.cancelRuckDecision();
        // A manual decision can arrive during the AI's wind-up, including its
        // launch tick. Keep the animation lock, but let the input decide the action.
        if (this.phase.kind === 'play' && this.holder()?.side === c.side) this.pendingKick = null;
      }
    }
    // Coach calls due this tick (#73).
    while (this.callRead < this.callList.length && this.callList[this.callRead]!.tick <= this.tick) {
      const c = this.callList[this.callRead++]!;
      // A specials marker is a state from its tick on (read however late); a call is made on its own tick.
      if (isSpecialsHold(c.call)) this.holdSpecials(c.side, c.call);
      else if (c.tick !== this.tick || c.call === 'scrum-delegate') continue;
      else if (c.call === 'special') this.callSpecial(c.side, c.special, c.slot);
      else this.call(c.side, c.call, c.play, c.restartLane);
    }
    // Plan changes due this tick (N11); a new plan comes in as the restart is set.
    while (this.planRead < this.planList.length && this.planList[this.planRead]!.tick <= this.tick) {
      const c = this.planList[this.planRead++]!;
      if (c.tick === this.tick) this.setTactics(c.side, c.tactics);
    }
    if (this.phase.kind === 'restart' && this.phase.from === undefined) this.takeNewPlans();
    // The AI coaches (N9.6) read the play at each play-the-ball.
    if (this.aiCoach.length > 0 && this.phase.kind === 'ruck') for (const s of this.aiCoach) this.aiCall(s);
    // A side going into the chase late (#651) is said, once each time.
    this.watchChase();
    let recovery: { at: Vec; collector: Player } | undefined;
    if (this.phase.kind === 'half-time') this.stepHalfTime(this.phase);
    else if (this.phase.kind !== 'conversion' && this.phase.kind !== 'scrum') {
      this.launchPendingKick();
      this.launchGoal();
      const before = this.ball;
      this.landings();
      const spot = before.kind === 'loose' ? before.pos
        : before.kind === 'flight' && before.via === 'kick' && before.bounces > 0 && landed(before, this.tick) ? before.to : undefined;
      if (spot) {
        const collector = this.holder();
        if (collector?.catchTick === this.tick) recovery = { at: spot, collector };
      }
    }
    switch (this.phase.kind) {
      case 'scrum':
        this.stepScrum(this.phase);
        break;
      case 'restart':
        this.stepRestart(this.phase);
        break;
      case 'play':
        this.stepPlay();
        break;
      case 'tackle':
        this.stepTackle(this.phase);
        break;
      case 'ruck':
        this.stepRuck(this.phase);
        break;
      case 'try':
        this.stepTry(this.phase);
        break;
      case 'conversion':
        this.stepConversion(this.phase);
        break;
      case 'set-piece':
        this.stepSetPiece(this.phase);
        break;
      case 'penalty':
        this.stepPenaltyKick(this.phase);
        break;
      case 'goal':
        this.stepGoal(this.phase);
        break;
      default:
        break;
    }
    if (this.pendingScuffle) return; // The whistle froze the ball and both clocks.
    // Fresh legs (#367): one test a tick, and nothing more, until a coach calls it.
    if (this.freshLegs.home.pending || this.freshLegs.away.pending) this.landFreshLegs();
    this.prepareAttackShape();
    if (this.tick % Math.max(1, Math.round(LIVE.decideEveryTicks)) === 0) this.assignTargets();
    this.move();
    this.restBench();
    this.runClock();
    this.binClock();
    // Whoever has it touched it last (2d: who loses it when it goes out), and the kick in play is over.
    const h = this.holder();
    if (h) {
      this.lastTouch = h.side;
      if (this.kickFrom) this.endKick(h.side, h.body.pos);
    }
    // Observe the grounded recovery after movement, so the art can meet the old ball spot.
    if (recovery && h === recovery.collector && this.phase.kind === 'play') {
      this.groundPickup = { tick: this.tick, at: { ...recovery.at }, player: { side: h.side, slot: h.slot, who: h.key }, feet: { ...h.body.pos } };
    }
    const tap = this.quickTapPicture;
    if (tap && (this.tick >= tap.tick + QUICK_TAP_PICTURE_TICKS || this.phase.kind !== 'play'
      || h?.slot !== tap.player.slot || h.side !== tap.player.side || h.key !== tap.player.who || h.catchTick !== tap.tick || this.locked(h))) {
      this.quickTapPicture = null;
    }
    this.watchLapse(h);
    this.watchLineBreak(h);
    this.stepAdvantage(h);
    this.stepErrorAdvantage();
    this.watchHighCatch();
    this.expireCalls();
    if (this.scripted || this.tucked >= 0) this.tidyPlays();
    const live = this.phase.kind === 'play' || this.phase.kind === 'tackle' || this.phase.kind === 'ruck';
    if (this.attacking !== beforeSide || this.tackles < beforeTackles || !live) {
      this.pendingControl.home = this.pendingControl.away = null;
    }
    if (!live || this.attacking !== beforeSide) this.sixAgainTick = undefined;
    else if (this.events.some((e) => e.kind === 'six-again')) this.sixAgainTick = this.tick;
    if (this.phase !== this.phaseSeen) {
      this.phaseSeen = this.phase;
      this.phaseSince = this.tick;
    }
    this.resolvePairings();
    if (this.touchJudges) this.moveTouchJudges(this.touchJudges);
  }

  private moveTouchJudges(judges: ReturnType<typeof startingTouchJudges>): void {
    const ph = this.phase;
    const decision = this.conversionDecision;
    if (ph.kind === 'conversion' && ph.what === undefined) {
      this.touchJudges = stepTouchJudges(judges, { kind: 'posts', end: this.dirOf(ph.side) });
    } else if (decision && this.phaseSince === decision.decision.tick && this.tick - this.phaseSince < CONVERSION_SIGNAL_TICKS) {
      this.touchJudges = stepTouchJudges(judges, { kind: 'posts', end: decision.toward });
    } else if (ph.kind === 'try' && !this.golden) {
      const toward = this.dirOf(this.players[ph.scorer]!.side);
      this.touchJudges = stepTouchJudges(judges, { kind: 'approach', end: toward, ticksLeft: ph.t0 + LIVE.tryTicks - this.tick });
    } else if (ph.kind === 'half-time' || ph.kind === 'full-time') {
      this.touchJudges = stepTouchJudges(judges, { kind: 'whistle' });
    } else {
      const b = this.ball;
      const ballX = b.kind === 'held' ? this.players[b.by]!.body.pos.x : b.kind === 'flight' ? flightAt(b, this.tick).pos.x : b.pos.x;
      this.touchJudges = stepTouchJudges(judges, { kind: 'track', ballX });
    }
  }

  // ── Snapshot ──────────────────────────────────────────────────────────────
  get matchClock(): ClockSnap {
    return { half: this.half, seconds: this.clockTicks * TICK_S, minute: Math.floor(this.matchSeconds / 60), siren: this.siren, finished: this.finished };
  }

  /** The headless recorder only reads the ball position and the match minute. */
  eventFrame(): MatchEventFrame {
    return { ball: this.ballPos(), clock: this.matchClock };
  }

  snapshot(): Snapshot {
    const b = this.ball; const ph = this.phase;
    const sold = this.soldDummy();
    const live = ph.kind === 'play' || ph.kind === 'tackle' || ph.kind === 'ruck';
    const scorer = ph.kind === 'try' ? this.players[ph.scorer] : undefined;
    // A defender beaten on the way to the line still has to land and get up after the award (#1720).
    const settling = live || ph.kind === 'try';
    // The kick-off flag can outlive its flight. Only the kick that opened
    // this play inherits the restart direction after the pending kick clears.
    const restartKicker = ph.kind === 'play' && this.kickoffUp && b.kind === 'flight'
      && b.via === 'kick' && b.t0 === this.phaseSince ? this.players[this.lastKicker] : undefined;
    const players: PlayerSnap[] = this.players.map((p) => {
      const pending = this.pendingKick && this.players[this.pendingKick.kicker] === p ? this.pendingKick : null;
      const goal = this.pendingGoal && this.players[this.pendingGoal.kicker] === p ? this.pendingGoal : null;
      const startedTick = p.lockUntil - LIVE.kickLockTicks;
      const kick: PlayerSnap['kick'] = p.pose === 'kick' && this.tick < p.poseUntil ? {
        startedTick, untilTick: p.lockUntil,
        strikeTick: pending?.at ?? goal?.at ?? (b.kind === 'flight' && b.via === 'kick' ? b.t0 : startedTick + LIVE.kickContactTicks),
        kind: pending?.kind === 'grubber' || (!pending && b.kind === 'flight' && b.bounces > 0) ? 'grubber'
          : goal || this.goalUp || ph.kind === 'conversion' ? 'drop' : 'punt',
        ...(pending?.kickoff || restartKicker === p ? { restartDir: this.dirOf(p.side) } : {}),
      } : undefined;
      const step = p.visualStep;
      const miss = p.visualMiss;
      // The last few frames return to the moving player. Never cover a new assignment.
      const showingMiss = settling && miss && this.tick - miss.tick < 24 && this.onField(p)
        && p.subFor === null && !(b.kind === 'held' && this.players[b.by] === p)
        && (this.locked(p) ? p.pose === 'tackled' && p.slide?.t0 === miss.tick : p.pose === 'run' || p.pose === 'idle');
      const stepping = live && step && this.tick < step.untilTick && this.onField(p) && (step.role === 'carrier'
        ? ph.kind === 'play' && b.kind === 'held' && this.players[b.by] === p && p.catchTick <= step.startedTick && !this.locked(p)
        : p.pose === 'tackled' && p.slide?.t0 === step.startedTick && p.lockUntil === step.untilTick);
      return {
        side: p.side,
        slot: p.slot,
        x: p.body.pos.x,
        y: p.body.pos.y,
        pose: p.pose,
        headX: p.body.heading.x,
        headY: p.body.heading.y,
        speed: speedOf(p.body),
        odometer: p.odometer,
        // As things stand after the tick: the tick he runs dry he is blown, not sprinting.
        ...(p.sprinting && !p.gas.blown ? { sprint: true } : {}),
        ...(p.gas.blown ? { blown: true } : {}),
        gas: p.gas.gas,
        legs: p.energy,
        who: p.key,
        poseUntil: p.poseUntil,
        caughtTick: p.catchTick,
        ...(sold?.defender === p ? { dummyBite: { startedTick: sold.snap.startedTick, towardY: sold.snap.towardY } } : {}),
        ...(stepping ? { step: { ...step } } : {}),
        ...(showingMiss ? { miss } : {}),
        ...(settling && p.pose === 'down' && this.locked(p) && p.slide?.fall ? { fall: p.slide.fall } : {}),
        ...(kick ? { kick } : {}),
        // A shot at goal (#669): from his spot to the end of the conversion, for the routine and the tee.
        ...(ph.kind === 'conversion' && ph.readyAt > 0 && this.players[ph.kicker] === p
          ? { goalKick: { readyTick: ph.readyAt, strikeTick: goalStrikeTick(ph), toward: this.dirOf(ph.side) } } : {}),
        ...(p.aerialCatchTick !== undefined && p.aerialCatchTick === p.catchTick ? { aerialCatchTick: p.aerialCatchTick } : {}),
        ...(ph.kind === 'try' && scorer === p ? { tryTick: ph.t0 } : {}),
        ...(ph.kind === 'try' && scorer?.side === p.side ? { celebrationTick: ph.t0 } : {}),
        ...(p.react !== null && this.tick - p.react.tick < REACT_SNAP_TICKS ? { reactTick: p.react.tick, react: p.react.kind } : {}),
        ...(p.binUntilS >= 0 ? { binned: true } : {}),
        ...(p.binUntilS === Infinity ? { absent: true } : {}),
        ...(BENCH.impact.on > 0 && p.subFor !== null && !p.hurt ? { interchanging: true } : {}),
      };
    });
    const lastExit = this.visualExits[this.visualExits.length - 1];
    const exits = lastExit && this.tick - lastExit.tick < INTERCHANGE_EXIT_TICKS
      ? this.visualExits.filter(exit => this.tick - exit.tick < INTERCHANGE_EXIT_TICKS)
      : undefined;
    let ball: Snapshot['ball'];
    if (b.kind === 'held') {
      const h = this.players[b.by]!;
      const lying = h.pose === 'tackled' || h.pose === 'down' || h.pose === 'dive';
      ball = { x: h.body.pos.x, y: h.body.pos.y, lift: lying ? 0.3 : CARRY_LIFT, holder: { side: h.side, slot: h.slot } };
    } else if (b.kind === 'flight') {
      const f = flightAt(b, this.tick);
      const receiver = b.receiver === null ? undefined : this.players[b.receiver];
      const spill = b.via === 'bounce' && this.visualSpill?.tick === b.t0 ? this.visualSpill : undefined;
      const launch = b.via === 'pass' && b.t0 <= this.tick && this.tick < b.t0 + b.ticks && this.visualPass?.tick === b.t0 ? this.visualPass : null;
      const source = launch && this.players.find(p => p.side === launch.player.side && p.slot === launch.player.slot && p.key === launch.player.who);
      ball = { x: f.pos.x, y: f.pos.y, lift: f.lift, holder: null, flight: {
        via: b.via, from: { ...b.from }, to: { ...b.to }, startedTick: b.t0, arrivesTick: b.t0 + b.ticks, fromLift: b.fromLift,
        ...(b.via === 'kick' && b.bounces > 0 ? { grubber: { peak: b.peak, bounces: b.bounces } } : {}),
        ...(spill ? { spill: { player: { ...spill.player }, x: spill.x, y: spill.y,
          headX: spill.headX, headY: spill.headY, contested: spill.contested } } : {}),
        ...(receiver ? { receiver: { side: receiver.side, slot: receiver.slot, who: receiver.key } } : {}),
        ...(source && launch ? { source: { player: { ...launch.player }, headX: launch.headX, headY: launch.headY, speed: launch.speed, odometer: launch.odometer, legs: launch.legs, blown: launch.blown } } : {}),
      } };
    } else {
      ball = { x: b.pos.x, y: b.pos.y, lift: 0, holder: null };
    }
    const kind = this.phase.kind;
    const state = kind === 'play' ? `tackle ${Math.min(this.tackles, SET_TACKLES)}/${SET_TACKLES}${this.lastPlay ? ' · last' : ''}` : kind;
    const legs = `legs ${Math.round(this.energyOf('home') * 100)}/${Math.round(this.energyOf('away') * 100)}%`;
    const short = this.players.some((p) => !this.onField(p)) ? ` · ${this.side('home').length} v ${this.side('away').length}` : '';
    const pickup = this.groundPickup;
    const collector = b.kind === 'held' ? this.players[b.by] : undefined;
    const dummy = collector && this.activeDummy(collector);
    const showPickup = pickup && kind === 'play' && this.tick <= pickup.tick + GROUND_PICKUP_TICKS
      && collector?.key === pickup.player.who && collector.side === pickup.player.side && collector.slot === pickup.player.slot
      && collector.catchTick === pickup.tick;
    const decision = this.conversionDecision;
    const conversion = ph.kind === 'conversion' && ph.what === undefined
      ? { toward: this.dirOf(ph.side), spot: { ...ph.spot } }
      : decision && decision.decision.tick === this.phaseSince
        && (ph.kind === 'restart' || ph.kind === 'half-time' || ph.kind === 'full-time') ? decision : undefined;
    const advantage = this.advantage ?? this.errorAdvantage;
    const snap: Snapshot = {
      tick: this.tick,
      attacking: this.attacking,
      players,
      ball,
      ...(dummy ? { dummyPass: { ...dummy.snap, carrier: { ...dummy.snap.carrier }, receiver: { ...dummy.snap.receiver }, defender: { ...dummy.snap.defender } } } : {}),
      ...(showPickup ? { groundPickup: pickup } : {}),
      ...(this.quickTapPicture ? { quickTap: this.quickTapPicture } : {}),
      ...(conversion ? { conversion } : {}),
      ...(this.touchJudges ? { touchJudges: this.touchJudges } : {}),
      ...(exits ? { interchangeExits: exits } : {}),
      ...(advantage ? { advantage: { side: advantage.side, dir: this.dirOf(advantage.side) } } : {}),
      label: `${this.names[this.attacking]} ball · ${state} · ${this.points.home}–${this.points.away} · ${clockText(this.half, this.clockTicks * TICK_S)}${this.siren && (kind === 'play' || kind === 'tackle' || kind === 'ruck') ? ' · siren' : ''} · ${legs}${short}`,
      events: this.events,
      ...(this.sixAgainTick === undefined ? {} : { sixAgainTick: this.sixAgainTick }),
      clock: this.matchClock,
      score: { ...this.points },
      phase: { kind: ph.kind, since: this.phaseSince, ...(this.golden ? { golden: true } : {}) },
    };
    const take = this.visualInterception;
    if (take && this.tick - take.tick < INTERCEPT_TICKS && ph.kind === 'play' && b.kind === 'held') {
      const h = this.players[b.by]!;
      if (h.side === take.player.side && h.slot === take.player.slot && h.key === take.player.who && h.catchTick === take.tick) {
        snap.interception = { ...take, player: { ...take.player } };
      }
    }
    const cue = this.visualHighCatch;
    if (cue) {
      const facts = { ...cue, at: { ...cue.at }, ...(cue.primary ? { primary: { ...cue.primary } } : {}) };
      if (cue.players.length === 2 && this.kickInAir === 'bomb' && !this.kickoffUp) {
        snap.bombContest = { ...facts, players: [{ ...cue.players[0] }, { ...cue.players[1] }] };
      } else {
        snap.highCatch = { ...facts, players: cue.players.length === 2
          ? [{ ...cue.players[0] }, { ...cue.players[1] }] : [{ ...cue.players[0] }] };
      }
    }
    const w = ph.kind === 'tackle' ? ph.wrestle : null;
    if (ph.kind === 'ruck' && ph.decision && this.tick < ph.decision.until && this.ruckReceiver(ph)) {
      const d = ph.decision;
      snap.passCall = { from: { ...d.from }, to: { ...d.to! }, startedTick: d.decidedAt, releasesTick: d.until };
    }
    const shape = this.currentAttackShape();
    if (shape) {
      const {secondPass:_,leadRead:_read,openSide:_wide,backDoor,...choice}=shape;
      snap.attackShape = {...choice,...(backDoor?{backDoor:{originY:backDoor.originY,caller:{...backDoor.caller},lead:{...backDoor.lead},support:{...backDoor.support}}}:{})};
    }
    const script = this.scripted;
    if (script && ph.kind === 'play' && script.side === this.attacking) {
      const runner = script.men[Math.min(script.step, script.men.length) - 1];
      const ballRunner = b.kind === 'held' ? b.by : b.kind === 'flight' && b.via === 'pass' ? b.receiver : null;
      if (runner !== undefined && runner === ballRunner) {
        const ref = (p: Player) => ({ side: p.side, slot: p.slot, who: p.key });
        const free = (p: Player) => this.onField(p) && !this.locked(p) && p.subFor === null;
        const decoys = script.decoys
          .filter(d => !script.men.includes(d.idx) && free(this.players[d.idx]!))
          .map(d => ref(this.players[d.idx]!));
        const nextIndex = script.men[script.step];
        const next = nextIndex === undefined ? undefined : this.players[nextIndex];
        snap.setPlay = { runner: ref(this.players[runner]!), decoys,
          ...(next && next !== this.players[runner] && free(next) ? { next: ref(next) } : {}) };
      }
    }
    const contact = this.visualContact;
    if (contact) {
      const c = this.players.find(p => p.key === contact.carrier.who && p.side === contact.carrier.side && p.slot === contact.carrier.slot);
      const holding = ((ph.kind === 'tackle' && ph.t0 === contact.startedTick) || (ph.kind === 'ruck' && ph.stage !== 'dh' && ph.contactStartedTick === contact.startedTick)) && this.players[ph.carrier] === c;
      const escaping = ph.kind === 'play' && (contact.outcome === 'strip' || contact.outcome === 'break-tackle') && this.tick - contact.resolvedTick! <= 20;
      const offloading = ph.kind === 'play' && contact.outcome === 'offload' && c?.side === this.attacking && this.tick < contact.releaseTick!;
      const heldUp = contact.outcome === 'held-up' && this.tick < contact.releaseTick! && c
        && (ph.kind === 'set-piece' || ph.kind === 'half-time' || ph.kind === 'full-time')
        && contact.defenders.every(d => this.at(d.side, d.slot).key === d.who);
      if (holding || escaping || offloading || heldUp) snap.contact = { ...contact,
        phaseTick: ph.kind === 'ruck' || ph.kind === 'tackle' ? ph.t0 : contact.resolvedTick ?? contact.startedTick,
        ...(ph.kind === 'ruck' && ph.stage !== 'dh' ? { releaseTick: ph.stage === 'down' ? ph.t0 + ph.down : ph.t0 } : {}),
      };
    }
    if (w && ph.kind === 'tackle') {
      const c = this.players[ph.carrier]!;
      snap.wrestle = { side: c.side, slot: c.slot, fight: w.fight0 > 0 ? w.fight / w.fight0 : 0, men: w.men.length };
    }
    return snap;
  }
}
