// tests/ui/toastRepeats.test.ts — a toast says a thing once (#1645): a notice whose id was shown or is
// queued gets no second toast, and one whose subject is settled (the decision answered, the ban served)
// goes unseen. The lane itself is DOM (checked on the dev build); these pin the rules and the ids.
import { beforeEach, describe, expect, it } from 'vitest';
import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { noticeGone, noticeKey, repeatsNotice } from '../../src/ui/toasts';
import { noticeSettled } from '../../src/systems/noticeSubjects';
import { absWeek, eventsTick, resolveEvent } from '../../src/systems/events';
import { missionOfferNotices } from '../../src/systems/missionOffers';
import { initLeague } from '../../src/systems/fixtures';
import { bus, type Events } from '../../src/core/events';
import { getState, type GameState } from '../../src/core/state';
import { EVENTS } from '../../src/config';
import type { MissionOffer } from '../../src/core/state';

type Notice = Events['ui:notify'];
const info = (text: string, extra: Partial<Notice> = {}): Notice => ({ text, kind: 'info', ...extra });

beforeEach(() => bus.clear());

describe('repeatsNotice', () => {
  it('drops a notice whose id has been shown, however long ago', () => {
    expect(repeatsNotice(info('Open the New Roundabout has lapsed.', { id: 'mission-lapse:roundabout:20' }), [], new Set(['mission-lapse:roundabout:20']))).toBe(true);
    expect(repeatsNotice(info('Open the New Roundabout has lapsed.', { id: 'mission-lapse:roundabout:24' }), [], new Set(['mission-lapse:roundabout:20']))).toBe(false);
  });

  it('drops a notice already queued, by id or with none by its words', () => {
    expect(repeatsNotice(info('a', { id: 'x' }), [info('b', { id: 'x' })], new Set())).toBe(true);
    expect(repeatsNotice(info('Snags +5'), [info('Snags +5')], new Set())).toBe(true);
    expect(repeatsNotice(info('Snags +5'), [info('Snags +6')], new Set())).toBe(false);
    expect(noticeKey(info('words', { id: 'id' }))).toBe('id');
  });

  it('never counts an Undo or a match toast as a repeat', () => {
    const undo = info('Signed Kane', { action: { label: 'Undo', run: () => {} } });
    expect(repeatsNotice(undo, [undo], new Set())).toBe(false);
    const match = info('Try!', { match: true });
    expect(repeatsNotice(match, [match], new Set())).toBe(false);
  });
});

describe('settled subjects', () => {
  const state = (pending: string[], suspended: Record<string, number>) => ({
    eventDeck: { pending: pending.map(id => ({ id })) },
    squad: Object.entries(suspended).map(([id, suspendedWeeks]) => ({ id, suspendedWeeks })),
  }) as unknown as GameState;

  it('a decision is settled once its card is no longer pending', () => {
    expect(noticeSettled(state(['storm-s1w4'], {}), { decision: 'storm-s1w4' })).toBe(false);
    expect(noticeSettled(state([], {}), { decision: 'storm-s1w4' })).toBe(true);
  });

  it('a ban is settled once it is served, or the man has gone', () => {
    expect(noticeSettled(state([], { kane: 1 }), { ban: 'kane' })).toBe(false);
    expect(noticeSettled(state([], { kane: 0 }), { ban: 'kane' })).toBe(true);
    expect(noticeSettled(state([], {}), { ban: 'kane' })).toBe(true);
  });

  it('a notice with no subject is never gone, nor without a judge', () => {
    expect(noticeGone(info('x'), () => true)).toBe(false);
    expect(noticeGone(info('x', { about: { ban: 'kane' } }), undefined)).toBe(false);
    expect(noticeGone(info('x', { about: { ban: 'kane' } }), () => true)).toBe(true);
  });
});

describe('the notices carry ids and subjects', () => {
  const fresh = (): GameState => {
    createNewGame('Test FC', 7);
    initLeague(getState());
    return getState();
  };

  it('"Decision needed" names its card', () => {
    let s = fresh();
    let tick = eventsTick(s);
    for (let i = 1; i < 200 && !tick.drawn; i++) tick = eventsTick({ ...s, eventDeck: { ...s.eventDeck, rng: i, lastDrawn: 0 } });
    const drawn = tick.drawn!;
    const line = tick.news.find(n => n.text.startsWith('Decision needed'))!;
    expect(line.id).toBe(`decision:${drawn.id}`);
    expect(line.about).toEqual({ decision: drawn.id });
    s = tick.state;
    expect(noticeSettled(s, line.about!)).toBe(false);
  });

  it('"will sit out a week" is about the ban, and settled once it is served', () => {
    const s = fresh();
    const kane = s.squad[0]!;
    const now = absWeek(s.season, s.week);
    const withCard: GameState = { ...s, eventDeck: { ...s.eventDeck, pending: [{ id: 'curfew-1', cardId: 'missedCurfew', season: s.season, week: s.week, expiresAt: now + EVENTS.ANSWER_WEEKS, subjectId: kane.id, subjectName: kane.name }] } };
    const r = resolveEvent(withCard, 'curfew-1', 1, now)!;
    const line = r.news[0]!;
    expect(line.text).toContain('will sit out a week');
    expect(line.id).toBe('event:curfew-1');
    expect(line.about).toEqual({ ban: kane.id });
    expect(noticeSettled(r.state, line.about!)).toBe(false);
    const served = { ...r.state, squad: r.state.squad.map(p => (p.id === kane.id ? { ...p, suspendedWeeks: 0 } : p)) };
    expect(noticeSettled(served, line.about!)).toBe(true);
  });

  it('a lapsed mission offer has one id per offer', () => {
    const s = fresh();
    const offer = (offeredAt: number): MissionOffer => ({ missionId: 'roundabout', offeredAt, lapsesAfter: offeredAt + 3, why: 'random' }) as MissionOffer;
    const [a] = missionOfferNotices(s, { posted: [], lapsed: [offer(18)] });
    const [b] = missionOfferNotices(s, { posted: [], lapsed: [offer(18)] });
    const [c] = missionOfferNotices(s, { posted: [], lapsed: [offer(22)] });
    expect(a!.id).toBe(b!.id);
    expect(c!.id).not.toBe(a!.id);
  });
});
