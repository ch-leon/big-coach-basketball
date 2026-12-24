// Show and Tell (#1001, docs/specs/club-loop-stage-2.md: Show and Tell;
// docs/specs/club-loop-stage-3a.md: Hooks for other stages) in a played League
// career: the offer an outreach day posts for the week after, who can go (small
// squads included), the 45 Snags, the 90 supporters on his return through Stage 2's
// rules with any milestone they reach, call home, and what a save may hold.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { validateInput } from '../../src/core/saveValidation';
import { getState, setState, type GameState, type MissionOut, type PlacedFacility, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { MISSION_IDS, MISSION_OFFER_REASONS, MISSION_OFFER_RULES, MISSION_REWARD_KINDS, missionCost, MISSIONS } from '../../src/data/missions';
import { SUPPORTER_MILESTONES } from '../../src/data/supporters';
import { milestoneNoticeText } from '../../src/systems/clubLoop';
import { missionOfferLine, outreachDayLastWeek, postMissionOffer, settleMissionOffers } from '../../src/systems/missionOffers';
import {
  applyMission, firstGradeIds, missionBlockText, missionCandidates, missionOptionBlock, previewCallHome, previewMission, settleMissions,
} from '../../src/systems/missions';
import { captureOutreachPreview, confirmOutreach } from '../../src/systems/outreachCommit';
import { awayPlayerIds } from '../../src/systems/playerAvailability';
import { supporterCount } from '../../src/systems/supporters';
import { missionsView, receiptText } from '../../src/ui/screens/missions';
import { CLUB_LOOP_GUIDE } from '../../src/ui/guide/pages';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { missionNow } from '../helpers/missionSend';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const count = (s: GameState = getState()): number => s.competitions!.calendar!.elapsedIntervals;
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const missions = () => getState().clubLoop.missions;
const lastReceipt = () => missions().log[missions().log.length - 1]!;
const tellOffers = (s: GameState = getState()) => s.clubLoop.missions.offers.filter(o => o.missionId === 'showAndTell');
const valid = (s: GameState = getState()) => validateInput(clone(s) as never);
const CANTEEN: PlacedFacility = { id: 'tell-canteen', defId: 'canteen', level: 1, x: 0, y: 14 };

/** `s` with or without a Canteen, and these Snags. */
function armed(s: GameState, { snags = 200, canteen = true }: { snags?: number; canteen?: boolean } = {}): GameState {
  return { ...s, facilities: [...s.facilities.filter(f => f.defId !== 'canteen'), ...(canteen ? [CANTEEN] : [])],
    clubLoop: { ...s.clubLoop, snags } };
}
const arm = (opts: { snags?: number; canteen?: boolean } = {}): void => {
  const s = armed(getState(), opts);
  setState({ facilities: s.facilities, clubLoop: s.clubLoop });
};

/** `s` after an outreach day in the slot just settled: its marker one count back (no Show and Tell offer yet). */
function afterOutreach(s: GameState): GameState {
  return { ...s, clubLoop: { ...s.clubLoop, outreach: { ...s.clubLoop.outreach, lastRun: { chaosHour: count(s) - 1 } } } };
}

/** `s` with Show and Tell on offer from the week it is on. */
function offered(s: GameState): GameState {
  const m = s.clubLoop.missions;
  return { ...s, clubLoop: { ...s.clubLoop, missions: { ...m,
    offers: [...m.offers.filter(o => o.missionId !== 'showAndTell'), { missionId: 'showAndTell', offeredAt: count(s), lapsesAfter: count(s) + 2, why: 'afterOutreach' }],
    lastOffered: { ...m.lastOffered, showAndTell: { season: s.season, elapsedIntervals: count(s) } } } } };
}
const offer = (): void => setState({ clubLoop: offered(getState()).clubLoop });

const settle = (s: GameState) => settleMissionOffers(s, { final: false, longInjury: false }).posted.filter(o => o.missionId === 'showAndTell');

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
}

/** Run the always-open outreach day through its own preview and confirm. */
function runOutreach(): void {
  const preview = captureOutreachPreview('chaosHour');
  if (!preview.ok) throw Error(preview.message);
  const done = confirmOutreach(preview.preview);
  if (!done.ok) throw Error(done.message);
}

/** One of the best five who can go now. */
const goer = (s: GameState = getState()): Player => missionCandidates(s, 'showAndTell').find(c => c.block === null)!.player;

/** Every News line and toast while `run` plays. */
function heard(run: () => void): string[] {
  const lines: string[] = [];
  const off = bus.on('ui:notify', n => { lines.push(n.text); });
  run();
  off();
  return lines;
}

describe('the catalogue', () => {
  it('Show and Tell is a mission a save may name: one of the best five, one week, 45 Snags, a Canteen, 90 supporters', () => {
    expect(MISSION_IDS).toContain('showAndTell');
    expect(MISSIONS.showAndTell).toEqual({ id: 'showAndTell', name: 'Show and Tell', short: 'Show & Tell', weeks: 1, who: 'first-grade',
      cost: { snags: 45 }, reward: { kind: 'supporters', amount: 90 }, building: 'canteen' });
    expect(missionCost('showAndTell')).toEqual({ electrolytes: 0, smarts: 0, snags: 45 });
    expect(MISSION_REWARD_KINDS).toContain('supporters');
    expect(MISSION_OFFER_REASONS).toContain('afterOutreach');
    // Never at random, and no gap of its own: every outreach day can bring one.
    expect(MISSION_OFFER_RULES.showAndTell).toEqual({ chance: 0, gapWeeks: 0 });
  });
});

describe('how it turns up', () => {
  it('an outreach day in Week W puts it on offer in Week W+1, with Mick’s line, for three weeks', async () => {
    await careerAt(6);
    arm();
    runOutreach();
    const week = getState().week;
    expect(tellOffers()).toEqual([]);
    const lines = heard(() => playSlot());
    expect(getState().week).toBe(week + 1);
    expect(tellOffers()).toEqual([{ missionId: 'showAndTell', offeredAt: count(), lapsesAfter: count() + 2, why: 'afterOutreach' }]);
    expect(missions().lastOffered.showAndTell).toEqual({ season: getState().season, elapsedIntervals: count() });
    const line = lines.filter(l => l.startsWith('Show and Tell:'));
    expect(line).toEqual([`Show and Tell: ${missionOfferLine({ missionId: 'showAndTell', why: 'afterOutreach' })} Take it by Week ${week + 3}.`]);
    expect(line[0]).toContain('The local primary wants a first-grader');
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
    // Settled again, it posts nothing more; a week later the outreach day is two slots back and posts nothing.
    expect(settle(getState())).toEqual([]);
    playSlot();
    expect(outreachDayLastWeek(getState())).toBe(false);
  });

  it('with no outreach day the week before, no offer', async () => {
    await careerAt(5);
    arm();
    for (let i = 0; i < 4; i++) playSlot();
    expect(tellOffers()).toEqual([]);
    expect(missions().lastOffered.showAndTell).toBeUndefined();
    // Only the slot just settled counts: a day two slots back posts nothing.
    const s = getState();
    const older = { ...s, clubLoop: { ...s.clubLoop, outreach: { ...s.clubLoop.outreach, lastRun: { chaosHour: count(s) - 2 } } } };
    expect(settle(older)).toEqual([]);
    expect(settle(afterOutreach(s))).toHaveLength(1);
  });

  it('one at a time: not while one is on offer or out', async () => {
    await careerAt(8);
    arm();
    const open = offered(afterOutreach(getState()));
    expect(settle(open)).toEqual([]);
    const preview = previewMission(open, 'showAndTell', goer(open).id);
    if (!preview.ok) throw Error(preview.message);
    const sent = applyMission(open, preview.preview);
    expect(sent.clubLoop.missions.out?.missionId).toBe('showAndTell');
    expect(settle(sent)).toEqual([]);
  });

  it('needs a placed Canteen, and the season window: not before Week 5, not after Week 23', async () => {
    await careerAt(4);
    arm();
    // Week 4 is before Round 1.
    expect(settle(afterOutreach({ ...getState(), week: 4 }))).toEqual([]);
    while (getState().week < 10) playSlot();
    arm({ canteen: false });
    expect(settle(afterOutreach(getState()))).toEqual([]);
    arm();
    expect(settle(afterOutreach(getState()))).toHaveLength(1);
    // Week 23 is the last a one-week trip can leave; Week 24 is too late.
    expect(settle(afterOutreach({ ...getState(), week: 23 }))).toHaveLength(1);
    expect(settle(afterOutreach({ ...getState(), week: 24 }))).toEqual([]);
  });

  it('not at the 3,300 top: there is nobody left to bring', async () => {
    await careerAt(8);
    arm();
    expect(settle(afterOutreach({ ...getState(), reputation: 100 }))).toEqual([]);
    expect(settle(afterOutreach({ ...getState(), reputation: 99 }))).toHaveLength(1);
  });

  it('postMissionOffer takes `afterOutreach` for Show and Tell only', async () => {
    await careerAt(8);
    const s = armed(getState());
    expect(postMissionOffer(s, 'showAndTell', 'random')).toBe(s);
    expect(postMissionOffer(s, 'roundabout', 'afterOutreach')).toBe(s);
    expect(tellOffers(postMissionOffer(s, 'showAndTell', 'afterOutreach'))).toHaveLength(1);
    expect(postMissionOffer(armed(s, { canteen: false }), 'showAndTell', 'afterOutreach')).toEqual(armed(s, { canteen: false }));
  });
});

describe('who can go and what it costs', () => {
  it('one of the best five, priced in Snags, previewing the 90 supporters, the week away and the match missed', async () => {
    await careerAt(8);
    arm({ snags: 60 });
    offer();
    const s = getState();
    const nine = firstGradeIds(s.squad);
    const free = missionCandidates(s, 'showAndTell').filter(c => !c.block).map(c => c.player.id);
    expect(free.length).toBeGreaterThan(0);
    expect(free.every(id => nine.has(id))).toBe(true);
    const reserve = missionCandidates(s, 'showAndTell').find(c => c.block?.reason === 'not-first-grade')!;
    expect(previewMission(s, 'showAndTell', reserve.player.id)).toMatchObject({ ok: false, reason: 'not-first-grade' });
    const before = supporterCount(s.reputation);
    const preview = previewMission(s, 'showAndTell', free[0]!);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview).toMatchObject({ weeks: [8], backWeek: 9, ask: null,
      cost: { electrolytes: 0, smarts: 0, snags: 45 }, balanceAfter: { snags: 15, smarts: s.clubLoop.smarts },
      reward: { kind: 'supporters', amount: 90, supportersBefore: before, supportersAfter: before + 90 } });
    const card = missionsView(s).offers.find(o => o.missionId === 'showAndTell')!;
    expect(card).toMatchObject({ who: 'One of your best five', away: '1 week', price: { currency: 'snags', amount: 45 }, why: null });
    expect(card.back).toMatch(/^\+90 supporters \(/);
  });

  it('too few Snags is counted in Snags; no Canteen locks it; at the top it is full', async () => {
    await careerAt(8);
    arm({ snags: 44 });
    offer();
    expect(missionOptionBlock(getState(), 'showAndTell')).toEqual({ reason: 'short', currency: 'snags', more: 1 });
    arm({ snags: 45 });
    expect(missionOptionBlock(getState(), 'showAndTell')).toBeNull();
    arm({ canteen: false });
    expect(missionOptionBlock(getState(), 'showAndTell')).toEqual({ reason: 'locked', building: 'canteen' });
    arm();
    setState({ reputation: 100 });
    expect(missionOptionBlock(getState(), 'showAndTell')).toEqual({ reason: 'full' });
    expect(missionBlockText({ reason: 'full' })).toContain('The whole town already comes.');
  });

  it('the Missions list shows its terms and how it turns up while it is not on offer', async () => {
    await careerAt(6);
    arm();
    const more = missionsView(getState()).more.find(m => m.missionId === 'showAndTell')!;
    expect(more).toMatchObject({ name: 'Show and Tell', how: 'Can turn up the week after an outreach day, from Week 5.',
      terms: '1 week away · 45 Snags · +90 supporters', needs: 'In place: Canteen.', missing: false });
  });
});

describe('small squads', () => {
  /** `s` cut to its first `size` players, the last `hurt` of them injured. */
  function squadOf(s: GameState, size: number, hurt = 0): GameState {
    const squad = s.squad.slice(0, size).map((p, i) => (i >= size - hurt ? { ...p, injuredWeeks: 3 } : { ...p, injuredWeeks: 0, suspendedWeeks: 0 }));
    return { ...s, squad };
  }
  const fitAndHome = (s: GameState): number => s.squad.filter(p => p.injuredWeeks <= 0 && !awayPlayerIds(s).has(p.id)).length;

  it('a squad of 10 with 9 fit: any of the nine can go, even short for the match, and 8 are left', async () => {
    await careerAt(8);
    const s = offered(squadOf(armed(getState()), 10, 1));
    const free = missionCandidates(s, 'showAndTell').filter(c => !c.block);
    expect(free).toHaveLength(9);
    // No mission has a cover rule since the minimum squad went (4 Dec 2026).
    const preview = previewMission(s, 'showAndTell', free[0]!.player.id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview.matches.length).toBeGreaterThan(0);
    const sent = applyMission(s, preview.preview);
    expect(fitAndHome(s)).toBe(9);
    expect(fitAndHome(sent)).toBe(8);
  });

  it('a squad of 8 fit: all 8 are the best five and can go; sending one leaves 7', async () => {
    await careerAt(8);
    const s = offered(squadOf(armed(getState()), 8));
    const free = missionCandidates(s, 'showAndTell').filter(c => !c.block);
    expect(free).toHaveLength(8);
    const preview = previewMission(s, 'showAndTell', free[7]!.player.id);
    if (!preview.ok) throw Error(preview.message);
    expect(fitAndHome(applyMission(s, preview.preview))).toBe(7);
  });

  it('nobody fit: the offer still turns up, and nobody can be sent', async () => {
    await careerAt(8);
    const hurt = squadOf(armed(getState()), 10, 10);
    expect(settle(afterOutreach(hurt))).toHaveLength(1);
    const s = offered(hurt);
    expect(missionCandidates(s, 'showAndTell').every(c => c.block?.reason === 'injured')).toBe(true);
    expect(previewMission(s, 'showAndTell', s.squad[0]!.id)).toMatchObject({ ok: false, reason: 'injured' });
  });
});

describe('the return', () => {
  /** `s` with Show and Tell out for `player`, in its last week. */
  function out(s: GameState, player: Player): GameState {
    const o: MissionOut = { missionId: 'showAndTell', playerId: player.id, playerName: player.name, season: s.season,
      leftAt: count(s) - 1, weeksToGo: 1, ask: null, smartsPaid: 0 };
    return { ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, out: o } } };
  }

  it('brings exactly the previewed supporters once, with the milestone they reach marked and its gift paid', async () => {
    await careerAt(8);
    // 1,290 supporters: 90 more reach The Hill Has Regulars (1,350) and its 20 Snags.
    const base = { ...offered(armed(getState(), { snags: 100 })), reputation: 33 };
    const s = { ...base, clubLoop: { ...base.clubLoop, supporters: { ...base.clubLoop.supporters, reached: [] } } };
    const preview = previewMission(s, 'showAndTell', goer(s).id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview.reward).toMatchObject({ kind: 'supporters', amount: 90, supportersBefore: 1290, supportersAfter: 1380, gift: 20 });
    expect(preview.preview.reward.kind === 'supporters' && preview.preview.reward.milestones.map(m => m.id)).toEqual(['regulars']);
    const away = out(applyMission(s, preview.preview), goer(s));
    expect(away.clubLoop.snags).toBe(55);
    const back = settleMissions(away);
    expect(supporterCount(back.state.reputation)).toBe(1380);
    expect(back.state.clubLoop.supporters.reached).toEqual(['regulars']);
    expect(back.state.clubLoop.snags).toBe(75);
    expect(back.returned).toMatchObject({ missionId: 'showAndTell', calledHome: false, reward: { kind: 'supporters', amount: 90 } });
    expect(back.state.clubLoop.missions.out).toBeNull();
    // Once: settled again, nothing more lands.
    const again = settleMissions(back.state);
    expect(again.returned).toBeNull();
    expect(again.state).toBe(back.state);
  });

  it('near the top it brings only what fits, and the receipt says so', async () => {
    await careerAt(8);
    const s = { ...armed(getState()), reputation: 99 };
    const back = settleMissions(out(s, goer(s)));
    expect(supporterCount(back.state.reputation)).toBe(3300);
    expect(back.returned!.reward).toEqual({ kind: 'supporters', amount: 30 });
    expect(valid(back.state)).toBeNull();
  });

  it('end to end: outreach day, offer, sent for the week, back with 90 supporters and a News line', async () => {
    await careerAt(6);
    arm({ snags: 200 });
    runOutreach();
    playSlot();
    expect(tellOffers()).toHaveLength(1);
    const player = goer();
    const snags = getState().clubLoop.snags;
    const sent = missionNow.send('showAndTell', player.id);
    if (!sent.ok) throw Error(sent.message);
    expect(getState().clubLoop.snags).toBe(snags - 45);
    expect(missions().out).toEqual({ missionId: 'showAndTell', playerId: player.id, playerName: player.name, season: getState().season,
      leftAt: count(), weeksToGo: 1, ask: null, smartsPaid: 0 });
    expect(tellOffers()).toEqual([]);
    expect(awayPlayerIds(getState()).has(player.id)).toBe(true);
    expect(valid(saved())).toBeNull();
    const reached = getState().clubLoop.supporters.reached;
    const lines = heard(() => playSlot());
    expect(missions().out).toBeNull();
    expect(awayPlayerIds(getState()).has(player.id)).toBe(false);
    expect(lastReceipt()).toEqual({ missionId: 'showAndTell', playerId: player.id, playerName: player.name, season: getState().season,
      leftAt: count() - 1, backAt: count(), calledHome: false, reward: { kind: 'supporters', amount: 90 } });
    const back = lines.filter(l => l.startsWith('Show and Tell: '));
    expect(back).toHaveLength(1);
    expect(back[0]).toContain(`${player.name} is back from the school.`);
    expect(back[0]).toContain('+90 supporters.');
    // Any milestone the slot reached has its own News line, as the weekly payout posts it.
    const fresh = getState().clubLoop.supporters.reached.filter(id => !reached.includes(id));
    for (const id of fresh) expect(lines).toContain(milestoneNoticeText(SUPPORTER_MILESTONES.find(m => m.id === id)!));
    expect(receiptText(getState(), lastReceipt())).toContain('came back with +90 supporters');
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
  });

  it('called home early: no supporters, and the 45 Snags stay spent', async () => {
    await careerAt(8);
    arm({ snags: 100 });
    offer();
    const player = goer();
    const sent = missionNow.send('showAndTell', player.id);
    if (!sent.ok) throw Error(sent.message);
    expect(getState().clubLoop.snags).toBe(55);
    expect(previewCallHome(getState())).toMatchObject({ ok: true, preview: { snagsPaid: 45, smartsPaid: 0 } });
    const reputation = getState().reputation;
    const lines = heard(() => { const home = missionNow.callHome(); if (!home.ok) throw Error(home.message); });
    expect(lines).toEqual([`Show and Tell: ${player.name} left before the bell. No new supporters, and the Snags stay spent.`]);
    expect(lastReceipt()).toMatchObject({ missionId: 'showAndTell', calledHome: true, reward: null });
    expect(getState().clubLoop.snags).toBe(55);
    expect(getState().reputation).toBe(reputation);
    expect(valid(saved())).toBeNull();
  });
});

describe('what a save may hold', () => {
  it('refuses `afterOutreach` on another mission, another reason on Show and Tell, and a bad supporters receipt', async () => {
    await careerAt(8);
    arm();
    offer();
    expect(valid()).toBeNull();
    const withOffer = clone(getState());
    const why = (missionId: string, reason: string): GameState => {
      const s = clone(withOffer);
      s.clubLoop.missions.offers = s.clubLoop.missions.offers.map(o => (o.missionId === 'showAndTell' ? { ...o, missionId, why: reason } as never : o));
      return s;
    };
    expect(valid(why('showAndTell', 'random'))).toMatch(/mission offers/);
    expect(valid(why('bushBus', 'afterOutreach'))).toMatch(/mission offers/);
    const sent = missionNow.send('showAndTell', goer().id);
    if (!sent.ok) throw Error(sent.message);
    playSlot();
    expect(valid()).toBeNull();
    const reward = (patch: Record<string, unknown>, missionId = 'showAndTell'): GameState => {
      const s = clone(getState());
      const last = s.clubLoop.missions.log[s.clubLoop.missions.log.length - 1]!;
      Object.assign(last, { missionId, reward: { ...last.reward, ...patch } });
      return s;
    };
    expect(valid(reward({ amount: 0 }))).toBeNull();
    expect(valid(reward({ amount: 91 }))).toMatch(/mission log/);
    expect(valid(reward({ amount: 1.5 }))).toMatch(/mission log/);
    expect(valid(reward({}, 'roundabout'))).toMatch(/mission log/);
    expect(valid(reward({ kind: 'cash', amount: 90 }))).toMatch(/mission log/);
  });
});

describe('the Guide', () => {
  it('names the price, the supporters, the week, the Canteen and the trigger', () => {
    const text = (CLUB_LOOP_GUIDE.missions.bullets ?? []).join(' ');
    expect(text).toContain('Show and Tell: the week after an outreach day');
    expect(text).toContain('1 week for 45 Snags and brings back 90 supporters');
    expect(text).toContain('It needs a Canteen.');
  });
});
