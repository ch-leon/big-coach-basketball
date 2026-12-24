// #983: supporters are wording only. The same saved career must give the same
// crowds, board objectives, free agents and unlocks as before. The inline
// snapshot below was recorded on main 33c5341 (before supporters existed) and
// must not change: the rules still read GameState.reputation.
import { describe, it, expect, beforeEach } from 'vitest';
import { createLegacyGame } from '../helpers/legacyGame';
import { getState, loadState, type Fixture, type GameState, type PlacedFacility } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { clearTickHooks } from '../../src/core/time';
import { homeGate } from '../../src/systems/economy';
import { finalsTarget, generateObjectives } from '../../src/systems/board';
import { poolTarget, scoutBias } from '../../src/systems/freeagency';
import { unlocksDue } from '../../src/systems/unlocks';

const won = (round: number): Fixture => ({ round, homeId: 'player', awayId: 'rivalX', result: { homeScore: 20, awayScore: 10 } });
const stand = (level: PlacedFacility['level']): PlacedFacility => ({ id: `f_grandstand_${level}`, defId: 'grandstand', level, x: 0, y: 0 });

function career(reputation: number, patch: (s: GameState) => Partial<GameState> = () => ({})): GameState {
  createLegacyGame('Same Career', 7);
  loadState({ ...getState(), reputation, ...patch(getState()) });
  return getState();
}

/** What the rules decide at one reputation: crowds, objectives, free agents, unlocks, the Razzle gate. */
function decided(reputation: number): unknown {
  const hill = career(reputation, s => ({ week: 3, facilities: [], league: { ...s.league, fixtures: [] } }));
  const crowdHill = homeGate(hill, { round: 3, homeId: 'player', awayId: 'rivalX' });
  const finals = career(reputation, s => ({ week: 26, facilities: [stand(3)], league: { ...s.league, fixtures: [21, 22, 23, 24, 25].map(won) } }));
  const crowdFinal = homeGate(finals, { round: 26, homeId: 'player', awayId: 'rivalX' });
  const s = career(reputation, () => ({ week: 3 }));
  return {
    reputation,
    crowd: [crowdHill.demand, crowdHill.attendance, crowdFinal.demand, crowdFinal.attendance, crowdFinal.soldOut],
    finalsTarget: finalsTarget(s),
    objectives: generateObjectives(s).map(o => o.text),
    freeAgents: [scoutBias(s), poolTarget(s)],
    unlocks: unlocksDue(s),
  };
}

beforeEach(() => { bus.clear(); clearTickHooks(); });

describe('#983 the same saved career decides the same things', () => {
  it('crowds, board objectives, free agents and unlocks match main at every shown reputation', () => {
    expect([1, 30, 39, 40, 43, 49, 50, 77, 100].map(decided)).toMatchInlineSnapshot(`
      [
        {
          "crowd": [
            330,
            330,
            619,
            619,
            false,
          ],
          "finalsTarget": 12,
          "freeAgents": [
            -0.116,
            49.1,
          ],
          "objectives": [
            "Finish in the top 12 (the grand final or the title counts)",
          ],
          "razzle": false,
          "reputation": 1,
          "unlocks": [
            "videoRoom",
            "physioCentre",
          ],
        },
        {
          "crowd": [
            1200,
            1200,
            2250,
            2250,
            false,
          ],
          "finalsTarget": 9,
          "freeAgents": [
            0,
            52,
          ],
          "objectives": [
            "Finish in the top 9 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": false,
          "reputation": 30,
          "unlocks": [
            "videoRoom",
            "physioCentre",
          ],
        },
        {
          "crowd": [
            1470,
            1470,
            2756,
            2756,
            false,
          ],
          "finalsTarget": 8,
          "freeAgents": [
            0.036,
            52.9,
          ],
          "objectives": [
            "Finish in the top 8 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": false,
          "reputation": 39,
          "unlocks": [
            "videoRoom",
            "physioCentre",
          ],
        },
        {
          "crowd": [
            1500,
            1500,
            2813,
            2813,
            false,
          ],
          "finalsTarget": 8,
          "freeAgents": [
            0.04,
            53,
          ],
          "objectives": [
            "Finish in the top 8 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": false,
          "reputation": 40,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
        {
          "crowd": [
            1590,
            1590,
            2981,
            2981,
            false,
          ],
          "finalsTarget": 8,
          "freeAgents": [
            0.052,
            53.3,
          ],
          "objectives": [
            "Finish in the top 8 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": false,
          "reputation": 43,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
        {
          "crowd": [
            1770,
            1770,
            3319,
            3319,
            false,
          ],
          "finalsTarget": 7,
          "freeAgents": [
            0.076,
            53.9,
          ],
          "objectives": [
            "Finish in the top 7 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": false,
          "reputation": 49,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
        {
          "crowd": [
            1800,
            1800,
            3375,
            3375,
            false,
          ],
          "finalsTarget": 7,
          "freeAgents": [
            0.08,
            54,
          ],
          "objectives": [
            "Finish in the top 7 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": true,
          "reputation": 50,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
        {
          "crowd": [
            2610,
            2000,
            4894,
            4894,
            false,
          ],
          "finalsTarget": 4,
          "freeAgents": [
            0.188,
            56.7,
          ],
          "objectives": [
            "Finish in the top 4 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": true,
          "reputation": 77,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
        {
          "crowd": [
            3300,
            2000,
            6188,
            6188,
            false,
          ],
          "finalsTarget": 3,
          "freeAgents": [
            0.28,
            59,
          ],
          "objectives": [
            "Finish in the top 3 (the grand final or the title counts)",
            "Have 2 facilities built",
          ],
          "razzle": true,
          "reputation": 100,
          "unlocks": [
            "videoRoom",
            "physioCentre",
            "grandstand",
          ],
        },
      ]
    `);
  });
});
