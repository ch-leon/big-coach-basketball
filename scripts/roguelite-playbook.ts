// Informed coaching outside the comparison cohort. All cards, purchases and
// scores come from a fresh, empty-library career. Test qualifying packs in
// seed order through the first matched carry and retain earlier failures.
import { bus, type Events } from '../src/core/events';
import { getState, loadState, type GameState } from '../src/core/state';
import { advanceWeek, failedIntervalProblem } from '../src/core/time';
import type { CallInput } from '../src/match/league/calls';
import { LiveSim } from '../src/match/league/live';
import { MatchRecorder, runMatch } from '../src/match/league/match';
import { roleSlot } from '../src/match/league/plays';
import { FULLBACK, KICKER, PROP } from '../src/match/league/roles';
import { fullMatch } from '../src/match/league/rules';
import { selectedPair } from '../src/qa/rogueliteCatalogue';
import { advanceWeekAsTapped, buildFirstFree, registerAllSystems } from '../src/qa/soak';
import { passPick, useOpeningCard } from '../src/systems/cardWeek';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../src/systems/leagueEntry';
import { commitLineup, setRotation, setTactics } from '../src/systems/lineup';
import { buyPlay, takePlay } from '../src/systems/playbook';
import { hireAttackCoach } from '../src/systems/staff';

type Route = 'cut-out-winger' | 'offload';

// Use the matchday sheet, actual controls and the same tick input method
// as the balance harness. Replay with the calls before settling the game.
function callWhenLegal(route: Route) {
  const kickoff: { match?: Events['match:started'] } = {};
  const off = bus.on('match:started', event => { kickoff.match = event; });
  try { advanceWeek(); } finally { off(); }
  if (!kickoff.match) throw new Error('No kickoff at League fixture');
  const { home, away, live, fixture } = kickoff.match;
  const side = live.coachSide;
  if (!side || (route === 'offload' && !live.unlockedCalls?.includes('offload')))
    throw new Error('The call is missing on matchday');
  const calls: CallInput[] = [];
  const options = { ...live, length: fullMatch(), calls };
  const sim = new LiveSim(home, away, live.seed, options);
  const recorder = new MatchRecorder({ home: home.clubId, away: away.clubId });
  while (!sim.finished) {
    if (sim.tick >= 100_000) throw new Error('League game stalled');
    const tick = sim.tick + 1;
    if (route === 'offload') {
      if (!sim.callRefusal(side, 'offload')) calls.push({ side, tick, call: 'offload' });
    } else if (!sim.callRefusal(side, 'set-play', route)) calls.push({ side, tick, call: 'set-play', play: route });
    sim.step();
    if (sim.tickEvents.length) recorder.add(sim.tickEvents, sim.snapshot());
    recorder.clock(sim.matchSeconds);
  }
  const result = recorder.result(sim);
  if (JSON.stringify(result) !== JSON.stringify(runMatch(home, away, options))) throw new Error('Coach call replay changed');
  const events = result.events.flatMap(e => e.teamId === getState().clubId && e.cardWeekPlay?.play === route ? [e.cardWeekPlay] : []);
  bus.emit('match:finished', { fixture, result });
  return { calls: calls.length, attempts: events.length, supported: events.filter(e => e.support).length,
    noRelease: events.filter(e => e.outcome === 'no-release').length, matched: events.filter(e => e.matched).length,
    carries: events.filter(e => e.matched && e.outcome === 'carry').length };
}

function coach(state: GameState, route: Route, required: string[], bytes: Map<string, string>,
  resume: (bytes: Map<string, string>) => void, keepOn = false) {
  const opening = state.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const preview = previewLeagueEntry(state, 'au-local');
  if (!preview.ok) throw new Error(preview.message);
  const entry = acceptLeagueEntry(state, preview.preview);
  if (!entry.ok) throw new Error(entry.message);
  loadState(entry.state);
  registerAllSystems();
  const use = (id: string, slot?: number) => {
    const target = slot === undefined ? undefined : getState().lineup.starters[slot] ?? undefined;
    const result = useOpeningCard(id, 'play', target);
    if (!result.ok) throw new Error(id + ' refused: ' + result.reason);
  };
  const start = getState().money;
  if (route === 'offload') {
    use(required[0]!, required[0] === 'razzleDazzle' ? PROP : undefined);
    use(required[1]!, required[1] === 'jets' ? FULLBACK : undefined);
    use('blueprint:coachsOffice');
  } else {
    use(required[0]!, required[0] === 'playmaker' ? KICKER : undefined);
    use(required[1]!, ['marksman', 'jets'].includes(required[1]!) ? roleSlot('wing', 'left') : undefined);
  }
  if (!selectedPair(getState()).selected || selectedPair(getState()).available) throw new Error('Expected a pair without its call');
  if (route === 'offload') {
    if (!buildFirstFree('coachsOffice')) throw new Error('Could not construct office');
    if (keepOn) {
      const tight = setTactics(getState().lineup, { attack: 'grind' });
      if (!commitLineup(setRotation(tight, 'off'))) throw new Error('Could not keep the pair on the field');
    }
  } else {
    if (!hireAttackCoach('width') || !buyPlay(route)) throw new Error('Could not appoint Width and buy Cut-out');
    takePlay(route);
  }
  resume(bytes);
  if (!selectedPair(getState()).available) throw new Error('Setup failed to unlock the route');
  const setupCost = start - getState().money;
  const games = [];
  for (let week = 0; week < 16 && games.length < 5; week++) {
    const s = getState();
    const due = s.competitions!.instances.some(i => i.definition.format.kind === 'league'
      && i.fixtures.some(f => f.slot === s.week && (f.homeId === s.clubId || f.awayId === s.clubId)));
    if (due) games.push({ week: s.week, available: selectedPair(s).available, ...callWhenLegal(route) });
    else advanceWeekAsTapped();
    if (failedIntervalProblem() || getState().week !== s.week + 1) throw new Error('Informed career stalled');
    if (games.some(g => g.carries)) break;
    while (getState().cardWeek!.offers.length) {
      const passed = passPick();
      if (!passed.ok) throw new Error(passed.reason);
    }
  }
  resume(bytes);
  return { route, setupCost, games };
}

export async function informed(version: number, runs: number, reset: () => Map<string, string>, resume: (bytes: Map<string, string>) => void) {
  const remaining = new Set<Route>(['cut-out-winger']);
  if (version >= 1) remaining.add('offload');
  const tested = new Set<Route>();
  const results = [];
  for (let seed = 1; seed <= runs && remaining.size; seed++) {
    reset();
    const state = await prepareLeagueCareer({ clubName: 'Study', seed, difficulty: 'normal', roguelite: true, deckVersionForQA: version });
    if (state.roguelite!.opening.library.length) throw new Error('Expected an empty library');
    const ids = state.roguelite!.opening.pack.map(c => c.cardId);
    const first = (...options: string[]) => options.find(id => ids.includes(id)) ?? '';
    for (const route of remaining) {
      const required = route === 'offload'
        ? [first('razzleDazzle', 'specialist:link-man'), first('jets', 'specialist:support-runner'), 'blueprint:coachsOffice']
        : [first('playmaker', 'halfbackSigning'), first('marksman', 'jets', 'rare-signing:winger',
          'specialist:flying-winger', 'specialist:corner-post')];
      if (!required.every(id => ids.includes(id))) continue;
      const played = coach(structuredClone(state), route, required, reset(), resume);
      const tight = route === 'offload' ? coach(structuredClone(state), route, required, reset(), resume, true).games : undefined;
      tested.add(route);
      results.push({ seed, required, ...played, tight });
      if (played.games.some(g => g.carries) || tight?.some(g => g.carries)) remaining.delete(route);
    }
  }
  return { results, noCarry: [...remaining], absent: [...remaining].filter(route => !tested.has(route)) };
}
