import { describe, expect, it } from 'vitest';
import { sideSheet } from '../../../src/match/balance/measure';
import { FIELD_WIDTH, MID_X } from '../../../src/match/core/field';
import { LiveSim } from '../../../src/match/league/live';
import { FULLBACK, ROLES } from '../../../src/match/league/roles';

const runnerSpot = { x: MID_X, y: FIELD_WIDTH - 1 };
const neighbourSpot = { x: MID_X + 0.2, y: runnerSpot.y };

class SidelineSim extends LiveSim {
  constructor(shortHanded = false) {
    const away = sideSheet('Away', { rating: 60 });
    if (shortHanded) {
      away.roster = away.roster!.filter(p => p.position !== ROLES[FULLBACK]!.name);
      away.shortHanded = 1;
    }
    super(sideSheet('Home', { rating: 60 }), away, 5);
    this.phase = { kind: 'play' };
  }

  setUpOverlap() {
    for (const p of this.players) {
      p.body.pos = { x: 5 + p.slot * 3, y: p.side === 'home' ? 10 : 30 };
      p.body.vel = { x: 0, y: 0 };
      p.target = p.body.pos;
      p.through = p.wantsSprint = false;
    }
    const runner = this.at('home', FULLBACK);
    const neighbour = this.at('away', FULLBACK);
    runner.body.pos = runner.target = runnerSpot;
    neighbour.body.pos = neighbour.target = neighbourSpot;
    this.attacking = 'home';
    this.ball = { kind: 'held', by: this.indexOf(runner) };
    return { runner, neighbour };
  }

  binNeighbour(until: number) {
    this.at('away', FULLBACK).binUntilS = until;
    this.refreshOnField();
  }

  checkBinClock() { this.binClock(); }

  moveOnce() { this.move(); }
}

describe('live separation near touch', () => {
  it('leaves the runner in place beside an empty stretch of touchline', () => {
    const sim = new SidelineSim();
    const { runner, neighbour } = sim.setUpOverlap();
    neighbour.body.pos = neighbour.target = { ...neighbourSpot, x: MID_X + 5 };
    sim.moveOnce();
    expect(runner.body.pos).toEqual(runnerSpot);
  });

  it.each([
    { contact: 'free', lockUntil: 0, runnerPush: 0.35, neighbourPush: 0.35 },
    { contact: 'held', lockUntil: 1, runnerPush: 0.7, neighbourPush: 0 },
  ])('preserves $contact on-field contact', ({ lockUntil, runnerPush, neighbourPush }) => {
    const sim = new SidelineSim();
    const { runner, neighbour } = sim.setUpOverlap();
    neighbour.lockUntil = lockUntil;
    sim.moveOnce();
    expect(runner.body.pos.x).toBeCloseTo(runnerSpot.x - runnerPush);
    expect(neighbour.body.pos.x).toBeCloseTo(neighbourSpot.x + neighbourPush);
  });

  it('leaves an empty jersey out of separation', () => {
    const sim = new SidelineSim(true);
    const { runner, neighbour } = sim.setUpOverlap();
    expect(neighbour.binUntilS).toBe(Infinity);
    sim.moveOnce();
    expect(runner.body.pos).toEqual(runnerSpot);
    expect(neighbour.body.pos).toEqual(neighbourSpot);
  });

  it('lets a binned player move towards touch without pushing the runner', () => {
    const sim = new SidelineSim();
    const { runner, neighbour } = sim.setUpOverlap();
    sim.binNeighbour(sim.matchSeconds + 60);
    neighbour.target = { ...neighbourSpot, y: FIELD_WIDTH - 0.5 };
    sim.moveOnce();
    expect(runner.body.pos).toEqual(runnerSpot);
    expect(neighbour.body.pos.x).toBe(neighbourSpot.x);
    expect(neighbour.body.pos.y).toBeGreaterThan(neighbourSpot.y);
  });

  it('excludes a held binned player until the return clock puts him back in play', () => {
    const sim = new SidelineSim();
    const { runner, neighbour } = sim.setUpOverlap();
    sim.binNeighbour(sim.matchSeconds + 60);
    neighbour.lockUntil = 1;
    sim.moveOnce();
    expect(runner.body.pos).toEqual(runnerSpot);
    sim.binNeighbour(sim.matchSeconds);
    sim.checkBinClock();
    expect(sim.tickEvents.some(e => e.kind === 'sin-bin-return')).toBe(true);
    sim.moveOnce();
    expect(runner.body.pos.x).toBeCloseTo(runnerSpot.x - 0.7);
    expect(neighbour.body.pos).toEqual(neighbourSpot);
  });

  it('keeps a binned body within the ground limits', () => {
    const sim = new SidelineSim();
    const { neighbour } = sim.setUpOverlap();
    sim.binNeighbour(sim.matchSeconds + 60);
    neighbour.body.pos = neighbour.target = { ...neighbourSpot, y: FIELD_WIDTH + 1 };
    sim.moveOnce();
    expect(neighbour.body.pos.y).toBe(FIELD_WIDTH - 0.5);
  });
});
