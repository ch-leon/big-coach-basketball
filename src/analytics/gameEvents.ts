// Observe the coach's actions and settled fixtures. No identifiers leave this module.
import { bus } from '../core/events';
import { getActiveSlot } from '../core/save';
import { stateInstallation, type Fixture, type GameState } from '../core/state';
import { browserStorage, careerNamespace, type StorageLike } from '../core/storage/local';
import { clubReady, demoBlocked } from '../commercial/demo';
import { fixtureBridge } from '../systems/competitionCalendar';
import { isFinalsRound, PLAYER_ID } from '../systems/fixtures';
import { kickoffDelay, localDay, openMilestones } from './careerMilestones';
import type { FixtureType, MatchOutcome } from './events';
import { gameAnalyticsEnabled, track } from './index';

export function playerOutcome(f: Fixture, club = PLAYER_ID): MatchOutcome | null {
  if (!f.result || (f.homeId !== club && f.awayId !== club)) return null;
  const winner = (f.result as { winnerId?: string }).winnerId;
  if (winner) return winner === club ? 'win' : 'loss';
  const { homeScore, awayScore } = f.result;
  if (homeScore === awayScore) return 'draw';
  return (homeScore > awayScore) === (f.homeId === club) ? 'win' : 'loss';
}

function fixtureId(f: Fixture): string {
  return f.id && f.competitionId ? JSON.stringify([f.competitionId, f.id]) : JSON.stringify([f.round, f.homeId, f.awayId]);
}

function fixtureType(s: GameState, f: Fixture): FixtureType {
  const instance = s.competitions?.instances.find(i => i.id === f.competitionId);
  if (!instance) return f.round <= 0 ? 'trial' : isFinalsRound(f.round) ? 'finals' : 'league';
  switch (instance.definition.format.kind) {
    case 'league': return instance.definition.stages.find(stage => stage.id === f.stageId)?.kind === 'knockout' ? 'finals' : 'league';
    case 'exhibition': return 'trial';
    case 'series': return 'series';
    default: return 'cup';
  }
}

/** A legacy fixture must already have existed unplayed in this career. */
export function newResults(prev: readonly Fixture[], next: readonly Fixture[]): Fixture[] {
  const before = new Set(prev.filter(f => !f.result).map(fixtureId));
  return next.filter(f => playerOutcome(f) && before.has(fixtureId(f)));
}

interface CareerOptions { storage?: StorageLike | null; slot?: number; now?: () => number }

export function initGameAnalytics(start: GameState, fresh: boolean, options: CareerOptions = {}): () => void {
  if (!gameAnalyticsEnabled() || careerNamespace() !== null) return () => {};
  const slot = options.slot ?? getActiveSlot();
  const now = options.now ?? Date.now;
  const marks = openMilestones(options.storage === undefined ? browserStorage() : options.storage, slot,
    start.competitions?.leagueCareer?.scheduleSeed ?? null, fresh, now());
  let installation = stateInstallation();
  const current = (): boolean => stateInstallation() === installation && getActiveSlot() === slot
    && careerNamespace() === null && gameAnalyticsEnabled();
  let state = start;
  let live: Fixture | undefined;
  let playback: { key: string; skipped: boolean } | undefined;
  if (fresh) track('career_started', { difficulty: start.settings.difficulty });
  else if (localDay(now()) > localDay(marks.openedAt) && marks.first('return')) track('career_returned_later_day', {});

  function finish(s: GameState, f: Fixture, forfeit: boolean): void {
    const result = playerOutcome(f, s.clubId ?? PLAYER_ID);
    if (!result) return;
    const id = fixtureId(f);
    const key = s.season + ':' + id;
    const method = forfeit ? 'forfeit' : playback?.key !== key ? 'fast_forward' : playback.skipped ? 'skip_to_full_time' : 'watched';
    if (playback?.key === key) playback = undefined;
    if (live && fixtureId(live) === id) live = undefined;
    if (!marks.fixtureOnce(s.season, id, 'finished')) return;
    track('match_finished', { result, difficulty: s.settings.difficulty, fixture_type: fixtureType(s, f), finish_method: method });
  }

  function first(name: 'first_signing' | 'first_starting_nine_change' | 'first_facility_built' | 'demo_completed'): void {
    if (current() && marks.first(name)) track(name, {});
  }
  const off = [
    bus.on('state:changed', next => {
      const before = state;
      state = next;
      if (stateInstallation() !== installation) {
        live = undefined;
        playback = undefined;
        // Choosing a league and other verified club decisions reinstall the same career.
        // A replaced/imported slot has lost its markers, even with an identical schedule seed.
        const seed = start.competitions?.leagueCareer?.scheduleSeed;
        if (seed !== undefined && next.competitions?.leagueCareer?.scheduleSeed === seed && marks.stillOwnsSlot()) {
          installation = stateInstallation();
        }
        return;
      }
      if (next.competitions?.leagueCareer || before.league.fixtures === next.league.fixtures || !current()) return;
      const added = newResults(before.league.fixtures, next.league.fixtures);
      if (before.season === next.season && added.length === 1) finish(next, added[0]!, !!added[0]!.unplayed);
    }),
    bus.on('league:fixtures-settled', ({ before, after }) => {
      if (!current()) return;
      for (const original of before.competitions?.instances ?? []) {
        if (original.season !== before.season || !original.entrantIds.includes(before.clubId)) continue;
        const next = after.competitions?.instances.find(i => i.id === original.id);
        if (!next || next.fixtures === original.fixtures) continue;
        for (const f of original.fixtures) {
          if (f.result || (f.homeId !== before.clubId && f.awayId !== before.clubId)) continue;
          const done = next.fixtures.find(n => n.id === f.id);
          if (done?.status === 'completed' && done.result) {
            finish(after, fixtureBridge({ instance: next, fixture: done }), done.result.decider === 'forfeit');
          }
        }
      }
    }),
    bus.on('match:started', ({ fixture }) => {
      const club = state.clubId ?? PLAYER_ID;
      if (!current() || fixture.result || (fixture.homeId !== club && fixture.awayId !== club)) return;
      live = fixture;
      const ordinal = marks.startFixture(state.season + ':' + fixtureId(fixture));
      const props = { fixture_type: fixtureType(state, fixture) };
      if (ordinal === 1) track('first_kickoff', { ...props, time_to_kickoff: kickoffDelay(now() - marks.openedAt) });
      if (ordinal === 2) track('second_fixture_started', props);
    }),
    bus.on('match:finished', ({ fixture, skipped }) => {
      if (current() && live === fixture) playback = { key: state.season + ':' + fixtureId(fixture), skipped: !!skipped };
    }),
    bus.on('match:coach-called', ({ fixture }) => {
      if (current() && live === fixture && marks.first('call')) track('first_live_call', { fixture_type: fixtureType(state, fixture) });
    }),
    bus.on('match:call-paid', ({ call, fixture }) => {
      if (current() && fixture && live === fixture && call !== 'kickoff-short' && call !== 'kickoff-long' && marks.first('payoff')) {
        track('first_call_payoff', { fixture_type: fixtureType(state, fixture) });
      }
    }),
    bus.on('match:halftime-plan', ({ fixture, action }) => {
      if (current() && live === fixture && marks.fixtureOnce(state.season, fixtureId(fixture), action)) {
        track(action === 'shown' ? 'halftime_plan_shown' : 'halftime_plan_changed', { fixture_type: fixtureType(state, fixture) });
      }
    }),
    bus.on('player:signed', () => first('first_signing')),
    bus.on('lineup:starters-edited', () => first('first_starting_nine_change')),
    bus.on('facility:built', () => first('first_facility_built')),
    bus.on('week:advanced', () => { if (!state.prologue && current() && demoBlocked(state)) first('demo_completed'); }),
    bus.on('commercial:demoEnded', () => { if (!state.prologue) first('demo_completed'); }),
    bus.on('commercial:clubReady', () => { if (clubReady(state) && demoBlocked(state)) first('demo_completed'); }),
    bus.on('season:ended', ({ season }) => { if (current()) track('season_finished', {}, String(season)); }),
  ];
  return () => off.forEach(unsubscribe => unsubscribe());
}
