// tests/match/league/shortLine.test.ts — caught short (#1630, BAK-208 §8.1): after a
// quick play-the-ball, a defender still short of the onside line as the ball is
// played is easier to bust until that play ends; 0 turns it off.
import { describe, it, expect, afterEach } from 'vitest';
import { LiveSim } from '../../../src/match/league/live';
import { LIVE } from '../../../src/match/league/live/knobs';
import { applyTuning } from '../../../src/match/league/tuning';
import type { TeamSheet } from '../../../src/sim/events';

const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;
function sheet(id: string): TeamSheet {
  return {
    clubId: id, name: id, attack: 60, defense: 60, kicking: 60, fitness: 60, colors: ['#111', '#eee'],
    roster: POSITIONS.map((position, i) => ({ name: `${id} ${position} ${i}`, position, stats: { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 60 } })),
  };
}

/** Home attacks to the right off a mark at x 50; the onside line is x 60. Away 16 is 5 m short, 17 is back. */
class ShortSim extends LiveSim {
  constructor() {
    super(sheet('H'), sheet('A'), 1);
    this.tick = 100;
    this.attacking = 'home'; this.dir = 1;
    this.phase = { kind: 'play' };
    for (const p of this.players) {
      p.body.pos = { x: p.side === 'home' ? 40 : 70, y: 5 + p.slot * 7 };
      p.body.vel = { x: 0, y: 0 };
      p.lockUntil = 0; p.busyUntil = 0; p.cooldownUntil = 0;
    }
    this.mark = { x: 50, y: 34 };
    this.players[16]!.body.pos = { x: 55, y: 30 };
    this.players[17]!.body.pos = { x: 62, y: 38 };
    this.retreat = { side: 'away', dir: 1, line: 60, eligible: new Map(), markers: new Map() };
  }
  note(quick: boolean): void { this.noteShortLine(quick); }
  short(i: number): number { return this.shortOf(this.players[i]!); }
  newRuck(): void { this.retreat = { side: 'away', dir: 1, line: 70, eligible: new Map(), markers: new Map() }; }
  /** Away 16 tackles the home carrier head on, every roll fixed at `roll`. */
  bust(roll: number): boolean {
    const c = this.players[7]!, t = this.players[16]!;
    c.body.pos = { x: 50, y: 34 }; c.body.vel = { x: 5, y: 0 }; c.catchTick = 0;
    t.body.pos = { x: 51, y: 34 }; t.body.vel = { x: 0, y: 0 };
    this.ball = { kind: 'held', by: 7 };
    this.phase = { kind: 'play' };
    this.rng.next = () => roll;
    this.contest(c, t, [t]);
    return this.tickEvents.some((e) => e.kind === 'break-tackle');
  }
}

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe('caught short after a quick play-the-ball (#1630)', () => {
  it('notes each man still short of the line, by how far, only after a quick play-the-ball', () => {
    const sim = new ShortSim();
    sim.note(true);
    expect(sim.short(16)).toBeCloseTo(0.5);
    expect(sim.short(17)).toBe(0);
    sim.note(false);
    expect(sim.short(16)).toBe(0);
  });

  it('lapses when that ruck’s retreat ends (the next tackle, kick or restart)', () => {
    const sim = new ShortSim();
    sim.note(true);
    sim.newRuck();
    expect(sim.short(16)).toBe(0);
  });

  it('a short tackler is easier to bust, and 0 turns it off', () => {
    const busts = (bust: number): number => {
      restore = applyTuning({ 'live.shortLineBust': bust });
      let n = 0;
      for (let i = 0; i < 100; i++) {
        const sim = new ShortSim();
        sim.note(true);
        // He was 5 m short (0.5 of the 10 m) when the ball was played.
        if (sim.bust((i + 0.5) / 100)) n++;
      }
      restore(); restore = null;
      return n;
    };
    const off = busts(0), on = busts(LIVE.shortLineBust);
    expect(LIVE.shortLineBust).toBe(0.6);
    // 0.6 × 0.5 = +0.3 on the break chance: about 30 more busts in 100 even rolls.
    expect(on - off).toBeGreaterThanOrEqual(25);
    expect(on - off).toBeLessThanOrEqual(35);
  });

  it('records nothing at 0', () => {
    restore = applyTuning({ 'live.shortLineBust': 0 });
    const sim = new ShortSim();
    sim.note(true);
    expect(sim.short(16)).toBe(0);
  });
});
