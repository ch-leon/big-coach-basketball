// Saturday (#1326). Two authored returns inside a live Nines final.
// The same sim runs under the camera, during recovery and on Skip. There is
// no score target. All shots, tries and golden point belong to LiveSim.
import { FIELD_LENGTH, MID_Y } from '../match/core/field';
import type { Side } from '../match/core/snapshot';
import type { Vec } from '../match/core/vec';
import { LiveSim, type LiveOptions } from '../match/league/live';
import { LIVE } from '../match/league/live/knobs';
import type { Phase, Player } from '../match/league/live/types';
import type { PenaltyChoice } from '../match/league/penalties';
import { formationTarget, ROLES } from '../match/league/roles';
import { announce } from '../match/league/traits';
import { FINALS_ROUNDS, knockoutWinner } from '../systems/fixtures';
import type { FinalChoices, GrandFinalResult } from './session';
import { PLANS, REAPERS, RIVALS, type ReapersWeek } from './week';

export type Moment = 'move' | 'half' | 'fight' | 'penalty';
export function finalFixture() {
  return { round:FINALS_ROUNDS.GF, homeId:REAPERS.id, awayId:RIVALS.id };
}

/** The reigning minor premiers host. Like any seeded home final, a tie
 * after the full golden point period goes to the higher seed. */
export function finalResult(scored:number, conceded:number): GrandFinalResult {
  const fixture = { ...finalFixture(), result:{ homeScore:scored, awayScore:conceded } };
  return { scored, conceded, won:knockoutWinner(fixture) === fixture.homeId };
}

export class GrandFinalSim extends LiveSim {
  private passage: 'hit' | 'loose' | 'recover' | 'return' | null = 'hit';
  private since = 0;
  private moveReady = false;
  private broke = false;
  private returned = false;
  private settling = false;
  private runner!: Player;
  private defender!: Player;
  private atMark!: Vec;
  private firstHalfCarries = { wide:0, middle:0 };
  private lastCarry = '';

  constructor(readonly week:ReapersWeek, readonly decisions:FinalChoices,
    opts:LiveOptions = {}, seed = week.seed) {
    super(week.home, week.away, seed, {
      ...opts, goldenPoint:true, weather:'clear', breakRuleSides:['away'],
      scuffles:opts.scuffles?.mode === 'scripted' ? opts.scuffles : {mode:'scripted'},
    });
    this.openReturn(false);
  }

  /** A runner pauses on the tick, even at ×8. A headless sim simply keeps
   * stepping. Answered prompts are inert while replaying the saved inputs. */
  get moment(): Moment | null {
    if (this.moveReady && !this.decisions.move) return 'move';
    if (this.phase.kind === 'half-time' && !this.golden && !this.decisions.plan) return 'half';
    if (this.pendingScuffle) {
      if (this.scuffles?.decision?.tick !== this.pendingScuffle.tick) return 'fight';
      if (!this.decisions.penalty) return 'penalty';
    }
    return null;
  }

  get incidentLog() { return this.scuffles!; }
  get inPassage() { return !!this.passage || this.moveReady; }
  get shotTaker() { return this.goalKicker('home').name; }
  get alternative() { return PLANS[this.week.plan.attack === 'grind' ? 0 : 1]; }
  get halfReport() {
    const tired = [...this.side('home')].sort((a,b) => a.energy-b.energy)[0]!;
    return { ...this.firstHalfCarries, tired:tired.name, legs:Math.round(tired.energy*100) };
  }

  // Read the actual holders. A long carry counts once and a second stint
  // with the ball counts again. Leave the two directed passages out.
  override step(): void {
    super.step();
    if (this.half !== 1 || this.golden) return;
    const h = !this.inPassage && this.phase.kind === 'play' ? this.holder() : null;
    if (h?.side === 'home' && h.key !== this.lastCarry) {
      const outside = Math.abs(h.body.pos.y - MID_Y) > MID_Y / 2;
      this.firstHalfCarries[outside ? 'wide' : 'middle']++;
    }
    this.lastCarry = h?.key ?? '';
  }

  /** Join the broadcast as the opening kick is being run back. At the
   * change of ends Southport kick short. Keep the actual half-time swaps,
   * legs, direction, score and plan. Neither return displaces a live set. */
  private openReturn(second:boolean) {
    this.since = this.tick;
    this.passage = second ? 'return' : 'hit';
    this.attacking = this.lastTouch = second ? 'home' : 'away';
    this.dir = this.dirOf(this.attacking);
    this.phase = {kind:'play'};
    this.tackles = 0;
    const metres = second ? 19 : 35;
    const at = this.atMark = this.mark = {
      x:this.dirOf('home') > 0 ? FIELD_LENGTH-metres : metres,
      y:MID_Y + (second ? 3 : -5),
    };
    const eligible = (side:Side, slots:number[], exclude?: Player) => {
      const options = [...slots.map(slot => this.at(side,slot)), ...this.side(side)];
      return options.find(p => p !== exclude && this.onField(p) && !p.hurt && p.subFor === null)!;
    };
    // If Ken is kicking, his five-eighth takes the short kick. If he is
    // resting, Deakin takes it and Nash remains free to take the two.
    this.runner = second ? eligible('home',[5,4,0,3],this.goalKicker('home')) : this.at('away',2);
    this.defender = second ? eligible('away',[7,8,6]) : this.at('home',1);
    for (const p of this.players) {
      p.target = formationTarget(ROLES[p.slot]!,at,this.dir,p.side === this.attacking);
      p.body.pos = {...p.target};
      p.body.vel = {x:0,y:0};
    }
    this.ball = {kind:'held',by:this.indexOf(this.runner)};
    const run = (p:Player, distance:number, end:number) => {
      p.body.pos = {x:at.x+distance*this.dir,y:at.y};
      this.lock(p, 'run', 26, {x:at.x+end*this.dir,y:at.y});
    };
    run(this.runner,-8,0);
    run(this.defender,7,.7);
    if (!second) this.at('home',3).body.pos = {x:at.x+this.dir*3,y:at.y+4};
  }

  protected override stepPlay(): void {
    if (!this.passage) { super.stepPlay(); return; }
    const t = this.tick - this.since;
    const carrier = this.runner, defender = this.defender, spot = this.atMark;
    if (t === 1) this.emit('kickoff', this.returned
      ? 'Southport kick short! ' + carrier.name + ' slips the first man.'
      : 'Under the lights! ' + carrier.name + ' brings it back.', carrier);
    if (t < 27) return;
    if (this.passage === 'return') {
      if (this.offerScuffle(defender,carrier,'high',true)) this.passage = null;
      return;
    }
    const centre = this.at('home',3);
    if (this.passage === 'hit') {
      this.emit('big-hit', defender.name + ' smashes ' + carrier.name + ' backwards!',
        defender,announce(defender.traits.find(trait => trait.id === 'hitman')));
      this.tagContact(carrier,[defender]);
      const drive = {x:spot.x-this.dir*LIVE.driveBack,y:spot.y};
      this.lock(carrier,'tackled',LIVE.contactTicks,drive);
      this.lock(defender,'tackle',LIVE.contactTicks,{...drive,x:drive.x+this.dir});
      this.passage = 'loose';
    } else if (this.passage === 'loose' && t >= 27 + LIVE.contactTicks) {
      this.emit('error',carrier.name + ' spills it backwards. Play on!',carrier);
      this.ball = {kind:'held',by:this.indexOf(centre)};
      this.attacking = this.lastTouch = 'home';
      this.dir = this.dirOf('home');
      this.lock(centre,'run',16,spot);
      this.lock(this.at('away',3),'run',16,{x:spot.x+this.dir,y:spot.y});
      this.passage = 'recover';
      this.since = this.tick - 11;
    } else if (this.passage === 'recover') {
      const cover = this.at('away',3);
      this.emit('tackle',centre.name + ' wins it back. ' + cover.name + ' holds him 35 out.',cover);
      this.tagContact(centre,[cover]);
      this.lock(cover,'tackle',LIVE.contactTicks);
      this.lock(centre,'tackled',LIVE.contactTicks);
      this.startSetPiece('home',spot,'ptb',3,1);
      this.passage = null;
      this.moveReady = true;
    }
  }

  protected override stepSetPiece(ph:Extract<Phase,{kind:'set-piece'}>): void {
    if (this.moveReady) {
      this.moveReady = false;
      if (this.decisions.move === 'call') this.call('home','set-play',this.week.drill.play.id);
    }
    super.stepSetPiece(ph);
  }

  protected override stepHalfTime(ph:Extract<Phase,{kind:'half-time'}>): void {
    if (!this.broke && !this.golden) {
      this.broke = true;
      if (this.decisions.plan === 'switch') this.setTactics('home',this.alternative);
    }
    super.stepHalfTime(ph);
  }

  protected override stepRestart(ph:Extract<Phase,{kind:'restart'}>): void {
    if (!this.returned && this.half === 2 && !this.golden) {
      this.returned = true;
      this.takeNewPlans();
      this.openReturn(true);
      return;
    }
    super.stepRestart(ph);
  }

  // Reserve both sin-bin places for the second-half incident. Ordinary
  // offences still give away their penalty. The normal rule resumes after it.
  protected override binFor(p:Player,spot:Vec,kind:'offside'|'high') {
    return this.returned ? super.binFor(p,spot,kind) : null;
  }

  protected override settleScuffle(): void {
    this.settling = true;
    super.settleScuffle();
    this.settling = false;
  }

  protected override takePenalty(side:Side, mark:Vec, captain:PenaltyChoice): void {
    // Decide once, before the captain has even lined up his kick. No
    // speculative goal roll, retake or double penalty-choice event.
    const choice = this.settling ? this.decisions.penalty ?? (captain === 'goal' ? 'goal' : 'tap') : captain;
    if (this.settling && this.penaltyUp) {
      this.penaltyUp.choice = choice;
      this.penaltyUp.called = true;
    }
    super.takePenalty(side,mark,choice);
  }
}
