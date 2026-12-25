// tests/match/hoops/scout.test.ts — the scout report: each reading from hand-made sheets, an
// even matchup, and the words on the card. Whether what it says comes true is
// src/match/hoops/insight/scoutCheck.ts's to measure.
import { describe, expect, it } from 'vitest';
import { HOOPS } from '../../../src/match/hoops/knobs';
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
  return { id: name, name, rating: 60, rotation: 'standard', offence: 'balanced', defence: 'man', players: HEIGHTS.map((_, i) => man(i, i + 1, changes[i])), bench: HEIGHTS.map((_, i) => man(i, i + 6)) };
}
const all = (c: Change): Record<number, Change> => ({ 0: c, 1: c, 2: c, 3: c, 4: c });
const us = team('Us');

describe('how much the scout knows', () => {
  it('one more thing at each Film Room level, and the lab hears about the scorers', () => {
    const them = { ...team('Them'), offence: 'gun' as const, defence: 'zone' as const };
    const labels = ([0, 1, 2, 3] as const).map((d) => scoutLines(scoutReport(us, them, d)).map((l) => l.label));
    expect(labels[0]).not.toContain('Main man');
    expect(labels[1]).toEqual(expect.arrayContaining(['Main man', 'Stay close to']));
    expect(labels[1]).not.toContain('How they play');
    expect(labels[2]).toContain('How they play');
    expect(labels[2]).not.toContain('Late, when they are behind');
    expect(labels[3]).toContain('Late, when they are behind');
    for (const d of [1, 2, 3] as const) expect(labels[d]).toEqual(expect.arrayContaining(labels[d - 1]!));
    expect(scoutReport(us, them)).toEqual(scoutReport(us, them, 1));
    const facts = scoutLines(scoutReport(us, them, 3)).map((l) => l.fact);
    // A side with a second plan: the best scout knows it, and what brings it on.
    const turning = { ...them, behind: { offence: 'perimeter' as const, by: 8 } };
    expect(scoutReport(us, turning, 2).turns).toBeNull();
    expect(scoutLines(scoutReport(us, turning, 3))).toContainEqual(expect.objectContaining({ label: 'Down 8 or more at a break', fact: 'Perimeter with the ball, Zone without it' }));
    expect(facts).toContain('Run and gun with the ball, Zone without it');
    expect(facts).toContain(`Threes in the last ${HOOPS.endgame.threeFrom} seconds, fouls in the last ${HOOPS.endgame.foulFrom}`);
  });
});

describe('who to stop', () => {
  it('is the point guard, who has the ball, however well anybody else shoots', () => {
    expect(scoutReport(us, team('Them')).scorer!.pos).toBe('PG');
    expect(scoutReport(us, team('Them', { 0: { shooting: 20 }, 2: { shooting: 99 } })).scorer!.pos).toBe('PG');
  });

  it('and the best shot of the rest, never the same man and never the centre', () => {
    expect(scoutReport(us, team('Them', { 0: { shooting: 90 }, 3: { shooting: 70 }, 4: { shooting: 85 } })).shooter!.pos).toBe('PF');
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
    const quick = team('Quick', all({ speed: 72, strength: 60 }));
    const strong = team('Strong', all({ speed: 60, strength: 70 }));
    const r = scoutReport(quick, strong);
    expect(r.ours).toEqual({ key: 'speed', us: 72, them: 60 });
    expect(r.theirs).toEqual({ key: 'inside', us: 60, them: 70 });
    expect(scoutReport(team('Us', all({ speed: 67, strength: 70 })), team('Them')).ours?.key).toBe('inside');
  });

  it('counts only the men whose job it is, and only speed and strength', () => {
    const r = scoutReport(team('Us', { ...all({ shooting: 99, handling: 99, iq: 99 }), 0: { strength: 99 }, 1: { strength: 99 } }), team('Them'));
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
