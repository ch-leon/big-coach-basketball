// tests/ui/boardGoals.test.ts — "The board wants" (#1379, club-dock.md rule 3): every objective
// the board chip draws from, in the state boardChip reads, its detail on a tap; patience, Card
// Week strikes and the Roguelite academy goal; and the Staff & Board tile's status line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const academy = vi.hoisted(() => ({ pinned: false }));
vi.mock('../../src/core/rogueliteProfile', async (load) => ({
  ...(await load<typeof import('../../src/core/rogueliteProfile')>()),
  academyGoalPinned: () => academy.pinned,
}));
vi.mock('../../src/systems/academyClub', async (load) => ({
  ...(await load<typeof import('../../src/systems/academyClub')>()),
  academyProgress: (state: { roguelite?: unknown }) => state.roguelite ? {
    status: 'tracking' as const, position: 3, fieldSize: 10, finalsCut: 4, finalsQualified: undefined,
    juniors: [{ id: 'j1', name: 'Kai Junior', starts: 6 }, { id: 'j2', name: 'Ari Young', starts: 2 }],
  } : null,
}));

import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { getState, setState, type GameState, type Objective } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { initLeague } from '../../src/systems/fixtures';
import { objectiveRisk } from '../../src/systems/board';
import { boardChip } from '../../src/ui/seasonStatus';
import { boardGoals, boardWantsBlock, staffTileStatus } from '../../src/ui/boardGoals';
import { createNav } from '../../src/ui/nav';
import { screenLockReason } from '../../src/systems/screenUnlocks';
import { StubNode, stubDocument } from './stubDom';

/** The club 11th on 14 points behind ten rivals on 20, with `left` rounds to play (as the board chip's tests). */
function eleventh(left: number): GameState {
  const s = getState();
  const rivals = s.league.clubs.filter((c) => c.id !== 'player');
  const row = (clubId: string, points: number) => ({ clubId, played: 1, wins: 0, draws: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, points });
  const ladder = [row('player', 14), ...rivals.map((c, i) => row(c.id, i < 10 ? 20 : 0))];
  const fixtures = Array.from({ length: 24 }, (_, i) => ({
    round: i + 1, homeId: 'player', awayId: rivals[i % rivals.length]!.id, ...(i < 24 - left ? { result: { homeScore: 0, awayScore: 0 } } : {}),
  }));
  return { ...s, week: 25 - left, money: 12_000, league: { ...s.league, ladder, fixtures } };
}
const finals = (target: number): Objective => ({ id: 'f', kind: 'finals', text: `Finish in the top ${target} (the grand final or the title counts)`, target, status: 'pending' });
const solvent = (target: number): Objective => ({ id: 's', kind: 'solvent', text: `Finish the season with at least $${target.toLocaleString()}`, target, status: 'pending' });
const build = (target: number): Objective => ({ id: 'b', kind: 'build', text: `Have ${target} facilities built`, target, status: 'pending' });
function rival(s: GameState): Objective {
  const top = s.league.ladder.find((r) => r.points === 20)!.clubId;
  return { id: 'r', kind: 'beatRival', text: `Finish above ${s.league.clubs.find((c) => c.id === top)!.name}`, target: 0, rivalId: top, status: 'pending' };
}
const block = (s: GameState, home: 'ladder' | 'staff' = 'ladder', runway: number | null = null): StubNode =>
  boardWantsBlock(s, home, runway) as unknown as StubNode;

describe('The board wants (#1379)', () => {
  beforeEach(() => {
    stubDocument(); bus.clear(); academy.pinned = false;
    createNewGame('Goals FC', 1);
    setState({ league: initLeague(getState()) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists every objective the board chip draws from, each in objectiveRisk\'s state; the worst row is boardChip\'s', () => {
    for (const [left, runway] of [[20, null], [4, null], [2, 3], [16, 6.4]] as const) {
      const s0 = eleventh(left);
      const s = { ...s0, objectives: [finals(8), rival(s0), solvent(20_000), build(s0.facilities.length + 2)] };
      const node = block(s, 'ladder', runway);
      const rows = node.querySelectorAll('[data-board-goal]');
      expect(rows.map((r) => r.getAttribute('data-board-goal'))).toEqual(['finals', 'beatRival', 'solvent', 'build']);
      s.objectives.forEach((o, i) => expect(rows[i]!.getAttribute('data-status'), `${o.kind} with ${left} left`).toBe(objectiveRisk(o, s, runway)));
      const chip = boardChip(s, runway);
      if (!chip) { expect(rows.every((r) => r.getAttribute('data-status') === 'on-track')).toBe(true); continue; }
      const worst = boardGoals(s, runway).find((g) => g.line.title === chip.title)!;
      const row = rows[s.objectives.indexOf(worst.objective)]!;
      expect(row.getAttribute('data-status')).toBe(chip.risk);
      expect(row.querySelector('.nrl-board-goal-detail')!.textContent).toBe(chip.detail);
    }
  });

  it('reads on track with "No games yet" at round 1, and names each goal without its bracket', () => {
    const s = { ...getState(), objectives: [finals(8)] };
    const node = block(s);
    const row = node.querySelector('[data-board-goal="finals"]')!;
    expect(row.getAttribute('data-status')).toBe('on-track');
    expect(row.querySelector('.nrl-board-goal-name')!.textContent).toBe('Finish in the top 8');
    expect(row.querySelector('.nrl-board-goal-detail')!.textContent).toBe('No games yet');
    expect(row.querySelector('.nrl-board-status-on-track')!.textContent).toBe('On track');
    expect(row.querySelector('[data-board-goal-more]')!.textContent).toMatch(/^\d+ rounds left\. The grand final or the title counts too\.$/);
    expect(node.querySelector('.nrl-board-wants-title')!.textContent).toBe('The board wants');
  });

  it('opens a goal\'s detail in place on a tap, keeps it open through a redraw, and closes it on a second tap', () => {
    const s = { ...eleventh(4), objectives: [finals(8)] };
    const first = block(s);
    const button = first.querySelector('[aria-expanded]')!;
    const more = first.querySelector('[data-board-goal-more]')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(more.hidden).toBe(true);
    expect(button.getAttribute('aria-controls')).toBe(more.getAttribute('id'));
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(more.hidden).toBe(false);
    expect(more.textContent).toBe("You're 11th on 14 pts; 8th has 20. 4 rounds left. The grand final or the title counts too.");
    const again = block(s);
    expect(again.querySelector('[data-board-goal-more]')!.hidden).toBe(false);
    again.querySelector('[aria-expanded]')!.click();
    expect(again.querySelector('[data-board-goal-more]')!.hidden).toBe(true);
    expect(block(s).querySelector('[data-board-goal-more]')!.hidden).toBe(true);
  });

  it('carries patience, and Card Week strikes only in Card Week', () => {
    const s = { ...getState(), boardPatience: 2, objectives: [finals(8)] };
    const node = block(s);
    expect(node.querySelector('[data-board-patience]')!.getAttribute('aria-label')).toBe('Board patience 2 of 5');
    expect(node.querySelector('.nrl-board-pips-low')).not.toBeNull();
    expect(node.querySelector('[data-board-strikes]')).toBeNull();
    const cardWeek = { strikes: { season: s.season, count: 2, lossRun: 0, log: [{ week: 2, reason: 'run' as const }, { week: 3, reason: 'margin' as const, margin: 28 }] } };
    const struck = block({ ...s, cardWeek: cardWeek as unknown as NonNullable<GameState['cardWeek']> });
    expect(struck.querySelector('[data-board-strikes]')!.textContent).toBe('2 strikes this season · last: lost by 28');
  });

  it('puts the academy goal under the board\'s goals only in Roguelite', () => {
    academy.pinned = true;
    const s = { ...getState(), objectives: [finals(8)] };
    expect(block(s).querySelector('[data-academy-progress]')).toBeNull();
    const node = block({ ...s, roguelite: { startingClub: 'local' } as unknown as NonNullable<GameState['roguelite']> });
    const goal = node.querySelector('[data-academy-progress]')!;
    expect(goal.textContent).toMatch(/Academy Club goal.*3rd of 10 · Top 4 qualify.*1\/2 juniors at 6 starts.*Kai Junior · 6\/6 starts/s);
    const order = node.children.map((c) => c.className);
    expect(order.indexOf('nrl-board-academy')).toBeGreaterThan(order.indexOf('nrl-board-goals'));
    academy.pinned = false;
    expect(block({ ...s, roguelite: { startingClub: 'local' } as unknown as NonNullable<GameState['roguelite']> }).querySelector('[data-academy-progress]')).toBeNull();
  });

  it('shows nothing once sacked, and a note before the board has set goals', () => {
    expect(boardWantsBlock({ ...getState(), sacked: { season: 1, reason: 'x' } }, 'ladder')).toBeNull();
    expect(block({ ...getState(), objectives: [] }).querySelector('.nrl-board-empty')!.textContent).toContain('once the season is under way');
  });
});

describe('the Staff & Board tile names the worst goal (#1379)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); createNewGame('Tile FC', 1); setState({ league: initLeague(getState()) }); });
  afterEach(() => vi.unstubAllGlobals());

  it('"Top 8 · at risk" in the attention style, the worse goal winning; on track and no goals read quietly', () => {
    const s0 = eleventh(4);
    expect(staffTileStatus({ ...s0, objectives: [finals(8)] }, null)).toEqual({ text: 'Top 8 · at risk', attn: true });
    expect(staffTileStatus({ ...eleventh(2), objectives: [finals(12), rival(s0)] }, null)).toEqual({ text: 'Rival · off track', attn: true });
    expect(staffTileStatus({ ...s0, objectives: [finals(8), solvent(20_000)] }, 3)).toEqual({ text: 'Cash · off track', attn: true });
    expect(staffTileStatus({ ...s0, objectives: [finals(12)] }, null)).toEqual({ text: 'Top 12 · on track' });
    expect(staffTileStatus({ ...s0, objectives: [finals(12), solvent(0)] }, null)).toEqual({ text: 'All goals on track' });
    expect(staffTileStatus({ ...s0, objectives: [], boardPatience: 2 }, null)).toEqual({ text: 'Board patience 2/5', attn: true });
  });

  it('keeps the lock reason while Staff & Board is locked, then names the goal once it opens', () => {
    setState({ ...eleventh(4), objectives: [finals(8)] });
    const nav = createNav();
    nav.registerScreen('staff', 'Staff & Board', () => {}, { more: true,
      locked: () => screenLockReason(getState(), 'staff'), status: () => staffTileStatus(getState(), null) });
    const body = document.body as unknown as StubNode;
    const tile = body.querySelector('[data-screen="staff"]')!;
    const line = (): StubNode => tile.querySelector('.nrl-office-status')!;
    body.querySelector('[data-nav-more]')!.click();
    expect(screenLockReason(getState(), 'staff')).not.toBeNull();
    expect(line().textContent).toBe(screenLockReason(getState(), 'staff'));
    expect(line().hasAttribute('data-attn')).toBe(false);
    body.querySelector('[data-nav-more]')!.click();
    setState({ unlocks: { facilities: getState().unlocks!.facilities, screens: ['staff'] } });
    body.querySelector('[data-nav-more]')!.click();
    expect(line().textContent).toBe('Top 8 · at risk');
    expect(line().hasAttribute('data-attn')).toBe(true);
    nav.destroy();
  });
});
