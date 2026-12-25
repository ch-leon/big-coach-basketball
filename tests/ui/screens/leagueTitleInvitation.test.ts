import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../../src/core/events';
import { __setStorage, __unlockSaves, flushSaveMeta, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState } from '../../../src/core/state';
import { slotKey } from '../../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../../src/core/time';
import { registerAllSystems } from '../../../src/qa/soak';
import { prepareLeagueCareer } from '../../../src/systems/leagueCareerSetup';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { initSeasonEndFeedback, openHistoryScreen } from '../../../src/ui/screens/history';
import { openLeagueSelection } from '../../../src/ui/screens/leagueSelection';
import { stubDocument, type StubNode } from '../stubDom';
import { EMPTY_MATCH } from '../../helpers/result';

const invitation = '[data-nrl-league-invitation]';
const nextSeason = '[data-review-choose-league]';
const choice = (id: string) => `[data-nrl-league-choice="${id}"]`;
const query = (selector: string) => (document.body as unknown as StubNode).querySelector(selector);
const tap = (label: string) => (document.body as unknown as StubNode).all()
  .find(node => node.tagName === 'BUTTON' && node.textContent === label)!.click();

async function startCareer() {
  const bytes = new Map<string, string>();
  const storage = { getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { bytes.set(key, value); },
    removeItem: (key: string) => { bytes.delete(key); } };
  vi.stubGlobal('localStorage', storage);
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
  loadState(await prepareLeagueCareer({ clubName: 'Seabirds', seed: 573 }));
  stubDocument();
  registerAllSystems();
  const onChooseLeague = vi.fn((invitationLeagueId?: string) => openLeagueSelection({ invitationLeagueId }));
  initSeasonEndFeedback({ onChooseLeague });
  openLeagueSelection();
  tap('Confirm league');
  expect(getState().competitions!.leagueCareer!.phase).toBe('active');
  return { bytes, onChooseLeague };
}

function playSeason(winFinal: boolean): Events['match:finished'] {
  let lastResult: Events['match:finished'] | undefined;
  const weeks = getState().competitions!.calendar!.slots.length;
  const off = bus.on('match:started', ({ fixture }) => {
    const homeWins = (fixture.homeId === getState().clubId) === (winFinal || getState().week < weeks);
    lastResult = { fixture, result: {
      homeScore: homeWins ? 24 : 0, awayScore: homeWins ? 0 : 24,
      events: [], injuries: [], ...EMPTY_MATCH,
    } };
  });
  for (let week = 1; week <= weeks; week++) {
    lastResult = undefined;
    advanceWeek();
    if (lastResult) bus.emit('match:finished', lastResult);
  }
  off();
  if (!lastResult) throw new Error('Expected the club to play in the grand final');
  // Awards night comes before the review.
  query('[data-awards-skip]')!.click();
  return lastResult;
}

/** Confirm the selected league, letting any expiring deals lapse at the rollover warning. */
function confirmLeague() {
  tap('Confirm league');
  if (query('[data-contract-expiry]')) tap('Start season anyway');
}

afterEach(() => {
  closeModal();
  closeScreen();
  clearHeldWeek();
  clearSeasonHooks();
  clearTickHooks();
  bus.clear();
  flushSaveMeta();
  __setStorage(null);
  vi.unstubAllGlobals();
});

describe('League title invitation', () => {
  it.each(['Accept', 'Not yet'])('opens once on a Local title and keeps the saved season closed after %s', async answer => {
    const { bytes, onChooseLeague } = await startCareer();
    const [local, championship] = getState().competitions!.world!.divisions;
    const seasonEnded = vi.fn<(event: Events['season:ended']) => void>();
    bus.on('season:ended', seasonEnded);
    const lastResult = playSeason(true);
    expect(onChooseLeague).not.toHaveBeenCalled();
    expect(query(invitation)).toBeNull();
    expect(query(nextSeason)?.textContent).toContain('Season 2');
    query(nextSeason)!.click();
    expect(onChooseLeague).toHaveBeenCalledTimes(1);
    expect(onChooseLeague).toHaveBeenCalledWith(championship!.id);
    const dialog = query('[data-nrl-league-selection]');
    expect(query(invitation)?.words()).toMatch(/Championship would like you to join us next season.*\$40,000 prize.*Average rival strength.*Annual salary cap.*Base match pay/);
    const closed = getState();
    const saved = bytes.get(slotKey(1));

    tap(answer);
    expect(query('[data-nrl-league-selection]')).toBe(dialog);
    expect(query(invitation)).toBeNull();
    expect(query(choice(championship!.id))?.words()).toContain('Unlocked');
    expect(query(choice((answer === 'Accept' ? championship : local)!.id))?.getAttribute('aria-pressed')).toBe('true');
    expect(getState()).toBe(closed);
    expect(bytes.get(slotKey(1))).toBe(saved);
    expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');

    bus.emit('match:finished', lastResult);
    expect(seasonEnded).toHaveBeenCalledTimes(1);
    bus.emit('season:ended', seasonEnded.mock.calls[0]![0]);
    expect(onChooseLeague).toHaveBeenCalledTimes(1);
    expect(getState()).toBe(closed);
    closeModal();
    openHistoryScreen();
    query('.nrl-history-review')!.click();
    expect(query('[data-season-review]')).toBeTruthy();
    expect(query(invitation)).toBeNull();

    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw new Error(`Closed save failed to load (${reloaded.status})`);
    loadState(reloaded.state);
    closeScreen();
    openLeagueSelection();
    expect(query(invitation)).toBeNull();
    expect(query(choice(championship!.id))?.words()).toContain('Unlocked');

    if (answer === 'Not yet') {
      confirmLeague();
      playSeason(true);
      expect(getState().history[1]?.league?.titlePrize?.reason).toBe('repeat-title');
      expect(onChooseLeague).toHaveBeenCalledTimes(1);
      expect(query(invitation)).toBeNull();
    }
  }, 120_000);

  it('keeps Championship locked after a grand final loss and explains how to earn it', async () => {
    const { onChooseLeague } = await startCareer();
    const championship = getState().competitions!.world!.divisions[1]!;
    playSeason(false);
    const entry = getState().history[0]!;
    expect(entry.premiership).toBe(false);
    expect(entry.league!.lastPlayerFinal?.fixtureId).toBe(entry.league!.final?.fixtureId);
    expect(query(invitation)).toBeNull();
    expect(onChooseLeague).not.toHaveBeenCalled();
    query(nextSeason)!.click();
    query(choice(championship.id))!.click();
    expect(query(choice(championship.id))?.getAttribute('data-eligibility')).toBe('locked');
    expect(query('[data-nrl-league-selection-status]')?.words()).toContain('Win the Local League finals title');
  }, 120_000);

  it('offers Premier after the first Championship title', async () => {
    await startCareer();
    playSeason(true);
    query(nextSeason)!.click();
    tap('Accept');
    confirmLeague();
    expect(getState().competitions!.leagueCareer!.accepted!.leagueId).toBe(getState().competitions!.world!.divisions[1]!.id);
    playSeason(true);
    expect(query(nextSeason)?.textContent).toContain('Season 3');
    query(nextSeason)!.click();
    expect(query(invitation)?.words()).toMatch(/Premier League would like you to join us next season.*\$50,000 prize/);
  }, 120_000);
});
