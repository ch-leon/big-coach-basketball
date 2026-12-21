// tests/ui/screens/matchReport.test.ts — the match report at full time (N9.5):
// built from the MatchResult, it agrees with the score and the overlay's tallies.
import { describe, it, expect, vi } from 'vitest';
import { runMatch } from '../../../src/match/league/match';
import { buildNewGameState, getState, loadState, type Fixture } from '../../../src/core/state';
import { leagueFixtureView } from '../../../src/systems/leagueSeasonView';
import { fixtureBridge } from '../../../src/systems/competitionCalendar';
import { drawOpenCup } from '../../../src/systems/openCup';
import { cupDefinition } from '../../fixtures/competition';
import { competitionRewardPromiseId } from '../../../src/data/competitionRewards';
import { competitionHonours } from '../../../src/systems/competitionRewards';
import { matchCashQuote } from '../../../src/data/financeRules';
import { closeModal } from '../../../src/ui/dom';
import { stubDocument, type StubNode } from '../stubDom';
import { BONUS_TRY_MARK, openMatchReport, readMatchReportIncome, buildMatchReport, countUpValue, fullTimeStats, initials, injuryChip, ladderMove, planChangeLines, planChangesSummary, resultHeadline } from '../../../src/ui/screens/matchReport';
import { fmtPotmLine, fmtPotmShort } from '../../../src/ui/screens/potm';
import { playerOfTheMatch } from '../../../src/systems/stats';
import { summaryLines } from '../../../src/match/view/commentary';
import type { MatchEvent, MatchResult, TeamSheet } from '../../../src/sim/events';

const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;
const sheet = (id: string, name: string): TeamSheet => ({
  clubId: id,
  name,
  attack: 60,
  defense: 60,
  kicking: 60,
  fitness: 60,
  colors: ['#111', '#eee'],
  roster: POSITIONS.map((position, i) => ({ name: `${name} ${i}`, position, stats: { speed: 60, strength: 60, stamina: 50, handling: 60, kicking: 60, footyIQ: 60 } })),
});
const names = { player: 'Live Test FC', 'rival-gulls': 'Gulls' };
const fixture = { round: 3, homeId: 'player', awayId: 'rival-gulls' };

describe('match report (N9.5)', () => {
  const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
  const r = buildMatchReport(result, fixture, names, playerOfTheMatch(result, fixture.homeId, fixture.awayId));

  it('the score, a try line for every try, and the goals as kicked', () => {
    expect(r.title).toBe('Round 3 · Full time');
    expect([r.home.score, r.away.score]).toEqual([result.homeScore, result.awayScore]);
    // A line per scorer, a minute per try.
    const marks = (s: typeof r.home) => s.tries.flatMap(({ marks }) => marks);
    expect([marks(r.home).length, marks(r.away).length]).toEqual(result.stats.tries);
    const goals = (id: string) => result.events.filter((e) => e.teamId === id && (e.kind === 'conversion' || e.kind === 'penalty-goal'));
    expect(r.home.goals).toEqual({ made: goals('player').filter((e) => e.detail === 'good').length, taken: goals('player').length });
    // The points add up: tries (4 or 5), goals 2, field goals 1.
    const pts = (s: typeof r.home) => marks(s).reduce((a, t) => a + (t.endsWith(BONUS_TRY_MARK) ? 5 : 4), 0) + 2 * s.goals.made + s.fieldGoals;
    expect(pts(r.home)).toBe(result.homeScore);
    expect(pts(r.away)).toBe(result.awayScore);
  });

  it('marks a bonus-zone try by what it is, never a bare "(5)" that reads as a try count (#423)', () => {
    const ev = (t: number, detail?: string): MatchEvent => ({ t, kind: 'try', teamId: 'player', player: 'Deakin Whitbread', ...(detail ? { detail } : {}) });
    const four: MatchResult = { ...result, homeScore: 17, awayScore: 0, events: [ev(3), ev(7), ev(8), ev(9, 'bonus')] };
    const line = buildMatchReport(four, fixture, names, null).home.tries[0]!.marks.join(', ');
    expect(line).toMatch(/9' \(bonus\)$/);
    expect(line).not.toContain('(5)');
    expect(line.match(/\d+'/g)).toHaveLength(4);
  });

  it('joins a legacy try to its player’s ID only with a unique same-side sheet match', () => {
    const home = sheet(fixture.homeId, 'Home');
    const away = sheet(fixture.awayId, 'Away');
    const name = 'Alex King';
    home.roster![0] = { ...home.roster![0]!, id: 'a', name };
    away.roster![0] = { ...away.roster![0]!, id: 'a', name };
    const played: MatchResult = { ...result, homeScore: 8, awayScore: 4, events: [
      { t: 2, kind: 'try', teamId: home.clubId, player: name },
      { t: 3, kind: 'try', teamId: away.clubId, player: name, playerId: 'a' },
      { t: 4, kind: 'try', teamId: home.clubId, player: name, playerId: 'a' },
    ] };
    const historical = buildMatchReport(played, fixture, names, null);
    expect(historical.home.tries).toEqual([{ name, marks: ["2'"] }, { name, marks: ["4'"] }]);
    expect(historical.summary.join(' ')).not.toContain(name);
    const resolved = buildMatchReport(played, fixture, names, null, [], undefined, undefined, { home, away });
    expect(resolved.home.tries).toEqual([{ name, marks: ["2'", "4'"] }]);
    expect(resolved.away.tries).toEqual([{ name, marks: ["3'"] }]);
    expect(resolved.summary.join(' ')).toContain(name);

    home.bench = [{ ...home.roster![0]!, id: 'b' }];
    const ambiguous = buildMatchReport(played, fixture, names, null, [], undefined, undefined, { home, away });
    expect(ambiguous.home.tries).toEqual(historical.home.tries);
    expect(ambiguous.summary.join(' ')).not.toContain(name);
  });

  it('isolates right-to-left try-scorer names from their minutes and the goal tally (#624)', () => {
    const name = 'محمد بن عبد الرحمن';
    const evt = (t: number, kind: MatchEvent['kind'], player: string, detail?: string): MatchEvent =>
      ({ t, kind, teamId: 'player', player, ...(detail === undefined ? {} : { detail }) });
    const events = [evt(3, 'try', name), evt(7, 'try', 'Jack Taufa'), evt(17, 'try', name, 'bonus'),
      evt(4, 'conversion', name, 'good'), evt(8, 'conversion', name, 'bad')];
    stubDocument();
    try {
      const report = buildMatchReport({ ...result, homeScore: 15, awayScore: 0, events }, fixture, names, null);
      const tree = openMatchReport(report) as unknown as StubNode;
      const scoring = tree.querySelectorAll('.nrl-rp-detail')[0]!;
      expect(scoring.children.map(child => [child.tagName, child.textContent])).toEqual([
        ['BDI', name], ['BDI', 'Jack Taufa'],
      ]);
      expect(scoring.textContent).toBe(`Tries: ${name} 3', 17' (bonus) · Jack Taufa 7' · Goals 1/2`);
    } finally {
      closeModal();
      vi.unstubAllGlobals();
    }
  });

  it('shows resolved Card Week passes in the report with the actual runner, metres and spill', () => {
    const passer = { key: 'prop', name: 'Mo King', slot: 7 };
    const target = { key: 'fb', name: 'Kai West', slot: 0 };
    const fallback = { key: 'half', name: 'Joe Hart', slot: 5 };
    const events: MatchEvent[] = [
      { t: 2, teamId: fixture.homeId, kind: 'card-week-play', cardWeekPlay: {
        play: 'offload', outcome: 'carry', passer, support: target, target: fallback, receiver: fallback, matched: false, metres: 8, turnover: false,
      } },
      { t: 3, teamId: fixture.homeId, kind: 'card-week-play', cardWeekPlay: {
        play: 'offload', outcome: 'spill', passer, target, spilledBy: target, matched: true, turnover: true,
      } },
      { t: 4, teamId: fixture.homeId, kind: 'card-week-play', cardWeekPlay: {
        play: 'offload', outcome: 'no-release', passer, matched: false, turnover: false,
      } },
      { t: 5, teamId: fixture.homeId, kind: 'card-week-play', cardWeekPlay: {
        play: 'cut-out-winger', edge: 'right', outcome: 'carry', passer, target, receiver: fallback,
        matched: false, metres: -2, turnover: false,
      } },
    ];
    stubDocument();
    try {
      const report = buildMatchReport({ ...result, events }, fixture, names, null);
      const tree = openMatchReport(report) as unknown as StubNode;
      expect(tree.textContent).toContain('Card Week plays (3)');
      expect(tree.textContent).toContain('Kai West is the support option.');
      expect(tree.textContent).toContain('Right edge · Unpaired cut-out. Mo King aims the cut-out at Kai West.');
      expect(tree.textContent).toContain('Joe Hart gathers it and is driven back 2 m.');
      expect(tree.textContent).not.toContain('without getting an offload away');
      expect(tree.textContent).toContain('Mo King finds Joe Hart with the offload. Joe Hart makes 8 m.');
      expect(tree.textContent).toContain('Paired offload. Kai West spills Mo King’s offload. Opposition ball.');
      expect(tree.textContent).not.toContain('Kai West makes');
    } finally {
      closeModal();
      vi.unstubAllGlobals();
    }
  });

  it('the numbers match the overlay’s tallies, side by side', () => {
    const row = (label: string) => r.rows.find((x) => x.label === label)!;
    expect(row('Possession')).toMatchObject({ home: `${result.stats.possession[0]}%`, away: `${result.stats.possession[1]}%` });
    expect(row('Tackles')).toMatchObject({ home: String(result.stats.tackles[0]), away: String(result.stats.tackles[1]) });
    expect(row('Errors')).toMatchObject({ home: String(result.stats.errors[0]), away: String(result.stats.errors[1]) });
    expect(Number(row('Line breaks').home) + Number(row('Line breaks').away)).toBe(result.events.filter((e) => e.kind === 'break').length);
  });

  it('names the Player of the Match with his club', () => {
    expect(r.potm?.who).toMatch(/\((Live Test FC|Gulls)\)$/);
    expect(r.potm?.who.startsWith(r.potm.name)).toBe(true);
    expect(['Live Test FC', 'Gulls']).toContain(r.potm?.short);
    expect(r.round).toBe('Round 3');
  });

  it('carries the commentary’s summary (N15.2): the final whistle with the score, then the tries', () => {
    expect(r.summary).toEqual(summaryLines(result, { id: 'player', name: 'Live Test FC' }, { id: 'rival-gulls', name: 'Gulls' }));
    expect(r.summary.length).toBe(2);
    const [hi, lo] = [Math.max(result.homeScore, result.awayScore), Math.min(result.homeScore, result.awayScore)];
    expect(r.summary[0]).toContain(`${hi}–${lo}`);
  });

  it('says a final was won in golden point, or drawn and decided on seeding', () => {
    const ev = (kind: MatchEvent['kind'], detail?: string): MatchEvent => ({ t: 18, kind, teamId: 'player', ...(detail ? { detail } : {}) });
    const base: MatchResult = { ...result, homeScore: 12, awayScore: 12, events: [ev('full-time')] };
    expect(buildMatchReport(base, { ...fixture, round: 26 }, names, null).note).toBe('Drawn — Live Test FC through on seeding');
    expect(buildMatchReport(base, fixture, names, null).note).toBe('Drawn');
    const gp: MatchResult = { ...result, homeScore: 16, awayScore: 12, events: [ev('try'), ev('full-time', 'golden-point')] };
    expect(buildMatchReport(gp, { ...fixture, round: 27 }, names, null)).toMatchObject({ title: 'Grand Final · Full time', note: 'Won in golden point' });
  });

  it('lists the injured with their weeks, the calls that paid off, and short names over the numbers', () => {
    const hurt: MatchResult = { ...result, injuries: [{ teamId: 'rival-gulls', playerName: 'Gulls 7', weeks: 3 }, { teamId: 'player', playerName: 'Live Test FC 2', weeks: 1 }], calls: { made: [5, 0], paid: [2, 0] } };
    const rep = buildMatchReport(hurt, fixture, { ...names, 'rival-gulls': 'Geelong Gulls' }, null);
    expect(rep.away.injuries).toEqual(['Gulls 7 (3 weeks)']);
    expect(rep.home.injuries).toEqual(['Live Test FC 2 (1 week)']);
    expect(rep.rows.find((x) => x.label === 'Calls paid off')).toMatchObject({ home: '2/5', away: '0/0' });
    expect(buildMatchReport(result, fixture, names, null).rows.some((x) => x.label === 'Calls paid off')).toBe(result.calls !== undefined);
    expect(rep.away.short).toBe('Gulls');
    expect(rep.home.short).toBe('Live Test FC');
    const same = buildMatchReport(result, fixture, { player: 'Brisbane Larrikins', 'rival-gulls': 'Launceston Larrikins' }, null);
    expect([same.home.short, same.away.short]).toEqual(['Brisbane Larrikins', 'Launceston Larrikins']);
  });

  it('names a plan change with the short name (N14.1)', () => {
    expect(planChangeLines([
      { minute: 9, side: 'away', attack: 'expansive', defence: 'rush', at: 'half-time' },
      { minute: 14, side: 'home', attack: 'grind', defence: 'compressed', at: 'try' },
    ], { home: 'Larrikins', away: 'Gulls' })).toEqual([
      'Half-time: Gulls went Expansive · Rush.',
      'Minute 14: Larrikins went Tight · Compressed.',
    ]);
    const changed: MatchResult = {
      ...result,
      planChanges: [{ minute: 9, side: 'away', attack: 'expansive', defence: 'rush', at: 'half-time' }],
    };
    expect(buildMatchReport(changed, fixture, names, null).changes).toEqual(['Half-time: Gulls went Expansive · Rush.']);
    expect(buildMatchReport(result, fixture, names, null).changes).toEqual([]);
  });
});

describe('the report headline (#351 P2)', () => {
  it('your result in a word and the margin, home or away', () => {
    expect(resultHeadline({ id: 'player', score: 24 }, { id: 'rival-gulls', score: 12 })).toEqual({ text: 'WIN by 12', kind: 'win' });
    expect(resultHeadline({ id: 'rival-gulls', score: 24 }, { id: 'player', score: 20 })).toEqual({ text: 'LOSS by 4', kind: 'loss' });
    expect(resultHeadline({ id: 'player', score: 10 }, { id: 'rival-gulls', score: 10 })).toEqual({ text: 'DRAW', kind: 'draw' });
  });

  it('none for a match the player is not in; the built report carries it', () => {
    expect(resultHeadline({ id: 'rival-a', score: 4 }, { id: 'rival-b', score: 0 })).toBeNull();
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const r = buildMatchReport(result, fixture, names, null);
    expect(r.headline?.kind).toBe(result.homeScore > result.awayScore ? 'win' : result.homeScore < result.awayScore ? 'loss' : 'draw');
  });

  it('the plan changes fold under one line that counts them (#351 P0)', () => {
    expect(planChangesSummary(2)).toBe('Plan changes (2)');
  });
});

describe('the full-time card (3s)', () => {
  it('a two-letter badge for the Player of the Match', () => {
    expect(initials('Brayden Naden')).toBe('BN');
    expect(initials('Jett Van Der Berg')).toBe('JB');
    expect(initials('Madonna')).toBe('MA');
    expect(initials('  ')).toBe('?');
  });
  it('takes the badge by letter, not by UTF-16 unit (#616)', () => {
    expect(initials('🦊 Fox')).toBe('FO'); // the emoji is no word: one word, its first two letters
    expect(initials('Jo')).toBe('JO');
    expect(initials('王秀英')).toBe('王秀');
    expect(initials('Tāne 🏉 Whakarua')).toBe('TW');
    expect(initials('🦊 🏉')).toBe('?');
    expect(initials("O'Neill 9")).toBe('O9');
  });
  it('his line leaves out the noughts', () => {
    const p = { name: 'Brayden Naden', teamId: 'player', score: 9, tries: 1, tackles: 31, lineBreaks: 0 };
    expect(fmtPotmShort(p)).toBe('1 try, 31 tackles');
    expect(fmtPotmShort({ ...p, tries: 0, tackles: 0 })).toBe('0 tackles');
    expect(fmtPotmLine(p)).toBe('1 try · 31 tackles · 0 line breaks');
  });
  it('an injury chip by surname, and the ladder move', () => {
    expect(injuryChip('Dane Webb', 2)).toBe('Webb injured 2 wk');
    expect(ladderMove(5, 4)).toEqual({ from: '5th', to: '4th' });
    expect(ladderMove(3, 3)).toEqual({ held: '3rd' });
  });
});

describe('the full-time card occasion (#640)', () => {
  it('the score counts up from nothing to the exact final, never past it', () => {
    expect(countUpValue(24, 0)).toBe(0);
    expect(countUpValue(24, 1)).toBe(24);
    expect(countUpValue(24, 1.7)).toBe(24);
    let last = 0;
    for (let p = 0; p <= 1; p += 0.05) {
      const v = countUpValue(24, p);
      expect(v).toBeGreaterThanOrEqual(last);
      expect(v).toBeLessThanOrEqual(24);
      last = v;
    }
    expect(countUpValue(0, 0.5)).toBe(0);
  });

  it('three stat rows, the player\u2019s side first', () => {
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const r = buildMatchReport(result, fixture, names, null);
    const rows = fullTimeStats(r, result);
    expect(rows.map((x) => x.label)).toEqual(['Possession', 'Line breaks', 'Tries']);
    expect(rows[0]).toMatchObject({ first: `${result.stats.possession[0]}%`, second: `${result.stats.possession[1]}%` });
    expect([rows[2]!.first, rows[2]!.second]).toEqual(result.stats.tries.map(String));
    // Away: the player's club is first, so the pairs swap.
    const away = { round: 3, homeId: 'rival-gulls', awayId: 'player' };
    const ra = buildMatchReport(result, away, names, null);
    expect(fullTimeStats(ra, result)[0]).toMatchObject({ first: `${result.stats.possession[1]}%`, second: `${result.stats.possession[0]}%` });
  });
});

import { competitions } from '../../data/leagueCareerFixtures';

describe('saved League match reports', () => {
  it.each(['higher-seed', 'seeded-draw', 'forfeit'] as const)('uses saved dates, stage and official %s winner', decider => {
    const instance = competitions().instances[0]!;
    const f = instance.fixtures[2]!;
    f.homeId = 'player'; f.awayId = 'rival-gulls';
    f.result = { homeScore: decider === 'forfeit' ? 0 : 12, awayScore: 12, winnerId: f.awayId, decider };
    const saved = leagueFixtureView(instance, f);
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const report = buildMatchReport({ ...result, ...f.result }, saved.bridge, names, null, [], saved);
    expect(report.round).toBe('Week 5 · Finals');
    expect(report.headline?.kind).toBe('loss');
    expect(report.note).toContain('Gulls'); expect(report.note).toContain(decider.replace(/-/g, ' '));
    expect(report.regularLeagueMatch).toBe(false);
    expect(report.finals).toMatchObject({ round: 'Grand Final', outcome: 'Grand Final runners-up', won: false });
    expect(report.note).not.toContain('Live Test FC through');
    const regular = leagueFixtureView(instance, instance.fixtures[0]!);
    expect(buildMatchReport(result, regular.bridge, names, null, [], regular).regularLeagueMatch).toBe(true);
  });

  it('sends a 25–0 Semi Final winner to the Grand Final and celebrates the declared title winner', () => {
    const instance = competitions().instances[0]!;
    const finalStage = instance.definition.stages.find(s => s.kind === 'knockout')!;
    finalStage.rounds = 2;
    const match = instance.fixtures[2]!;
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    match.homeId = 'player'; match.awayId = 'rival-gulls';
    match.result = { homeScore: 25, awayScore: 0, winnerId: 'player', decider: 'score' };
    const report = () => {
      const view = leagueFixtureView(instance, match);
      return buildMatchReport(result, view.bridge, names, null, [], view);
    };
    expect(report().finals).toMatchObject({ round: 'Semi Final', outcome: 'Through to the Grand Final', endsSeason: false });
    match.round = 2;
    expect(report().finals).toMatchObject({ round: 'Grand Final', outcome: 'Premiership won!', endsSeason: true });
  });
});

describe('settled match payments', () => {
  it.each(['home', 'away'] as const)('reopens the neutral report for the %s club using saved gate and prize receipts', side => {
    const state = buildNewGameState('Live Test FC', 11);
    const definition = cupDefinition('au');
    definition.id = 'au:open-cup';
    definition.stages[0]!.slotIds = [7, 19];
    const { instance } = drawOpenCup({
      definition, season: 1, seed: 4, clubIds: ['player', 'rival-gulls'], currentSlot: 1,
    });
    const actual = instance.fixtures[0]!;
    actual.status = 'completed';
    actual.homeId = side === 'home' ? 'player' : 'rival-gulls';
    actual.awayId = side === 'away' ? 'player' : 'rival-gulls';
    actual.result = { homeScore: side === 'home' ? 20 : 4, awayScore: side === 'away' ? 20 : 4, winnerId: 'player', decider: 'score' };
    const accepted = fixtureBridge({ instance, fixture: actual });
    const base = 7_500;
    const ordinary = matchCashQuote({ matchBase: base, kind: 'played', venue: 'neutral', result: 'win' });
    const other = matchCashQuote({ matchBase: base, kind: 'played', venue: 'neutral', result: 'loss' });
    state.matchIncome = [{
      id: 'ordinary', season: 1, fixture: accepted, matchBase: base, kind: 'played', neutral: true,
      homeSponsor: 0, awaySponsor: 0, homeStand: 0, receipt: { home: side === 'home' ? ordinary : other, away: side === 'away' ? ordinary : other },
    }];
    const { id, competitionId, stageId, slot, round, homeId, awayId } = accepted;
    const { neutral } = actual;
    state.competitionRewards = [{
      id: competitionRewardPromiseId(1, competitionId!, id!), version: 1, season: 1, instanceId: competitionId!, fixtureId: id!,
      definitionId: definition.id, definitionName: definition.name, definitionVersion: definition.version,
      stageId: stageId!, round, slot: slot!, homeId, awayId, neutral, status: 'settled', matchBase: base,
      policies: [{ policy: {
        id: 'cash', kind: 'cash', stageId: stageId!, round, basis: 'fixture-match-base', matchBaseMultiplier: 5,
        execution: { version: 1, eligibility: 'played', recipient: 'winner', repeat: 'each-outcome', trigger: 'round-win' },
      }, cash: 37_500 }],
      resolution: { kind: 'result', result: actual.result },
      receipts: [
        { id: 'cash', outcomeId: 'win', policyId: 'cash', clubId: 'player', kind: 'cash', delta: 37_500 },
        { id: 'rep', outcomeId: 'win', policyId: 'rep', clubId: 'player', kind: 'reputation',
          advertisedDelta: 1, delta: 0, reputationBefore: 100, reputationAfter: 100 },
        { id: 'title', outcomeId: 'title', policyId: 'honour', clubId: 'player', kind: 'honour',
          title: 'Open Cup', squad: { clubId: 'player', clubName: state.clubName, players: [{ id: 'p1', name: 'Final Winner' }] } },
      ],
    }];
    const saved = leagueFixtureView(instance, actual);
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const original = structuredClone(state);
    const trophies = competitionHonours(original, state.clubId);
    expect(trophies).toHaveLength(1);
    stubDocument();
    try {
      loadState(state);
      for (let i = 0; i < 2; i++) {
        const income = readMatchReportIncome(getState(), saved);
        const report = buildMatchReport(result, accepted, names, null, [], saved, income);
        expect(report.payments?.ordinary).toEqual(ordinary);
        expect(report.payments?.cup).toMatchObject({ matchBase: base, quotedCash: 37_500, cash: 37_500, reputation: 0, advertisedReputation: 1 });
        const modal = openMatchReport(report) as unknown as StubNode;
        const payment = modal.querySelector('[data-match-payment="ordinary"]')!;
        const gate = '$' + ordinary.home.toLocaleString('en-US');
        expect(ordinary.home).toBeGreaterThan(0);
        expect(payment.words()).toContain('Gate receipts');
        expect(payment.words()).toContain(gate);
        expect(payment.words()).not.toContain('Home income');
        const prize = modal.querySelector('[data-match-payment="cup"]')!;
        expect(prize.words()).toMatch(/Extra Open Cup prize.*Cash received.*\$37,500.*Base payment for this match.*\$7,500/);
        closeModal();
        expect(getState()).toEqual(original);
        expect(competitionHonours(getState(), state.clubId)).toEqual(trophies);
      }
    } finally {
      closeModal();
      vi.unstubAllGlobals();
    }
    const different: Fixture = { ...accepted, slot: slot! + 1 };
    expect(readMatchReportIncome({ ...state, matchIncome: [{ ...state.matchIncome[0]!, fixture: different }] }, saved)?.ordinary).toBeUndefined();
  });
});

describe('named sponsors on the match report (#1020)', () => {
  it('lists each sponsor\'s payment by name, from the receipt, and counts them in the total', () => {
    const state = buildNewGameState('Live Test FC', 11);
    const definition = cupDefinition('au');
    definition.id = 'au:open-cup';
    definition.stages[0]!.slotIds = [7, 19];
    const { instance } = drawOpenCup({ definition, season: 1, seed: 4, clubIds: ['player', 'rival-gulls'], currentSlot: 1 });
    const actual = instance.fixtures[0]!;
    actual.status = 'completed'; actual.homeId = 'player'; actual.awayId = 'rival-gulls';
    actual.result = { homeScore: 20, awayScore: 4, winnerId: 'player', decider: 'score' };
    const accepted = fixtureBridge({ instance, fixture: actual });
    const quote = matchCashQuote({ matchBase: 8_000, kind: 'played', venue: 'home', result: 'win' });
    const other = matchCashQuote({ matchBase: 8_000, kind: 'played', venue: 'home', result: 'loss' });
    const record = { id: 'ordinary', season: 1, fixture: accepted, matchBase: 8_000, kind: 'played' as const, neutral: false,
      homeSponsor: 0 as const, awaySponsor: 0 as const, homeStand: 0 as const };
    const sponsors = [{ id: 'dazzasUtes' as const, amount: 160 }, { id: 'wanderingDimSim' as const, amount: 320 }];
    state.matchIncome = [{ ...record, sponsors: ['dazzasUtes', 'wanderingDimSim'], receipt: { home: quote, away: other, sponsors } }];
    const saved = leagueFixtureView(instance, actual);
    const income = readMatchReportIncome(state, saved);
    expect(income?.sponsors).toEqual(sponsors);
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    stubDocument();
    try {
      const modal = openMatchReport(buildMatchReport(result, accepted, names, null, [], saved, income)) as unknown as StubNode;
      const text = modal.querySelector('[data-match-payment="ordinary"]')!.words();
      expect(text).toContain('Dazza\'s Discount Utes');
      expect(text).toContain('$160');
      expect(text).toContain('The Wandering Dim Sim');
      expect(text).toContain('$320');
      expect(text).toContain('$' + (quote.total + 480).toLocaleString('en-US'));
    } finally { closeModal(); vi.unstubAllGlobals(); }
    // The pizza shop's line carries its feed (#1021); the others are cash alone.
    stubDocument();
    try {
      const fed = { ...income!, sponsors: [...sponsors, { id: 'dummyHalfPizza' as const, amount: 400 }] };
      const modal = openMatchReport(buildMatchReport(result, accepted, names, null, [], saved, fed)) as unknown as StubNode;
      const text = modal.querySelector('[data-match-payment="ordinary"]')!.words();
      expect(text).toContain('$400 and 3 Protein');
      expect(text.match(/Protein/g)).toHaveLength(1);
    } finally { closeModal(); vi.unstubAllGlobals(); }
    // A receipt without sponsors, as every older save has, shows none.
    state.matchIncome = [{ ...record, receipt: { home: quote, away: other } }];
    expect(readMatchReportIncome(state, saved)?.sponsors).toBeUndefined();
  });
});


describe('What won it (#1585)', () => {
  const base = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
  const { whatWon: _none, ...plain } = base;
  const won: NonNullable<MatchResult['whatWon']> = {
    traits: [{ side: 'home', player: 'Live Test FC 1', trait: 'Dancing Feet I', count: 6 }],
    specials: [
      { side: 'home', player: 'Live Test FC 7', special: 'posts-charge', byCoach: true, cameOff: true },
      { side: 'away', player: 'Gulls 7', special: 'posts-charge', byCoach: false, cameOff: true },
    ],
  };
  const sheets = { home: sheet('player', 'Live Test FC'), away: sheet('rival-gulls', 'Gulls') };
  const open = (result: MatchResult, withSheets = true): StubNode => {
    stubDocument();
    return openMatchReport(buildMatchReport(result, fixture, names, null, [], undefined, undefined, withSheets ? sheets : undefined)) as unknown as StubNode;
  };

  it('has no section, not an empty one, when nothing was credited and nothing came off', () => {
    expect(buildMatchReport(plain, fixture, names, null).whatWon).toBeUndefined();
    const modal = open(plain);
    try {
      expect(modal.querySelector('[data-what-won-it]')).toBeNull();
      expect(modal.words()).not.toContain('What won it');
      expect(modal.words()).not.toContain('What cost it');
    } finally { closeModal(); vi.unstubAllGlobals(); }
  });

  it('shows the coach’s special, then the top trait, and the rival’s special as What cost it', () => {
    const r = buildMatchReport({ ...base, whatWon: won }, fixture, names, null, [], undefined, undefined, sheets);
    expect(r.whatWon!.won.map((x) => x.kind)).toEqual(['special', 'trait']);
    expect(r.whatWon!.cost).toHaveLength(1);
    const modal = open({ ...base, whatWon: won });
    try {
      const text = modal.querySelector('[data-what-won-it]')!.words();
      expect(text).toContain('What won it');
      expect(text).toContain('Came off · your call');
      expect(text.indexOf('Posts charge')).toBeLessThan(text.indexOf('Dancing Feet I'));
      expect(text).toContain('What cost it');
      expect(text.indexOf('What cost it')).toBeGreaterThan(text.indexOf('Fired 6 times'));
      // After the lessons and before the two sides.
      const all = modal.words();
      expect(all.indexOf('What won it')).toBeLessThan(all.indexOf(`${r.home.name} ★`));
    } finally { closeModal(); vi.unstubAllGlobals(); }
  });

  it('is the same with no kick-off sheets held, only without the faces', () => {
    const a = buildMatchReport({ ...base, whatWon: won }, fixture, names, null, [], undefined, undefined, sheets).whatWon!;
    const b = buildMatchReport({ ...base, whatWon: won }, fixture, names, null).whatWon!;
    expect(b.won.map((x) => [x.name, x.verdict, x.line])).toEqual(a.won.map((x) => [x.name, x.verdict, x.line]));
  });
});

// #1713: the full-time card's club names read whole on a phone. The vitest env has no
// layout, so these pin the CSS text; the WebKit screens run measures long names on the card.
describe('full-time club names', () => {
  /** Every declaration block for `.nrl-ft-club` in `css`, media queries included. */
  const clubRules = (css: string): string[] =>
    [...css.matchAll(/([^{}]*\.nrl-ft-club[^{}]*)\{([^}]*)\}/g)].map((m) => m[2]!);

  it('wraps a long name rather than ending it in an ellipsis', async () => {
    const { REPORT_CSS } = await import('../../../src/ui/screens/matchReport');
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const ladder = readFileSync(join(__dirname, '../../../src/ui/screens/fullTimeLadder.css'), 'utf8');
    const rules = [...clubRules(REPORT_CSS), ...clubRules(ladder)];
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule).not.toMatch(/ellipsis|nowrap|line-clamp|overflow:\s*hidden/);
    }
    expect(clubRules(REPORT_CSS).join(' ')).toMatch(/overflow-wrap:\s*anywhere/);
    // The score keeps its width and each side gets half of what is left.
    expect(REPORT_CSS).toMatch(/\.nrl-ft-score\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  });
});
