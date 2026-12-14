import { describe, expect, it } from 'vitest';
import { sideSheet } from '../../../src/match/balance/measure';
import { Handbags, WHISTLE_MS, autoScuffle, isScuffleRecord, scuffleChance, type ScuffleRecord } from '../../../src/match/league/scuffle';
import { LiveSim } from '../../../src/match/league/live';
import { runMatch } from '../../../src/match/league/match';
import { applyTuning } from '../../../src/match/league/tuning';
import { foldMomentum } from '../../../src/match/view/momentum';

const home = sideSheet('H', {rating:60});
const away = sideSheet('A', {rating:60});
const knobs = { 'scuffle.high':1, 'scuffle.bigHit':1, 'scuffle.ruck':1 };

describe('Handbags on its own six-second clock (#329)', () => {
  it('shows a wind-up, follows the drag, and awards two clean swings before the whistle', () => {
    const fight = new Handbags();
    fight.advance(680);
    expect(fight.windingUp).toBe(true);
    fight.move(1);
    fight.advance(160);
    expect(fight.me).toBeGreaterThan(0);
    fight.swing();
    fight.advance(140);
    expect(fight.mine).toBe(1);
    expect(fight.them).toBeGreaterThan(1);
    fight.advance(720);
    fight.swing();
    fight.advance(200);
    expect(fight.result).toBe('me');
    expect(fight.over).toBe(true);
    expect(fight.elapsed).toBeLessThan(WHISTLE_MS);
  });

  it('the rival scores on an idle player, but a drag can dodge and a brace can hold a draw', () => {
    const idle = new Handbags();
    idle.advance(WHISTLE_MS);
    expect(idle.theirs).toBe(2);
    expect(idle.result).toBe('them');
    const game = new Handbags();
    game.advance(850);
    game.move(-1);
    game.advance(360);
    expect(game.impact).toBe('MISSED!');
    game.move(0);
    game.brace(true);
    game.swing();
    game.advance(WHISTLE_MS);
    expect(game.impact).toBe('BRACED!');
    expect(game.result).toBe('draw');
    expect(game.elapsed).toBe(WHISTLE_MS);
  });

  it('does not let spam bypass the cooldown and resolves the same actions at different frame rates', () => {
    const a = new Handbags(), b = new Handbags();
    a.swing(); b.swing();
    for (let i = 0; i < 30; i++) { a.swing(); a.advance(17); }
    b.advance(510);
    expect(a).toEqual(b);
  });

  it('automatic decisions repeat, take strength and legs into account and can draw', () => {
    const strong = {name:'Strong', key:'A', strength:90, energy:1};
    const tired = {name:'Tired', key:'B', strength:30, energy:.15};
    const outcomes = new Set<string>();
    let changes = 0;
    for (let seed=0; seed<100; seed++) {
      const winner = autoScuffle(seed, 30, strong, tired);
      outcomes.add(winner);
      expect(autoScuffle(seed,30,strong,tired)).toBe(winner);
      if (winner !== autoScuffle(seed,30,tired,strong)) changes++;
    }
    expect(outcomes).toEqual(new Set(['home','away','draw']));
    expect(changes).toBeGreaterThan(0);
    expect(scuffleChance('high',1,0,0)).toBeGreaterThan(scuffleChance('high',0,0,16));
  });

  it('rejects impossible recorded outcomes', () => {
    expect(isScuffleRecord({mode:'occasional',decision:{tick:1,winner:'away'}})).toBe(true);
    for (const decision of [null,{}, {tick:-1,winner:'draw'}, {tick:4,winner:'neither'}]) {
      expect(isScuffleRecord({mode:'occasional',decision})).toBe(false);
    }
  });
});

describe('the referee, the two bins and the original restart', () => {
  it.each(['home','away','draw'] as const)('records %s once and retains the penalty even if the offender wins', winner => {
    const undo = applyTuning(knobs);
    try {
      const log: ScuffleRecord = {mode:'occasional'};
      const sim = new LiveSim(home,away,54,{scuffles:log});
      while (!sim.finished && !sim.pendingScuffle) sim.step();
      const prompt = sim.pendingScuffle!;
      expect(prompt).toBeTruthy();
      expect(sim.binnedOf('home') + sim.binnedOf('away')).toBe(0);
      log.decision = {tick:prompt.tick,winner};
      const clock = sim.matchSeconds;
      sim.step();
      expect(sim.pendingScuffle).toBeNull();
      expect(sim.matchSeconds).toBeCloseTo(clock, 1);
      expect(sim.binnedOf('home')).toBe(1);
      expect(sim.binnedOf('away')).toBe(1);
      const events = [...sim.tickEvents];
      expect(events.filter(e => e.kind === 'sin-bin').map(e => e.player).sort()).toEqual([prompt.home.name,prompt.away.name].sort());
      expect(events.find(e => e.kind === 'penalty')?.side).toBe(prompt.offender);
      expect(events.find(e => e.kind === 'penalty-choice')?.side).not.toBe(prompt.offender);
      if (winner !== 'draw') expect(events.find(e => e.kind === 'scuffle-win')?.side).toBe(winner);
      else expect(events.find(e => e.kind === 'scuffle-win')).toBeUndefined();
      const played = runMatch(home,away,{seed:54,scuffles:log});
      expect(played.events.filter(e => e.kind === 'scuffle')).toHaveLength(1);
      expect(played.events.filter(e => e.kind === 'scuffle-win' || e.kind === 'scuffle-draw')).toHaveLength(1);
      expect(played.events.find(e => e.kind === 'scuffle-win')?.teamId).toBe(winner === 'draw' ? undefined : winner === 'home' ? 'H' : 'A');
      expect(runMatch(home,away,{seed:54,scuffles:structuredClone(log)})).toEqual(played);
    } finally { undo(); }
  });

  it('leaves all ordinary fingerprints untouched, including a declined opportunity', () => {
    const ordinary = runMatch(home,away,{seed:5});
    const undo = applyTuning({'scuffle.high':0,'scuffle.bigHit':0,'scuffle.ruck':0});
    try {
      expect(runMatch(home,away,{seed:5,scuffles:{mode:'occasional'}})).toEqual(ordinary);
    } finally { undo(); }
    expect(foldMomentum(0,'scuffle-win',true)).toBe(foldMomentum(0,'big-hit',true));
    expect(foldMomentum(0,'scuffle-win',false)).toBeLessThan(0);
    expect(foldMomentum(0,'scuffle-draw',true)).toBe(0);
  });
});
