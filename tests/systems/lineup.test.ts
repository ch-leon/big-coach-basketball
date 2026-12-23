// tests/systems/lineup.test.ts — the coach's lineup (GitHub #69): the fit
// table, the auto pick, resolving the saved lineup on the day (injuries,
// departures, a short squad), the screen's taps, and the sheet the sim gets
// (each man in the slot he was picked for, at the stats his fit leaves him).
import { describe, it, expect } from 'vitest';
import {
  FIT, LINEUP_SLOTS, POSITION_SHORT, autoPick, autoPickKeepingPlan, describeFills, effectiveRating, lineupAverage, lineupChanges, occupant, placeAt, placeSigning, positionFit,
  resolveLineup, setCaptain, setKicker, signingNote, spotOf, statsAt, swapSpots,
} from '../../src/systems/lineup';
import { ROLES } from '../../src/match/league/roles';
import { POSITIONS, generatePlayerAround, overallRating } from '../../src/data/player';
import { createNewGame } from '../../src/core/state';
import { teamSheetFromSquad } from '../../src/match/league/sheets';
import { runMatch } from '../../src/match/league/match';
import { LiveSim } from '../../src/match/league/live';
import { makeRng } from '../../src/utils/rng';
import { BENCH } from '../../src/match/league/bench';
import type { Lineup, Player, Position } from '../../src/core/state';

/** A squad with one first-grader per position rated exactly `first` and one depth man per position at `depth`, ids by position. */
function squad(first = 65, depth = 55): Player[] {
  const rng = makeRng(11);
  const out: Player[] = [];
  for (const target of [first, depth]) {
    for (const position of POSITIONS) {
      const p = generatePlayerAround(rng, target, { position });
      out.push({ ...p, id: `${position}-${target}`, injuredWeeks: 0, stats: { speed: target, strength: target, stamina: target, handling: target, kicking: target, footyIQ: target } });
    }
  }
  return out;
}


describe('positional fit (pure)', () => {
  it('the slots are the live sim’s roles, in order', () => {
    expect([...LINEUP_SLOTS]).toEqual(ROLES.map((r) => r.name));
    expect(POSITION_SHORT['five-eighth']).toBe('5/8');
    for (const pos of POSITIONS) {
      if (pos !== 'five-eighth') expect(POSITION_SHORT[pos]).toMatch(/^[A-Z]{2}$/);
    }
  });
  it('same ×1, related ×0.92, unrelated ×0.8, and symmetric', () => {
    expect(positionFit('prop', 'prop')).toBe(FIT.same);
    expect(positionFit('centre', 'winger')).toBe(FIT.related);
    expect(positionFit('halfback', 'five-eighth')).toBe(FIT.related);
    expect(positionFit('prop', 'second-row')).toBe(FIT.related);
    expect(positionFit('prop', 'halfback')).toBe(FIT.unrelated);
    expect(positionFit('winger', 'hooker')).toBe(FIT.unrelated);
    for (const a of POSITIONS) for (const b of POSITIONS) expect(positionFit(a, b)).toBe(positionFit(b, a));
  });
  it('a man out of position is rated and plays at his fit', () => {
    const p = squad()[0]!; // a 65-ish fullback
    expect(effectiveRating(p, 'fullback')).toBe(overallRating(p));
    expect(effectiveRating(p, 'winger')).toBe(Math.round(overallRating(p) * FIT.related));
    expect(effectiveRating(p, 'prop')).toBe(Math.round(overallRating(p) * FIT.unrelated));
    const at = statsAt(p, 'prop');
    for (const k of ['speed', 'strength', 'stamina', 'handling', 'kicking', 'footyIQ'] as const) expect(at[k]).toBe(Math.max(1, Math.round(p.stats[k] * FIT.unrelated)));
    expect(statsAt(p, 'fullback')).toEqual(p.stats);
  });
});

describe('auto pick', () => {
  it('fills every slot with a natural when the squad has one, and benches the next four by overall', () => {
    const s = squad();
    const l = autoPick(s);
    expect(l.starters).toHaveLength(9);
    // One first-grade winger: the second winger slot takes the depth winger.
    LINEUP_SLOTS.forEach((pos, i) => expect(l.starters[i]).toBe(i === 2 ? 'winger-55' : `${pos}-65`));
    expect(l.bench).toHaveLength(BENCH.size);
    // The next four by overall, ties by id so the pick never depends on the squad's order.
    const rest = s.filter((p) => !l.starters.includes(p.id)).sort((a, b) => overallRating(b) - overallRating(a) || (a.id < b.id ? -1 : 1));
    expect(l.bench).toEqual(rest.slice(0, 4).map((p) => p.id));
    expect(l.rotation).toBe('standard');
    expect(new Set([...l.starters, ...l.bench]).size).toBe(13);
  });
  it('the second winger slot takes the depth winger over a better man out of position only when the fit says so', () => {
    const s = squad();
    const l = autoPick(s);
    // The depth winger (55) at winger beats the depth centre (55 × 0.92) and the first-grade lock, who has no slot of his own (65 × 0.8 = 52): the fit decides.
    expect(l.starters[2]).toBe('winger-55');
    // …and with no natural anywhere near, the lock is still the best man for the bench.
    expect(l.bench[0]).toBe('lock-65');
  });
  it('a natural halfback keeps his slot ahead of a better centre moved there; the better man plays his own spot', () => {
    const s = squad(60, 50).map((p) => (p.id === 'centre-60' ? { ...p, stats: { speed: 85, strength: 85, stamina: 85, handling: 85, kicking: 85, footyIQ: 85 } } : p));
    const l = autoPick(s);
    expect(l.starters[3]).toBe('centre-60');
    expect(l.starters[5]).toBe('halfback-60');
  });
  it('leaves out the injured, is deterministic, and does not depend on the squad’s order', () => {
    const s = squad();
    const hurt = s.map((p) => (p.id === 'fullback-65' ? { ...p, injuredWeeks: 2 } : p));
    const l = autoPick(hurt);
    expect(l.starters[0]).toBe('fullback-55');
    expect([...l.starters, ...l.bench]).not.toContain('fullback-65');
    expect(autoPick([...hurt].reverse())).toEqual(l);
    expect(autoPick(hurt, 'heavy').rotation).toBe('heavy');
  });
  it('a new game opens with a full, distinct nine and bench of fit men', () => {
    const g = createNewGame('Lineup FC', 5);
    const l = g.lineup;
    expect(l.starters.every((id) => id !== null)).toBe(true);
    expect(l.bench).toHaveLength(BENCH.size);
    const all = [...l.starters, ...l.bench] as string[];
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(g.squad.find((p) => p.id === id)!.injuredWeeks).toBe(0);
  });
});

describe('resolving the lineup on the day', () => {
  it('covers an away starter and bench player, then restores their places and roles on return', () => {
    const s = squad();
    const base = autoPick(s);
    const awayStarter = base.starters[5]!;
    const awayBench = base.bench[0]!;
    const l = { ...base, captain: awayStarter, kicker: awayStarter };
    const away = new Set([awayStarter, awayBench]);
    const r = resolveLineup(l, s, away);
    expect(r.lineup).toBe(l);
    expect(r.changed).toBe(false);
    expect(r.starters[5]!.id).not.toBe(awayStarter);
    const player = s.find((p) => p.id === awayStarter)!;
    expect(r.fills).toEqual([{ slot: 5, position: 'halfback', why: 'away', out: player.name, player: r.starters[5] }]);
    expect(describeFills(r.fills)).toContain(`for ${player.name}, who is away`);
    expect(r.bench).toHaveLength(BENCH.size);
    expect(r.bench.some((p) => away.has(p.id))).toBe(false);

    const acting = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], r, away);
    expect(acting.captain).not.toBe(awayStarter);
    expect(acting.kicker).not.toBe(awayStarter);
    expect(acting.roster!.map((p) => p.id)).toContain(acting.captain);
    expect(acting.roster!.map((p) => p.id)).toContain(acting.kicker);
    const home = resolveLineup(r.lineup, s);
    const restored = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], home);
    expect(restored.roster![5]!.id).toBe(awayStarter);
    expect(restored.bench![0]!.id).toBe(awayBench);
    expect(restored.captain).toBe(awayStarter);
    expect(restored.kicker).toBe(awayStarter);
  });

  it('leaves the actual bench short with only twelve eligible players', () => {
    const l = autoPick(squad());
    const s = squad().filter((p) => [...l.starters, ...l.bench].includes(p.id));
    const away = new Set([l.starters[0]!]);
    const r = resolveLineup(l, s, away);
    expect(r.starters.filter(Boolean)).toHaveLength(LINEUP_SLOTS.length);
    expect(r.bench).toHaveLength(BENCH.size - 1);
    expect(r.lineup).toBe(l);
  });

  it('deliberate Auto pick selects available players and keeps the coach’s role preferences', () => {
    const s = squad();
    const base = autoPick(s);
    const starter = base.starters[0]!;
    const bench = base.bench[0]!;
    const l = { ...base, captain: starter, kicker: starter };
    const away = new Set([starter, bench]);
    const picked = autoPickKeepingPlan(s, l, away);
    expect([...picked.starters, ...picked.bench].some((id) => id !== null && away.has(id))).toBe(false);
    expect(picked).toMatchObject({ captain: starter, kicker: starter });
    expect(resolveLineup(picked, s).starters[0]!.id).toBe(picked.starters[0]);
  });

  it('an injured starter is covered by the best available man for the slot, with a note, and keeps his slot', () => {
    const s = squad();
    const l = autoPick(s);
    const hurt = s.map((p) => (p.id === 'prop-65' ? { ...p, injuredWeeks: 3 } : p));
    const r = resolveLineup(l, hurt);
    expect(r.changed).toBe(false);
    expect(r.lineup).toBe(l);
    expect(r.fills).toHaveLength(1);
    const f = r.fills[0]!;
    expect(f).toMatchObject({ slot: 7, position: 'prop', why: 'injured', out: hurt.find((p) => p.id === 'prop-65')!.name });
    // The bench lock rates 60 at prop, ahead of the reserve prop (55).
    const best = hurt.find((p) => p.id === 'lock-65')!;
    expect(l.bench).toContain(best.id);
    expect(f.player.id).toBe(best.id);
    expect(r.starters[7]!.id).toBe(best.id);
    expect(r.bench.map((p) => p.id)).not.toContain(best.id);
    expect(r.bench).toHaveLength(BENCH.size); // topped up from the rest
    expect(describeFills(r.fills)).toBe(`Lineup: ${best.name} fills in at prop for the injured ${f.out}.`);
  });
  it('a starter who has left the club is replaced in the saved lineup too', () => {
    const s = squad();
    const l = autoPick(s);
    const gone = s.filter((p) => p.id !== 'hooker-65');
    const r = resolveLineup(l, gone);
    expect(r.changed).toBe(true);
    expect(r.fills[0]).toMatchObject({ slot: 6, position: 'hooker', why: 'gone', out: null });
    expect(r.lineup.starters[6]).toBe(r.fills[0]!.player.id);
    expect(r.lineup.starters).not.toContain('hooker-65');
    expect(r.lineup.bench).not.toContain(r.fills[0]!.player.id);
    expect(r.lineup.bench).toHaveLength(BENCH.size);
    expect(describeFills(r.fills)).toMatch(/^Lineup: .+ comes in at hooker\.$/);
    // Resolving the cleaned lineup again changes nothing.
    expect(resolveLineup(r.lineup, gone).changed).toBe(false);
  });
  it('a bench man who has left is replaced; an injured bench man keeps his seat', () => {
    const s = squad();
    const l = autoPick(s);
    const [b0, b1] = l.bench as [string, string];
    const squadNow = s.filter((p) => p.id !== b0).map((p) => (p.id === b1 ? { ...p, injuredWeeks: 1 } : p));
    const r = resolveLineup(l, squadNow);
    expect(r.changed).toBe(true);
    expect(r.lineup.bench).not.toContain(b0);
    expect(r.lineup.bench).toContain(b1);
    expect(r.lineup.bench).toHaveLength(BENCH.size);
    expect(r.bench.map((p) => p.id)).not.toContain(b1); // not fit today
    expect(r.bench).toHaveLength(BENCH.size);
    expect(r.fills).toHaveLength(0);
  });
  it('a player listed twice, an empty slot and a short squad', () => {
    const s = squad();
    const l = autoPick(s);
    const twice: Lineup = { ...l, starters: l.starters.map((id, i) => (i === 1 ? l.starters[2]! : id)) };
    const r = resolveLineup(twice, s);
    expect(r.changed).toBe(true);
    expect(new Set(r.lineup.starters).size).toBe(9);
    const empty: Lineup = { ...l, starters: l.starters.map((id, i) => (i === 4 ? null : id)) };
    const e = resolveLineup(empty, s);
    expect(e.fills[0]).toMatchObject({ slot: 4, why: 'empty' });
    expect(e.changed).toBe(true);
    // Only five fit men: five slots filled, the rest empty, no bench.
    const five = s.slice(0, 5);
    const short = resolveLineup(autoPick(five), five);
    expect(short.starters.filter((p) => p !== null)).toHaveLength(5);
    expect(short.bench).toEqual([]);
  });
  it('the average rating is of the nine as they play', () => {
    const s = squad();
    const l = autoPick(s);
    const mean = Math.round(LINEUP_SLOTS.reduce((a, pos, i) => a + effectiveRating(s.find((p) => p.id === l.starters[i])!, pos), 0) / 9);
    expect(lineupAverage(l, s)).toBe(mean);
    expect(lineupAverage({ ...l, starters: l.starters.map(() => null) }, s)).toBe(0);
  });
});

describe('the screen’s taps', () => {
  it('allows deliberate replacements and preserves unrelated away choices', () => {
    const s = squad();
    const base = autoPick(s);
    const awayStarter = base.starters[0]!;
    const awayBench = base.bench[0]!;
    const away = new Set([awayStarter, awayBench]);
    const l = { ...base, captain: awayStarter, kicker: 'halfback-65', bench: base.bench.slice(0, 3) };
    const replacement = s.find((p) => ![...base.starters, ...base.bench].includes(p.id))!;
    const fullback = { kind: 'starter', slot: 0 } as const;
    const centre = { kind: 'starter', slot: 3 } as const;
    const winger = { kind: 'starter', slot: 1 } as const;
    const swapped = swapSpots(l, centre, winger, away);
    expect(swapped.starters[3]).toBe(l.starters[1]);
    expect(swapped.starters[0]).toBe(awayStarter);
    expect(swapped.bench).toEqual(l.bench);
    const directCover = swapSpots(swapped, fullback, winger, away);
    expect(directCover.starters[0]).toBe(swapped.starters[1]);
    expect(directCover.starters[1]).toBeNull();
    expect(placeAt(swapped, winger, awayBench, away)).toBe(swapped);
    expect(setKicker(swapped, awayStarter, away)).toBe(swapped);
    expect(setCaptain(swapped, awayBench, away)).toBe(swapped);

    const updated = placeAt(swapped, fullback, replacement.id, away);
    expect(updated.starters[0]).toBe(replacement.id);
    expect(updated.bench).toEqual(l.bench);
    expect(updated.captain).toBe(awayStarter);
    expect(resolveLineup(updated, s).starters[0]!.id).toBe(replacement.id);
  });

  it('can deliberately move a bench player into an away starter’s spot', () => {
    const l = autoPick(squad());
    const away = new Set([l.starters[0]!]);
    const chosen = l.bench[0]!;
    const updated = placeAt(l, { kind: 'starter', slot: 0 }, chosen, away);
    expect(updated.starters).toEqual([chosen, ...l.starters.slice(1)]);
    expect(updated.bench).toEqual(l.bench.slice(1));
    expect(swapSpots(l, { kind: 'starter', slot: 0 }, { kind: 'bench', index: 0 }, away)).toEqual(updated);
    expect(swapSpots(l, { kind: 'bench', index: 0 }, { kind: 'starter', slot: 0 }, away)).toEqual(updated);
  });

  it('can deliberately move a bench player into an away bench player’s seat', () => {
    const l = autoPick(squad());
    const away = new Set([l.bench[0]!]);
    const chosen = l.bench[1]!;
    const updated = placeAt(l, { kind: 'bench', index: 0 }, chosen, away);
    expect(updated.bench).toEqual(l.bench.slice(1));
    expect(updated.starters).toEqual(l.starters);
  });

  const s = squad();
  const l = autoPick(s);
  it('a newcomer into a slot sends the starter to a free seat, else out of the thirteen', () => {
    const outsider = s.find((p) => !l.starters.includes(p.id) && !l.bench.includes(p.id))!;
    const full = placeAt(l, { kind: 'starter', slot: 0 }, outsider.id);
    expect(full.starters[0]).toBe(outsider.id);
    expect(full.bench).toHaveLength(BENCH.size);
    expect(full.bench).not.toContain('fullback-65'); // no seat free: he drops out
    const room: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    const kept = placeAt(room, { kind: 'starter', slot: 0 }, outsider.id);
    expect(kept.bench).toEqual([...room.bench, 'fullback-65']);
    // Into a seat: the seat's man drops out.
    const seat = placeAt(l, { kind: 'bench', index: 1 }, outsider.id);
    expect(seat.bench[1]).toBe(outsider.id);
    expect(seat.bench).toHaveLength(BENCH.size);
    expect(seat.bench).not.toContain(l.bench[1]);
  });
  it('a bench man into a slot swaps with the starter; two slots swap; a move into an empty seat', () => {
    const b = l.bench[0]!;
    const up = placeAt(l, { kind: 'starter', slot: 7 }, b);
    expect(up.starters[7]).toBe(b);
    expect(up.bench[0]).toBe('prop-65');
    const swapped = swapSpots(l, { kind: 'starter', slot: 1 }, { kind: 'starter', slot: 3 });
    expect(swapped.starters[1]).toBe('centre-65');
    expect(swapped.starters[3]).toBe('winger-65');
    const two: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    const moved = swapSpots(two, { kind: 'starter', slot: 0 }, { kind: 'bench', index: 3 });
    expect(moved.starters[0]).toBeNull();
    expect(moved.bench).toEqual([...two.bench, 'fullback-65']);
    expect(spotOf(moved, 'fullback-65')).toEqual({ kind: 'bench', index: 2 });
    expect(occupant(moved, { kind: 'starter', slot: 0 })).toBeNull();
  });
  it('tapping a man onto his own spot, or swapping two empty seats, changes nothing', () => {
    expect(placeAt(l, { kind: 'starter', slot: 0 }, 'fullback-65')).toBe(l);
    const two: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    expect(swapSpots(two, { kind: 'bench', index: 2 }, { kind: 'bench', index: 3 })).toBe(two);
    expect(swapSpots(l, { kind: 'bench', index: 0 }, { kind: 'bench', index: 0 })).toBe(l);
  });
  it('lineupChanges counts the spots that hold a different man (#614: what AUTO PICK reports)', () => {
    expect(lineupChanges(l, l)).toBe(0);
    expect(lineupChanges(l, { ...l, rotation: 'heavy', captain: 'prop-65' })).toBe(0);
    expect(lineupChanges(l, swapSpots(l, { kind: 'starter', slot: 1 }, { kind: 'starter', slot: 3 }))).toBe(2);
    expect(lineupChanges(l, placeAt(l, { kind: 'starter', slot: 7 }, l.bench[0]!))).toBe(2);
    // An empty slot, and a bench one man short: each is a spot that changed.
    expect(lineupChanges(l, { ...l, starters: l.starters.map((id, i) => (i === 0 ? null : id)) })).toBe(1);
    expect(lineupChanges({ ...l, bench: l.bench.slice(0, 3) }, l)).toBe(1);
  });
});

describe('the sheet the sim gets', () => {
  it('validates a supplied selection against eligible squad IDs and uses the squad’s player records', () => {
    const s = squad();
    const selected = resolveLineup(autoPick(s), s);
    const [absent, injured, unowned, starter, ...rest] = selected.starters as Player[];
    const [banned, bench] = selected.bench;
    const eligibleSource = s.filter((p) => p.id !== unowned!.id).map((p) =>
      p.id === injured!.id ? { ...p, injuredWeeks: 2 } : p.id === banned!.id ? { ...p, suspendedWeeks: 1 } : p);
    const selection = {
      ...selected,
      starters: [absent!, injured!, unowned!, { ...starter!, name: 'Stale starter name' }, ...rest],
      bench: [banned!, { ...bench!, name: 'Stale bench name' }, starter!, bench!, absent!],
    };
    const sheet = teamSheetFromSquad(eligibleSource, 'me', 'Me', ['#111', '#eee'], selection, new Set([absent!.id]));
    expect(sheet.roster!.map((p) => p.id)).toEqual([starter!.id, ...rest.map((p) => p.id)]);
    expect(sheet.roster![0]!.name).toBe(starter!.name);
    expect(sheet.bench!.map((p) => ({ id: p.id, name: p.name }))).toEqual([{ id: bench!.id, name: bench!.name }]);
  });

  it('each man plays the slot he was picked for, at his fit, and the bench and rotation follow', () => {
    const s = squad();
    // A prop at halfback, the halfback on the bench.
    const l0 = autoPick(s, 'heavy');
    const l = placeAt(l0, { kind: 'starter', slot: 5 }, 'prop-55');
    const sel = resolveLineup(l, s);
    const sheet = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], sel);
    expect(sheet.roster!.map((r) => r.id)).toEqual(l.starters);
    expect(sheet.roster!.map((r) => r.position)).toEqual([...LINEUP_SLOTS]);
    const prop = s.find((p) => p.id === 'prop-55')!;
    expect(sheet.roster![5]!.stats).toEqual(statsAt(prop, 'halfback'));
    expect(sheet.roster![5]!.stats!.handling).toBeLessThan(prop.stats.handling);
    expect(sheet.roster![0]!.stats).toEqual(s.find((p) => p.id === 'fullback-65')!.stats);
    expect(sheet.bench!.map((b) => b.id)).toEqual(l.bench);
    expect(sheet.rotation).toBe('heavy');
    // Without a selection the sheet is the old top nine by overall, no fit applied, no rotation.
    const plain = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee']);
    expect(plain.rotation).toBeUndefined();
    expect(plain.roster!.map((r) => overallRating({ stats: r.stats!, position: r.position }))).toEqual([...s].sort((a, b) => overallRating(b) - overallRating(a)).slice(0, 9).map(overallRating));
  });
  it('the live sim puts the picked man in his slot, and the same lineup and seed give the same match', () => {
    const s = squad();
    const l = placeAt(autoPick(s), { kind: 'starter', slot: 5 }, 'prop-55');
    const sheet = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], resolveLineup(l, s));
    const other = teamSheetFromSquad(squad(62, 52), 'them', 'Them', ['#222', '#ddd']);
    const sim = new LiveSim(sheet, other, 3);
    const who = sim.snapshot().players.filter((p) => p.side === 'home').map((p) => p.who);
    expect(who).toEqual(l.starters);
    expect(who[5]).toBe('prop-55');
    const a = runMatch(sheet, other, { seed: 9 });
    const b = runMatch(teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], resolveLineup(l, s)), other, { seed: 9 });
    expect(b).toEqual(a);
  }, 30_000);
});

describe('a new signing (#416)', () => {
  const SR = LINEUP_SLOTS.indexOf('second-row');
  const sq = squad();
  const picked = (): Lineup => ({ ...autoPick(sq), captain: 'second-row-65', kicker: 'halfback-65' });
  const recruit = (position: Position, rating: number, id = `new-${position}`): Player =>
    ({ ...sq.find((p) => p.position === position)!, id, injuredWeeks: 0, stats: { speed: rating, strength: rating, stamina: rating, handling: rating, kicking: rating, footyIQ: rating } });

  it('a man who out-rates the starter in his own slot goes straight in; the starter goes to the bench', () => {
    const l = picked();
    expect(l.starters[SR]).toBe('second-row-65');
    expect(l.bench).toHaveLength(BENCH.size);
    const signed = recruit('second-row', 70);
    const r = placeSigning(l, [...sq, signed], signed);
    expect(r).toMatchObject({ where: 'nine', slot: SR, displaced: 'second-row-65' });
    expect(r.lineup.starters[SR]).toBe(signed.id);
    expect(r.lineup.starters.filter((_, i) => i !== SR)).toEqual(l.starters.filter((_, i) => i !== SR));
    // A full bench: he takes the weakest man's seat, in its place in the order.
    expect(r.lineup.bench).toHaveLength(BENCH.size);
    expect(r.lineup.bench).toContain('second-row-65');
    const gone = l.bench.filter((id) => !r.lineup.bench.includes(id));
    expect(gone).toHaveLength(1);
    expect(Math.min(...l.bench.map((id) => overallRating(sq.find((p) => p.id === id)!)))).toBe(overallRating(sq.find((p) => p.id === gone[0])!));
    // The kicker and captain stay picked (as after Auto pick); one now on the bench hands over to the default.
    expect(r.lineup.captain).toBe('second-row-65');
    expect(r.lineup.kicker).toBe('halfback-65');
    expect(r.lineup.rotation).toBe(l.rotation);
    expect(r.lineup.tactics).toEqual(l.tactics);
    expect(signingNote(r)).toBe('goes straight into the nine at second-row');
    // The side that runs out has him.
    expect(resolveLineup(r.lineup, [...sq, signed]).starters[SR]!.id).toBe(signed.id);
  });

  it('with a free seat the starter he replaces takes it', () => {
    const l = { ...picked(), bench: picked().bench.slice(0, 2) };
    const signed = recruit('second-row', 70);
    const r = placeSigning(l, [...sq, signed], signed);
    expect(r.lineup.bench).toEqual([...l.bench, 'second-row-65']);
  });

  it('of two slots for his position he takes the weaker starter\'s; an open slot is his', () => {
    const l = picked();
    const wingers = LINEUP_SLOTS.flatMap((pos, i) => (pos === 'winger' ? [i] : []));
    const weak = { ...l, starters: l.starters.map((id, i) => (i === wingers[1] ? 'winger-55' : id)), bench: l.bench.filter((id) => id !== 'winger-55') };
    const signed = recruit('winger', 62);
    expect(placeSigning(weak, [...sq, signed], signed)).toMatchObject({ where: 'nine', slot: wingers[1], displaced: 'winger-55' });
    const open = { ...l, starters: l.starters.map((id, i) => (i === SR ? null : id)) };
    const r = placeSigning(open, [...sq, recruit('second-row', 50)], recruit('second-row', 50));
    expect(r.where).toBe('nine');
    expect(r.displaced).toBeUndefined();
    expect(r.lineup.bench).toEqual(open.bench);
  });

  it('a lock (no lock slot in the nine) is tried where he fits best', () => {
    const signed = recruit('lock', 75);
    const r = placeSigning(picked(), [...sq, signed], signed);
    expect(r.where).toBe('nine');
    expect(positionFit('lock', LINEUP_SLOTS[r.slot!]!)).toBe(FIT.related);
  });

  it('no better than the starter: the bench, taking the weakest seat only when he out-rates its man', () => {
    const l = picked();
    const handy = recruit('second-row', 62);
    const r = placeSigning(l, [...sq, handy], handy);
    expect(r.where).toBe('bench');
    expect(r.lineup.starters).toEqual(l.starters);
    expect(r.lineup.bench).toContain(handy.id);
    expect(signingNote(r)).toBe('starts on the bench');
    const free = { ...l, bench: l.bench.slice(0, 3) };
    const poor = recruit('second-row', 40);
    expect(placeSigning(free, [...sq, poor], poor).lineup.bench).toEqual([...free.bench, poor.id]);
    const out = placeSigning(l, [...sq, poor], poor);
    expect(out.where).toBe('out');
    expect(out.lineup).toBe(l);
    expect(signingNote(out)).toContain('outside the thirteen');
  });

  it('an injured signing, or one already picked, changes nothing', () => {
    const l = picked();
    const hurt = { ...recruit('second-row', 80), injuredWeeks: 3 };
    expect(placeSigning(l, [...sq, hurt], hurt)).toEqual({ lineup: l, where: 'out' });
    expect(placeSigning(l, sq, sq.find((p) => p.id === 'second-row-65')!).lineup).toBe(l);
  });
});
