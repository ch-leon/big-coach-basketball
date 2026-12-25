vi.mock('../../src/art/coachFace', () => ({ coachFaceDataUrl: () => 'data:image/png;base64,face' }));
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  advanceAsk, advancesLeft, decisionViews, deadlineText, keepAdvancingLabel, longAdvanceQuestion, pendingDecisionCount,
  CONFIRM_SPAN, decisionCard,
} from '../../src/ui/decisions';
import { createNewGame, getState, loadState, setState } from '../../src/core/state';
import { absWeek, plantPending } from '../../src/systems/events';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { initLeague } from '../../src/systems/fixtures';
import { contractActionView } from '../../src/systems/cap';
import { fmtMoney } from '../../src/utils/money';
import { EVENTS } from '../../src/config';
import { StubNode } from './stubDom';
import { coachDocument } from './coachDom';

beforeEach(() => {
  createNewGame('Test Club', 1);
});

describe('advancesLeft', () => {
  it('counts the advances a card survives: 1 means the next one takes its default', () => {
    const s = { season: 1, week: 5 };
    const now = absWeek(1, 5);
    expect(advancesLeft({ expiresAt: now }, s)).toBe(1);
    expect(advancesLeft({ expiresAt: now + 2 }, s)).toBe(3);
    // An expired card still reads as due on the next advance, never 0 or less.
    expect(advancesLeft({ expiresAt: now - 3 }, s)).toBe(1);
  });
});

describe('decisionViews (#345, #346)', () => {
  it('splits the Bali trip into a sure line and a risk line per choice', () => {
    plantPending('baliTrip');
    const [v] = decisionViews(getState());
    expect(v!.title).toBeTruthy();
    expect(v!.advancesLeft).toBe(1); // a season-end card is due on the advance it is offered
    const go = v!.choices.find((c) => c.label === 'Give them the trip')!;
    expect(go.sure).toBe('squad morale +8');
    expect(go.risks).toHaveLength(1);
    expect(go.risks[0]).toBe('20% risk: a 1-week ban, −$2,500, −60 supporters');
    expect(go.price).toEqual({ kind: 'noUpfront' });
    const local = v!.choices.find((c) => c.label === 'Have a club send-off')!;
    expect(local).toMatchObject({ sure: 'squad morale +3', risks: [] });
    expect(v!.choices.filter((c) => c.isDefault)).toHaveLength(1);
    expect(v!.defaultLabel).toBe(v!.choices.find((c) => c.isDefault)!.label);
  });

  it('skips cards that are no longer in the deck', () => {
    plantPending('fanDay');
    const s = getState();
    setState({ eventDeck: { ...s.eventDeck, pending: [...s.eventDeck.pending, { ...s.eventDeck.pending[0]!, id: 'x', cardId: 'gone' }] } });
    expect(decisionViews(getState()).map((v) => v.id)).toEqual(['fanDay-show']);
    expect(pendingDecisionCount(getState())).toBe(1);
  });

  it('names the storm match and marks tip-off as the deadline', () => {
    initLeague(getState());
    const s = getState();
    const visitor = s.league.clubs.find(club => club.id !== s.clubId)!;
    setState({ league: { ...s.league, fixtures: [{ round: s.week, homeId: s.clubId, awayId: visitor.id }] } });
    expect(plantPending('matchDayStorm')).toBe(true);
    const storm = decisionViews(getState())[0]!;
    expect(storm.text).toContain(`Week ${s.week} v ${visitor.name}`);
    expect(deadlineText(storm)).toContain('Answer before tip-off');
    expect(advanceAsk(getState(), 1)?.rows[0]?.due).toBe(true);
  });

  it('puts cash, income and rates on badges and keeps the term in the sure line', () => {
    getState().squad[0]!.age = 20;
    expect(plantPending('homesick')).toBe(true);
    expect(plantPending('merchDeal')).toBe(true);
    const views = decisionViews(getState());
    const homesick = views.find((v) => v.id === 'homesick-show');
    const merch = views.find((v) => v.id === 'merchDeal-show');
    expect(homesick!.choices).toMatchObject([
      { sure: 'morale +15', price: { kind: 'cash', amount: -2000 } },
      { price: { kind: 'free' }, isDefault: true },
    ]);
    expect(merch!.choices).toMatchObject([
      { price: { kind: 'gain', amount: 7000 } },
      { sure: '+$900 a week for 12 weeks · $10,800 total', price: { kind: 'cash', amount: 900, rate: 'week' } },
    ]);
  });

  it('quotes the incoming agreement and lineup fit for a rival signing', async () => {
    const state = await prepareLeagueCareer({ clubName: 'Test Club', seed: 7 });
    loadState({ ...state, money: 300_000 });
    expect(plantPending('rivalUnsettled')).toBe(true);
    const pending = getState().eventDeck.pending[0]!;
    const player = state.league.clubs.find(club => club.id === pending.rivalId)!.squad!.find(p => p.id === pending.subjectId)!;
    const deal = contractActionView(getState(), player).deal!;
    const bring = decisionViews(getState())[0]!.choices[0]!;
    expect(bring.price).toEqual({ kind: 'cash', amount: -pending.fee! });
    expect(bring.sure).toContain(`${fmtMoney(deal.salary)}/season through S${deal.endSeason}`);
    expect(bring.sure).toMatch(/Starts:|Depth:|Grows to|Wouldn't start:/);
  });
});

describe('deadlineText', () => {
  it('says the next advance takes the default, or how many weeks are left', () => {
    expect(deadlineText({ advancesLeft: 1, defaultLabel: 'Have a club send-off' })).toBe('Answer before you advance, or it\'s "Have a club send-off".');
    expect(deadlineText({ advancesLeft: 2, defaultLabel: 'Decline' })).toBe('2 weeks to answer, or it\'s "Decline".');
  });
});

describe('advanceAsk (#338)', () => {
  it('is null with nothing pending: the advance goes at once', () => {
    expect(advanceAsk(getState(), 1)).toBeNull();
  });

  it('lists every pending card and names the default a run would take', () => {
    plantPending('baliTrip');
    const ask = advanceAsk(getState(), 1)!;
    expect(ask.rows).toHaveLength(1);
    expect(ask.rows[0]).toMatchObject({ id: 'baliTrip-show', due: true });
    expect(ask.rows[0]!.note).toContain('no answer means "');
    expect(ask.due).toBe(1);
    expect(ask.proceed).toBe('Take the default and advance');
  });

  it('a card with weeks left is listed but not due on a one-week advance', () => {
    plantPending('fanDay');
    const ask = advanceAsk(getState(), 1)!;
    expect(ask.rows[0]).toMatchObject({ due: false, note: `${EVENTS.ANSWER_WEEKS + 1} weeks left to answer` });
    expect(ask.due).toBe(0);
    expect(ask.proceed).toBe('Advance, answer later');
    // A run long enough to reach its deadline takes it.
    expect(advanceAsk(getState(), EVENTS.ANSWER_WEEKS + 1)!.due).toBe(1);
  });

  it('says "defaults" for more than one', () => {
    plantPending('baliTrip');
    plantPending('fanDay');
    expect(advanceAsk(getState(), 22)!.proceed).toBe('Take the defaults and advance');
  });

  it('says how long a run past ×4 weeks is, since it stands in for the long-run confirm (#350 H3)', () => {
    plantPending('fanDay');
    expect(advanceAsk(getState(), 1)!.question).toBeNull();
    expect(advanceAsk(getState(), CONFIRM_SPAN)!.question).toBeNull();
    expect(advanceAsk(getState(), 22)!.question).toBe('Play 22 weeks? It stops for decisions.');
  });
});

describe('long advances (#350 H3) and Keep advancing (N4)', () => {
  it('confirms runs longer than ×4 weeks', () => {
    expect(longAdvanceQuestion(CONFIRM_SPAN)).toBeNull();
    expect(longAdvanceQuestion(22)).toBe('Play 22 weeks? It stops for decisions.');
  });

  it('labels what is left of the run', () => {
    expect(keepAdvancingLabel({ kind: 'weeks', weeks: 3 })).toBe('Keep advancing (3 weeks)');
    expect(keepAdvancingLabel({ kind: 'weeks', weeks: 1 })).toBe('Keep advancing (1 week)');
    expect(keepAdvancingLabel({ kind: 'finals' })).toBe('Keep advancing to finals');
    expect(keepAdvancingLabel({ kind: 'seasonEnd' })).toBe('Keep advancing to season end');
  });
});

// Render the actual card, retaining all existing choice callbacks.
it('every event card shows Mick’s portrait and comment', async () => {
  const { coachDocument } = await import('./coachDom');
  const { decisionCard } = await import('../../src/ui/decisions');
  const { EVENT_CARDS } = await import('../../src/data/events');
  const { EVENT_COMMENTS, EVENT_MOODS, COACH_NAME } = await import('../../src/ui/coachVoice');
  const state = await prepareLeagueCareer({ clubName: 'Test Club', seed: 7 });
  loadState({ ...state, facilities: [...state.facilities, { id: 'board', defId: 'sponsorBoard', x: 1, y: 1, level: 1 }],
    clubLoop: { ...state.clubLoop, sponsors: { ...state.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: state.season } } } });
  coachDocument();
  Object.assign(document, { createElementNS: (_ns: string, tag: string) => new StubNode(tag) });
  try {
    for (const { id: cardId, when } of EVENT_CARDS) {
      const comment = EVENT_COMMENTS[cardId];
      expect(comment, cardId).toBeTruthy();
      const { eventDeck, season, week } = getState();
      if (cardId === 'matchDayStorm') {
        setState({ eventDeck: { ...eventDeck, pending: [] } });
        expect(plantPending(cardId)).toBe(true);
      } else {
        setState({ eventDeck: { ...eventDeck, pending: [{ id: cardId, cardId, season, week, expiresAt: absWeek(season, week) + 1,
          ...(when?.offer === 'followUp' ? { vars: { sponsorId: 'dazzasUtes', incident: 'the press conference' } } : {}) }] } });
      }
      const view = decisionViews(getState())[0]!;
      const card = decisionCard(view, () => {}) as unknown as import('./stubDom').StubNode;
      const blocks = card.querySelectorAll('[data-coach-line]');
      expect(blocks.length, cardId).toBe(1);
      expect(blocks[0]!.textContent).toContain(COACH_NAME);
      expect(blocks[0]!.textContent).toContain(comment);
      expect(blocks[0]!.all().find((n) => n.tagName === 'IMG')?.getAttribute('data-mood'), cardId).toBe(EVENT_MOODS[cardId] ?? 'straight');
    }
  } finally { vi.unstubAllGlobals(); }
});

it('renders choice buttons with their price, default and Welfare Manager risk', () => {
  coachDocument();
  Object.assign(document, { createElementNS: (_ns: string, tag: string) => new StubNode(tag) });
  try {
    plantPending('baliTrip');
    setState({ staff: [{ role: 'welfare', name: 'Pat Doyle', wage: 700, hiredSeason: 1 }] });
    const [view] = decisionViews(getState());
    const choose = vi.fn();
    const card = decisionCard(view!, choose) as unknown as StubNode;
    const [go, cancel] = card.querySelectorAll('[data-event-choice]');
    expect(go!.tagName).toBe('BUTTON');
    expect(go!.getAttribute('data-family')).toBe('Special');
    expect(go!.querySelector('[data-tone="positive"]')?.textContent).toBe('Sure: squad morale +8');
    expect(go!.querySelector('[data-tone="caution"]')?.textContent).toContain('10% risk: a 1-week ban, −$2,500');
    expect(go!.querySelector('[data-price-tone="free"]')?.textContent).toBe('No upfront cost');
    expect(cancel!.querySelector('.nrl-cardpart-band-word')?.textContent).toBe('Default');
    go!.click();
    expect(choose).toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith(view!.id, 0);

    // #1644: locked until next season's league is chosen, and it looks it, with the reason on each card.
    const waiting = decisionCard({ ...view!, waiting: true }, choose) as unknown as StubNode;
    const locked = waiting.querySelectorAll('[data-event-choice]');
    expect(locked).toHaveLength(2);
    for (const card of locked) {
      expect(card.getAttribute('data-state')).toBe('locked');
      expect(card.getAttribute('aria-disabled')).toBe('true');
      expect(card.querySelector('.nrl-cardpart-reason')?.textContent).toBe('Choose a league first');
      card.click();
    }
    expect(choose).toHaveBeenCalledTimes(1);
    expect(waiting.textContent).toContain("Confirm next season's league");
  } finally { vi.unstubAllGlobals(); }
});

// #1378, club-dock.md rule 2: a card this PLAY WEEK would default opens straight on the cards.
describe('the red PLAY WEEK opens the decisions at once (#1378)', () => {
  let stub: typeof import('./stubDom');
  let dom: typeof import('../../src/ui/dom');
  beforeEach(async () => {
    stub = await import('./stubDom');
    dom = await import('../../src/ui/dom');
    stub.stubDocument();
  });
  afterEach(() => { dom.closeModal(); vi.unstubAllGlobals(); });
  const body = () => document.body as unknown as StubNode;

  it('skips the "A decision is waiting" ask; Take the default and advance still advances', async () => {
    const { askBeforeAdvance } = await import('../../src/ui/decisions');
    expect(plantPending('baliTrip')).toBe(true);
    const proceed = vi.fn();
    askBeforeAdvance(1, proceed);
    expect(body().querySelector('[data-advance-ask]')).toBeNull();
    expect(body().querySelector('[data-decisions]')).not.toBeNull();
    const go = body().querySelector('[data-ask-proceed]')!;
    expect(go.textContent).toBe('Take the default and advance');
    expect(body().querySelectorAll('.nrl-event-later')).toEqual([go]); // it stands in for Later
    go.click();
    expect(proceed).toHaveBeenCalledOnce();
    expect(dom.dialogOpen()).toBe(false);
  });

  it('reads "defaults" for two due, and offers Play week ▸ once every card is answered', async () => {
    const { askBeforeAdvance, PLAY_WEEK_THEN } = await import('../../src/ui/decisions');
    const s = getState();
    expect(plantPending('baliTrip')).toBe(true);
    // A second card due this advance.
    setState({ eventDeck: { ...getState().eventDeck, pending: [...getState().eventDeck.pending,
      { id: 'fanDay-due', cardId: 'fanDay', season: s.season, week: s.week, expiresAt: absWeek(s.season, s.week) }] } });
    const proceed = vi.fn();
    askBeforeAdvance(1, proceed);
    expect(body().querySelector('[data-ask-proceed]')!.textContent).toBe('Take the defaults and advance');
    for (let i = 0; i < 2; i++) body().querySelector('[data-event-choice="0"]')!.click();
    const then = body().querySelector('[data-keep-advancing]')!;
    expect(then.textContent).toBe(PLAY_WEEK_THEN);
    expect(PLAY_WEEK_THEN).toBe('Play week ▸');
    then.click();
    expect(proceed).toHaveBeenCalledOnce();
  });

  it('a card with weeks left does not stop the week (#100), and still stops a run of them', async () => {
    const { askBeforeAdvance, playWeekDue } = await import('../../src/ui/decisions');
    expect(plantPending('fanDay')).toBe(true);
    expect(playWeekDue(getState())).toBeNull();
    const proceed = vi.fn();
    askBeforeAdvance(1, proceed);
    expect(proceed).toHaveBeenCalledOnce();
    expect(dom.dialogOpen()).toBe(false);
    askBeforeAdvance(1, proceed, new Set(), true);
    expect(proceed).toHaveBeenCalledOnce();
    expect(body().querySelector('[data-ask-proceed]')!.textContent).toBe('Advance, answer later');
    body().querySelector('[data-ask-proceed]')!.click();
    expect(proceed).toHaveBeenCalledTimes(2);
  });

});
