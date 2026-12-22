import { rollFlight } from '../../core/ball';
import { MID_Y } from '../../core/field';
import type { Side } from '../../core/snapshot';
import { dist, type Vec } from '../../core/vec';
import { FIVE_EIGHTH, FULLBACK, KICKER } from '../roles';
import { SCRUM, inPack, scrumMark, scrumPack, scrumPosition, scrumStealChance, scrumWing, type ScrumCause } from '../scrum';
import { pickReceiver } from '../tactics';
import { LiveContact } from './contact';
import { other, type Phase } from './types';

type Scrum = Extract<Phase, { kind: 'scrum' }>;

export abstract class LiveScrums extends LiveContact {
  protected startScrum(side: Side, mark: Vec, cause: ScrumCause): void {
    if (this.recallAdvantage()) return;
    if (this.siren) { this.endHalf(); return; }
    const spot = scrumMark(mark);
    if (this.goalLineRun && this.goalLineRun.side !== side) this.endGoalLineStand('error');
    this.goalLineSetPending = false;
    // Line him up waits for the feeding side below: until then `attacking` is still the side that lost the ball.
    this.expirePlays(true, false, false);
    this.scripted = null;
    this.playKick = null;
    this.tucked = -1;
    this.pendingKick = this.pendingGoal = null;
    this.kickFrom = this.outPending = null;
    this.kickCall = this.fgCall = null;
    this.kickInAir = null;
    this.kickoffUp = false;
    this.offloadReceiver = null;
    this.looseFor = this.raceFor = null;
    this.scramble = false;
    this.retreat = null;
    this.markers = [];
    this.attacking = side;
    this.dir = this.dirOf(side);
    // Their set starts here: the defending side's Line him up fires now, and the feeding side's doesn't.
    this.watchLineUp(true, false);
    this.tackles = 0;
    this.lastPlay = false;
    this.mark = { ...spot };
    this.lineX = spot.x + this.dir * 10;
    this.callSwaps();
    const packs = { home: scrumPack(this.side('home')), away: scrumPack(this.side('away')) };
    const feeder = this.at(side, packs[side].half);
    this.phase = { kind: 'scrum', side, t0: this.tick, spot, cause, packs, stage: 'form', boundAt: -1, winner: null };
    this.ball = { kind: 'held', by: this.indexOf(feeder) };
    this.assignScrumTargets(this.phase);
    this.emit('scrum', `Scrum after the ${cause} — ${this.names[side]} to feed`, feeder);
    this.events[this.events.length - 1]!.detail = cause;
  }

  protected assignScrumTargets(ph: Scrum): void {
    for (const side of ['home', 'away'] as const) {
      const pack = ph.packs[side];
      const feeding = side === ph.side;
      const available = (slot: number) => this.onField(this.at(side, slot)) && this.at(side, slot).subFor === null;
      const wing = feeding ? scrumWing(pack, ph.spot.y < MID_Y ? 2 : 1, available) : undefined;
      // Set a back within a short pass of the heel, even for the defending half after a steal.
      const firstReceiver = [FIVE_EIGHTH, KICKER, 3, FULLBACK, 1, 2].find(slot =>
        slot !== pack.half && slot !== wing && !inPack(pack, slot) && available(slot));
      for (const p of this.side(side)) {
        p.through = false;
        p.target = p.subFor !== null ? p.subSpot : scrumPosition(p.slot, pack, ph.spot, this.dir,
          feeding, ph.stage === 'fed', wing, firstReceiver);
      }
    }
  }

  private bindScrum(ph: Scrum): void {
    ph.stage = 'bound';
    ph.boundAt = this.tick;
    const duration = SCRUM.bindTicks + SCRUM.shoveTicks + SCRUM.heelTicks;
    for (const side of ['home', 'away'] as const) {
      for (const p of this.side(side)) {
        // Finish the walk at the legal formation, including a winger crossing from the other touchline.
        p.body.pos = { ...p.target };
        p.body.vel = { x: 0, y: 0 };
        p.body.heading = { x: this.dirOf(side), y: 0 };
        if (inPack(ph.packs[side], p.slot)) this.lock(p, 'scrumBind', duration);
      }
    }
  }

  protected stepScrum(ph: Scrum): void {
    if (ph.stage === 'form') {
      const swapping = this.players.some(p => p.subFor !== null);
      if (swapping) {
        this.runSwaps();
        if (this.players.some(p => p.subFor !== null)) return;
        ph.packs = { home: scrumPack(this.side('home')), away: scrumPack(this.side('away')) };
        this.assignScrumTargets(ph);
      }
      const ready = this.players.every(p => !this.onField(p) || dist(p.body.pos, p.target) < 1.4);
      if (ready || this.tick - ph.t0 >= SCRUM.formMaxTicks) this.bindScrum(ph);
      return;
    }
    const age = this.tick - ph.boundAt;
    const feeder = this.at(ph.side, ph.packs[ph.side].half);
    if (ph.stage === 'bound') {
      if (age < SCRUM.bindTicks) return;
      ph.stage = 'fed';
      this.ball = rollFlight(feeder.body.pos, ph.spot, this.tick, this.indexOf(this.at(ph.side, ph.packs[ph.side].hooker)), 8);
      this.lock(feeder, 'pass', 4);
      this.assignScrumTargets(ph);
      this.emit('scrum-feed', `${feeder.name} feeds the scrum`, feeder);
      return;
    }
    const strike = SCRUM.bindTicks + SCRUM.shoveTicks;
    if (!ph.winner && this.ball.kind === 'flight' && this.tick >= this.ball.t0 + this.ball.ticks) {
      this.ball = { kind: 'loose', pos: { ...ph.spot }, vel: { x: 0, y: 0 } };
    }
    if (age < strike) return;
    if (!ph.winner) {
      const def = other(ph.side);
      const odds = scrumStealChance(ph.packs[ph.side], ph.packs[def], slot => this.at(ph.side, slot), slot => this.at(def, slot));
      ph.winner = this.rng.next() < odds ? def : ph.side;
      const half = this.at(ph.winner, ph.packs[ph.winner].half);
      this.ball = rollFlight(ph.spot, half.body.pos, this.tick, this.indexOf(half), SCRUM.heelTicks);
      const drive = this.dirOf(ph.winner) * 0.65;
      for (const side of ['home', 'away'] as const) {
        const pack = ph.packs[side];
        for (const slot of [pack.prop, pack.hooker, pack.secondRow]) {
          const p = this.at(side, slot);
          this.lock(p, side === ph.winner && slot === pack.hooker ? 'scrumHook' : 'scrumBind', SCRUM.heelTicks,
            { x: p.body.pos.x + drive, y: p.body.pos.y });
        }
      }
      return;
    }
    if (age < strike + SCRUM.heelTicks) return;
    this.ballOutOfScrum(ph, ph.winner);
  }

  private ballOutOfScrum(ph: Scrum, winner: Side): void {
    const retained = winner === ph.side;
    const pack = ph.packs[winner];
    const half = this.at(winner, pack.half);
    this.attacking = winner;
    this.dir = this.dirOf(winner);
    this.lineX = ph.spot.x + this.dir * 10;
    this.ball = { kind: 'held', by: this.indexOf(half) };
    this.lastTouch = winner;
    half.catchTick = this.tick;
    half.steppedOn = -1;
    half.decided = false;
    this.emit('scrum-win', retained ? `${this.names[winner]} win their feed` : `${this.names[winner]} steal the feed!`, half);
    this.events[this.events.length - 1]!.detail = retained ? 'retained' : 'steal';
    this.beginGoalLineSet(winner, ph.spot, half);
    if (!retained) this.expirePlays(true);
    const launched = retained && this.launchPlay('scrum', half);
    this.phase = { kind: 'play' };
    if (!launched) {
      const outside = this.candidates(half).filter(c => !inPack(pack, this.players[c.idx]!.slot));
      const passTo = pickReceiver(half.body.pos, this.dir, outside);
      if (passTo !== null) {
        // Preserve the draw so exits that already passed keep their seeded sequence.
        this.rng.next();
        this.pass(half, this.players[passTo]!);
      }
      else { half.decided = true; this.burst(half); }
    }
    this.assignTargets();
  }
}
