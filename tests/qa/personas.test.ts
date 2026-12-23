import { revision33Odds } from '../helpers/revision33';
import { BEFORE_RUNNING_LINES } from '../helpers/runningLines';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';
import { readFileSync } from 'node:fs';
import { createLegacyGame } from '../helpers/legacyGame';
import { stubLocalStorage } from '../commercial/memStorage';
import { getState, loadState, setState, SAVE_VERSION } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { earnMoney } from '../../src/data/club';
import { initLeague } from '../../src/systems/fixtures';
import { preparePack, selectPack } from '../../src/content';
import { TRAINING_FOCI, setSpendMode } from '../../src/systems/training';
import { shownStats } from '../../src/data/player';
import { PERSONAS, personaById } from '../../src/qa/personas';
import { leaguePersonaMarkdown, runLeaguePersona } from '../../src/qa/personas/league';
import { createCardPolicy } from '../../src/qa/personas/cardWeek';
import { cardHandView, plantCard, takeCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { createPersonaManager, effectValue } from '../../src/qa/personas/policy';
import { measuredMatch } from '../../src/qa/soak';
import { careerRoundTrip, observeCareer, type CareerMatch } from '../../src/qa/personas/metrics';
import { boardNotes, compareBaseline, makeBaseline, outliers, personaReport, summarisePersonas } from '../../src/qa/personas/report';
import { runSoak, FINANCE_LINES, type SoakResult } from '../../src/qa/soak';

const stable = ({ ms: _elapsed, ...r }: SoakResult) => r;
describe('AI personas (#534)', () => {
  it('ships exactly four complete policy configs with the agreed mistake rates', () => {
    expect(PERSONAS.map(p => p.id)).toEqual(['careless', 'casual-weekly', 'min-maxer', 'newcomer']);
    const ranges = { 'min-maxer': [0, 0.05], 'casual-weekly': [0.15, 0.25], careless: [0.5, 0.7], newcomer: [0.1, 0.2] };
    for (const p of PERSONAS) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.goals.length).toBeGreaterThan(0);
      expect(p.difficulties).toEqual(['easy', 'normal', 'hard']);
      for (const key of ['events', 'training', 'facilities', 'recruits', 'staff', 'tactics', 'attackCoach', 'setPlays', 'points', 'calling', 'releases']) expect(p).toHaveProperty(key);
      const [low, high] = ranges[p.id as keyof typeof ranges];
      expect(p.mistakeRate).toBeGreaterThanOrEqual(low!);
      expect(p.mistakeRate).toBeLessThanOrEqual(high!);
    }
    expect(personaById('newcomer')).toMatchObject({ events: 'first', training: 'balanced', tactics: 'defaults', attackCoach: 'none', setPlays: 'none', points: { policy: 'partial' }, calling: 'none', releases: 'none' });
    expect(personaById('min-maxer')).toMatchObject({ points: { policy: 'optimal', hold: 0 }, calling: 'ai', releases: 'none' });
    expect(personaById('casual-weekly').points.policy).toBe('focus');
    expect(personaById('careless')).toMatchObject({ points: { policy: 'random', hold: 0.5 }, calling: 'none', releases: 'depth' });
    expect(personaById('casual-weekly').staff.roles).not.toContain('analyst');
    expect(() => personaById('extra')).toThrow('Unknown persona');
  });

  it('smoke: same persona + seed + difficulty + pack produces identical real-career metrics', () => {
    for (const seed of [7919, 15838]) {
      const spec = { seed, seasons: 1, weeks: 4, mode: 'persona' as const, persona: 'min-maxer', difficulty: 'normal' as const, pack: 'au' as const };
      const a = runSoak(spec), b = runSoak(spec);
      expect(a.problems).toEqual([]);
      expect(stable(a)).toEqual(stable(b));
      expect(a.career?.weeks).toBe(4);
      expect(a.career?.diary).toHaveLength(4);
      expect(a.career?.diary[0]?.cash).toEqual(expect.any(Number));
      expect(a.match?.totalMinutes).toBe(5);
      expect(a.career?.matches.filter(m => m.kind === 'regular')).toHaveLength(2);
      expect(a.career?.matches.filter(m => m.kind === 'trial')).toHaveLength(2);
      expect(a.career?.cash).toHaveLength(5);
      expect(a.career?.seasons[0]?.completed).toBe(false);
    }
  }, 30_000);

  it('smoke: Card Week persona makes deterministic choices in a normal League slot', async () => {
    const spec = { seed: 7919, seasons: 1, weeks: 6, mode: 'persona' as const, persona: 'min-maxer',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const };
    const withCards = await runLeaguePersona({ ...spec, cardWeek: true });
    expect(withCards).toEqual(await runLeaguePersona({ ...spec, cardWeek: true }));
    const withoutCards = await runLeaguePersona(spec);
    for (const r of [withCards, withoutCards]) {
      expect(r.problems).toEqual([]);
      expect(r.intervals).toBe(6);
      expect(r.saves).toEqual(['initial-choice', 'season-1-entry', 'season-1-partial']);
      const fixtures = r.seasons[0]!.fixtures;
      expect(new Set(fixtures.map(m => m.fixtureId)).size).toBe(fixtures.length);
      expect(fixtures.some(m => m.kind === 'trial' && m.round === 1)).toBe(true);
      expect(fixtures.some(m => m.kind === 'regular' && m.round === 1 && m.week !== 1)).toBe(true);
    }
    expect(Object.values(withCards.seasons[0]!.cardsKept).reduce((n,k) => n+k,0)).toBeGreaterThanOrEqual(5);
    expect(Object.values(withCards.seasons[0]!.cardsPlayed).reduce((n,k) => n+k,0)).toBeGreaterThan(0);
    const season = withCards.seasons[0]!;
    const facilities = season.blueprints!;
    expect(Object.keys(facilities.progress)).toHaveLength(season.cardsPlayed['blueprint'] ?? 0);
    for (const id of facilities.built) {
      const progress = facilities.progress[id]!;
      expect(progress.firstPlaced!.regularRoundsPlayed).toBeGreaterThanOrEqual(progress.unlocked!.regularRoundsPlayed);
    }
    expect(withoutCards.seasons[0]).toMatchObject({cardsKept:{}, cardsPlayed:{}, strikes:0, startersAbove60:0});
    expect(withoutCards.seasons[0]!.blueprints).toBeUndefined();
  }, 30_000);

  it('League persona coaches book the cheapest outreach day and report supporters and Snags at the endpoint (#989)', async () => {
    const spec = { seed: 7919, seasons: 1, weeks: 13, mode: 'persona' as const, persona: 'casual-weekly',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const };
    const loop = await runLeaguePersona(spec);
    expect(loop.problems).toEqual([]);
    const season = loop.seasons[0]!;
    expect(season.clubLoop).toBeDefined();
    // Seed 7919, 13 weeks: 3 Snags a week from 1,200 supporters, so Under-9s Chaos Hour
    // (36) is the one day it can afford, booked once, for +30. With conditioning
    // (#1362), the coach books the fitness guru in week 10. No decision adds supporters.
    // No Sponsor Board, so no sit-down (#1025) touches these.
    expect(season.clubLoop).toEqual({ supporters: 1230, snags: 3, outreachDays: 1, sitDowns: 0, sponsors: 0, signed: [] });
    const md = leaguePersonaMarkdown([loop]);
    expect(md).toContain('| Supporters | Snags banked | Outreach days |');
    expect(md).toContain(`| ${season.clubLoop!.supporters} | ${season.clubLoop!.snags} | ${season.clubLoop!.outreachDays} | 0 | 0 | none |`);
    const cards = await runLeaguePersona({ ...spec, weeks: 6, cardWeek: true });
    expect(cards.problems).toEqual([]);
    expect(cards.seasons[0]!.clubLoop).toBeUndefined();
  }, 60_000);

  it('League persona coaches have a sit-down whenever one can run, cheapest sponsor first, beside their outreach (#1025)', async () => {
    onTestFinished(revision33Odds());
    // Ball-watching (engine revision 32) changes this seed's matches; the test is about the sit-down order the match results lead to, so it plays without it.
    onTestFinished(applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0 }));
    // Flat chat's pass and bust lift (#1581, engine revision 40) move rival flyers' matches, so it plays with specials off too.
    onTestFinished(applyTuning({ 'specials.on': 0 }));
    // No QA coach builds a Sponsor Board, so one is placed free, as #1000 places its Scout Office.
    // Chasing late (#651, engine revision 30) moved seed 7919's results (2 sit-downs, no Pizza);
    // seed 7817 is the nearest that still plays all four. The 60m default field (engine revision 31)
    // left 7817 with two sit-downs again; 7824 is the nearest after it that plays all four.
    const spec = { seed: 7824, seasons: 1, weeks: 13, mode: 'persona' as const, persona: 'casual-weekly',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const,
      buildings: [{ defId: 'sponsorBoard' as const, level: 1 as const }] };
    const loop = await runLeaguePersona(spec);
    expect(loop.problems).toEqual([]);
    const season = loop.seasons[0]!.clubLoop!;
    // Dazza signs in week 6 after two 15-Snag sit-downs. The match results unlock
    // Dummy-Half Pizza next. Two 20-Snag sit-downs take priority over outreach.
    // Decisions add 60 supporters in this replay.
    expect(season).toEqual({ supporters: 1260, snags: 8,
      outreachDays: 0, sitDowns: 4, sponsors: 1,
      signed: [{ sponsor: 'dazzasUtes', week: 6 }] });
    expect(getState().clubLoop.sponsors).toMatchObject({ signed: ['dazzasUtes'] });
    expect(getState().clubLoop.sponsors.steps).toEqual({ dummyHalfPizza: 2 });
    expect(13 * 6 - 2 * 15 - 2 * 20).toBe(season.snags);
    const md = leaguePersonaMarkdown([loop]);
    expect(md).toContain('| Outreach days | Sit-downs | Sponsors signed | Signed this season |');
    expect(md).toContain(`| ${season.supporters} | 8 | 0 | 4 | 1 | dazzasUtes W6 |`);
    // Without a board there is nobody to sit down with, and Card Week has no sponsors.
    const { buildings: _buildings, ...bare } = spec;
    const none = await runLeaguePersona(bare);
    expect(none.seasons[0]!.clubLoop).toMatchObject({ sitDowns: 0, sponsors: 0, signed: [] });
    expect(leaguePersonaMarkdown([none])).toContain('| 0 | 0 | none |');
  }, 60_000);

  it('smoke: Card Week persona declines a player card it cannot afford and protects its recruiting reserve', async () => {
    stubLocalStorage();
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const config = personaById('min-maxer');
    const policy = createCardPolicy(config, 37);
    const planted = plantCard(await prepareLeagueCareer({ clubName: 'Card FC', seed: 37, cardWeek: true }), 'propSigning');
    if (typeof planted === 'string') throw new Error(planted);
    const kept = takeCard(planted, 0);
    if (typeof kept === 'string') throw new Error(kept);
    loadState({ ...kept, money: 0, cardWeek: { ...kept.cardWeek!, offers: [], owed: 0, starterLeft: 0 } });
    const fee = cardHandView(getState())[0]!.price;
    policy.settleOffers();
    expect(getState().cardWeek!.hand).toHaveLength(1);
    setState({ money: fee + config.recruits.cardReserve! });
    expect(cardHandView(getState())[0]!.refusal).toBeNull();
    policy.settleOffers();
    expect(getState().cardWeek!.hand).toHaveLength(1);
    expect(policy.snapshot().cardsPlayed).toEqual({});
    setState({ money: fee + config.recruits.cardReserve! + 1 });
    policy.settleOffers();
    expect(policy.snapshot().cardsPlayed).toEqual({ player: 1 });
    expect(getState().money).toBe(config.recruits.cardReserve! + 1);
  });

  it('each starter plays real weeks; defaults stay shallow and min-maxer uses coach/playbook/tactics APIs', () => {
    for (const p of PERSONAS) {
      createLegacyGame('Policy', 42);
      initLeague(getState());
      const config = { ...p, mistakeRate: 0 };
      const r = runSoak({ seed: 42, seasons: 1, weeks: 2, mode: 'persona', persona: config, fromSave: { ...getState(), money: 1_000_000 } });
      expect(r.problems, p.id).toEqual([]);
      expect(r.career?.matches).toHaveLength(2);
      expect(TRAINING_FOCI).toContain(getState().training.focus);
      if (p.id === 'min-maxer') {
        expect(getState().staff.some(s => s.role === 'attackCoach')).toBe(true);
        expect(getState().playbook.owned.length).toBeGreaterThan(0);
        expect(r.career!.matches.some(m => m.takenPlays.length > 0)).toBe(true);
        expect(getState().facilities.length).toBeGreaterThan(0);
      }
      if (p.id === 'newcomer' || p.id === 'casual-weekly') {
        expect(getState().training.focus).toBe('balanced');
        expect(getState().staff.some(s => s.role === 'attackCoach')).toBe(false);
        expect(getState().lineup.plays).toEqual([]);
      }
    }
  }, 30_000);

  it('idle and managed remain usable and preserve the current save version', () => {
    for (const mode of ['idle', 'managed'] as const) {
      const r = runSoak({ seed: 101, seasons: 1, weeks: 3, mode });
      expect(r.problems).toEqual([]);
      expect(r.career).toBeUndefined();
      expect(getState().version).toBe(SAVE_VERSION);
    }
  }, 20_000);

  it('UK persona smoke is deterministic with the prepared UK pack', async () => {
    await preparePack('uk');
    try {
      const spec = { seed: 19, seasons: 1, weeks: 3, mode: 'persona' as const, persona: 'newcomer', difficulty: 'easy' as const, pack: 'uk' as const };
      const a = runSoak(spec), b = runSoak(spec);
      expect(a.problems).toEqual([]);
      expect(stable(a)).toEqual(stable(b));
      expect(getState().pack).toBe('uk');
      expect(getState().league.clubs).toHaveLength(12);
      const loaded = runSoak({ seed: 19, seasons: 1, weeks: 1, mode: 'persona', persona: 'newcomer', fromSave: getState() });
      expect(loaded).toMatchObject({ pack: 'uk', difficulty: 'easy', fromSave: true });
      expect(loaded.career?.saves[0]?.ok).toBe(true);
    } finally { selectPack('au'); }
  }, 20_000);

  it('save round-trips install production-validated loads and count repairs or refusals', () => {
    createLegacyGame('Saves', 9); initLeague(getState());
    const s = getState();
    expect(careerRoundTrip(s, 1)).toMatchObject({ ok: true, repairs: [], changed: false });
    const repaired = careerRoundTrip({ ...s, lineup: { ...s.lineup, bench: [s.lineup.starters[0]!, 'gone'] } }, 1);
    expect(repaired.ok).toBe(true);
    expect(repaired.repairs.length).toBeGreaterThan(0);
    expect(getState().lineup.starters).toHaveLength(9);
    const bad = careerRoundTrip({ ...s, money: NaN }, 2);
    expect(bad.ok).toBe(false);
    expect(bad.message).toBeDefined();
  });

  it('reports rejected initial saves instead of hiding them from load-health rollups', () => {
    const r = runSoak({ seed: 1, seasons: 1, mode: 'persona', persona: 'newcomer', fromSave: { version: SAVE_VERSION, money: null } });
    expect(r.persona?.id).toBe('newcomer');
    expect(r.career?.saves).toMatchObject([{ ok: false, repairs: [] }]);
    expect(summarisePersonas([r])[0]).toMatchObject({ runs: 1, unrecoverableLoads: 1, minMoney: null });
    expect(personaReport([r], { compared: 0, warnings: [] })).toContain('unloadable:');
    expect(makeBaseline([r], 'not fresh').cases).toEqual([]);
  });

  it('keeps partial preseason and crashed-week finance, and isolates baseline scenarios', () => {
    bus.clear(); createLegacyGame('Boundary', 5); initLeague(getState());
    const observer = observeCareer(() => 55);
    observer.beforeWeek();
    setState({ season: 2, week: 1, preseason: 1 });
    observer.afterWeek(); // finished season 1
    observer.beforeWeek();
    earnMoney(-123, 'event: Boundary');
    setState({ preseason: 2 });
    observer.afterWeek(); // first trial of season 2; week still 1
    observer.finish(); observer.dispose();
    expect(observer.metrics.seasons.map(s => [s.season, s.completed])).toEqual([[1, true], [2, false]]);
    expect(observer.metrics.seasons[1]?.finance.events).toBe(-123);
    const failed = observeCareer(() => 55);
    const opening = getState().money;
    earnMoney(-500, 'event: Failure');
    failed.metrics.stability.crashes++;
    failed.finish(); failed.dispose();
    expect(failed.metrics.seasons[0]).toMatchObject({ completed: false, minMoney: opening - 500, failures: 1, finance: { events: -500 } });
    const r: SoakResult = { seed: 1, mode: 'persona', persona: personaById('newcomer'), career: observer.metrics,
      start: { bestNine: 55, rivalMean: 55, rivalRange: [50, 60] }, seasons: [], problems: [], ms: 0 };
    const baseline = makeBaseline([r], 'boundaries');
    expect(compareBaseline([{ ...r, liveRivals: true }], baseline).compared).toBe(0);
    expect(compareBaseline([{ ...r, fromVersion: 1 }], baseline).compared).toBe(0);
    expect(makeBaseline([{ ...r, fromSave: true }], 'loaded').cases).toEqual([]);
    const future = structuredClone(r);
    future.career!.seasons[1]!.broke = true;
    future.career!.seasons[1]!.failures = 5;
    const early = baseline.cases.filter(c => c.endpoint === 'season:1');
    expect(compareBaseline([future], { ...baseline, cases: early }).warnings).toEqual([]);
  });

  it('records each season\'s board goals and names the miss on a sacking', () => {
    bus.clear();
    createLegacyGame('Board', 3);
    initLeague(getState());
    const observer = observeCareer(() => 50);
    setState({
      season: 2,
      objectives: [
        { id: 's1-finals', kind: 'finals', text: 'Finish in the top 4 (the grand final or the title counts)', target: 4, status: 'met' },
        { id: 's1-build', kind: 'build', text: 'Have 4 facilities built', target: 4, status: 'missed' },
      ],
      sacked: { season: 1, reason: 'The board ran out of patience.' },
      history: [{ season: 1, ladderPosition: 6, premiership: false }],
    });
    bus.emit('ui:notify', { text: 'Board: 1 met, 1 missed. Patience 0/5.', kind: 'danger', quiet: true });
    observer.beforeWeek();
    observer.afterWeek();
    observer.finish();
    observer.dispose();
    const season = observer.metrics.seasons.find(s => s.season === 1);
    expect(season?.board).toEqual({
      sacked: true,
      objectives: [
        { text: 'Finish in the top 4 (the grand final or the title counts)', kind: 'finals', met: true },
        { text: 'Have 4 facilities built', kind: 'build', met: false },
      ],
    });
    expect(boardNotes(observer.metrics.seasons).join('\n')).toContain('S1 sacked: met Finish in the top 4 (the grand final or the title counts); missed Have 4 facilities built.');
    const r: SoakResult = { seed: 1, mode: 'persona', persona: personaById('newcomer'), career: observer.metrics,
      start: { bestNine: 50, rivalMean: 50, rivalRange: [50, 60] }, seasons: [], problems: [], ms: 0 };
    const report = personaReport([r], { compared: 0, warnings: [] });
    expect(report).toContain('missed Have 4 facilities built');
    expect(report).not.toContain('sacked in a premiership season');
  });

  it('uses expected values for visible money, risk and temporary card effects', () => {
    expect(effectValue({ kind: 'money', amount: 1000 })).toBe(1000);
    expect(effectValue({ kind: 'chance', p: 0.25, hit: [{ kind: 'money', amount: -4000 }], hitNews: [] })).toBe(-1000);
    expect(effectValue({ kind: 'modifier', label: 'Rent', trigger: 'weekly', weeks: 3, effects: [{ kind: 'money', amount: 200 }] })).toBe(600);
  });

  it('flags attack/defence and taken-play win-share outliers versus the rest', () => {
    const game = (win: boolean): CareerMatch => ({ season: 1, round: 1, kind: 'regular', forfeit: false, win, draw: false,
      tactics: { attack: win ? 'grind' : 'balanced', defence: 'slide' }, opponent: { attack: 'balanced', defence: 'rush' }, takenPlays: win ? ['block-play'] : [] });
    const games = [...Array.from({ length: 10 }, () => game(true)), ...Array.from({ length: 10 }, () => game(false))];
    expect(outliers(games, 'strategy').every(o => o.warning)).toBe(true);
    expect(outliers(games, 'play')[0]).toMatchObject({ cell: 'block-play', games: 10, winShare: 1, restGames: 10, restWinShare: 0, warning: true });
    expect(outliers(games.slice(0, 2), 'play')[0]?.warning).toBe(false);
    expect(outliers([{ ...game(true), kind: 'trial' }, { ...game(true), forfeit: true }], 'strategy')).toEqual([]);
  });

  it('baseline comparison warns without failing a healthy run; markdown and rollups cover all metrics', () => {
    const r = runSoak({ seed: 7919, seasons: 1, weeks: 4, mode: 'persona', persona: 'min-maxer', difficulty: 'normal', pack: 'au' });
    const baseline = makeBaseline([r], 'test baseline');
    expect(compareBaseline([r], baseline)).toEqual({ compared: 1, warnings: [] });
    baseline.cases[0]!.endMoney += 100_000;
    expect(compareBaseline([r], baseline).warnings.join()).toContain('end cash fell');
    expect(r.problems).toEqual([]);
    const summary = summarisePersonas([r])[0]!;
    expect(summary.regularGames).toBe(2);
    expect(summary.progression['90']).toMatchObject({ meanWeeks: null, reached: 0, censored: 1 });
    expect(Object.keys(summary.finance)).toEqual([...FINANCE_LINES]);
    const report = personaReport([r], compareBaseline([r], baseline));
    for (const word of ['Baseline warnings', 'Progression', 'unrecoverable', 'thrown ticks', 'taken-play', 'Per career', 'unreached', 'weeks in debt', 'Balance flags']) expect(report).toContain(word);
    const differentPack = { ...r, pack: 'uk' as const };
    expect(compareBaseline([differentPack], baseline).compared).toBe(0);
    const checked = JSON.parse(readFileSync('src/qa/personas/baseline.json', 'utf8'));
    expect(checked.schema).toBe(1);
  }, 15_000);

  it('uses the real five-minute match and spends stat points in character', () => {
    const match = measuredMatch();
    expect(match.halves).toBe(2);
    expect(match.halfMinutes).toBe(2.5);
    expect(match.totalMinutes).toBe(5);
    expect([100, 80, 60]).toContain(match.fieldLength);
    createLegacyGame('Points', 3);
    const room = (p: ReturnType<typeof getState>['squad'][number]) => shownStats(p.position).reduce((n, k) => n + Math.max(0, (p.ceilings[k] ?? p.stats[k]) - p.stats[k]), 0);
    const host = getState().squad.find(p => room(p) >= 4);
    expect(host).toBeTruthy();
    const fresh = () => setState({ squad: getState().squad.map(p => p.id === host!.id ? { ...host!, unspentPoints: 4 } : { ...p, unspentPoints: 0 }) });
    const ops = { buildFirstFree: () => false, weeklyNet: () => 0 };
    setSpendMode('manual');
    try {
      fresh();
      createPersonaManager(personaById('min-maxer'), 3, ops).spendPoints();
      const spent = getState().squad.find(p => p.id === host!.id)!;
      expect(spent.unspentPoints).toBe(0);
      expect(shownStats(host!.position).reduce((n, k) => n + (spent.stats[k] - host!.stats[k]), 0)).toBe(4);
      fresh();
      createPersonaManager(personaById('newcomer'), 3, ops).spendPoints();
      expect(getState().squad.find(p => p.id === host!.id)!.unspentPoints).toBe(2);
      const once = (seed: number) => {
        fresh();
        createPersonaManager(personaById('careless'), seed, ops).spendPoints();
        return getState().squad.find(p => p.id === host!.id)!.unspentPoints;
      };
      expect(once(9)).toBe(once(9));
      expect([0, 4]).toContain(once(9));
    } finally { setSpendMode('auto'); }
  });
});
