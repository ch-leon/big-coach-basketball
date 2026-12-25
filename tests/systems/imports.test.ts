// The limit of two imports (docs/specs/basketball-recruiting.md §2): every way into a squad respects it,
// an import costs 15% more for one season at a time, and the Scout Office says how many are listed.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { exportSave, importSave } from '../../src/core/save';
import { getState, loadState, type GameState, type Player } from '../../src/core/state';
import { importsIn, IMPORT_AGES, IMPORT_POOL, IMPORT_SPOTS, importHeights } from '../../src/data/imports';
import { overallRating, POSITIONS } from '../../src/data/player';
import { heightBand } from '../../src/match/hoops/sheets';
import { renewalAsk, salaryDemand } from '../../src/systems/cap';
import { resolveEvent, rivalStar, signRivalPlayer } from '../../src/systems/events';
import { prepareSigning, signingFee, signPlayer } from '../../src/systems/freeagency';
import { discoveredFreeAgents, importTarget } from '../../src/systems/playerCareer';
import { applyPlayerSale, quotePlayerSale, transferBetweenClubs } from '../../src/systems/playerTransfers';
import { makeRoom, rivalSigningTick, rolloverRivalPopulationChecked, rolloverRivals } from '../../src/systems/rivals';
import { commitUndo, signWithUndo, undoNow } from '../../src/systems/undo';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { makeRng } from '../../src/utils/rng';
import { leagueSlotState } from '../helpers/leagueSlot';
import { careerFixture } from '../helpers/playerCareer';

let opening: GameState;
beforeAll(async () => { opening = await leagueSlotState(); });
beforeEach(() => { bus.clear(); commitUndo(); });

const mark = (squad: Player[] | undefined, n: number): void => squad!.forEach((p, i) => { if (i < n) p.import = true; else delete p.import; });
/** The opening career with money and cap for anyone, the coach holding `n` imports. */
function rich(n: number): GameState {
  const s = structuredClone(opening);
  s.money = 5_000_000;
  s.capAccount = structuredClone(s.capAccount);
  s.squad = s.squad.slice(0, 9).map(p => ({ ...p, deal: { ...p.deal!, salary: 1000 } }));
  mark(s.squad, n);
  return s;
}
const local = ({ import: _, ...p }: Player): Player => p;
const listedImport = (s: GameState): Player => discoveredFreeAgents(s).find(p => p.import)!;

describe('every way into a squad', () => {
  it('a signing: allowed at one of two, refused at two of two with both names', () => {
    const one = rich(1);
    const signed = prepareSigning(one, listedImport(one).id);
    expect(signed.ok && importsIn(signed.next.squad)).toHaveLength(2);
    const two = rich(2);
    const before = structuredClone(two);
    const refused = prepareSigning(two, listedImport(two).id);
    expect(refused).toMatchObject({ ok: false, reason: 'import-spots' });
    for (const p of importsIn(two.squad)) expect(!refused.ok && refused.message).toContain(p.name);
    expect(two).toEqual(before);
    expect(prepareSigning(two, discoveredFreeAgents(two).find(p => !p.import)!.id).ok).toBe(true);
  });

  it('Undo gives the spot back', () => {
    loadState(rich(1));
    const him = listedImport(getState());
    expect(signWithUndo(him.id).ok).toBe(true);
    expect(importsIn(getState().squad)).toHaveLength(2);
    expect(signPlayer(getState(), discoveredFreeAgents(getState()).find(p => p.import)!.id)).toMatchObject({ ok: false, reason: 'import-spots' });
    expect(undoNow()).toBe(true);
    expect(importsIn(getState().squad)).toHaveLength(1);
    expect(getState().freeAgents.find(p => p.id === him.id)?.import).toBe(true);
  });

  it('a transfer in, and the unsettled star who comes by one', () => {
    for (const held of [1, 2]) {
      const s = rich(held);
      s.squad = s.squad.map(p => ({ ...p, stats: { speed: 30, strength: 30, stamina: 30, handling: 30, shooting: 30, hoopsIQ: 30 } }));
      const seller = s.league.clubs.find(c => c.id !== s.clubId && (c.squad?.length ?? 0) > 10)!;
      const star = [...seller.squad!].filter(p => p.injuredWeeks <= 0).sort((a, b) => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id))[0]!;
      star.import = true;
      const fee = signingFee(s, star);
      const moved = transferBetweenClubs(s, seller.id, s.clubId, star.id, fee);
      const byCard = signRivalPlayer(s, seller.id, star.id, fee);
      if (held === 1) {
        expect(moved.ok).toBe(true);
        expect(typeof byCard === 'string' ? byCard : importsIn(byCard.squad).length).toBe(2);
        expect(rivalStar(s, seller)?.player.id).toBe(star.id);
      } else {
        expect(moved).toMatchObject({ ok: false, reason: 'import-spots' });
        expect(byCard).toMatch(/^Both import spots are taken/);
        expect(rivalStar(s, seller)).toBeUndefined();
        // An offer drawn while there was a spot, answered once it has gone.
        s.eventDeck.pending = [{ id: 'rivalUnsettled-s1w1', cardId: 'rivalUnsettled', season: 1, week: 1, expiresAt: 9, subjectId: star.id, subjectName: star.name, rivalId: seller.id, fee }];
        expect(resolveEvent(s, 'rivalUnsettled-s1w1', 0, 1)?.state.squad.some(p => p.id === star.id) ?? false).toBe(false);
      }
    }
  });

  it('a sale to a rival: with both its spots taken it swaps out the weaker import, or does not buy', () => {
    const s = structuredClone(careerFixture());
    const p = s.squad[0]!;
    p.import = true;
    p.stats = { speed: 85, strength: 85, stamina: 85, handling: 85, shooting: 85, hoopsIQ: 85 };
    p.deal = { salary: 1000, startSeason: 1, endSeason: 1 };
    for (const c of s.league.clubs) if (c.squad) {
      mark(c.squad, 2); c.cash = 1_000_000;
      c.squad = c.squad.map(x => ({ ...x, deal: { ...x.deal!, salary: 1000 } }));
    }
    const quote = quotePlayerSale(s, p.id);
    if (!quote.ok) throw Error(quote.message);
    const sold = applyPlayerSale(s, quote.offer);
    if (!sold.ok) throw Error(sold.message);
    const squad = sold.state.league.clubs.find(c => c.id === quote.offer.buyerId)!.squad!;
    expect(squad.some(x => x.id === p.id)).toBe(true);
    expect(importsIn(squad)).toHaveLength(2);
    // Two better imports already: nobody has a spot for him.
    for (const c of s.league.clubs) for (const x of c.squad ?? []) if (x.import) x.stats = { speed: 95, strength: 95, stamina: 95, handling: 95, shooting: 95, hoopsIQ: 95 };
    expect(quotePlayerSale(s, p.id).ok).toBe(false);
  });

  it("a rival's own signings, week by week", () => {
    const s = structuredClone(careerFixture());
    for (const c of s.league.clubs) if (c.squad) { c.cash = 1_000_000; c.squad = c.squad.slice(0, 9).map(x => ({ ...x, deal: { ...x.deal!, salary: 1000 } })); mark(c.squad, 1); }
    const pool = s.league.clubs.flatMap((c, k) => (c.squad ? POSITIONS : []).map((position): Player => ({ ...s.freeAgents[0]!, position, id: `pool-${k}-${position}`, import: true, stats: { speed: 62, strength: 62, stamina: 62, handling: 62, shooting: 62, hoopsIQ: 62 } })));
    let clubs = s.league.clubs, agents = pool, signed = 0;
    for (let week = 1; week <= 20; week++) {
      const r = rivalSigningTick(clubs, agents, makeRng(week), { week });
      clubs = r.clubs; agents = r.freeAgents; signed += r.signed.length;
      for (const c of clubs) expect(importsIn(c.squad ?? []).length).toBeLessThanOrEqual(IMPORT_SPOTS);
    }
    expect(signed).toBeGreaterThan(0);
    expect(clubs.some(c => importsIn(c.squad ?? []).length === IMPORT_SPOTS)).toBe(true);
  });

  it('making room never opens a third spot', () => {
    const squad = structuredClone(opening.league.clubs.find(c => (c.squad?.length ?? 0) === 12)!.squad!).slice(0, 10);
    mark(squad, 2);
    const worse: Player = { ...squad[5]!, id: 'worse', import: true, stats: { speed: 5, strength: 5, stamina: 5, handling: 5, shooting: 5, hoopsIQ: 5 } };
    expect(makeRoom(squad, worse)).toBeNull();
    expect(makeRoom(squad, local(worse))?.released).toBeNull();
  });

  it('the season rollover, over several seasons', () => {
    let s = structuredClone(opening);
    for (let season = 2; season <= 5; season++) {
      const next = rolloverRivalPopulationChecked({ ...s, season, rngSeed: season * 97 });
      if (!next.ok) throw Error(next.error);
      s = next.state;
      for (const c of s.league.clubs) expect(importsIn(c.squad ?? []).length).toBeLessThanOrEqual(IMPORT_SPOTS);
      expect(s.freeAgents.filter(p => p.import).length).toBeGreaterThanOrEqual(IMPORT_POOL);
    }
    expect(s.league.clubs.some(c => importsIn(c.squad ?? []).length > 0)).toBe(true);
  }, 30_000);

  it('a rollover that must fill a thin squad leaves imports without a spot in the pool', () => {
    const s = structuredClone(careerFixture());
    const club = s.league.clubs.find(c => c.squad)!;
    club.cash = 1_000_000;
    club.squad = club.squad!.slice(0, 6).map(x => ({ ...x, age: 25, deal: { salary: 1000, startSeason: 1, endSeason: 3 } }));
    mark(club.squad, 2);
    const pool = club.squad.map(({ deal: _, ...p }, i): Player => ({ ...p, id: `pool-${i}`, import: true }));
    const after = rolloverRivals([club], makeRng(3), 'player', 2, pool);
    expect(importsIn(after.clubs[0]!.squad!)).toHaveLength(2);
    expect(after.freeAgents.filter(p => p.id.startsWith('pool-'))).toHaveLength(pool.length);
  });

  it('the opening draw: none for the coach, up to two for each rival, all on one season', async () => {
    const counts = new Set<number>();
    for (const seed of [819, 5, 64]) {
      const s = seed === 819 ? opening : await prepareLeagueCareer({ clubName: 'Openers', seed });
      expect(importsIn(s.squad)).toHaveLength(0);
      for (const c of s.league.clubs) {
        const men = importsIn(c.squad ?? []);
        counts.add(men.length);
        for (const p of men) {
          expect(p.deal).toMatchObject({ startSeason: 1, endSeason: 1 });
          expect(p.age >= IMPORT_AGES[0] && p.age <= IMPORT_AGES[1] && p.heightCm >= importHeights(p.position)[0]).toBe(true);
        }
      }
    }
    expect([...counts].sort()).toEqual([0, 1, 2]);
  }, 60_000);
});

describe('what an import is', () => {
  it('asks 15% more to sign and to renew, for one season', () => {
    const s = rich(0);
    const him = listedImport(s);
    const dearer = Math.round(salaryDemand(local(him)) * 1.15 / 100) * 100;
    expect(salaryDemand(him)).toBe(dearer);
    expect(renewalAsk(him, false)).toMatchObject({ salary: Math.round(renewalAsk(local(him), false).salary * 1.15 / 100) * 100, why: expect.stringContaining('an import, so 15% dearer') });
    const signed = prepareSigning(s, him.id);
    if (!signed.ok) throw Error(signed.message);
    expect(signed.signed.deal).toMatchObject({ salary: dearer, startSeason: 1, endSeason: 1 });
    expect(signed.signed.import).toBe(true);
  });

  it('is of an age, a height and a class worth a spot', () => {
    const men = opening.freeAgents.filter(p => p.import);
    expect(men).toHaveLength(IMPORT_POOL);
    for (const p of men) {
      const [low, high] = heightBand(p.position);
      expect(p.age).toBeGreaterThanOrEqual(IMPORT_AGES[0]);
      expect(p.age).toBeLessThanOrEqual(IMPORT_AGES[1]);
      expect(p.heightCm).toBeGreaterThanOrEqual((low + high) / 2);
      expect(p.heightCm).toBeLessThanOrEqual(high);
    }
    const mean = (ps: Player[]): number => ps.reduce((n, p) => n + overallRating(p), 0) / ps.length;
    expect(mean(men)).toBeGreaterThan(mean(opening.freeAgents.filter(p => !p.import)) + 3);
    expect(Math.abs(mean(men) - importTarget(opening))).toBeLessThan(8);
  });

  it('comes through a save', () => {
    const back = importSave(exportSave(opening));
    expect(back.ok && back.state.freeAgents.filter(p => p.import).map(p => p.id)).toEqual(opening.freeAgents.filter(p => p.import).map(p => p.id));
  });
});

it.each([[0, 1], [1, 2], [2, 3], [3, 4]] as const)('a Scout Office at level %i lists %i, and a better one keeps the men already listed', (level, listed) => {
  const at = (l: number): string[] => discoveredFreeAgents({ ...opening, facilities: l ? [{ id: 'f', defId: 'scoutOffice', level: l as 1 | 2 | 3, x: 0, y: 0 }] : [] }).filter(p => p.import).map(p => p.id);
  expect(at(level)).toHaveLength(listed);
  if (level) expect(at(level)).toEqual(expect.arrayContaining(at(level - 1)));
});
