// How a mission turns up and lapses (#996, docs/specs/club-loop-stage-3a.md: How a
// mission turns up): the dice, the rules every offer follows (postMissionOffer), the
// weekly step, the long-injury trigger, the closing reminder and the News lines.
// One career is played to Week 5; each test moves its calendar by hand.
import { beforeEach, describe, expect, it } from 'vitest';
import { getState, type GameState, type MissionOffer } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { MISSION_OFFER_RULES, MISSION_OFFER_WEEKS, type MissionId } from '../../src/data/missions';
import { closingEventOpportunities } from '../../src/systems/eventOpportunities';
import {
  closingMissionOffers, longInjuryIn, missionLapseText, missionOfferNotices, missionOfferRoll, missionOfferText,
  offerLastWeek, offerWeek, postMissionOffer, settleMissionOffers,
} from '../../src/systems/missionOffers';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
let base: GameState;

/** The Week 5 career, built once per test (cheap: four slots). */
async function week5(): Promise<GameState> {
  if (!base) {
    await leagueCareer(42);
    while (getState().week < 5) playSlot();
    base = clone(getState());
  }
  return clone(base);
}

/** `s` moved to `week` (calendar count week - 1), with or without a Scout Office, and no offers. */
function at(s: GameState, week: number, patch: { scout?: boolean; offers?: MissionOffer[]; season?: number } = {}): GameState {
  const next = clone(s);
  next.week = week;
  next.competitions!.calendar!.elapsedIntervals = week - 1;
  next.facilities = next.facilities.filter(f => f.defId !== 'scoutOffice');
  if (patch.scout) next.facilities.push({ id: 'scout-test', defId: 'scoutOffice', level: 1, x: 30, y: 30 } as GameState['facilities'][number]);
  next.clubLoop.missions = { offers: patch.offers ?? [], lastOffered: {}, out: null, log: [] };
  return next;
}
const offer = (missionId: MissionId, offeredAt: number, lapsesAfter = offeredAt + 2, why: MissionOffer['why'] = 'random'): MissionOffer =>
  ({ missionId, offeredAt, lapsesAfter, why });

describe('the dice', () => {
  it('rolls the same for the same career, season, week and mission, and differently when any of them changes', () => {
    const r = missionOfferRoll(1234, 2, 9, 'roundabout');
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThan(1);
    expect(missionOfferRoll(1234, 2, 9, 'roundabout')).toBe(r);
    for (const other of [missionOfferRoll(1235, 2, 9, 'roundabout'), missionOfferRoll(1234, 3, 9, 'roundabout'),
      missionOfferRoll(1234, 2, 10, 'roundabout'), missionOfferRoll(1234, 2, 9, 'bushBus')]) expect(other).not.toBe(r);
  });

  it('turns up about as often as the chances say', () => {
    for (const missionId of ['roundabout', 'bushBus'] as const) {
      let hits = 0;
      const n = 4000;
      for (let i = 0; i < n; i++) if (missionOfferRoll(i, 1 + (i % 3), 5 + (i % 19), missionId) < MISSION_OFFER_RULES[missionId].chance) hits++;
      expect(hits / n).toBeGreaterThan(MISSION_OFFER_RULES[missionId].chance - 0.03);
      expect(hits / n).toBeLessThan(MISSION_OFFER_RULES[missionId].chance + 0.03);
    }
  });

  it('holds the playtest defaults beside the catalogue', () => {
    // The Long Lunch (#1002) is never random: a ready sponsor posts it, four weeks apart at least.
    // Nor is Show and Tell (#1001): an outreach day posts it the week after, with no gap of its own.
    // Kev's Specialist Session (#1583) is random like the Roundabout, six weeks apart.
    expect(MISSION_OFFER_RULES).toEqual({ roundabout: { chance: 1 / 4, gapWeeks: 4 }, bushBus: { chance: 1 / 8, gapWeeks: 6 }, longLunch: { chance: 0, gapWeeks: 4 },
      showAndTell: { chance: 0, gapWeeks: 0 }, kevSession: { chance: 1 / 10, gapWeeks: 6 } });
    expect(MISSION_OFFER_WEEKS).toBe(3);
  });
});

describe('postMissionOffer', () => {
  it('posts an offer open three weeks from Week 5, and marks when it turned up', async () => {
    const s = at(await week5(), 5);
    const posted = postMissionOffer(s, 'roundabout', 'random');
    expect(posted.clubLoop.missions.offers).toEqual([offer('roundabout', 4, 6)]);
    expect(posted.clubLoop.missions.lastOffered).toEqual({ roundabout: { season: s.season, elapsedIntervals: 4 } });
    expect(offerLastWeek(posted, posted.clubLoop.missions.offers[0]!)).toBe(7);
    expect(posted.rngSeed).toBe(s.rngSeed);
  });

  it('posts nothing before Week 5', async () => {
    const s = at(await week5(), 4);
    expect(postMissionOffer(s, 'roundabout', 'random')).toBe(s);
  });

  it('posts the Bush Bus only with a Scout Office placed', async () => {
    const w = await week5();
    const none = at(w, 8);
    expect(postMissionOffer(none, 'bushBus', 'longInjury')).toBe(none);
    expect(postMissionOffer(at(w, 8, { scout: true }), 'bushBus', 'longInjury').clubLoop.missions.offers)
      .toEqual([offer('bushBus', 7, 9, 'longInjury')]);
  });

  it('posts one of each: not while its offer is open, nor while it is out', async () => {
    const w = await week5();
    const open = postMissionOffer(at(w, 8), 'roundabout', 'random');
    expect(postMissionOffer(open, 'roundabout', 'random')).toBe(open);
    const out = at(w, 8);
    out.clubLoop.missions.out = { missionId: 'roundabout', playerId: out.squad[0]!.id, playerName: out.squad[0]!.name,
      season: out.season, leftAt: 7, weeksToGo: 1, ask: null, smartsPaid: 0 };
    expect(postMissionOffer(out, 'roundabout', 'random')).toBe(out);
  });

  it('keeps each mission\'s gap from the last time it turned up, within the season only', async () => {
    const w = await week5();
    for (const [missionId, gap] of [['roundabout', 4], ['bushBus', 6]] as const) {
      const last = { season: w.season, elapsedIntervals: 6 };
      const soon = at(w, 7 + gap - 1, { scout: true });
      soon.clubLoop.missions.lastOffered = { [missionId]: last };
      expect(postMissionOffer(soon, missionId, 'random')).toBe(soon);
      const due = at(w, 7 + gap, { scout: true });
      due.clubLoop.missions.lastOffered = { [missionId]: last };
      expect(due.competitions!.calendar!.elapsedIntervals - last.elapsedIntervals).toBe(gap);
      expect(postMissionOffer(due, missionId, 'random').clubLoop.missions.offers).toHaveLength(1);
      // Last season's count says nothing about this season's.
      const fresh = { ...at(w, 8, { scout: true }), season: w.season + 1 };
      fresh.clubLoop.missions.lastOffered = { [missionId]: { season: w.season, elapsedIntervals: 7 } };
      expect(postMissionOffer(fresh, missionId, 'random').clubLoop.missions.offers).toHaveLength(1);
    }
  });

  it('offers nothing that could not be finished before the finals, and shortens the window near them', async () => {
    const w = await week5();
    expect(postMissionOffer(at(w, 21), 'roundabout', 'random').clubLoop.missions.offers).toEqual([offer('roundabout', 20, 22)]);
    expect(postMissionOffer(at(w, 22), 'roundabout', 'random').clubLoop.missions.offers).toEqual([offer('roundabout', 21, 22)]);
    expect(postMissionOffer(at(w, 23), 'roundabout', 'random').clubLoop.missions.offers).toEqual([offer('roundabout', 22, 22)]);
    const late = at(w, 24);
    expect(postMissionOffer(late, 'roundabout', 'random')).toBe(late);
    expect(postMissionOffer(at(w, 21, { scout: true }), 'bushBus', 'random').clubLoop.missions.offers).toEqual([offer('bushBus', 20, 21)]);
    expect(postMissionOffer(at(w, 22, { scout: true }), 'bushBus', 'random').clubLoop.missions.offers).toEqual([offer('bushBus', 21, 21)]);
    const bus = at(w, 23, { scout: true });
    expect(postMissionOffer(bus, 'bushBus', 'random')).toBe(bus);
  });

  it('posts nothing in a Card Week career or a closed season', async () => {
    const w = await week5();
    const cards = { ...at(w, 8), cardWeek: {} as NonNullable<GameState['cardWeek']> };
    expect(postMissionOffer(cards, 'roundabout', 'random')).toBe(cards);
    const closed = at(w, 8);
    closed.competitions!.leagueCareer!.phase = 'next-season-choice';
    expect(postMissionOffer(closed, 'roundabout', 'random')).toBe(closed);
  });
});

describe('the weekly step', () => {
  it('lapses an offer once its third week has settled', async () => {
    const w = await week5();
    const posted = offer('roundabout', 6, 8);
    expect(settleMissionOffers(at(w, 9, { offers: [posted] }), { final: false, longInjury: false }).lapsed).toEqual([]);
    const after = settleMissionOffers(at(w, 10, { offers: [posted] }), { final: false, longInjury: false });
    expect(after.lapsed).toEqual([posted]);
    expect(after.state.clubLoop.missions.offers.some(o => o.offeredAt === 6)).toBe(false);
  });

  it('lapses an open offer once it could not be finished before the finals, and every offer as the season closes', async () => {
    const w = await week5();
    const bus = offer('bushBus', 20, 25);
    expect(settleMissionOffers(at(w, 23, { scout: true, offers: [bus] }), { final: false, longInjury: false }).lapsed).toEqual([bus]);
    const both = [offer('roundabout', 3, 5), offer('bushBus', 3, 5)];
    const closed = settleMissionOffers(at(w, 4, { scout: true, offers: both }), { final: true, longInjury: true });
    expect(closed.lapsed).toEqual(both);
    expect(closed.posted).toEqual([]);
    expect(closed.state.clubLoop.missions.offers).toEqual([]);
  });

  it('posts what the dice say for the week, and only those', async () => {
    const w = await week5();
    const seed = w.competitions!.leagueCareer!.scheduleSeed;
    for (let week = 5; week <= 21; week++) {
      const s = at(w, week, { scout: true });
      const { posted } = settleMissionOffers(s, { final: false, longInjury: false });
      const expected = (['roundabout', 'bushBus', 'kevSession'] as const).filter(id => missionOfferRoll(seed, s.season, week, id) < MISSION_OFFER_RULES[id].chance);
      expect(posted.map(o => o.missionId)).toEqual(expected);
      expect(posted.every(o => o.why === 'random')).toBe(true);
    }
  });

  it('puts the Bush Bus on offer for a long injury, whatever the dice say', async () => {
    const w = await week5();
    for (let week = 5; week <= 21; week++) {
      const { posted } = settleMissionOffers(at(w, week, { scout: true }), { final: false, longInjury: true });
      expect(posted.find(o => o.missionId === 'bushBus')).toEqual(offer('bushBus', week - 1, Math.min(week + 1, 21), 'longInjury'));
    }
  });

  it('changes nothing more when run twice on the same slot', async () => {
    const w = await week5();
    for (let week = 5; week <= 24; week++) {
      const once = settleMissionOffers(at(w, week, { scout: true, offers: [offer('roundabout', week - 4, week - 2)] }), { final: false, longInjury: true });
      const twice = settleMissionOffers(once.state, { final: false, longInjury: true });
      expect(twice).toEqual({ state: once.state, posted: [], lapsed: [] });
      expect(twice.state).toBe(once.state);
    }
  });

  it('never reads or moves the shared dice', async () => {
    const s = at(await week5(), 9, { scout: true });
    const { state } = settleMissionOffers(s, { final: false, longInjury: true });
    expect(state.rngSeed).toBe(s.rngSeed);
    expect({ ...state, clubLoop: s.clubLoop }).toEqual(s);
  });
});

describe('a long injury', () => {
  it('is a squad player whose injury went up to three weeks or more in the slot', async () => {
    const w = await week5();
    const a = w.squad[0];
    const after = (weeks: number, before = 0): boolean => longInjuryIn(
      { squad: w.squad.map(p => p.id === a!.id ? { ...p, injuredWeeks: before } : { ...p, injuredWeeks: 0 }) },
      { squad: w.squad.map(p => p.id === a!.id ? { ...p, injuredWeeks: weeks } : { ...p, injuredWeeks: 0 }) });
    expect(after(3)).toBe(true);
    expect(after(5)).toBe(true);
    expect(after(2)).toBe(false);
    // Recovering from an old one is not a new injury; a fresh knock on top of it is.
    expect(after(4, 5)).toBe(false);
    expect(after(3, 3)).toBe(false);
    expect(after(4, 2)).toBe(true);
  });
});

describe('the closing reminder', () => {
  it('names an offer in its last week, and one that would lapse in a longer advance', async () => {
    const w = await week5();
    const s = at(w, 9, { offers: [offer('roundabout', 6, 8)] });
    expect(closingMissionOffers(s, 1)).toEqual([{ offer: offer('roundabout', 6, 8), lastWeek: 9 }]);
    const rows = closingEventOpportunities(s, 1).filter(e => e.id === 'mission:roundabout');
    expect(rows).toEqual([{ id: 'mission:roundabout', key: `${s.season}:${s.clubId}:mission:roundabout:6`,
      name: 'Open the New Roundabout', status: 'available', detail: 'Offer lapses this week', closesWeek: 9 }]);
    const early = at(w, 7, { offers: [offer('roundabout', 6, 8)] });
    expect(closingMissionOffers(early, 1)).toEqual([]);
    expect(closingMissionOffers(early, 3)).toHaveLength(1);
    expect(closingEventOpportunities(early, 3).find(e => e.id === 'mission:roundabout')!.detail).toBe('Offer lapses after Week 9');
  });

  it('asks once: an acknowledged offer is not named again', async () => {
    const s = at(await week5(), 9, { offers: [offer('roundabout', 6, 8)] });
    const keys = new Set(closingEventOpportunities(s, 1).map(e => e.key));
    expect(closingEventOpportunities(s, 1, keys)).toEqual([]);
  });

  it('leaves out an offer nobody could take now', async () => {
    const w = await week5();
    const short = at(w, 9, { scout: true, offers: [offer('bushBus', 6, 8)] });
    short.clubLoop.smarts = 0;
    expect(closingMissionOffers(short, 1)).toEqual([]);
    short.clubLoop.smarts = 16;
    expect(closingMissionOffers(short, 1)).toHaveLength(1);
    const cards = { ...at(w, 9, { offers: [offer('roundabout', 6, 8)] }), cardWeek: {} as NonNullable<GameState['cardWeek']> };
    expect(closingMissionOffers(cards, 1)).toEqual([]);
  });
});

describe('News lines', () => {
  it('posts one line for each offer that turns up and each that lapses', async () => {
    const s = at(await week5(), 9);
    const roundabout = offer('roundabout', 8, 10);
    const bus = offer('bushBus', 8, 10, 'longInjury');
    expect(missionOfferText(s, roundabout)).toBe('Open the New Roundabout: The council\'s built a roundabout and wants a first-grader to open it. '
      + 'There\'s a fee, a sash and a sausage roll in it. Take it by Week 11.');
    expect(missionOfferText(s, bus)).toBe('Two Weeks on the Bush Bus: A bush club heard we\'re short. They\'ll put one of ours on the bus '
      + 'for a fortnight and reckon he won\'t come home alone. Take it by Week 11.');
    expect(missionOfferText(s, { ...bus, why: 'random' })).toMatch(/^Two Weeks on the Bush Bus: A bush club wants one of ours/);
    expect(missionLapseText(roundabout, 9)).toBe('Open the New Roundabout, offered in Week 9, has lapsed. The roundabout opened itself. Nobody noticed.');
    expect(missionOfferNotices(s, { posted: [bus], lapsed: [roundabout] })).toEqual([
      { text: missionLapseText(roundabout, 9), kind: 'info', id: 'mission-lapse:roundabout:8' },
      { text: missionOfferText(s, bus), kind: 'info', from: 'coach', id: 'mission-offer:bushBus:8',
        missionOffer: { missionId: bus.missionId, offeredAt: bus.offeredAt } },
    ]);
  });

  it('names the week each lapsed offer turned up, so two lapses of one mission read differently (#1669)', async () => {
    const s = at(await week5(), 26);
    const [first, second] = missionOfferNotices(s, { posted: [], lapsed: [offer('roundabout', 20), offer('roundabout', 24)] });
    expect(first!.text).toBe('Open the New Roundabout, offered in Week 21, has lapsed. The roundabout opened itself. Nobody noticed.');
    expect(second!.text).toBe('Open the New Roundabout, offered in Week 25, has lapsed. The roundabout opened itself. Nobody noticed.');
  });

  it('reads the week from the season\'s own start on the calendar count, and from the week the career is on without one', async () => {
    const s = at(await week5(), 12);
    // A later season: its calendar count starts where the last season's ended.
    s.competitions!.calendar!.elapsedIntervals = 27 + 11;
    s.competitions!.leagueCareer!.accepted!.startInterval = 27;
    expect(offerWeek(s, { offeredAt: 27 + 7 })).toBe(8);
    // At the season's close the count reaches the end and the week stays on the last one.
    s.competitions!.calendar!.elapsedIntervals = 27 + 12;
    expect(offerWeek(s, { offeredAt: 27 + 11 })).toBe(12);
    delete s.competitions!.leagueCareer!.accepted;
    s.competitions!.calendar!.elapsedIntervals = 27 + 11;
    expect(offerWeek(s, { offeredAt: 27 + 7 })).toBe(8);
  });
});
