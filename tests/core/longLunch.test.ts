// The Long Lunch (#1002, docs/specs/club-loop-stage-3b-sponsors.md: The Long
// Lunch; docs/specs/club-loop-stage-3a.md: Hooks for other stages) in a played
// League career: the offer a ready sponsor posts, who can go, the Snags price, the
// sit-down that is closed while he is at lunch, the steps on his return (signing,
// or one short with a full board), call home, and what a save may hold.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { validateInput } from '../../src/core/saveValidation';
import { getState, setState, type GameState, type PlacedFacility, type SponsorsState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import {
  LUNCH_OFFER_REASONS, lunchOfferReason, MISSION_IDS, MISSION_OFFER_REASONS, MISSION_OFFER_RULES, MISSION_REWARD_KINDS, missionCost, MISSIONS,
  type LunchSponsorId,
} from '../../src/data/missions';
import { LUNCH_SPONSOR_IDS, SPONSORS, type SponsorId } from '../../src/data/sponsors';
import { missionOfferLine, postMissionOffer, settleMissionOffers } from '../../src/systems/missionOffers';
import {
  bestPlayerId, lunchSnagsPaid, missionBlockText, missionCandidates, missionOptionBlock, missionOptions, previewMission,
} from '../../src/systems/missions';
import { awayPlayerIds } from '../../src/systems/playerAvailability';
import { captureSitDownPreview, confirmSitDown } from '../../src/systems/sponsorCommit';
import { sponsorAtLunch, sponsorBlockText, sponsorOptions, sponsorReadyForLunch, sponsorSigned, sponsorSignedText, sponsorSteps } from '../../src/systems/sponsors';
import { sponsorWhyText } from '../../src/ui/screens/sponsors';
import { missionsView } from '../../src/ui/screens/missions';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { missionNow } from '../helpers/missionSend';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const count = (s: GameState = getState()): number => s.competitions!.calendar!.elapsedIntervals;
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const missions = () => getState().clubLoop.missions;
const sponsors = () => getState().clubLoop.sponsors;
const lastReceipt = () => missions().log[missions().log.length - 1]!;
/** The Long Lunch's own offer: a Roundabout can be open in the same week. */
const lunchOffers = () => missions().offers.filter(o => o.missionId === 'longLunch');
const valid = (s: GameState = getState()) => validateInput(clone(s) as never);
const board = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'lunch-board', defId: 'sponsorBoard', level, x: 0, y: 14 });
const ALL_MILESTONES = ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] as const;

interface Arm { snags?: number; boardLevel?: 0 | 1 | 2 | 3; sponsors?: Partial<SponsorsState> }

/** `s` with a Sponsor Board, Snags, every sponsor unlocked and this sponsor data. */
function armed(s: GameState, { snags = 200, boardLevel = 1, sponsors: patch = {} }: Arm = {}): GameState {
  const loop = s.clubLoop;
  return { ...s,
    facilities: [...s.facilities.filter(f => f.defId !== 'sponsorBoard'), ...(boardLevel ? [board(boardLevel)] : [])],
    clubLoop: { ...loop, snags, supporters: { ...loop.supporters, reached: [...ALL_MILESTONES] },
      sponsors: { ...loop.sponsors, quests: { winDerby: 3, outreachDays: 3, physioCentre: 1 }, ...patch } } };
}
const arm = (opts: Arm = {}): void => { const s = armed(getState(), opts); setState({ facilities: s.facilities, clubLoop: s.clubLoop }); };
const setSponsors = (patch: Partial<SponsorsState>): void => setState({ clubLoop: { ...getState().clubLoop, sponsors: { ...sponsors(), ...patch } } });

/** `s` with a Long Lunch for `id` on offer from the week it is on. */
function offered(s: GameState, id: LunchSponsorId): GameState {
  const m = s.clubLoop.missions;
  return { ...s, clubLoop: { ...s.clubLoop, missions: { ...m,
    offers: [...m.offers.filter(o => o.missionId !== 'longLunch'), { missionId: 'longLunch', offeredAt: count(s), lapsesAfter: count(s) + 2, why: lunchOfferReason(id) }],
    lastOffered: { ...m.lastOffered, longLunch: { season: s.season, elapsedIntervals: count(s) } } } } };
}
const offer = (id: LunchSponsorId): void => setState({ clubLoop: offered(getState(), id).clubLoop });

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
}

const star = (s: GameState = getState()) => s.squad.find(p => p.id === bestPlayerId(s.squad))!;

function send(): void {
  const sent = missionNow.send('longLunch', star().id);
  if (!sent.ok) throw Error(sent.message);
}

/** Every News line and toast while `run` plays. */
function heard(run: () => void): string[] {
  const lines: string[] = [];
  const off = bus.on('ui:notify', n => { lines.push(n.text); });
  run();
  off();
  return lines;
}

describe('the catalogue', () => {
  it('The Long Lunch is a mission a save may name: the best player, one week, Snags, a Sponsor Board, sponsor progress', () => {
    expect(MISSION_IDS).toContain('longLunch');
    expect(MISSIONS.longLunch).toMatchObject({ name: 'The Long Lunch', weeks: 1, who: 'best', building: 'sponsorBoard', reward: { kind: 'sponsorProgress', steps: 2 } });
    expect(MISSION_REWARD_KINDS).toContain('sponsorProgress');
    // Never at random, and not within four weeks of the last Long Lunch offer.
    expect(MISSION_OFFER_RULES.longLunch).toEqual({ chance: 0, gapWeeks: 4 });
  });

  it('its four offer reasons name the four lunch sponsors, and its price is one sit-down with that sponsor', () => {
    expect(LUNCH_OFFER_REASONS).toEqual(['lunch:crackinBacks', 'lunch:dunksAndDuds', 'lunch:boltsAndAll', 'lunch:bigRegs']);
    for (const why of LUNCH_OFFER_REASONS) expect(MISSION_OFFER_REASONS).toContain(why);
    expect(LUNCH_SPONSOR_IDS.map(id => missionCost('longLunch', id).snags)).toEqual([25, 30, 40, 50]);
    for (const id of LUNCH_SPONSOR_IDS) expect(missionCost('longLunch', id)).toEqual({ electrolytes: 0, smarts: 0, snags: SPONSORS[id].price });
  });
});

describe('how it turns up', () => {
  it('a ready sponsor posts the offer as the slot settles, with Mick’s line naming it, and it stays three weeks', async () => {
    await careerAt(5);
    arm({ sponsors: { steps: { boltsAndAll: 3 } } });
    const lines = heard(() => playSlot());
    expect(lunchOffers()).toEqual([{ missionId: 'longLunch', offeredAt: count(), lapsesAfter: count() + 2, why: 'lunch:boltsAndAll' }]);
    expect(missions().lastOffered.longLunch).toEqual({ season: getState().season, elapsedIntervals: count() });
    const line = lines.filter(l => l.startsWith('The Long Lunch'));
    expect(line).toHaveLength(1);
    expect(line[0]).toContain('Bolts & All Hardware');
    expect(line[0]).toContain('They want to meet the star');
    expect(line[0]).toContain(`Take it by Week ${getState().week + 2}.`);
    // Nothing else is saved on the offer, and the save holds.
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
    // Settled again, it posts nothing more.
    expect(settleMissionOffers(getState(), { final: false, longInjury: false }).posted).toEqual([]);
  });

  it('is for the sponsor with the largest share of its bar filled; a tie goes to the earlier in the list', async () => {
    await careerAt(6);
    const at = (steps: Partial<Record<SponsorId, number>>, patch: Partial<SponsorsState> = {}, opts: Arm = {}) =>
      settleMissionOffers(armed(getState(), { ...opts, sponsors: { steps, ...patch } }), { final: false, longInjury: false }).posted
        .filter(o => o.missionId === 'longLunch').map(o => o.why);
    expect(at({ crackinBacks: 2, bigRegs: 4 })).toEqual(['lunch:bigRegs']); // 2 of 4 against 4 of 6
    expect(at({ crackinBacks: 2, dunksAndDuds: 2 })).toEqual(['lunch:crackinBacks']);
    // Under half, or one step from the end: nobody asks. Nor do the three short bars.
    expect(at({ crackinBacks: 1, boltsAndAll: 2, bigRegs: 2 })).toEqual([]);
    expect(at({ crackinBacks: 3, boltsAndAll: 4, bigRegs: 5 })).toEqual([]);
    expect(at({ wanderingDimSim: 2, noLookPizza: 2, shedsFm: 2, dazzasUtes: 1 })).toEqual([]);
    // One lunch for each sponsor, and never for a signed one.
    expect(at({ crackinBacks: 2 }, { lunched: ['crackinBacks'] })).toEqual([]);
    expect(at({ bigRegs: 3 }, { lunched: ['crackinBacks'] })).toEqual(['lunch:bigRegs']);
    // No Sponsor Board, or no sign space free: no offer.
    expect(at({ crackinBacks: 2 }, {}, { boardLevel: 0 })).toEqual([]);
    expect(at({ crackinBacks: 2 }, { signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'] })).toEqual([]);
  });

  it('not before Week 5, not within four weeks of the last Long Lunch offer, and one open or out at a time', async () => {
    await careerAt(3);
    const settle = (s: GameState) => settleMissionOffers(s, { final: false, longInjury: false }).posted.filter(o => o.missionId === 'longLunch');
    expect(settle(armed(getState(), { sponsors: { steps: { crackinBacks: 2 } } }))).toEqual([]);
    while (getState().week < 10) playSlot();
    const ready = armed(getState(), { sponsors: { steps: { crackinBacks: 2 } } });
    const last = (ago: number): GameState => ({ ...ready, clubLoop: { ...ready.clubLoop, missions: { ...ready.clubLoop.missions,
      lastOffered: { longLunch: { season: ready.season, elapsedIntervals: count(ready) - ago } } } } });
    expect(settle(last(3))).toEqual([]);
    expect(settle(last(4))).toHaveLength(1);
    // An offer that lapsed comes back while the sponsor is still ready.
    expect(settle(last(4))[0]).toMatchObject({ why: 'lunch:crackinBacks' });
    // One open at a time, even with another sponsor ready.
    const open = offered(armed(getState(), { sponsors: { steps: { crackinBacks: 2, bigRegs: 4 } } }), 'bigRegs');
    expect(settle({ ...open, clubLoop: { ...open.clubLoop, missions: { ...open.clubLoop.missions, lastOffered: {} } } })).toEqual([]);
  });

  it('postMissionOffer takes a lunch reason for The Long Lunch only', async () => {
    await careerAt(6);
    const s = armed(getState(), { sponsors: { steps: { crackinBacks: 2 } } });
    expect(postMissionOffer(s, 'longLunch', 'random')).toBe(s);
    expect(postMissionOffer(s, 'roundabout', 'lunch:crackinBacks')).toBe(s);
    expect(postMissionOffer(s, 'longLunch', 'lunch:crackinBacks').clubLoop.missions.offers).toHaveLength(s.clubLoop.missions.offers.length + 1);
    expect(missionOfferLine({ missionId: 'longLunch', why: 'lunch:bigRegs' })).toContain('Big Reg\'s Worm Farm');
  });
});

describe('who can go and what it costs', () => {
  it('only the club’s highest-rated fit player can go, and the preview prices it in Snags', async () => {
    await careerAt(6);
    arm({ snags: 60, sponsors: { steps: { boltsAndAll: 3 } } });
    offer('boltsAndAll');
    const s = getState();
    const best = star();
    const free = missionCandidates(s, 'longLunch').filter(c => !c.block).map(c => c.player.id);
    expect(free).toEqual([best.id]);
    const others = missionCandidates(s, 'longLunch').filter(c => c.block?.reason === 'not-best');
    expect(others.length).toBeGreaterThan(8);
    expect(missionBlockText({ reason: 'not-best' })).toBe('They asked for the star. He isn\'t it.');
    expect(previewMission(s, 'longLunch', others[0]!.player.id)).toMatchObject({ ok: false, reason: 'not-best' });
    const preview = previewMission(s, 'longLunch', best.id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview).toMatchObject({ weeks: [6], backWeek: 7, ask: null,
      cost: { electrolytes: 0, smarts: 0, snags: 40 }, balanceAfter: { snags: 20, smarts: s.clubLoop.smarts },
      reward: { kind: 'sponsorProgress', sponsorId: 'boltsAndAll', steps: 2, stepsBefore: 3, stepsAfter: 5, sitDowns: 5, signs: true } });
    // The screen reads the same price and steps off the rules.
    const card = missionsView(s).offers.find(o => o.missionId === 'longLunch')!;
    expect(card).toMatchObject({ who: 'Your best player', price: { currency: 'snags', amount: 40 }, why: null });
    expect(card.back).toBe('2 steps with Bolts & All Hardware (3 of 5 → 5 of 5 · signs)');
  });

  it('if the best player is hurt, the next best fit player is the one; a banned or injured star can’t be sent', async () => {
    await careerAt(6);
    arm({ sponsors: { steps: { crackinBacks: 2 } } });
    offer('crackinBacks');
    const best = star();
    setState({ squad: getState().squad.map(p => (p.id === best.id ? { ...p, injuredWeeks: 2 } : p)) });
    expect(star().id).not.toBe(best.id);
    expect(previewMission(getState(), 'longLunch', best.id)).toMatchObject({ ok: false, reason: 'injured' });
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: true });
  });

  it('too few Snags is counted in Snags, a signed sponsor can’t be lunched, and no board locks it', async () => {
    await careerAt(6);
    arm({ snags: 24, sponsors: { steps: { crackinBacks: 2 } } });
    offer('crackinBacks');
    expect(missionOptionBlock(getState(), 'longLunch')).toEqual({ reason: 'short', currency: 'snags', more: 1 });
    expect(missionBlockText({ reason: 'short', currency: 'snags', more: 1 })).toBe('Need 1 more Snags.');
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: false, reason: 'short' });
    arm({ snags: 25, sponsors: { steps: { crackinBacks: 2 } } });
    expect(missionOptionBlock(getState(), 'longLunch')).toBeNull();
    // Sit-downs carry on while the offer is open: one more leaves one step, and the preview says so.
    setSponsors({ steps: { crackinBacks: 3 } });
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: true, preview: { reward: { steps: 1, stepsBefore: 3, stepsAfter: 4, signs: true } } });
    // Signed first: the lunch can't be taken, and the offer is left to lapse.
    setSponsors({ steps: {}, signed: ['crackinBacks'] });
    expect(missionOptionBlock(getState(), 'longLunch')).toEqual({ reason: 'signed', sponsor: 'crackinBacks' });
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: false, reason: 'signed' });
    expect(missionOptions(getState()).find(o => o.offer.missionId === 'longLunch')!.block?.reason).toBe('signed');
    expect(missions().offers.some(o => o.missionId === 'longLunch')).toBe(true);
    // No Sponsor Board: locked, as the Bush Bus is without its Scout Office.
    arm({ boardLevel: 0, sponsors: { steps: { crackinBacks: 2 }, signed: [] } });
    expect(missionOptionBlock(getState(), 'longLunch')).toEqual({ reason: 'locked', building: 'sponsorBoard' });
  });

  it('with the board full the preview is one step short, and a lunch that would move nothing can’t be taken', async () => {
    await careerAt(6);
    const full: SponsorId[] = ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'];
    arm({ sponsors: { steps: { boltsAndAll: 3 }, signed: full } });
    offer('boltsAndAll');
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: true, preview: { reward: { steps: 1, stepsBefore: 3, stepsAfter: 4, signs: false } } });
    setSponsors({ steps: { boltsAndAll: 4 } });
    expect(missionOptionBlock(getState(), 'longLunch')).toEqual({ reason: 'no-space', sponsor: 'boltsAndAll' });
    expect(previewMission(getState(), 'longLunch', star().id)).toMatchObject({ ok: false, reason: 'no-space' });
  });
});

describe('sent and back', () => {
  it('the best player goes for the week, the sponsor is closed for sit-downs, and its bar moves by the previewed two steps once', async () => {
    await careerAt(5);
    arm({ snags: 100, sponsors: { steps: { bigRegs: 3 } } });
    playSlot();
    expect(lunchOffers().map(o => o.why)).toEqual(['lunch:bigRegs']);
    const goer = star();
    const smarts = getState().clubLoop.smarts;
    const other = getState().finance.find(f => f.season === getState().season)?.other ?? 0;
    const snags = getState().clubLoop.snags;
    send();
    // The Snags of one sit-down with Big Reg, and nothing else saved on the mission.
    expect(getState().clubLoop.snags).toBe(snags - 50);
    expect(getState().clubLoop.smarts).toBe(smarts);
    expect(missions().out).toEqual({ missionId: 'longLunch', playerId: goer.id, playerName: goer.name, season: getState().season,
      leftAt: count(), weeksToGo: 1, ask: null, smartsPaid: 0 });
    expect(lunchOffers()).toEqual([]);
    expect(sponsors().lunched).toEqual(['bigRegs']);
    expect(sponsorAtLunch(getState())).toBe('bigRegs');
    expect(lunchSnagsPaid(getState())).toBe(50);
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(true);
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
    expect(saved().clubLoop.sponsors.lunched).toEqual(['bigRegs']);

    // While he is at lunch, sit-downs with Big Reg are closed; the others run, and the lunch didn't use the week's.
    const row = (id: SponsorId) => sponsorOptions(getState()).find(o => o.sponsor.id === id)!;
    expect(row('bigRegs').block).toEqual({ reason: 'at-lunch' });
    expect(sponsorBlockText({ reason: 'at-lunch' })).toBe('He\'s at lunch with them now');
    expect(sponsorWhyText(getState(), row('bigRegs'))).toBe('He’s at lunch with them now');
    expect(captureSitDownPreview('bigRegs')).toMatchObject({ ok: false, reason: 'at-lunch' });
    expect(row('dazzasUtes').block).toBeNull();
    const sat = captureSitDownPreview('dazzasUtes');
    if (!sat.ok) throw Error(sat.message);
    expect(confirmSitDown(sat.preview).ok).toBe(true);
    expect(sponsorSteps(getState(), 'dazzasUtes')).toBe(1);

    const lines = heard(() => playSlot());
    expect(missions().out).toBeNull();
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(false);
    expect(sponsorSteps(getState(), 'bigRegs')).toBe(5);
    expect(sponsorSigned(getState(), 'bigRegs')).toBe(false);
    expect(lastReceipt()).toEqual({ missionId: 'longLunch', playerId: goer.id, playerName: goer.name, season: getState().season,
      leftAt: count() - 1, backAt: count(), calledHome: false, reward: { kind: 'sponsorProgress', sponsorId: 'bigRegs', steps: 2 } });
    const back = lines.filter(l => l.startsWith('The Long Lunch: '));
    expect(back).toHaveLength(1);
    expect(back[0]).toContain(`${goer.name} is back from lunch`);
    expect(back[0]).toContain('Big Reg\'s Worm Farm moved two steps.');
    // The Snags were spent once (the week's own Snags come in on top), and no reward is booked as cash.
    expect(getState().clubLoop.snags).toBeGreaterThanOrEqual(snags - 50 - SPONSORS.dazzasUtes.price);
    expect(getState().finance.find(f => f.season === getState().season)!.other).toBe(other);
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
    expect(saved().clubLoop.sponsors.steps.bigRegs).toBe(5);
    // Sit-downs with Big Reg are open again, and he never asks for lunch twice.
    expect(row('bigRegs').block?.reason).not.toBe('at-lunch');
    expect(sponsorReadyForLunch(getState())).toBeNull();
    playSlot();
    expect(sponsorSteps(getState(), 'bigRegs')).toBe(5);
    expect(missions().offers.some(o => o.missionId === 'longLunch')).toBe(false);
  });

  it('two steps that finish the bar sign the sponsor, as the last sit-down would', async () => {
    await careerAt(6);
    arm({ sponsors: { steps: { boltsAndAll: 3 } } });
    offer('boltsAndAll');
    send();
    const lines = heard(() => playSlot());
    expect(sponsorSigned(getState(), 'boltsAndAll')).toBe(true);
    expect(sponsors().signed).toEqual(['boltsAndAll']);
    expect(sponsors().steps.boltsAndAll).toBeUndefined();
    expect(lastReceipt().reward).toEqual({ kind: 'sponsorProgress', sponsorId: 'boltsAndAll', steps: 2 });
    expect(lines.filter(l => l.startsWith('The Long Lunch: '))).toHaveLength(1);
    expect(lines).toContain(sponsorSignedText('boltsAndAll'));
    expect(valid(saved())).toBeNull();
  });

  it('if the last sign space was taken while he was away, the bar stops one step short and waits', async () => {
    await careerAt(6);
    arm({ sponsors: { steps: { boltsAndAll: 3 }, signed: ['dazzasUtes', 'wanderingDimSim'] } });
    offer('boltsAndAll');
    send();
    setSponsors({ signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'] });
    const lines = heard(() => playSlot());
    expect(sponsorSigned(getState(), 'boltsAndAll')).toBe(false);
    expect(sponsorSteps(getState(), 'boltsAndAll')).toBe(4);
    expect(lastReceipt().reward).toEqual({ kind: 'sponsorProgress', sponsorId: 'boltsAndAll', steps: 1 });
    expect(lines.find(l => l.startsWith('The Long Lunch: '))).toContain('Bolts & All Hardware moved one step.');
    expect(lines).not.toContain(sponsorSignedText('boltsAndAll'));
    expect(valid(saved())).toBeNull();
  });

  it('called home early: no steps, no refund, and that sponsor’s lunch is used up', async () => {
    await careerAt(6);
    arm({ snags: 100, sponsors: { steps: { dunksAndDuds: 2 } } });
    offer('dunksAndDuds');
    const goer = star();
    send();
    expect(getState().clubLoop.snags).toBe(70);
    const lines = heard(() => { const home = missionNow.callHome(); if (!home.ok) throw Error(home.message); expect(home.preview).toMatchObject({ snagsPaid: 30, smartsPaid: 0 }); });
    expect(lines).toEqual([`The Long Lunch: ${goer.name} left before the mains. No progress, the Snags stay spent, and that sponsor won't book lunch twice.`]);
    expect(missions().out).toBeNull();
    expect(lastReceipt()).toMatchObject({ missionId: 'longLunch', calledHome: true, reward: null });
    expect(getState().clubLoop.snags).toBe(70);
    expect(sponsorSteps(getState(), 'dunksAndDuds')).toBe(2);
    expect(sponsors().lunched).toEqual(['dunksAndDuds']);
    expect(sponsorAtLunch(getState())).toBeNull();
    expect(sponsorReadyForLunch(getState())).toBeNull();
    expect(valid(saved())).toBeNull();
    playSlot();
    expect(sponsorSteps(getState(), 'dunksAndDuds')).toBe(2);
  });
});

describe('what a save may hold', () => {
  it('refuses a Long Lunch that is out while `lunched` is empty, and a lunch reason on the wrong mission', async () => {
    await careerAt(6);
    arm({ sponsors: { steps: { crackinBacks: 2 } } });
    offer('crackinBacks');
    expect(valid()).toBeNull();
    const withOffer = clone(getState());
    // A lunch reason belongs to The Long Lunch, and The Long Lunch to a lunch reason.
    const why = (missionId: string, reason: string): GameState => { const s = clone(withOffer); s.clubLoop.missions.offers = [{ ...s.clubLoop.missions.offers[0]!, missionId, why: reason } as never]; return s; };
    expect(valid(why('longLunch', 'random'))).toMatch(/mission offers/);
    expect(valid(why('roundabout', 'lunch:crackinBacks'))).toMatch(/mission offers/);
    expect(valid(why('longLunch', 'lunch:dazzasUtes'))).toMatch(/mission offers/);
    send();
    expect(valid()).toBeNull();
    const out = clone(getState());
    out.clubLoop.sponsors.lunched = [];
    expect(valid(out)).toMatch(/long lunch sponsor/);
  });

  it('checks a lunch receipt: a lunch sponsor, none to two steps, and only on The Long Lunch', async () => {
    await careerAt(6);
    arm({ sponsors: { steps: { crackinBacks: 2 } } });
    offer('crackinBacks');
    send();
    playSlot();
    expect(valid()).toBeNull();
    const reward = (patch: Record<string, unknown>, missionId = 'longLunch'): GameState => {
      const s = clone(getState());
      const last = s.clubLoop.missions.log[s.clubLoop.missions.log.length - 1]!;
      Object.assign(last, { missionId, reward: { ...last.reward, ...patch } });
      return s;
    };
    expect(valid(reward({ steps: 0 }))).toBeNull();
    expect(valid(reward({ steps: 3 }))).toMatch(/mission log/);
    expect(valid(reward({ steps: 1.5 }))).toMatch(/mission log/);
    expect(valid(reward({ sponsorId: 'dazzasUtes' }))).toMatch(/mission log/);
    expect(valid(reward({}, 'roundabout'))).toMatch(/mission log/);
    expect(valid(reward({ kind: 'cash', amount: 3000 }))).toMatch(/mission log/);
  });
});
