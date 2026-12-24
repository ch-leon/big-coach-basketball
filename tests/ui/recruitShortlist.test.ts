import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, type GameState, type Player, type Position } from '../../src/core/state';
import { SQUAD_CAP } from '../../src/config';
import { signingFee } from '../../src/systems/freeagency';
import { autoPick, LINEUP_SLOTS, placeSigning } from '../../src/systems/lineup';
import { fitBarText, recruitAffordable, recruitFit, recruitPools } from '../../src/ui/recruitShortlist';

function player(id: string, position: Position, rating = 60, wage = 100): Player {
  return { ...getState().squad[0]!, id, name: `Joe ${id}`, position, age: 25, wage, junior: false,
    injuredWeeks: 0, suspendedWeeks: 0, traits: [], ceilings: {},
    deal: { salary: 1_000, startSeason: 1, endSeason: 1 },
    stats: { speed: rating, strength: rating, stamina: rating, handling: rating, shooting: rating, hoopsIQ: rating } };
}
/** A squad of one 50-rated man per starting slot, the agents discovered, and plenty in the bank. */
function state(agents: Player[]): GameState {
  const squad = LINEUP_SLOTS.map((pos, i) => player(`s${i}`, pos, 50));
  return { ...getState(), squad, lineup: autoPick(squad), freeAgents: agents, money: 1_000_000,
    playerPopulation: { ...getState().playerPopulation, shortlistIds: agents.map((p) => p.id) } };
}
beforeEach(() => { createNewGame('Test Club', 1); });

describe('recruitFit: the card fit line', () => {
  it('starts: names the starter he beats by surname, with the gain and the short position', () => {
    const s = state([]);
    const fit = recruitFit(s, player('c', 'SF', 57));
    expect(fit).toMatchObject({ kind: 'starts', gain: 7, slot: 'SF', his: 57, theirs: 50 });
    expect(fit.over!.id).toBe('s3');
    expect(fit.text).toBe('Starts: +7 on s3 at CE');
    expect(fitBarText(fit)).toBe('Starts ahead of s3: 57 vs 50 at centre');
  });

  it('starts: of two winger slots he is set against the weaker winger', () => {
    const s = state([]);
    s.squad.find((p) => p.id === 's1')!.stats = player('x', 'SG', 45).stats;
    expect(recruitFit(s, player('w', 'SG', 48))).toMatchObject({ kind: 'starts', gain: 3, over: expect.objectContaining({ id: 's1' }) });
  });

  it('starts: a lock plays his best related slot, at its fit', () => {
    const fit = recruitFit(state([]), player('l', 'PF', 70));
    expect(fit.kind).toBe('starts');
    expect(fit.his).toBe(Math.round(70 * 0.92));
  });

  it('a tie is no gain: he would not start', () => {
    const s = state([]);
    const fit = recruitFit(s, player('c', 'SF', 50));
    expect(fit.gain).toBe(0);
    expect(fit.kind).not.toBe('starts');
  });

  it('grows: 23 and under with a star to grow, and would not start', () => {
    const young = { ...player('y', 'SF', 40), age: 19, ceilings: player('z', 'SF', 80).stats };
    const fit = recruitFit(state([]), young);
    expect(fit.kind).toBe('grows');
    expect(fit.text).toMatch(/^Grows to ★+½? · depth now$/);
    expect(fitBarText(fit)).toBe(fit.text);
    // Starting beats growing.
    expect(recruitFit(state([]), { ...young, stats: player('q', 'SF', 60).stats }).kind).toBe('starts');
  });

  it('depth: ranks ahead of someone at his position, counting the squad', () => {
    const s = state([]);
    s.squad.push(player('p2', 'C', 48), player('p3', 'C', 44), player('p4', 'C', 40));
    expect(recruitFit(s, player('n', 'C', 42)).text).toBe('Depth: 4th prop');
    // Rated the same as a squad man: the squad man stays ahead.
    expect(recruitFit(s, player('n', 'C', 44)).text).toBe('Depth: 4th prop');
  });

  it("wouldn't start: last at his position adds nothing there", () => {
    const s = state([]);
    const fit = recruitFit(s, player('w', 'SG', 30));
    expect(fit.kind).toBe('bench');
    expect(fit.text).toBe("Wouldn't start: 3rd winger");
  });

  it('a position nobody in the squad plays is depth, not nothing', () => {
    expect(recruitFit(state([]), player('l', 'PF', 20)).text).toBe('Depth: 1st lock');
  });
});

describe('recruitPools: Upgrades, Can sign and All', () => {
  it.each(['injuredWeeks', 'suspendedWeeks'] as const)('keeps an unavailable higher-rated centre discoverable without promising a start (%s)', (absence) => {
    const unavailable = { ...player('unavailable', 'SF', 80), [absence]: 2 };
    const fit = player('fit', 'SF', 65);
    const s = state([unavailable, fit]);

    expect(placeSigning(s.lineup, [...s.squad, unavailable], unavailable).where).toBe('out');
    const pools = recruitPools(s);
    expect(pools.pickId).toBe(fit.id);
    expect(pools.all.map((p) => p.id)).toContain(unavailable.id);
    expect(pools.canSign.map((p) => p.id)).toContain(unavailable.id);
    expect(pools.upgrades.map((p) => p.id)).not.toContain(unavailable.id);
    const advice = pools.fits.get(unavailable.id)!;
    expect(advice.kind).not.toBe('starts');
    expect(fitBarText(advice)).toContain(absence === 'injuredWeeks' ? 'Injured' : 'Suspended');
  });

  it('shows an away prospect without recommending him when nobody can start', () => {
    const away = player('away', 'SF', 85);
    const s = state([away]);
    s.clubLoop.missions.out = { missionId: 'roundabout', playerId: away.id, playerName: away.name,
      season: s.season, leftAt: s.week, weeksToGo: 1, ask: null, smartsPaid: 0 };
    const pools = recruitPools(s);
    expect(pools.pickId).toBeNull();
    expect(pools.upgrades).toEqual([]);
    expect(pools.fits.get(away.id)?.text).toContain('Away');
  });

  it('does not offer a start when a missing incumbent only opens a bench seat', () => {
    const p = player('bench', 'SF', 55);
    const s = state([p]);
    s.squad[3] = { ...player('s3', 'SF', 75), injuredWeeks: 2 };
    expect(placeSigning(s.lineup, [...s.squad, p], p).where).toBe('bench');
    expect(recruitPools(s).pickId).toBeNull();
  });

  it('names the actual winger displaced when the other winger is unavailable', () => {
    const p = player('wing', 'SG', 65);
    const s = state([p]);
    s.squad[1] = { ...player('s1', 'SG', 85), injuredWeeks: 1 };
    const pick = placeSigning(s.lineup, [...s.squad, p], p);
    expect(pick.displaced).toBe('s2');
    expect(recruitFit(s, p)).toMatchObject({ kind: 'starts', gain: 15, over: { id: pick.displaced } });
  });

  it.each([65, 80])('keeps the original gain tie with a %i centre while showing the actual displaced winger', rating => {
    const winger = player('a-wing', 'SG', 65);
    const centre = player('b-centre', 'SF', rating);
    const s = state([centre, winger]);
    s.squad[3] = player('s3', 'SF', rating - 30);
    if (rating === 65) expect(signingFee(s, centre)).toBe(signingFee(s, winger));
    s.squad[1] = { ...player('s1', 'SG', 85), injuredWeeks: 1 };
    const cover = player('bench-prop', 'C', 44);
    s.squad.push(cover);
    s.lineup.starters = LINEUP_SLOTS.map((_, i) => `s${i}`);
    s.lineup.bench = [cover.id];

    const pools = recruitPools(s);
    expect(placeSigning(s.lineup, [...s.squad, winger], winger).where).toBe('nine');
    expect(placeSigning(s.lineup, [...s.squad, centre], centre).where).toBe('nine');
    expect(pools.fits.get(winger.id)).toMatchObject({ kind: 'starts', gain: 15, over: { id: 's2' } });
    expect(pools.fits.get(winger.id)?.rankingGain).toBe(30);
    expect(pools.fits.get(centre.id)).toMatchObject({ kind: 'starts', gain: 30, rankingGain: 30 });
    expect(pools.pickId).toBe(winger.id);
  });

  it('can still recommend filling a genuinely empty position', () => {
    const p = player('open', 'SF', 65);
    const s = state([p]);
    s.squad = s.squad.filter(m => m.id !== 's3');
    expect(recruitPools(s).pickId).toBe(p.id);
    expect(recruitFit(s, p).text).toBe('Starts: fills CE');
  });

  it('Upgrades are the affordable men who would start, biggest gain first; Can sign is everyone affordable', () => {
    const s = state([player('c', 'SF', 57), player('h', 'PG', 62), player('w', 'SG', 30),
      player('dear', 'C', 90, 100_000)]);
    s.money = signingFee(s, s.freeAgents[1]!) + 1;
    const pools = recruitPools(s);
    expect(pools.upgrades.map((p) => p.id)).toEqual(['h', 'c']);
    expect(pools.canSign.map((p) => p.id)).toEqual(['h', 'c', 'w']);
    expect(pools.all.map((p) => p.id)).toEqual(['dear', 'h', 'c', 'w']);
    expect(pools.pickId).toBe('h');
    expect(pools.fits.get('w')!.kind).toBe('bench');
  });

  it('the Coach\'s pick is the biggest affordable gain, then the cheaper fee, then the lower id; none when nobody would start', () => {
    const s = state([player('z', 'PG', 60), player('b', 'PG', 60), player('a', 'PG', 60), player('old', 'PG', 60)]);
    s.freeAgents.find((p) => p.id === 'old')!.age = 33;
    expect(signingFee(s, s.freeAgents[3]!)).toBeLessThan(signingFee(s, s.freeAgents[0]!));
    expect(recruitPools(s).pickId).toBe('old');
    s.freeAgents[3]!.age = 25;
    expect(recruitPools(s).pickId).toBe('a');
    expect(recruitPools({ ...s, freeAgents: [player('slow', 'PG', 30)], playerPopulation: { ...s.playerPopulation, shortlistIds: ['slow'] } }).pickId).toBeNull();
  });

  it.each(['easy', 'normal', 'hard'] as const)('affordability is the signing fee itself on %s', (difficulty) => {
    const s = state(Array.from({ length: 5 }, (_, i) => player(`a${i}`, 'PG', 60, 1000)));
    s.settings = { ...s.settings, difficulty };
    const p = s.freeAgents[0]!;
    s.money = signingFee(s, p);
    expect(recruitAffordable(s, p)).toBe(true);
    expect(recruitPools(s).canSign.map((x) => x.id)).toContain(p.id);
    s.money -= 1;
    expect(recruitAffordable(s, p)).toBe(false);
    expect(recruitPools(s).canSign.map((x) => x.id)).not.toContain(p.id);
  });

  it('a full squad or an empty bank can sign no one, and All still lists the pool', () => {
    const s = state(Array.from({ length: 5 }, (_, i) => player(`a${i}`, 'PG', 80)));
    s.squad = Array.from({ length: SQUAD_CAP }, (_, i) => player(`s${i}`, 'PG'));
    expect(recruitPools(s)).toMatchObject({ upgrades: [], canSign: [], pickId: null });
    expect(recruitPools(s).all).toHaveLength(5);
    s.squad = LINEUP_SLOTS.map((pos, i) => player(`s${i}`, pos, 50));
    s.money = 0;
    expect(recruitPools(s)).toMatchObject({ upgrades: [], canSign: [], pickId: null });
  });

  it('is deterministic and never mutates the state or its arrays', () => {
    const s = getState();
    const before = structuredClone(s);
    const first = recruitPools(s);
    expect(recruitPools(s)).toEqual(first);
    expect(s).toEqual(before);
  });
});

it('lists only scouted people, while pinning the coach’s unsigned alumni and juniors', () => {
  const s = getState();
  const [scouted, junior, alumni] = s.freeAgents;
  s.playerPopulation.shortlistIds = [scouted!.id];
  s.freeAgents[1] = { ...junior!, junior: true };
  s.freeAgents[2] = { ...alumni!, departed: true };
  expect(new Set(recruitPools(s).all.map((p) => p.id))).toEqual(new Set([scouted!.id, junior!.id, alumni!.id]));
});
