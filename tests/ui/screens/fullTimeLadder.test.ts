import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../../src/core/events';
import { setCareerNamespace } from '../../../src/core/storage/local';
import { getState, type LadderRow } from '../../../src/core/state';
import { advanceWeek, clearHeldWeek, clearTickHooks } from '../../../src/core/time';
import { initLeague, registerFixturesSystem } from '../../../src/systems/fixtures';
import { leagueSeasonView } from '../../../src/systems/leagueSeasonView';
import { registerPlayerMatchSystem, resumePlayerMatch } from '../../../src/systems/matchday';
import { CARD_MOTION } from '../../../src/ui/tokens';
import { ladderWindow, readFullTimeLadder, showFullTimeLadder, snapshotLadder, type FullTimeLadderRow } from '../../../src/ui/screens/fullTimeLadder';
import { buildMatchReport, initMatchReport, showFullTime } from '../../../src/ui/screens/matchReport';
import { finishMatch, leagueCareer, playSlot } from '../../helpers/clubLoopCareer';
import { createLegacyGame } from '../../helpers/legacyGame';
import { installCupTestHooks } from '../../helpers/openCupCareer';
import { closeModal } from '../../../src/ui/dom';
import { stubDocument, StubNode } from '../stubDom';

function standings(size: number, playerPosition: number): FullTimeLadderRow[] {
  const clubIds = Array.from({ length: size - 1 }, (_, i) => String(i));
  clubIds.splice(playerPosition - 1, 0, 'player');
  return clubIds.map((clubId, i) => ({ clubId, position: i + 1, played: 8, points: 20 - i }));
}

describe('full-time ladder window', () => {
  it('keeps a single six-row view covering the move and a nearby finals cut', () => {
    const { before, after } = ladderWindow(standings(12, 9), standings(12, 7), 8);
    expect(before.map(row => row.position)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(after.map(row => row.position)).toEqual([5, 6, 7, 8, 9, 10]);
  });

  it('follows a climb or drop too large for a single six-row view', () => {
    const low = standings(16, 15);
    const high = standings(16, 2);
    const climb = ladderWindow(low, high, 8);
    expect(climb.before.map(row => row.position)).toEqual([10, 11, 12, 13, 14, 15]);
    expect(climb.after.map(row => row.position)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(ladderWindow(high, low, 8)).toEqual({ before: climb.after, after: climb.before });
  });

  it('shows the whole table when there are fewer than six clubs', () => {
    const rows = standings(4, 4);
    expect(ladderWindow(rows, rows, 0)).toEqual({ before: rows, after: rows });
  });
});

describe('full-time standings snapshot', () => {
  const row = (clubId: string, points: number): LadderRow => ({
    clubId, points, played: 8, wins: 0, draws: 0, losses: 0, pointsFor: 0, pointsAgainst: 0,
  });

  it('sorts a legacy ladder and keeps its own copy of values', () => {
    const player = row('player', 8);
    const snapshot = snapshotLadder([player, row('rival', 10)], false);
    player.points = 12;
    expect(snapshot).toEqual([
      { clubId: 'rival', position: 1, played: 8, points: 10 },
      { clubId: 'player', position: 2, played: 8, points: 8 },
    ]);
  });

  it('keeps the published legacy order before any club has played', () => {
    const player = { ...row('player', 0), played: 0 };
    const rival = { ...row('a-rival', 0), played: 0 };
    expect(snapshotLadder([player, rival], false).map(r => r.clubId)).toEqual(['player', 'a-rival']);
  });

  it('keeps the saved League tie order when points and points difference are equal', () => {
    const snapshot = snapshotLadder([row('rival', 8), row('player', 8)], true);
    expect(snapshot.map(r => r.clubId)).toEqual(['rival', 'player']);
  });
});

describe('full-time ladder presentation', () => {
  installCupTestHooks();
  const motion = CARD_MOTION.fullTimeLadder;

  beforeEach(() => {
    setCareerNamespace(null);
    vi.useFakeTimers();
    stubDocument();
    const animate = () => ({ cancel: () => {} });
    Object.assign(document.documentElement, { animate });
    vi.spyOn(document, 'createElement').mockImplementation(tag =>
      Object.assign(new StubNode(tag), { animate, dataset: {} }) as unknown as HTMLElement);
    vi.stubGlobal('getComputedStyle', () => ({ display: 'block' }));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function showMove(from: number, to: number, reduced = false): HTMLElement {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    const wrap = document.createElement('div');
    document.body.append(wrap);
    showFullTimeLadder(wrap, standings(16, from), standings(16, to), 8, 9, {}, () => document.createElement('span'));
    return wrap;
  }

  function finalsLine(wrap: HTMLElement): HTMLElement {
    return wrap.querySelector<HTMLElement>('.nrl-ft-ladder-line')!;
  }

  it.each([[15, 2], [2, 15]])('uses the edge only for the glow on a %i → %i move', (from, to) => {
    const line = finalsLine(showMove(from, to));
    expect(line.hidden).toBe(true);
    vi.advanceTimersByTime(motion.glowAt);
    expect(line.hidden).toBe(false);
    vi.advanceTimersByTime(motion.glow);
    expect(line.hidden).toBe(true);
  });

  it.each([[15, 2], [2, 15]])('hides an offscreen %i → %i cutoff immediately with reduced motion', (from, to) => {
    expect(finalsLine(showMove(from, to, true)).hidden).toBe(true);
  });

  it('keeps a visible cutoff under its actual row after the glow', () => {
    const line = finalsLine(showMove(9, 7));
    vi.advanceTimersByTime(motion.glowAt + motion.glow);
    expect(line.hidden).toBe(false);
    expect(line.style.gridRow).toBe('4');
    expect(line.style.alignSelf).toBe('end');
  });

  it('exposes the finals status when its pill appears', () => {
    const status = showMove(9, 7).querySelector('.nrl-ft-ladder-status')!.children[0]!;
    expect(status.getAttribute('aria-hidden')).toBe('true');
    vi.advanceTimersByTime(motion.finalsPillAt);
    expect(status.getAttribute('aria-hidden')).toBeNull();
  });

  it('reads each snapshot in rank order and announces movement when the tags appear', () => {
    const wrap = showMove(5, 3);
    const ranks = () => Array.from(wrap.querySelectorAll('.nrl-ft-ladder-row'))
      .filter(node => node.getAttribute('aria-hidden') !== 'true')
      .map(node => Number(node.children[0]?.textContent));
    const playerTag = wrap.querySelector('[data-player]')!.querySelector('.nrl-ft-ladder-tag')!;
    expect(ranks()).toEqual([3, 4, 5, 6, 7, 8]);
    expect(playerTag.textContent).toBe('');
    vi.advanceTimersByTime(motion.numbersAt);
    expect(ranks()).toEqual([3, 4, 5, 6, 7, 8]);
    expect(playerTag.textContent).toBe('');
    vi.advanceTimersByTime(motion.tagsAt - motion.numbersAt);
    expect(playerTag.getAttribute('aria-label')).toBe('Up 2');
  });

  function showScoreCard(beatMs?: number, finals?: ReturnType<typeof buildMatchReport>['finals']): HTMLElement {
    initLeague(createLegacyGame('Cut Test', 573));
    const state = getState();
    const rival = state.league.clubs.find(club => club.id !== 'player')!;
    const fixture = { round: 1, homeId: 'player', awayId: rival.id };
    const result: Events['match:finished']['result'] = {
      homeScore: 24, awayScore: 0, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
      stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
    };
    const report = buildMatchReport(result, fixture, { player: state.clubName, [rival.id]: rival.name }, null);
    document.body.classList.add('nrl-match-active');
    return showFullTime(finals ? { ...report, finals } : report, result, fixture, {}, undefined, readFullTimeLadder(state), beatMs);
  }

  describe('the beat before the card (#1728)', () => {
    const inBeat = (card: HTMLElement) => card.hasAttribute('data-beat');

    it('opens by itself after the beat, and only then starts the ladder\'s lead', () => {
      const card = showScoreCard(2000);
      bus.emit('week:advanced', { week: 2, season: 1 });
      vi.advanceTimersByTime(1999);
      expect(inBeat(card)).toBe(true);
      vi.advanceTimersByTime(1);
      expect(inBeat(card)).toBe(false);
      vi.advanceTimersByTime(motion.scoreLead - 1);
      expect(card.querySelector('.nrl-ft-ladder')).toBeNull();
      vi.advanceTimersByTime(1);
      expect(card.querySelector('.nrl-ft-ladder')).toBeTruthy();
    });

    it('goes straight to the card on a tap, and keeps the second of a double tap off its buttons', () => {
      const card = showScoreCard(2000);
      vi.advanceTimersByTime(300);
      card.querySelector<HTMLElement>('.nrl-ft-through')!.click();
      expect(inBeat(card)).toBe(false);
      vi.advanceTimersByTime(350);
      card.querySelector<HTMLElement>('.nrl-ft-through')!.click(); // still over the card
      vi.advanceTimersByTime(50);
      expect(card.querySelector('.nrl-ft-through')).toBeNull();
      vi.advanceTimersByTime(5000);
      expect(card.querySelector('[data-back-to-club]')).toBeTruthy();
    });

    it('keeps a final\'s moment for the card, so it is not spent behind the beat', () => {
      const card = showScoreCard(2000, { round: 'Grand Final', outcome: 'Premiers', won: true, endsSeason: true });
      const moment = card.querySelector('[data-finals-result]')!;
      vi.advanceTimersByTime(1999);
      expect(moment.hasAttribute('data-season-revealed')).toBe(false);
      vi.advanceTimersByTime(1);
      expect(moment.hasAttribute('data-season-revealed')).toBe(true);
    });

    it('has no beat after a Skip', () => {
      const card = showScoreCard();
      expect(inBeat(card)).toBe(false);
      expect(card.querySelector('.nrl-ft-through')).toBeNull();
    });
  });

  it('keeps the score and actions visible for three seconds before revealing the ladder', () => {
    const card = showScoreCard();
    bus.emit('week:advanced', { week: 2, season: 1 });
    expect(card.querySelector('.nrl-ft-pts')?.getAttribute('aria-label')).toBe('24 to 0');
    expect(card.querySelector('[data-report]')).toBeTruthy();
    expect(card.querySelector('[data-back-to-club]')).toBeTruthy();

    vi.advanceTimersByTime(2999);
    expect(card.querySelector('.nrl-ft-ladder')).toBeNull();
    expect(card.querySelector('.nrl-ft-chips')?.textContent).not.toContain('Ladder');
    vi.advanceTimersByTime(1);
    expect(card.querySelector('.nrl-ft-ladder')).toBeTruthy();
  });

  it('reveals the ladder as soon as a slow round settles after the score delay', () => {
    const card = showScoreCard();
    vi.advanceTimersByTime(3500);
    expect(card.querySelector('.nrl-ft-ladder')).toBeNull();
    bus.emit('week:advanced', { week: 2, season: 1 });
    expect(card.querySelector('.nrl-ft-ladder')).toBeTruthy();
  });

  it('does not reveal the ladder after the full-time card closes during the delay', () => {
    const card = showScoreCard();
    bus.emit('week:advanced', { week: 2, season: 1 });
    card.remove();
    vi.advanceTimersByTime(3000);
    expect(card.querySelector('.nrl-ft-ladder')).toBeNull();
  });

  it('reads the settled League interval when the report did not see kickoff', async () => {
    await leagueCareer();
    const scheduled = leagueSeasonView(getState())!.fixtures.find(match => match.stageKind === 'league'
      && [match.bridge.homeId, match.bridge.awayId].includes('player'))!;
    while (getState().week < scheduled.slot!) playSlot();
    const opening = leagueSeasonView(getState())!.ladder.find(row => row.clubId === 'player')!;
    const kickoff: { match?: Events['match:started'] } = {};
    const off = bus.on('match:started', event => { kickoff.match = event; });
    let stopReport: (() => void) | undefined;
    try {
      document.body.classList.add('nrl-match-active');
      advanceWeek();
      expect(kickoff.match?.fixture.round).toBe(1);
      stopReport = initMatchReport();
      finishMatch(kickoff.match!);
      vi.advanceTimersByTime(motion.scoreLead);

      const panel = (document.body as unknown as StubNode).querySelector('.nrl-ft-ladder')!;
      const player = panel.querySelector('[data-player]')!;
      expect(Number(player.children[2]?.textContent)).toBe(opening.played);
      vi.advanceTimersByTime(motion.numbersAt);
      expect(Number(player.children[2]?.textContent)).toBe(opening.played + 1);
    } finally {
      off();
      stopReport?.();
      clearHeldWeek();
      clearTickHooks();
    }
  });

  describe('What won it in a calendar career (#1585): the tally comes with match:finished, the report waits for match:committed', () => {
    const played: Events['match:finished']['result'] = {
      homeScore: 24, awayScore: 0, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
      stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
    };
    /** A trait credit for the player's own side, whichever end of the fixture he is. */
    const tally = (fixture: Events['match:finished']['fixture'], name: string): NonNullable<Events['match:finished']['whatWon']> =>
      ({ traits: [{ side: fixture.homeId === 'player' ? 'home' : 'away', player: name, trait: 'Dancing Feet I', count: 4 }], specials: [] });

    async function twoPlayerFixtures() {
      await leagueCareer();
      const mine = leagueSeasonView(getState())!.fixtures
        .filter(f => f.stageKind === 'league' && [f.bridge.homeId, f.bridge.awayId].includes('player'))
        .map(f => f.bridge);
      expect(mine.length).toBeGreaterThan(1);
      return { first: mine[0]!, other: mine[1]! };
    }
    const reportOpen = () => (document.body as unknown as StubNode).querySelector('.nrl-report') !== null;
    const section = () => (document.body as unknown as StubNode).querySelector('[data-what-won-it]');
    const report = (fixture: Events['match:finished']['fixture'], whatWon?: Events['match:finished']['whatWon']) => {
      bus.emit('match:finished', { fixture, result: played, ...(whatWon ? { whatWon } : {}) });
    };
    const commit = (fixture: Events['match:finished']['fixture']) => bus.emit('match:committed', { fixture, result: played });

    it('finished with a tally, then committed for the same fixture, opens the report with the section', async () => {
      const { first } = await twoPlayerFixtures();
      const stop = initMatchReport();
      try {
        report(first, tally(first, 'Ben Rowe'));
        expect(section()).toBeNull(); // a calendar career's report waits for the commit
        commit(first);
        expect(section()).not.toBeNull();
        expect(section()!.words()).toContain('Fired 4 times');
      } finally { stop(); closeModal(); clearHeldWeek(); clearTickHooks(); }
    });

    it('a commit for a different fixture does not inherit the earlier tally', async () => {
      const { first, other } = await twoPlayerFixtures();
      const stop = initMatchReport();
      try {
        report(first, tally(first, 'Ben Rowe'));
        commit(other);
        expect(reportOpen()).toBe(true);
        expect(section()).toBeNull();
      } finally { stop(); closeModal(); clearHeldWeek(); clearTickHooks(); }
    });

    it('a later finish without a tally clears the earlier one', async () => {
      const { first } = await twoPlayerFixtures();
      const stop = initMatchReport();
      try {
        report(first, tally(first, 'Ben Rowe'));
        report(first);
        commit(first);
        expect(reportOpen()).toBe(true);
        expect(section()).toBeNull();
      } finally { stop(); closeModal(); clearHeldWeek(); clearTickHooks(); }
    });
  });

  it.each([false, true])('reads the pre-round ladder when the match is resumed = %s', resumed => {
    initLeague(createLegacyGame('Cut Test', 573));
    const kickoff: { match?: Events['match:started'] } = {};
    const off = bus.on('match:started', event => { kickoff.match = event; });
    const stopReport = initMatchReport();
    try {
      registerFixturesSystem();
      registerPlayerMatchSystem();
      document.body.classList.add('nrl-match-active');
      expect(getState().league.ladder[0]?.clubId).toBe('player');
      advanceWeek();
      expect(getState().league.ladder.filter(row => row.clubId !== 'player' && row.played === 1)).toHaveLength(14);
      if (resumed) expect(resumePlayerMatch()).toBe(true);
      finishMatch(kickoff.match!);
      vi.advanceTimersByTime(motion.scoreLead);
      const panel = (document.body as unknown as StubNode).querySelector('.nrl-ft-ladder')!;
      const player = panel.querySelector('[data-player]')!;
      expect(player.children[0]?.textContent).toBe('1');
      for (const row of panel.querySelectorAll('.nrl-ft-ladder-row').filter(row => !row.hasAttribute('aria-hidden'))) {
        expect(row.children[2]?.textContent).toBe('0');
      }
      vi.advanceTimersByTime(motion.numbersAt);
      expect(player.children[2]?.textContent).toBe('1');
    } finally {
      off();
      stopReport();
      clearHeldWeek();
      clearTickHooks();
    }
  });

  it.each([true, false])('opens the report with What won it from the tally that came with the finish (#1585), and none without it = %s', withTally => {
    initLeague(createLegacyGame('Won Test', 573));
    const kickoff: { match?: Events['match:started'] } = {};
    const off = bus.on('match:started', event => { kickoff.match = event; });
    const stopReport = initMatchReport();
    try {
      registerFixturesSystem();
      registerPlayerMatchSystem();
      advanceWeek();
      const { fixture, home, away } = kickoff.match!;
      const mine = fixture.homeId === 'player' ? 'home' : 'away';
      const name = (mine === 'home' ? home : away).roster![0]!.name;
      // No match screen up: the report opens on its own, as in the soak.
      bus.emit('match:finished', { fixture, result: {
        homeScore: 24, awayScore: 0, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
        stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } },
      ...(withTally ? { whatWon: { traits: [{ side: mine, player: name, trait: 'Dancing Feet I', count: 4 }], specials: [] } } : {}) });
      const modal = (document.body as unknown as StubNode);
      expect(modal.querySelector('[data-what-won-it]') !== null).toBe(withTally);
      if (withTally) expect(modal.querySelector('[data-what-won-it]')!.words()).toContain('Fired 4 times');
    } finally {
      off();
      stopReport();
      clearHeldWeek();
      clearTickHooks();
    }
  });
});
