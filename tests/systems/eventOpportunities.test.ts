import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { migrateState } from '../../src/core/save';
import type { GameState } from '../../src/core/state';
import type { IndividualChallengeRecord } from '../../src/data/individualChallenges';
import { eventOpportunities, closingEventOpportunities } from '../../src/systems/eventOpportunities';
import { changeChallenge } from '../../src/systems/individualChallenges';
import { chooseOpenCupEntry, previewOpenCupEntry } from '../../src/systems/openCupEntry';
import { changeCampBooking, currentSkillsCamp } from '../../src/systems/playerAssignments';

function state(week = 4): GameState {
  return { ...JSON.parse(readFileSync(new URL('../fixtures/saves/league-career/week-4.json', import.meta.url), 'utf8')), week };
}
const ids = (s: GameState, span = 1, seen?: ReadonlySet<string>) => closingEventOpportunities(s, span, seen).map(e => e.id);
it('shows unentered opportunities only in the week before each event', () => {
  expect(eventOpportunities(state(3))).toEqual([]);
  expect(eventOpportunities(state(4))).toMatchObject([{ id: 'skills-camp', status: 'available', closesWeek: 4, detail: 'Closes this week · Away Week 5' }]);
  expect(eventOpportunities(state(5))).toMatchObject([{ id: 'showground', status: 'available', closesWeek: 5 }]);
  expect(eventOpportunities(state(6))).toMatchObject([{ id: 'open-cup', status: 'available', closesWeek: 6 }]);
  expect(eventOpportunities(state(7))).toEqual([]);
  expect(eventOpportunities(state(12))).toEqual([]);
  expect(eventOpportunities(state(13))).toMatchObject([{ id: 'invitational', status: 'locked', detail: 'Win Break the Line to unlock entry' }]);
  expect(eventOpportunities(state(14))).toEqual([]);
});
it('rejects early entry commands even when called outside the event screens', () => {
  const earlyCamp = state(3);
  const camp = currentSkillsCamp(state(4))!;
  expect(changeCampBooking(earlyCamp, camp.id, camp.revision, {
    kind: 'book', participantId: earlyCamp.squad[0]!.id, focus: 'balanced',
  })).toMatchObject({ ok: false });
  const earlyChallenge = state(4);
  expect(changeChallenge(earlyChallenge, 'showground', {
    kind: 'book', participantId: earlyChallenge.squad[0]!.id,
  })).toMatchObject({ ok: false, reason: 'closed' });
  const migrated = migrateState(earlyChallenge);
  if (!migrated.ok) throw Error(migrated.message);
  const cup = previewOpenCupEntry(migrated.state);
  if (!cup.ok) throw Error(cup.message);
  expect(cup.preview.canChoose).toBe(false);
  expect(chooseOpenCupEntry(migrated.state, { ...cup.preview, choice: 'enter' })).toMatchObject({ ok: false, reason: 'unavailable' });
});
it('keeps an earlier saved contest booking and cup entry visible and valid', () => {
  const raw = JSON.parse(readFileSync(new URL('../fixtures/saves/league-career/week-5.json', import.meta.url), 'utf8'));
  const migrated = migrateState(raw);
  if (!migrated.ok) throw Error(migrated.message);
  const s = migrated.state;
  const player = s.squad.find(p => !p.injuredWeeks && !p.suspendedWeeks)!;
  const booked = changeChallenge(s, 'showground', { kind: 'book', participantId: player.id });
  if (!booked.ok) throw Error(booked.message);
  const c = booked.state.competitions!;
  c.individualChallenges![0]!.bookedWeek = 3;
  const cup = c.openCupEntry!.current;
  cup.choice = 'enter';
  cup.lastChoice = { offerId: cup.offerId, season: cup.season, choice: 'enter', slot: 3 };
  const saved = migrateState(booked.state);
  if (!saved.ok) throw Error(saved.message);
  expect(eventOpportunities(saved.state).map(e => [e.id, e.status])).toEqual([
    ['showground', 'registered'], ['open-cup', 'registered'],
  ]);
});
it('warns only before crossing an open unentered deadline, for single and multi-week advances', () => {
  expect(ids(state(3))).toEqual([]);
  expect(ids(state(4))).toEqual(['skills-camp']);
  expect(ids(state(5))).toEqual(['showground']);
  expect(ids(state(6))).toEqual(['open-cup']);
  expect(ids(state(1), 6)).toEqual([]);
  expect(ids(state(7))).toEqual([]);
});
it('suppresses registered and declined entries, but a cancelled booking is offered again', () => {
  let s = state(4);
  const camp = currentSkillsCamp(s)!;
  const booked = changeCampBooking(s, camp.id, camp.revision, { kind: 'book', participantId: s.squad[0]!.id, focus: null });
  if (!booked.ok) throw Error(booked.message);
  expect(ids(booked.state)).toEqual([]);
  const cancel = changeCampBooking(booked.state, camp.id, 1, {kind: 'cancel'});
  if (!cancel.ok) throw Error(cancel.message);
  expect(ids(cancel.state)).toEqual(['skills-camp']);
  s = state(5);
  const challenge = changeChallenge(s, 'showground', {kind:'book', participantId:s.squad.find(p=>!p.injuredWeeks && !p.suspendedWeeks)!.id});
  if (!challenge.ok) throw Error(challenge.message);
  expect(ids(challenge.state)).toEqual([]);
  const cancelled = changeChallenge(challenge.state, 'showground', {kind:'cancel'});
  if (!cancelled.ok) throw Error(cancelled.message);
  expect(ids(cancelled.state)).toEqual(['showground']);
  expect(eventOpportunities({...cancelled.state, week:6}).map(e=>e.id)).toEqual(['open-cup']);
  s = state(6); s.competitions!.openCupEntry!.current.choice = 'decline';
  expect(ids(s)).toEqual([]);
});
it('suppresses new offers when the season closes or the career has no league', () => {
  const s = state(4);
  s.competitions!.leagueCareer!.phase = 'next-season-choice';
  expect(ids(s, 30)).toEqual([]);
  expect(eventOpportunities(s).some(e=>e.status==='available')).toBe(false);
  delete s.competitions;
  expect(eventOpportunities(s)).toEqual([]);
});
it('acknowledgements apply only to the passed run and season', () => {
  const s = state(); const key = closingEventOpportunities(s, 1)[0]!.key;
  expect(ids(s, 1, new Set([key]))).toEqual([]);
  expect(ids(s)).toEqual(['skills-camp']);
  const next = state(); next.season++;
  next.competitions!.instances.forEach(i => i.season = next.season);
  next.competitions!.openCupEntry!.current.season = next.season;
  expect(ids(next, 1, new Set([key]))).toEqual(['skills-camp']);
});
it('opens the qualified Invitational in Week 13 and warns only then', () => {
  const s = state(8);
  // Qualification is an earned historical result, not the current booking window.
  s.competitions!.individualChallenges = [{
    editionId:'showground', clubId:s.clubId, season:s.season, status:'completed',
    contest:{progress:{result:'won'}},
  } as IndividualChallengeRecord];
  expect(eventOpportunities(s)).toEqual([]);
  expect(ids(s, 20)).toEqual([]);
  expect(ids({...s, week:9}, 4)).toEqual([]);
  expect(ids({...s, week:12}, 2)).toEqual([]);
  expect(ids({...s, week:13})).toEqual(['invitational']);
  expect(eventOpportunities({...s, week:14})).toEqual([]);
});
it('offers no entries in a sacked career or before the initial League choice', () => {
  const s = state(); s.sacked = {season:1, reason:'Board decision'};
  expect(ids(s, 20)).toEqual([]);
  s.competitions!.leagueCareer!.phase = 'initial-choice';
  expect(eventOpportunities(s)).toEqual([]);
});
