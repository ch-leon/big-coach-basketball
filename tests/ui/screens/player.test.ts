// tests/ui/screens/player.test.ts — the player page (N7, #185).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fmtTally, lineupSlotText, moraleMatchText, openPlayerPage, playerActions, playerPageModel, positionLabel, riskWord, type PlayerContext,
} from '../../../src/ui/screens/player';
import { createNewGame, getState, loadState, setState, type Player } from '../../../src/core/state';
import { initLeague } from '../../../src/systems/fixtures';
import { bus } from '../../../src/core/events';
import { marketWage, overallRating, shownStats } from '../../../src/data/player';
import { headlineTrait } from '../../../src/data/traits';
import { activePack } from '../../../src/content';
import { MORALE, SQUAD_CAP, SQUAD_MIN } from '../../../src/config';
import { signingFee } from '../../../src/systems/freeagency';
import { releaseTerms, renewalAsk } from '../../../src/systems/cap';
import { discoveredFreeAgents } from '../../../src/systems/playerCareer';
import { commitUndo, currentOffer, undoNow } from '../../../src/systems/undo';
import { closeModal } from '../../../src/ui/dom';
import { moodReasons, moraleWord } from '../../../src/ui/mood';
import { pickRole, stubDocument, type StubNode } from '../stubDom';

describe('free-agent Deal Sign', () => {
  const context = { kind: 'freeAgent' } as const;
  const sign = (page: StubNode) => page.querySelector('[data-player-action="sign"]')!;
  const openDeal = (agent: Player): StubNode => {
    const page = openPlayerPage(agent, context) as unknown as StubNode;
    page.querySelector('[data-player-tab="deal"]')!.click();
    expect(sign(page).disabled).toBe(false);
    return page;
  };
  let agent: Player;

  beforeEach(() => {
    bus.clear();
    commitUndo();
    stubDocument();
    const state = createNewGame('Test FC', 11);
    agent = discoveredFreeAgents(state).find((p) => playerActions(p, context, state)[0]!.enabled)!;
  });
  afterEach(() => {
    closeModal();
    commitUndo();
    bus.clear();
    vi.unstubAllGlobals();
  });

  it.each(['before redraw', 'after redraw'])('ignores the old Sign %s when the replacement career has the same player ID', (when) => {
    const replacement = structuredClone({ ...getState(), clubName: 'Replacement FC' });
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    let stale: StubNode;
    // Run before the Player page's own state listener replaces the old button.
    bus.on('state:changed', (state) => {
      if (state !== replacement || when !== 'before redraw') return;
      expect(stale.isConnected).toBe(true);
      stale.click();
    });
    const page = openDeal(agent);
    stale = sign(page);
    loadState(replacement);

    expect(stale.isConnected).toBe(false);
    if (when === 'after redraw') stale.click();
    expect(getState().money).toBe(replacement.money);
    expect(getState().squad.some((p) => p.id === agent.id)).toBe(false);
    expect(currentOffer()).toBeNull();
    expect(notify).not.toHaveBeenCalled();

    sign(page).click();
    pickRole();
    const replacementAgent = replacement.freeAgents.find((p) => p.id === agent.id)!;
    expect(getState().money).toBe(replacement.money - signingFee(replacement, replacementAgent));
    expect(getState().squad.some((p) => p.id === agent.id)).toBe(true);
  });

  it('ignores a closed Deal button and signs once with Undo after a same-career refresh', () => {
    const original = getState();
    const stale = sign(openDeal(agent));
    closeModal();
    expect(stale.isConnected).toBe(false);
    stale.click();
    expect(getState().money).toBe(original.money);
    expect(getState().squad.some((p) => p.id === agent.id)).toBe(false);
    expect(currentOffer()).toBeNull();

    const page = openDeal(agent);
    const beforeRefresh = sign(page);
    setState({ money: original.money + 1 });
    expect(beforeRefresh.isConnected).toBe(false);
    const before = getState();
    const fresh = sign(page);
    const signed = vi.fn();
    bus.on('player:signed', signed);
    fresh.click();
    pickRole();
    fresh.click();

    expect(getState().money).toBe(before.money - signingFee(before, agent));
    expect(getState().squad.filter((p) => p.id === agent.id)).toHaveLength(1);
    expect(getState().freeAgents.some((p) => p.id === agent.id)).toBe(false);
    expect(signed).toHaveBeenCalledTimes(1);
    expect(currentOffer()?.kind).toBe('sign');
    expect(undoNow()).toBe(true);
    expect(getState().money).toBe(before.money);
    expect(getState().freeAgents).toEqual(before.freeAgents);
  });
});

describe('words', () => {
  it('morale, risk and position read as words', () => {
    expect([85, 70, 69, 50, 49, 30, 29, 15, 14, 1].map(moraleWord))
      .toEqual(['Happy', 'Happy', 'Content', 'Content', 'Unsettled', 'Unsettled', 'Unhappy', 'Unhappy', 'Filthy', 'Filthy']);
    expect([1, 33, 34, 66, 67, 100].map(riskWord)).toEqual(['low', 'low', 'moderate', 'moderate', 'high', 'high']);
    expect(positionLabel('PG')).toBe('Point guard');
    expect(positionLabel('C')).toBe('Centre');
  });

  it('formats a tally with the right plurals', () => {
    expect(fmtTally({ games: 1, points: 1, rebounds: 1, assists: 1, steals: 0, blocks: 0, threes: 0 })).toBe('1 game · 1 point · 1 rebound · 1 assist');
    expect(fmtTally({ games: 12, points: 105, rebounds: 40, assists: 0, steals: 0, blocks: 0, threes: 0 })).toBe('12 games · 105 points · 40 rebounds · 0 assists');
  });
});

describe('playerPageModel', () => {
  beforeEach(() => {
    bus.clear();
    setState(createNewGame('Test FC', 11));
    initLeague(getState());
  });

  it('describes one of your players: traits with tips, morale, contract, tenure, record, three actions', () => {
    const s = getState();
    const p = s.squad.find((x) => x.traits.length > 0) ?? s.squad[0]!;
    const m = playerPageModel(p, { kind: 'squad' }, s);
    expect(m.where).toMatch(/^Your squad · (Starting .+|On the bench|Not picked)$/); // the lineup slot (N14)
    expect(m.overall).toBe(overallRating(p));
    expect(m.stats.map((x) => x.label)).toEqual(shownStats(p.position).map(k => ({ speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling', shooting: 'Shooting', hoopsIQ: 'Hoops IQ' })[k]));
    expect(m.traits).toHaveLength(p.traits.length);
    for (const t of m.traits) {
      expect(t.label).toMatch(/ (I|II|III)$/);
      expect(t.tip.length).toBeGreaterThan(5);
    }
    expect(m.morale.word).toBe(moraleWord(p.morale));
    expect(m.fitness).toBe('Fit');
    expect(m.contract.text).toContain(`${p.contractWeeks} weeks left`);
    expect(m.tenure).toBe('Joined in season 1 · 1st season at the club');
    expect(m.season).toEqual({ games: 0, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, threes: 0 });
    expect(m.career).toEqual(p.career);
    expect(m.actions.map((a) => a.id)).toEqual(['renew', 'sell', 'release']);
  });

  it('gives generated players with traits one headline and traitless players none (seed 543, PM ruling)', () => {
    const s = createNewGame('Headline regression', 543);
    initLeague(s);
    const groups: { name: string; players: Player[]; ctx: PlayerContext }[] = [
      { name: 'squad', players: s.squad, ctx: { kind: 'squad' } },
      { name: 'free agents', players: s.freeAgents, ctx: { kind: 'freeAgent' } },
      ...s.league.clubs.filter(c => c.id !== s.clubId).map(club => ({
        name: club.name, players: club.squad ?? [], ctx: { kind: 'rival' as const, club },
      })),
    ];
    const before = structuredClone(s);
    const seed = s.rngSeed;
    expect(s.squad).toHaveLength(11);
    for (const { name, players, ctx } of groups) {
      expect(players.length, name).toBeGreaterThan(0);
      expect(players.some(p => p.traits.length > 0), name).toBe(true);
      expect(players.some(p => p.traits.length === 0), name).toBe(true);
      for (const p of players) {
        const headline = headlineTrait(p.traits);
        const m = playerPageModel(p, ctx, s);
        const marked = m.traits.filter(t => t.tip.startsWith('Headline trait. '));
        expect(marked, `${name}: ${p.name}`).toHaveLength(p.traits.length > 0 ? 1 : 0);
        expect(m.traits).toHaveLength(p.traits.length);
        if (p.traits.length > 0) expect(p.traits).toContain(headline);
        else {
          expect(headline).toBeNull();
          expect(m.traits).toEqual([]);
        }
      }
    }
    expect(s).toEqual(before);
    expect(s.rngSeed).toBe(seed);
  });

  it('marks exactly one headline in existing trait copy without dropping or mutating traits', () => {
    const s = getState();
    const p = { ...s.squad[0]!, position: 'C' as const, traits: [
      { id: 'shadow' as const, level: 3 as const }, { id: 'razzleDazzle' as const, level: 1 as const },
    ] };
    const before = structuredClone(p);
    const seed = s.rngSeed;
    const m = playerPageModel(p, { kind: 'squad' }, s);
    expect(m.traits).toHaveLength(2);
    expect(m.traits.filter(t => t.tip.startsWith('Headline trait. ')).map(t => t.label)).toEqual([expect.stringMatching(/ (I|III)$/)]);
    expect(p).toEqual(before);
    expect(s.rngSeed).toBe(seed);
  });

  it('shows whole-number stats when training has left fractions', () => {
    const s = getState();
    const p = { ...s.squad[0]!, stats: { speed: 78.6487606885, strength: 54.428, stamina: 55, handling: 60.5, shooting: 60.5, hoopsIQ: 41.49 } };
    expect(playerPageModel(p, { kind: 'squad' }, s).stats.map((x) => x.value)).toEqual(shownStats(p.position).map(k => Math.round(p.stats[k])));
  });

  it('prices the squad actions the way the Contracts screen does and guards them', () => {
    const s = getState();
    const p = s.squad[0]!;
    p.contractWeeks = 10;
    p.deal = { salary: p.deal?.salary ?? 20_000, startSeason: s.season, endSeason: s.season };
    const ask = renewalAsk(p, false);
    const terms = releaseTerms(p, s.season, s.week);
    const [renew, sell, release] = playerActions(p, { kind: 'squad' }, s);
    expect(renew!.label).toBe('Renew');
    expect(renew!.detail).toContain(`${ask.salary.toLocaleString('en-US')}`);
    expect(renew!.detail).toContain('No fee');
    expect(renew!.enabled).toBe(true);
    expect(sell!.enabled).toBe(true);
    expect(sell!.label).toMatch(/^Sell \+/);
    expect(sell!.detail).toContain('Review offer from');
    expect(release!.label).toContain(terms.payout.toLocaleString('en-US'));
    expect(release!.detail).toContain('cap');
    expect(release!.danger).toBe(true);

    const queued = { ...p, deal: { salary: p.deal?.salary ?? ask.salary, startSeason: s.season, endSeason: s.season, renewal: { salary: ask.salary, startSeason: s.season + 1, endSeason: s.season + 1 } } };
    expect(playerActions(queued, { kind: 'squad' }, s)[0]).toMatchObject({ enabled: false });
    expect(playerActions(p, { kind: 'squad' }, { ...s, money: 0 })[0]!.label).toBe('Renew');
    expect(playerActions(p, { kind: 'squad' }, { ...s, money: 0 })[0]!.enabled).toBe(true);
    const thin = { ...s, squad: s.squad.slice(0, SQUAD_MIN), money: 1_000_000 };
    const acts = playerActions(thin.squad[0]!, { kind: 'squad' }, thin);
    // No squad minimum (4 Dec 2026): a thin squad can still sell and release.
    expect(acts[1]!.enabled).toBe(true);
    expect(acts[2]!.enabled).toBe(true);
    const broke = playerActions(p, { kind: 'squad' }, { ...s, money: 0 })[2]!;
    if (terms.payout > 0) expect(broke.enabled).toBe(false);
  });

  it('says what morale does to him in a match, for your own players outside Card Week', () => {
    const p = getState().squad[0]!;
    const man = (morale: number) => ({ ...p, position: 'SG' as const, morale, stats: { ...p.stats, handling: 60, hoopsIQ: 60 } });
    expect(moraleMatchText(man(30))).toBe(`−4 Handling, −4 ${activePack().vocab.iqStat} in matches`);
    expect(moraleMatchText(man(70))).toBe(`+4 Handling, +4 ${activePack().vocab.iqStat} in matches`);
    expect(moraleMatchText(man(50))).toBeNull();
    // A prop's Handling is not on his page, so neither is what morale does to it.
    expect(moraleMatchText({ ...man(30), position: 'C' })).toBe(`−4 ${activePack().vocab.iqStat} in matches`);
    const cranky = man(30);
    expect(playerPageModel(cranky, { kind: 'squad' }, getState()).morale.match).toBe(moraleMatchText(cranky));
    expect(playerPageModel(cranky, { kind: 'freeAgent' }, getState()).morale.match).toBeNull();
  });

  it('explains low morale: under the market, a contract running down, injured', () => {
    const p = getState().squad[0]!;
    expect(moodReasons({ ...p, wage: marketWage(p), contractWeeks: 40, injuredWeeks: 0 })).toEqual([]);
    const reasons = moodReasons({ ...p, wage: Math.floor(marketWage(p) * MORALE.LOW_PAY_RATIO) - 1, contractWeeks: MORALE.EXPIRING_WEEKS, injuredWeeks: 2 });
    expect(reasons).toHaveLength(3);
    expect(reasons[0]).toContain('Paid under the market');
    expect(reasons[1]).toBe('Contract running down');
    expect(reasons[2]).toBe('Injured');
  });

  it('offers a free agent for signing at the recruit screen’s fee, or says why not', () => {
    const s = getState();
    const a = s.freeAgents[0]!;
    const m = playerPageModel(a, { kind: 'freeAgent' }, s);
    expect(m.where).toBe('Free agent');
    expect(m.tenure).toBeNull();
    expect(m.season).toBeNull();
    expect(m.morale.reasons).toEqual([]);
    expect(m.contract.text).toMatch(/^Fee \$[\d,]+ · \$[\d,]+ a season for the rest of this season$/);
    expect(m.actions).toHaveLength(1);
    expect(m.actions[0]).toMatchObject({ id: 'sign', enabled: true });
    expect(m.actions[0]!.label).toContain(signingFee(s, a).toLocaleString('en-US'));
    expect(m.actions[0]!.detail).toContain('a season on the cap');
    expect(playerActions(a, { kind: 'freeAgent' }, { ...s, money: 0 })[0]!.enabled).toBe(false);
    expect(playerActions(a, { kind: 'freeAgent' }, { ...s, money: 0 })[0]!.why).toContain('Not enough cash');
    const full: Player[] = Array.from({ length: SQUAD_CAP }, (_, i) => ({ ...s.squad[0]!, id: `p${i}` }));
    expect(playerActions(a, { kind: 'freeAgent' }, { ...s, squad: full })[0]).toMatchObject({ enabled: false, why: `Squad full (${SQUAD_CAP})` });
    expect(playerPageModel({ ...a, junior: true }, { kind: 'freeAgent' }, s).where).toBe('Academy prospect');
  });

  it('shows a rival’s player read-only, under the rival’s name', () => {
    const s = getState();
    const club = s.league.clubs.find((c) => c.squad)!;
    const p = { ...club.squad![0]!, injuredWeeks: 3 };
    const m = playerPageModel(p, { kind: 'rival', club }, s);
    expect(m.where).toBe(club.name);
    expect(m.fitness).toBe('Out 3 weeks');
    expect(m.injured).toBe(true);
    expect(m.actions).toEqual([]);
    expect(m.tenure).toBeNull();
    expect(m.season).toBeNull();
  });
});

// N14 (#263): the player page says where he sits in the side that runs out.
describe('lineupSlotText', () => {
  beforeEach(() => {
    bus.clear();
    setState(createNewGame('Test FC', 11));
    initLeague(getState());
  });

  it('a starter by his slot, the bench, or not picked', () => {
    const s = getState();
    s.squad.forEach((p) => { p.injuredWeeks = 0; });
    s.lineup.starters = s.squad.slice(0, 5).map((p) => p.id);
    s.lineup.bench = s.squad.slice(5, 10).map((p) => p.id);
    expect(lineupSlotText(s, s.squad[0]!.id)).toBe('Starting point guard');
    expect(lineupSlotText(s, s.squad[5]!.id)).toBe('On the bench');
    const rest = s.squad.filter((p) => !lineupSlotText(s, p.id).startsWith('Starting') && lineupSlotText(s, p.id) !== 'On the bench');
    for (const p of rest) expect(lineupSlotText(s, p.id)).toBe('Not picked');
  });

  it('an injured starter is out of the side and the man covering him is starting', () => {
    const s = getState();
    s.squad.forEach((p) => { p.injuredWeeks = 0; });
    const guard = s.squad[0]!;
    s.lineup.starters = [guard.id, ...s.squad.slice(1, 5).map((p) => p.id)];
    s.lineup.bench = s.squad.slice(5, 10).map((p) => p.id);
    guard.injuredWeeks = 3;
    expect(lineupSlotText(s, guard.id)).toBe('Picked, but injured');
    const cover = s.squad.find((p) => lineupSlotText(s, p.id) === 'Starting point guard');
    expect(cover).toBeDefined();
    expect(cover!.id).not.toBe(guard.id);
  });
});


describe('plain Potential line (#538)', () => {
  it('uses ceiling stars for squad, free agents and rivals, independent of facilities', () => {
    const s = createNewGame('Potential', 538);
    initLeague(s);
    const club = getState().league.clubs.find(c => c.squad)!;
    const p = { ...s.squad[0]!, ceilings: { speed: 54, handling: 54, shooting: 54, strength: 54, stamina: 54, hoopsIQ: 54 } };
    for (const ctx of [{ kind: 'squad' }, { kind: 'freeAgent' }, { kind: 'rival', club }] as const) {
      expect(playerPageModel(p, ctx, s).potential).toBe('Potential: ★★★');
      expect(playerPageModel(p, ctx, { ...s, facilities: [] }).potential).toBe('Potential: ★★★');
    }
  });
});


it('shows plain XP level and progress without per-stat weekly gains', () => {
  const s = createNewGame('XP text', 539);
  const p = { ...s.squad[0]!, xp: 42.75, level: 3, unspentPoints: 2 };
  const m = playerPageModel(p, { kind: 'squad' }, s);
  expect(m.xp).toBe('Level 3 · XP 42/100');
  expect(m.stats.every(stat => stat.gain === undefined)).toBe(true);
});
