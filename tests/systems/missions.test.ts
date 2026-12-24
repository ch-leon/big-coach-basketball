// Stage 3a's mission rules (#995, docs/specs/club-loop-stage-3a.md: Missions, Who
// can go, Time away and the calendar): the catalogue, who can go, the preview and
// reservations that cover a run of weeks. Offers arrive in #996, so each test
// supplies its own in `clubLoop.missions.offers`.
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, setState, type GameState, type MissionOut } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { overallRating } from '../../src/data/player';
import { MISSIONS, type MissionId } from '../../src/data/missions';
import { changeChallenge } from '../../src/systems/individualChallenges';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { DIFFICULTIES } from '../../src/config';
import { poolTarget } from '../../src/systems/freeagency';
import {
  applyMission, callMissionHome, clubMatchesIn, firstGradeIds, missionCandidates, missionOptions, missionReturnNotices, missionReturnText,
  previewCallHome, previewMission, settleMissions, type MissionPreview,
} from '../../src/systems/missions';
import { changeCampBooking, currentSkillsCamp, projectCampDeparture } from '../../src/systems/playerAssignments';
import { awayPlayerIds, clubReservations } from '../../src/systems/playerAvailability';
import { enterOpenCup, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** A League career in the bottom league that entered the Open Cup. Seed 1 plays a first-round tie in Week 7. */
async function cupCareer(seed = 1): Promise<void> {
  await leagueCareer(seed);
  enterOpenCup();
}

function until(week: number): GameState {
  while (getState().week < week) playSlot();
  return clone(getState());
}

/** `s` with both missions on offer, a Scout Office and Electrolytes enough for the bus. */
function ready(s: GameState, patch: { smarts?: number; scout?: 0 | 1 | 2 | 3; offers?: MissionId[] } = {}): GameState {
  const next = clone(s);
  const { smarts = 40, scout = 1, offers = ['roundabout', 'bushBus'] } = patch;
  next.clubLoop.smarts = smarts;
  next.facilities = next.facilities.filter(f => f.defId !== 'scoutOffice');
  if (scout) next.facilities.push({ id: 'scout-test', defId: 'scoutOffice', level: scout, x: 30, y: 30 } as GameState['facilities'][number]);
  const now = next.competitions?.calendar?.elapsedIntervals ?? 0;
  next.clubLoop.missions.offers = offers.map(missionId => ({ missionId, offeredAt: now, lapsesAfter: now + 2, why: 'random' }));
  return next;
}

/** The club's best fit player: always one of the best nine. */
const ace = (s: GameState) => s.squad.find(p => firstGradeIds(s.squad).has(p.id))!;

function preview(s: GameState, missionId: MissionId, playerId = ace(s).id): MissionPreview {
  const result = previewMission(s, missionId, playerId, missionId === 'bushBus' ? 'forwards' : null);
  if (!result.ok) throw Error(result.message);
  return result.preview;
}

function rating(s: GameState): { target: number; low: number; high: number } {
  const reward = preview(s, 'bushBus').reward;
  if (reward.kind !== 'recruit') throw Error('expected a recruit');
  return reward.rating;
}

/** The club's own scheduled fixture labels by week, read straight from the season view. */
function fixtureWeeks(s: GameState): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const f of leagueSeasonView(s)!.fixtures) {
    if (f.status !== 'scheduled' || f.slot === null || ![f.fixture.homeId, f.fixture.awayId].includes(s.clubId)) continue;
    out.set(f.slot, [...(out.get(f.slot) ?? []), f.fixture.id]);
  }
  return out;
}

function sent(s: GameState, missionId: MissionId, playerId: string, weeksToGo: 1 | 2): GameState {
  const player = s.squad.find(p => p.id === playerId)!;
  const out: MissionOut = { missionId, playerId, playerName: player.name, season: s.season,
    leftAt: s.competitions!.calendar!.elapsedIntervals, weeksToGo, ask: missionId === 'bushBus' ? 'forwards' : null, smartsPaid: 0 };
  return { ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, offers: [], out } } };
}

describe('the catalogue', () => {
  it('holds the two Stage 3a missions as the spec lists them', () => {
    expect(MISSIONS.roundabout).toEqual({ id: 'roundabout', name: 'Open the New Roundabout', short: 'Roundabout', weeks: 1, who: 'first-grade', cost: {},
      reward: { kind: 'cash', amount: 3000 }, building: null });
    expect(MISSIONS.bushBus).toEqual({ id: 'bushBus', name: 'Two Weeks on the Bush Bus', short: 'Bush Bus', weeks: 2, who: 'first-grade', cost: { smarts: 16 },
      reward: { kind: 'recruit' }, building: 'scoutOffice' });
  });
});

describe('time away and the matches missed', () => {
  it('a one-week mission in a league week misses that round and is back the week after', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const p = preview(s, 'roundabout');
    expect(p.weeks).toEqual([5]);
    expect(p.backWeek).toBe(6);
    expect(p.matches.map(m => m.id)).toEqual(fixtureWeeks(s).get(5));
    expect(p.matches).toHaveLength(1);
    expect(p.matches[0]!.label).toMatch(/^Round 1 v /);
    expect(p).toMatchObject({ ask: null, cost: { electrolytes: 0, smarts: 0, snags: 0 }, balanceAfter: { smarts: 40 },
      reward: { kind: 'cash', amount: 3000 } });
  });

  it('a one-week mission in a cup week misses the tie when the club is still in the cup', async () => {
    await cupCareer();
    const s = ready(until(7));
    const tie = fixtureWeeks(s).get(7)!;
    expect(tie).toHaveLength(1);
    const p = preview(s, 'roundabout');
    expect(p.weeks).toEqual([7]);
    expect(p.backWeek).toBe(8);
    expect(p.matches.map(m => m.id)).toEqual(tie);
    expect(p.matches[0]!.label).not.toMatch(/^Round/);
  });

  it('a one-week mission in a cup week misses nothing when the club is not in the cup', async () => {
    await leagueCareer();
    const s = ready(until(7));
    expect(fixtureWeeks(s).get(7)).toBeUndefined();
    expect(preview(s, 'roundabout')).toMatchObject({ weeks: [7], matches: [], backWeek: 8 });
  });

  it('a two-week mission leaving in Week 5 misses Rounds 1 and 2', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const p = preview(s, 'bushBus');
    const dates = fixtureWeeks(s);
    expect(p.weeks).toEqual([5, 6]);
    expect(p.backWeek).toBe(7);
    expect(p.matches.map(m => m.id)).toEqual([...dates.get(5)!, ...dates.get(6)!]);
    expect(p.matches.map(m => m.label.split(' v ')[0])).toEqual(['Round 1', 'Round 2']);
    expect(p).toMatchObject({ ask: 'forwards', cost: { smarts: 16 }, balanceAfter: { smarts: 24 },
      reward: { kind: 'recruit', group: 'forwards', maxAge: null } });
  });

  it('a two-week mission leaving in Week 6 misses Round 2 and the opening cup tie drawn as Week 6 settles', async () => {
    await cupCareer();
    const s = ready(until(6));
    // Not drawn yet: the tie comes from the same draw registration closing makes.
    expect(fixtureWeeks(s).get(7)).toBeUndefined();
    const p = preview(s, 'bushBus');
    expect(p.weeks).toEqual([6, 7]);
    expect(p.backWeek).toBe(8);
    expect(p.matches[0]!.label).toMatch(/^Round 2 v /);
    expect(p.matches).toHaveLength(2);
    const drawn = until(7);
    const tie = fixtureWeeks(drawn).get(7)!;
    expect(p.matches.slice(1)).toEqual(clubMatchesIn(drawn, [7]));
    expect(p.matches[1]!.id).toBe(tie[0]);
  });

  it('a two-week mission leaving in Week 6 misses only Round 2 when the club is out of the cup', async () => {
    await leagueCareer();
    const s = ready(until(6));
    const p = preview(s, 'bushBus');
    expect(p.matches.map(m => m.id)).toEqual(fixtureWeeks(s).get(6));
    expect(p.matches).toHaveLength(1);
  });

  it('a two-week mission leaving in Week 22 misses the last two rounds and is back for the finals; none leaves later', async () => {
    await leagueCareer();
    const at22 = ready(until(22));
    const p = preview(at22, 'bushBus');
    const dates = fixtureWeeks(at22);
    expect(p.weeks).toEqual([22, 23]);
    expect(p.backWeek).toBe(24);
    expect(p.matches.map(m => m.id)).toEqual([...dates.get(22)!, ...dates.get(23)!]);

    const at23 = ready(until(23));
    expect(previewMission(at23, 'bushBus', ace(at23).id, 'forwards')).toMatchObject({ ok: false, reason: 'too-late' });
    expect(preview(at23, 'roundabout')).toMatchObject({ weeks: [23], backWeek: 24 });
    expect(missionOptions(at23).map(o => [o.offer.missionId, o.block?.reason ?? null])).toEqual([['roundabout', null], ['bushBus', 'too-late']]);

    const finals = ready(until(24));
    expect(finals.week).toBe(24);
    for (const id of ['roundabout', 'bushBus'] as const)
      expect(previewMission(finals, id, ace(finals).id, id === 'bushBus' ? 'forwards' : null)).toMatchObject({ ok: false, reason: 'too-late' });
  });

  it('none can be previewed before Week 5', async () => {
    await leagueCareer();
    for (const week of [1, 4]) {
      const s = ready(until(week));
      expect(s.week).toBe(week);
      expect(previewMission(s, 'roundabout', ace(s).id)).toMatchObject({ ok: false, reason: 'too-early' });
      expect(previewMission(s, 'bushBus', ace(s).id, 'forwards')).toMatchObject({ ok: false, reason: 'too-early' });
    }
  });
});

describe('who can go', () => {
  it('is one of the best nine by overall rating among fit, unsuspended players; ties go to the younger, then squad order', async () => {
    await leagueCareer();
    const s = until(5);
    const ranked = [...s.squad].sort((a, b) => overallRating(b) - overallRating(a));
    expect(firstGradeIds(s.squad)).toEqual(new Set(ranked.slice(0, 9).map(p => p.id)));
    // Everyone rated the same: the nine youngest, then squad order.
    // (A new career starts with 10 players, so the youngest is the last man.)
    const youngest = s.squad.length - 1;
    const same = s.squad.map((p, i) => ({ ...p, position: s.squad[0]!.position, stats: s.squad[0]!.stats, age: i === youngest ? 19 : 25 }));
    const nine = (ps: typeof same) => [ps[youngest]!.id, ...ps.filter((_, i) => i !== youngest).map(p => p.id)].slice(0, 9);
    expect([...firstGradeIds(same)]).toEqual(nine(same));
    // An injured or suspended player gives up his place.
    same[0]!.injuredWeeks = 2;
    same[1]!.suspendedWeeks = 1;
    expect([...firstGradeIds(same)]).toEqual([same[youngest]!.id, ...same.slice(2, youngest).map(p => p.id)].slice(0, 9));
  });

  it('refuses a player outside the best nine', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const reserve = s.squad.find(p => !firstGradeIds(s.squad).has(p.id))!;
    expect(previewMission(s, 'roundabout', reserve.id)).toMatchObject({ ok: false, reason: 'not-first-grade',
      message: expect.stringMatching(/first-grader/) });
    const candidates = missionCandidates(s, 'roundabout');
    expect(candidates.map(c => c.player.id)).toEqual(s.squad.map(p => p.id));
    expect(candidates.filter(c => c.block === null)).toHaveLength(9);
    expect(candidates.filter(c => c.block?.reason === 'not-first-grade')).toHaveLength(s.squad.length - 9);
  });

  it('refuses an injured or a suspended player', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const id = ace(s).id;
    const hurt = clone(s);
    hurt.squad.find(p => p.id === id)!.injuredWeeks = 2;
    expect(previewMission(hurt, 'roundabout', id)).toMatchObject({ ok: false, reason: 'injured' });
    const banned = clone(s);
    banned.squad.find(p => p.id === id)!.suspendedWeeks = 1;
    expect(previewMission(banned, 'roundabout', id)).toMatchObject({ ok: false, reason: 'suspended' });
  });

  it('refuses a player booked for Skills Camp for a mission that covers Week 5', async () => {
    await leagueCareer();
    const s = until(4);
    const camper = ace(s);
    const camp = currentSkillsCamp(s)!;
    const booked = changeCampBooking(s, camp.id, camp.revision, { kind: 'book', participantId: camper.id, focus: null });
    if (!booked.ok) throw Error(booked.message);
    // At Week 4 the bus would cover Weeks 4 and 5: the camper is booked for one of them.
    expect(missionCandidates(ready(booked.state), 'bushBus').find(c => c.player.id === camper.id)!.block)
      .toEqual({ reason: 'booked', title: 'Skills Camp', week: 5 });
    expect(missionCandidates(ready(booked.state), 'roundabout').find(c => c.player.id === camper.id)!.block).not.toMatchObject({ reason: 'booked' });
    // Week 5: the camp leaves with the week's match, so neither mission can take him.
    setState({ competitions: booked.state.competitions! });
    const at5 = ready(until(5));
    expect(currentSkillsCamp(at5)?.status).toBe('booked');
    for (const id of ['roundabout', 'bushBus'] as const)
      expect(previewMission(at5, id, camper.id, id === 'bushBus' ? 'forwards' : null))
        .toMatchObject({ ok: false, reason: 'booked', block: { reason: 'booked', title: 'Skills Camp', week: 5 },
          message: expect.stringMatching(/Booked for Skills Camp/) });
    // Once he has left he is away, which refuses him too.
    const left = clone(at5);
    left.competitions!.assignments = left.competitions!.assignments!.map(r => ({ ...r, status: 'away' as const }));
    expect(previewMission(left, 'roundabout', camper.id)).toMatchObject({ ok: false, reason: 'away', block: { reason: 'away', title: 'Skills Camp' } });
  });

  it('refuses a player booked for a contest in a week the mission covers', async () => {
    await leagueCareer();
    const s = until(5);
    const entrant = ace(s);
    const booked = changeChallenge(s, 'showground', { kind: 'book', participantId: entrant.id });
    if (!booked.ok) throw Error(booked.message);
    const b = ready(booked.state);
    expect(previewMission(b, 'bushBus', entrant.id, 'forwards')).toMatchObject({ ok: false, reason: 'booked',
      block: { reason: 'booked', title: "Big Mick's Break the Line", week: 6 } });
    // The Roundabout is back before the contest.
    expect(previewMission(b, 'roundabout', entrant.id).ok).toBe(true);
  });

  it('refuses a player already away on a mission, and any mission while one is out', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const id = ace(s).id;
    const out = { ...sent(s, 'roundabout', id, 1), clubLoop: { ...sent(s, 'roundabout', id, 1).clubLoop,
      missions: { ...sent(s, 'roundabout', id, 1).clubLoop.missions, offers: s.clubLoop.missions.offers.filter(o => o.missionId === 'bushBus') } } };
    expect(missionCandidates(out, 'bushBus').find(c => c.player.id === id)!.block).toEqual({ reason: 'away', title: 'Open the New Roundabout' });
    const other = s.squad.find(p => p.id !== id && firstGradeIds(s.squad).has(p.id))!;
    expect(previewMission(out, 'bushBus', other.id, 'forwards')).toMatchObject({ ok: false, reason: 'out', block: { reason: 'out', missionId: 'roundabout' } });
    expect(missionOptions(out).map(o => o.block)).toEqual([{ reason: 'out', missionId: 'roundabout' }]);
  });

  it('does not refuse for cover: a camper and a mission together may leave 12 or fewer for a match (4 Dec 2026)', async () => {
    await leagueCareer();
    const s = until(4);
    const camp = currentSkillsCamp(s)!;
    const camper = s.squad[s.squad.length - 1]!;
    const booked = changeCampBooking(s, camp.id, camp.revision, { kind: 'book', participantId: camper.id, focus: null });
    if (!booked.ok) throw Error(booked.message);
    setState({ competitions: booked.state.competitions! });
    const at5 = until(5);
    expect(clubReservations(at5)).toMatchObject([{ playerId: camper.id, title: 'Skills Camp', week: 5, lastWeek: 5 }]);
    const goer = ace(at5);
    /** Leave `fit` players fit, the camper and the goer among them. */
    const leave = (fit: number): GameState => {
      const next = ready(at5);
      const keep = new Set([camper.id, goer.id, ...next.squad.filter(p => p.id !== camper.id && p.id !== goer.id).slice(0, fit - 2).map(p => p.id)]);
      next.squad = next.squad.map(p => keep.has(p.id) ? { ...p, injuredWeeks: 0, suspendedWeeks: 0 } : { ...p, injuredWeeks: 9 });
      return next;
    };
    // A new career has 10 players: with the camper and the goer away, 8 are left for the match. There is no
    // cover rule (4 Dec 2026), so the mission still goes; the club plays a man down.
    const short = leave(15);
    expect(short.squad.length).toBeLessThan(13);
    expect(previewMission(short, 'roundabout', goer.id)).toMatchObject({ ok: true });
    // The camp's own projection still counts who would be left for that week.
    expect(projectCampDeparture(short, { participantId: goer.id }, 5, undefined, 'none').coverCount).toBe(short.squad.length - 2);
  });

  it('counts a mission that is out against a later camp or contest cover check in every week it covers', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const goer = ace(s);
    const out = sent(s, 'bushBus', goer.id, 2);
    expect(clubReservations(out).filter(r => r.playerId === goer.id))
      .toEqual([{ id: 'mission:1:bushBus', playerId: goer.id, week: 5, lastWeek: 6, title: 'Two Weeks on the Bush Bus', away: true }]);
    expect(awayPlayerIds(out).has(goer.id)).toBe(true);
    const other = s.squad.find(p => p.id !== goer.id)!;
    const before = projectCampDeparture(s, { participantId: other.id }, 6, undefined, 'none').coverCount;
    expect(projectCampDeparture(out, { participantId: other.id }, 6, undefined, 'none').coverCount).toBe(before - 1);
    expect(projectCampDeparture(out, { participantId: other.id }, 7, undefined, 'none').coverCount).toBe(before);
    // The contest booking refuses him for Week 6, through the same reservations.
    expect(changeChallenge(out, 'showground', { kind: 'book', participantId: goer.id }))
      .toMatchObject({ ok: false, reason: 'ineligible', message: expect.stringMatching(/commitment/) });
    expect(changeChallenge(s, 'showground', { kind: 'book', participantId: goer.id }).ok).toBe(true);
  });
});

describe('send and return, pure (#997)', () => {
  it('sending debits the fare, uses the offer and puts him away from the current count', async () => {
    await leagueCareer();
    const s = ready(until(5));
    const p = preview(s, 'roundabout');
    const sentNow = applyMission(s, p);
    expect(sentNow.clubLoop.missions.offers.map(o => o.missionId)).toEqual(['bushBus']);
    expect(sentNow.clubLoop.missions.out).toEqual({ missionId: 'roundabout', playerId: p.playerId, playerName: p.playerName,
      season: s.season, leftAt: 4, weeksToGo: 1, ask: null, smartsPaid: 0 });
    expect(sentNow.clubLoop.smarts).toBe(s.clubLoop.smarts);
    expect(sentNow.lineup).toBe(s.lineup);
    expect(awayPlayerIds(sentNow).has(p.playerId)).toBe(true);
  });

  it('counts a two-week trip down once, then pays the Roundabout $3,000 on every difficulty, never touching the dice', async () => {
    await leagueCareer();
    const s = until(5);
    const id = ace(s).id;
    const twoWeeks = sent(s, 'roundabout', id, 2);
    const counted = settleMissions(twoWeeks);
    expect(counted.returned).toBeNull();
    expect(counted.state.clubLoop.missions.out).toMatchObject({ weeksToGo: 1 });
    expect(counted.state.money).toBe(s.money);
    for (const difficulty of DIFFICULTIES) {
      const out = { ...sent(s, 'roundabout', id, 1), settings: { ...s.settings, difficulty } };
      const { state, returned } = settleMissions(out);
      expect(returned).toEqual({ missionId: 'roundabout', playerId: id, playerName: ace(s).name, season: s.season,
        leftAt: 4, backAt: 4, calledHome: false, reward: { kind: 'cash', amount: 3000 } });
      expect(state.money).toBe(s.money + 3000);
      expect(state.finance.find(f => f.season === s.season)!.other).toBe(out.finance.find(f => f.season === s.season)!.other + 3000);
      expect(state.rngSeed).toBe(s.rngSeed);
      expect(state.clubLoop.missions.out).toBeNull();
      expect(missionReturnNotices(returned)).toEqual([{ text: missionReturnText(returned!), kind: 'success', from: 'coach' }]);
    }
    expect(settleMissions(s)).toEqual({ state: s, returned: null });
  });

  it('calling home brings nothing and refunds nothing', async () => {
    await leagueCareer();
    const s = until(5);
    const out = { ...sent(s, 'roundabout', ace(s).id, 1) };
    out.clubLoop = { ...out.clubLoop, missions: { ...out.clubLoop.missions, out: { ...out.clubLoop.missions.out!, smartsPaid: 5 } } };
    const home = callMissionHome(out);
    expect(home.clubLoop.missions.out).toBeNull();
    expect(home.clubLoop.missions.log).toEqual([expect.objectContaining({ calledHome: true, reward: null, backAt: 4 })]);
    expect(home.clubLoop.smarts).toBe(out.clubLoop.smarts);
    expect(home.money).toBe(out.money);
    expect(previewCallHome(s)).toMatchObject({ ok: false, reason: 'none' });
    expect(previewCallHome(out)).toMatchObject({ ok: true, preview: { smartsPaid: 5, backWeek: 5 } });
  });
});

describe('what the club needs', () => {
  it('refuses the Bush Bus without a Scout Office, and short of Electrolytes says how many more', async () => {
    await leagueCareer();
    const s = until(5);
    expect(previewMission(ready(s, { scout: 0 }), 'bushBus', ace(s).id, 'forwards'))
      .toMatchObject({ ok: false, reason: 'locked', block: { reason: 'locked', building: 'scoutOffice' } });
    expect(previewMission(ready(s, { smarts: 10 }), 'bushBus', ace(s).id, 'forwards'))
      .toMatchObject({ ok: false, reason: 'short', block: { reason: 'short', currency: 'smarts', more: 6 }, message: 'Need 6 more Electrolytes.' });
    expect(preview(ready(s, { smarts: 16 }), 'bushBus').balanceAfter.smarts).toBe(0);
    // The Roundabout is free and needs nothing.
    expect(preview(ready(s, { smarts: 0, scout: 0 }), 'roundabout').cost.smarts).toBe(0);
  });

  it('caps the Bush Bus recruit at 21 with a level-3 Scout Office, and gives the yearly list\'s rating range, never who (#998)', async () => {
    await leagueCareer();
    const s = until(5);
    for (const scout of [1, 2, 3] as const) {
      const at = ready(s, { scout });
      const target = Math.round(poolTarget(at));
      expect(preview(at, 'bushBus').reward).toEqual({ kind: 'recruit', group: 'forwards',
        rating: { target, low: target - 22, high: target + 22 }, maxAge: scout === 3 ? 21 : null });
    }
    // Each Scout Office level lifts the range, as it lifts the yearly list.
    expect(rating(ready(s, { scout: 2 })).target).toBeGreaterThan(rating(ready(s, { scout: 1 })).target);
  });

  it('needs the ask for the Bush Bus and none for the Roundabout', async () => {
    await leagueCareer();
    const s = ready(until(5));
    expect(previewMission(s, 'bushBus', ace(s).id, null)).toMatchObject({ ok: false, reason: 'ask' });
    expect(previewMission(s, 'bushBus', ace(s).id, 'kickers' as never)).toMatchObject({ ok: false, reason: 'ask' });
    expect(previewMission(s, 'roundabout', ace(s).id, 'forwards')).toMatchObject({ ok: false, reason: 'ask' });
    for (const ask of ['forwards', 'halves', 'PG', 'outside-backs'] as const)
      expect(previewMission(s, 'bushBus', ace(s).id, ask)).toMatchObject({ ok: true, preview: { ask, reward: { group: ask } } });
  });

  it('refuses a mission that is not on offer, an unknown player, and a career without the club loop', async () => {
    await leagueCareer();
    const s = until(5);
    const id = ace(s).id;
    expect(previewMission(ready(s, { offers: [] }), 'roundabout', id)).toMatchObject({ ok: false, reason: 'not-offered' });
    expect(previewMission(ready(s, { offers: ['bushBus'] }), 'roundabout', id)).toMatchObject({ ok: false, reason: 'not-offered' });
    expect(previewMission(ready(s), 'roundabout', 'nobody')).toMatchObject({ ok: false, reason: 'selection' });
    const plain = ready(createNewGame('No loop', 3));
    plain.week = 8;
    expect(previewMission(plain, 'roundabout', plain.squad[0]!.id)).toMatchObject({ ok: false, reason: 'closed' });
  });

  it('lists every open offer with what stops it, and changes nothing', async () => {
    await leagueCareer();
    const s = ready(until(5), { smarts: 3 });
    const before = JSON.stringify(s);
    expect(missionOptions(s).map(o => [o.mission.name, o.block])).toEqual([
      ['Open the New Roundabout', null],
      ['Two Weeks on the Bush Bus', { reason: 'short', currency: 'smarts', more: 13 }],
    ]);
    preview(s, 'roundabout');
    missionCandidates(s, 'bushBus');
    expect(JSON.stringify(s)).toBe(before);
  });
});
