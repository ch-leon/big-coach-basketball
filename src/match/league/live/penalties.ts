import { SCUFFLE, autoScuffle, scuffleChance, type Scuffle } from '../scuffle';
import { makeRng } from '../../../utils/rng';
import { TICK_S } from '../../core/engine';
import { FIELD_LENGTH, FIELD_WIDTH, MID_Y, clampToGround } from '../../core/field';
import { bounceFlight, kickFlight } from '../../core/ball';
import type { Side } from '../../core/snapshot';
import { dist, type Vec } from '../../core/vec';
import { FULLBACK, PLAYERS } from '../roles';
import { bootMult } from '../traits';
import { traitBoost } from '../../../data/traits';
import { NINES } from '../rules';
import { GOALS, goalChance, postsFor } from '../goals';
import { PENALTY, choosePenalty, type PenaltyChoice } from '../penalties';
import { twentySpot } from '../touch';
import { BIN, binReason, binReasonText, sinBinChance, type BinReason } from '../sinbin';
import { LIVE } from './knobs';
import { other, type Player, type Phase } from './types';
import { LiveRestarts } from './restarts';

interface OffsideAdvantage {
  side: Side;
  mark: Vec;
  why: string;
  offender: Pick<Player, 'side' | 'slot' | 'name'>;
  until: number;
}

export abstract class LivePenalties extends LiveRestarts {
  // The incident stays at the original mark until the next simulation tick.
  // A watched runner pauses here. A worker goes straight to the seeded verdict.
  private incident: { prompt: Scuffle; offender: Player; victim: Player; spot: Vec } | null = null;
  private hadScuffle = false;
  private lift?: { side: Side; set: number };

  get pendingScuffle(): Scuffle | null { return this.incident?.prompt ?? null; }

  protected scuffleLift(side: Side): number {
    if (this.lift?.side !== side) return 0;
    // Follow the first attacking set, including when the other team won the penalty.
    if (this.lift.set < 0) this.lift.set = this.sets[side];
    return this.lift.set === this.sets[side] ? SCUFFLE.carry : 0;
  }

  protected offerScuffle(offender: Player, victim: Player, cause: Scuffle['cause'], scripted = false): boolean {
    if (!this.scuffles || this.hadScuffle || this.siren || this.golden || this.advantage || this.errorAdvantage
      || scripted !== (this.scuffles.mode === 'scripted')
      || offender.hurt || victim.hurt || offender.side === victim.side
      || this.binnedOf('home') >= BIN.maxOut || this.binnedOf('away') >= BIN.maxOut) return false;
    if (this.scuffles.mode === 'certain') {
      // A gang tackle is cause enough only after the break, for a first half with no big hit or high shot.
      if (this.matchSeconds < SCUFFLE.settle || (cause === 'ruck' && this.half === 1)) return false;
    } else if (!scripted) {
      const chance = scuffleChance(cause, traitBoost(offender.traits,'hothead') + traitBoost(victim.traits,'hothead'),
        traitBoost(offender.traits,'hitman'), this.points.home - this.points.away);
      // Its own stream. Declining a scuffle must not change the next tackle.
      if (makeRng((this.matchSeed ^ this.tick ^ 0x68616e64) >>> 0).next() >= chance) return false;
    }
    const fighter = (p: Player) => ({ key:p.key, name:p.name, strength:p.stats.strength, energy:p.energy });
    const home = fighter(offender.side === 'home' ? offender : victim);
    const away = fighter(offender.side === 'away' ? offender : victim);
    const prompt = {home, away, tick:this.tick, offender:offender.side, cause,
      automatic:autoScuffle(this.matchSeed,this.tick,home,away)};
    this.hadScuffle = true;
    this.incident = { prompt, offender, victim, spot:{...victim.body.pos} };
    this.emit('scuffle', `BIFF! ${offender.name} and ${victim.name} have hold of each other’s jumpers!`, offender);
    this.events[this.events.length - 1]!.detail = cause;
    return true;
  }

  protected settleScuffle(): void {
    const {prompt, offender, victim, spot} = this.incident!;
    this.incident = null;
    const decision = this.scuffles?.decision;
    const winner = decision?.tick === prompt.tick ? decision.winner : prompt.automatic;
    if (winner === 'draw') this.emit('scuffle-draw', 'The ref pulls them apart. Call it a draw.', offender);
    else {
      const top = offender.side === winner ? offender : victim;
      this.emit('scuffle-win', `${top.name} edges it. A lift for ${this.names[winner]}!`, top);
      this.lift = { side:winner, set:-1 };
    }
    this.sendToBin(offender, 'scuffle');
    this.sendToBin(victim, 'scuffle');
    const high = prompt.cause === 'high';
    this.awardPenalty(spot, high ? `${offender.name} — high shot` : `${offender.name} started the scuffle`,
      offender, high ? 'high' : 'scuffle');
  }

  // ── Penalties (2e) ────────────────────────────────────────────────────────
  protected advantage: OffsideAdvantage | null = null;

  /** Returns true for a whistle. The existing discipline draw also decides whether an offside is safe to play through. */
  protected penalize(spot: Vec, why: string, culprit: Player, kind: 'offside' | 'high' | 'kickoff', trait?: string): boolean {
    const side = other(culprit.side);
    const reason = kind === 'kickoff' ? null : this.binFor(culprit, spot, kind);
    if (kind === 'offside' && reason === null && PENALTY.advantageTicks > 0 && !this.siren && this.holder()?.side === side) {
      const { side: defending, slot, name } = culprit;
      this.advantage ??= { side, mark: { ...spot }, why, offender: { side: defending, slot, name }, until: this.tick + PENALTY.advantageTicks };
      this.emit('advantage', `Advantage to ${this.names[side]} — ${why}`, culprit);
      return false;
    }
    // High shots, bin-worthy fouls and infringements at a dead ball take precedence.
    this.advantage = null;
    this.awardPenalty(spot, why, culprit, kind, trait, reason ? { culprit, reason } : undefined);
    return true;
  }

  protected recallAdvantage(): boolean {
    const a = this.advantage;
    if (!a) return false;
    this.advantage = null;
    this.awardPenalty(a.mark, a.why, a.offender, 'offside', undefined, undefined, true);
    return true;
  }

  protected takeAdvantage(side: Side): void {
    const a = this.advantage;
    if (!a || side !== a.side) return;
    this.advantage = null;
    this.emit('advantage-over', `Advantage over — play on, ${this.names[side]}`, a.offender);
  }

  /** A completed tackle settles the passage before six again. Returns true if it comes back. */
  protected settleTackleAdvantage(carrier: Player): boolean {
    if (this.gainedAdvantage(carrier)) {
      this.takeAdvantage(carrier.side);
      return false;
    }
    return this.recallAdvantage();
  }

  private gainedAdvantage(h: Player): boolean {
    const a = this.advantage;
    return !!a && h.side === a.side && (h.body.pos.x - a.mark.x) * this.dirOf(a.side) >= PENALTY.advantageGainM;
  }

  protected stepAdvantage(h: Player | null): void {
    const a = this.advantage;
    if (!a) return;
    if (h?.side === a.side && this.phase.kind === 'play' && (this.gainedAdvantage(h) || this.lineBrokenBy === a.side)) this.takeAdvantage(a.side);
    else if (this.tick >= a.until) this.recallAdvantage();
  }

  /** Use the original mark, the current clock and the normal captain's choice. */
  private awardPenalty(
    spot: Vec, why: string, culprit: Pick<Player, 'side' | 'slot' | 'name'>, kind: 'offside' | 'high' | 'kickoff' | 'scuffle',
    trait?: string, bin?: { culprit: Player; reason: BinReason }, recalled = false,
  ): void {
    const offender = culprit.side;
    const award = other(offender);
    const dir = this.dirOf(award);
    this.emit('penalty', recalled ? `Penalty to ${this.names[award]} — no advantage, back to the mark` : `Penalty to ${this.names[award]} — ${why}`, culprit, trait);
    const event = this.events[this.events.length - 1]!;
    event.detail = kind;
    if (recalled) event.recalled = true;
    if (this.goalLineRun?.side === offender) this.endGoalLineStand('turnover');
    this.goalLineSetPending = false;
    // No sin bin for a kick-off dead on the full (#397). The roll already happened in binFor.
    if (kind !== 'kickoff' && this.toLineFor(award, spot) <= BIN.redZoneM) this.ownTwentyPens[offender]++;
    if (bin) this.sendToBin(bin.culprit, bin.reason);
    this.pendingKick = null;
    this.pendingGoal = null;
    this.kickFrom = null;
    this.outPending = null;
    this.overLineAt = -1;
    const line = dir > 0 ? FIELD_LENGTH : 0;
    const mark = clampToGround({ x: dir > 0 ? Math.min(spot.x, line - 10) : Math.max(spot.x, line + 10), y: spot.y }, 1);
    const kicker = this.goalKicker(award);
    const halfS = (this.golden ? NINES.goldenPointMinutes : this.length.halfMinutes) * 60;
    const halfLeftS = Math.max(0, halfS - this.clockTicks * TICK_S);
    const shot = goalChance(mark, postsFor(dir, FIELD_LENGTH, MID_Y), kicker.stats.shooting, this.goalAcc(kicker));
    const choice = choosePenalty({
      shotChance: shot,
      toLine: this.toLineFor(award, mark),
      matchLeftS: this.golden ? halfLeftS : (this.length.halves - this.half) * halfS + halfLeftS,
      halfLeftS,
      siren: this.siren,
      margin: this.points[award] - this.points[offender],
      captain: this.captain[award],
      ...(this.chaseOf(award, this.toLineFor(award, mark)) > 0 ? { chasing: true } : {}),
    });
    if (this.siren && choice !== 'goal') {
      this.endHalf();
      return;
    }
    this.penaltyUp = { side: award, mark, choice, shot, phase: this.phase, called: false };
    this.takePenalty(award, mark, choice);
  }

  /** The penalty is taken: the captain's choice, or the coach's over it (#396). Each is said and shown. */
  protected takePenalty(award: Side, mark: Vec, choice: PenaltyChoice): void {
    const dir = this.dirOf(award);
    const kicker = this.goalKicker(award);
    const say = { goal: `${this.names[award]} take the shot at goal`, tap: `${this.names[award]} tap and go`, touch: `${this.names[award]} kick for touch` } as const;
    // The named goal-kicker (N11) takes the shot; a kick for touch is the slot-5 kicker's, as before.
    const taker = choice === 'goal' ? kicker : this.kicker(award);
    this.emit('penalty-choice', say[choice], taker);
    this.events[this.events.length - 1]!.detail = choice;
    this.attacking = award;
    this.dir = dir;
    this.tackles = 0;
    this.lastPlay = false;
    this.kickCall = this.fgCall = null;
    this.looseFor = null;
    this.markers = [];
    this.retreat = null;
    if (choice === 'tap') this.startSetPiece(award, mark, 'tap', undefined, 0, 'penalty');
    else {
      this.ball = { kind: 'held', by: this.indexOf(taker) };
      this.phase = choice === 'goal'
        ? { kind: 'conversion', t0: this.tick, side: award, kicker: this.indexOf(taker), spot: mark, readyAt: 0, good: null, what: 'penalty' }
        : { kind: 'penalty', t0: this.tick, side: award, spot: mark, kicker: this.indexOf(taker), kicked: false };
    }
    // The coach's window (#396) follows the penalty to the phase that takes it.
    if (this.penaltyUp) {
      this.penaltyUp.choice = choice;
      this.penaltyUp.phase = this.phase;
    }
  }

  /** The penalty won and not yet taken (#396): the tap not yet played, the shot not yet struck, the kick for touch not yet gone. */
  protected penaltyOpen(): { side: Side; mark: Vec; choice: PenaltyChoice; shot: number; called: boolean } | null {
    const pen = this.penaltyUp;
    const ph = this.phase;
    if (!pen || ph !== pen.phase) return null;
    if (ph.kind === 'conversion' && ph.good !== null) return null;
    if (ph.kind === 'penalty' && ph.kicked) return null;
    return pen;
  }

  /** A penalty kicked for touch: the kicker to the mark, then the ball out 25-odd metres downfield. */
  protected stepPenaltyKick(ph: Extract<Phase, { kind: 'penalty' }>): void {
    if (ph.kicked) return;
    const k = this.players[ph.kicker]!;
    if (this.tick < ph.t0 + PENALTY.minTicks) return;
    if (dist(k.body.pos, ph.spot) > 1 && this.tick < ph.t0 + PENALTY.maxTicks) return;
    ph.kicked = true;
    const dir = this.dirOf(ph.side);
    const line = dir > 0 ? FIELD_LENGTH : 0;
    const gain = PENALTY.touchGainM * bootMult(k.traits).dist * this.wx.kickDistance;
    const x = dir > 0 ? Math.min(k.body.pos.x + gain, line - 10) : Math.max(k.body.pos.x - gain, line + 10);
    const y = k.body.pos.y < MID_Y ? -2 : FIELD_WIDTH + 2;
    this.lock(k, 'kick', LIVE.kickLockTicks);
    this.ball = kickFlight(k.body.pos, { x, y }, this.tick, null, 10);
    this.lastKicker = ph.kicker;
    this.penaltyKickUp = { side: ph.side };
  }

  // ── Sin bins (#71) ────────────────────────────────────────────────────────
  /**
   * A penalty may send the offender to the sin bin for BIN.minutes of match
   * clock: more likely for a high shot, in his own 20 (a professional foul),
   * again after repeated infringements there, and for a Hitman or Hothead. One
   * roll on every penalty whatever the chance, so turning bins off with the
   * knobs leaves a match the same until a bin would have happened.
   */
  protected binFor(culprit: Player, spot: Vec, kind: 'offside' | 'high'): BinReason | null {
    const offender = culprit.side;
    const own20 = this.toLineFor(other(offender), spot) <= BIN.redZoneM;
    const prior = this.ownTwentyPens[offender];
    const r = this.rng.next();
    const out = PLAYERS - this.side(offender).length;
    const sit = { high: kind === 'high', own20, prior, hitman: traitBoost(culprit.traits, 'hitman'), hothead: traitBoost(culprit.traits, 'hothead') };
    return out >= BIN.maxOut || r >= sinBinChance(sit) ? null : binReason(sit);
  }

  private sendToBin(culprit: Player, reason: BinReason): void {
    const offender = culprit.side;
    culprit.binUntilS = this.matchSeconds + BIN.minutes * 60;
    culprit.binSpot = this.interchangeSpot(culprit);
    culprit.subFor = null;
    if (culprit.subFresh) {
      // Fresh legs (#367) was taking him off: it waits for the next man instead.
      culprit.subFresh = false;
      this.freshLegs[offender].pending = true;
    }
    culprit.cooldownUntil = culprit.immuneUntil = culprit.burstUntil = 0;
    this.refreshOnField();
    this.emit('sin-bin', `${culprit.name} is sent to the sin bin — ${binReasonText(reason)}`, culprit);
    this.events[this.events.length - 1]!.detail = reason;
    this.react(culprit, 'bin');
  }

  /** Time served: back on from the touchline. */
  protected binClock(): void {
    for (const p of this.players) {
      if (p.binUntilS < 0 || this.matchSeconds < p.binUntilS) continue;
      this.retreat?.eligible.delete(p);
      this.retreat?.markers.delete(p);
      p.binUntilS = -1;
      this.refreshOnField();
      this.emit('sin-bin-return', `${p.name} is back from the sin bin`, p);
    }
  }

  /** Men each side has in the sin bin now. */
  binnedOf(side: Side): number {
    return PLAYERS - this.side(side).length;
  }

  /** A kicker's goal accuracy (spread: lower is truer): Big Boot, and the wind blowing it off line (2f). */
  protected goalAcc(k: Player): number {
    return bootMult(k.traits).acc * this.wx.goalSpread;
  }

  /** Where a kick at goal comes down: just over the bar between the uprights, or wide of one. */
  protected goalAim(posts: Vec, dir: 1 | -1, good: boolean): Vec {
    const r = this.rng.next();
    const y = good ? posts.y + (r - 0.5) * 1.6 * GOALS.halfPosts : posts.y + (r < 0.5 ? -1 : 1) * (GOALS.halfPosts + 0.5 + Math.abs(r - 0.5) * 6);
    return { x: posts.x + dir * 6, y };
  }

  /** A field goal is on: the last minutes (any time in golden point), the scores close, in range, late in the set. */
  protected fieldGoalOn(h: Player): boolean {
    if (this.half < this.length.halves || this.siren) return false;
    const left = this.length.halfMinutes * 60 - this.clockTicks * TICK_S;
    if ((!this.golden && left > GOALS.fieldGoalLastS) || this.tackles < GOALS.fieldGoalFromTackle) return false;
    const margin = this.points[h.side] - this.points[other(h.side)];
    if (margin < GOALS.fieldGoalMargin[0] || margin > GOALS.fieldGoalMargin[1]) return false;
    return dist(h.body.pos, postsFor(this.dirOf(h.side), FIELD_LENGTH, MID_Y)) <= GOALS.fieldGoalRangeM;
  }

  /** Off the boot: charged down, or in the air to the posts. */
  protected launchGoal(): void {
    const g = this.pendingGoal;
    if (!g || this.tick < g.at || this.recallAdvantage()) return;
    this.pendingGoal = null;
    const k = this.players[g.kicker]!;
    const dir = this.dirOf(k.side);
    if (this.rng.next() < GOALS.chargeDown) {
      const d = [...this.side(other(k.side))]
        .sort((a, b) => dist(a.body.pos, k.body.pos) - dist(b.body.pos, k.body.pos))[0];
      // A short or grounded nearest man cannot be replaced by a distant defender.
      if (d && !this.locked(d) && this.retreatLine(d) === null) {
        this.emit('charge-down', `${d.name} charges down the field goal!`, d);
        this.ball = bounceFlight(k.body.pos, { x: -dir, y: (this.rng.next() - 0.5) * 1.2 }, this.tick, 4, 14, 2);
        this.looseFor = null;
        return;
      }
    }
    const posts = postsFor(dir, FIELD_LENGTH, MID_Y);
    this.endGoalLineStand('goal-attempt');
    const good = this.rng.next() < goalChance(k.body.pos, posts, k.stats.shooting, this.goalAcc(k));
    this.ball = kickFlight(k.body.pos, this.goalAim(posts, dir, good), this.tick, null, 8);
    this.goalUp = { side: k.side, kicker: g.kicker, good };
    this.emit('drop-goal', `${k.name} drops for the field goal…`, k);
  }

  /** A field goal comes down: a point and the restart, or a miss and the ball back to the defence on their 20. */
  protected resolveGoal(): void {
    const g = this.goalUp!;
    this.goalUp = null;
    const k = this.players[g.kicker]!;
    if (g.good) this.points[g.side] += NINES.fieldGoalPoints;
    this.emit('field-goal', g.good ? `FIELD GOAL! ${k.name} — ${this.names.home} ${this.points.home} – ${this.points.away} ${this.names.away}` : `${k.name}'s field goal goes wide`, k);
    this.events[this.events.length - 1]!.detail = g.good ? 'good' : 'missed';
    if (!g.good) this.react(k, 'miss');
    if (g.good) {
      this.ball = { kind: 'held', by: g.kicker };
      this.phase = { kind: 'goal', t0: this.tick, side: g.side };
      return;
    }
    if (this.siren) {
      this.endHalf(); // a miss after the siren is dead
      return;
    }
    // Dead ball: a tap restart for the defence on their own 20 (2d).
    const def = other(g.side);
    this.emit('dead-ball', `Dead ball — 20-metre restart, ${this.names[def]} ball`);
    this.events[this.events.length - 1]!.detail = '20m';
    this.startSetPiece(def, twentySpot(this.dirOf(def), MID_Y), 'tap', FULLBACK, 0, '20m');
  }

  protected stepGoal(ph: Extract<Phase, { kind: 'goal' }>): void {
    if (this.tick < ph.t0 + GOALS.goalTicks) return;
    this.afterScore(ph.side);
  }
}
