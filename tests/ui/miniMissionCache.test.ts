// The top bar asks for the tracked mini mission on every state:changed (#1537). It reuses the
// last view until a field the view read is replaced, and recomputes the same answer after.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { miniMissionRunKey } from '../../src/data/miniMissions';
import { LINEUP_SLOTS, placeAt } from '../../src/systems/lineup';
import { discovery } from '../../src/systems/miniMissions/discovery';
import * as views from '../../src/systems/miniMissions/view';
import { resetTrackedMiniMissionView, trackedMiniMissionView } from '../../src/ui/miniMission';
import { draw, ezra } from '../helpers/miniMissionDiscovery';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element', StubNode);
  vi.stubGlobal('HTMLElement', StubNode);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  resetTrackedMiniMissionView();
});

/** Ezra's unhappy talk on the go before the Week 8 game. */
async function tracking() {
  const s = await draw(151, 8);
  const { season, clubId, week } = s;
  const eventId = `unhappyTalk-s${season}w${week - 1}`;
  const [terms] = discovery.options(s, { ruleVersion: 1, season, clubId, eventId, runKey: miniMissionRunKey(season, clubId, eventId) });
  if (terms?.kind !== 'unhappyTalk') throw Error('Expected a qualified reserve');
  const active = { terms, acceptedAt: s.competitions!.calendar!.elapsedIntervals, phase: 'active' as const, won: 0, used: 0, log: [] };
  setState({ miniMissions: { ...s.miniMissions, offered: [terms.kind], active } });
  const views$ = vi.spyOn(views, 'miniMissionView');
  return { s: getState(), terms, views: views$ };
}

/** What an uncached tracker would show for `s`. */
const fresh = (s: GameState) => views.miniMissionView(s, views.trackedMiniMission(s)!);

describe('tracked mini mission cache', () => {
  it('reuses the view when only unrelated fields change', async () => {
    const { s, views } = await tracking();
    const first = trackedMiniMissionView(s);
    expect(first).toMatchObject({ title: expect.any(String), earned: 0 });
    expect(views).toHaveBeenCalledTimes(1);
    expect(trackedMiniMissionView(s)).toBe(first);
    const unrelated: Partial<GameState>[] = [
      { money: s.money + 50_000 },
      { reputation: s.reputation + 5 },
      { boardPatience: s.boardPatience - 1 },
      { eventDeck: { ...s.eventDeck, pending: [] } },
      { finance: { ...s.finance } },
      { objectives: [...s.objectives] },
      { history: [...s.history] },
      { staff: { ...s.staff } },
    ];
    let next = s;
    for (const patch of unrelated) {
      setState(patch);
      next = getState();
      expect(trackedMiniMissionView(next), Object.keys(patch)[0]).toBe(first);
    }
    expect(views).toHaveBeenCalledTimes(1);
    expect(next).not.toBe(s);
  });

  it('recomputes, and matches an uncached view, when an input changes', async () => {
    const { s, views } = await tracking();
    trackedMiniMissionView(s);
    const run = s.miniMissions.active!;
    const kid = ezra(s);
    const changes: [string, GameState][] = [
      ['week', { ...s, week: s.week + 1 }],
      ['active mission', { ...s, miniMissions: { ...s.miniMissions, active: { ...run, won: 1, used: 1 } } }],
      ['lineup', { ...s, lineup: placeAt(s.lineup, { kind: 'starter', slot: LINEUP_SLOTS.indexOf('second-row') }, kid.id) }],
      ['training plan', { ...s, training: { ...s.training } }],
      ['squad', { ...s, squad: s.squad.map(p => p.id === kid.id ? { ...p, injuredWeeks: 5 } : p) }],
      ['league', { ...s, league: { ...s.league } }],
      ['competitions', { ...s, competitions: { ...s.competitions! } }],
      ['settings', { ...s, settings: { ...s.settings, spendPointsMyself: !s.settings.spendPointsMyself } }],
    ];
    for (const [what, next] of changes) {
      views.mockClear();
      const cached = trackedMiniMissionView(next);
      expect(views, what).toHaveBeenCalledTimes(1);
      expect(cached, what).toEqual(fresh(next));
      // ...and that answer is reused for the same inputs.
      expect(trackedMiniMissionView({ ...next, money: next.money + 1 }), what).toBe(cached);
    }
    // The recomputed answers do change with them.
    expect(trackedMiniMissionView(changes[4][1])).toMatchObject({ status: 'Paused', blocked: expect.stringMatching(/injured/i) });
    expect(trackedMiniMissionView(changes[1][1])).toMatchObject({ earned: 1 });
  });

  it('drops the mission when the coach is sacked or the mission closes', async () => {
    const { s } = await tracking();
    expect(trackedMiniMissionView(s)).toBeTruthy();
    expect(trackedMiniMissionView({ ...s, sacked: { season: s.season, reason: 'Board decision' } })).toBeUndefined();
    expect(trackedMiniMissionView({ ...s, miniMissions: { ...s.miniMissions, active: null } })).toBeUndefined();
    expect(trackedMiniMissionView(s)).toBeTruthy();
  });

  it('never carries a view into another career, even one built from the same objects', async () => {
    const { s, views } = await tracking();
    const first = trackedMiniMissionView(s);
    loadState(s);
    views.mockClear();
    const after = trackedMiniMissionView(getState());
    expect(views).toHaveBeenCalledTimes(1);
    expect(after).not.toBe(first);
    expect(after).toEqual(fresh(getState()));
  });
});
