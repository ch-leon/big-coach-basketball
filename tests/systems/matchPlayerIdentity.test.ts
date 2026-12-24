import { afterEach, expect, it, onTestFinished } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves } from '../../src/core/save';
import { getState, loadState, setState } from '../../src/core/state';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { runMatch } from '../../src/match/league/match';
import { applyTuning } from '../../src/match/league/tuning';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { registerGameSystems } from '../../src/systems/registerGameSystems';
import { renamePlayer } from '../../src/systems/rename';

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
});

it('settles a played fixture to the correct starter when teammates share a name', async () => {
  // This career's opener has the two tries it needs with the hooker always at dummy-half (before engine revision 48).
  onTestFinished(applyTuning({ 'dhCover.on': 0, 'live.restartChaseOn': 0 }));
  const pending = await prepareLeagueCareer({ clubName: 'Audit FC', seed: 573, cardWeek: true });
  const leagueId = pending.competitions!.world!.profile.startingDivisionId;
  const preview = previewLeagueEntry(pending, leagueId);
  if (!preview.ok) throw Error(preview.message);
  const accepted = acceptLeagueEntry(pending, { leagueId, previewKey: preview.preview.previewKey });
  if (!accepted.ok) throw Error(accepted.message);
  const data = new Map<string, string>();
  __setStorage({ getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } });
  __unlockSaves();
  loadState(accepted.state);
  registerGameSystems();

  const scorer = getState().squad.find(p => p.name === 'Zeke Stampton')!;
  const namesake = getState().squad.find(p => p.name === 'Reece Rewiti')!;
  const renamed = renamePlayer(getState(), namesake.id, scorer.name);
  if (!renamed.ok) throw Error(renamed.why);
  if (!renamed.patch) throw Error('Expected a player rename');
  setState(renamed.patch);

  let kickoff: Events['match:started'] | undefined;
  bus.on('match:started', match => { kickoff = match; });
  for (let turn = 0; turn < 3 && !kickoff; turn++) advanceWeek();
  expect(kickoff).toBeDefined();
  const { fixture, home, away, live } = kickoff!;
  const own = home.clubId === accepted.state.clubId ? home : away;
  expect(own.roster?.filter(p => p.name === scorer.name).map(p => p.id)).toEqual(expect.arrayContaining([scorer.id, namesake.id]));

  const result = runMatch(home, away, live);
  const original = {
    ...own, roster: own.roster!.map(p => p.id === namesake.id ? { ...p, name: namesake.name } : p),
  };
  const withoutRename = runMatch(own === home ? original : home, own === away ? original : away, live);
  expect(result.stats).toEqual(withoutRename.stats);
  expect([result.homeScore, result.awayScore]).toEqual([withoutRename.homeScore, withoutRename.awayScore]);
  expect(result.events.map(({ player: _display, ...e }) => e)).toEqual(withoutRename.events.map(({ player: _display, ...e }) => e));
  const tries = result.events.filter(e => e.teamId === own.clubId && e.kind === 'try');
  expect(tries).toHaveLength(2);
  const before = getState();
  bus.emit('match:finished', { fixture, result });
  const after = getState();
  const delta = (id: string, key: 'games' | 'tries') =>
    after.squad.find(p => p.id === id)!.career![key] - before.squad.find(p => p.id === id)!.career![key];
  expect(after.squad.reduce((sum, p) => sum + delta(p.id, 'tries'), 0)).toBe(tries.length);
  expect(delta(scorer.id, 'tries')).toBe(1);
  expect(delta(namesake.id, 'tries')).toBe(0);
  expect(after.squad.find(p => p.id === scorer.id)?.seasonStats?.tries).toBe(1);
  expect(after.squad.find(p => p.id === namesake.id)?.seasonStats?.tries).toBe(0);
  expect(delta(scorer.id, 'games')).toBe(1);
  expect(delta(namesake.id, 'games')).toBe(1);
  expect(tries.filter(e => e.player === scorer.name).map(e => e.playerId)).toEqual([scorer.id]);
  expect(after.cardWeek?.lastMatch?.rows.find(r => r.playerId === namesake.id)?.tries).toBe(0);
  const replay = JSON.parse(JSON.stringify({ home, away, live }));
  expect(runMatch(replay.home, replay.away, replay.live)).toEqual(result);
}, 30_000);
