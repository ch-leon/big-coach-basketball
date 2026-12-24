import { onTestFinished, describe, it, expect } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';
import { GrandFinalSim, finalResult, type Moment } from '../../src/prologue/final';
import { reapersWeek } from '../../src/prologue/week';
import type { Decision, FinalChoices } from '../../src/prologue/session';
import type { ScuffleWinner } from '../../src/match/league/scuffle';
import type { SimEvent } from '../../src/match/core/snapshot';
import { NINES } from '../../src/match/league/rules';

function week(seed:number, mask:number) {
  const choices = Array.from({length:5}, (_,i) => (mask >>> i & 1) as Decision);
  return reapersWeek({ version:1, id:seed.toString(16).padStart(8,'0').padEnd(32,'0'), coachName:'Pat', replay:false, choices });
}

function play(seed:number, mask:number, penalty:'goal'|'tap', winner:ScuffleWinner, skip: boolean | 'after-move' = false) {
  const w = week(seed,mask);
  const choices:FinalChoices = {};
  const sim = new GrandFinalSim(w,choices);
  const events:SimEvent[] = [];
  const moments:Moment[] = [];
  let penaltyTick = 0;
  while (!sim.finished && sim.tick < 40000) {
    if (sim.moment && (!skip || (skip === 'after-move' && sim.moment === 'move'))) {
      const moment = sim.moment;
      moments.push(moment);
      if (moment === 'move') {
        expect(sim.callRefusal('home','set-play',w.drill.play.id)).toBeNull();
        choices.move = 'call';
      }
      if (moment === 'half') {
        expect(sim.matchSeconds).toBeGreaterThanOrEqual(NINES.halfMinutes * 60);
        expect(sim.halfReport.legs).toBeLessThan(100);
        choices.plan = mask & 1 ? 'stick' : 'switch';
      }
      if (moment === 'fight') {
        const incident = sim.pendingScuffle!;
        expect(incident.cause).toBe('high');
        expect(incident.home.name).not.toBe(sim.shotTaker);
        expect(incident.offender).toBe('away');
        expect(sim.binnedOf('home')+sim.binnedOf('away')).toBe(0);
        sim.incidentLog.decision = {tick:incident.tick,winner};
        expect(sim.moment).toBe('penalty');
        continue;
      }
      if (moment === 'penalty') {
        choices.penalty = penalty;
        penaltyTick = sim.tick+1;
      }
    }
    sim.step();
    if (sim.tickEvents.length) events.push(...sim.tickEvents);
    if (sim.tick === penaltyTick) {
      expect(sim.binnedOf('home')).toBe(1);
      expect(sim.binnedOf('away')).toBe(1);
      expect(sim.tickEvents.filter(e => e.kind === 'penalty' && e.detail === 'high')).toHaveLength(1);
      const taken = sim.tickEvents.filter(e => e.kind === 'penalty-choice');
      expect(taken).toHaveLength(1);
      expect(taken[0]!.text).toContain(penalty === 'goal' ? 'shot at goal' : 'tap and go');
      expect(sim.tickEvents.find(e => e.kind === (winner === 'draw' ? 'scuffle-draw' : 'scuffle-win'))?.side)
        .toBe(winner === 'draw' ? 'away' : winner);
    }
  }
  expect(sim.finished).toBe(true);
  expect(moments).toEqual(skip === 'after-move' ? ['move'] : skip ? [] : ['move','half','fight','penalty']);
  expect(events.some(e => e.kind === 'big-hit' && e.player === w.wing.name && !!e.trait)).toBe(true);
  expect(events.some(e => e.text.includes(w.centre.name))).toBe(true);
  if (!skip) expect(events.some(e => e.kind === 'set-play' && e.side === 'home')).toBe(true);
  expect(events.filter(e => e.kind === 'scuffle')).toHaveLength(1);
  expect(events.filter(e => e.kind === 'full-time')).toHaveLength(1);
  return {events, result:finalResult(sim.points.home,sim.points.away), sim};
}

describe('Saturday at Redcliffe (#1326)', () => {
  it.each([
    [0,0,'goal','home'], [1,31,'tap','away'], [2,12,'tap','draw'], [3,19,'goal','away'],
    [4,8,'goal','draw'], [5,22,'tap','home'],
  ] as const)('runs a complete final with seed %i, choices %i, %s, %s', (seed,mask,penalty,winner) => {
    play(seed,mask,penalty,winner);
  }, 60000);

  it('preserves both observed phone paths, including an earned loss after a winning scuffle', () => {
    onTestFinished(applyTuning({ 'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0, 'live.restartChaseOn': 0 }));
    // Re-recorded for revision 41 (sprint second wind, bigger tank): the first eight hex digits
    // of the run ID are the seed. The first run chose the top option all week, took the penalty on the tap and
    // lost narrowly after winning the scuffle; the second took Mick's call and skipped the rest.
    expect(play(14,0,'tap','home').result).toEqual({scored:24,conceded:26,won:false});
    expect(play(2,0,'tap','draw','after-move').result).toEqual({scored:8,conceded:6,won:true});
  },60000);

  it('plays a 22–22 final into golden point and records the extra-time result', () => {
    onTestFinished(applyTuning({ 'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0, 'live.restartChaseOn': 0 }));
    // Seed 49 reaches 22–22 on revision 41 (the old seed 72 no longer does).
    const { result, events } = play(49,0,'goal','home');
    const extra = events.filter(e => e.kind === 'golden-point');
    expect(extra).toHaveLength(1);
    expect(extra[0]!.text).toContain('22 – 22');
    expect(events.find(e => e.kind === 'full-time')?.detail).toBe('golden-point');
    expect(result).toEqual({scored:26,conceded:22,won:true});
  },60000);

  it('uses the home seed only after a level finish', () => {
    expect(finalResult(4,4).won).toBe(true);
    expect(finalResult(4,5).won).toBe(false);
    expect(finalResult(5,4).won).toBe(true);
  });

  it('resolves the same automatic whistle on Skip and never waits for an answer', () => {
    const a = play(7,8,'tap','draw',true);
    const b = play(7,8,'tap','draw',true);
    expect(a.events).toEqual(b.events);
    expect(a.result).toEqual(b.result);
  },60000);
});
