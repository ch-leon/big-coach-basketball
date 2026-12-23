vi.mock('../../src/art/coachFace', () => ({ coachFaceDataUrl: () => 'data:image/png;base64,face' }));
import { vi, afterEach } from 'vitest';
import { coachDocument } from './coachDom';
import type { StubNode } from './stubDom';
import { closeModal } from '../../src/ui/dom';
import { fatigueCrossingLines, initWeekSummary, openWeekSummary } from '../../src/ui/weekSummary';
import { coachSays } from '../../src/ui/coachSays';
import { summaryRemark, SUMMARY_REMARKS } from '../../src/ui/coachVoice';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  weekSummary, weekSnapshot, weekLevelUps, boardMood, capList, sidelineLines, fmtSigned, summaryCanShow, SIDELINE_MAX,
  type WeekSnapshot, type WeekStart,
} from '../../src/ui/weekSummary';
import { createNewGame, getState, newCardWeek, setState, FINANCE_LINES, type FinanceLine, type PlayerStats } from '../../src/core/state';
import { applyMatchWeeklyFatigue, recoverWeeklyFatigue } from '../../src/systems/weeklyFatigue';
import { initLeague } from '../../src/systems/fixtures';
import { awardXp } from '../../src/systems/training';
import { bus } from '../../src/core/events';
import { BOARD, PROGRESSION } from '../../src/config';
import { competitions, progress } from '../data/leagueCareerFixtures';
import type { ClubLoopPayment } from '../../src/systems/clubLoop';

beforeEach(() => bus.clear());

const stats = (over: Partial<PlayerStats> = {}): PlayerStats => ({ speed: 50, strength: 50, stamina: 50, handling: 50, kicking: 50, footyIQ: 50, ...over });
const lines = (over: Partial<Record<FinanceLine, number>> = {}): Record<FinanceLine, number> =>
  ({ ...(Object.fromEntries(FINANCE_LINES.map((l) => [l, 0])) as Record<FinanceLine, number>), ...over });
const man = (id: string, over: Partial<WeekSnapshot['squad'][number]> = {}): WeekSnapshot['squad'][number] =>
  ({ id, name: `Player ${id}`, age: 23, xp: 0, level: 1, unspentPoints: 0, pointBlock: null, stats: stats(), injuredWeeks: 0, suspendedWeeks: 0, ...over });

const snap = (over: Partial<WeekSnapshot> = {}): WeekSnapshot => ({
  season: 1, week: 5, squad: [], finance: [{ season: 1, lines: lines() }], boardPatience: BOARD.MAX_PATIENCE, board: null, ...over,
});

describe('weekStart level-ups', () => {
  it('takes every returning player who gained a level, including players on auto-spend', () => {
    const before = snap({ squad: [man('a'), man('b', { level: 3 }), man('c')] });
    const after = snap({ squad: [man('a', { level: 2, unspentPoints: 1 }), man('b', { level: 4, unspentPoints: 0 }), man('new', { level: 2 }), man('c')] });
    expect(weekLevelUps(before, after).map(p => [p.id, p.unspentPoints])).toEqual([['a', 1], ['b', 0]]);
  });
});

describe('weekSummary: development', () => {
  it('groups rating changes with the player’s new level and keeps partial gains visible', () => {
    const before = snap({ squad: [man('a'), man('b'), man('c')] });
    const after = snap({
      week: 6,
      squad: [
        man('a', { level: 2, stats: stats({ speed: 51, strength: 50.3 }) }),
        man('b', { stats: stats({ footyIQ: 50.8 }) }),
        man('c', { stats: stats({ handling: 52.25, stamina: 49.7 }) }), // a veteran's decline is not a gain
      ],
    });
    const v = weekSummary(before, after);
    expect(v.title).toBe('Week 5');
    expect(v.weeks).toBe(1);
    expect(v.development).toEqual([
      'Player c · Handling 50 → 52',
      'Player a · Reached Level 2 · Speed 50 → 51 · Strength +0.3',
      'Player b · Footy IQ 50 → 51',
    ]);
  });

  it('skips men signed since the last card and gains that round to nothing', () => {
    const v = weekSummary(snap({ squad: [man('a')] }), snap({ week: 6, squad: [
      man('a', { stats: stats({ speed: 50.04 }) }), man('new', { xp: 80, level: 5, unspentPoints: 4, stats: stats({ speed: 90 }) }),
    ] }));
    expect(v.development).toEqual([]);
    expect(v.topXp).toBeUndefined();
  });

  it('shows new spendable points first and explains when points are banked', () => {
    const v = weekSummary(snap({ squad: [man('a'), man('b'), man('c', { unspentPoints: 1 }), man('d')] }), snap({
      week: 6,
      squad: [
        man('a', { level: 2, unspentPoints: 1, pointBlock: 'at-ceiling' }),
        man('b', { level: 2, unspentPoints: 1 }),
        man('c', { unspentPoints: 1 }),
        man('d', { level: 3, unspentPoints: 2, pointBlock: 'away' }),
      ],
    }));
    expect(v.development).toEqual([
      'Player b · Reached Level 2 · 1 stat point ready to spend',
      'Player a · Reached Level 2 · 1 stat point banked · All stats at ceiling',
      'Player d · Reached Level 3 · 2 stat points banked until return',
    ]);
  });

  it('reports a visible rating change even if the underlying gain is smaller than a tenth', () => {
    const before = snap({ squad: [man('a', { stats: stats({ speed: 50.49 }) })] });
    const after = snap({ week: 6, squad: [man('a', { stats: stats({ speed: 50.51 }) })] });
    expect(weekSummary(before, after).development).toEqual(['Player a · Speed 50 → 51']);
  });
});

describe('weekly Development XP (#951)', () => {
  afterEach(() => { closeModal(); vi.unstubAllGlobals(); });

  function developmentLines(v: ReturnType<typeof weekSummary>): string[] {
    coachDocument();
    const card = openWeekSummary(v, { onAdvance: vi.fn() }) as unknown as StubNode;
    const training = card.querySelectorAll('.nrl-summary-sec').find(n => n.textContent.startsWith('Development'))!;
    return training.children.filter(n => n.tagName === 'P').map(n => n.textContent);
  }

  it('names the highest XP earner without a stat gain, choosing the youngest on a tie', () => {
    const squad = [man('old', { xp: 30 }), man('young', { age: 20, xp: 60 }), man('younger', { age: 19, xp: 85 })];
    const before = snap({ squad });
    const after = snap({ week: 6, squad: squad.map((p, i) => ({ ...p, xp: p.xp + (i === 2 ? 8 : 12.6) })) });
    const v = weekSummary(before, after);
    expect(v.development).toEqual([]);
    expect(developmentLines(v)).toEqual(['Player young +12.6 XP · 60 → 72.6/100']);
  });

  it('counts XP through a level-up and shows the rating change', () => {
    const before = snap({ squad: [man('a', { xp: 94 })] });
    const after = snap({ week: 6, squad: [man('a', { xp: 6, level: 2, stats: stats({ speed: 51 }) })] });
    expect(developmentLines(weekSummary(before, after))).toEqual([
      'Player a +12 XP · 94 → 6/100', 'Player a · Reached Level 2 · Speed 50 → 51',
    ]);
  });

  it('reports a level-up and the point ready to spend', () => {
    const before = snap({ squad: [man('a', { xp: 94 })] });
    const after = snap({ week: 6, squad: [man('a', { xp: 6, level: 2, unspentPoints: 1 })] });
    expect(developmentLines(weekSummary(before, after))).toEqual([
      'Player a +12 XP · 94 → 6/100', 'Player a · Reached Level 2 · 1 stat point ready to spend',
    ]);
  });

  it('adds XP across the whole fast-forward, including more than one level', () => {
    const state = createNewGame('Test Club', 1);
    const player = { ...state.squad[0]!, name: 'Player a', age: 23, traits: [], xp: 90, level: 1 };
    const start = { ...state, week: 5, squad: [player] };
    const end = [60, 60, 60].reduce((p, weeklyXp) => awardXp(p, weeklyXp), player);
    const v = weekSummary(weekSnapshot(start), weekSnapshot({ ...start, week: start.week + 3, squad: [end] }));
    expect(v.weeks).toBe(3);
    expect(v.topXp).toMatchObject({ name: 'Player a', earned: 180, before: 90, after: 270 % PROGRESSION.XP_PER_LEVEL });
  });

  it('shows the empty line when the only new XP balance belongs to a mid-period signing', () => {
    const before = snap({ squad: [man('a', { xp: 20 })] });
    const after = snap({ week: 6, squad: [...before.squad, man('new', { xp: 92, level: 4 })] });
    expect(developmentLines(weekSummary(before, after))).toEqual(['No gains to speak of.']);
  });
});

describe('weekSummary: injuries and bans (#368)', () => {
  it('names the newly hurt and banned, and who is back', () => {
    const before = snap({ squad: [man('a'), man('b'), man('c', { injuredWeeks: 1 }), man('d', { suspendedWeeks: 1 }), man('e', { injuredWeeks: 4 })] });
    const after = snap({ week: 6, squad: [man('a', { injuredWeeks: 3 }), man('b', { suspendedWeeks: 1 }), man('c'), man('d'), man('e', { injuredWeeks: 3 })] });
    const v = weekSummary(before, after);
    expect(v.injuries).toEqual(['Player a out 3 wks']);
    expect(v.bans).toEqual(['Player b banned 1 wk']);
    expect(v.back).toEqual(['Player c', 'Player d']);
  });
});

describe('weekSummary: money (#368)', () => {
  it('each line\'s change, money in first, and the net', () => {
    const before = snap({ finance: [{ season: 1, lines: lines({ wages: -40_000, sponsor: 10_000, gate: 20_000 }) }] });
    const after = snap({ week: 6, finance: [{ season: 1, lines: lines({ wages: -48_000, upkeep: -500, sponsor: 12_000, gate: 35_000 }) }] });
    const v = weekSummary(before, after);
    expect(v.money.map((m) => [m.line, m.amount])).toEqual([['gate', 15_000], ['sponsor', 2_000], ['wages', -8_000], ['upkeep', -500]]);
    expect(v.money[0]!.label).toBe('Gates');
    expect(v.moneyIn).toBe(17_000);
    expect(v.moneyOut).toBe(-8_500);
    expect(v.net).toBe(8_500);
    expect(fmtSigned(v.net)).toBe('+$8,500');
    expect(fmtSigned(-300)).toBe('-$300');
  });

  it('a week with no money moving has no lines and a net of 0', () => {
    const v = weekSummary(snap(), snap({ week: 6 }));
    expect(v.money).toEqual([]);
    expect(v.net).toBe(0);
  });
});

describe('weekSummary: a ▾ run (#368)', () => {
  it('sums the whole run in one card, across the season\'s end', () => {
    const before = snap({
      week: 22,
      squad: [man('a'), man('b')],
      finance: [{ season: 1, lines: lines({ wages: -80_000, gate: 60_000 }) }],
    });
    const after = snap({
      season: 2,
      week: 3,
      squad: [man('a', { stats: stats({ speed: 54 }) }), man('b', { injuredWeeks: 2 })],
      finance: [
        { season: 1, lines: lines({ wages: -100_000, gate: 75_000, prize: 15_000 }) },
        { season: 2, lines: lines({ wages: -8_000, sponsor: 4_000 }) },
      ],
    });
    const v = weekSummary(before, after);
    expect(v.weeks).toBe(8); // 22 → 27, then 1 → 3
    expect(v.title).toBe('Last 8 weeks');
    expect(v.development).toEqual(['Player a · Speed 50 → 54']);
    expect(v.injuries).toEqual(['Player b out 2 wks']);
    const by = Object.fromEntries(v.money.map((m) => [m.line, m.amount]));
    expect(by).toEqual({ wages: -28_000, gate: 15_000, prize: 15_000, sponsor: 4_000 });
    expect(v.net).toBe(6_000);
  });

  it('titles a run inside a season by its weeks', () => {
    expect(weekSummary(snap({ week: 5 }), snap({ week: 9 })).title).toBe('Weeks 5–8');
  });
});

describe('weekSummary: board mood (#368)', () => {
  it('happy, watching or worried from patience and the objective most at risk', () => {
    expect(boardMood(5, null)).toBe('happy');
    expect(boardMood(5, 'at-risk')).toBe('watching');
    expect(boardMood(3, null)).toBe('watching');
    expect(boardMood(5, 'off-track')).toBe('worried');
    expect(boardMood(2, null)).toBe('worried');
  });

  it('says why, and the patience', () => {
    const calm = weekSummary(snap(), snap({ week: 6 }));
    expect(calm.board).toEqual({ mood: 'happy', text: `every objective on track · patience 5/${BOARD.MAX_PATIENCE}` });
    const v = weekSummary(snap(), snap({ week: 6, boardPatience: 4, board: { risk: 'at-risk', text: "top 8, you're 11th" } }));
    expect(v.board).toEqual({ mood: 'watching', text: `top 8, you're 11th (at risk) · patience 5 → 4/${BOARD.MAX_PATIENCE}` });
  });
});

describe('weekSnapshot (#368)', () => {
  it('copies what the card compares, and leaves the state alone', () => {
    createNewGame('Test FC', 3);
    initLeague(getState());
    const s = getState();
    const a = weekSnapshot(s, null);
    expect(a.season).toBe(s.season);
    expect(a.week).toBe(s.week);
    expect(a.squad).toHaveLength(s.squad.length);
    expect(a.squad[0]).toMatchObject({ age: s.squad[0]!.age, xp: s.squad[0]!.xp, level: s.squad[0]!.level });
    a.squad[0]!.stats.speed = -1;
    expect(getState().squad[0]!.stats.speed).not.toBe(-1);
    expect(weekSummary(weekSnapshot(s), weekSnapshot(s)).money).toEqual([]);
  });
});

describe('the card waits (#368)', () => {
  const ready = { due: true, enabled: true, sacked: false, advancing: false, held: false, matchOnScreen: false, dialog: false, screen: false, tutorial: false };

  it('shows when due and nothing is in the way', () => {
    expect(summaryCanShow(ready)).toBe(true);
  });

  it('waits for a run, a held week, the match (Back to Club), a dialog, a screen and the tutorial; never with the setting off', () => {
    for (const k of ['advancing', 'held', 'matchOnScreen', 'dialog', 'screen', 'tutorial', 'sacked'] as const) {
      expect(summaryCanShow({ ...ready, [k]: true })).toBe(false);
    }
    expect(summaryCanShow({ ...ready, enabled: false })).toBe(false);
    expect(summaryCanShow({ ...ready, due: false })).toBe(false);
  });

  it('folds a long list into "+n more"', () => {
    expect(capList(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(capList(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', '+3 more']);
  });
});

describe('the injuries-and-bans section is capped as a whole (#610)', () => {
  const hurt = ['A out 3 wks', 'B out 2 wks', 'C out 1 wk'];
  const banned = ['D banned 2 wks', 'E banned 1 wk'];

  it('a week with three hurt, two banned and two back is four lines, not seven', () => {
    expect(SIDELINE_MAX).toBe(4);
    expect(sidelineLines({ injuries: hurt, bans: banned, back: ['F', 'G'] })).toEqual(['A out 3 wks', 'B out 2 wks', '+3 more', 'Back: F, G']);
  });

  it('with nobody back the men out take all four lines', () => {
    expect(sidelineLines({ injuries: hurt, bans: banned, back: [] })).toEqual(['A out 3 wks', 'B out 2 wks', 'C out 1 wk', '+2 more']);
    expect(sidelineLines({ injuries: hurt, bans: ['D banned 2 wks'], back: [] })).toEqual([...hurt, 'D banned 2 wks']);
  });

  it('an ordinary week is written out whole: the hurt, then the banned, then who is back', () => {
    expect(sidelineLines({ injuries: ['A out 3 wks'], bans: [], back: [] })).toEqual(['A out 3 wks']);
    expect(sidelineLines({ injuries: ['A out 3 wks'], bans: ['D banned 2 wks'], back: ['F'] })).toEqual(['A out 3 wks', 'D banned 2 wks', 'Back: F']);
    expect(sidelineLines({ injuries: [], bans: [], back: [] })).toEqual([]);
  });

  it('the Back line is one line however many are back', () => {
    expect(sidelineLines({ injuries: [], bans: [], back: ['F', 'G', 'H', 'I', 'J'] })).toEqual(['Back: F, G, +3 more']);
    expect(sidelineLines({ injuries: hurt, bans: banned, back: ['F', 'G', 'H', 'I'] })).toHaveLength(SIDELINE_MAX);
  });

  it('never runs past the cap, whatever the week', () => {
    for (let i = 0; i <= 6; i++) for (let b = 0; b <= 4; b++) for (let k = 0; k <= 4; k++) {
      const lines = sidelineLines({
        injuries: Array.from({ length: i }, (_, n) => `I${n}`), bans: Array.from({ length: b }, (_, n) => `B${n}`), back: Array.from({ length: k }, (_, n) => `K${n}`),
      });
      expect(lines.length).toBeLessThanOrEqual(SIDELINE_MAX);
      expect(lines.length).toBe(Math.min(SIDELINE_MAX, i + b + (k ? 1 : 0)));
    }
  });
});


describe('summaryRemark (#476)', () => {
  const quiet = () => weekSummary(snap(), snap({ week: 6 }));
  it('picks a heavy net loss before an injury, with a boundary at income or $5k', () => {
    expect(summaryRemark({ ...quiet(), moneyIn: 6_000, net: -6_000, injuries: ['A out 2 wks'] })).toBe(SUMMARY_REMARKS.loss);
    expect(summaryRemark({ ...quiet(), net: -4_999 })).toBe(SUMMARY_REMARKS.quiet);
    expect(summaryRemark({ ...quiet(), net: -5_000 })).toBe(SUMMARY_REMARKS.loss);
  });
  it('picks an injury week and a quiet week from the existing card data', () => {
    expect(summaryRemark({ ...quiet(), injuries: ['A out 2 wks'] })).toBe(SUMMARY_REMARKS.injury);
    expect(summaryRemark(quiet())).toBe(SUMMARY_REMARKS.quiet);
  });
  it('uses board mood and a good financial week without inventing a match result', () => {
    for (const mood of ['worried', 'watching'] as const) {
      expect(summaryRemark({ ...quiet(), board: { mood, text: '' } })).toBe(SUMMARY_REMARKS[mood]);
    }
    expect(summaryRemark({ ...quiet(), net: 1 })).toBe(SUMMARY_REMARKS.good);
  });
});


describe('weekly Coach says (#477)', () => {
  afterEach(() => { closeModal(); vi.unstubAllGlobals(); });
  it('keeps the remaining development updates available in the card', () => {
    coachDocument();
    const squad = ['a', 'b', 'c', 'd'].map(id => man(id));
    const after = squad.map(p => ({ ...p, level: 2, unspentPoints: 1 }));
    const v = weekSummary(snap({ squad }), snap({ week: 6, squad: after }));
    const card = openWeekSummary(v, { onAdvance: vi.fn() }) as unknown as StubNode;
    const more = card.querySelectorAll('.nrl-summary-more')[0]!;
    expect(more.children.map(n => n.textContent)).toEqual(['1 more player', 'Player d · Reached Level 2 · 1 stat point ready to spend']);
  });
  it('renders the same actionable suggestion as Club home, instead of the summary remark', () => {
    createNewGame('Test Club', 1);
    coachDocument();
    const s = getState();
    const coach = coachSays(s, { decisions: 0, runwayWeeks: 3 });
    const v = weekSummary(weekSnapshot(s), weekSnapshot({ ...s, week: s.week + 1 }));
    const card = openWeekSummary(v, { onAdvance: vi.fn(), coach }) as unknown as StubNode;
    expect(card.textContent).toContain(coach.text);
    expect(card.textContent).not.toContain(summaryRemark(v));
  });
  it('writes a busy week in four lines under Injuries & bans (#610)', () => {
    createNewGame('Test Club', 1);
    coachDocument();
    const s = getState();
    const v = {
      ...weekSummary(weekSnapshot(s), weekSnapshot({ ...s, week: s.week + 1 })),
      injuries: ['A out 3 wks', 'B out 2 wks', 'C out 1 wk'], bans: ['D banned 2 wks', 'E banned 1 wk'], back: ['F', 'G'],
    };
    const card = openWeekSummary(v, { onAdvance: vi.fn() }) as unknown as StubNode;
    const section = card.querySelectorAll('.nrl-summary-sec').find((n) => n.textContent.startsWith('Injuries & bans'))!;
    expect(section.children.filter((n) => n.tagName === 'P').map((n) => n.textContent)).toEqual(['A out 3 wks', 'B out 2 wks', '+3 more', 'Back: F, G']);
  });
  it('shows the face that goes with what he says (#1726)', () => {
    createNewGame('Test Club', 1);
    coachDocument();
    const s = getState();
    const quiet = { ...weekSummary(weekSnapshot(s), weekSnapshot({ ...s, week: s.week + 1 })), net: 0, injuries: [] as string[], board: { mood: 'happy' as const, text: '' } };
    const face = (v: Partial<typeof quiet>, coach?: ReturnType<typeof coachSays>) =>
      (openWeekSummary({ ...quiet, ...v }, { onAdvance: vi.fn(), ...(coach ? { coach } : {}) }) as unknown as StubNode)
        .querySelectorAll('.nrl-coach-face')[0]!.getAttribute('data-mood');
    expect(face({})).toBe('straight');
    expect(face({ net: 7_000 })).toBe('pleased');
    expect(face({ net: -50_000, moneyIn: 1_000 })).toBe('worried');
    expect(face({ net: 7_000, injuries: ['A out 3 wks'] })).toBe('worried');
    expect(face({ net: 7_000 }, { text: 'No cash.', screen: 'finance', mood: 'worried' })).toBe('worried');
    expect(face({ net: 7_000 }, { text: 'Get a paddock down.', screen: 'build' })).toBe('straight');
  });
  it('keeps the existing remark when rule 7 has no suggestion', () => {
    createNewGame('Test Club', 1);
    coachDocument();
    const s = getState();
    const v = weekSummary(weekSnapshot(s), weekSnapshot({ ...s, week: s.week + 1 }));
    const card = openWeekSummary(v, { onAdvance: vi.fn(), coach: { text: 'Opponent next.', screen: null } }) as unknown as StubNode;
    expect(card.textContent).toContain(summaryRemark(v));
    expect(card.textContent).not.toContain('Opponent next.');
  });
});


it('names both directions of strict fatigue crossings, including recovery back to the line', () => {
  const state = createNewGame('Crossing FC', 855);
  const player = state.squad[0]!;
  const withFatigue = (points: number) => ({ ...state, cardWeek: { ...newCardWeek(855), weeklyFatigue: { [player.id]: points } } });
  expect(fatigueCrossingLines(withFatigue(59), withFatigue(60))).toEqual([]);
  expect(fatigueCrossingLines(withFatigue(60), withFatigue(61))).toEqual([`${player.name} rose above 60 fatigue`]);
  expect(fatigueCrossingLines(withFatigue(79), withFatigue(80))).toEqual([]);
  expect(fatigueCrossingLines(withFatigue(80), withFatigue(81))).toEqual([`${player.name} rose above 80 fatigue`]);
  expect(fatigueCrossingLines(withFatigue(81), withFatigue(60))).toEqual([`${player.name} recovered to or below 60 and 80 fatigue`]);
  expect(fatigueCrossingLines(state, state)).toEqual([]);
});


it('shows recovery and match crossings when one committed week crosses the same line twice', () => {
  const root = coachDocument();
  vi.useFakeTimers();
  const state = createNewGame('Crossing FC', 855);
  const player = state.squad[0]!;
  setState({ week: 5, cardWeek: { ...newCardWeek(855), weeklyFatigue: { [player.id]: 75 } } });
  const summary = initWeekSummary({ onAdvance: () => {}, runwayWeeks: () => null });
  try {
    const rested = recoverWeeklyFatigue(getState());
    setState({ cardWeek: rested.cardWeek! });
    const played = applyMatchWeeklyFatigue(getState(), true, [player.id], []);
    setState({ cardWeek: played.cardWeek!, week: 6 });
    bus.emit('week:advanced', { week: 6, season: 1 });
    vi.advanceTimersByTime(1);
    const card = root.querySelector('[data-week-summary]')!;
    expect(card.querySelectorAll('[data-fatigue-crossing]').map(line => line.words().trim())).toEqual([
      `${player.name} recovered to or below 60 fatigue`,
      `${player.name} rose above 60 and 80 fatigue`,
    ]);
  } finally {
    summary.destroy();
    closeModal();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});


describe('Week Start notice hold', () => {
  const payment: ClubLoopPayment = {
    facilities: [], other: { electrolytes: 0, smarts: 0, snags: 4 },
    sources: { supporterSnags: 4, sponsors: { electrolytes: 0, smarts: 0, snags: 0 }, scarfSnags: 0 },
    total: { electrolytes: 0, smarts: 0, snags: 4 },
  };

  function setup() {
    const root = coachDocument();
    Object.assign(document, { documentElement: root });
    vi.useFakeTimers();
    createNewGame('Notice FC', 977);
    setState({ competitions: { ...competitions(1, false), leagueCareer: progress() } });
    const holdClubNotices = vi.fn();
    const onClubWeek = vi.fn<(week: WeekStart) => void>();
    const summary = initWeekSummary({ onAdvance: () => {}, runwayWeeks: () => null, onClubWeek, holdClubNotices });
    return {
      summary, onClubWeek, holdClubNotices,
      clean: () => {
        summary.destroy();
        vi.useRealTimers();
        vi.unstubAllGlobals();
      },
    };
  }

  it('holds notices across stacked payments until handing them to Week Start', async () => {
    const { onClubWeek, holdClubNotices, clean } = setup();
    try {
      bus.emit('clubLoop:paid', payment);
      bus.emit('week:advanced', { week: 2, season: 1 });
      bus.emit('clubLoop:paid', payment);
      bus.emit('week:advanced', { week: 3, season: 1 });
      await Promise.resolve();
      expect(holdClubNotices).toHaveBeenLastCalledWith(true);
      onClubWeek.mockImplementationOnce(() => expect(holdClubNotices).toHaveBeenLastCalledWith(true));
      vi.advanceTimersByTime(1);
      expect(onClubWeek).toHaveBeenCalledOnce();
      expect(onClubWeek.mock.calls[0]![0].payments).toEqual([payment, payment]);
      expect(holdClubNotices).toHaveBeenLastCalledWith(false);
    } finally { clean(); }
  });

  it('releases an unpaired payment and skips the hold when Card Week is active', async () => {
    const { onClubWeek, holdClubNotices, clean } = setup();
    try {
      bus.emit('clubLoop:paid', payment);
      expect(holdClubNotices).toHaveBeenLastCalledWith(true);
      await Promise.resolve();
      expect(holdClubNotices).toHaveBeenLastCalledWith(false);
      expect(onClubWeek).not.toHaveBeenCalled();

      holdClubNotices.mockClear();
      setState({ cardWeek: newCardWeek(977) });
      bus.emit('clubLoop:paid', payment);
      expect(holdClubNotices).not.toHaveBeenCalledWith(true);
    } finally { clean(); }
  });

  it('releases a queued hold if the board ends the career before the receipt', () => {
    const { onClubWeek, holdClubNotices, clean } = setup();
    try {
      bus.emit('clubLoop:paid', payment);
      bus.emit('week:advanced', { week: 2, season: 1 });
      setState({ sacked: { season: 1, reason: 'Board decision' } });
      vi.advanceTimersByTime(1);
      expect(holdClubNotices).toHaveBeenLastCalledWith(false);
      expect(onClubWeek).not.toHaveBeenCalled();
    } finally { clean(); }
  });
});
