// tests/systems/lineup.test.ts — the coach's lineup (GitHub #69): the fit
// table, the auto pick, resolving the saved lineup on the day (injuries,
// departures, a short squad), the screen's taps, and the sheet the sim gets
// (each man in the slot he was picked for, at the stats his fit leaves him).
import { describe, it, expect } from 'vitest';
import {
  FIT, LINEUP_SLOTS, POSITION_SHORT, autoPick, autoPickKeepingPlan, coverSeats, describeFills, effectiveRating, lineupAverage, lineupChanges, occupant, placeAt, placeSigning, positionFit,
  matchUpsFor, playBook, resolveLineup, setCaptain, setMatchUps, setRotation, signingNote, togglePlay, spotOf, statsAt, swapOnBoard, swapSpots,
} from '../../src/systems/lineup';
import { POSITIONS, generatePlayerAround, overallRating } from '../../src/data/player';
import { createNewGame } from '../../src/core/state';
import { hoopsSides, teamSheetFromSquad } from '../../src/match/club/sheets';
import { runMatch } from '../../src/match/club/match';
import { makeRng } from '../../src/utils/rng';
import { BENCH, STARTER_PLAYS } from '../../src/match/club/plans';
import type { Lineup, Player, Position } from '../../src/core/state';

/** Fifteen men, three a position: a starter rated exactly `first`, a depth man at `depth` and a reserve ten below him; ids by position and rating. */
function squad(first = 65, depth = 55): Player[] {
  const rng = makeRng(11);
  const out: Player[] = [];
  for (const target of [first, depth, depth - 10]) {
    for (const position of POSITIONS) {
      const p = generatePlayerAround(rng, target, { position });
      out.push({ ...p, id: `${position}-${target}`, injuredWeeks: 0, stats: { speed: target, strength: target, stamina: target, handling: target, shooting: target, hoopsIQ: target } });
    }
  }
  return out;
}


describe('positional fit (pure)', () => {
  it('the slots are the five positions, point guard to centre', () => {
    expect([...LINEUP_SLOTS]).toEqual(['PG', 'SG', 'SF', 'PF', 'C']);
    for (const pos of POSITIONS) expect(POSITION_SHORT[pos]).toMatch(/^[A-Z]{1,2}$/);
  });
  it('same ×1, related ×0.92, unrelated ×0.8, and symmetric', () => {
    expect(positionFit('C', 'C')).toBe(FIT.same);
    expect(positionFit('SF', 'SG')).toBe(FIT.related);
    expect(positionFit('SG', 'PG')).toBe(FIT.related);
    expect(positionFit('C', 'PF')).toBe(FIT.related);
    expect(positionFit('C', 'SG')).toBe(FIT.unrelated);
    expect(positionFit('PG', 'SF')).toBe(FIT.unrelated);
    for (const a of POSITIONS) for (const b of POSITIONS) expect(positionFit(a, b)).toBe(positionFit(b, a));
  });
  it('a man out of position is rated and plays at his fit', () => {
    const p = squad()[0]!; // a 65-rated point guard
    expect(effectiveRating(p, 'PG')).toBe(overallRating(p));
    expect(effectiveRating(p, 'SG')).toBe(Math.round(overallRating(p) * FIT.related));
    expect(effectiveRating(p, 'C')).toBe(Math.round(overallRating(p) * FIT.unrelated));
    const at = statsAt(p, 'C');
    for (const k of ['speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'] as const) expect(at[k]).toBe(Math.max(1, Math.round(p.stats[k] * FIT.unrelated)));
    expect(statsAt(p, 'PG')).toEqual(p.stats);
  });
});

describe('auto pick', () => {
  it('fills every slot with a natural when the squad has one, and benches the next five by overall', () => {
    const s = squad();
    const l = autoPick(s);
    expect(l.starters).toHaveLength(5);
    LINEUP_SLOTS.forEach((pos, i) => expect(l.starters[i]).toBe(`${pos}-65`));
    expect(l.bench).toHaveLength(BENCH.size);
    // The next five by overall, ties by id so the pick never depends on the squad's order.
    const rest = s.filter((p) => !l.starters.includes(p.id)).sort((a, b) => overallRating(b) - overallRating(a) || (a.id < b.id ? -1 : 1));
    expect(l.bench).toEqual(rest.slice(0, BENCH.size).map((p) => p.id));
    expect(l.rotation).toBe('standard');
    expect(new Set([...l.starters, ...l.bench]).size).toBe(10);
  });
  it('a natural point guard keeps his slot ahead of a better shooting guard moved there; the better man plays his own spot', () => {
    const s = squad(60, 50).map((p) => (p.id === 'SG-60' ? { ...p, stats: { speed: 85, strength: 85, stamina: 85, handling: 85, shooting: 85, hoopsIQ: 85 } } : p));
    const l = autoPick(s);
    expect(l.starters[1]).toBe('SG-60');
    expect(l.starters[0]).toBe('PG-60');
  });
  it('leaves out the injured, is deterministic, and does not depend on the squad’s order', () => {
    const s = squad();
    const hurt = s.map((p) => (p.id === 'PG-65' ? { ...p, injuredWeeks: 2 } : p));
    const l = autoPick(hurt);
    expect(l.starters[0]).toBe('PG-55');
    expect([...l.starters, ...l.bench]).not.toContain('PG-65');
    expect(autoPick([...hurt].reverse())).toEqual(l);
    expect(autoPick(hurt, 'deep').rotation).toBe('deep');
  });
  it('a new game opens with a full, distinct five and bench of fit men', () => {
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
    const awayStarter = base.starters[1]!;
    const awayBench = base.bench[0]!;
    const l = { ...base, captain: awayStarter };
    const away = new Set([awayStarter, awayBench]);
    const r = resolveLineup(l, s, away);
    expect(r.lineup).toBe(l);
    expect(r.changed).toBe(false);
    expect(r.starters[1]!.id).not.toBe(awayStarter);
    const player = s.find((p) => p.id === awayStarter)!;
    expect(r.fills).toEqual([{ slot: 1, position: 'SG', why: 'away', out: player.name, player: r.starters[1] }]);
    expect(describeFills(r.fills)).toContain(`for ${player.name}, who is away`);
    expect(r.bench).toHaveLength(BENCH.size);
    expect(r.bench.some((p) => away.has(p.id))).toBe(false);

    const acting = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], r, away);
    expect(acting.captain).not.toBe(awayStarter);
    expect(acting.roster!.map((p) => p.id)).toContain(acting.captain);
    const home = resolveLineup(r.lineup, s);
    const restored = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], home);
    expect(restored.roster![1]!.id).toBe(awayStarter);
    expect(restored.bench![0]!.id).toBe(awayBench);
    expect(restored.captain).toBe(awayStarter);
  });

  it('leaves the actual bench short with only nine eligible players', () => {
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
    const l = { ...base, captain: starter };
    const away = new Set([starter, bench]);
    const picked = autoPickKeepingPlan(s, l, away);
    expect([...picked.starters, ...picked.bench].some((id) => id !== null && away.has(id))).toBe(false);
    expect(picked).toMatchObject({ captain: starter });
    expect(resolveLineup(picked, s).starters[0]!.id).toBe(picked.starters[0]);
  });

  it('an injured starter is covered by the best available man for the slot, with a note, and keeps his slot', () => {
    const s = squad();
    const l = autoPick(s);
    const hurt = s.map((p) => (p.id === 'C-65' ? { ...p, injuredWeeks: 3 } : p));
    const r = resolveLineup(l, hurt);
    expect(r.changed).toBe(false);
    expect(r.lineup).toBe(l);
    expect(r.fills).toHaveLength(1);
    const f = r.fills[0]!;
    expect(f).toMatchObject({ slot: 4, position: 'C', why: 'injured', out: hurt.find((p) => p.id === 'C-65')!.name });
    // The bench centre at 55 is ahead of the bench power forward, 51 at centre.
    const best = hurt.find((p) => p.id === 'C-55')!;
    expect(l.bench).toContain(best.id);
    expect(f.player.id).toBe(best.id);
    expect(r.starters[4]!.id).toBe(best.id);
    expect(r.bench.map((p) => p.id)).not.toContain(best.id);
    expect(r.bench).toHaveLength(BENCH.size); // topped up from the rest
    expect(describeFills(r.fills)).toBe(`Lineup: ${best.name} fills in at centre for the injured ${f.out}.`);
  });
  it('a starter who has left the club is replaced in the saved lineup too', () => {
    const s = squad();
    const l = autoPick(s);
    const gone = s.filter((p) => p.id !== 'PF-65');
    const r = resolveLineup(l, gone);
    expect(r.changed).toBe(true);
    expect(r.fills[0]).toMatchObject({ slot: 3, position: 'PF', why: 'gone', out: null });
    expect(r.lineup.starters[3]).toBe(r.fills[0]!.player.id);
    expect(r.lineup.starters).not.toContain('PF-65');
    expect(r.lineup.bench).not.toContain(r.fills[0]!.player.id);
    expect(r.lineup.bench).toHaveLength(BENCH.size);
    expect(describeFills(r.fills)).toMatch(/^Lineup: .+ comes in at power forward\.$/);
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
    expect(new Set(r.lineup.starters).size).toBe(5);
    const empty: Lineup = { ...l, starters: l.starters.map((id, i) => (i === 4 ? null : id)) };
    const e = resolveLineup(empty, s);
    expect(e.fills[0]).toMatchObject({ slot: 4, why: 'empty' });
    expect(e.changed).toBe(true);
    // Only four fit men: four slots filled, the last empty, no bench.
    const four = s.slice(0, 4);
    const short = resolveLineup(autoPick(four), four);
    expect(short.starters.filter((p) => p !== null)).toHaveLength(4);
    expect(short.bench).toEqual([]);
  });
  it('the average rating is of the five as they play', () => {
    const s = squad();
    const l = autoPick(s);
    const mean = Math.round(LINEUP_SLOTS.reduce((a, pos, i) => a + effectiveRating(s.find((p) => p.id === l.starters[i])!, pos), 0) / 5);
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
    const l = { ...base, captain: awayStarter, bench: base.bench.slice(0, 3) };
    const replacement = s.find((p) => ![...base.starters, ...base.bench].includes(p.id))!;
    const guard = { kind: 'starter', slot: 0 } as const;
    const forward = { kind: 'starter', slot: 3 } as const;
    const second = { kind: 'starter', slot: 1 } as const;
    const swapped = swapSpots(l, forward, second, away);
    expect(swapped.starters[3]).toBe(l.starters[1]);
    expect(swapped.starters[0]).toBe(awayStarter);
    expect(swapped.bench).toEqual(l.bench);
    const directCover = swapSpots(swapped, guard, second, away);
    expect(directCover.starters[0]).toBe(swapped.starters[1]);
    expect(directCover.starters[1]).toBeNull();
    expect(placeAt(swapped, second, awayBench, away)).toBe(swapped);
    expect(setCaptain(swapped, awayBench, away)).toBe(swapped);

    const updated = placeAt(swapped, guard, replacement.id, away);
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
  it('a newcomer into a slot sends the starter to a free seat, else out of the ten', () => {
    const outsider = s.find((p) => !l.starters.includes(p.id) && !l.bench.includes(p.id))!;
    const full = placeAt(l, { kind: 'starter', slot: 0 }, outsider.id);
    expect(full.starters[0]).toBe(outsider.id);
    expect(full.bench).toHaveLength(BENCH.size);
    expect(full.bench).not.toContain('PG-65'); // no seat free: he drops out
    const room: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    const kept = placeAt(room, { kind: 'starter', slot: 0 }, outsider.id);
    expect(kept.bench).toEqual([...room.bench, 'PG-65']);
    // Into a seat: the seat's man drops out.
    const seat = placeAt(l, { kind: 'bench', index: 1 }, outsider.id);
    expect(seat.bench[1]).toBe(outsider.id);
    expect(seat.bench).toHaveLength(BENCH.size);
    expect(seat.bench).not.toContain(l.bench[1]);
  });
  it('a bench man into a slot swaps with the starter; two slots swap; a move into an empty seat', () => {
    const b = l.bench[0]!;
    const up = placeAt(l, { kind: 'starter', slot: 4 }, b);
    expect(up.starters[4]).toBe(b);
    expect(up.bench[0]).toBe('C-65');
    const swapped = swapSpots(l, { kind: 'starter', slot: 1 }, { kind: 'starter', slot: 3 });
    expect(swapped.starters[1]).toBe('PF-65');
    expect(swapped.starters[3]).toBe('SG-65');
    const two: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    const moved = swapSpots(two, { kind: 'starter', slot: 0 }, { kind: 'bench', index: 3 });
    expect(moved.starters[0]).toBeNull();
    expect(moved.bench).toEqual([...two.bench, 'PG-65']);
    expect(spotOf(moved, 'PG-65')).toEqual({ kind: 'bench', index: 2 });
    expect(occupant(moved, { kind: 'starter', slot: 0 })).toBeNull();
  });
  it('tapping a man onto his own spot, or swapping two empty seats, changes nothing', () => {
    expect(placeAt(l, { kind: 'starter', slot: 0 }, 'PG-65')).toBe(l);
    const two: Lineup = { ...l, bench: l.bench.slice(0, 2) };
    expect(swapSpots(two, { kind: 'bench', index: 2 }, { kind: 'bench', index: 3 })).toBe(two);
    expect(swapSpots(l, { kind: 'bench', index: 0 }, { kind: 'bench', index: 0 })).toBe(l);
  });
  it('lineupChanges counts the spots that hold a different man (#614: what AUTO PICK reports)', () => {
    expect(lineupChanges(l, l)).toBe(0);
    expect(lineupChanges(l, { ...l, rotation: 'deep', captain: 'C-65' })).toBe(0);
    expect(lineupChanges(l, swapSpots(l, { kind: 'starter', slot: 1 }, { kind: 'starter', slot: 3 }))).toBe(2);
    expect(lineupChanges(l, placeAt(l, { kind: 'starter', slot: 4 }, l.bench[0]!))).toBe(2);
    // An empty slot, and a bench one man short: each is a spot that changed.
    expect(lineupChanges(l, { ...l, starters: l.starters.map((id, i) => (i === 0 ? null : id)) })).toBe(1);
    expect(lineupChanges({ ...l, bench: l.bench.slice(0, 4) }, l)).toBe(1);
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
    // A centre at shooting guard, the shooting guard on the bench.
    const l0 = autoPick(s, 'deep');
    const l = placeAt(l0, { kind: 'starter', slot: 1 }, 'C-55');
    const sel = resolveLineup(l, s);
    const sheet = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], sel);
    expect(sheet.roster!.map((r) => r.id)).toEqual(l.starters);
    expect(sheet.roster!.map((r) => r.position)).toEqual([...LINEUP_SLOTS]);
    const prop = s.find((p) => p.id === 'C-55')!;
    expect(sheet.roster![1]!.stats).toEqual(statsAt(prop, 'SG'));
    expect(sheet.roster![1]!.stats!.handling).toBeLessThan(prop.stats.handling);
    expect(sheet.roster![0]!.stats).toEqual(s.find((p) => p.id === 'PG-65')!.stats);
    expect(sheet.bench!.map((b) => b.id)).toEqual(l.bench);
    expect(sheet.rotation).toBe('deep');
    // Without a selection the sheet is the top five by overall, no fit applied, no rotation.
    const plain = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee']);
    expect(plain.rotation).toBeUndefined();
    expect(plain.roster!.map((r) => overallRating({ stats: r.stats!, position: r.position }))).toEqual([...s].sort((a, b) => overallRating(b) - overallRating(a)).slice(0, 5).map(overallRating));
  });
  it('the match puts the picked man in his slot, and the same lineup and seed give the same match', () => {
    const s = squad();
    const l = placeAt(autoPick(s), { kind: 'starter', slot: 1 }, 'C-55');
    const sheet = teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], resolveLineup(l, s));
    const other = teamSheetFromSquad(squad(62, 52), 'them', 'Them', ['#222', '#ddd']);
    const who = hoopsSides(sheet, other).men.filter((m) => m.side === 'home' && m.starter).map((m) => m.entry?.id);
    expect(who).toEqual(l.starters);
    expect(who[1]).toBe('C-55');
    const a = runMatch(sheet, other, { seed: 9 });
    const b = runMatch(teamSheetFromSquad(s, 'me', 'Me', ['#111', '#eee'], resolveLineup(l, s)), other, { seed: 9 });
    expect(b).toEqual(a);
  }, 120_000);
});

describe('the set plays (#123)', () => {
  it('a club starts with three, and the coach swaps them, three at most', () => {
    const men = squad(), l = autoPick(men);
    expect(playBook(l)).toEqual(STARTER_PLAYS);
    expect(togglePlay(l, 'stagger')).toBe(l);
    const two = togglePlay(l, 'feed');
    expect(playBook(two)).toEqual(['highscreen', 'backdoor']);
    const book = togglePlay(two, 'stagger');
    expect(playBook(book)).toEqual(['highscreen', 'backdoor', 'stagger']);
    expect(autoPickKeepingPlan(men, book).plays).toEqual(book.plays);
    expect(resolveLineup(book, men).plays).toEqual(book.plays);
    // And the match runs them.
    const sheet = teamSheetFromSquad(men, 'me', 'Me', ['#111', '#eee'], resolveLineup(book, men));
    expect(hoopsSides(sheet, sheet).home.plays).toEqual(book.plays);
    const none = book.plays!.reduce((x, id) => togglePlay(x, id), book);
    expect(playBook(none)).toEqual([]);
    expect(resolveLineup(none, men).plays).toEqual([]);
  });
});

describe('a new signing (#416)', () => {
  const SR = LINEUP_SLOTS.indexOf('PF');
  const sq = squad();
  const picked = (): Lineup => ({ ...autoPick(sq), captain: 'PF-65' });
  const recruit = (position: Position, rating: number, id = `new-${position}`): Player =>
    ({ ...sq.find((p) => p.position === position)!, id, injuredWeeks: 0, stats: { speed: rating, strength: rating, stamina: rating, handling: rating, shooting: rating, hoopsIQ: rating } });

  it('a man who out-rates the starter in his own slot goes straight in; the starter goes to the bench', () => {
    const l = picked();
    expect(l.starters[SR]).toBe('PF-65');
    expect(l.bench).toHaveLength(BENCH.size);
    const signed = recruit('PF', 70);
    const r = placeSigning(l, [...sq, signed], signed);
    expect(r).toMatchObject({ where: 'five', slot: SR, displaced: 'PF-65' });
    expect(r.lineup.starters[SR]).toBe(signed.id);
    expect(r.lineup.starters.filter((_, i) => i !== SR)).toEqual(l.starters.filter((_, i) => i !== SR));
    // A full bench: he takes the weakest man's seat, in its place in the order.
    expect(r.lineup.bench).toHaveLength(BENCH.size);
    expect(r.lineup.bench).toContain('PF-65');
    const gone = l.bench.filter((id) => !r.lineup.bench.includes(id));
    expect(gone).toHaveLength(1);
    expect(Math.min(...l.bench.map((id) => overallRating(sq.find((p) => p.id === id)!)))).toBe(overallRating(sq.find((p) => p.id === gone[0])!));
    // The captain stays picked (as after Auto pick); on the bench he hands over to the default.
    expect(r.lineup.captain).toBe('PF-65');
    expect(r.lineup.rotation).toBe(l.rotation);
    expect(r.lineup.tactics).toEqual(l.tactics);
    expect(signingNote(r)).toBe('goes straight into the five at power forward');
    // The side that runs out has him.
    expect(resolveLineup(r.lineup, [...sq, signed]).starters[SR]!.id).toBe(signed.id);
  });

  it('with a free seat the starter he replaces takes it', () => {
    const l = { ...picked(), bench: picked().bench.slice(0, 2) };
    const signed = recruit('PF', 70);
    const r = placeSigning(l, [...sq, signed], signed);
    expect(r.lineup.bench).toEqual([...l.bench, 'PF-65']);
  });

  it('an open slot is his, even when he is no better than the bench', () => {
    const l = picked();
    const open = { ...l, starters: l.starters.map((id, i) => (i === SR ? null : id)) };
    const r = placeSigning(open, [...sq, recruit('PF', 50)], recruit('PF', 50));
    expect(r.where).toBe('five');
    expect(r.displaced).toBeUndefined();
    expect(r.lineup.bench).toEqual(open.bench);
  });

  it('no better than the starter: the bench, taking the weakest seat only when he out-rates its man', () => {
    const l = picked();
    const handy = recruit('PF', 62);
    const r = placeSigning(l, [...sq, handy], handy);
    expect(r.where).toBe('bench');
    expect(r.lineup.starters).toEqual(l.starters);
    expect(r.lineup.bench).toContain(handy.id);
    expect(signingNote(r)).toBe('starts on the bench');
    const free = { ...l, bench: l.bench.slice(0, 4) };
    const poor = recruit('PF', 40);
    expect(placeSigning(free, [...sq, poor], poor).lineup.bench).toEqual([...free.bench, poor.id]);
    const out = placeSigning(l, [...sq, poor], poor);
    expect(out.where).toBe('out');
    expect(out.lineup).toBe(l);
    expect(signingNote(out)).toContain('outside the ten');
  });

  it('an injured signing, or one already picked, changes nothing', () => {
    const l = picked();
    const hurt = { ...recruit('PF', 80), injuredWeeks: 3 };
    expect(placeSigning(l, [...sq, hurt], hurt)).toEqual({ lineup: l, where: 'out' });
    expect(placeSigning(l, sq, sq.find((p) => p.id === 'PF-65')!).lineup).toBe(l);
  });
});

describe('the rotation board (basketball #95)', () => {
  const board = (l: Lineup, men: readonly Player[], away?: ReadonlySet<string>) => {
    const today = resolveLineup(l, men, away);
    return { today, five: today.starters.map((p) => p?.id), cover: coverSeats(today.bench, l.backups).map((p) => p?.id) };
  };

  it('seats the coach\'s pairs first, ignores men who are not on the bench, and fills the rest by fit', () => {
    const bench = [{ id: 'c', position: 'C' }, { id: 'pg', position: 'PG' }, { id: 'sf', position: 'SF' }] as const;
    expect(coverSeats(bench).map((b) => b?.id)).toEqual(['pg', undefined, 'sf', undefined, 'c']);
    expect(coverSeats(bench, ['c', null, 'gone', null, null]).map((b) => b?.id)).toEqual(['c', 'pg', 'sf', undefined, undefined]);
    expect(coverSeats(bench, ['c', 'c', null, null, null]).filter((b) => b?.id === 'c')).toHaveLength(1);
  });

  it('swaps any two of the ten and leaves the other eight alone', () => {
    const men = squad(), l = { ...autoPick(men), minutes: [390, 360, 330, 300, 270] };
    const before = board(l, men);
    const places = [...['starter', 'backup'] as const].flatMap((role) => LINEUP_SLOTS.map((_, slot) => ({ role, slot })));
    for (const a of places) for (const b of places) {
      const next = swapOnBoard(l, before.today, a, b);
      if (a === b) { expect(next).toBe(l); continue; }
      const after = board(next, men);
      const flat = (x: typeof before) => [...x.five, ...x.cover];
      const want = flat(before), i = places.indexOf(a), j = places.indexOf(b);
      [want[i], want[j]] = [want[j], want[i]];
      expect(flat(after)).toEqual(want);
      expect(next.minutes).toEqual(l.minutes);
    }
  });

  it('will not move a man who is only filling in, and keeps an absent backup\'s place', () => {
    const men = squad(), l = autoPick(men), whole = board(l, men);
    const away = new Set([l.starters[0]!]);
    expect(swapOnBoard(l, board(l, men, away).today, { role: 'starter', slot: 0 }, { role: 'starter', slot: 1 }, away)).toBe(l);
    const set = swapOnBoard(l, whole.today, { role: 'backup', slot: 0 }, { role: 'backup', slot: 4 });
    const out = new Set([set.backups![0]!]);
    const again = swapOnBoard(set, board(set, men, out).today, { role: 'backup', slot: 1 }, { role: 'backup', slot: 2 }, out);
    expect(again.backups![0]).toBe(set.backups![0]);
    expect(board(again, men).cover[0]).toBe(set.backups![0]);
  });

  it('who guards whom is for one opponent, goes when every man has his own again, and lives through Auto pick', () => {
    const men = squad(), l = autoPick(men), m = { guards: [2, 1, 0, 3, 4] };
    const set = setMatchUps(l, 'a', m);
    expect(matchUpsFor(set, 'a')).toEqual(m);
    expect(matchUpsFor(set, 'b')).toBeUndefined();
    expect(matchUpsFor(autoPickKeepingPlan(men, set), 'a')).toEqual(m);
    expect(setMatchUps(set, 'a', { guards: [0, 1, 2, 3, 4] })).not.toHaveProperty('matchUps');
    expect(setMatchUps(l, 'a', { guards: [0, 1, 2, 3, 4] })).toBe(l);
  });

  it('a preset clears the coach\'s minutes; Auto pick and a repair keep them', () => {
    const men = squad(), minutes = [390, 360, 330, 300, 270], l = { ...autoPick(men), minutes };
    expect(setRotation(l, 'deep')).not.toHaveProperty('minutes');
    expect(autoPickKeepingPlan(men, l).minutes).toEqual(minutes);
    const left = resolveLineup(l, men.filter((p) => p.id !== l.starters[2]));
    expect(left.changed).toBe(true);
    expect(left.lineup.minutes).toEqual(minutes);
    expect(left.minutes).toEqual(minutes);
  });

  it('the match seats the bench as the board shows it', () => {
    const men = squad(), l = autoPick(men);
    const next = swapOnBoard(l, board(l, men).today, { role: 'backup', slot: 0 }, { role: 'backup', slot: 4 });
    const { today, five, cover } = board(next, men);
    const sheet = teamSheetFromSquad(men, 'a', 'A', ['#111111', '#eeeeee'], today);
    const sides = hoopsSides(sheet, teamSheetFromSquad(squad(), 'b', 'B', ['#222222', '#dddddd']));
    expect(sides.men.slice(0, 10).map((m) => m.entry?.id)).toEqual([...five, ...cover]);
    expect(cover[0]).toBe('C-55');
  });
});
