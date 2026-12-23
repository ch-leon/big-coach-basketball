import { controlAim, controlKickBand, controlReceiver } from '../controls';
import { SET_TACKLES } from '../../../config';
import { TICK_S } from '../../core/engine';
import { FIELD_LENGTH, FIELD_WIDTH, MID_Y, inGoal, lineM } from '../../core/field';
import { speedOf } from '../../core/body';
import { add, clamp, dist, dot, norm, sub, type Vec } from '../../core/vec';
import type { DummyPassSnap } from '../../core/snapshot';
import { angleFrom, stepChance, type Situation } from '../contest';
import { FIVE_EIGHTH, KICKER, PLAYERS, ROLES } from '../roles';
import { CLOSE_ATTACK_KICK_M, LONG_KICK, MAX_LAT_M, RUN_CLOSE_M, RUN_IT_CHANCE, RUN_IT_ZONE_M, WING_BOMB, bombTarget, chipTarget, chooseKick, crossFieldTarget, grubberTarget, kickTarget, longKickTarget, pickReceiver, pickReceiverWeighted, type KickChoice } from '../tactics';
import { zoneOf, type AttackPlan } from '../presets';
import { LAST_TACKLE, chooseLastPlay, earlyKickChance, lastTackleWeights, protectOnLast, type LastTackleRead } from '../lastTackle';
import { CHASE, chaseLastWeights } from '../chase';
import { FINISHER_M, TRAIT_PTS, announce, bootMult, stepTraits } from '../traits';
import { traitBoost, type TraitInstance } from '../../../data/traits';
import { tiredness } from '../fatigue';
import { HELD_UP, WRESTLE, ruckTicks } from '../wrestle';
import { GOALS } from '../goals';
import { PENALTY } from '../penalties';
import { CALLS } from '../calls';
import { bombPeak } from '../kickContest';
import { FORTY_TWENTY_ENABLED, FORTY_TWENTY_FROM_M, FORTY_TWENTY_INTO_M, TOUCH, inOwnInGoal } from '../touch';
import { BIN } from '../sinbin';
import { PLAYS, livePlay } from '../plays';
import { WEATHER, puntCarry } from '../weather';
import { SHAPES, openSideOf, type AttackingShape } from '../attackingShapes';
import { LIVE } from './knobs';
import { GOAL_LINE_STAND } from '../goalLineStand';
import { other, type Player, type Phase, type PendingKick } from './types';
import { LiveKicks } from './kicks';

export abstract class LivePlay extends LiveKicks {
  private dummyPass: { carrier: Player; defender: Player; catchTick: number; snap: DummyPassSnap; target: Vec } | null = null;

  protected activeDummy(h: Player) {
    const dummy = this.dummyPass;
    return dummy && dummy.carrier === h && dummy.catchTick === h.catchTick && this.tick < dummy.snap.untilTick
      && this.phase.kind === 'play' && h.side === this.attacking && !this.pendingGoal && !this.pendingKick && !this.locked(h) ? dummy : null;
  }

  /** The failed wrap can outlast the carrier's pass fake, and the try he scores from it. It never prolongs steering. */
  protected soldDummy() {
    const d = this.dummyPass;
    if (!d?.snap.bit || this.tick - d.snap.startedTick >= 18 || (this.phase.kind !== 'play' && this.phase.kind !== 'try')
      || this.holder() !== d.carrier || d.carrier.catchTick !== d.catchTick || this.locked(d.defender)
      || d.defender.subFor !== null || !this.onField(d.defender) || d.defender.key !== d.snap.defender.who) return;
    return d;
  }

  private shapeDummy(h: Player, to: Player, d: Player, roll: number): void {
    const dy = to.body.pos.y - h.body.pos.y;
    const towardY = dy < 0 ? -1 : 1;
    if (Math.abs(dy) < LIVE.dummyWidthM || (to.body.pos.y - d.body.pos.y) * towardY <= 0
      || (d.body.pos.x - h.body.pos.x) * this.dir <= 0) return;
    const skill = (h.stats.handling + h.stats.footyIQ) / 2;
    const bit = roll < clamp(LIVE.dummyBiteBase + (skill - d.stats.footyIQ) * LIVE.dummyReadPerPoint, 0, 1);
    this.dummyPass = { carrier: h, defender: d, catchTick: h.catchTick,
      snap: {
        carrier: { side: h.side, slot: h.slot, who: h.key },
        receiver: { side: to.side, slot: to.slot, who: to.key },
        defender: { side: d.side, slot: d.slot, who: d.key },
        startedTick: this.tick, untilTick: this.tick + LIVE.dummyTicks, towardY, bit,
      },
      target: { x: d.body.pos.x, y: clamp(d.body.pos.y + towardY * LIVE.dummyShadeM, 0.5, FIELD_WIDTH - 0.5) },
    };
    this.emit('dummy-pass', bit ? `${h.name} sells the dummy to ${d.name}` : `${d.name} stays square as ${h.name} shapes to pass`, h);
    this.events[this.events.length - 1]!.detail = bit ? 'bite' : 'square';
  }

  protected stepPlay(): void {
    const h = this.holder();
    if (!h || this.locked(h)) return;
    if (h.side !== this.attacking) {
      // Defender has it (an intercept / pickup path) — it's his side's ball now.
      this.turnover();
      return;
    }
    this.recordPropCarry(h);
    // Try: over the line with the ball. With nobody near him he goes round
    // under the posts for the five-point bonus try first (Nines).
    if (inGoal(h.body.pos, this.dir) || (this.dir > 0 ? h.body.pos.x >= FIELD_LENGTH : h.body.pos.x <= 0)) {
      // Carried over this tick with men on him: they may hold him up (#652).
      if (HELD_UP.on === 1 && this.overLineAt < 0 && this.carriedOver(h) && this.heldUpAtLine(h)) return;
      if (!this.goForBonus(h)) {
        this.score(h);
        return;
      }
      if (this.overLineAt < 0) this.overLineAt = this.tick;
      return;
    }
    this.overLineAt = -1;
    const defenders = this.side(other(this.attacking));
    // Ball-watching (#1203): the line counts him on his man, but he makes no tackle; everything below reads the real tacklers.
    const committed = this.realTacklers(this.committed(h, defenders));
    const nearest = committed[0];
    const nearD = nearest ? dist(nearest.body.pos, h.body.pos) : Infinity;

    const intent = this.pendingControl[this.attacking];
    if (intent) {
      if (this.phase.kind === 'play' && this.phase.shape?.openSide) this.phase.shape = null;
      this.endKickReturn();
      if (this.scripted?.by === 'star') this.scripted = null;
      if (intent.kind === 'kick') {
        this.pendingControl[this.attacking] = null;
        if (this.tackles === SET_TACKLES - 1) {
          const length = intent.aim ? dist(h.body.pos, intent.aim) : 0;
          const kind = controlKickBand(length, LIVE.controlsChipFromM, LIVE.controlsBombFromM, this.toLine(h));
          this.pendingKick = this.planKick(h, kind, intent.aim);
          this.lock(h, 'kick', LIVE.kickLockTicks);
          return;
        }
      } else if ((intent.kind === 'pass-left' || intent.kind === 'pass-right') && this.tick - h.catchTick >= LIVE.passCooldown) {
        this.pendingControl[this.attacking] = null;
        const receiver = controlReceiver(h.body.pos, this.dir, this.candidates(h, this.atkPlan(h)), intent.kind);
        if (receiver !== null) { this.pass(h, this.players[receiver]!); return; }
      }
    }

    // A manual step waits through catches, the ruck and locks, then attempts
    // the move before the AI can pass or kick it away. The normal success roll
    // still decides whether a nearby defender is beaten.
    if (intent?.kind === 'step-up' || intent?.kind === 'step-down') {
      this.pendingControl[this.attacking] = null;
      this.dummyPass = null;
      const target = nearest;
      const way = intent.kind === 'step-up' ? -1 : 1;
      h.visualStep = null;
      h.jink = { dy: way * LIVE.stepJinkM, ticks: LIVE.stepJinkTicks };
      if (target && nearD <= LIVE.stepRange) {
        h.steppedOn = this.indexOf(target);
        const st = stepTraits(h.traits, target.traits, this.toLine(h) <= FINISHER_M);
        const sit = this.situation(h, target, committed);
        if (this.rng.next() < stepChance(h.stats, target.stats, sit, st.bonus + this.defPlan().stepAgainst + (defenders.length < PLAYERS ? BIN.shortStep : 0))) {
          this.sidestep(h, target, st.credit, way);
        }
      }
      return;
    }

    // A set play's man (#326): his scripted pass, kick or carry, or the play breaking down.
    // 'carry': he runs with it (no field goal, kick or pass of his own); 'done': this tick is his play.
    const script = this.scripted ? this.scriptedTurn(h, nearD) : 'fall';
    if (script === 'done') return;
    // A caller whose play broke down has tucked it: no kick or pass of his own either, till he is tackled.
    const own = script === 'fall' && this.tucked !== this.indexOf(h);

    // Last tackle: the kicker makes one call for the play — a kick, run it or
    // shift it wide (#650), weighed by the zone, the style, the score, the clock
    // and who is on the field — then for a kick runs a few steps and puts boot to ball.
    const toLine = this.toLine(h);
    const plan = this.atkPlan(h);
    const dplan = this.defPlan();
    const zone = zoneOf(toLine);
    // A field goal late on with the scores close: the kicker's call, once a set.
    // The coach's kick call for the set (#73) comes before the kicker's own.
    const called = this.callState[this.attacking].attack;
    // The usual kicker or the five-eighth or fullback who took this last-tackle pass can kick in play.
    // A field goal stays with the usual kicker or the named goal-kicker (N11).
    const isKicker = h === this.kicker(h.side);
    if (own && (isKicker || h === this.goalKicker(h.side)) && this.fieldGoalOn(h)) {
      if (this.fgCall === null) this.fgCall = called === 'field-goal' || this.rng.next() < GOALS.fieldGoalChance;
      if (this.fgCall && (this.tick - h.catchTick >= LIVE.kickRunTicks || nearD < LIVE.engageM)) {
        this.lock(h, 'kick', LIVE.kickLockTicks);
        this.pendingGoal = { at: this.tick + LIVE.kickContactTicks, kicker: this.indexOf(h) };
        return;
      }
    }
    // Grubber and 40/20 (#396) are for the last tackle: the kicker keeps it till then. So does a called The big one (#1582).
    const bigOneWaits = this.bigOneCalled(h.side);
    const forLast = called === 'grubber' || called === 'forty-twenty';
    const kickEarly = called === 'kick-early' && !this.lastPlay;
    // Chasing late (#651): a half with the ball before the last may chip and chase, from anywhere.
    const chip = own && !this.lastPlay && !kickEarly && !called && !bigOneWaits && !intent && !this.scripted && this.chaseChip(h, toLine);
    const early = !chip && this.tackles === SET_TACKLES - 2 && !forLast && !bigOneWaits && (toLine <= LIVE.earlyKickM || zone === 'own20' || zone === 'ownHalf');
    const alternate = this.phase.kind === 'play' ? this.phase.secondKicker : undefined;
    const tookLastPass = this.lastPlay && alternate?.side === h.side && alternate.slot === h.slot
      && alternate.who === h.key && alternate.catchTick === h.catchTick && this.onField(h) && h.subFor === null;
    // The big one (specials.md): the last-tackle kick is his, wherever he plays.
    const bigOne = this.bigOneKicks(h);
    if (own && (this.lastPlay || early || kickEarly || chip) && (isKicker || tookLastPass || chip || bigOne)) {
      // Grubber or 40/20 (#396) sets the last-tackle kick even when it comes after his own choice, till the kick is struck.
      if (this.lastPlay && forLast) this.kickCall = called === 'grubber' ? 'grubber' : 'long';
      else if (chip) this.kickCall = 'chip';
      else if (this.kickCall === null) {
        if (kickEarly) this.kickCall = toLine <= LIVE.earlyKickM ? (this.rng.next() < 0.6 ? 'grubber' : 'chip') : 'long';
        else if (this.lastPlay && called === 'run-it') this.kickCall = 'run';
        else if (this.lastPlay && called === 'bomb') this.kickCall = 'bomb';
        else this.kickCall = this.lastPlay ? this.callLastPlay(toLine, plan, h) : this.callEarlyKick(toLine, plan, h);
      }
      // Ball-watching (#1203): his marker caught out, he takes the hole himself rather than shift it.
      if (this.kickCall === 'pass' && this.lapseRun(h)) this.kickCall = 'run';
      // Shift it wide (#650): to the widest man in reach once he can pass; from there it is played on.
      if (this.kickCall === 'pass') {
        const to = this.tick - h.catchTick >= LIVE.passCooldown ? this.shiftReceiver(h, plan) : null;
        if (to) {
          this.kickCall = 'run';
          h.decided = true;
          this.pass(h, to);
          return;
        }
      } else if (this.kickCall !== 'run' && (this.tick - h.catchTick >= LIVE.kickRunTicks || nearD < LIVE.engageM)) {
        this.pendingKick = this.planKick(h, this.kickCall, undefined, true);
        this.lock(h, 'kick', LIVE.kickLockTicks);
        // A chasing side's chip (#651): he and the other half go after it.
        if (this.kickCall === 'chip' && this.chaseOf(h.side, toLine) > 0) this.chaseChipChase(h);
        return;
      }
    }

    // An ordinary wide shift uses quick hands before the line closes. Each link reads the real pass lane.
    const shape = own && this.phase.kind === 'play' && this.phase.shape?.openSide ? this.currentAttackShape() : null;
    if (shape?.openSide && this.phase.kind === 'play') {
      const wide = SHAPES.openSide;
      const held = this.tick - h.catchTick;
      const next = this.wideReceiver(h, shape);
      const crowded = nearD <= wide.pressureM || (next && this.receiverSpace(next, defenders) <= LIVE.pressureM);
      // Ball-watching (#1203): a link whose marker is caught out backs himself at the hole, as when crowded the shift is off.
      if (crowded || h.decided || held > wide.waitTicks || this.lapseRun(h)) this.phase.shape = null;
      else if (held >= wide.handsTicks && next) {
        shape.openSide.receiving++;
        h.decided = true;
        this.pass(h, next);
        return;
      }
    }

    // Engaged: decide once — shift it to a better option out the back, or
    // take the line on. Re-deciding every tick would pass out of every contact.
    // A Playmaker passes more and can find a man beyond the normal width.
    if (own && nearD < LIVE.engageM && !h.decided && this.tick - h.catchTick >= LIVE.passCooldown && !this.lapseRun(h)) {
      h.decided = true;
      const maker = traitBoost(h.traits, 'playmaker');
      const reach = MAX_LAT_M + (maker > 0 ? LIVE.cutOutPerLevelM * maker : 0) + (plan.width > 0 ? 3 : 0);
      const cands = this.candidates(h, plan);
      const widthBias = Math.min(0.6, LIVE.playmakerWidth * maker + plan.width);
      // The weighted receiver (#649): while it is on, one roll for who he looks for, before the cut-out's.
      let receiver = LIVE.receiverMargin > 0
        ? pickReceiverWeighted(h.body.pos, this.dir, cands, reach, widthBias, LIVE.receiverMargin, LIVE.receiverSpread, this.rng.next())
        : pickReceiver(h.body.pos, this.dir, cands, reach, widthBias);
      // A Playmaker (or an expansive side) sees the overlap: now and then he skips the near man and throws to the widest one he can reach.
      const cutOut = LIVE.cutOutChance * maker + plan.cutOut;
      if (cutOut > 0 && this.rng.next() < cutOut) {
        const widest = cands
          .filter((c) => !c.busy && (h.body.pos.x - c.pos.x) * this.dir >= 0.3 && (h.body.pos.x - c.pos.x) * this.dir <= 8 && Math.abs(c.pos.y - h.body.pos.y) <= reach)
          .sort((a, b) => Math.abs(b.pos.y - h.body.pos.y) - Math.abs(a.pos.y - h.body.pos.y))[0];
        if (widest && Math.abs(widest.pos.y - h.body.pos.y) > MAX_LAT_M) receiver = widest.idx;
      }
      const passAt = LIVE.passBase + h.stats.handling / 300 + TRAIT_PTS.playmakerPass * maker + plan.pass;
      const roll = receiver === null ? 1 : this.rng.next();
      if (receiver !== null && roll < passAt) {
        const to = this.players[receiver]!;
        if (Math.abs(to.body.pos.y - h.body.pos.y) > MAX_LAT_M) {
          this.emit('cut-out', `${h.name} throws the cut-out ball to ${to.name}`, h, announce(h.traits.find((t) => t.id === 'playmaker')));
          // Who he found, so the view can draw the line through the man he skipped (N15.4). Not read by the sim.
          this.events[this.events.length - 1]!.toSlot = to.slot;
        }
        this.pass(h, to);
        return;
      }
      if (LIVE.dummyChance > 0 && LIVE.dummyTicks > 0 && receiver !== null && nearest && nearD >= LIVE.stepRange
        && !intent && !called && !this.scripted && !early && !kickEarly && !this.lastPlay && this.tick >= h.immuneUntil) {
        // Partition the existing carry roll, keeping pass probability and RNG consumption intact.
        const carryFrom = clamp(passAt, 0, 1);
        const dummyEnd = carryFrom + (1 - carryFrom) * Math.min(1, LIVE.dummyChance);
        if (roll < dummyEnd) this.shapeDummy(h, this.players[receiver]!, nearest, (roll - carryFrom) / (dummyEnd - carryFrom));
      }
    }

    if (this.tick < h.immuneUntil) return;

    const cover = this.cornerCover(h, defenders);
    if (cover && this.diveForCorner(h, cover)) return;

    // One-on-one and the defender is almost on him: try to step (once per
    // defender) — unless the game plan says tuck it and carry in.
    if (nearest && nearD <= LIVE.stepRange && this.steppedOn(h) !== this.indexOf(nearest) && !this.activeDummy(h)) {
      const sit = this.situation(h, nearest, committed);
      if (sit.defenders === 1) {
        h.steppedOn = this.indexOf(nearest);
        const st = stepTraits(h.traits, nearest.traits, toLine <= FINISHER_M);
        const tries = plan.step >= 1 || this.rng.next() < plan.step;
        if (tries && this.rng.next() < stepChance(h.stats, nearest.stats, sit, st.bonus + dplan.stepAgainst + (defenders.length < PLAYERS ? BIN.shortStep : 0) + this.playStepBonus(h))) {
          this.sidestep(h, nearest, st.credit);
          return;
        }
      }
    }

    // Contact: a committed defender has reached him.
    for (const d of committed) {
      if (dist(d.body.pos, h.body.pos) <= LIVE.tackleReach) {
        this.dummyPass = null;
        this.contest(h, d, committed);
        return;
      }
    }
  }

  /** He ran it over the line this tick (a step back he was short of it), not caught or picked up already over it. */
  private carriedOver(h: Player): boolean {
    const was = h.body.pos.x - h.body.vel.x * TICK_S;
    return this.dir > 0 ? was < FIELD_LENGTH : was > 0;
  }

  private steppedOn(h: Player): number {
    return h.steppedOn;
  }

  /**
   * A set play's carrier (#326, plan §3.3). Only the man whose turn it is in
   * the script: the caller, then each man after him. The launch's one roll
   * is played out at the caller's moment (engaged, once, as any carrier
   * decides): a breakdown and he tucks it (the wasted tackle); an intercept
   * and the pass flies to the lane defender (none there: a breakdown). When
   * it comes off, the pass goes to the next man with no roll of the passer's
   * own (unread, or read at `plays.cutOutRead` for a cut-out), a kick play's
   * kick is struck, and the last man takes the line on with the play's bonus.
   * A next man out of reach, down or off: the play is off and he decides as
   * usual ('fall').
   */
  private scriptedTurn(h: Player, nearD: number): 'fall' | 'carry' | 'done' {
    const s = this.scripted!;
    const i = this.indexOf(h);
    const at = s.side === h.side ? s.men.indexOf(i) : -1;
    if (at < 0 || at !== s.step - 1) return 'fall';
    const play = livePlay(s.id);
    const last = s.step >= s.men.length;
    if (s.outcome === 'ok' && last) {
      if (play.kick) {
        if (this.tick - h.catchTick < LIVE.kickRunTicks && nearD >= LIVE.engageM) return 'carry';
        this.kickCall = play.kick;
        const kick = this.planKick(h, play.kick);
        this.pendingKick = kick;
        this.lock(h, 'kick', LIVE.kickLockTicks);
        const chaser = this.indexOf(this.at(s.side, s.edge === 'left' ? 1 : 2));
        this.playKick = { side: s.side, edge: play.kick === 'chip' ? PLAYS.chipRegather : PLAYS.kickPassChase, chasers: play.kick === 'chip' ? [i, chaser] : kick.receiver !== null ? [kick.receiver] : [] };
        s.step++;
        return 'done';
      }
      if (s.bonusFor !== i) {
        s.bonusFor = i;
        h.decided = true;
        this.burst(h);
      }
      return 'carry';
    }
    // A clean scrum pass uses the set formation before the packs come around the half.
    const scrumRelease = s.fromScrum && s.step === 1 && s.outcome === 'ok';
    if (h.decided || (!scrumRelease && (nearD >= LIVE.engageM || this.tick - h.catchTick < LIVE.passCooldown))) return 'carry';
    h.decided = true;
    if (s.outcome !== 'ok') {
      const toward = this.playTarget(s);
      if (s.outcome === 'intercept' && toward && this.interceptThrow(h, toward)) {
        this.recordWingRelease(h, toward);
        this.scripted = null;
        this.playsRun.intercepted[s.side]++;
        return 'done';
      }
      this.breakDown(h);
      return 'carry';
    }
    const next = this.players[s.men[s.step]!]!;
    const available = this.onField(next) && !this.locked(next);
    if (!available || dist(next.body.pos, h.body.pos) > (play.reachM ?? PLAYS.reachM)) {
      this.recordCutOutStop(h, available ? 'out-of-range' : 'unavailable');
      this.scripted = null;
      h.decided = false;
      return 'fall';
    }
    if (Math.abs(next.body.pos.y - h.body.pos.y) > MAX_LAT_M) {
      this.emit('cut-out', `${h.name} throws the cut-out ball to ${next.name}`, h);
      this.events[this.events.length - 1]!.toSlot = next.slot;
    }
    this.pass(h, next, 0, play.cutOut ? PLAYS.cutOutRead : 0);
    this.recordWingRelease(h, next);
    s.step++;
    return 'done';
  }

  /**
   * With a tackle to spare: in the red zone the kicker sometimes goes early
   * (a grubber or a chip for the chasers); from deep a grinding or kick-chase
   * side sometimes kicks early for territory. The call is his when the ball
   * finds him on the second-last (a half is the usual first receiver). With
   * the last-tackle call on (#650) the chances lean on his boot and the late
   * score (`earlyKickChance`) and any side may go early from its own 20; the
   * rolls are the same ones, in the same order.
   */
  private callEarlyKick(toLine: number, plan: AttackPlan, h: Player): 'run' | KickChoice {
    const on = LAST_TACKLE.on > 0;
    if (toLine <= LIVE.earlyKickM) {
      const chance = on ? earlyKickChance(plan.earlyKick, this.lastTackleRead(h, toLine), true) : plan.earlyKick;
      const pressure = this.goalLinePressure(h.side, h.body.pos);
      if (this.rng.next() >= chance + pressure * GOAL_LINE_STAND.earlyKick) return 'run';
      return this.rng.next() < 0.6 ? 'grubber' : 'chip';
    }
    // Chasing late (#651): no kicking it away for territory.
    if (this.chaseOf(h.side, toLine) > 0) return 'run';
    const chance = on ? earlyKickChance(plan.earlyTerritory, this.lastTackleRead(h, toLine), false) : plan.earlyTerritory;
    if (chance <= 0 || this.rng.next() >= chance) return 'run';
    return (plan.kickBias.bomb ?? 1) > 1 && this.rng.next() < 0.4 ? 'bomb' : 'long';
  }

  /**
   * The kicker's call on the last. With `lastTackle.on` (#650): one roll for
   * kick, run it or shift it wide by `lastTackleWeights` (no kick inside
   * `lastTackle.closeM`), then for a kick `chooseKick`'s roll as before. Off:
   * run it close in or one time in five inside 40, else the kick for the zone
   * in the side's style.
   */
  private callLastPlay(toLine: number, plan: AttackPlan, h: Player): 'run' | 'pass' | KickChoice {
    let longBonus = 0;
    // Chasing late (#651): keep the ball more, and a kick is never the long one.
    const chase = this.chaseOf(h.side, toLine);
    if (LAST_TACKLE.on > 0) {
      const read = this.lastTackleRead(h, toLine);
      const w = lastTackleWeights(read);
      const play = chooseLastPlay(chase > 0 ? chaseLastWeights(w, chase) : w, this.rng.next());
      // On The big one (specials.md) the kick is his to take: the same roll, and a kick whatever it says.
      if (play !== 'kick' && !this.bigOneKicks(h)) return play;
      // The marked 40 moves on a shortened field, even when the physical kick bands do not.
      if (toLine >= FIELD_LENGTH - lineM(FORTY_TWENTY_FROM_M)) longBonus = LAST_TACKLE.ownFortyLong;
      if (protectOnLast(read)) longBonus = LAST_TACKLE.scoreClock.longWeight;
    } else {
      if (toLine <= RUN_CLOSE_M) return 'run';
      if (toLine <= RUN_IT_ZONE_M && this.rng.next() < RUN_IT_CHANCE) return 'run';
    }
    // In close, add the bomb to his existing kick-type roll only if there is a corner chase.
    const pressure = this.goalLinePressure(h.side, h.body.pos);
    const closeBombWeight = WING_BOMB.on > 0 && toLine <= CLOSE_ATTACK_KICK_M
      && this.wingBombTarget(h, 0.5, bombPeak(traitBoost(h.traits, 'bigBoot')))
      ? WING_BOMB.closeWeight + pressure * GOAL_LINE_STAND.cornerBombWeight : 0;
    if (chase > 0) return chooseKick(toLine, this.rng.next(), { ...plan.kickBias, long: 0 }, closeBombWeight, 0, CHASE.lastChip * chase);
    // With room to roll it into the in-goal, pin them there when protecting a lead.
    const bias = LAST_TACKLE.on > 0 && toLine <= 16 && this.points[h.side] > this.points[other(h.side)]
      ? { ...plan.kickBias, grubber: (plan.kickBias.grubber ?? 1) * LAST_TACKLE.repeatGrubber }
      : plan.kickBias;
    return chooseKick(toLine, this.rng.next(), bias, closeBombWeight, longBonus);
  }

  /**
   * A chasing half's chip and chase (#651): one roll the first time he has
   * the ball on this catch, `chase.chip` × the level; the same answer after.
   * Only the halfback and five-eighth, and only while his side chases.
   */
  private chaseChip(h: Player, toLine: number): boolean {
    if (h.slot !== KICKER && h.slot !== FIVE_EIGHTH) return false;
    const i = this.indexOf(h);
    const done = this.chaseRoll;
    if (done && done.idx === i && done.catchTick === h.catchTick) return done.chip;
    const chase = this.chaseOf(h.side, toLine);
    if (chase <= 0) return false;
    const chip = this.rng.next() < CHASE.chip * chase;
    this.chaseRoll = { idx: i, catchTick: h.catchTick, chip };
    return chip;
  }

  /** The chip is in the air for his side (#651): a defender under it, he or the other half may still take it (`chase.chipRegather`). */
  private chaseChipChase(h: Player): void {
    const mate = this.at(h.side, h.slot === KICKER ? FIVE_EIGHTH : KICKER);
    this.playKick = { side: h.side, edge: CHASE.chipRegather, chasers: [this.indexOf(h), ...(this.onField(mate) ? [this.indexOf(mate)] : [])] };
  }

  /**
   * Chasing late (#651): the moment a side goes into the chase it is said, in
   * play or at a restart (not over a try or a goal), over its halfback. Said
   * again only after it has stopped chasing (levelled, or in front).
   */
  protected watchChase(): void {
    if (CHASE.on <= 0) return;
    const k = this.phase.kind;
    if (k !== 'play' && k !== 'tackle' && k !== 'ruck' && k !== 'restart' && k !== 'set-piece' && k !== 'scrum') return;
    for (const side of ['home', 'away'] as const) {
      const now = this.chaseOf(side, FIELD_LENGTH / 2) > 0;
      if (now && !this.chasing[side]) {
        const behind = this.points[other(side)] - this.points[side];
        this.emit('chase', `${this.names[side]} are ${behind} behind and chasing it`, this.kicker(side));
        this.events[this.events.length - 1]!.detail = String(behind);
      }
      this.chasing[side] = now;
    }
  }

  /** What the kicker reads for the last-tackle call (#650): the zone, the style, the score and the clock, his boot, the edge's pace. */
  private lastTackleRead(h: Player, toLine: number): LastTackleRead {
    const opp = other(h.side);
    const left = this.length.halfMinutes * 60 - this.clockTicks * TICK_S;
    return {
      zone: zoneOf(toLine),
      toLine,
      preset: this.tactics[h.side].attack,
      margin: this.points[h.side] - this.points[opp],
      late: this.golden || (this.half >= this.length.halves && left <= LAST_TACKLE.lateS),
      kicking: h.stats.kicking,
      bigBoot: traitBoost(h.traits, 'bigBoot'),
      paceEdge: this.edgePace(h.side) - this.edgePace(opp),
    };
  }

  /** A side's centre and wingers on the field: their mean Speed (0 with none). */
  private edgePace(side: Player['side']): number {
    let sum = 0;
    let n = 0;
    for (const p of this.side(side)) {
      const role = ROLES[p.slot]!.name;
      if (role === 'centre' || role === 'winger') {
        sum += p.stats.speed;
        n++;
      }
    }
    return n > 0 ? sum / n : 0;
  }

  protected wideReceiver(h: Player, shape: AttackingShape): Player | null {
    const move = shape.openSide;
    const lane = move?.line[move.receiving + (this.phase.kind === 'play' ? 1 : 0)];
    if (!lane) return null;
    const p = this.at(lane.player.side, lane.player.slot);
    if (this.retreatLine(p) !== null || (p.body.pos.y - h.body.pos.y) * shape.edge <= 0
      || pickReceiver(h.body.pos, this.dir, [{ idx: p.slot, pos: p.body.pos, busy: false }]) === null) return null;
    return p;
  }

  protected receiverSpace(p: Player, defenders: readonly Player[]): number {
    let space = Infinity;
    for (const d of defenders) {
      if (!this.locked(d) && this.retreatLine(d) === null && this.tick >= d.cooldownUntil) {
        space = Math.min(space, dist(d.body.pos, p.body.pos));
      }
    }
    return space;
  }

  /** Shifting it wide on the last (#650): look to the open side where there is a genuine pass in reach. */
  private shiftReceiver(h: Player, plan: AttackPlan): Player | null {
    const reach = MAX_LAT_M + (plan.width > 0 ? 3 : 0);
    const wide = SHAPES.openSide;
    const edge = SHAPES.on > 0 && wide.on > 0 && !this.callState[this.attacking].attack ? openSideOf(h.body.pos.y) : 0;
    let best: Player | null = null;
    let bestLat = 0;
    let open: Player | null = null;
    let openLat = 0;
    for (const c of this.candidates(h, plan)) {
      const depth = (h.body.pos.x - c.pos.x) * this.dir;
      const offset = c.pos.y - h.body.pos.y;
      const lat = Math.abs(offset);
      if (c.busy || depth < 0.3 || depth > 8 || lat < 2 || lat > reach) continue;
      if (lat > bestLat) {
        best = this.players[c.idx]!;
        bestLat = lat;
      }
      if (offset * edge > 0 && lat >= wide.lastMinWidthM && lat > openLat) {
        open = this.players[c.idx]!;
        openLat = lat;
      }
    }
    if (!open || !best || open === best) return best;
    const defenders = this.side(other(h.side));
    const openSpace = this.receiverSpace(open, defenders);
    return openSpace > LIVE.pressureM && openSpace + wide.lastCoverEdgeM >= this.receiverSpace(best, defenders) ? open : best;
  }

  /** Where the kick goes and who it is for, by type (BAK-208 §4.4). */
  private planKick(h: Player, kind: KickChoice, aim?: Vec, ordinary = false): PendingKick {
    const def = other(this.attacking);
    const fb = this.fullback(def);
    const boot0 = bootMult(h.traits, this.bigOneBoot(h));
    const base = { at: this.tick + LIVE.kickContactTicks, kicker: this.indexOf(h), kickoff: false, kind };
    const trait = boot0.dist > 1 ? { trait: announce(h.traits.find((t) => t.id === 'bigBoot')) ?? 'Big Boot' } : {};
    switch (kind) {
      case 'grubber': {
        // Aimed for the chase: a winger's lane, pulled back toward the kicker so a
        // miss sits under the fullback. Some still run on and go dead (2d).
        const wingers = this.side(this.attacking).filter((p) => ROLES[p.slot]!.name === 'winger' && this.onField(p));
        const wing = wingers[Math.floor(this.rng.next() * wingers.length)] ?? h;
        const lane = wing.body.pos.y * (1 - TOUCH.grubberInfield) + h.body.pos.y * TOUCH.grubberInfield;
        const t = grubberTarget(h.body.pos, this.dir, this.rng.next(), lane, TOUCH.grubberMissM);
        const to = { x: t.x + this.dir * this.rng.next() * TOUCH.grubberLongM, y: t.y };
        if (aim) {
          const low = grubberTarget(h.body.pos, this.dir, 0, lane, TOUCH.grubberMissM);
          const high = grubberTarget(h.body.pos, this.dir, 1, lane, TOUCH.grubberMissM);
          high.x += this.dir * TOUCH.grubberLongM;
          return { ...base, to: controlAim(to, aim, low, high), receiver: null, peak: 0.9 };
        }
        return { ...base, to, receiver: null, peak: 0.9 };
      }
      case 'chip':
        return { ...base, to: controlAim(chipTarget(h.body.pos, this.dir, this.rng.next()), aim, chipTarget(h.body.pos, this.dir, 0), chipTarget(h.body.pos, this.dir, 1)), receiver: this.indexOf(h), peak: 5 };
      case 'cross-field': {
        // The winger on the far side of the field from the ball has the space.
        const wingers = this.side(this.attacking).filter((p) => ROLES[p.slot]!.name === 'winger');
        const far = wingers.sort((a, b) => Math.abs(b.body.pos.y - h.body.pos.y) - Math.abs(a.body.pos.y - h.body.pos.y))[0] ?? h;
        return { ...base, to: crossFieldTarget(h.body.pos, this.dir, far.body.pos, this.rng.next()), receiver: this.indexOf(far), peak: 13 };
      }
      case 'bomb': {
        const roll = this.rng.next();
        // Big Boot puts it higher (#99): more hang, and the chase is under it.
        const stock = bombTarget(h.body.pos, this.dir, fb.body.pos, roll);
        const to = aim ? controlAim(stock, aim, bombTarget(h.body.pos, this.dir, fb.body.pos, 0), bombTarget(h.body.pos, this.dir, fb.body.pos, 1)) : stock;
        return { ...base, to, receiver: this.indexOf(fb), peak: bombPeak(traitBoost(h.traits, 'bigBoot')), ...trait, ...(ordinary && !aim ? { wingBombRoll: roll } : {}) };
      }
      default: {
        // Read wind against field direction, so it favours the other side after the break.
        // With the slice off, a windy punt keeps the old flat carry and the old hang.
        const directional = this.wind !== 0 && WEATHER.windPuntOn > 0;
        const carry = directional ? puntCarry(this.wind, this.dir) : this.wx.kickDistance;
        const boot = this.wind ? { dist: boot0.dist * carry * (1 + (this.rng.next() - 0.5) * 2 * this.wx.jitter), acc: boot0.acc } : boot0;
        const punt = { ...base, durationMult: directional ? 1 - this.wind * this.dir * WEATHER.windPuntHang : 1,
          ...(this.observing === h.side && boot0.dist > 1 && h.id ? { bootActorId: h.id } : {}) };
        // Labs: match controls (Leon, 30 Oct). Territory aims keep the normal
        // wind / boot target and its scatter; only the intent chooses the kick.
        if (aim) {
          const to = kickTarget(h.body.pos, this.dir, fb.body.pos, this.rng.next(), boot);
          return { ...punt, to: controlAim(to, aim, kickTarget(h.body.pos, this.dir, fb.body.pos, 0, boot), kickTarget(h.body.pos, this.dir, fb.body.pos, 1, boot)), receiver: this.indexOf(fb), peak: 12, ...trait };
        }
        // Territory (2d): from behind his own marked 40 on the last he may go for the 40/20; from deep, often for touch.
        const toLine = this.toLine(h);
        const lever = traitBoost(h.traits, 'bigBoot') + traitBoost(h.traits, 'playmaker');
        // The coach's 40/20 call (#396) goes for it without the roll, as far as calls.fortyTwenty.reachM goes. It is only
        // offered in reach (fortyTwentyReach); if the last carry took him out of it, it falls short and is said as the
        // kick for touch it is (in reach: the shortest roll on, touchRollM, gets it inside their 20).
        if (this.lastPlay && this.callState[this.attacking].attack === 'forty-twenty') {
          const land = Math.max(lineM(TOUCH.fortyTwentyLandM), toLine - CALLS.fortyTwenty.reachM * boot.dist);
          const aim = land - TOUCH.touchRollM <= lineM(FORTY_TWENTY_INTO_M) ? '40-20' : 'touch';
          return { ...punt, to: this.touchTarget(h, land, TOUCH.fortyTwentyInsideM, boot.acc * CALLS.fortyTwenty.scatter), receiver: this.indexOf(fb), peak: 11, aim, ...trait };
        }
        if (FORTY_TWENTY_ENABLED && this.lastPlay && toLine >= FIELD_LENGTH - lineM(FORTY_TWENTY_FROM_M) && this.rng.next() < TOUCH.fortyTwenty + TOUCH.fortyTwentyTrait * lever) {
          return { ...punt, to: this.touchTarget(h, lineM(TOUCH.fortyTwentyLandM), TOUCH.fortyTwentyInsideM, boot.acc * 0.6), receiver: this.indexOf(fb), peak: 11, aim: '40-20', ...trait };
        }
        if (this.rng.next() < TOUCH.findTouch[zoneOf(toLine)]) {
          const land = Math.max(toLine - 32 * boot.dist, 12);
          return { ...punt, to: this.touchTarget(h, land, TOUCH.touchInsideM, boot.acc), receiver: this.indexOf(fb), peak: 11, aim: 'touch', ...trait };
        }
        const roll = this.rng.next();
        const to = LONG_KICK.on > 0 && this.onField(fb) && (this.lastPlay || this.callState[this.attacking].attack !== 'kick-early')
          ? longKickTarget(h.body.pos, this.dir, fb.body.pos, roll, boot, this.side(def).map((p) => p.body.pos))
          : kickTarget(h.body.pos, this.dir, fb.body.pos, roll, boot);
        return { ...punt, to, receiver: this.indexOf(fb), peak: 12, ...trait };
      }
    }
  }

  /** A kick for touch: landing `toLine` metres from the line he attacks, `inside` metres in from the nearer touchline, scattered (× accuracy) — sometimes out on the full. */
  private touchTarget(h: Player, toLine: number, inside: number, acc: number): Vec {
    const goal = this.dir > 0 ? FIELD_LENGTH : 0;
    const x = goal - this.dir * toLine;
    const near = h.body.pos.y < MID_Y ? -1 : 1;
    const off = inside + (this.rng.next() - 0.5) * 2 * TOUCH.touchScatterM * acc;
    return { x, y: near < 0 ? off : FIELD_WIDTH - off };
  }

  /** The geometry of a contact: numbers, angle, momentum, tackle count, support. */
  protected situation(c: Player, t: Player, committed: readonly Player[]): Situation {
    const others = committed.filter((d) => d !== t && dist(d.body.pos, c.body.pos) < LIVE.secondManM).length;
    const defenders = others >= 2 ? 3 : others === 1 ? 2 : 1;
    const approach = norm(sub(c.body.pos, t.body.pos)); // the way the tackler is closing
    const angle = angleFrom(-dot(approach, c.body.heading)); // square when he comes at the carrier's face
    const support = this.atkPlan(c).offload > 0 && this.side(c.side).some((p) => p !== c && p !== this.dummyHalf(c.side) && !this.locked(p) && dist(p.body.pos, c.body.pos) < LIVE.offloadM);
    return {
      defenders,
      angle,
      speedDiff: speedOf(c.body) - speedOf(t.body),
      lastTackle: this.lastPlay,
      carrierFatigue: tiredness(c.energy),
      tacklerFatigue: tiredness(t.energy),
      support,
    };
  }

  /** A clean step: the defender grasps air, the carrier jinks past with a burst. */
  private sidestep(c: Player, t: Player, credit: TraitInstance | null, way?: number): void {
    this.emit('step', `${c.name} steps ${t.name}!`, c, announce(credit));
    if (credit?.id === 'finisher') this.tagFinish('step',c,t);
    this.tagDuel(c, t);
    const sideways = way ?? (c.body.pos.y >= t.body.pos.y ? 1 : -1);
    c.jink = { dy: sideways * LIVE.stepJinkM, ticks: LIVE.stepJinkTicks };
    this.recordMiss('step', c, t);
    this.lock(t, 'tackled', 12, add(t.body.pos, { x: this.dir * 0.8, y: -sideways * 0.6 }));
    const reach = sub(c.body.pos, t.body.pos);
    c.visualStep = { role: 'carrier', startedTick: this.tick, untilTick: this.tick + Math.max(1, Math.ceil(c.jink.ticks)), lateral: c.jink.dy };
    t.visualStep = { role: 'defender', startedTick: this.tick, untilTick: t.lockUntil, reachX: reach.x, reachY: reach.y };
    t.cooldownUntil = this.tick + LIVE.beatenCooldown;
    this.burst(c);
  }

  protected stepTackle(ph: Extract<Phase, { kind: 'tackle' }>): void {
    const w = ph.wrestle;
    if (w) {
      if (!this.stepWrestle(ph, w)) return;
    } else if (this.tick < ph.t0 + LIVE.contactTicks) return;
    const c = this.players[ph.carrier]!;
    if (this.settleTackleAdvantage(c)) return;
    if (inOwnInGoal(c.body.pos, this.dirOf(c.side))) {
      if (this.recallErrorAdvantage()) return;
      // Held up in his own in-goal: a goal-line drop-out (2d).
      this.emit('dead-ball', `${c.name} is held in his own in-goal — goal-line drop-out`, c);
      this.events[this.events.length - 1]!.detail = 'held';
      this.lock(c, 'down', LIVE.downTicks);
      if (this.siren) this.endHalf();
      else this.startDropOut(c.side);
      return;
    }
    if (!this.takeErrorTackleZero(c)) this.tackles++;
    this.kickCall = this.fgCall = null;
    // Ruck offences (2e): a tackler holding down after a slow wrestle, or the defence slow off the ruck — six again.
    const slowWrestle = w ? (this.tick - w.t0) * TICK_S >= WRESTLE.slowS : false;
    const sixAgain = this.rng.next() < PENALTY.ruckSixAgain + (slowWrestle ? PENALTY.holdDown : 0);
    if (sixAgain) {
      this.tackles = 0;
      const t = this.players[ph.tackler]!;
      this.emit('six-again', slowWrestle ? `Six again — ${t.name} holds on too long` : `Six again — ${this.names[t.side]} slow off the ruck`, t);
    }
    const handover = this.tackles >= SET_TACKLES;
    this.mark = { ...c.body.pos };
    this.lineX = this.defensiveLineX(this.mark.x + this.dir * LIVE.onsideM);
    // How long he fought sets the ruck: a quick wrestle is a quick play-the-ball, a long one lets the defence set.
    const secs = w ? (this.tick - w.t0) * TICK_S : 0;
    // Gang tackle (#396): the extra men lie on, and the play-the-ball is slower.
    const down = (w ? ruckTicks(secs) : LIVE.downTicks) + (this.callState[other(this.attacking)].defence === 'gang-tackle' ? CALLS.gang.downTicks : 0);
    const pace = !w || handover ? null : secs <= WRESTLE.quickS ? 'quick' : secs >= WRESTLE.slowS ? 'slow' : null;
    this.lock(c, 'down', down);
    for (const i of w ? w.men : [ph.tackler]) this.lock(this.players[i]!, 'down', down);
    this.phase = { kind: 'ruck', t0: this.tick, carrier: ph.carrier, tackler: ph.tackler, stage: 'down', handover, heldAt: 0, down, pace, contactStartedTick: ph.t0,
      ...(sixAgain ? { freshSet: true } : {}),
      ...(!handover && ph.shape !== undefined ? { shape: ph.shape } : {}) };
    this.startRetreat();
    this.readyDummyHalf(handover ? other(c.side) : c.side, down + LIVE.ptbTicks);
    if (this.siren) this.endHalf(); // the tackle is made: the ball is dead
  }
}
