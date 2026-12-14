import type { LivePlaybackOptions } from '../match/view/livePlayback';
import type { ScuffleRecord } from '../match/league/scuffle';
import { NINES } from '../match/league/rules';
import { liveMatchSameRules } from '../systems/liveMatchRecord';
import { matchEngineIdentity } from '../systems/matchEngineIdentity';
import { finalFixture, finalResult, GrandFinalSim } from './final';
import { finishFinal, parkFinal, restartFinal, type FinalChoices, type Prologue } from './session';
import { reapersWeek, weekSeed } from './week';

export function compatibleFinal(run: Prologue) {
  const old = run.parked;
  if (!old) return true;
  const fixture = finalFixture();
  return liveMatchSameRules(old) && old.homeId === fixture.homeId && old.awayId === fixture.awayId
    && old.seed === weekSeed(run) && old.scuffles?.mode === 'scripted' && !!old.final;
}

/** One mutable input log for this scene. The stored checkpoint is always a
 * copy, so stale taps, a failed write and a try replay cannot mutate it. */
export class Broadcast {
  readonly week;
  readonly choices:FinalChoices;
  readonly scuffles:ScuffleRecord;
  readonly opening;
  sim!: GrandFinalSim;
  error = '';

  constructor(public run: Prologue) {
    this.week = reapersWeek(run);
    this.choices = {...run.parked?.final};
    this.scuffles = structuredClone(run.parked?.scuffles ?? {mode:'scripted'});
    this.opening = {
      ...finalFixture(), seed:this.week.seed, season:1, week:finalFixture().round,
      engineId:matchEngineIdentity(false), halfMinutes:NINES.halfMinutes,
    };
  }

  start() {
    if (!compatibleFinal(this.run)) {
      const reset = restartFinal(this.run);
      if (!reset.ok) { this.error = reset.message; return false; }
      this.run = reset.run;
      delete this.scuffles.decision;
      this.scuffles.mode = 'scripted';
      delete this.choices.plan;
      delete this.choices.move;
      delete this.choices.penalty;
    }
    if (this.run.parked) return true;
    return this.write([],0,[],[],1);
  }

  readonly write: NonNullable<LivePlaybackOptions['onProgress']> = (calls,tick,plans,_controls,speed) => {
    const saved = parkFinal(this.run, {...this.opening, tick, calls:[...calls], plans:[...plans],
      final:this.choices, scuffles:this.scuffles, ...(speed ? {playbackSpeed:speed} : {}) });
    this.error = saved.ok ? '' : saved.message;
    if (saved.ok) this.run = saved.run;
    return saved.ok;
  };

  readonly scenario: NonNullable<LivePlaybackOptions['scenario']> = {
    create: (seed,opts) => {
      const sim = new GrandFinalSim(this.week,this.choices,opts,seed);
      this.sim ??= sim; // replays draw a separate sim
      return sim;
    },
    waiting: sim => sim instanceof GrandFinalSim && !!sim.moment,
  };

  options() {
    const record = this.run.parked!;
    return {
      home:this.week.home, away:this.week.away, seed:this.week.seed,
      weather:'clear' as const, knockout:true, goldenPoint:true, coachSide:'home' as const,
      speed:record.playbackSpeed ?? 1, resumeAt:record.tick,
      calls:[...record.calls], plans:[...(record.plans ?? [])], scuffles:this.scuffles,
      keyMoments:() => true, onProgress:this.write, scenario:this.scenario,
    };
  }

  choose<K extends keyof FinalChoices>(key:K, value:Required<FinalChoices>[K], save:()=>boolean) {
    const asked = this.sim.moment;
    if (asked !== (key === 'plan' ? 'half' : key) || this.choices[key]) return false;
    this.choices[key] = value;
    if (save()) return true;
    delete this.choices[key];
    return false;
  }

  finish(centreTries:number) {
    const {home,away} = this.sim.points;
    const result = finalResult(home,away);
    const saved = finishFinal(this.run, centreTries ? {...result,centreTries} : result);
    this.error = saved.ok ? '' : saved.message;
    if (saved.ok) this.run = saved.run;
    return saved.ok;
  }
}
