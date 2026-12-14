import { describe, expect, it } from 'vitest';
import { sideSheet } from '../../../src/match/balance/measure';
import type { Side } from '../../../src/match/core/snapshot';
import type { Player } from '../../../src/match/league/live/types';
import { LiveSim } from '../../../src/match/league/live';
import { FULLBACK, KICKER, PROP } from '../../../src/match/league/roles';
import { supportSpots } from '../../../src/match/league/tactics';

class CalledOffload extends LiveSim {
  constructor(side: Side = 'home', enabled = true) {
    const home = sideSheet('H', { rating: 60 }), away = sideSheet('A', { rating: 60 });
    const own = side === 'home' ? home : away;
    if (enabled) own.cardWeekPairings = true;
    own.bench = [{ name: 'Replacement', position: 'fullback' }];
    super(home, away, 543);
    this.attacking = side;
    this.dir = side === 'home' ? 1 : -1;
    this.phase = { kind: 'play' };
    this.ball = { kind: 'held', by: this.indexOf(this.prop) };
    this.callState[side].attack = 'offload';
    for (const p of this.players) p.body.pos = { x: 90, y: 60 };
    this.prop.body.pos = { x: 50, y: 34 };
    this.prop.traits = [{ id: 'offloadKing', level: 1 }];
    this.runner.traits = [{ id: 'jets', level: 1 }];
    this.runner.body.pos = { x: 50 - 5 * this.dir, y: 31 };
    // The usual pass score prefers the half's shallow, wide line.
    this.at(side, KICKER).body.pos = { x: 50 - this.dir, y: 40 };
  }
  get prop() { return this.at(this.attacking, PROP); }
  get runner() { return this.at(this.attacking, FULLBACK); }

  targets() {
    this.runner.body.pos = { x: 50 - 12 * this.dir, y: 20 };
    this.at(this.attacking, 3).body.pos = { x: 50 - 5 * this.dir, y: 34 };
    this.assignTargets();
    return {
      fb: this.runner.target, expected: supportSpots(this.prop.body.pos, this.dir)[0],
      other: this.at(this.attacking, 3).target, second: supportSpots(this.prop.body.pos, this.dir)[1],
    };
  }
  tiedSupportTargets() {
    const runners = this.side(this.attacking).slice(1, 4);
    for (const p of runners) p.body.pos = { x: 50 - 3 * this.dir, y: 38 };
    this.assignTargets();
    return { targets: runners.map(p => p.target), spot: supportSpots(this.prop.body.pos, this.dir)[1] };
  }

  targetAtRelease() {
    const { receiver: i } = this.offloadTarget(this.prop);
    return i === null ? null : this.players[i]!.slot;
  }
  noLegalTarget() {
    // Leave only the fullback close enough for the ordinary emergency outlet.
    this.at(this.attacking, KICKER).body.pos = { x: 80, y: 60 };
    this.runner.body.pos = { x: 51, y: 34 };
    return this.offloadTarget(this.prop);
  }
  offloadWithInterchange(timing: 'in flight' | 'during carry') {
    const defender = this.at('away', PROP);
    defender.body.pos = { x: 51, y: 34 };
    this.recordPropCarry(this.prop);
    // Put the contact roll in the offload band, then take a clean pass and catch.
    this.rng.next = () => 0.27;
    this.contest(this.prop, defender, [defender]);
    const flight = this.ball;
    if (flight.kind !== 'flight' || !this.tickEvents.some(e => e.kind === 'offload')) throw Error('Expected a contact offload');
    const original = { key: this.runner.key, name: this.runner.name };
    if (timing === 'in flight') this.replaceFullback();
    this.runner.body.pos = { ...flight.to };
    this.tick = flight.t0 + flight.ticks;
    this.rng.next = () => 0.99;
    this.landings();
    this.resolvePairings();
    this.runner.body.pos.x += 4;
    this.resolvePairings();
    if (timing === 'during carry') {
      this.replaceFullback();
      this.runner.body.pos.x += 10;
    } else {
      this.pass(this.runner, this.prop, 0, 0);
    }
    this.resolvePairings();
    return { original, replacement: this.runner.key, records: this.tickEvents.flatMap(e => e.cardWeekPlay ?? []) };
  }
  endCall() { this.callState[this.attacking].attack = null; }
  binFullback() { this.runner.binUntilS = 90; this.refreshOnField(); }
  replaceFullback() { this.swapIn(this.runner, 0); }
}

class ProjectedOffload extends CalledOffload {
  constructor() {
    super('home', false);
    this.runner.body.pos = { x: 30, y: 30 };
    this.at('home', KICKER).body.pos = { x: 85, y: 60 };
  }
  protected override candidates(passer: Player) {
    return super.candidates(passer).map(c => c.idx === this.indexOf(this.runner) ? { ...c, pos: { x: 49, y: 34 } } : c);
  }
}

describe('Card Week called offload (#944)', () => {
  it.each(['home', 'away'] as const)('sends the %s Jets fullback onto an existing support line alongside the closest other runner', side => {
    const { fb, expected, other, second } = new CalledOffload(side).targets();
    expect(fb).toEqual(expected);
    expect(other).toEqual(second);
    expect(new CalledOffload(side, false).targets().fb).not.toEqual(expected);
  });
  it.each(['home', 'away'] as const)('keeps tied ordinary %s support runners in field order', side => {
    const { targets, spot } = new CalledOffload(side, false).tiedSupportTargets();
    expect(targets.slice(0, 2)).toEqual([spot, spot]);
    expect(targets[2]).not.toEqual(spot);
  });
  it.each(['home', 'away'] as const)('prefers the legal %s fullback only at a called contact', side => {
    const sim = new CalledOffload(side);
    expect(sim.targetAtRelease()).toBe(FULLBACK);
    sim.endCall();
    expect(sim.targetAtRelease()).toBe(KICKER);
    expect(new CalledOffload(side, false).targetAtRelease()).toBe(KICKER);
  });
  it('distinguishes an ordinary emergency pass to the Jets fullback from a legal preferred offload', () => {
    expect(new CalledOffload().noLegalTarget()).toEqual({ receiver: FULLBACK, preferred: false });
  });
  it('uses actual player positions for ordinary-career offload range even if a pass candidate projects inside it', () => {
    expect(new ProjectedOffload().targetAtRelease()).toBeNull();
  });

  it.each(['in flight', 'during carry'] as const)('attributes a real offload when the Jets fullback is interchanged %s', timing => {
    const { original, replacement, records } = new CalledOffload().offloadWithInterchange(timing);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      play: 'offload', target: original, outcome: 'carry', metres: 4,
      receiver: timing === 'in flight' ? { key: replacement, name: 'Replacement' } : original,
      matched: timing === 'during carry',
    });
  });

  it.each([
    ['out of range', (s: CalledOffload) => { s.runner.body.pos.x = 38; }],
    ['ahead of the prop', (s: CalledOffload) => { s.runner.body.pos.x = 51; }],
    ['busy', (s: CalledOffload) => { s.runner.busyUntil = 10; }],
    ['heading for interchange', (s: CalledOffload) => { s.runner.subFor = 0; }],
    ['in the bin', (s: CalledOffload) => { s.binFullback(); }],
    ['replaced', (s: CalledOffload) => { s.replaceFullback(); }],
    ['fullback without Jets', (s: CalledOffload) => { s.runner.traits = [{ id: 'lastLine', level: 1 }]; }],
    ['prop without Offload King', (s: CalledOffload) => { s.prop.traits = []; }],
  ] as const)('uses ordinary selection when %s', (_, change) => {
    const sim = new CalledOffload();
    change(sim);
    expect(sim.targetAtRelease()).toBe(KICKER);
  });
});
