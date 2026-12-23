// tests/match/hoops/scout.test.ts — the scout report: each reading from hand-made sheets, an
// even matchup, and the words on the card. Whether what it says comes true is
// src/match/hoops/insight/scoutCheck.ts's to measure.
import { describe, expect, it } from 'vitest';
import { SCOUT, scoutReport } from '../../../src/match/hoops/insight/scout';
import { labSides, POSITIONS, type HoopsPlayerSheet, type HoopsTeamSheet } from '../../../src/match/hoops/sheets';
import { scoutLines } from '../../../src/match/hoops/view/scoutCard';

const HEIGHTS = [185, 190, 198, 203, 210];
type Change = { heightCm?: number } & Partial<HoopsPlayerSheet['stats']>;
/** Ten men at 60 in everything, but for what `changes` says of a starter. */
function team(name: string, changes: Readonly<Record<number, Change>> = {}): HoopsTeamSheet {
  const man = (i: number, num: number, c: Change = {}): HoopsPlayerSheet => {
    const { heightCm = HEIGHTS[i]!, ...stats } = c;
    return { name: `${name}${num}`, num, pos: POSITIONS[i]!, heightCm, stats: { speed: 60, strength: 60, stamina: 60, handling: 60, shooting: 60, iq: 60, ...stats } };
  };
  return { id: name, name, rating: 60, rotation: 'standard', players: HEIGHTS.map((_, i) => man(i, i + 1, changes[i])), bench: HEIGHTS.map((_, i) => man(i, i + 6)) };
}
const all = (c: Change): Record<number, Change> => ({ 0: c, 1: c, 2: c, 3: c, 4: c });
const us = team('Us');

describe('who to stop', () => {
  it('is the point guard, who has the ball, unless somebody shoots far better', () => {
    expect(scoutReport(us, team('Them')).scorer.pos).toBe('PG');
    expect(scoutReport(us, team('Them', { 2: { shooting: 60 + SCOUT.ball } })).scorer.pos).toBe('PG');
    expect(scoutReport(us, team('Them', { 2: { shooting: 61 + SCOUT.ball } })).scorer.pos).toBe('SF');
  });

  it('and the best shot of the rest, never the same man and never the centre', () => {
    expect(scoutReport(us, team('Them', { 3: { shooting: 70 }, 4: { shooting: 85 } })).shooter.pos).toBe('PF');
    const r = scoutReport(us, team('Them', { 2: { shooting: 95 }, 1: { shooting: 70 } }));
    expect([r.scorer.pos, r.shooter.pos]).toEqual(['SF', 'SG']);
  });
});

describe('height', () => {
  it('is the biggest gap between opposite numbers, whoever has it', () => {
    const mine = team('Us', { 4: { heightCm: 210 + SCOUT.mismatch } });
    expect(scoutReport(mine, team('Them')).height).toMatchObject({ taller: 'us', cm: SCOUT.mismatch, us: { pos: 'C' } });
    expect(scoutReport(mine, team('Them', { 1: { heightCm: 200 } })).height).toMatchObject({ taller: 'them', cm: 10, them: { pos: 'SG' } });
  });

  it('is not worth a word under the mismatch', () => {
    expect(scoutReport(team('Us', { 4: { heightCm: 209 + SCOUT.mismatch } }), team('Them')).height).toBeNull();
  });
});

describe('what each side is better at', () => {
  it('is the area it is furthest ahead in, with both ratings', () => {
    const r = scoutReport(team('Us', all({ speed: 70, strength: 68 })), team('Them', all({ shooting: 72, handling: 67 })));
    expect(r.ours).toEqual({ key: 'speed', us: 70, them: 60 });
    expect(r.theirs).toEqual({ key: 'shooting', us: 60, them: 72 });
  });

  it('counts only the men whose job it is', () => {
    // A centre who can shoot and guards who can lift change nothing.
    const r = scoutReport(team('Us', { 4: { shooting: 99, handling: 99 }, 0: { strength: 99 }, 1: { strength: 99 } }), team('Them'));
    expect([r.ours, r.theirs]).toEqual([null, null]);
  });

  it('is nothing when the lead is too small to show', () => {
    expect(scoutReport(team('Us', all({ speed: 59 + SCOUT.ahead })), team('Them')).ours).toBeNull();
    expect(scoutReport(team('Us', all({ speed: 60 + SCOUT.ahead })), team('Them')).ours?.key).toBe('speed');
  });
});

describe('the card', () => {
  it('an even matchup says so, and still names the two men', () => {
    const lines = scoutLines(scoutReport(us, team('Them')));
    expect(lines.map((l) => l.label)).toEqual(['Main man', 'Stay close to', 'Height', 'The rest']);
    expect(lines[0]!.fact).toBe('#1 Them1, point guard: Shooting 60');
  });

  it('gives the numbers for each thing it says', () => {
    const lines = scoutLines(scoutReport(team('Us', { ...all({ speed: 70 }), 4: { speed: 70, heightCm: 200 } }), team('Them', all({ strength: 71 }))));
    expect(lines.slice(2).map((l) => `${l.label}: ${l.fact}`)).toEqual([
      'Their height: #5 Them5, centre: 210 cm v 200 cm (+10)',
      'We are better at: Speed: 70 v 60',
      'They are better at: Strength inside: 60 v 71',
    ]);
  });

  it('reads the lab\'s own sides without changing them', () => {
    const s = labSides('red', 'blue');
    const before = structuredClone(s);
    const r = scoutReport(s.home, s.away);
    expect(s).toEqual(before);
    expect(s.away.players).toContain(r.scorer);
    expect(scoutLines(r).every((l) => l.fact && l.so)).toBe(true);
  });
});
