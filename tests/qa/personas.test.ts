import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createLegacyGame } from '../helpers/legacyGame';
import { getState, setState, SAVE_VERSION } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { earnMoney } from '../../src/data/club';
import { initLeague } from '../../src/systems/fixtures';
import { TRAINING_FOCI, setSpendMode } from '../../src/systems/training';
import { shownStats } from '../../src/data/player';
import { PERSONAS, personaById } from '../../src/qa/personas';
import { leaguePersonaMarkdown, runLeaguePersona } from '../../src/qa/personas/league';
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
      for (const key of ['events', 'training', 'facilities', 'recruits', 'staff', 'tactics', 'points', 'releases']) expect(p).toHaveProperty(key);
      const [low, high] = ranges[p.id as keyof typeof ranges];
      expect(p.mistakeRate).toBeGreaterThanOrEqual(low!);
      expect(p.mistakeRate).toBeLessThanOrEqual(high!);
    }
    expect(personaById('newcomer')).toMatchObject({ events: 'first', training: 'balanced', tactics: 'defaults', points: { policy: 'partial' }, releases: 'none' });
    expect(personaById('min-maxer')).toMatchObject({ points: { policy: 'optimal', hold: 0 }, releases: 'none' });
    expect(personaById('casual-weekly').points.policy).toBe('focus');
    expect(personaById('careless')).toMatchObject({ points: { policy: 'random', hold: 0.5 }, releases: 'depth' });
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
      expect(a.match?.totalMinutes).toBe(8);
      expect(a.career?.matches.filter(m => m.kind === 'regular')).toHaveLength(2);
      expect(a.career?.matches.filter(m => m.kind === 'trial')).toHaveLength(2);
      expect(a.career?.cash).toHaveLength(5);
      expect(a.career?.seasons[0]?.completed).toBe(false);
    }
  }, 120_000);

  it('League persona coaches book the cheapest outreach day and report supporters and Snags at the endpoint (#989)', async () => {
    const spec = { seed: 7919, seasons: 1, weeks: 13, mode: 'persona' as const, persona: 'casual-weekly',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const };
    const loop = await runLeaguePersona(spec);
    expect(loop.problems).toEqual([]);
    const season = loop.seasons[0]!;
    expect(season.clubLoop).toBeDefined();
    // Seed 7919, 13 weeks: 3 Snags a week from 1,200 supporters, so Under-9s Chaos Hour
    // (36) is the one day it can afford, booked once, for +30. With conditioning
    // (#1362), the coach books the fitness guru in week 10. He lends the squad to the refs' training night (hoopsRefNight), for the other +60.
    // No Sponsor Board, so no sit-down (#1025) touches these.
    expect(season.clubLoop).toEqual({ supporters: 1290, snags: 3, outreachDays: 1, sitDowns: 0, sponsors: 0, signed: [] });
    const md = leaguePersonaMarkdown([loop]);
    expect(md).toContain('| Supporters | Snags banked | Outreach days |');
    expect(md).toContain(`| ${season.clubLoop!.supporters} | ${season.clubLoop!.snags} | ${season.clubLoop!.outreachDays} | 0 | 0 | none |`);
  }, 120_000);

  it('League persona coaches have a sit-down whenever one can run, cheapest sponsor first, beside their outreach (#1025)', async () => {
    // No QA coach builds a Sponsor Board, so one is placed free, as #1000 places its Scout Office.
    // Chasing late (#651, engine revision 30) moved seed 7919's results (2 sit-downs, no Pizza);
    // seed 7817 is the nearest that still plays all four. The 60m default field (engine revision 31)
    // left 7817 with two sit-downs again, and basketball's stronger tactics (#91) did the same to 7824;
    // 7831 was the nearest after it that plays the same season (all four, and the supporters unmoved)
    // until a signing counted for more (#92), the clubs got squads of their own (#90) and men were hurt in
    // the match itself (#93), when 7847 took over. The prices for a squad of 12 (#102) moved that one too;
    // 7844 was the nearest to it until both coaches could make calls (#97); 7873 was the next, until every club had set plays (#123); 7883 is the next that plays the same season.
    const spec = { seed: 7883, seasons: 1, weeks: 13, mode: 'persona' as const, persona: 'casual-weekly',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const,
      buildings: [{ defId: 'sponsorBoard' as const, level: 1 as const }] };
    const loop = await runLeaguePersona(spec);
    expect(loop.problems).toEqual([]);
    const season = loop.seasons[0]!.clubLoop!;
    // Dazza signs in week 6 after two 15-Snag sit-downs. The match results unlock
    // No-Look Pizza next. Two 20-Snag sit-downs take priority over outreach.
    // No decision moves the supporters off 1,200 in this replay.
    expect(season).toEqual({ supporters: 1200, snags: 8,
      outreachDays: 0, sitDowns: 4, sponsors: 1,
      signed: [{ sponsor: 'dazzasUtes', week: 6 }] });
    expect(getState().clubLoop.sponsors).toMatchObject({ signed: ['dazzasUtes'] });
    expect(getState().clubLoop.sponsors.steps).toEqual({ noLookPizza: 2 });
    expect(13 * 6 - 2 * 15 - 2 * 20).toBe(season.snags);
    const md = leaguePersonaMarkdown([loop]);
    expect(md).toContain('| Outreach days | Sit-downs | Sponsors signed | Signed this season |');
    expect(md).toContain(`| ${season.supporters} | 8 | 0 | 4 | 1 | dazzasUtes W6 |`);
    // Without a board there is nobody to sit down with, and Card Week has no sponsors.
    const { buildings: _buildings, ...bare } = spec;
    const none = await runLeaguePersona(bare);
    expect(none.seasons[0]!.clubLoop).toMatchObject({ sitDowns: 0, sponsors: 0, signed: [] });
    expect(leaguePersonaMarkdown([none])).toContain('| 0 | 0 | none |');
  }, 120_000);

  it('each starter plays real weeks; defaults stay shallow and min-maxer uses the building and tactics APIs', () => {
    for (const p of PERSONAS) {
      createLegacyGame('Policy', 42);
      initLeague(getState());
      const config = { ...p, mistakeRate: 0 };
      const r = runSoak({ seed: 42, seasons: 1, weeks: 2, mode: 'persona', persona: config, fromSave: { ...getState(), money: 1_000_000 } });
      expect(r.problems, p.id).toEqual([]);
      expect(r.career?.matches).toHaveLength(2);
      expect(TRAINING_FOCI).toContain(getState().training.focus);
      if (p.id === 'min-maxer') {
        expect(getState().facilities.length).toBeGreaterThan(0);
      }
      if (p.id === 'newcomer' || p.id === 'casual-weekly') {
        expect(getState().training.focus).toBe('balanced');
      }
    }
  }, 120_000);

  it('idle and managed remain usable and preserve the current save version', () => {
    for (const mode of ['idle', 'managed'] as const) {
      const r = runSoak({ seed: 101, seasons: 1, weeks: 3, mode });
      expect(r.problems).toEqual([]);
      expect(r.career).toBeUndefined();
      expect(getState().version).toBe(SAVE_VERSION);
    }
  }, 120_000);

  it('save round-trips install production-validated loads and count repairs or refusals', () => {
    createLegacyGame('Saves', 9); initLeague(getState());
    const s = getState();
    expect(careerRoundTrip(s, 1)).toMatchObject({ ok: true, repairs: [], changed: false });
    const repaired = careerRoundTrip({ ...s, lineup: { ...s.lineup, bench: [s.lineup.starters[0]!, 'gone'] } }, 1);
    expect(repaired.ok).toBe(true);
    expect(repaired.repairs.length).toBeGreaterThan(0);
    expect(getState().lineup.starters).toHaveLength(5);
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
      start: { bestFive: 55, rivalMean: 55, rivalRange: [50, 60] }, seasons: [], problems: [], ms: 0 };
    const baseline = makeBaseline([r], 'boundaries');
    expect(compareBaseline([{ ...r, liveRivals: true }], baseline).compared).toBe(0);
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
      start: { bestFive: 50, rivalMean: 50, rivalRange: [50, 60] }, seasons: [], problems: [], ms: 0 };
    const report = personaReport([r], { compared: 0, warnings: [] });
    expect(report).toContain('missed Have 4 facilities built');
    expect(report).not.toContain('sacked in a premiership season');
  });

  it('uses expected values for visible money, risk and temporary card effects', () => {
    expect(effectValue({ kind: 'money', amount: 1000 })).toBe(1000);
    expect(effectValue({ kind: 'chance', p: 0.25, hit: [{ kind: 'money', amount: -4000 }], hitNews: [] })).toBe(-1000);
    expect(effectValue({ kind: 'modifier', label: 'Rent', trigger: 'weekly', weeks: 3, effects: [{ kind: 'money', amount: 200 }] })).toBe(600);
  });

  it('flags offence and defence win-share outliers versus the rest', () => {
    const game = (win: boolean): CareerMatch => ({ season: 1, round: 1, kind: 'regular', forfeit: false, win, draw: false,
      tactics: { offence: win ? 'inside' : 'balanced', defence: 'man' }, opponent: { offence: 'balanced', defence: 'zone' } });
    const games = [...Array.from({ length: 10 }, () => game(true)), ...Array.from({ length: 10 }, () => game(false))];
    expect(outliers(games).every(o => o.warning)).toBe(true);
    expect(outliers(games.slice(0, 2))[0]?.warning).toBe(false);
    expect(outliers([{ ...game(true), kind: 'trial' }, { ...game(true), forfeit: true }])).toEqual([]);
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
    for (const word of ['Baseline warnings', 'Progression', 'unrecoverable', 'thrown ticks', 'Per career', 'unreached', 'weeks in debt', 'Balance flags']) expect(report).toContain(word);
    const checked = JSON.parse(readFileSync('src/qa/personas/baseline.json', 'utf8'));
    expect(checked.schema).toBe(1);
  }, 120_000);

  it('uses the real eight-minute match and spends stat points in character', () => {
    const match = measuredMatch();
    expect(match.quarters).toBe(4);
    expect(match.totalMinutes).toBeCloseTo(4 * match.quarterMinutes);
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
