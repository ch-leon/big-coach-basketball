import { SET_TACKLES } from '../../../config';
import { TICK_S } from '../../core/engine';
import { FIELD_LENGTH, FIELD_WIDTH, IN_GOAL, MID_Y, clampToGround, inGoal } from '../../core/field';
import { PASS_SPEED, passFlight } from '../../core/ball';
import type { BallFlightSnap, ContactSnap, Side } from '../../core/snapshot';
import { add, clamp, dist, dot, norm, scale, sub, type Vec } from '../../core/vec';
import { speedOf } from '../../core/body';
import { BASE, RACE, compressedContact, defence, footwork, edgeRace, interceptChance, resolveContest, type ContestMods } from '../contest';
import { FULLBACK, PLAYERS, PROP, ROLES } from '../roles';
import { CORNER_COVER, cornerCoverChance } from '../cornerCover';
import { MAX_LAT_M, pickReceiver } from '../tactics';
import { EDGE_COST, FINISHER_M, announce, contestTraits, interceptTraits } from '../traits';
import { traitBoost, traitLevel } from '../../../data/traits';
import { FATIGUE } from '../fatigue';
import { HELD_UP, WRESTLE, driveSpeed, fightOf, gripOf, heldUpChance, heldUpContest, holdOf, wrestleTick, type WrestleState } from '../wrestle';
import { POSTS_CHARGE } from '../plays';
import { NINES } from '../rules';
import { GOALS, inBonusZone, postsFor } from '../goals';
import { PENALTY } from '../penalties';
import { CALLS } from '../calls';
import { injuryChance, lostInContactChance } from '../weather';
import { TOUCH } from '../touch';
import { BIN } from '../sinbin';
import { FIT, derivedRatings } from '../fit';
import { COUNTERS, allOutRecoveryTicks, compressedCommitReach, rushBroken } from '../counters';
import { BACKS, PACK } from '../presets';
import { LIVE, runOn } from './knobs';
import { GOAL_LINE_STAND } from '../goalLineStand';
import { backDoorTarget, behindLead } from '../attackingShapes';
import { other, type Player, type Phase } from './types';
import { LivePenalties } from './penalties';
import { BENCH } from '../bench';
import { SCRUM } from '../scrum';
import { ERROR_ADVANTAGE, forwardPassChance } from '../errorAdvantage';

export abstract class LiveContact extends LivePenalties {
  /** Write-only launch history for sprite handoff; never consulted by match decisions. */
  protected visualPass: (NonNullable<BallFlightSnap['source']> & { tick: number }) | null = null;
  /** Presentation history only; never consulted by match decisions. */
  protected visualContact: ContactSnap | null = null;
  /** Render metadata only: no rolls, movement or changes to the contest. */
  protected contactInfo(carrier: Player, defenders: readonly Player[], startedTick = this.tick): ContactSnap {
    const ref = (p: Player) => ({ side: p.side, slot: p.slot, who: p.key });
    const prior = this.visualContact?.startedTick === startedTick && this.visualContact.carrier.who === carrier.key ? this.visualContact : null;
    return { ...prior, startedTick, carrier: ref(carrier), defenders: defenders.map(ref),
      joinedTicks: defenders.map((p, i) => {
        const index = prior?.defenders.findIndex(d => d.side === p.side && d.slot === p.slot && d.who === p.key) ?? -1;
        return index >= 0 ? prior!.joinedTicks![index]! : i === 0 ? startedTick : this.tick;
      }) };
  }

  protected tagContact(carrier: Player, defenders: readonly Player[], startedTick = this.tick): void {
    const event = this.events[this.events.length - 1]!;
    const info = this.contactInfo(carrier, defenders, startedTick);
    const kind = event.kind;
    if (kind === 'held-up') {
      // The restart is awarded now. The bodies still have their normal down time on the line.
      this.visualContact = { ...info, outcome: kind, resolvedTick: this.tick, releaseTick: this.tick + LIVE.downTicks };
    } else {
      this.visualContact = kind === 'tackle' || kind === 'big-hit' || kind === 'break-tackle' || kind === 'strip'
        ? { ...info, outcome: kind, resolvedTick: this.tick } : null;
    }
    event.contact = this.visualContact ?? info;
  }
  /** Keep the release point on this defender's existing slide. Another contact
   * can start before he gets up, and the carrier can already be past him. */
  private beatenDefender(c: Player, d: Player, to: Vec, wrestleIndex?: number) {
    this.lock(d, 'down', 16, to);
    d.cooldownUntil = this.tick + LIVE.beatenCooldown;
    const { pos, heading } = c.body;
    const separation = sub(d.body.pos, pos);
    const along = dot(heading, separation);
    d.slide!.fall = {
      tick: this.tick, x: pos.x, y: pos.y, runX: heading.x, runY: heading.y,
      carrier: { side: c.side, slot: c.slot, who: c.key },
      wrestle: wrestleIndex !== undefined, index: wrestleIndex ?? 0,
      behind: along < 0,
    };
  }
  // ── Actions ───────────────────────────────────────────────────────────────
  /**
   * A pass to `to`. `read` (#326, a set play's scripted pass only) scales the
   * lane defender's read: 0 is a pass nobody reads, the cut-out plays' is
   * `plays.cutOutRead`. Absent, every pass is read as it always was.
   */
  protected pass(from: Player, to: Player, spillExtra = 0, read?: number): void {
    this.offloadReceiver = null;
    const flightS = dist(from.body.pos, to.body.pos) / PASS_SPEED;
    const lead = this.leadPoint(from, to, flightS);
    const forward = this.forwardAtRelease(from, to);
    if (forward) {
      if (this.recallAdvantage() || this.recallErrorAdvantage()) return;
      lead.x = from.body.pos.x + this.dir * ERROR_ADVANTAGE.flatM;
    }
    this.spillExtra = spillExtra;
    this.interceptTrait = undefined;
    // A defender sitting in the lane may pick it off: the ball then flies to him.
    const thief = read === 0 ? null : this.laneDefender(from.body.pos, lead, from.side);
    const cutOut = dist(from.body.pos, lead) > 12;
    const it = thief ? interceptTraits(thief.traits) : null;
    const slideRead = cutOut && this.tactics[from.side].attack === 'expansive' ? this.slideEffect(from.side) : 0;
    const chance = thief && it ? interceptChance(thief.stats.footyIQ, cutOut, it.bonus + slideRead) : 0;
    if (thief && it && this.rng.next() < (read === undefined ? chance : chance * read)) {
      this.ball = passFlight(from.body.pos, { ...thief.body.pos }, this.tick, this.indexOf(thief));
      this.interceptTrait = announce(it.credit);
    } else {
      this.ball = passFlight(from.body.pos, lead, this.tick, this.indexOf(to));
      if (thief && it?.gamble) {
        // The Gambler shot out of the line and missed the read: he's out of the play.
        this.emit('gamble', `${thief.name} gambles on the intercept and misses`, thief, announce(thief.traits.find((t) => t.id === 'gambler')));
        this.lock(thief, 'tackled', 12, add(thief.body.pos, scale({ x: -this.dir, y: 0 }, 1)));
        thief.cooldownUntil = this.tick + LIVE.beatenCooldown;
      }
    }
    from.pose = 'pass';
    from.poseUntil = this.tick + LIVE.passPoseTicks;
    from.catchTick = this.tick;
    this.visualPass = { tick: this.tick, player: { side: from.side, slot: from.slot, who: from.key }, headX: from.body.heading.x, headY: from.body.heading.y, speed: Math.hypot(from.body.vel.x, from.body.vel.y), odometer: from.odometer, legs: from.energy, blown: from.gas.blown };
    if (forward) this.forwardPass(from);
    this.finishBackDoorPass(from,to);
  }

  private forwardAtRelease(from: Player, to: Player): boolean {
    if (SCRUM.on <= 0) return false;
    const depth = (from.body.pos.x - to.body.pos.x) * this.dirOf(from.side);
    const hurried = this.side(other(from.side)).some(d => !this.locked(d) && dist(d.body.pos, from.body.pos) <= LIVE.pressureM
      && this.retreatLine(d) === null);
    const chance = forwardPassChance(depth, hurried);
    return chance > 0 && this.rng.next() < chance;
  }

  private forwardPass(from: Player): void {
    this.emit('error', `${from.name}'s pass leaves the hands forward`, from);
    this.events[this.events.length - 1]!.detail = 'forward-pass';
    this.react(from, 'error');
    this.beginErrorAdvantage(from, from.body.pos, 'forward-pass');
  }

  /** Keep the real lead's finish through the actual second catch; interceptions/cancellation win. */
  protected finishBackDoorPass(from: Player, to: Player): void {
    const ph=this.phase, shape=ph.kind==='play'?ph.shape:null, b=shape?.backDoor;
    if (shape?.kind!=='back-door' || !b) return;
    const lead=this.at(b.lead.side,b.lead.slot), flight=this.ball.kind==='flight'?this.ball:null;
    if (from.side!==b.caller.side || from.key!==b.caller.who || from.slot!==b.caller.slot || to.side!==b.support.side || to.key!==b.support.who || to.slot!==b.support.slot
      || lead.key!==b.lead.who || !flight || flight.via!=='pass' || flight.receiver!==this.indexOf(to)
      || (flight.to.y - lead.body.pos.y) * shape.edge <= 0
      || !behindLead(from.body.pos,flight.to,lead.body.pos,this.dir)) {
      if (ph.kind==='play') ph.shape=null;
      return;
    }
    shape.secondPass = {
      startedTick: this.tick,
      leadTo: backDoorTarget(shape, lead.slot, from.body.pos)!,
      // Run through the arrived ball along the fullback's existing line.
      supportTo: add(flight.to, scale(to.body.heading, LIVE.runOnM)),
    };
  }

  /**
   * A set play's botched pass picked off (#326): thrown toward `toward` and
   * read, it flies to the defender in the lane. False, with nothing thrown,
   * when nobody is in the lane (then it is a breakdown).
   */
  protected interceptThrow(from: Player, toward: Player): boolean {
    const lead = this.leadPoint(from, toward, dist(from.body.pos, toward.body.pos) / PASS_SPEED);
    const thief = this.laneDefender(from.body.pos, lead, from.side);
    if (!thief) return false;
    const forward = this.forwardAtRelease(from, toward);
    if (forward && (this.recallAdvantage() || this.recallErrorAdvantage())) return true;
    this.offloadReceiver = null;
    this.spillExtra = 0;
    this.interceptTrait = undefined;
    this.ball = passFlight(from.body.pos, { ...thief.body.pos }, this.tick, this.indexOf(thief));
    from.pose = 'pass';
    from.poseUntil = this.tick + LIVE.passPoseTicks;
    from.catchTick = this.tick;
    this.visualPass = { tick: this.tick, player: { side: from.side, slot: from.slot, who: from.key }, headX: from.body.heading.x, headY: from.body.heading.y, speed: Math.hypot(from.body.vel.x, from.body.vel.y), odometer: from.odometer, legs: from.energy, blown: from.gas.blown };
    if (forward) this.forwardPass(from);
    return true;
  }

  /**
   * Where to throw it so the receiver takes it on the run: he will accelerate
   * forward through the catch, so lead him by what he covers in the flight
   * (current forward speed plus acceleration, capped at his top speed) and
   * keep his drift. The ball still leaves the hands backward.
   */
  private leadPoint(from: Player, to: Player, flightS: number): Vec {
    const fwd = { x: this.dir, y: 0 };
    const v0 = dot(to.body.vel, fwd);
    const vMax = to.body.maxSpeed * LIVE.carrySpeed;
    // The lead lengthens the flight, so settle the flight time once more.
    let t = flightS;
    let lead = to.body.pos;
    for (let i = 0; i < 2; i++) {
      const ahead = runOn(v0, to.body.accel, vMax, t);
      lead = { x: to.body.pos.x + this.dir * ahead, y: to.body.pos.y + to.body.vel.y * t * 0.8 };
      t = dist(from.body.pos, lead) / PASS_SPEED;
    }
    // The ordinary release stays at least half a metre behind the passer.
    const behind = from.body.pos.x - this.dir * 0.5;
    lead.x = this.dir > 0 ? Math.min(lead.x, behind) : Math.max(lead.x, behind);
    return clampToGround(lead, 1);
  }

  /** The defender nearest the pass line and within LIVE.laneM of it, if any. */
  private laneDefender(from: Vec, to: Vec, side: Side): Player | null {
    const seg = sub(to, from);
    const len2 = seg.x * seg.x + seg.y * seg.y;
    if (len2 < 1) return null;
    let best: Player | null = null;
    let bd = LIVE.laneM;
    for (const d of this.side(other(side))) {
      if (this.locked(d) || this.retreatLine(d) !== null) continue;
      const u = clamp(dot(sub(d.body.pos, from), seg) / len2, 0.15, 0.95);
      const onLine = add(from, scale(seg, u));
      const off = dist(d.body.pos, onLine);
      if (off < bd) {
        bd = off;
        best = d;
      }
    }
    return best;
  }

  /** The actual fullback can break from depth when a runner gets a clear run at a corner. */
  protected cornerCover(c: Player, defenders: readonly Player[]): Player | null {
    if (CORNER_COVER.on !== 1 || this.scripted || this.pendingKick || this.pendingGoal) return null;
    const line = this.toLine(c);
    const pos = c.body.pos;
    if (line <= 0 || line > CORNER_COVER.readFromM || Math.min(pos.y, FIELD_WIDTH - pos.y) > CORNER_COVER.touchM
      || c.body.vel.x * this.dir <= 0) return null;
    const markersHeld = this.markersHeld(c);
    const eligible = (d: Player) => !this.locked(d) && d.subFor === null
      && !this.lapsed(d) && this.tick >= d.cooldownUntil && this.retreatLine(d) === null && !(markersHeld && this.markers.includes(this.indexOf(d)));
    const fullback = this.at(other(c.side), FULLBACK);
    if (!this.onField(fullback) || !eligible(fullback)) return null;
    const otherCover = defenders.some((d) => d !== fullback && eligible(d)
      && (dist(d.body.pos, pos) <= LIVE.tackleReach
        || ((d.body.pos.x - pos.x) * this.dir >= 0 && Math.abs(d.body.pos.y - pos.y) <= LIVE.sprintLaneW)));
    return otherCover ? null : fullback;
  }

  protected diveForCorner(c: Player, t: Player): boolean {
    const reach = sub(c.body.pos, t.body.pos);
    const distance = dist(t.body.pos, c.body.pos);
    // A regular front-on tackle keeps its ordinary contest.
    if (this.toLine(c) > CORNER_COVER.fromM || distance > CORNER_COVER.reachM
      || dot(reach, c.body.heading) < -distance * CORNER_COVER.frontCos) return false;
    const chance = cornerCoverChance(distance, speedOf(t.body), speedOf(c.body), defence(t.stats) - footwork(c.stats));
    const roll = this.rng.next();
    // A glancing touch can still stop him if he has room to stumble before the line.
    const tap = roll >= chance && roll < chance + CORNER_COVER.tapWindow && this.toLine(c) > CORNER_COVER.stumbleM;
    this.tire(t, FATIGUE.contactCost.tackler);
    if (roll >= chance && !tap) {
      this.emit('cover-miss', `${t.name} dives at ${c.name}'s legs and misses`, t);
      const toward = norm(reach);
      t.body.heading = toward;
      this.lock(t, 'dive', LIVE.contactTicks, add(t.body.pos, scale(toward, LIVE.tackleReach)));
      t.cooldownUntil = this.tick + LIVE.beatenCooldown;
      return true;
    }
    this.tire(c, FATIGUE.contactCost.carrier);
    this.emit('tackle', tap ? `Ankle tap! ${t.name} clips ${c.name}’s heels — down short` : `Try-saver! ${t.name} dives low to stop ${c.name} short`, t);
    this.visualContact = { ...this.contactInfo(c, [t]), technique: 'ankle', outcome: 'tackle', resolvedTick: this.tick };
    const event = this.events[this.events.length - 1]!;
    event.detail = tap ? 'ankle-tap' : 'try-saver';
    event.contact = this.visualContact;
    const stumble = tap ? { x: c.body.pos.x + this.dir * CORNER_COVER.stumbleM, y: c.body.pos.y } : undefined;
    this.lock(c, 'tackled', LIVE.contactTicks, stumble);
    this.lock(t, tap ? 'dive' : 'tackle', LIVE.contactTicks);
    this.phase = { kind: 'tackle', t0: this.tick, carrier: this.indexOf(c), tackler: this.indexOf(t), big: false, wrestle: null, wreck: 0 };
    this.readyDummyHalf(c.side, LIVE.contactTicks + LIVE.downTicks + LIVE.ptbTicks);
    return true;
  }

  /** Look up the current occupants again at release; an interchange reuses the slot. */
  protected calledOffloadSupport(carrier: Player): Player | null {
    if (!this.cardWeekPairings[carrier.side] || carrier.slot !== PROP || this.playCall() !== 'offload'
      || !this.onField(carrier) || carrier.subFor !== null || !traitLevel(carrier.traits, 'offloadKing')) return null;
    const fullback = this.at(carrier.side, FULLBACK);
    return this.onField(fullback) && fullback.subFor === null && !this.locked(fullback)
      && this.tick >= fullback.busyUntil && traitLevel(fullback.traits, 'jets') ? fullback : null;
  }

  protected offloadTarget(carrier: Player): { receiver: number | null; preferred: boolean } {
    const nearby = this.candidates(carrier).filter(c => dist(this.players[c.idx]!.body.pos, carrier.body.pos) < LIVE.offloadM + 2);
    const fullback = this.calledOffloadSupport(carrier);
    if (fullback) {
      const candidate = nearby.find(c => c.idx === this.indexOf(fullback));
      if (candidate && pickReceiver(carrier.body.pos, this.dir, [candidate]) !== null) {
        return { receiver: candidate.idx, preferred: true };
      }
    }
    const receiver = pickReceiver(carrier.body.pos, this.dir, nearby) ?? nearby.find(c => !c.busy)?.idx ?? null;
    return { receiver, preferred: false };
  }

  protected contest(c: Player, t: Player, committed: readonly Player[]): void {
    this.visualContact = null;
    // A botched set play's caller caught with it before his pass (#326): it has broken down, and he has tucked it.
    const botched = this.scripted;
    if (botched && botched.outcome !== 'ok' && botched.step === 1 && botched.men[0] === this.indexOf(c)) this.breakDown(c);
    const sit = this.situation(c, t, committed);
    const tr = contestTraits(c.traits, t.traits, sit, this.toLine(c) <= FINISHER_M);
    // Line him up (specials.md): his Hitman big-hit bonus counts `hit` × on his own square tackles, to the end of the half.
    tr.mods.bigHit = (tr.mods.bigHit ?? 0) + this.lineHimUpBonus(t, sit.angle === 'square');
    // The game plans weigh in: how much the attack wants the offload, how the line tackles.
    const plan = this.atkPlan(c);
    const dplan = this.defPlan();
    if (sit.support) tr.mods.offload = (tr.mods.offload ?? 0) + (plan.offload - 1) * BASE.offload + dplan.offload;
    tr.mods.bigHit = (tr.mods.bigHit ?? 0) + dplan.bigHit;
    let broken = dplan.broken;
    if (COUNTERS.rush.on === 1 && this.tactics[t.side].defence === 'rush') {
      const carry = derivedRatings({ position: ROLES[c.slot]!.name, stats: { ...c.stats, stamina: c.stamina }, traits: c.traits }).carry;
      broken = rushBroken(broken, 'rush', carry, this.planFit[t.side].defence);
    }
    // A defence a man short (#71) is stretched: easier to bust.
    tr.mods.broken = (tr.mods.broken ?? 0) + broken + (this.side(t.side).length < PLAYERS ? BIN.shortBroken : 0);
    tr.mods.edge = this.contestFitEdge(c.side, t.side);
    this.applyEdgeRace(c, t, sit.defenders, tr.mods);
    this.applySlideContact(c, tr.mods, sit.support);
    this.applyCompressedContact(c, t, committed, tr.mods, sit.support);
    // A set play's last man (#326): the play's bonus on his first contact, once.
    const sp = this.scripted;
    let chargeFight = 1;
    if (sp && !sp.bonusUsed && sp.bonusFor === this.indexOf(c)) {
      sp.bonusUsed = true;
      if (this.chargingPosts(c)) chargeFight += POSTS_CHARGE.wrestleFight;
      if (sp.bonus.broken) tr.mods.broken = (tr.mods.broken ?? 0) + sp.bonus.broken;
      if (sp.bonus.fend) tr.mods.fend = (tr.mods.fend ?? 0) + sp.bonus.fend;
      if (sp.bonus.offload) tr.mods.offload = (tr.mods.offload ?? 0) + sp.bonus.offload;
    }
    // Flat chat (specials.md): his first contact in the set busts more often, on this same roll.
    const flatLift = this.flatChatLift(c);
    if (flatLift > 0) tr.mods.broken = (tr.mods.broken ?? 0) + flatLift;
    this.startImpactCarry(c);
    const freshCarrier = c.impact !== null && c.impact.carryAt === c.catchTick && !c.impact.carryContested;
    if (freshCarrier) c.impact!.carryContested = true;
    const freshTackler = this.spendImpactTackle(t, c);
    if (freshCarrier !== freshTackler) tr.mods.edge = (tr.mods.edge ?? 0) + (freshCarrier ? 1 : -1) * BENCH.impact.contestEdge;
    if (this.scuffles) tr.mods.broken = (tr.mods.broken ?? 0) + this.scuffleLift(c.side);
    // Caught short (#1630): a man still getting back as the ball was played tackles on his heels.
    const short = this.shortOf(t);
    if (short > 0) tr.mods.broken = (tr.mods.broken ?? 0) + LIVE.shortLineBust * short;
    const outcome = resolveContest(c.stats, t.stats, this.rng.next(), sit, tr.mods);
    const credit = announce(tr.credit[outcome]);
    // Contact costs both men legs, whatever happens.
    this.tire(c, FATIGUE.contactCost.carrier);
    this.tire(t, FATIGUE.contactCost.tackler);
    const back = scale({ x: -this.dir, y: 0 }, 1);
    switch (outcome) {
      case 'strip': {
        if (this.recallAdvantage() || this.recallErrorAdvantage()) return;
        // One-on-one, he rips it free: the tackler is the new carrier.
        this.emit('strip', `${t.name} strips the ball from ${c.name}!`, t, credit);
        this.react(c, 'error');
        this.tagContact(c, [t]);
        this.lock(c, 'tackled', 14);
        this.lock(t, 'tackle', 6);
        this.ball = { kind: 'held', by: this.indexOf(t) };
        t.catchTick = this.tick;
        t.decided = false;
        t.steppedOn = -1;
        this.turnover('strip');
        return;
      }
      case 'broken':
        this.rememberSignature(c);
        this.emit('break-tackle', `${c.name} busts through ${t.name}`, c, credit);
        if (tr.credit.broken?.id === 'finisher') this.tagFinish('break-tackle',c,t);
        this.tagDuel(c, t);
        this.tagContact(c, [t]);
        this.beatenDefender(c, t, add(t.body.pos, scale(back, -1.2)));
        this.burst(c);
        return;
      case 'fend':
        this.rememberSignature(c, 'fend');
        this.emit('fend', `${c.name} palms off ${t.name}`, c, credit);
        if (tr.credit.fend?.id === 'finisher') this.tagFinish('fend',c,t);
        this.tagDuel(c, t);
        this.tagContact(c, [t]);
        this.recordMiss('fend', c, t);
        c.pose = 'fend';
        c.poseUntil = this.tick + 6;
        this.lock(t, 'tackled', 14, add(t.body.pos, scale(back, -1.5)));
        t.cooldownUntil = this.tick + LIVE.beatenCooldown;
        c.immuneUntil = this.tick + LIVE.immuneTicks;
        return;
      case 'offload': {
        const { receiver: r, preferred } = this.offloadTarget(c);
        if (r !== null) {
          this.emit('offload', `${c.name} gets the offload away to ${this.players[r]!.name}`, c, credit);
          const event = this.events[this.events.length - 1]!;
          // A Razzle Dazzle offload is the miracle ball — and the one that gets spilled; so is one the coach called for (#396).
          this.pass(c, this.players[r]!, (tr.credit.offload?.id === 'razzleDazzle' ? EDGE_COST.razzleDazzle : 0) + (this.playCall() === 'offload' ? CALLS.offload.spill : 0)
            + this.rushOffloadSpill(c.side));
          this.recordOffloadRelease(c, this.players[r]!, preferred);
          this.offloadReceiver = r;
          const defending = other(c.side);
          this.offloadUntil = this.tick + allOutRecoveryTicks(LIVE.beatenCooldown,
            this.tactics[c.side].attack, this.tactics[defending].defence,
            this.planFit[c.side].attack, this.planFit[defending].defence);
          this.lock(c, 'tackled', LIVE.contactTicks + LIVE.downTicks);
          this.lock(t, 'tackle', LIVE.contactTicks + LIVE.downTicks);
          c.busyUntil = this.tick + LIVE.contactTicks + LIVE.downTicks + 10;
          const flight = this.ball;
          if (flight.kind === 'flight') {
            const receiverId = this.players[r]!.id;
            if (this.observing === c.side && tr.credit.offload?.id === 'offloadKing' && c.id && receiverId
              && flight.receiver === r && flight.via === 'pass' && !this.events.some(e => e.detail === 'forward-pass' || e.recalled)) {
              this.lessonPass = {ball:flight, actorId:c.id, receiverId, side:c.side};
            }
            event.contact = this.visualContact = { ...this.contactInfo(c, [t]),
              outcome: 'offload', resolvedTick: this.tick, releaseTick: c.poseUntil,
              offload: { to: { ...flight.to }, arrivesTick: flight.t0 + flight.ticks } };
          }
          return;
        }
        break; // nobody there after all: a plain tackle
      }
      default:
        break;
    }
    // A high shot (2e): rare, more from a Hothead — a penalty.
    const hot = traitBoost(t.traits, 'hothead');
    if (this.rng.next() < PENALTY.highShot + PENALTY.highShotHothead * hot) {
      this.lock(c, 'tackled', LIVE.contactTicks + LIVE.downTicks);
      this.lock(t, 'tackle', LIVE.contactTicks);
      if (this.scuffles && this.offerScuffle(t, c, 'high')) return;
      this.penalize(c.body.pos, `${t.name} — high shot`, t, 'high', hot > 0 ? announce(t.traits.find((x) => x.id === 'hothead')) : undefined);
      return;
    }
    // Ball lost in the tackle (2f): a knock-on, more on a big hit and in the rain.
    if (this.rng.next() < lostInContactChance(outcome === 'big-hit', c.stats.handling, this.wx.handling)) {
      if (this.recallAdvantage() || this.recallErrorAdvantage()) return;
      this.emit('error', `${c.name} loses the ball in the tackle — knock-on`, c);
      this.react(c, 'error');
      this.tagContact(c, [t]);
      this.events[this.events.length - 1]!.detail = 'contact';
      // A big hit that knocks the ball loose is still his big hit (Line him up comes off on it).
      if (outcome === 'big-hit') this.lineHimUpHit(t);
      this.lock(c, 'tackled', LIVE.contactTicks);
      this.lock(t, 'tackle', LIVE.contactTicks);
      this.lastTouch = c.side;
      this.bounce(c.body.pos, { x: this.dir, y: (this.rng.next() - 0.5) * 0.6 }, 2.5, 12, 2);
      this.knockedOn(c, c.body.pos);
      return;
    }
    // A big hit can injure the carrier (2f; the old engine's roll): hampered until he comes off.
    if (outcome === 'big-hit' && !c.hurt && this.rng.next() < injuryChance({ injuryRisk: c.injuryRisk, traits: c.traits }, this.injuryRate)) {
      const weeks = 1 + Math.floor(this.rng.next() * 3);
      c.hurt = true;
      this.injuries.push({ teamId: this.clubIds[c.side], playerName: c.name, ...(c.id ? { playerId: c.id } : {}), weeks });
      this.emit('injury', `${c.name} is hurt in the tackle (${weeks} week${weeks > 1 ? 's' : ''})`, c);
    }
    // Held or smashed on the touchline: bundled into touch (2d).
    const nearTouch = Math.min(c.body.pos.y, FIELD_WIDTH - c.body.pos.y) < TOUCH.bundleNearM;
    if (nearTouch && this.rng.next() < (outcome === 'big-hit' ? TOUCH.bundleBigHit : TOUCH.bundle)) {
      if (this.recallAdvantage() || this.recallErrorAdvantage()) return;
      this.emit('touch', `${t.name} bundles ${c.name} into touch`, t);
      this.tagContact(c, [t]);
      this.events[this.events.length - 1]!.detail = 'bundled';
      // A big hit that bundles him into touch is still his big hit (Line him up comes off on it).
      if (outcome === 'big-hit') this.lineHimUpHit(t);
      this.lock(c, 'tackled', LIVE.contactTicks);
      this.lock(t, 'tackle', LIVE.contactTicks);
      this.lastTouch = c.side;
      this.outOfField({ x: c.body.pos.x, y: c.body.pos.y < MID_Y ? 0 : FIELD_WIDTH }, 'touch', false);
      return;
    }
    this.runDown(c, t, sit);
    if (outcome === 'big-hit') {
      // Smashed backwards at contact: no wrestle, he is down.
      this.emit('big-hit', `${t.name} smashes ${c.name} backwards!`, t, credit);
      this.lineHimUpHit(t);
      this.tagContact(c, [t]);
      if (this.scuffles && this.offerScuffle(t, c, 'big-hit')) return;
      const drive = scale(back, LIVE.driveBack);
      this.lock(c, 'tackled', LIVE.contactTicks, add(c.body.pos, drive));
      this.lock(t, 'tackle', LIVE.contactTicks, add(t.body.pos, drive));
      this.phase = { kind: 'tackle', t0: this.tick, carrier: this.indexOf(c), tackler: this.indexOf(t), big: true, wrestle: null, wreck: 0 };
      this.readyDummyHalf(c.side, LIVE.contactTicks + LIVE.downTicks + LIVE.ptbTicks);
      return;
    }
    // Held: the wrestle (§8.1). A Wrecking Ball sometimes keeps his legs pumping — more fight, more ground.
    const wb = traitBoost(c.traits, 'wreckingBall');
    const wreck = wb > 0 && this.rng.next() < LIVE.wreckDriveChance * wb ? wb : 0;
    const fight = fightOf({ ...c.stats, stamina: c.stamina }, c.energy, this.rng.next()) * (1 + WRESTLE.wreckFight * wreck) * chargeFight;
    const grip = gripOf(t.stats, t.energy, true) * (freshTackler ? 1 + BENCH.impact.grip : 1);
    const wrestle: WrestleState = { men: [this.indexOf(t)], fight, fight0: fight, grip, t0: this.tick, metres: 0, speedDiff: sit.speedDiff };
    if (t.side === this.observing && sit.defenders >= 2 && traitBoost(t.traits,'brickWall')) wrestle.brickWall = true;
    this.visualContact = this.contactInfo(c, [t]);
    this.hold(c, 'tackled');
    this.hold(t, 'tackle');
    this.phase = { kind: 'tackle', t0: this.tick, carrier: this.indexOf(c), tackler: this.indexOf(t), big: false, wrestle, wreck };
    this.readyDummyHalf(c.side, LIVE.contactTicks + LIVE.downTicks + LIVE.ptbTicks);
  }

  /** The rushed All-out offload uses the receiver's existing handling roll. */
  protected rushOffloadSpill(side: Side): number {
    return this.tactics[side].attack === 'all-out' ? this.rushEffect(side) : 0;
  }

  /**
   * The edge race (#322): an outside back carrying wide, one-on-one (or into any
   * number with `race.single` 0), busts and fends more the more Speed he has over
   * the man tackling him (less when the tackler is the quicker). Zero at equal
   * Speed; no roll of its own.
   */
  protected applyEdgeRace(c: Player, t: Player, defenders: number, mods: ContestMods): void {
    if (RACE.on !== 1 || (RACE.single === 1 && defenders !== 1)) return;
    if (RACE.backsOnly === 1 && !BACKS.includes(ROLES[c.slot]!.name)) return;
    if (RACE.wide === 1 && Math.abs(c.body.pos.y - MID_Y) <= MAX_LAT_M) return;
    const race = edgeRace(c.stats.speed, t.stats.speed);
    if (race.broken === 0) return;
    mods.broken = (mods.broken ?? 0) + race.broken;
    mods.fend = (mods.fend ?? 0) + race.fend;
  }

  /** Middle gang tackles read the committed men's Contact D; edge backs exploit the overlap. */
  protected applyCompressedContact(c: Player, t: Player, committed: readonly Player[], mods: ContestMods, support: boolean): void {
    const effect = this.compressedEffect(c.side);
    if (effect <= 0) return;
    const middle = Math.abs(c.body.pos.y - MID_Y) <= MAX_LAT_M;
    if (this.tactics[c.side].attack === 'grind' && middle) {
      const men = committed.filter((d) => dist(d.body.pos, c.body.pos) < LIVE.secondManM);
      if (!men.length) return;
      const contactD = men.reduce((sum, d) => sum + derivedRatings({ position: ROLES[d.slot]!.name,
        stats: { ...d.stats, stamina: d.stamina }, traits: d.traits }).contactD, 0) / men.length;
      const squeeze = compressedContact(effect, contactD, support);
      mods.broken = (mods.broken ?? 0) + squeeze.broken!;
      if (support) mods.offload = (mods.offload ?? 0) + squeeze.offload!;
    } else if (this.tactics[c.side].attack === 'expansive' && !middle && BACKS.includes(ROLES[c.slot]!.name)) {
      // Faster outside backs turn the missing edge defender into a break, on the existing roll:
      // by his Speed (#465), or by his Speed over his tackler's (#322, `expansiveRelative`).
      const pace = COUNTERS.compressed.expansiveRelative === 1
        ? Math.max(0, 1 + (c.stats.speed - t.stats.speed) / FIT.leagueAverage) : c.stats.speed / 60;
      mods.broken = (mods.broken ?? 0) + effect * pace;
    }
  }

  /** Drift leaves an inside gap for the pack, and cannot reset for the offload receiver. */
  protected applySlideContact(c: Player, mods: ContestMods, support: boolean): void {
    if (this.tick > this.offloadUntil) this.offloadReceiver = null;
    const slide = this.slideEffect(c.side);
    if (slide > 0) {
      const attack = this.tactics[c.side].attack;
      if (attack === 'expansive' && Math.abs(c.body.pos.y - MID_Y) > MAX_LAT_M) mods.edge = (mods.edge ?? 0) - slide;
      if (attack === 'grind' && PACK.includes(ROLES[c.slot]!.name)) {
        if (support) mods.offload = (mods.offload ?? 0) + slide;
        mods.broken = (mods.broken ?? 0) + slide;
      }
      if (attack === 'all-out' && this.offloadReceiver === this.indexOf(c)) mods.broken = (mods.broken ?? 0) + slide;
    }
  }

  /** Keep a man in the wrestle: locked where he stands, for another tick or two. */
  private hold(p: Player, pose: string): void {
    p.pose = pose;
    p.poseUntil = this.tick + 2;
    p.lockUntil = this.tick + 2;
    p.body.vel = { x: 0, y: 0 };
    p.slide = null;
  }

  /** Spend some of a player's legs (× his drain rate); announce him once when he is cooked. */
  private tire(p: Player, amount: number): void {
    const pressureCost = p.side === this.attacking ? 1 : 1 + this.goalLinePressure(this.attacking) * GOAL_LINE_STAND.defenceLegs;
    p.energy = Math.max(0, p.energy - amount * p.drain * pressureCost);
    this.checkLegs(p);
  }

  protected checkLegs(p: Player): void {
    if (!p.gassed && p.energy < FATIGUE.spentAt) {
      p.gassed = true;
      this.emit('gassed', `${p.name} is cooked`, p);
    } else if (p.gassed && p.energy > FATIGUE.gassedReset) p.gassed = false;
  }

  /**
   * One tick of the wrestle: free defenders arriving join it (up to three),
   * the carrier drives on while his fight lasts, everyone in it pays legs.
   * Returns true when he is held (go to ground); a late bust or a try ends it here.
   */
  protected stepWrestle(ph: Extract<Phase, { kind: 'tackle' }>, w: WrestleState): boolean {
    const c = this.players[ph.carrier]!;
    for (const d of this.side(other(c.side))) {
      if (w.men.length >= WRESTLE.maxMen) break;
      const i = this.indexOf(d);
      if (w.men.includes(i) || this.locked(d) || this.retreatLine(d) !== null || this.tick < d.cooldownUntil || dist(d.body.pos, c.body.pos) > LIVE.tackleReach + 0.3) continue;
      w.men.push(i);
      const freshTackler = this.spendImpactTackle(d, c);
      w.grip += gripOf(d.stats, d.energy, false) * (freshTackler ? 1 + BENCH.impact.grip : 1);
      this.tire(d, FATIGUE.contactCost.tackler);
    }
    const men = w.men.map((i) => this.players[i]!);
    this.visualContact = this.contactInfo(c, men, ph.t0);
    const dt = TICK_S;
    const end = wrestleTick(w, men.map((d) => holdOf(d.stats, d.energy)), dt, (this.tick - w.t0) * dt);
    this.tire(c, FATIGUE.wrestleCost.carrierPerMan * men.length * dt);
    for (const d of men) this.tire(d, FATIGUE.wrestleCost.tackler * dt);
    // He keeps driving while there is fight in him; they go with him.
    const step = driveSpeed(w.fight / w.fight0, men.length) * dt;
    w.metres += step;
    const shift = { x: this.dir * step, y: 0 };
    c.body.pos = clampToGround(add(c.body.pos, shift), 0.5);
    for (const d of men) d.body.pos = clampToGround(add(d.body.pos, shift), 0.5);
    if (inGoal(c.body.pos, this.dir)) {
      // Driven over the line in the tackle: a try, unless they hold him up (#652).
      if (HELD_UP.on === 1 && this.heldUpInWrestle(ph, w, c, men)) return false;
      for (const d of men) this.lock(d, 'down', LIVE.downTicks);
      this.score(c);
      return false;
    }
    if (end === 'free') {
      // The defenders' grip went before his fight: he is through.
      this.rememberSignature(c);
      this.emit('break-tackle', `${c.name} fights out of the tackle!`, c);
      if (men.length === 1) this.tagDuel(c, men[0]!);
      this.tagContact(c, men, ph.t0);
      this.events[this.events.length - 1]!.detail = 'wrestle';
      men.forEach((d, i) => this.beatenDefender(c, d, add(d.body.pos, { x: -this.dir * 0.8, y: 0 }), i));
      c.lockUntil = this.tick;
      c.pose = 'run';
      c.poseUntil = 0;
      this.burst(c);
      this.phase = { kind: 'play' };
      return false;
    }
    if (end === null) {
      this.hold(c, 'tackled');
      for (const d of men) this.hold(d, 'tackle');
      return false;
    }
    const t = this.players[ph.tackler]!;
    if (this.scuffles && men.length > 1 && this.offerScuffle(t, c, 'ruck')) return false;
    const help = men.length > 1 ? ` (${men.length} men)` : '';
    const after = w.metres >= 1 ? ` after ${w.metres.toFixed(1)} m` : '';
    this.emit('tackle', ph.wreck > 0 ? `${t.name} hangs on as ${c.name} drives through the tackle${after}` : `${t.name} wraps up ${c.name}${after}${help}`, t, ph.wreck > 0 ? announce(c.traits.find((x) => x.id === 'wreckingBall')) : undefined);
    if (w.brickWall) this.creditWall(t,men);
    this.tagContact(c, men, ph.t0);
    return true;
  }

  private creditWall(actor: Player, men: readonly Player[]) {
    if (actor.side !== this.observing || !actor.id) return;
    const help = men.find(p => p.id && p.id !== actor.id);
    if (help?.id) this.events[this.events.length-1]!.missionPlay = {
      skill:'brickWall',kind:'team-tackle',actorId:actor.id,teammateId:help.id,teammate:help.name,
    };
  }

  /**
   * Held up over the line (#652, BAK-208 §8.1). A carrier in contact as he
   * reaches the line, driven over in the wrestle or met on it in open play,
   * may be kept off the ground by any defender on him (a lone one only with
   * little drive left in him while `heldUp.oneManFight` < 1). One roll, only then (`holdUp`): their numbers and hold
   * (Strength and legs) against his, less the drive and momentum he brings,
   * and the traits. Held: no try, and a play-the-ball 10 m out by him with the
   * tackle counted (a handover there on the last), as the rules give.
   */
  protected heldUpInWrestle(ph: Extract<Phase, { kind: 'tackle' }>, w: WrestleState, c: Player, men: readonly Player[]): boolean {
    return this.holdUp(c, men, w.fight0 > 0 ? w.fight / w.fight0 : 0, w.speedDiff ?? 0, ph.t0);
  }

  /**
   * Met on the line in open play: the free defenders within `heldUp.reachM` as he
   * carries it over are on him (three at most, nearest first); his drive is his
   * speed over his top speed. False, with no roll, when nobody is.
   */
  protected heldUpAtLine(h: Player): boolean {
    const held = this.markersHeld(h);
    const men = this.side(other(h.side))
      .filter((d) => !(held && this.markers.includes(this.indexOf(d))) && !this.locked(d) && this.retreatLine(d) === null && this.tick >= d.cooldownUntil && !this.lapsed(d) && dist(d.body.pos, h.body.pos) <= HELD_UP.reachM)
      .sort((a, b) => dist(a.body.pos, h.body.pos) - dist(b.body.pos, h.body.pos))
      .slice(0, WRESTLE.maxMen);
    if (men.length === 0) return false;
    const drive = h.body.maxSpeed > 0 ? speedOf(h.body) / h.body.maxSpeed : 0;
    return this.holdUp(h, men, drive, speedOf(h.body) - speedOf(men[0]!.body), this.tick);
  }

  private holdUp(c: Player, men: readonly Player[], fightLeft: number, speedDiff: number, startedTick: number): boolean {
    if (!heldUpContest(men.length, fightLeft)) return false;
    const walls = men.map((d) => traitBoost(d.traits, 'brickWall'));
    const wall = Math.max(...walls);
    const chance = heldUpChance({
      men: men.length,
      hold: men.reduce((a, d) => a + holdOf(d.stats, d.energy), 0) / men.length,
      carrierHold: holdOf(c.stats, c.energy),
      fightLeft,
      speedDiff,
      wreckingBall: traitBoost(c.traits, 'wreckingBall'),
      brickWall: wall,
    });
    if (this.rng.next() >= chance) return false;
    if (this.recallAdvantage()) return true;
    if (this.phase.kind === 'play') {
      this.startImpactCarry(c);
      for (const d of men) this.spendImpactTackle(d, c);
    }
    const t = men[0]!;
    const who = men.length > 1 ? `${men.slice(0, -1).map((d) => d.name).join(', ')} and ${men[men.length - 1]!.name}` : t.name;
    const credit = men.length >= 2 && wall > 0 ? announce(men[walls.indexOf(wall)]!.traits.find((x) => x.id === 'brickWall')) : undefined;
    this.emit('held-up', `Held up! ${who} ${men.length > 1 ? 'keep' : 'keeps'} ${c.name} off the ground`, t, credit);
    if (credit) this.creditWall(men[walls.indexOf(wall)]!,men);
    if (men.length === 1) this.tagDuel(t, c);
    this.endGoalLineStand('held-up');
    this.tagContact(c, men, startedTick);
    this.lock(c, 'down', LIVE.downTicks);
    for (const d of men) this.lock(d, 'down', LIVE.downTicks);
    if (this.siren) {
      this.endHalf(); // the ball is dead
      return true;
    }
    // Play-the-ball 10 m out, level with where he was held; the count goes on, and on the last it is a handover there.
    const line = this.dir > 0 ? FIELD_LENGTH : 0;
    const spot = { x: line - this.dir * HELD_UP.restartM, y: clamp(c.body.pos.y, TOUCH.restartInM, FIELD_WIDTH - TOUCH.restartInM) };
    const count = this.takeErrorTackleZero(c) ? this.tackles : this.tackles + 1;
    if (count >= SET_TACKLES) {
      this.emit('handover', `Held up on the last — handover to ${this.names[other(c.side)]}`, c);
      this.startSetPiece(other(c.side), spot, 'ptb');
    } else this.startSetPiece(c.side, spot, 'ptb', c.slot, count);
    return true;
  }

  /**
   * Over the line: keep going round toward the posts for the bonus zone? Only
   * while no defender is close, not yet between the posts, not near the dead-ball
   * line, and not for long.
   */
  protected goForBonus(h: Player): boolean {
    const dir = this.dirOf(h.side);
    const posts = postsFor(dir, FIELD_LENGTH, MID_Y);
    if (inBonusZone(h.body.pos, posts, dir)) return false;
    if (this.overLineAt >= 0 && this.tick - this.overLineAt >= GOALS.bonusMaxTicks) return false;
    if ((h.body.pos.x - posts.x) * dir >= IN_GOAL - GOALS.bonusDeadM) return false;
    return !this.side(other(h.side)).some((d) => !this.locked(d) && dist(d.body.pos, h.body.pos) < GOALS.bonusClearM);
  }

  protected score(scorer: Player): void {
    this.takeAdvantage(scorer.side);
    this.takeErrorAdvantage(scorer);
    this.endGoalLineStand('try');
    // A runner can ground it just after the catch; kick regathers and placements alone do not use a carry.
    if (this.phase.kind === 'play' && scorer.impact?.runAt === scorer.catchTick && scorer.impact.runM > 0) this.startImpactCarry(scorer);
    this.retreat = null;
    this.overLineAt = -1;
    const dir = this.dirOf(scorer.side);
    const bonus = inBonusZone(scorer.body.pos, postsFor(dir, FIELD_LENGTH, MID_Y), dir);
    this.tries[scorer.side]++;
    this.concededRun[other(scorer.side)]++;
    this.concededRun[scorer.side] = 0;
    this.points[scorer.side] += bonus ? NINES.bonusTryPoints : NINES.tryPoints;
    this.rememberSignature(scorer, 'try');
    this.emit('try', bonus ? `TRY! ${scorer.name} goes round under the posts — five points for ${this.names[scorer.side]}` : `TRY! ${scorer.name} dives over for ${this.names[scorer.side]}`, scorer);
    if (bonus) this.events[this.events.length - 1]!.detail = 'bonus';
    // Dive and slide, then up to celebrate on the spot — he stays put until the restart.
    this.lock(scorer, 'dive', 10, add(scorer.body.pos, scale({ x: this.dir, y: 0 }, 1.5)));
    scorer.poseUntil = this.tick + LIVE.tryTicks;
    for (const p of this.side(scorer.side)) {
      if (p === scorer) continue;
      p.pose = 'celebrate';
      p.poseUntil = this.tick + LIVE.tryTicks;
    }
    this.phase = { kind: 'try', t0: this.tick, scorer: this.indexOf(scorer) };
    this.considerBreak('try');
  }

  // ── Who goes where ────────────────────────────────────────────────────────
  /** Markers stay square until the ball is clear of the ruck or the dummy-half darts. */
  protected markersHeld(carrier: Player, hold = this.defPlan().markerHold): boolean {
    return this.tick < this.ruckPlayedAt + LIVE.markerReleaseTicks * hold && carrier !== this.dummyHalf(carrier.side);
  }

  protected committed(h: Player, defenders: readonly Player[]): Player[] {
    // Markers stay square at the ruck until the ball is well clear of it; they
    // may only pounce early on a dummy-half dart. Otherwise the first receiver
    // runs at the line, not at the two men standing over the mark.
    const dplan = this.defPlan();
    const held = this.markersHeld(h, dplan.markerHold);
    const free = defenders.filter((d) => !this.locked(d) && this.retreatLine(d) === null && this.tick >= d.cooldownUntil && !(held && this.markers.includes(this.indexOf(d))));
    // A defender already behind the carrier can only chase; the ones in front
    // of him are the tackle, so they rank first.
    const behind = (d: Player): boolean => (d.body.pos.x - h.body.pos.x) * this.dir < 0;
    // Each defender's cost worked out once, then a stable sort on it (the same order as sorting the men).
    const ranked = free.map((d) => ({ d, cost: dist(d.body.pos, h.body.pos) + (behind(d) ? 60 : 0) + (this.markers.includes(this.indexOf(d)) ? 8 : 0) }));
    ranked.sort((a, b) => a.cost - b.cost);
    for (let i = 0; i < ranked.length; i++) free[i] = ranked[i]!.d;
    const ahead = free.filter((d) => !behind(d)).length;
    // A broken line (two or fewer still in front) sends everyone in range after him.
    const n = ahead <= 2 ? 4 : free[2] && dist(free[2].body.pos, h.body.pos) < 5 ? 3 : 2;
    // Gang-tackle with a nearby spare man, rather than dragging an edge defender
    // across the pitch. Both fits set reach; a fitted middle reads help earlier.
    let squeeze = 0;
    if (this.tactics[h.side].attack === 'grind' && Math.abs(h.body.pos.y - MID_Y) <= MAX_LAT_M && this.compressedEffect(h.side) > 0) {
      const help = free[n + dplan.commit];
      const reach = compressedCommitReach(this.planFit[h.side].attack, this.planFit[other(h.side)].defence);
      if (help && dist(help.body.pos, h.body.pos) <= reach) squeeze = 1;
    }
    return free.slice(0, Math.min(4, n + dplan.commit + squeeze));
  }
}
