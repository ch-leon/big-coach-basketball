// The scouts' rules (#993), pure: who can send them, the price, the new faces by
// Scout Office level, the rebuilt shortlist and the scouts' own dice.
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, newCardWeek, openGear, openMissions, openOutreach, openSponsors, openSupporters, type GameState, type PlacedFacility, type Player } from '../../src/core/state';
import { generateFreeAgent } from '../../src/data/player';
import { makeRng } from '../../src/utils/rng';
import { poolTarget } from '../../src/systems/freeagency';
import { discoveredFreeAgents, MARKET_SHORTLIST_SIZE } from '../../src/systems/playerCareer';
import { applyRefresh, previewRefresh, refreshPrice, refreshSeed, type RefreshPreview } from '../../src/systems/recruitRefresh';

const office = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'scout-office', defId: 'scoutOffice', level, x: 0, y: 0 });

/** A League career with Card Week off, a Scout Office at `level` and `smarts` banked. */
function league(level: 0 | 1 | 2 | 3 = 1, smarts = 40, extra: Partial<GameState> = {}): GameState {
  const s = createNewGame('Scouts FC', 993);
  return { ...s, facilities: level ? [office(level)] : [],
    competitions: { leagueCareer: { phase: 'active', scheduleSeed: 4242 } } as unknown as NonNullable<GameState['competitions']>,
    clubLoop: { electrolytes: 0, smarts, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 4 },
      missions: openMissions(), recruitRefresh: { season: 1, used: 0 }, gear: openGear(1), sponsors: openSponsors(), camp: { season: 1, used: 0, startedAt: null },
      supporters: openSupporters(), outreach: openOutreach() }, ...extra };
}

function preview(s: GameState): RefreshPreview {
  const r = previewRefresh(s);
  if (!r.ok) throw new Error(r.message);
  return r.preview;
}

/** Every id the career has ever held: squads, the pool and the retired. */
const careerIds = (s: GameState): Set<string> => new Set([...s.squad, ...s.freeAgents, ...s.league.clubs.flatMap(c => c.squad ?? []),
  ...s.playerPopulation.retired].map(p => p.id));

beforeEach(() => { createNewGame('Scouts', 993); });

describe('the new faces (#993)', () => {
  it.each([[1, 4], [2, 6], [3, 8]] as const)('a level-%i Scout Office takes 40 Electrolytes and lists %i players new to the career', (level, faces) => {
    const s = league(level, 40);
    const after = applyRefresh(s, preview(s));
    const before = careerIds(s);
    const fresh = after.freeAgents.filter(p => !before.has(p.id));
    expect(fresh).toHaveLength(faces);
    expect(after.clubLoop.smarts).toBe(0);
    expect(after.clubLoop.recruitRefresh).toEqual({ season: 1, used: 1 });
    const list = after.playerPopulation.shortlistIds;
    expect(list.slice(0, faces)).toEqual(fresh.map(p => p.id));
    expect(list).toHaveLength(Math.min(MARKET_SHORTLIST_SIZE, s.freeAgents.length + faces));
    expect(new Set(list).size).toBe(list.length);
    // The rest come from players already in the pool, and every listed player shows on the Recruit list.
    expect(list.slice(faces).every(id => s.freeAgents.some(p => p.id === id))).toBe(true);
    expect(list.every(id => discoveredFreeAgents(after).some(p => p.id === id))).toBe(true);
    expect(after.playerPopulation.nextPlayerOrdinal).toBeGreaterThan(s.playerPopulation.nextPlayerOrdinal);
  });

  it('makes them at the yearly quality rule: generateFreeAgent around poolTarget, on the scouts\' stream', () => {
    const s = league(2, 40, { reputation: 70 });
    const rng = makeRng(refreshSeed(s, 0));
    const expected = Array.from({ length: 6 }, () => generateFreeAgent(rng, poolTarget(s)));
    expect(preview(s).players.map(p => p.stats)).toEqual(expected.map(p => p.stats));
  });

  it('keeps juniors, released players and old boys listed', () => {
    const base = league(1, 40);
    const [a, b, c] = base.freeAgents as [Player, Player, Player];
    const s: GameState = { ...base, freeAgents: [
      { ...a, junior: true },
      { ...b, departed: true },
      { ...c, clubHistory: { academyDiscountUsed: true, spells: [{ clubId: base.clubId, start: { season: 1, week: 1 }, arrival: 'signing', end: { season: 1, week: 1 }, departure: 'release' }] } },
      ...base.freeAgents.slice(3),
    ] };
    const pinnedIds = [a.id, b.id, c.id];
    const after = applyRefresh(s, preview(s));
    expect(pinnedIds.every(id => discoveredFreeAgents(after).some(p => p.id === id))).toBe(true);
    // Pinned players don't take a place among the twelve.
    expect(after.playerPopulation.shortlistIds.some(id => pinnedIds.includes(id))).toBe(false);
  });
});

describe('the price (#993)', () => {
  it('costs 40, then 80, then 120 in a season, and 40 again in the next', () => {
    let s = league(1, 1000);
    const paid: number[] = [];
    for (let i = 0; i < 3; i++) {
      const p = preview(s);
      paid.push(s.clubLoop.smarts - p.smartsAfter);
      s = applyRefresh(s, p);
    }
    expect(paid).toEqual([40, 80, 120]);
    expect(s.clubLoop).toMatchObject({ smarts: 760, recruitRefresh: { season: 1, used: 3 } });
    // The season rolls over: the old count is none used.
    const next = { ...s, season: 2 };
    expect(refreshPrice(next)).toBe(40);
    const p = preview(next);
    expect(p).toMatchObject({ season: 2, used: 0, price: 40, smartsAfter: 720 });
    expect(applyRefresh(next, p).clubLoop.recruitRefresh).toEqual({ season: 2, used: 1 });
  });
});

describe('refusals (#993)', () => {
  it.each([
    ['no Scout Office', league(0, 40), 'locked'],
    ['too little Electrolytes', league(1, 39), 'funds'],
    ['too little Electrolytes for the second', league(1, 79, { clubLoop: { ...league().clubLoop, smarts: 79, recruitRefresh: { season: 1, used: 1 } } }), 'funds'],
    ['a Card Week career', league(3, 400, { cardWeek: newCardWeek(5) }), 'off'],
    ['a Classic career', { ...createNewGame('Classic', 5), facilities: [office(1)] } as GameState, 'off'],
  ] as const)('refuses with %s', (_label, s: GameState, reason) => {
    expect(previewRefresh(s)).toMatchObject({ ok: false, reason });
  });
});

describe('the scouts\' dice (#993)', () => {
  it('the same career gets the same players; the next refresh gets different ones', () => {
    const s = league(3, 400);
    const a = preview(s);
    expect(preview(structuredClone(s))).toEqual(a);
    const second = preview(applyRefresh(s, a));
    expect(second.players.map(p => p.stats)).not.toEqual(a.players.map(p => p.stats));
  });

  it('two careers that differ only in their schedule seed get different new faces; each gets its own twice', () => {
    const career = (scheduleSeed: number): GameState => {
      const s = league(3, 400);
      return { ...s, competitions: { ...s.competitions!, leagueCareer: { ...s.competitions!.leagueCareer!, scheduleSeed } } };
    };
    const a = preview(career(1));
    const b = preview(career(2));
    expect(b.players.map(p => p.stats)).not.toEqual(a.players.map(p => p.stats));
    expect(b.players.map(p => p.name)).not.toEqual(a.players.map(p => p.name));
    expect(preview(career(1))).toEqual(a);
    expect(preview(career(2))).toEqual(b);
  });

  it('never reads or moves the shared dice', () => {
    const s = league(3, 400);
    const p = preview(s);
    expect(preview({ ...s, rngSeed: s.rngSeed + 12345 })).toEqual(p);
    expect(applyRefresh(s, p).rngSeed).toBe(s.rngSeed);
  });
});
