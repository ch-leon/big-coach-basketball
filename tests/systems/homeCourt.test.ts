// tests/systems/homeCourt.test.ts — which home court a fixture is played in, and how full it is.
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, setState, type Fixture } from '../../src/core/state';
import { STADIUM_SITE } from '../../src/data/grounds';
import { textWidth } from '../../src/art/match/font';
import { COURTSIDE_SIGNS, SPONSOR_IDS } from '../../src/data/sponsors';
import { homeGate } from '../../src/systems/economy';
import { homeEdge, matchVenue, rivalCourtLevel } from '../../src/systems/homeCourt';

const home = (): Fixture => ({ round: 3, homeId: getState().clubId, awayId: 'rival-a' });
const stand = (level: 1 | 2 | 3): void => { setState({ facilities: [{ id: 's', defId: 'grandstand', level, ...STADIUM_SITE }] }); };

describe('matchVenue', () => {
  beforeEach(() => { createNewGame('Venue FC', 86); });

  it('a home match is in your own court, from the Tin Shed up', () => {
    setState({ facilities: [] });
    expect(matchVenue(getState(), home()).level).toBe(0);
    for (const level of [1, 2, 3] as const) {
      stand(level);
      expect(matchVenue(getState(), home()).level).toBe(level);
    }
  });

  it('its crowd is the gate: more supporters, more seats taken', () => {
    stand(3);
    setState({ reputation: 10 });
    const few = matchVenue(getState(), home());
    const gate = homeGate(getState(), home());
    expect(few.fill).toBeCloseTo(gate.attendance / gate.capacity, 5);
    setState({ reputation: 90 });
    expect(matchVenue(getState(), home()).fill).toBeGreaterThan(few.fill);
  });

  it('your sponsors\' signs are up at home, as many as the board has room for, and never away', () => {
    const sign = (level: 0 | 1 | 3): void => {
      setState({ facilities: level ? [{ id: 'b', defId: 'sponsorBoard', level, x: 0, y: 0 }] : [],
        clubLoop: { ...getState().clubLoop, sponsors: { ...getState().clubLoop.sponsors, signed: ['shedsFm', 'dazzasUtes', 'bigRegs', 'boltsAndAll'] } } });
    };
    sign(3);
    expect(matchVenue(getState(), home()).signs).toEqual(['BUZZER FM', "DAZZA'S UTES", "BIG REG'S", 'BOLTS N ALL']);
    expect(matchVenue(getState(), { round: 4, homeId: 'rival-scorpions', awayId: getState().clubId })).not.toHaveProperty('signs');
    sign(1);
    expect(matchVenue(getState(), home()).signs).toHaveLength(3);
    sign(0);
    expect(matchVenue(getState(), home())).not.toHaveProperty('signs');
  });

  it('every sponsor has a sign that fits a panel', () => {
    for (const id of SPONSOR_IDS) expect(textWidth(COURTSIDE_SIGNS[id]), id).toBeLessThanOrEqual(76);
  });

  it('only looks: asking for the court changes nothing in the game', () => {
    stand(2);
    const before = JSON.stringify(getState());
    matchVenue(getState(), home());
    expect(JSON.stringify(getState())).toBe(before);
  });

  it('an away match is in the host\'s court, the same one whenever you go', () => {
    stand(3);
    const away: Fixture = { round: 4, homeId: 'rival-scorpions', awayId: getState().clubId };
    const there = matchVenue(getState(), away);
    expect(matchVenue(getState(), away)).toEqual(there);
    setState({ facilities: [] });
    expect(matchVenue(getState(), away)).toEqual(there);
    expect(there.fill).toBeGreaterThan(0.4);
  });
});

describe('homeEdge', () => {
  beforeEach(() => { createNewGame('Edge FC', 86); });

  it('grows with the court and the crowd, and is never more than all of it', () => {
    setState({ reputation: 90 });
    const at = (level: 1 | 2 | 3): number => { stand(level); return homeEdge(getState(), home()) / (0.5 + matchVenue(getState(), home()).fill / 2); };
    expect([at(1), at(2), at(3)].map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 0.75, 1]);
    const full = homeEdge(getState(), home());
    expect(full).toBeLessThanOrEqual(1);
    setState({ reputation: 10 });
    expect(homeEdge(getState(), home())).toBeLessThan(full);
    setState({ facilities: [] });
    expect(homeEdge(getState(), home())).toBeLessThanOrEqual(0.25);
  });

  it('a bigger court is worth more with the same supporters, few or many', () => {
    for (const reputation of [10, 40, 90]) {
      setState({ reputation, facilities: [] });
      let was = homeEdge(getState(), home());
      for (const level of [1, 2, 3] as const) {
        stand(level);
        const now = homeEdge(getState(), home());
        expect(now, `level ${level} at ${reputation}`).toBeGreaterThan(was + 0.08);
        was = now;
      }
    }
  });

  it('is the hosts\' when you are away, and nobody\'s at a neutral venue', () => {
    const away: Fixture = { id: 'f', competitionId: 'c', round: 4, homeId: 'rival-scorpions', awayId: getState().clubId };
    const { level, fill } = matchVenue(getState(), away);
    expect(homeEdge(getState(), away)).toBeCloseTo([0.25, 0.5, 0.75, 1][level]! * (0.5 + fill / 2), 9);
    const state = { ...getState(), competitions: { instances: [{ id: 'c', fixtures: [{ id: 'f', neutral: true }] }] } } as unknown as ReturnType<typeof getState>;
    expect(homeEdge(state, away)).toBe(0);
  });
});

describe('rivalCourtLevel', () => {
  it('rises with the league: 0 and 1, then 1 and 2, then 2 and 3', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `rival-${i}`);
    const levels = (tier: 'local' | 'championship' | 'premier'): number[] => [...new Set(ids.map(id => rivalCourtLevel(id, tier)))].sort();
    expect(levels('local')).toEqual([0, 1]);
    expect(levels('championship')).toEqual([1, 2]);
    expect(levels('premier')).toEqual([2, 3]);
  });
});
