import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __setCommercial } from '../../src/commercial/flags';
import { __resetDemo } from '../../src/commercial/demo';
import { __resetEntitlementService, getEntitlementService } from '../../src/commercial/entitlements';
import { bus, type Events } from '../../src/core/events';
import { getState, loadState } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearTickHooks, failedIntervalProblem, weekHeld } from '../../src/core/time';
import { runMatch } from '../../src/match/league/match';
import { commitFirstChoice, firstChoices } from '../../src/prologue/firstDay';
import { firstReunion, followReunionNews } from '../../src/prologue/reunion';
import { getCurrentFixture, registerFixturesSystem } from '../../src/systems/fixtures';
import { readLiveMatch } from '../../src/systems/liveMatchRecord';
import { registerPlayerMatchSystem, resumePlayerMatch } from '../../src/systems/matchday';
import { chooseOpenCupEntry, previewOpenCupEntry } from '../../src/systems/openCupEntry';
import { initNewsInbox, NewsInbox } from '../../src/ui/inbox';
import { localClub, localStore, reopen } from './local';

beforeEach(() => {
  localStore();
  registerPlayerMatchSystem();
  registerFixturesSystem();
});
afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  bus.clear();
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  vi.unstubAllGlobals();
});

// The published AU draw pairs Local with the Premier Reapers at either venue.
// No fixture swap, forced score or special route through the divisions.
async function cupWeek(won: boolean) {
  const club = await localClub(won, won ? 50 : 24);
  expect(club.competitions!.leagueCareer!.initialFields['au-premier']).toContain('rival-reapers');
  expect(commitFirstChoice(firstChoices(club).builds[0]!).ok).toBe(true);
  expect(commitFirstChoice(firstChoices(getState()).signings[0]!).ok).toBe(true);
  await getEntitlementService().purchase('standard');
  const inbox = new NewsInbox();
  initNewsInbox(inbox);
  followReunionNews();
  advanceWeeks(5);
  expect(failedIntervalProblem()).toBeNull();
  expect(getState().week).toBe(6);
  const preview = previewOpenCupEntry(getState());
  if (!preview.ok) throw new Error(preview.message);
  const entered = chooseOpenCupEntry(getState(), { ...preview.preview, choice: 'enter' });
  if (!entered.ok) throw new Error(entered.message);
  loadState(entered.state);
  advanceWeeks(1);
  expect(getState().week).toBe(7);
  const fixture = getCurrentFixture(getState(), club.clubId)!;
  expect(fixture.homeId).toBe(won ? club.clubId : 'rival-reapers');
  const story = firstReunion(getState(), fixture)!;
  expect(story.contest).toContain('Open Cup');
  expect(story.line).toContain(won ? 'won them a premiership' : 'Your old board will be watching');
  expect(story.fixture).toContain('Redcliffe Reapers');
  expect(story.fixture).toContain('Bandits');
  expect(inbox.items().filter(item => item.text.includes(story.line))).toHaveLength(1);
  expect(story.champion).toBe(won);
  expect(inbox.items().find(item => item.text.includes(story.line))!.mood).toBe(won ? 'pleased' : undefined);
  return { story, fixture };
}

it.each([true, false])('announces the first real cup tie once, even across a restart at tick zero (champion=%s)', async won => {
  const { story, fixture } = await cupWeek(won);
  const matches: Events['match:started'][] = [];
  bus.on('match:started', match => matches.push(match));
  advanceWeek();
  expect(matches[0]?.reunion).toEqual(story);
  expect(readLiveMatch()?.tick).toBe(0);
  expect(resumePlayerMatch()).toBe(true);
  expect(matches[1]?.reunion).toBeUndefined();
  clearHeldWeek();
  const checkpoint = reopen();
  expect(getCurrentFixture(checkpoint, checkpoint.clubId)).toEqual(fixture);
  advanceWeek();
  const resumed = matches[2]!;
  expect(resumed.reunion).toBeUndefined();
  const result = runMatch(resumed.home, resumed.away, { seed: resumed.live.seed, weather: resumed.live.weather });
  bus.emit('match:finished', { fixture: resumed.fixture, result });
  expect(failedIntervalProblem()).toBeNull();
  expect(weekHeld()).toBe(false);
  expect(readLiveMatch()).toBeNull();
  const after = reopen();
  expect(after.week).toBe(8);
  expect(after.prologue?.reunion).toBe(story.id);
  expect(firstReunion({ ...checkpoint, prologue: after.prologue! }, fixture)).toBeUndefined();
}, 90000);

it('also remembers a meeting played by fast forward', async () => {
  const { story } = await cupWeek(false);
  advanceWeeks(1);
  expect(getState().week).toBe(8);
  expect(getState().prologue?.reunion).toBe(story.id);
}, 90000);
