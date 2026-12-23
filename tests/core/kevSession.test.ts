// Specials 4/6 (#1583): Kev's Specialist Session, the mission that hands out Kev's Last Pair,
// and a save holding the boots owned, worn and returned to the bag.
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSlot, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { gearDef } from '../../src/data/gear';
import { MISSION_IDS, MISSION_OFFER_RULES, MISSIONS, missionCost } from '../../src/data/missions';
import { missionOfferProblem, missionOfferLine, postMissionOffer } from '../../src/systems/missionOffers';
import { applyGear, grantGear, previewGear, wornGear } from '../../src/systems/gear';
import { applyMission, missionCandidates, missionReturnText, previewMission, settleMissions } from '../../src/systems/missions';
import { missionsView, receiptText, rewardText } from '../../src/ui/screens/missions';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const valid = (s: GameState = getState()) => validateInput(clone(s) as never, s.version);
const kevOffers = (s: GameState = getState()) => s.clubLoop.missions.offers.filter(o => o.missionId === 'kevSession');
const count = (s: GameState = getState()): number => s.competitions!.calendar!.elapsedIntervals;

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
  setState({ clubLoop: { ...getState().clubLoop, snags: 500 } });
}

const goer = (s: GameState = getState()) => missionCandidates(s, 'kevSession').find(c => c.block === null)!.player;

/** The session sent and brought home, as the game does: the preview, the trip and the return settlement. */
function sendAndReturn(s: GameState): { state: GameState; returned: ReturnType<typeof settleMissions>['returned'] } {
  const player = goer(s);
  const quote = previewMission(s, 'kevSession', player.id);
  if (!quote.ok) throw Error(quote.message);
  return settleMissions(applyMission(s, quote.preview));
}

describe('the catalogue', () => {
  it("is one of the best nine for a week, 60 Snags, and Kev's Last Pair", () => {
    expect(MISSION_IDS).toContain('kevSession');
    expect(MISSIONS.kevSession).toMatchObject({ weeks: 1, who: 'first-grade', cost: { snags: 60 }, reward: { kind: 'gear', gearId: 'kevsLastPair' }, building: null });
    expect(missionCost('kevSession')).toEqual({ electrolytes: 0, smarts: 0, snags: 60 });
    expect(MISSION_OFFER_RULES.kevSession.chance).toBeGreaterThan(0);
  });
});

describe('how it turns up', () => {
  it('posts under the ordinary mission rules, and stops once the club has the boots', async () => {
    await careerAt(6);
    expect(missionOfferProblem(getState(), 'kevSession')).toBeNull();
    const posted = postMissionOffer(getState(), 'kevSession', 'random');
    expect(kevOffers(posted)).toHaveLength(1);
    expect(missionOfferLine(kevOffers(posted)[0]!)).toContain('Kev');
    expect(valid(posted)).toBeNull();

    const owned = grantGear(getState(), 'kevsLastPair', 'kevSession').state;
    expect(missionOfferProblem(owned, 'kevSession')).toBe('owned');
    expect(postMissionOffer(owned, 'kevSession', 'random')).toBe(owned);
  });

  it('is rolled like the Roundabout: a weekly chance, with its own stream and gap', () => {
    expect(MISSION_OFFER_RULES.kevSession).toEqual({ chance: 1 / 10, gapWeeks: 6 });
  });
});

describe('the trip', () => {
  beforeEach(async () => {
    await careerAt(6);
    setState({ clubLoop: postMissionOffer(getState(), 'kevSession', 'random').clubLoop });
  });

  it('previews the boots as what comes back, and the offer says it in the Missions list', () => {
    const quote = previewMission(getState(), 'kevSession', goer().id);
    if (!quote.ok) throw Error(quote.message);
    expect(quote.preview.reward).toEqual({ kind: 'gear', gearId: 'kevsLastPair' });
    expect(quote.preview.cost).toMatchObject({ snags: 60 });
    expect(rewardText(quote.preview)).toContain("Kev's Last Pair");
    expect(rewardText(quote.preview)).toContain('Big Boot II');
    expect(missionsView(getState()).offers.find(o => o.missionId === 'kevSession')!.back).toContain("Kev's Last Pair");
  });

  it('brings the boots home unworn, once, with a receipt that names them, and saves cleanly', () => {
    const { state, returned } = sendAndReturn(getState());
    expect(returned).toMatchObject({ missionId: 'kevSession', calledHome: false, reward: { kind: 'gear', gearId: 'kevsLastPair' } });
    expect(state.clubLoop.gear.owned).toEqual([{ gearId: 'kevsLastPair', season: state.season, elapsedIntervals: count(state), source: 'kevSession' }]);
    expect(state.clubLoop.gear.worn).toEqual({});
    expect(missionReturnText(returned!, state)).toContain("Kev's Last Pair");
    expect(valid(state)).toBeNull();
    // Settling the same slot again brings nothing more.
    expect(settleMissions(state).returned).toBeNull();
  });

  it('names the boots once on the receipt line, and says plainly when he was called home', () => {
    const { state, returned } = sendAndReturn(getState());
    const line = receiptText(state, returned!);
    expect(line).toMatch(/came back with Kev's Last Pair$/);
    expect(line.match(/Kev's Last Pair/g)).toHaveLength(1);
    expect(line).not.toContain(' and ');
    // The view the screen renders agrees, and still carries the item for its icon.
    expect(missionsView(state).receipts[0]).toMatchObject({ text: line, gearId: 'kevsLastPair' });
    expect(receiptText(state, { ...returned!, calledHome: true, reward: null })).toMatch(/called home, came back with nothing$/);
  });

  it('refuses a receipt that names the wrong item, or a gear receipt on another mission', () => {
    const { state } = sendAndReturn(getState());
    const badItem = clone(state);
    (badItem.clubLoop.missions.log[0]!.reward as { gearId: string }).gearId = 'goldLaces';
    expect(valid(badItem)).not.toBeNull();
    const badMission = clone(state);
    badMission.clubLoop.missions.log[0]!.missionId = 'roundabout';
    expect(valid(badMission)).not.toBeNull();
  });
});

describe('a save with the boots', () => {
  it('round-trips owned, then worn, then returned to the bag', async () => {
    await careerAt(6);
    setState({ clubLoop: postMissionOffer(getState(), 'kevSession', 'random').clubLoop });
    setState(sendAndReturn(getState()).state);
    const wearer = getState().lineup.starters[0]!;
    const roundTrip = (): GameState => {
      expect(writeSlot(1, getState())).toBe(true);
      const loaded = loadSlot(1);
      if (loaded.status !== 'ok') throw Error('Expected the saved career back');
      loadState(loaded.state);
      return loaded.state;
    };
    // Owned.
    expect(roundTrip().clubLoop.gear).toEqual(getState().clubLoop.gear);
    expect(getState().clubLoop.gear.owned.map(o => o.gearId)).toEqual(['kevsLastPair']);
    // Worn.
    const quote = previewGear(getState(), 'kevsLastPair', wearer);
    if (!quote.ok) throw Error(quote.message);
    setState({ clubLoop: applyGear(getState(), quote.preview).clubLoop });
    const worn = roundTrip();
    expect(worn.clubLoop.gear.worn.kevsLastPair?.playerId).toBe(wearer);
    expect(wornGear(worn, wearer)?.item.id).toBe('kevsLastPair');
    // Back in the bag.
    const off = previewGear(getState(), 'kevsLastPair', null);
    if (!off.ok) throw Error(off.message);
    setState({ clubLoop: applyGear(getState(), off.preview).clubLoop });
    const returned = roundTrip();
    expect(returned.clubLoop.gear.worn).toEqual({});
    expect(returned.clubLoop.gear.owned.map(o => o.gearId)).toEqual(['kevsLastPair']);
    expect(gearDef('kevsLastPair').lend).toEqual({ trait: 'bigBoot', level: 2 });
  });
});
