import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { placeName } from '../../src/match/hoops/words/clubName';
import { describe, it, expect, beforeEach } from 'vitest';
import { fmtMoney, moneyTile, moneyTileLabel, runwayLevel, RUNWAY_LOW_WEEKS, RUNWAY_SHORT_WEEKS, IN_DEBT_CLASS, IN_DEBT_TEXT, ADVANCE_MENU, HELD_WEEK_TEXT, MATCH_NOT_SAVED_TEXT, MATCH_SAVED_TEXT, MATCH_STILL_ON_TEXT, RESUME_MATCH_LABEL, SKIPPING_EXIT_TEXT, weekStillFinishing, advanceProgressLabel, clubAdvanceChoice, clubMenuChoice, nextMatchChip, ordinal, decisionsBadgeLabel, boardChip, fmtMoneyShort } from '../../src/ui/hud';
import type { GameState, Objective } from '../../src/core/state';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook, resumeWeek, TICK_ORDER } from '../../src/core/time';
import { getState, setState } from '../../src/core/state';
import { initLeague } from '../../src/systems/fixtures';
import { bus } from '../../src/core/events';
import { advanceUntil, stopAdvance } from '../../src/core/advance';
import { CSS } from '../../src/ui/dom';
import { boardWantsBlock, BOARD_WANTS_CSS } from '../../src/ui/boardGoals';
import { ECON } from '../../src/config';

// jsdom is not installed and the vitest environment is 'node' (see vite.config.ts),
// so the money formatter is extracted as a pure function and covered here. The
// createHud tests at the foot of the file (routes, the flash) mount it on the stub DOM.
describe('fmtMoney', () => {
  it('formats positive balances with thousands separators and a $ prefix', () => {
    expect(fmtMoney(0)).toBe('$0');
    expect(fmtMoney(200_000)).toBe('$200,000');
    expect(fmtMoney(1_234)).toBe('$1,234');
    expect(fmtMoney(999)).toBe('$999');
    expect(fmtMoney(1_000_000)).toBe('$1,000,000');
  });

  it('formats negative balances with a leading minus and $ (bankruptcy)', () => {
    expect(fmtMoney(-1)).toBe('-$1');
    expect(fmtMoney(-50_000)).toBe('-$50,000');
  });

  it('rounds fractional balances', () => {
    expect(fmtMoney(1_234.6)).toBe('$1,235');
    expect(fmtMoney(-1_234.6)).toBe('-$1,235');
  });
});

describe('money tile runway (#351 H2)', () => {
  it('amber under 20 weeks, red under 8, plain when the club is not losing money', () => {
    expect([RUNWAY_LOW_WEEKS, RUNWAY_SHORT_WEEKS]).toEqual([20, 8]);
    expect(runwayLevel(null)).toBe('ok');
    expect(runwayLevel(20)).toBe('ok');
    expect(runwayLevel(19.9)).toBe('low');
    expect(runwayLevel(8)).toBe('low');
    expect(runwayLevel(7.9)).toBe('short');
    expect(runwayLevel(0)).toBe('short');
  });

  it('the label says how long the money lasts only when it is short, and that a tap opens Finance', () => {
    expect(moneyTileLabel(200_000, null, true)).toBe('Money $200,000. Tap for Finance');
    expect(moneyTileLabel(68_000, 12.6, true)).toBe("Money $68,000. Enough for about 12 weeks at this week's spending. Tap for Finance");
    expect(moneyTileLabel(-4_200, 0, false)).toBe('Money -$4,200, in debt');
  });
});

describe('runway-only reads (#1244)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('uses the current null policy without constructing a Finance forecast', () => {
    const forecast = vi.spyOn(finance, 'financeSummary');
    expect(runwayWeeks(createNewGame('Runway Policy', 7))).toBeNull();
    expect(forecast).not.toHaveBeenCalled();
  });
});

describe('moneyTile (N12.5)', () => {
  it('a negative balance is in debt: the red tile says so beside the number', () => {
    expect(moneyTile(-4_200)).toEqual({ text: '-$4,200', inDebt: true });
    expect(moneyTile(-1)).toEqual({ text: '-$1', inDebt: true });
    expect(IN_DEBT_TEXT).toBe('in debt');
  });

  it('$0 and up is not in debt', () => {
    expect(moneyTile(0)).toEqual({ text: '$0', inDebt: false });
    expect(moneyTile(200_000)).toEqual({ text: '$200,000', inDebt: false });
  });

  it('in debt from the line the economy warns at (ECON.BANKRUPTCY_WARN)', () => {
    expect(moneyTile(ECON.BANKRUPTCY_WARN - 1).inDebt).toBe(true);
    expect(moneyTile(ECON.BANKRUPTCY_WARN).inDebt).toBe(false);
  });

  it('the in-debt class colours the money red and the tag is white on red', () => {
    expect(IN_DEBT_CLASS).toBe('nrl-money-negative');
    expect(CSS).toMatch(new RegExp(`\\.nrl-dock-money\\.${IN_DEBT_CLASS} \\{[^}]*color: var\\(--nrl-neg\\)`));
    expect(CSS).toMatch(/\.nrl-hud-debt \{[^}]*background: var\(--nrl-out\);[^}]*color: #fff/);
  });

  it('on a phone (to 960px) the tag is out of sight and out of the row, not out of the text a screen reader gets (#607, #239)', () => {
    const phone = CSS.slice(CSS.indexOf('@media (max-width: 960px)'));
    const tag = phone.slice(0, phone.indexOf('}'));
    expect(tag).toMatch(/^@media \(max-width: 960px\) \{\s*\.nrl-hud-debt \{ position: absolute; width: 1px; height: 1px;[^}]*clip-path: inset\(50%\)/);
    expect(tag).not.toMatch(/display: none|visibility: hidden/);
  });

  it('the dock keeps the tag on one row: it is part of the status block, never wrapped onto a second line', () => {
    expect(CSS).toMatch(/\.nrl-dock-money \{[^}]*white-space: nowrap/);
    expect(CSS).toMatch(/\.nrl-dock \{[^}]*height: 64px/);
  });
});

describe('ADVANCE_MENU (#44)', () => {
  it('offers ×4 weeks, to finals and to season end, in that order', () => {
    expect(ADVANCE_MENU.map((m) => m.target)).toEqual([
      { kind: 'weeks', weeks: 4 },
      { kind: 'finals' },
      { kind: 'seasonEnd' },
    ]);
    expect(ADVANCE_MENU.map((m) => m.label)).toEqual(['×4 weeks', 'To finals', 'To season end']);
  });
});

describe('a held week (#216)', () => {
  beforeEach(() => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    createNewGame('Held Test', 1);
  });

  it('a tap while the rival round finishes says so instead of doing nothing', () => {
    // The rival round (N9.2) holds the week past the player's match: back at the club, the HUD is live.
    registerTickHook('rivals', TICK_ORDER.match, (ctx) => ctx.hold?.());
    const notes: string[] = [];
    bus.on('ui:notify', ({ text }) => void notes.push(text));
    const week = getState().week;
    expect(weekStillFinishing()).toBe(false);
    expect(notes).toEqual([]);

    advanceWeek();
    expect(weekStillFinishing()).toBe(true);
    expect(notes).toEqual([HELD_WEEK_TEXT]);
    expect(getState().week).toBe(week);

    resumeWeek();
    expect(getState().week).toBe(week + 1);
    expect(weekStillFinishing()).toBe(false);
    expect(notes).toEqual([HELD_WEEK_TEXT]);
  });
});

describe('a parked live match (Save & exit)', () => {
  it('Advance Week resumes it and the menu will not skip the week', () => {
    expect(clubAdvanceChoice(true, true)).toBe('resume');
    expect(clubMenuChoice(true, true)).toBe('match');
    // A rival round still holding, with no parked player match, waits as before.
    expect(clubAdvanceChoice(false, true)).toBe('wait');
    expect(clubMenuChoice(false, true)).toBe('wait');
    expect(clubAdvanceChoice(false, false)).toBe('advance');
    expect(clubMenuChoice(false, false)).toBe('advance');
    expect(RESUME_MATCH_LABEL).toBe('Resume match');
    // #349 H4: the toast names the button the player sees.
    expect(MATCH_STILL_ON_TEXT).toBe('Your match is still on. Tap Resume match to carry on.');
    expect(MATCH_SAVED_TEXT).toBe('Match saved. Tap Resume match to carry on.');
    expect(MATCH_NOT_SAVED_TEXT).toBe("Couldn't save the match. It is still going.");
    expect(SKIPPING_EXIT_TEXT).toBe('Skipping to full time.');
    expect(HELD_WEEK_TEXT).toMatch(/still being played/);
  });
});

describe('advance progress (N10.2)', () => {
  it('labels the Advance button with the week of the season while a run is under way', () => {
    expect(advanceProgressLabel(12)).toBe('Week 12 of 27…');
  });
});

describe('the next-match chip (#350 H1)', () => {
  beforeEach(() => {
    createNewGame('Test Club', 1);
    setState({ league: initLeague(getState()) });
  });

  it('names the next opponent and home or away; no ladder place before a round is in', () => {
    const s = getState();
    const f = s.league.fixtures.filter((x) => x.homeId === 'player' || x.awayId === 'player').sort((a, b) => a.round - b.round)[0]!;
    const home = f.homeId === 'player';
    const opp = s.league.clubs.find((c) => c.id === (home ? f.awayId : f.homeId))!;
    const chip = nextMatchChip(s)!;
    expect(chip.opponent).toBe(`v ${placeName(opp.name)}`);
    expect(chip.detail).toBe(home ? 'Home' : 'Away');
    expect(chip.label).toBe(`Next match: ${opp.name}, ${home ? 'home' : 'away'}`);
  });

  it('adds the club\'s ladder place once it has played', () => {
    const s = getState();
    const ladder = s.league.ladder.map((r) => (r.clubId === 'player' ? { ...r, played: 1 } : r));
    const place = ladder.findIndex((r) => r.clubId === 'player') + 1;
    const chip = nextMatchChip({ ...s, league: { ...s.league, ladder } })!;
    expect(chip.detail.endsWith(` · ${ordinal(place)}`)).toBe(true);
    expect(chip.label).toContain(`You are ${ordinal(place)} on the ladder`);
  });

  it('is null with no match left this season', () => {
    const s = getState();
    expect(nextMatchChip({ ...s, league: { ...s.league, fixtures: [] } })).toBeNull();
  });

  it('names the opponent by its place, not its nickname', () => {
    expect(placeName('Darwin Drovers')).toBe('Darwin');
    expect(placeName('Broken Hill Brollys')).toBe('Broken Hill');
    expect(placeName('Woolloomooloo Wolves')).toBe('Woolloomooloo');
    expect(placeName('Solo')).toBe('Solo');
  });

  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th']);
  });

  it('the Advance Week badge says what it counts', () => {
    expect(decisionsBadgeLabel(1)).toBe('1 decision waiting');
    expect(decisionsBadgeLabel(3)).toBe('3 decisions waiting');
  });
});

describe('the board chip (#368)', () => {
  beforeEach(() => {
    createNewGame('Test Club', 1);
    setState({ league: initLeague(getState()) });
  });

  /** The club 11th on 14 points behind ten rivals on 20, with `left` rounds to play. */
  const eleventh = (left: number): GameState => {
    const s = getState();
    const rivals = s.league.clubs.filter((c) => c.id !== 'player');
    const row = (clubId: string, points: number) => ({ clubId, played: 1, wins: 0, draws: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, points });
    const ladder = [row('player', 14), ...rivals.map((c, i) => row(c.id, i < 10 ? 20 : 0))];
    const fixtures = Array.from({ length: 24 }, (_, i) => ({
      round: i + 1, homeId: 'player', awayId: rivals[i % rivals.length]!.id, ...(i < 24 - left ? { result: { homeScore: 0, awayScore: 0 } } : {}),
    }));
    return { ...s, week: 25 - left, money: 100_000, league: { ...s.league, ladder, fixtures } };
  };
  const finals = (target: number): Objective => ({ id: 'f', kind: 'finals', text: `Finish in the top ${target}`, target, status: 'pending' });
  const solvent = (target: number): Objective => ({ id: 's', kind: 'solvent', text: `Finish the season with at least $${target.toLocaleString()}`, target, status: 'pending' });

  it('shows the worst objective at risk: the target over where the club is', () => {
    const chip = boardChip({ ...eleventh(4), objectives: [finals(8), solvent(0)] }, null)!;
    expect(chip).toEqual({
      title: 'Board: top 8', detail: "You're 11th", short: 'top 8', risk: 'at-risk',
      label: "Board objective at risk: Finish in the top 8. You're 11th",
    });
  });

  it('the worse of two wins: money under the floor while burning is off track', () => {
    const s = { ...eleventh(4), money: 12_000, objectives: [finals(8), solvent(20_000)] };
    const chip = boardChip(s, 3)!;
    expect(chip).toMatchObject({ title: 'Board: $20k', detail: 'You have $12k', risk: 'off-track' });
  });

  it('above the floor but the runway ends before the season does: how long the cash lasts', () => {
    const s = { ...eleventh(20), money: 40_000, objectives: [solvent(20_000)] };
    expect(boardChip(s, 6.4)).toMatchObject({ title: 'Board: $20k', detail: 'Cash: 6 wks', risk: 'at-risk' });
  });

  it('the rival: both places, the rival named in the label; every line short enough for 667px', () => {
    const s0 = eleventh(2);
    const top = s0.league.ladder.find((r) => r.points === 20)!.clubId;
    const name = s0.league.clubs.find((c) => c.id === top)!.name;
    const rival: Objective = { id: 'r', kind: 'beatRival', text: `Finish above ${name}`, target: 0, rivalId: top, status: 'pending' };
    const chip = boardChip({ ...s0, objectives: [rival] }, null)!;
    expect(chip).toMatchObject({ title: 'Board: rival', detail: '11th v 1st', short: 'rival', risk: 'off-track' });
    expect(chip.label).toContain(name);
    for (const c of [chip, boardChip({ ...s0, money: 5_000, objectives: [solvent(0)] }, 2)!]) {
      expect(c.title.length).toBeLessThanOrEqual(14);
      expect(c.detail.length).toBeLessThanOrEqual(14);
    }
  });

  it('hides when every objective is on track', () => {
    expect(boardChip({ ...eleventh(4), objectives: [finals(12), solvent(0)] }, null)).toBeNull();
    expect(boardChip({ ...eleventh(16), objectives: [finals(8)] }, null)).toBeNull(); // plenty of rounds to catch up
    expect(boardChip({ ...getState(), objectives: [] }, null)).toBeNull();
  });

  it('short money on the chip', () => {
    expect(fmtMoneyShort(20_000)).toBe('$20k');
    expect(fmtMoneyShort(-4_400)).toBe('-$4k');
    expect(fmtMoneyShort(1_250_000)).toBe('$1.3m');
    expect(fmtMoneyShort(800)).toBe('$800');
  });

  it('the board\'s goals are in their block, not on the grounds (#1378, #1379), amber at risk and red off track', () => {
    // club-dock.md rules 1 and 3: nothing pinned to the grounds; the goals block on the Ladder and Staff & Board.
    expect(CSS).not.toContain('.nrl-hub-chips');
    expect(CSS).not.toContain('.nrl-board-chip');
    expect(BOARD_WANTS_CSS).toMatch(/\.nrl-board-status-at-risk \{[^}]*var\(--nrl-accent\)/);
    expect(BOARD_WANTS_CSS).toMatch(/\.nrl-board-status-off-track, \.nrl-board-status-missed \{[^}]*var\(--nrl-neg\)/);
  });
});

import { afterEach, vi } from 'vitest';
import { createHud } from '../../src/ui/hud';
import { createNav } from '../../src/ui/nav';
import { stubDocument, StubNode } from './stubDom';
import { screenLockReason } from '../../src/systems/unlocks';
import { tickContracts } from '../../src/systems/economy';
import { runwayWeeks } from '../../src/systems/runway';
import * as finance from '../../src/ui/screens/finance';

describe('HUD refresh during a multi-week advance', () => {
  beforeEach(() => {
    stubDocument(); bus.clear(); clearTickHooks(); clearHeldWeek();
    createNewGame('Advance FC', 2);
  });
  afterEach(() => { clearHeldWeek(); clearTickHooks(); vi.unstubAllGlobals(); });

  it('renders the latest state once per frame and clears progress as soon as the advance ends', async () => {
    const frames = new Map<number, FrameRequestCallback>();
    let frameId = 0;
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
      frames.set(++frameId, draw);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    const drawFrame = (): void => {
      const queued = [...frames.values()];
      frames.clear();
      queued.forEach(draw => draw(0));
    };
    let release: (() => void) | undefined;
    registerTickHook('many-changes', TICK_ORDER.match, ctx => {
      setState({ money: 201_000 });
      setState({ money: 203_000 });
      release = ctx.hold?.();
    }, { trials: true });

    const runway = vi.fn((_state: GameState) => null);
    const hud = createHud({ runwayWeeks: runway, onAdvanceWeek: () => {} });
    const dock = hud.el as unknown as StubNode;
    const advancing = advanceUntil({ kind: 'weeks', weeks: 4 }, async () => {});
    try {
      expect(release).toBeDefined();
      expect(runway).toHaveBeenCalledTimes(1);
      expect(frames.size).toBe(1);
      expect(dock.hasAttribute('data-advancing')).toBe(true);
      drawFrame();
      expect(runway).toHaveBeenCalledTimes(2);
      expect(runway.mock.lastCall?.[0]).toMatchObject({ money: 203_000 });
      expect(dock.getAttribute('data-advancing')).not.toBeNull();

      stopAdvance();
      release!();
      expect(await advancing).toMatchObject({ weeksPlayed: 1, stop: { kind: 'stopped' } });
      expect(dock.getAttribute('data-advancing')).toBeNull();
      expect(frames.size).toBe(0);
    } finally {
      stopAdvance();
      release?.();
      await advancing;
      hud.destroy();
    }
  });
});

describe('the money tile in debt (N12.5, #607)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); createNewGame('Debt', 2); });
  afterEach(() => vi.unstubAllGlobals());
  it('says "in debt" in its text and its label, whether or not a narrow dock shows the tag', () => {
    setState({ money: -150_000 });
    const hud = createHud({ onMoney: () => {} });
    const body = document.body as unknown as StubNode;
    const money = body.querySelector('[data-hud="money"]')!;
    expect(money.words()).toMatch(/-\$150,000\s+in debt/);
    expect(money.querySelector('.nrl-hud-debt')!.textContent).toBe(IN_DEBT_TEXT);
    expect(money.classList.contains(IN_DEBT_CLASS)).toBe(true);
    expect(money.getAttribute('aria-label')).toBe('Money -$150,000, in debt. Tap for Finance');
    hud.destroy();
  });
});

describe('essential routes bypass Office locks (#482)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); createNewGame('Locked', 2); });
  afterEach(() => vi.unstubAllGlobals());
  it('money still opens Finance, the Ladder\'s goals link to Staff & Board once it opens, and an early contract warning opens Contracts', () => {
    setState({ money: -1, objectives: [{ id: 'solvent', kind: 'solvent', text: 'Stay solvent', target: 0, status: 'pending' }] });
    const nav = createNav();
    const finance = vi.fn(), staff = vi.fn(), contracts = vi.fn();
    for (const [id, open] of [['finance', finance], ['staff', staff], ['contracts', contracts]] as const) {
      nav.registerScreen(id, id, open, { more: true, locked: () => screenLockReason(getState(), id) });
      expect(screenLockReason(getState(), id)).not.toBeNull();
    }
    const hud = createHud({ onMoney: () => nav.open('finance') });
    bus.on('ui:openScreen', ({ id }) => nav.open(id));
    const body = document.body as unknown as StubNode;
    const balance = body.querySelector('[data-hud="money"]')!;
    expect(balance.getAttribute('aria-label')).toContain('Tap for Finance');
    expect(body.querySelector('.nrl-dock-statusbox')!.querySelector('[data-hud="money"]')).toBeNull();
    balance.click();
    expect(finance).toHaveBeenCalledOnce();
    expect(body.querySelector('[data-hud="board"]')).toBeNull();
    // #1379: while Staff & Board is locked the Ladder is where the goals are; no link to a locked screen.
    expect((boardWantsBlock(getState(), 'ladder') as unknown as StubNode).querySelector('[data-board-wants-staff]')).toBeNull();
    setState({ unlocks: { facilities: getState().unlocks!.facilities, screens: [...(getState().unlocks!.screens ?? []), 'staff'] } });
    const link = (boardWantsBlock(getState(), 'ladder') as unknown as StubNode).querySelector('[data-board-wants-staff]')!;
    link.click(); expect(staff).toHaveBeenCalledOnce();
    expect((boardWantsBlock(getState(), 'staff') as unknown as StubNode).querySelector('[data-board-wants-staff]')).toBeNull();
    let action: (() => void) | undefined;
    bus.on('ui:notify', (n) => { if (n.action?.label === 'Contracts') action = n.action.run; });
    setState({ squad: getState().squad.map((p, i) => i === 0 ? { ...p, contractWeeks: 9 } : p) });
    tickContracts(getState());
    expect(action).toBeDefined(); action!(); expect(contracts).toHaveBeenCalledOnce();
    hud.destroy(); nav.destroy();
  });
});

import { earnMoney } from '../../src/data/club';
import { MATCH_ACTIVE_CLASS } from '../../src/ui/updatePrompt';

describe('the balance flashes the way the week went (#599)', () => {
  // The body class is how the HUD knows the match view has gone; the stub DOM has no observers.
  let bodyClassChanged: () => void;
  beforeEach(() => {
    stubDocument();
    bodyClassChanged = () => {};
    vi.stubGlobal('MutationObserver', class {
      constructor(fn: () => void) { bodyClassChanged = fn; }
      observe(): void {}
      disconnect(): void {}
    });
    vi.useFakeTimers();
    bus.clear();
    createNewGame('Flash', 2);
    setState({ money: 200_000 });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const body = (): StubNode => document.body as unknown as StubNode;
  const flash = (): string => {
    const money = body().querySelector('[data-hud="money"]')!;
    return ['nrl-flash-up', 'nrl-flash-down'].filter((c) => money.classList.contains(c)).join(' ');
  };
  /** A week's ledger lines, as the economy posts them: one money:changed each. */
  const week = (...lines: number[]): void => lines.forEach((amount, i) => earnMoney(amount, `line-${i}`));
  const matchView = (on: boolean): void => { body().classList.toggle(MATCH_ACTIVE_CLASS, on); bodyClassChanged(); };

  it('does not replay money or production already shown while a receipt waited for the grounds', () => {
    const hud = createHud();
    const { resources } = hud;
    resources.stage(getState(), { cash: 5_000, electrolytes: 4, smarts: 0, snags: 0 });
    const protein = body().querySelector('[data-resource="electrolytes"]')!.querySelector('.nrl-resource-number')!;
    const cash = body().querySelector('[data-hud="money"]')!.querySelector('.nrl-resource-number')!;
    expect(protein.textContent).toBe('0');
    expect(cash.textContent).toBe('$200,000');
    resources.add('electrolytes', 4);
    resources.add('cash', 5_000);
    expect(protein.textContent).toBe('0');
    expect(cash.textContent).toBe('$200,000');
    hud.destroy();
  });

  it('a week that loses money flashes the loss colour though its last line is income', () => {
    const hud = createHud();
    week(-17_323, -1_500, 1_200, 5_593); // $200,000 to $187,970
    expect(getState().money).toBe(187_970);
    expect(flash()).toBe('nrl-flash-down');
    vi.advanceTimersByTime(450);
    expect(flash()).toBe('');
    hud.destroy();
  });

  it('a week that makes money flashes the gain colour though its last line is a cost', () => {
    const hud = createHud();
    week(25_200, 1_200, -17_323, -1_500);
    expect(flash()).toBe('nrl-flash-up');
    // The next week is coloured on its own once this flash has run out.
    vi.advanceTimersByTime(450);
    week(-17_323, 1_200);
    expect(flash()).toBe('nrl-flash-down');
    hud.destroy();
  });

  it('lines that land while a flash is showing count against the balance it started from', () => {
    const hud = createHud();
    week(-17_323);
    vi.advanceTimersByTime(200);
    week(6_300);
    expect(flash()).toBe('nrl-flash-down');
    hud.destroy();
  });

  it('a burst that ends on the balance it started from shows no flash', () => {
    const hud = createHud();
    week(-17_323, -1_500, 18_823);
    expect(getState().money).toBe(200_000);
    expect(flash()).toBe('');
    hud.destroy();
  });

  it('a played week flashes again when the club is back: the match hid the dock on the first one', () => {
    const hud = createHud();
    week(-17_323, -1_500, 1_200, 6_300);
    bus.emit('match:started', {} as never);
    matchView(true);
    vi.advanceTimersByTime(450);
    // Full time: the dock is still hidden behind the full-time card.
    bus.emit('match:finished', {} as never);
    vi.advanceTimersByTime(2_000);
    expect(flash()).toBe('');
    matchView(false);
    expect(flash()).toBe('nrl-flash-down');
    vi.advanceTimersByTime(450);
    expect(flash()).toBe('');
    // Only once: another change of the body class shows nothing more.
    matchView(true);
    matchView(false);
    expect(flash()).toBe('');
    hud.destroy();
  });

  it('a played week that made money comes back in the gain colour, and one that broke even shows nothing', () => {
    const hud = createHud();
    week(-17_323, -1_500, 1_200, 25_200);
    bus.emit('match:started', {} as never);
    matchView(true);
    vi.advanceTimersByTime(450);
    matchView(false);
    expect(flash()).toBe('nrl-flash-up');
    vi.advanceTimersByTime(450);

    week(-1_500, 1_500);
    bus.emit('match:started', {} as never);
    matchView(true);
    vi.advanceTimersByTime(450);
    matchView(false);
    expect(flash()).toBe('');
    hud.destroy();
  });
});

import { answerFirstLabel, PLAY_WEEK_LABEL } from '../../src/ui/hud';
import { playWeekDue } from '../../src/ui/decisions';
import { plantPending } from '../../src/systems/events';
import { cardById } from '../../src/data/events';

describe('PLAY WEEK waits on a decision this advance would default (#1378, club-dock.md rule 2)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); clearHeldWeek(); createNewGame('Answer FC', 2); });
  afterEach(() => vi.unstubAllGlobals());

  it('reads ANSWER 1 FIRST, or ANSWER 2 FIRST', () => {
    expect(answerFirstLabel(1).toUpperCase()).toBe('ANSWER 1 FIRST ▸');
    expect(answerFirstLabel(2).toUpperCase()).toBe('ANSWER 2 FIRST ▸');
  });

  it('turns red only for a card due on this advance; one with weeks left keeps the small count', () => {
    const hud = createHud({ onAdvanceWeek: () => {}, decisionDue: playWeekDue });
    const body = document.body as unknown as StubNode;
    const advance = body.querySelector('[data-hud="advance"]')!;
    const label = (): string => advance.querySelector('.nrl-dock-advance-label')!.textContent;
    expect(advance.hasAttribute('data-answer-first')).toBe(false);
    expect(label()).toBe(PLAY_WEEK_LABEL.toUpperCase());

    // A card with weeks left: not red, today's small count.
    expect(plantPending('fanDay')).toBe(true);
    bus.emit('state:changed', getState());
    expect(playWeekDue(getState())).toBeNull();
    expect(advance.hasAttribute('data-answer-first')).toBe(false);
    expect(advance.classList.contains('nrl-dock-advance-answer')).toBe(false);
    expect(advance.querySelector('[data-hud="decisions"]')!.textContent).toBe('1');

    // A card this advance would default: red, ANSWER 1 FIRST over its title, no count.
    expect(plantPending('baliTrip')).toBe(true);
    bus.emit('state:changed', getState());
    expect(playWeekDue(getState())).toEqual({ due: 1, title: cardById('baliTrip')!.title });
    expect(advance.hasAttribute('data-answer-first')).toBe(true);
    expect(advance.classList.contains('nrl-dock-advance-answer')).toBe(true);
    expect(label()).toBe('ANSWER 1 FIRST ▸');
    expect(advance.querySelector('[data-hud="next"]')!.textContent).toBe(cardById('baliTrip')!.title);
    expect(advance.querySelector('[data-hud="decisions"]')).toBeNull();
    hud.destroy();
  });

  it('counts every card due: ANSWER 2 FIRST', () => {
    const hud = createHud({ onAdvanceWeek: () => {}, decisionDue: () => ({ due: 2, title: 'Fan day' }) });
    const body = document.body as unknown as StubNode;
    expect(body.querySelector('.nrl-dock-advance-label')!.textContent).toBe('ANSWER 2 FIRST ▸');
    expect(body.querySelector('[data-hud="next"]')!.textContent).toBe('Fan day');
    hud.destroy();
  });

  it('a parked match keeps RESUME MATCH ahead of the red state', async () => {
    const matchday = await import('../../src/systems/matchday');
    const spy = vi.spyOn(matchday, 'playerMatchPending').mockReturnValue(true);
    const hud = createHud({ onAdvanceWeek: () => {}, decisionDue: () => ({ due: 1, title: 'Fan day' }) });
    const body = document.body as unknown as StubNode;
    expect(body.querySelector('.nrl-dock-advance-label')!.textContent).toContain(RESUME_MATCH_LABEL.toUpperCase());
    expect(body.querySelector('[data-hud="advance"]')!.hasAttribute('data-answer-first')).toBe(false);
    hud.destroy();
    spy.mockRestore();
  });

  it('mounts nothing on the grounds: no chip column, no decisions card, no board chip', () => {
    plantPending('baliTrip');
    const hud = createHud({ onAdvanceWeek: () => {}, onMoney: () => {}, decisionDue: playWeekDue });
    const body = document.body as unknown as StubNode;
    expect(body.querySelector('.nrl-hub-chips')).toBeNull();
    expect(body.querySelector('[data-decisions-chip]')).toBeNull();
    expect(body.querySelector('[data-hud="board"]')).toBeNull();
    expect(body.querySelector('[data-home-events]')).toBeNull();
    expect(body.querySelector('[data-home-finals]')).toBeNull();
    hud.destroy();
  });
});
