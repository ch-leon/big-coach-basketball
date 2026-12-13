import { beforeEach, describe, expect, it } from 'vitest';
import { setCareerNamespace } from '../../src/core/storage/local';
import { bus } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { TICK_ORDER } from '../../src/core/time';
import { openingLineup } from '../../src/qa/personas/cardWeek';
import { kickoffRoster } from '../../src/systems/rivalRound';
import { EVENTS_TICK_ORDER } from '../../src/systems/events';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { applyGear, grantGear, previewGear } from '../../src/systems/gear';
import { fitByKickoff, kickoffSquad } from '../../src/systems/kickoffFitness';
import { autoPickKeepingPlan, commitLineup } from '../../src/systems/lineup';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

describe('kickoff fitness', () => {
  it('allows one injury step, but no suspension step, before the match', async () => {
    expect(TICK_ORDER.injuries).toBeLessThan(TICK_ORDER.match);
    expect(TICK_ORDER.match).toBeLessThan(EVENTS_TICK_ORDER);
    await leagueCareer();
    const s = { ...getState(), facilities: [] };
    const p = { ...s.squad[0]!, injuredWeeks: 1 };
    expect(fitByKickoff(p, s)).toBe(true);
    expect(fitByKickoff({ ...p, injuredWeeks: 2 }, s)).toBe(false);
    expect(fitByKickoff({ ...p, injuredWeeks: 0, suspendedWeeks: 1 }, s)).toBe(false);
    expect(fitByKickoff({ ...p, suspendedWeeks: 1 }, s)).toBe(false);
    for (const defId of ['physioCentre', 'medicalBay'] as const) {
      const improved = { ...s, facilities: [{ defId, id: defId, level: 1 as const, x: 0, y: 0 }] };
      expect(fitByKickoff({ ...p, injuredWeeks: 2 }, improved)).toBe(true);
      expect(fitByKickoff({ ...p, injuredWeeks: 3 }, improved)).toBe(false);
    }
  });

  it('keeps a player away on a mission unavailable', async () => {
    await leagueCareer();
    const s = getState();
    const p = s.squad[0]!;
    const out = { missionId: 'roundabout' as const, playerId: p.id, playerName: p.name, season: s.season,
      leftAt: 0, weeksToGo: 1 as const, ask: null, smartsPaid: 0 };
    const away = { ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, out } } };
    expect(fitByKickoff(p, away)).toBe(false);
    expect(fitByKickoff({ ...p, injuredWeeks: 1 }, away)).toBe(false);
  });

  it('adds one week only once Strapping Tape is worn in', async () => {
    await leagueCareer();
    const s = grantGear(getState(), 'strappingTape', 'physioClinicSponsor').state;
    const p = { ...s.squad[0]!, injuredWeeks: 2 };
    const gear = previewGear(s, 'strappingTape', p.id);
    if (!gear.ok) throw Error(gear.message);
    setState({ clubLoop: applyGear(s, gear.preview).clubLoop });
    expect(fitByKickoff(p, { ...getState(), facilities: [] })).toBe(false);
    playSlot();
    const next = { ...getState(), facilities: [] };
    expect(fitByKickoff(p, next)).toBe(true);
    expect(fitByKickoff({ ...p, injuredWeeks: 3 }, next)).toBe(false);
  });

  it('picks the returning starter without healing him early, then plays him without a fill', async () => {
    await leagueCareer();
    while (!getCurrentFixture(getState(), getState().clubId)) playSlot();
    const before = getState();
    const [back, out] = before.lineup.starters;
    setState({ facilities: [], squad: before.squad.map(p => ({
      ...p, injuredWeeks: p.id === back ? 1 : p.id === out ? 2 : 0,
    })) });
    const s = getState();
    expect(openingLineup(s).starters.map(p => p?.id)).toContain(back);
    expect(kickoffRoster(s).map(p => p.id)).toContain(back);
    const pick = autoPickKeepingPlan(kickoffSquad(s), s.lineup);
    expect(pick.starters).toContain(back);
    expect([...pick.starters, ...pick.bench]).not.toContain(out);
    expect(commitLineup(pick)).toBe(true);
    expect(getState().squad.find(p => p.id === back)?.injuredWeeks).toBe(1);
    const notices: string[] = [];
    const starters: string[] = [];
    bus.on('ui:notify', n => notices.push(n.text));
    bus.on('match:started', ({ home, away }) => {
      const side = home.clubId === s.clubId ? home : away;
      starters.push(...side.roster!.map(p => p.id!));
    });
    expect(playSlot()).toBe(true);
    expect(starters).toContain(back);
    expect(starters).not.toContain(out);
    expect(notices.filter(text => text.startsWith('Lineup:'))).toEqual([]);
  });
});
