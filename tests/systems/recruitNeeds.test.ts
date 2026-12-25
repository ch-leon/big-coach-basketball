// Recruit by need (docs/specs/basketball-recruiting.md §4): what the side lacks, and what one signing changes.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame, getState, setState, type GameState, type Player, type PlayerStats } from '../../src/core/state';
import { overallRating } from '../../src/data/player';
import { interiorDefence } from '../../src/match/hoops/sheets';
import { signPlayer } from '../../src/systems/freeagency';
import { autoPick, resolveLineup } from '../../src/systems/lineup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { discoveredFreeAgents } from '../../src/systems/playerCareer';
import { plannedSeconds } from '../../src/systems/promises';
import { NEEDS, effectLines, isLacking, sideNeeds, signingEffect, type NeedId } from '../../src/systems/recruitNeeds';
import { needsText } from '../../src/ui/recruitNeedsView';

let career: GameState;
beforeAll(async () => {
  const s = await prepareLeagueCareer({ clubName: 'Needs Test', seed: 7 });
  const preview = previewLeagueEntry(s, s.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const accepted = acceptLeagueEntry(s, preview.preview);
  if (!accepted.ok) throw new Error(accepted.message);
  career = { ...accepted.state, money: 1e9, lineup: autoPick(accepted.state.squad) };
});
beforeEach(() => { bus.clear(); createNewGame('Needs Test', 1); setState(structuredClone(career)); });

const flat = (n: number): PlayerStats => ({ speed: n, strength: n, stamina: n, handling: n, shooting: n, hoopsIQ: n });
const five = () => resolveLineup(getState().lineup, getState().squad);
/** Every man in the league, yours too, the same but for `change`. */
function level(change: (p: Player, club: number) => Partial<Player> = () => ({})): void {
  const s = getState();
  const like = (club: number) => (p: Player): Player => ({ ...p, stats: flat(50), heightCm: 195, injuredWeeks: 0, suspendedWeeks: 0, ...change(p, club) });
  const squad = s.squad.map(like(0));
  setState({ squad, lineup: autoPick(squad), league: { ...s.league, clubs: s.league.clubs.map((c, i) => ({ ...c, ...(c.squad ? { squad: c.squad.map(like(i + 1)) } : {}) })) } });
}
/** A free agent in the pool, changed. */
function agent(position: Player['position'], change: Partial<Player>): Player {
  const s = getState(), from = s.freeAgents.find((p) => p.position === position && !p.import)!;
  const p: Player = { ...from, injuredWeeks: 0, suspendedWeeks: 0, junior: false, ...change };
  setState({ freeAgents: s.freeAgents.map((a) => (a.id === p.id ? p : a)), playerPopulation: { ...s.playerPopulation, shortlistIds: s.freeAgents.map((a) => a.id) } });
  return p;
}

describe('what your side lacks', () => {
  it('works each number out from the men it names', () => {
    const { starters, bench } = five();
    const [pg, sg, sf, pf, c] = starters as Player[];
    const avg = (...xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const rim = (p: Player) => interiorDefence({ ...p.stats, iq: p.stats.hoopsIQ } as never);
    const expected: Record<NeedId, number> = {
      shooting: avg(...[pg, sg, sf, pf].map((p) => p!.stats.shooting)), size: avg(...[pg, sg, sf, pf, c].map((p) => p!.heightCm)),
      handling: avg(pg!.stats.handling, sg!.stats.handling), rim: avg(rim(pf!), rim(c!)), depth: bench.reduce((n, p) => n + overallRating(p), 0) / 5,
    };
    for (const id of Object.keys(expected) as NeedId[]) expect(NEEDS[id].of(five()), id).toBeCloseTo(expected[id], 6);
  });

  it('names the two you rank lowest in, worst first, with the place and the average', () => {
    level((_, club) => (club ? {} : { heightCm: 188, stats: { ...flat(50), handling: 49 } }));
    const needs = sideNeeds(getState()), clubs = needs[0]!.clubs;
    expect(clubs).toBeGreaterThan(4);
    // Last in both and in nothing else: every other area is level, which is first equal.
    expect(needs.map((n) => [n.id, n.rank])).toEqual(expect.arrayContaining([['size', clubs], ['handling', clubs]]));
    expect(needs.every(isLacking)).toBe(true);
    expect(needsText(needs)).toContain(`size: 188 cm, ${clubs}th of ${clubs} (average 194)`);
    expect(needsText(needs)).toMatch(/^You lack /);
  });

  it('breaks a tie by how far under you are in the league’s own spread, not by the unit', () => {
    // 5 cm under where everyone else is level, against 5 points under where clubs differ a lot.
    level((_, club) => ({ heightCm: club ? 195 : 190, stats: { ...flat(50), shooting: club ? 55 + club * 5 : 50 } }));
    expect(sideNeeds(getState())[0]!.id).toBe('size');
  });

  it('says so when nothing is short', () => {
    level((_, club) => (club ? {} : { heightCm: 200, stats: flat(60) }));
    expect(sideNeeds(getState()).some(isLacking)).toBe(false);
    expect(needsText(sideNeeds(getState()))).toMatch(/^Your side is short of nothing\. Smallest leads: .+1st of/);
  });

  it('counts an empty bench seat as nothing, and stands up to an empty squad', () => {
    level();
    const squad = getState().squad.slice(0, 6);
    setState({ squad, lineup: autoPick(squad) });
    expect(sideNeeds(getState())[0]).toMatchObject({ id: 'depth', value: 10 });
    setState({ squad: [], lineup: autoPick([]) });
    expect(sideNeeds(getState())).toHaveLength(2);
  });
});

describe('what a signing changes', () => {
  it('matches the side after really signing him, for everyone on the list', () => {
    const s = getState();
    setState({ playerPopulation: { ...s.playerPopulation, shortlistIds: s.freeAgents.map((p) => p.id) }, squad: s.squad.map((p) => ({ ...p, deal: { ...p.deal!, salary: 0 } })) });
    const start = getState();
    const needs = sideNeeds(start);
    const before = plannedSeconds(five().lineup, five());
    let signed = 0;
    for (const p of discoveredFreeAgents(start)) {
      setState(start);
      const said = signingEffect(getState(), p, needs);
      if (!signPlayer(getState(), p.id, { role: 'prospect', intoLineup: true }).ok) continue;
      signed++;
      const now = five(), after = plannedSeconds(now.lineup, now);
      expect(said.minutes, p.name).toBe(after.get(p.id) ?? 0);
      for (const t of said.takes) expect(t.seconds).toBe(before.get(t.player.id)! - (after.get(t.player.id) ?? 0));
      expect(said.takes.reduce((n, t) => n + t.seconds, 0)).toBeGreaterThanOrEqual(said.minutes);
      for (const f of said.fixes) expect(f.to).toBe(Math.round(NEEDS[f.id].of(now)));
      const rose = needs.filter((n) => Math.round(NEEDS[n.id].of(now)) > n.value).map((n) => n.id);
      expect(said.fixes.map((f) => f.id)).toEqual(rose);
    }
    expect(signed).toBeGreaterThan(5);
  });

  it('a man who would not start can lift depth and nothing else', () => {
    level((_, club) => (club ? {} : { heightCm: 185, stats: flat(50) }));
    const squad = getState().squad.slice(0, 7);
    setState({ squad, lineup: autoPick(squad) });
    const p = agent('C', { heightCm: 215, stats: flat(45) });
    const effect = signingEffect(getState(), p);
    expect(effect.fixes.map((f) => f.id)).toEqual(['depth']);
    expect(five().starters.some((m) => m?.id === p.id)).toBe(false);
  });

  it('names whose minutes he takes and the promise that breaks, and not one already broken', () => {
    level();
    const centre = five().starters[4]!, guard = five().starters[0]!;
    const promise = (p: Player) => ({ ...p, deal: { ...p.deal!, promise: 'starter' as const } });
    // The point guard's promise is already broken: he sits outside the ten.
    const others = getState().squad.filter((p) => p.id !== guard.id);
    const squad = getState().squad.map((p) => (p.id === centre.id || p.id === guard.id ? promise(p) : p));
    setState({ squad, lineup: autoPick(others) });
    const p = agent('C', { heightCm: 215, stats: flat(80) });
    const effect = signingEffect(getState(), p);
    expect(effect.takes[0]!.player.id).toBe(centre.id);
    expect(effect.breaks.map((b) => b.player.id)).toEqual([centre.id]);
    const text = effectLines(effect).map((l) => l.text);
    const name = centre.name.split(' ').pop();
    expect(text).toContainEqual(expect.stringMatching(new RegExp(`^Takes \\d+:\\d\\d from ${name}`)));
    expect(text).toContainEqual(`Breaks your promise to ${name}: 55%, he would get ${effect.breaks[0]!.planned}%`);
  });

  it('writes nothing', () => {
    const before = JSON.stringify(getState());
    for (const p of getState().freeAgents) signingEffect(getState(), p);
    expect(JSON.stringify(getState())).toBe(before);
  });
});

describe('who suits the plan', () => {
  const withPlan = (tactics: Partial<ReturnType<typeof getState>['lineup']['tactics']>) =>
    setState({ lineup: { ...getState().lineup, tactics: { offence: 'balanced', defence: 'man', ...tactics } } });

  it('needs him better than the man he replaces in every stat the plan was measured on', () => {
    level();
    withPlan({ offence: 'gun' });
    const quick = agent('PG', { stats: { ...flat(60), speed: 71, handling: 66 } });
    expect(effectLines(signingEffect(getState(), quick))).toContainEqual({ kind: 'plan', text: 'Suits Run and gun: Speed 71, Handling 66' });
    const slow = agent('PG', { stats: { ...flat(80), speed: 50 } });
    expect(signingEffect(getState(), slow).suits).toEqual([]);
  });

  it('says nothing for Balanced and Man, or for a stat his page does not show', () => {
    level();
    const centre = agent('C', { stats: flat(80) });
    expect(signingEffect(getState(), centre).suits).toEqual([]);
    withPlan({ offence: 'perimeter', defence: 'zone' });
    expect(signingEffect(getState(), centre).suits.map((x) => x.plan)).toEqual(['zone']);
  });
});
