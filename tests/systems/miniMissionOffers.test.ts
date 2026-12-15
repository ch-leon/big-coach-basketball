import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { loadSlot, migrateState, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, registerTickHook, type WeekRelease } from '../../src/core/time';
import { EVENT_CARDS } from '../../src/data/events';
import { type MiniMissionKind, type MiniMissionTerms } from '../../src/data/miniMissions';
import { traitLevel } from '../../src/data/traits';
import { chooseEvent, eventsTick } from '../../src/systems/events';
import { agePlayerPopulation } from '../../src/systems/aging';
import { expirePlayerDeals } from '../../src/systems/economy';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { releasePlayer } from '../../src/systems/freeagency';
import { captureChallengeAction } from '../../src/systems/individualChallengeCommit';
import { challengeEntryPreview, changeChallenge } from '../../src/systems/individualChallenges';
import { placeAt } from '../../src/systems/lineup';
import { captureCampAction } from '../../src/systems/playerAssignmentCommit';
import { changeCampBooking, currentSkillsCamp, projectCampDeparture } from '../../src/systems/playerAssignments';
import { writeLiveMatch } from '../../src/systems/liveMatchRecord';
import { captureMissionPreview, confirmMission } from '../../src/systems/missionCommit';
import { captureMiniMissionPreview, captureMiniMissionAbandon, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionDiscoveryCandidate, miniMissionDiscoveryRoll, miniMissionPreference } from '../../src/systems/miniMissions/offers';
import { previewMiniMission } from '../../src/systems/miniMissions/preview';
import { applyGear, grantClubGear, previewGear } from '../../src/systems/gear';
import { conditioning } from '../../src/systems/miniMissions/conditioning';
import { conversion } from '../../src/systems/miniMissions/conversion';
import { curfew } from '../../src/systems/miniMissions/curfew';
import * as variants from '../../src/systems/miniMissions/variants';
import { regularMiniMissionGames } from '../../src/systems/miniMissions/facts';
import { firstGradeIds, missionPlayerBlock } from '../../src/systems/missions';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { commitUndo, currentOffer, offerUndo } from '../../src/systems/undo';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { finisherSquad } from '../helpers/miniMissionMentoring';
import { bytes, clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => { setCareerNamespace(null); commitUndo(); });

const person = ({ id, name }: Player) => ({ id, name });
const now = (s: GameState) => s.competitions!.calendar!.elapsedIntervals;
const invitation = (s = getState()) => s.miniMissions.invitation!;
function reload() {
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw Error('No valid saved career');
  loadState(saved.state);
  return getState();
}

// Test-only stories. No developer override or production registration.
function stories(...kinds: MiniMissionKind[]) {
  return vi.spyOn(variants, 'miniMissionVariant').mockImplementation(kind => !kinds.includes(kind) ? undefined
    : kind === 'specialistCoach' ? conditioning : kind === 'rivalUnsettled' ? conversion : kind === 'missedCurfew' ? curfew : {
    options(s, base): MiniMissionTerms[] {
      const [a,b,c] = s.squad;
      switch (kind) {
        case 'unhappyTalk': return [{ ...base, kind, cost: 0, people: [person(b), person(a)], profile: 'forwards', slot: 7 }];
        case 'preseasonCamp': return [b,c].map(p => ({ ...base, kind, cost: 7000, people: [person(a),person(p)], slots: [0,1] }));
        case 'veteranMentor': return [b,c].map(p => ({ ...base, kind, cost: 3000, teacherLevel: 2, people: [person(a),person(p)], skill: 'finisher' }));
        case 'councilClinics': return [{ ...base, kind, cost: 0, people: [], position: 'prop',
          prospects: [{ id: 'j1', name: 'Jon' }, { id: 'j2', name: 'Tom' }] }];
        default: return [];
      }
    },
    problem: () => null,
  });
}

// Seed 51 gives Rhys Bootle the real discovery flag and room for all three
// gains. Keep the test subject second in the squad for the shared draw checks.
async function discoveryCareer() {
  await leagueCareer(51);
  const squad = [...getState().squad];
  const rhys = squad.findIndex(p => p.catalogueId === 'v1-local-157');
  [squad[1], squad[rhys]] = [squad[rhys], squad[1]];
  setState({ squad, lineup: placeAt(getState().lineup, {kind:'bench', index:0}, squad[1].id) });
}

async function ready(kind?: MiniMissionKind, week = 1) {
  if (kind === 'unhappyTalk') await discoveryCareer();
  else if (kind === 'specialistCoach') {
    await leagueCareer(1);
    const squad = [...getState().squad];
    const rhys = squad.findIndex(p => p.catalogueId === 'v1-local-157');
    [squad[1],squad[rhys]] = [squad[rhys],squad[1]];
    setState({squad});
    stories();
  } else await leagueCareer();
  while (getState().week < week) playSlot();
  const s = getState();
  setState({ money: 150000, squad: s.squad.map((p,i) => i === 1 ? { ...p, age: 20, traits: [], morale: 33 }
    : i === 0 ? { ...p, age: 31, morale: 15 } : p), eventDeck: { ...s.eventDeck, rng: 7, lastDrawn: 0, pending: [], cooldowns: {} },
    miniMissions: { ...s.miniMissions, eligibleDrawsPassed: 2 } });
  return getState();
}
async function offered(kind: MiniMissionKind = 'unhappyTalk', week = kind === 'unhappyTalk' || kind === 'specialistCoach' ? 6 : 1) {
  const prepared = await ready(kind, week);
  if (kind === 'missedCurfew') setState({squad:prepared.squad.map((p,i) => i === 1 ? {...p,traits:[{id:'hothead',level:1}]} : {...p,traits:[]})});
  if (kind === 'missedCurfew' && week > 1) {
    const s = grantClubGear(getState(),'quietMouthguard');
    const gear = previewGear(s,'quietMouthguard',s.squad[1].id);
    if (!gear.ok) throw Error(gear.message);
    setState(applyGear(s,gear.preview));
  }
  if (kind === 'veteranMentor') setState({squad:finisherSquad(prepared)});
  stories(kind);
  playSlot();
  const s = reload();
  expect(invitation(s)?.terms.kind).toBe(kind);
  return s;
}
function capture(option = 0) {
  const answer = captureMiniMissionPreview(invitation().terms.eventId, option);
  if (!answer.ok) throw Error(answer.message);
  return answer.preview;
}

describe('existing weekly draw', () => {
  it('leaves the ordinary draw alone with no complete variants, a failed chance or a blocked deck', async () => {
    const s = await ready('unhappyTalk');
    const emptyRegistry = stories();
    const ordinary = eventsTick(s);
    emptyRegistry.mockRestore();
    expect(ordinary.drawn).toBeTruthy();
    expect(ordinary.miniMissionDraw).toBeUndefined();
    const scan = stories('unhappyTalk');
    for (const deck of [{ rng: 1 }, { lastDrawn: 1 }, { pending: [ordinary.drawn!, ordinary.drawn!] }]) {
      const tick = eventsTick({ ...s, eventDeck: { ...s.eventDeck, ...deck } });
      expect(tick.drawn).toBeNull();
      expect(tick.miniMissionDraw).toBeUndefined();
    }
    expect(scan).not.toHaveBeenCalled();
    const withStory = eventsTick(s);
    expect(withStory.state.eventDeck.rng).toBe(ordinary.state.eventDeck.rng);
    expect(withStory.state.rngSeed).toBe(ordinary.state.rngSeed);
    expect(withStory.drawn?.subjectId).toBe(s.squad[1].id);
    expect(withStory.miniMissionDraw?.invitation?.terms.kind).toBe('unhappyTalk');
    expect(eventsTick(clone(s))).toEqual(withStory);
    expect(eventsTick({ ...s, eventDeck: { ...s.eventDeck, cooldowns: { unhappyTalk: 3 } } }).miniMissionDraw).toBeUndefined();
  });

  it('does not widen ordinary eligibility for a happy player or an over-age trainee', async () => {
    const s = await ready('unhappyTalk');
    stories('unhappyTalk', 'specialistCoach');
    s.squad[1].morale = 65;
    s.squad[1].age = 23;
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
    expect(s.eventDeck.pending).toEqual([]);
  });

  it('counts only eligible misses, honours a natural hit, then guarantees the third eligible draw', async () => {
    const s = await ready('unhappyTalk');
    stories('unhappyTalk');
    const league = s.competitions!.leagueCareer!;
    while (miniMissionPreference(league.scheduleSeed, s.season, s.week)) league.scheduleSeed++;
    const only = (id: string) => Object.fromEntries(EVENT_CARDS.filter(c => c.id !== id && c.id !== 'unhappyTalk').map(c => [c.id, 9]));
    // Keep an unrelated, unconditionally eligible choice in the deck.
    s.eventDeck.cooldowns = only('pressSpray');
    const plain = { ...s, miniMissions: { ...s.miniMissions, eligibleDrawsPassed: 0 } };
    while (s.eventDeck.rng < 100 && eventsTick(plain).drawn?.cardId !== 'pressSpray') s.eventDeck.rng++;
    for (const n of [0,1,2]) {
      s.miniMissions.eligibleDrawsPassed = n;
      const tick = eventsTick(s);
      expect(tick.miniMissionDraw?.eligibleDrawsPassed).toBe(n === 2 ? 0 : n + 1);
      expect(tick.drawn?.cardId).toBe(n === 2 ? 'unhappyTalk' : 'pressSpray');
    }
    s.eventDeck.cooldowns = only('unhappyTalk');
    s.miniMissions.eligibleDrawsPassed = 1;
    expect(eventsTick(s).miniMissionDraw).toMatchObject({ offered: ['unhappyTalk'], eligibleDrawsPassed: 0, lastOfferedAt: 1 });
  });

  it('prefers a limited pre-season offer, obeys the three-slot gap, four-offer cap and one per kind', async () => {
    const s = await ready('unhappyTalk');
    stories('unhappyTalk','preseasonCamp');
    expect(eventsTick(s).drawn?.cardId).toBe('preseasonCamp');
    s.week = 4;
    s.competitions!.calendar!.elapsedIntervals = 3;
    s.miniMissions.offered = ['preseasonCamp'];
    s.miniMissions.lastOfferedAt = 2;
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
    s.miniMissions.lastOfferedAt = 1;
    expect(eventsTick(s).miniMissionDraw?.invitation?.terms.kind).toBe('unhappyTalk');
    s.miniMissions.offered.push('unhappyTalk');
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
    s.miniMissions.offered = ['specialistCoach','tvFeature','missedCurfew','stormDamage'];
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
  });

  it('allows only the usual eligible clinic in Card Week, without touching its cards or dice', async () => {
    const s = await ready();
    stories('councilClinics','preseasonCamp');
    s.cardWeek = newCardWeek(77);
    const tick = eventsTick(s);
    expect(tick.drawn?.cardId).toBe('councilClinics');
    expect(tick.state.cardWeek).toEqual(newCardWeek(77));
    s.eventDeck.cooldowns.councilClinics = 5;
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
  });

  it('ties discovery to a person and career across seasons, regardless of the deck and match streams', async () => {
    const s = await ready();
    const roll = miniMissionDiscoveryRoll(s, s.squad[0].id);
    expect(roll).toBeGreaterThanOrEqual(0);
    expect(roll).toBeLessThan(1);
    expect(miniMissionDiscoveryRoll({ ...clone(s), season: 3, rngSeed: 11 }, s.squad[0].id)).toBe(roll);
    expect(miniMissionDiscoveryRoll(s, s.squad[1].id)).not.toBe(roll);
    const [player, starter] = s.squad;
    const league = s.competitions!.leagueCareer!;
    while (league.scheduleSeed < 1000 && miniMissionDiscoveryRoll(s, player.id) >= 0.1) league.scheduleSeed++;
    expect(miniMissionDiscoveryCandidate(s,player,starter,player.position,1)).toBe(false);
    s.miniMissions.sheets = [1,2].map(slot => ({ slot, competitionId:'league', fixtureId:'f' + slot,
      starters:[starter.id], captain:starter.id, bench:[player.id] }));
    expect(miniMissionDiscoveryCandidate(s,player,starter,player.position,100)).toBe(false);
    starter.position = player.position;
    starter.stats = { speed: 99, strength: 99, stamina: 99, kicking: 99, handling: 99, footyIQ: 99 };
    expect(miniMissionDiscoveryCandidate(s,player,starter,player.position,1)).toBe(true);
  });
});

describe('invitation ownership and ordinary choices', () => {
  it.each([0,1])('keeps the chosen subject and ordinary effect on answer %i, with no enrolment', async choice => {
    const s = await offered();
    const { eventId, people } = invitation(s).terms;
    const event = s.eventDeck.pending.find(e => e.id === eventId)!;
    expect([event.subjectId, event.subjectName]).toEqual([people[0]!.id,people[0]!.name]);
    const before = clone(s);
    const preview = capture();
    expect(getState()).toEqual(before);
    expect(chooseEvent(eventId,choice)).toBe(true);
    expect(getState().squad[1].morale).toBe(s.squad[1].morale + (choice ? 5 : 12));
    expect(getState().squad[0].morale).toBe(s.squad[0].morale - (choice ? 0 : 3));
    expect(getState().finance).toEqual(s.finance);
    expect(getState().miniMissions).toMatchObject({ invitation: null, active: null, offered: ['unhappyTalk'] });
    expect(confirmMiniMission(preview).ok).toBe(false);
    expect(migrateState(getState()).ok).toBe(true);
  });

  it('persists a staged invitation only on settlement and drops it atomically when the default fires', async () => {
    const draw = await ready('unhappyTalk', 6);
    stories('unhappyTalk');
    registerTickHook('observe-draw',59, () => {
      if (getState().week === draw.week) {
        expect(getState().eventDeck.pending.some(p => p.cardId === 'unhappyTalk')).toBe(true);
        expect(getState().miniMissions.invitation).toBeNull();
      }
    });
    playSlot();
    const id = invitation(reload()).terms.eventId;
    playSlot();
    expect(invitation(reload()).terms.eventId).toBe(id);
    playSlot();
    const s = reload();
    expect(s.eventDeck.pending.some(p => p.id === id)).toBe(false);
    expect(s.miniMissions).toMatchObject({ invitation: null, active: null, results: [] });
  });
});

describe('one candidate snapshot', () => {
  it('does not admit an invitation with a second bound subject, duplicate option or invented participant', async () => {
    const s = await offered('veteranMentor');
    const second = invitation(s).alternatives![0];
    expect(migrateState(clone(s)).ok).toBe(true);
    second.people[0] = person(s.squad[4]);
    expect(migrateState(clone(s)).ok).toBe(false);
    second.people[0] = person(s.squad[0]);
    second.people[1] = { id: 'unknown', name: 'unknown' };
    expect(migrateState(clone(s)).ok).toBe(false);
    invitation(s).alternatives = [invitation(s).terms];
    expect(migrateState(clone(s)).ok).toBe(false);
  });

  it('retains a surviving pupil under the original mentor without resampling after a departure', async () => {
    const s = await offered('veteranMentor');
    const other = invitation(s).alternatives![0];
    expect(releasePlayer(s,s.squad[1].id).ok).toBe(true);
    expect(saveIfChanged(getState(),true)).toBe(true);
    const after = reload();
    expect(invitation(after)).toEqual({ terms: other, offeredAt: now(s) });
    expect(after.eventDeck.pending).toEqual(s.eventDeck.pending);
    expect(capture().terms).toEqual(other);
    expect(captureMiniMissionPreview(other.eventId,1).ok).toBe(false);
  });

  it('requotes the same pupil at his new index and never picks a replacement for a departed pupil', async () => {
    const s = await offered('veteranMentor');
    const departing = capture(0);
    const survivor = capture(1);
    expect(releasePlayer(s, s.squad[1].id).ok).toBe(true);
    const after = getState();
    const refreshed = confirmMiniMission(survivor);
    expect(refreshed).toMatchObject({ ok: false, reason: 'changed', preview: { option: 0, terms: survivor.terms } });
    expect(confirmMiniMission(departing)).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(getState()).toBe(after);
    expect(getState().eventDeck.pending).toEqual(s.eventDeck.pending);
    if (refreshed.ok || refreshed.reason !== 'changed') throw Error('Expected a fresh quote');
    expect(confirmMiniMission(refreshed.preview).ok).toBe(true);
    const saved = reload();
    expect(saved.miniMissions.active?.terms).toEqual(survivor.terms);
    expect(saved.money).toBe(after.money - survivor.cost);
  });

  it('keeps the original options, a second pending card and just the chosen terms on reload', async () => {
    const s = await offered('preseasonCamp');
    const first = invitation(s);
    expect(first.alternatives).toHaveLength(1);
    const extra = { id: 'elsewhere', cardId: 'pressSpray', week: 1, season: 1, expiresAt: 3 };
    setState({ eventDeck: { ...s.eventDeck, pending: [...s.eventDeck.pending, extra] } });
    const preview = capture(1);
    expect(preview.terms).toEqual(first.alternatives![0]);
    expect(previewMiniMission(getState(),preview.eventId,2).ok).toBe(false);
    const result = confirmMiniMission(preview);
    expect(result.ok).toBe(true);
    expect(confirmMiniMission(preview).ok).toBe(false);
    const saved = reload();
    expect(saved.eventDeck.pending).toEqual([extra]);
    expect(saved.money).toBe(s.money-7000);
    expect(saved.miniMissions.active).toMatchObject({ terms: preview.terms, won: 0, used: 0, log: [], acceptedAt: now(saved) });
    expect(saved.miniMissions.invitation).toBeNull();
    const abort = captureMiniMissionAbandon(preview.terms.runKey);
    if (!abort.ok) throw Error(abort.message);
    expect(confirmMiniMission(abort.preview).ok).toBe(true);
    expect(confirmMiniMission(abort.preview).ok).toBe(false);
    const ended = reload();
    expect(ended.money).toBe(saved.money);
    expect(ended.miniMissions.active).toBeNull();
    expect(ended.miniMissions.results).toMatchObject([{ phase: 'ended', closedAt: now(saved), reason: expect.stringMatching(/coach/i) }]);
  });

  it('refuses stale people, a changed state reference, other slots, namespaces, reinstall and an active Undo', async () => {
    const s = await offered();
    const undo = () => offerUndo({ kind: 'sign', text: 'Test', expiresAt: Date.now()+60000, canRevert: () => true, revert: () => {} });
    undo();
    let preview = capture();
    expect(currentOffer()).toBeNull();
    undo();
    expect(confirmMiniMission(preview)).toMatchObject({ ok:false, reason:'held' });
    commitUndo();
    setActiveSlot(2);
    expect(confirmMiniMission(preview).ok).toBe(false);
    setActiveSlot(1);
    setCareerNamespace(DEV_TEST_PREFIX);
    expect(confirmMiniMission(preview).ok).toBe(false);
    setCareerNamespace(null);
    loadState(s);
    expect(confirmMiniMission(preview).ok).toBe(false);
    preview = capture();
    setState({ money: s.money });
    const answer = confirmMiniMission(preview);
    expect(answer).toMatchObject({ ok:false, reason:'changed' });
    preview = capture();
    getState().squad[1].stats.speed++;
    expect(confirmMiniMission(preview)).toMatchObject({ ok:false, reason:'changed' });
    expect(getState().miniMissions.active).toBeNull();
  });

  it('keeps the original decision and cash on a failed save, then books Workhorse and its fee once', async () => {
    const s = await offered('specialistCoach');
    const preview = capture();
    const fees: number[] = [];
    bus.on('money:changed', e => fees.push(e.delta));
    const original = bytes.get(slotKey(1));
    const fail = vi.spyOn(localStorage, 'setItem').mockImplementation((key,value) => {
      if (key === slotKey(1)) throw Error('quota');
      bytes.set(key,value);
    });
    expect(confirmMiniMission(preview)).toMatchObject({ ok:false, reason:'storage' });
    expect(getState()).toBe(s);
    expect(original).toBe(bytes.get(slotKey(1)));
    expect(fees).toEqual([]);
    fail.mockRestore();
    expect(confirmMiniMission(preview).ok).toBe(true);
    expect(fees).toEqual([-8000]);
    expect(confirmMiniMission(preview).ok).toBe(false);
    const saved = reload();
    expect(saved.money).toBe(s.money-8000);
    expect(traitLevel(saved.squad[1].traits,'workhorse')).toBe(1);
  });

  it('requotes affordability and opportunities without consuming the card', async () => {
    const s = await offered('specialistCoach');
    const preview = capture();
    setState({ money: 1 });
    expect(confirmMiniMission(preview).ok).toBe(false);
    setState({ money: s.money });
    const id = s.competitions!.leagueCareer!.accepted!.quote.definitionInstanceId;
    const division = s.competitions!.instances.find(i => i.id === id)!;
    for (const f of division.fixtures) if (f.slot! > s.week) f.status = 'cancelled';
    expect(confirmMiniMission(preview).ok).toBe(false);
    expect(captureMiniMissionPreview(preview.eventId).ok).toBe(false);
    expect(getState().eventDeck.pending).toEqual(s.eventDeck.pending);
  });

  it('applies the existing stand-down once and never books the same incident twice', async () => {
    const s = await offered('missedCurfew');
    const preview = capture();
    expect(preview.people[0].after.suspendedWeeks).toBe(1);
    expect(confirmMiniMission(preview).ok).toBe(true);
    expect(confirmMiniMission(preview).ok).toBe(false);
    const saved = reload();
    expect(saved.squad[1].suspendedWeeks).toBe(1);
    expect(saved.squad[1].morale).toBe(s.squad[1].morale - 5);
    expect(saved.reputation).toBe(s.reputation + 2);
    expect(saved.money).toBe(s.money);
  });

  it('refuses a held interval and a parked match, even without a camp', async () => {
    const s = await offered('unhappyTalk', 8);
    const preview = capture();
    let hold: WeekRelease | undefined;
    registerTickHook('interrupt',0,ctx => { hold = ctx.hold!(); });
    advanceWeek();
    expect(hold).toBeDefined();
    expect(confirmMiniMission(preview)).toMatchObject({ ok: false, reason: 'held' });
    loadState(s);
    const current = capture();
    const f = getCurrentFixture(s,s.clubId)!;
    expect(writeLiveMatch({ season: s.season, week: s.week, competitionId: f.competitionId!, fixtureId: f.id!,
      slot: f.slot!, round: f.round, homeId: f.homeId, awayId: f.awayId, seed: 1, calls: [], tick: 4 })).toBe(true);
    expect(confirmMiniMission(current)).toMatchObject({ ok: false, reason: 'held' });
    expect(captureMiniMissionPreview(current.eventId)).toMatchObject({ ok: false, reason: 'held' });
    expect(getState()).toBe(s);
  });

  it('rechecks cap on the selected transfer and refuses it before any money or ownership changes', async () => {
    const s = await offered('rivalUnsettled');
    const preview = capture();
    const salary = s.squad[0].deal!;
    salary.salary += 1000000;
    expect(confirmMiniMission(preview).ok).toBe(false);
    expect(captureMiniMissionPreview(preview.eventId).ok).toBe(false);
    expect(getState()).toBe(s);
    expect(reload().money).toBe(s.money);
  });

  it('uses the existing transfer quote and ledger without charging the fee twice', async () => {
    const s = await offered('rivalUnsettled');
    const preview = capture();
    const id = preview.terms.people[0]!.id;
    expect(confirmMiniMission(preview).ok).toBe(true);
    const saved = reload();
    expect(saved.money).toBe(s.money-preview.terms.cost);
    expect(saved.squad.some(p => p.id === id)).toBe(true);
    expect(saved.finance[saved.finance.length - 1]!.transfers).toBe(s.finance[s.finance.length - 1]!.transfers-preview.terms.cost);
  });

  it('projects the future division draw and keeps a concurrent away job with a different player', async () => {
    await discoveryCareer();
    while (getState().week < 8) playSlot();
    const s = getState();
    stories('unhappyTalk');
    const player = s.squad[1];
    const makeReady = { ...s, squad: s.squad.map(p => p.id === player.id ? { ...p, morale:20 } : p),
      eventDeck: { ...s.eventDeck, rng: 7, cooldowns: {}, pending: [], lastDrawn: 0 },
      miniMissions: { ...s.miniMissions, eligibleDrawsPassed: 2 } };
    setState(makeReady);
    const today = getCurrentFixture(s,s.clubId)!;
    playSlot();
    const quoted = capture();
    expect(quoted.dates).toHaveLength(4);
    expect(quoted.dates.every(d => d.week > today.slot! && d.fixtureId !== today.id && d.competitionId === today.competitionId)).toBe(true);
    const next = getState();
    const away = [...firstGradeIds(next.squad)].find(id => !quoted.people.some(p => p.before.id === id))!;
    const job = { missionId:'roundabout' as const, offeredAt:now(next), lapsesAfter:now(next)+1, why:'random' as const };
    setState({ clubLoop: { ...next.clubLoop, missions: { ...next.clubLoop.missions, offers:[job],
      lastOffered: { roundabout:{ season:next.season, elapsedIntervals:now(next) } } } } });
    const trip = captureMissionPreview('roundabout',away);
    if (!trip.ok) throw Error(trip.message);
    expect(confirmMission(trip.preview).ok).toBe(true);
    const out = getState().clubLoop.missions.out!;
    const conflict = clone(getState());
    conflict.clubLoop.missions.out!.playerId = player.id;
    expect(previewMiniMission(conflict,quoted.eventId).ok).toBe(false);
    expect(confirmMiniMission(capture()).ok).toBe(true);
    const saved = reload();
    expect(saved.clubLoop.missions.out).toEqual(out);
    expect(saved.miniMissions.active?.terms).toEqual(quoted.terms);
    const before = clone(saved);
    before.eventDeck = { ...before.eventDeck, pending: [], rng: 7, lastDrawn: 0, cooldowns: {} };
    const ordinary = eventsTick(before);
    expect(ordinary.drawn).not.toBeNull();
    expect(ordinary.miniMissionDraw).toBeUndefined();
    expect(ordinary.state.miniMissions.active).toEqual(saved.miniMissions.active);
  });

  it('keeps the same League dates when a player leaves on a bye before accepting', async () => {
    const s = await offered('unhappyTalk', 6);
    const before = capture();
    expect(before.dates[0].week).toBe(8);
    const trip = captureMissionPreview('roundabout', s.squad[1].id);
    if (!trip.ok) throw Error(trip.message);
    expect(confirmMission(trip.preview).ok).toBe(true);
    const overlap = clone(getState());
    overlap.clubLoop.missions.out = { ...overlap.clubLoop.missions.out!, missionId: 'bushBus', weeksToGo: 2,
      ask: 'forwards', smartsPaid: 16 };
    expect(previewMiniMission(overlap, before.eventId)).toMatchObject({ ok: false, reason: 'unavailable',
      message: expect.stringContaining('Week 8') });
    const after = capture();
    expect(after.dates).toEqual(before.dates);
    expect(confirmMiniMission(after).ok).toBe(true);
    const saved = reload();
    expect(saved.clubLoop.missions.out?.playerId).toBe(s.squad[1].id);
    expect(saved.miniMissions.active?.terms).toEqual(before.terms);
    playSlot();
    expect(getState().clubLoop.missions.out).toBeNull();
    expect(getState().miniMissions.active?.used).toBe(0);
  });

  it('still requires the player for an immediate Workhorse session on a bye', async () => {
    const s = await offered('specialistCoach', 6);
    const job = { missionId:'roundabout' as const, offeredAt:now(s), lapsesAfter:now(s)+1, why:'random' as const };
    setState({clubLoop:{...s.clubLoop,missions:{...s.clubLoop.missions,offers:[job],
      lastOffered:{roundabout:{season:s.season,elapsedIntervals:now(s)}}}}});
    const before = capture();
    expect(before.dates[0].week).toBe(8);
    const trip = captureMissionPreview('roundabout', s.squad[1].id);
    if (!trip.ok) throw Error(trip.message);
    expect(confirmMission(trip.preview).ok).toBe(true);
    expect(previewMiniMission(getState(), before.eventId)).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(getState().money).toBe(s.money);
    expect(invitation().terms).toEqual(before.terms);
  });

  it('rechecks a current walkover for the quote and refuses a doomed three-start offer', async () => {
    const s = await offered('unhappyTalk', 8);
    const quote = capture();
    const remaining = regularMiniMissionGames(s).filter(f => f.slot! >= s.week).sort((a,b) => a.slot! - b.slot!);
    expect(quote.dates[0].week).toBe(s.week);
    const rivalId = remaining[0].homeId === s.clubId ? remaining[0].awayId : remaining[0].homeId;
    const nextId = remaining[1].homeId === s.clubId ? remaining[1].awayId : remaining[1].homeId;
    setState({league:{...s.league,clubs:s.league.clubs.map(c => c.id === rivalId || c.id === nextId
      ? {...c,squad:c.squad!.map(p => ({...p,injuredWeeks:c.id === rivalId ? 5 : 1}))} : c)}});
    const revised = capture();
    expect(revised.dates.map(d => d.fixtureId)).toEqual(remaining.slice(1,5).map(f => f.id));
    for (const f of remaining.slice(3)) f.status = 'cancelled';
    expect(captureMiniMissionPreview(quote.eventId)).toMatchObject({ok:false,reason:'unavailable',message:expect.stringContaining('Too few')});
    expect(confirmMiniMission(revised).ok).toBe(false);
    expect(getState().miniMissions.active).toBeNull();
    expect(getState().eventDeck.pending).toEqual(s.eventDeck.pending);
  });

  it.each(['camp','challenge'] as const)('prevents a %s booking from silently moving an accepted or proposed League selection', async kind => {
    // A protected curfew omission can arrive before these deadlines. The
    // fitness block now needs two played League fixtures to be offered.
    const s = await offered('missedCurfew',kind === 'camp' ? 3 : 4);
    const participantId = s.squad[1].id;
    const other = s.squad[0].id;
    const week = s.week + 1;
    const eventId = invitation(s).terms.eventId;
    const before = capture();
    expect(before.dates.some(d => d.week === week)).toBe(true);
    function book(state: GameState, id: string, cancel = false) {
      const action = cancel ? {kind:'cancel' as const} : {kind:'book' as const,participantId:id,focus:null};
      if (kind === 'challenge') return changeChallenge(state,'showground',action);
      const camp = currentSkillsCamp(state)!;
      return changeCampBooking(state,camp.id,camp.revision,action);
    }
    const reserved = book(s,participantId);
    if (!reserved.ok) throw Error(reserved.message);
    const conflict = previewMiniMission(reserved.state,eventId);
    expect(conflict).toMatchObject({ok:false,reason:'unavailable',message:expect.stringContaining('Week '+week)});
    expect(reserved.state.eventDeck.pending).toEqual(s.eventDeck.pending);
    const cancelled = book(reserved.state,participantId,true);
    if (!cancelled.ok) throw Error(cancelled.message);
    expect(previewMiniMission(cancelled.state,eventId).ok).toBe(true);
    const free = book(s,other);
    if (!free.ok) throw Error(free.message);
    expect(previewMiniMission(free.state,eventId).ok).toBe(true);

    expect(confirmMiniMission(before).ok).toBe(true);
    const active = getState();
    const refusal = {ok:false,reason:'ineligible',message:expect.stringMatching(/Earn the jumper back.*Week [56]/)};
    expect(book(active,participantId)).toMatchObject(refusal);
    if (kind === 'camp') {
      expect(projectCampDeparture(active,{participantId}).reason).toMatch(/Earn the jumper back/);
      expect(captureCampAction({kind:'book',participantId,focus:null})).toMatchObject(refusal);
    } else {
      expect(challengeEntryPreview(active,'showground',participantId)).toMatchObject(refusal);
      expect(captureChallengeAction('showground',{kind:'book',participantId})).toMatchObject(refusal);
    }
    expect(book(active,other).ok).toBe(true);
    // A cancelled League game leaves no commitment on that date.
    const paused = clone(active);
    regularMiniMissionGames(paused).find(f => f.slot === week)!.status = 'cancelled';
    expect(projectCampDeparture(paused,{participantId},week).reason).toBeNull();
    // A conflict rules out only the story. The ordinary decision still works.
    setState(reserved.state);
    expect(chooseEvent(eventId,0)).toBe(true);
    expect(getState().miniMissions).toMatchObject({invitation:null,active:null});
  });

  it('blocks a new away job only for a required player on a projected date', async () => {
    const s = await offered('unhappyTalk', 8);
    expect(confirmMiniMission(capture()).ok).toBe(true);
    const state = getState();
    expect(missionPlayerBlock(state, 'roundabout', s.squad[1])).toMatchObject({ reason: 'booked', week: state.week });
    expect(missionPlayerBlock(state, 'roundabout', s.squad[0])?.reason).not.toBe('booked');
    const bye = clone(state);
    regularMiniMissionGames(bye).find(f => f.slot === bye.week)!.status = 'cancelled';
    expect(missionPlayerBlock(bye, 'roundabout', s.squad[1])?.reason).not.toBe('booked');
    const walkover = clone(state);
    const game = getCurrentFixture(walkover,walkover.clubId)!;
    const rivalId = game.homeId === walkover.clubId ? game.awayId : game.homeId;
    walkover.league.clubs.find(c => c.id === rivalId)!.squad!.forEach(p => { p.injuredWeeks = 5; });
    expect(missionPlayerBlock(walkover, 'roundabout', s.squad[1])?.reason).not.toBe('booked');
    const abort = captureMiniMissionAbandon(bye.miniMissions.active!.terms.runKey);
    if (!abort.ok) throw Error(abort.message);
    expect(confirmMiniMission(abort.preview).ok).toBe(true);
    expect(missionPlayerBlock(getState(), 'roundabout', s.squad[1])?.reason).not.toBe('booked');
  });

  it('does not count an already played game or pending dates towards a fresh invitation', async () => {
    const s = await ready('unhappyTalk');
    stories('unhappyTalk');
    const games = regularMiniMissionGames(s).sort((a,b) => a.slot! - b.slot!);
    for (const f of games.slice(3)) f.status = 'pending';
    s.week = games[0].slot!;
    s.competitions!.calendar!.elapsedIntervals = s.week - 1;
    expect(eventsTick(s).miniMissionDraw).toBeUndefined();
  });

  it('reconciles a required retirement, expiry or transfer in its own roster candidate', async () => {
    await offered();
    expect(confirmMiniMission(capture()).ok).toBe(true);
    const s = getState();
    const leaver = s.squad[1];
    const retired = clone(s);
    retired.squad[1].age = 55;
    const expired = clone(s);
    expired.squad[1].deal!.endSeason = s.season - 1;
    const sale = s.league.clubs.map(c => transferBetweenClubs(s,s.clubId,c.id,leaver.id,0)).find(r => r.ok);
    if (!sale?.ok) throw Error('No eligible buyer');
    for (const next of [sale.state,agePlayerPopulation(retired).state,expirePlayerDeals(expired).state]) {
      expect(next.miniMissions.active).toBeNull();
      expect(next.miniMissions.results[0].reason).toContain(leaver.name);
    }
    expect(s.miniMissions.active).not.toBeNull();
  });

  it('remembers a teacher who leaves after the first lesson', async () => {
    const s = await offered('rivalUnsettled', 4);
    const preview = capture();
    expect(confirmMiniMission(preview).ok).toBe(true);
    const [student, teacher] = preview.terms.people;
    const starters = s.lineup.starters.map(id => id === teacher!.id ? null : id);
    starters[7] = teacher!.id;
    starters[8] = student!.id;
    setState({ lineup: { ...s.lineup, starters } });
    playSlot();
    expect(getState().miniMissions.active?.won).toBe(1);
    expect(releasePlayer(getState(), teacher!.id).ok).toBe(true);
    expect(saveIfChanged(getState(), true)).toBe(true);
    expect(reload().miniMissions.active?.terms.people[1]).toEqual(teacher);
  });

  it('keeps a credited volunteer after he leaves and clears the next booking when its owner goes', async () => {
    const s = await ready();
    setState({ cardWeek: { ...newCardWeek(77), starterLeft: 0 } });
    stories('councilClinics');
    playSlot();
    expect(confirmMiniMission(capture()).ok).toBe(true);
    const next = getState();
    const run = next.miniMissions.active!;
    if (run.terms.kind !== 'councilClinics') throw Error('Expected a clinic');
    const [a,b] = s.squad.map(person);
    setState({ miniMissions: { ...next.miniMissions, active: { ...run, terms: { ...run.terms, people: [a,b] } } },
      cardWeek: { ...next.cardWeek!, weeklyFatigue: { [a.id]: 30 } } });
    playSlot();
    expect(getState().miniMissions.active?.won).toBe(1);
    expect(releasePlayer(getState(), a.id).ok).toBe(true);
    expect(saveIfChanged(getState(), true)).toBe(true);
    expect(reload().miniMissions.active?.terms.people[0]).toEqual(a);
    expect(releasePlayer(getState(), b.id).ok).toBe(true);
    expect(getState().miniMissions.results[0].reason).toContain(b.name);
  });

  it('cancels a broken invitation, preserves the ordinary reply and closes only a run that still needs the player', async () => {
    const s = await offered();
    const id = invitation(s).terms.eventId;
    expect(releasePlayer(s,s.squad[1].id).ok).toBe(true);
    expect(getState().miniMissions.invitation).toBeNull();
    expect(chooseEvent(id,1)).toBe(true);
    loadState(s);
    expect(confirmMiniMission(capture()).ok).toBe(true);
    expect(releasePlayer(getState(),s.squad[0].id).ok).toBe(true);
    expect(getState().miniMissions.active).not.toBeNull();
    expect(migrateState(getState()).ok).toBe(true);
    expect(releasePlayer(getState(),s.squad[1].id).ok).toBe(true);
    expect(saveIfChanged(getState(),true)).toBe(true);
    const ended = reload();
    expect(ended.miniMissions.active).toBeNull();
    expect(ended.miniMissions.results[0].reason).toContain(s.squad[1].name);
  });
});
