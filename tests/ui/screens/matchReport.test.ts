// tests/ui/screens/matchReport.test.ts — the match report at full time (N9.5):
// built from the MatchResult, it agrees with the score and the overlay's tallies.
import { describe, it, expect, vi } from 'vitest';
import { runMatch } from '../../../src/match/club/match';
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
import { openMatchReport, readMatchReportIncome, buildMatchReport, countUpValue, initials, injuryChip, ladderMove, resultHeadline } from '../../../src/ui/screens/matchReport';
import { fmtPotmLine, fmtPotmShort } from '../../../src/ui/screens/potm';
import { playerOfTheMatch } from '../../../src/systems/stats';
import { paperNames } from '../../../src/match/hoops/words/teamNames';
import { matchSummary } from '../../../src/ui/matchSummary';
import type { MatchResult, TeamSheet } from '../../../src/sim/events';

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
const sheet = (id: string, name: string): TeamSheet => ({
  clubId: id,
  name,
  attack: 60,
  defense: 60,
  shooting: 60,
  fitness: 60,
  colors: ['#111', '#eee'],
  roster: POSITIONS.map((position, i) => ({ name: `${name} ${i}`, position, stats: { speed: 60, strength: 60, stamina: 50, handling: 60, shooting: 60, hoopsIQ: 60 } })),
});
const names = { player: 'Live Test FC', 'rival-gulls': 'Gulls' };
const fixture = { round: 3, homeId: 'player', awayId: 'rival-gulls' };

describe('match report (N9.5)', () => {
  const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
  const r = buildMatchReport(result, fixture, names, playerOfTheMatch(result));

  it('the score and each side’s top scorers, best first', () => {
    expect(r.title).toBe('Round 3 · Full time');
    expect([r.home.score, r.away.score]).toEqual([result.homeScore, result.awayScore]);
    for (const s of [r.home, r.away]) {
      const points = result.players.filter((p) => p.teamId === s.id).map((p) => p.points).sort((a, b) => b - a);
      expect(s.scorers.map((p) => p.points)).toEqual(points.filter((p) => p > 0).slice(0, 3));
      expect(points.reduce((a, b) => a + b, 0)).toBe(s.score);
    }
  });

  it('the numbers match the overlay’s tallies, side by side', () => {
    const row = (label: string) => r.rows.find((x) => x.label === label)!;
    for (const [label, key] of [['Rebounds', 'rebounds'], ['Assists', 'assists'], ['Turnovers', 'turnovers'], ['Fouls', 'fouls']] as const) {
      expect(row(label)).toMatchObject({ home: String(result.stats.home[key]), away: String(result.stats.away[key]) });
    }
    expect(row('Threes').home).toBe(`${result.stats.home.threesMade}/${result.stats.home.threesTaken}`);
  });

  it('names the Player of the Match with his club', () => {
    expect(r.potm?.who).toMatch(/\((Live Test FC|Gulls)\)$/);
    expect(r.potm?.who.startsWith(r.potm.name)).toBe(true);
    expect(['Test FC', 'Gulls']).toContain(r.potm?.short);
    expect(r.round).toBe('Round 3');
  });

  it('tells the story of the match, starting with who won', () => {
    expect(r.summary).toEqual(matchSummary(result, r.home, r.away));
    expect(r.summary.length).toBeGreaterThanOrEqual(2);
    expect(r.summary[0]!.startsWith(result.homeScore > result.awayScore ? 'Test FC' : 'Gulls')).toBe(true);
  });

  it('prints the Monday back page on the match, the same each time, instead of the short summary (#149)', () => {
    const again = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    expect(result.page!.headline).toBeTruthy();
    expect(paperNames({ home: 'Dubbo Diggers', away: 'Live Test FC' })).toEqual({ home: 'Diggers', away: 'Test FC' });
    expect(paperNames({ home: 'Ballina Big Prawns', away: 'Kingaroy Peanuts' })).toEqual({ home: 'Big Prawns', away: 'Peanuts' });
    expect(paperNames({ home: 'Redcliffe Reapers', away: 'Bendigo Reapers' })).toEqual({ home: 'Redcliffe Reapers', away: 'Bendigo Reapers' });
    expect(result.page!.story.length).toBeGreaterThanOrEqual(3);
    expect(again.page).toEqual(result.page);
    const [hi, lo] = [Math.max(result.homeScore, result.awayScore), Math.min(result.homeScore, result.awayScore)];
    expect(result.page!.story[0]).toContain(`${hi}–${lo}`);
    expect(result.page!.story.join(' ')).toMatch(/Test FC|Gulls/);
    stubDocument();
    try {
      const body = openMatchReport(r) as unknown as StubNode;
      expect(body.querySelector('.hr-head')?.textContent).toBe(result.page!.headline);
      for (const line of result.page!.story) expect(body.words()).toContain(line);
      expect(body.querySelector('.nrl-report-summary')).toBeNull();
      closeModal();
    } finally { vi.unstubAllGlobals(); }
  });

  it('calls a beaten side the favourite only when its whole five can be rated', () => {
    const upset = /better side on paper|not meant to win|form guide|bigger names/;
    const told = (men: number) => [1, 2, 3, 4, 5, 6].map((seed) => {
      const fancied = { ...sheet('player', 'Reapers'), attack: 90, defense: 90 };
      const m = runMatch({ ...fancied, roster: fancied.roster!.slice(0, men) }, sheet('rival-gulls', 'Gulls'), { seed });
      return { lost: m.homeScore < m.awayScore, upset: upset.test(m.page!.story[0]!) };
    });
    const full = told(5), short = told(1);
    expect(full.some((m) => m.lost)).toBe(true);
    expect(full.map((m) => m.upset)).toEqual(full.map((m) => m.lost));
    expect(short.some((m) => m.lost)).toBe(true);
    expect(short.some((m) => m.upset)).toBe(false);
  });

  it('still finishes the match when a saved club name is blank, without a back page', () => {
    const m = runMatch(sheet('player', ' '), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    expect(m.page).toBeUndefined();
    expect([m.homeScore, m.awayScore]).toEqual([result.homeScore, result.awayScore]);
  });

  it('does without the back page on a result that has none', () => {
    const { page: _page, ...old } = result;
    expect(buildMatchReport(old, fixture, names, null).page).toBeUndefined();
  });

  it('lists the injured with their weeks, and short names over the numbers', () => {
    const hurt: MatchResult = { ...result, injuries: [{ teamId: 'rival-gulls', playerName: 'Gulls 7', weeks: 3 }, { teamId: 'player', playerName: 'Live Test FC 2', weeks: 1 }] };
    const rep = buildMatchReport(hurt, fixture, { ...names, 'rival-gulls': 'Geelong Gulls' }, null);
    expect(rep.away.injuries).toEqual(['Gulls 7 (3 weeks)']);
    expect(rep.home.injuries).toEqual(['Live Test FC 2 (1 week)']);
    expect(rep.away.short).toBe('Gulls');
    expect(rep.home.short).toBe('Test FC');
    const same = buildMatchReport(result, fixture, { player: 'Brisbane Larrikins', 'rival-gulls': 'Launceston Larrikins' }, null);
    expect([same.home.short, same.away.short]).toEqual(['Brisbane Larrikins', 'Launceston Larrikins']);
  });
});

describe('the report headline (#351 P2)', () => {
  it('your result in a word and the margin, home or away', () => {
    expect(resultHeadline({ id: 'player', score: 24 }, { id: 'rival-gulls', score: 12 })).toEqual({ text: 'WIN by 12', kind: 'win' });
    expect(resultHeadline({ id: 'rival-gulls', score: 24 }, { id: 'player', score: 20 })).toEqual({ text: 'LOSS by 4', kind: 'loss' });
    expect(resultHeadline({ id: 'player', score: 10 }, { id: 'rival-gulls', score: 10 })).toBeNull();
  });

  it('none for a match the player is not in; the built report carries it', () => {
    expect(resultHeadline({ id: 'rival-a', score: 4 }, { id: 'rival-b', score: 0 })).toBeNull();
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const r = buildMatchReport(result, fixture, names, null);
    expect(r.headline?.kind).toBe(result.homeScore > result.awayScore ? 'win' : 'loss');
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
    const p = { name: 'Brayden Naden', teamId: 'player', score: 9, points: 21, rebounds: 8, assists: 0 };
    expect(fmtPotmShort(p)).toBe('21 points, 8 rebounds');
    expect(fmtPotmLine(p)).toBe('21 points · 8 rebounds · 0 assists');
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
});

import { competitions } from '../../data/leagueCareerFixtures';

describe('saved League match reports', () => {
  it.each(['score', 'forfeit'] as const)('uses saved dates, stage and official %s winner', decider => {
    const instance = competitions().instances[0]!;
    const f = instance.fixtures[2]!;
    f.homeId = 'player'; f.awayId = 'rival-gulls';
    f.result = { homeScore: decider === 'forfeit' ? 0 : 12, awayScore: 20, winnerId: f.awayId, decider };
    const saved = leagueFixtureView(instance, f);
    const result = runMatch(sheet('player', 'Live Test FC'), sheet('rival-gulls', 'Gulls'), { seed: 11 });
    const report = buildMatchReport({ ...result, ...f.result }, saved.bridge, names, null, [], saved);
    expect(report.round).toBe('Week 5 · Finals');
    expect(report.headline?.kind).toBe('loss');
    if (decider === 'forfeit') expect(report.note).toMatch(/Gulls.*forfeit/); else expect(report.note).toBe('');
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
    expect(report().finals).toMatchObject({ round: 'Grand Final', outcome: 'Title won!', endsSeason: true });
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
      const fed = { ...income!, sponsors: [...sponsors, { id: 'noLookPizza' as const, amount: 400 }] };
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
