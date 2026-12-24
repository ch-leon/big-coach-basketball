// tests/systems/homeCourt.test.ts — which home court a fixture is played in, and how full it is.
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, setState, type Fixture } from '../../src/core/state';
import { STADIUM_SITE } from '../../src/data/grounds';
import { textWidth } from '../../src/art/match/font';
import { COURTSIDE_SIGNS, SPONSOR_IDS } from '../../src/data/sponsors';
import { homeGate } from '../../src/systems/economy';
import { matchVenue, rivalCourtLevel } from '../../src/systems/homeCourt';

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

describe('rivalCourtLevel', () => {
  it('rises with the league: 0 and 1, then 1 and 2, then 2 and 3', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `rival-${i}`);
    const levels = (tier: 'local' | 'championship' | 'premier'): number[] => [...new Set(ids.map(id => rivalCourtLevel(id, tier)))].sort();
    expect(levels('local')).toEqual([0, 1]);
    expect(levels('championship')).toEqual([1, 2]);
    expect(levels('premier')).toEqual([2, 3]);
  });
});
