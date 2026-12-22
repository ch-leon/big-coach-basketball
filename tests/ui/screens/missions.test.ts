// tests/ui/screens/missions.test.ts — the Missions screen (#999) on the stand-in DOM, on
// a saved week-6 League career: Season ▸ Events (#1377; none in a Card Week career);
// the offers with their terms, or why one can't be taken; the send flow (offer, player,
// the ask, confirm) reaching confirmMission with the previewed values, Cancel spending
// nothing, `changed`, `held` and `storage`; him away after a confirm and after a reload;
// CALL HOME; the receipts; the camp and contest rows opening their existing screens; the
// Events list's mission rows; Lineup, Squad and the player page naming the mission and
// the week he is back for; and the Scout Office's and the Guide's lines.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as time from '../../../src/core/time';
import * as advance from '../../../src/core/advance';
import { bus, type Events } from '../../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState, type MissionReceipt } from '../../../src/core/state';
import { liveMatchKey, slotKey } from '../../../src/core/storageKeys';
import { clearHeldWeek, clearTickHooks } from '../../../src/core/time';
import { FACILITY_CATALOG } from '../../../src/data/facility';
import { MISSIONS, type MissionId } from '../../../src/data/missions';
import { starsForOverall } from '../../../src/data/player';
import { bestPlayerId, firstGradeIds, missionBlockText, previewMission } from '../../../src/systems/missions';
import { missionOfferNotices } from '../../../src/systems/missionOffers';
import { applyGear, grantGear, previewGear } from '../../../src/systems/gear';
import { SQUAD_CSS } from '../../../src/ui/screens/squad';
import { clubReservations } from '../../../src/systems/playerAvailability';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { openEvents } from '../../../src/ui/eventOpportunities';
import { seasonDotLabel } from '../../../src/ui/seasonStatus';
import { CLUB_PAGES, guidePageForCareer } from '../../../src/ui/guide/pages';
import { createHud } from '../../../src/ui/hud';
import { initNewsInbox, NewsInbox, openInboxScreen } from '../../../src/ui/inbox';
import { starsLabel } from '../../../src/ui/parts';
import { reservationText, tripLabel, tripLine, tripShort } from '../../../src/ui/playerReservations';
import { facilityBlurb, openBuildScreen, openFacilityPopup } from '../../../src/ui/screens/build';
import { missionEventRows, missionsView, openMissionsScreen, receiptText, rewardText } from '../../../src/ui/screens/missions';
import { openPlayerPage, playerPageModel } from '../../../src/ui/screens/player';
import { openLineupScreen } from '../../../src/ui/screens/lineup';
import { openSquadScreen } from '../../../src/ui/screens/squad';
import { StubNode, stubDocument } from '../stubDom';

const fixture = (path: string) => readFileSync(new URL(`../../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');
const bytes = new Map<string, string>();
const body = (): StubNode => document.body as unknown as StubNode;
const screen = (): StubNode | null => body().querySelector('[data-missions-screen]');
const q = (sel: string): StubNode | null => body().querySelector(sel);
const smartsIn = (n: StubNode): string | undefined => n.querySelector('[data-currency="smarts"]')?.querySelector('.nrl-num')?.textContent;
const count = (s: GameState = getState()): number => s.competitions!.calendar!.elapsedIntervals;

/**
 * A saved week-6 League career with `offers` open (from this week, three weeks), a Scout
 * Office at `scout` (0: none) and `smarts` in the bank.
 */
function install(opts: { offers?: MissionId[]; scout?: 0 | 1 | 2 | 3; smarts?: number; extra?: (s: GameState) => Partial<GameState> } = {}): void {
  const { offers = ['roundabout', 'bushBus'], scout = 1, smarts = 40 } = opts;
  const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const now = count(s);
  const others = s.facilities.filter(f => f.defId !== 'scoutOffice');
  const saved: GameState = { ...s, facilities: scout ? [...others, { id: 'scouts-office', defId: 'scoutOffice', level: scout, x: 0, y: 0 }] : others,
    clubLoop: { ...s.clubLoop, smarts, missions: { ...s.clubLoop.missions,
      offers: offers.map(missionId => ({ missionId, offeredAt: now, lapsesAfter: now + 2, why: 'random' as const })),
      lastOffered: Object.fromEntries(offers.map(id => [id, { season: s.season, elapsedIntervals: now }])) } } };
  const next = { ...saved, ...opts.extra?.(saved) };
  expect(installImportedSave(JSON.stringify(next), 1).ok).toBe(true);
  reload();
}

function reload(): void {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
}

/** The club's best fit player: always one of the best nine. */
const ace = (s: GameState = getState()) => s.squad.find(p => firstGradeIds(s.squad).has(p.id))!;
/** A fit squad player outside the best nine. */
const reserve = (s: GameState = getState()) => s.squad.find(p => !firstGradeIds(s.squad).has(p.id) && p.injuredWeeks === 0 && !(p.suspendedWeeks ?? 0))!;

const open = (): StubNode => openMissionsScreen(() => openSquadScreen()) as unknown as StubNode;
const offerCard = (id: MissionId): StubNode => q(`[data-mission-offer="${id}"]`)!;
const select = (id: MissionId): StubNode => {
  offerCard(id).click();
  return q(`[data-mission-send="${id}"]`)!;
};
const send = (id: MissionId): void => select(id).click();
const pick = (playerId: string): void => q('[data-mission-pick]')!.querySelector(`[data-mission-player="${playerId}"]`)!.click();
const confirm = (): StubNode | null => q('[data-mission-dialog]');

let toasts: Events['ui:notify'][] = [];

beforeEach(() => {
  stubDocument();
  vi.stubGlobal('HTMLElement', StubNode);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  bytes.clear();
  const store = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  toasts = [];
  bus.on('ui:notify', n => { toasts.push(n); });
});

afterEach(() => {
  closeModal();
  closeScreen();
  clearHeldWeek();
  clearTickHooks();
  bus.clear();
  __setStorage(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Season ▸ Events: the Missions (#1377)', () => {
  it('SEASON ▸ Events is the Missions screen with the events on top; the missions key opens it on its own', () => {
    install();
    const events = openEvents() as unknown as StubNode;
    expect(events).toBe(screen());
    expect(events.attrs['data-events-screen']).toBe('');
    expect(events.querySelector('[data-back]')).toBeNull();
    expect(events.querySelector('[data-dock-seg="events"]')!.attrs['aria-pressed']).toBe('true');
    expect(events.querySelector('[data-events-list]')).not.toBeNull();
    expect(events.querySelector('[data-missions-events]')).toBeNull(); // the camp and contests are the events above
    expect(body().querySelectorAll('[data-mission-offer]').map(c => c.attrs['data-mission-offer'])).toEqual(['roundabout', 'bushBus']);
    closeScreen();
    // The shortcut (nav.open('missions')): the plain screen, its own key, ◂ Back where it was given.
    open();
    expect(screen()!.attrs['data-events-screen']).toBeUndefined();
    screen()!.querySelector('[data-back]')!.click();
    expect(screen()).toBeNull();
  });

  it('a Card Week career has no Missions anywhere: no screen, no offers on Events, no Events rows', () => {
    install();
    setState({ cardWeek: newCardWeek(5) });
    expect(openMissionsScreen()).toBeNull();
    expect(screen()).toBeNull();
    const events = openEvents() as unknown as StubNode;
    expect(events.attrs['data-events-screen']).toBe('');
    expect(screen()).toBeNull();
    expect(q('[data-mission-offer]')).toBeNull();
    expect(missionEventRows(getState())).toEqual([]);
  });
});

describe('mission refreshes during an advance', () => {
  function advancingFrames(multiWeek = true) {
    let advancing = multiWeek;
    vi.spyOn(advance, 'advanceInProgress').mockImplementation(() => advancing);
    const frames = new Map<number, FrameRequestCallback>();
    let frameId = 0;
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
      frames.set(++frameId, draw);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    return {
      frames,
      draw: () => {
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(draw => draw(0));
      },
      end: () => {
        advancing = false;
        bus.emit('state:changed', getState());
      },
    };
  }

  it('paints the latest frame once, restores offer focus and flushes the final balance synchronously', () => {
    install();
    const run = advancingFrames();
    const top = vi.fn(() => []);
    openMissionsScreen(undefined, undefined, { key: 'events', label: 'Events', lead: () => [], top });
    const original = offerCard('bushBus');
    select('bushBus');
    Object.defineProperty(document, 'activeElement', { value: original });
    const focus = vi.spyOn(StubNode.prototype, 'focus');
    setState({ clubLoop: { ...getState().clubLoop, smarts: 9 } });
    setState({ clubLoop: { ...getState().clubLoop, smarts: 15 } });
    bus.emit('league:fixtures-settled', { before: getState(), after: getState() });
    expect(top).toHaveBeenCalledTimes(1);
    expect(run.frames.size).toBe(1);
    run.draw();
    expect(top).toHaveBeenCalledTimes(2);
    expect(offerCard('bushBus').querySelector('[data-mission-why]')!.textContent).toBe('Need 1 more Electrolytes.');
    expect(focus.mock.contexts).toEqual([offerCard('bushBus')]);
    expect(q('[data-mission-send="bushBus"]')!.disabled).toBe(true);
    setState({ clubLoop: { ...getState().clubLoop, smarts: 20 } });
    run.end();
    expect(run.frames.size).toBe(0);
    expect(top).toHaveBeenCalledTimes(3);
    expect(q('[data-mission-send="bushBus"]')!.disabled).toBe(false);
    bus.emit('league:fixtures-settled', { before: getState(), after: getState() });
    expect(top).toHaveBeenCalledTimes(3);
  });

  it('paints published Play Week results immediately and drops the queued intermediate frame', () => {
    install();
    const run = advancingFrames(false);
    const before = getState();
    const interval = vi.spyOn(time, 'leagueIntervalStart').mockReturnValue(before);
    const top = vi.fn(() => []);
    openMissionsScreen(undefined, undefined, { key: 'events', label: 'Events', lead: () => [], top });
    setState({ clubLoop: { ...before.clubLoop, smarts: 9 } });
    setState({ clubLoop: { ...getState().clubLoop, smarts: 15 } });
    expect(top).toHaveBeenCalledTimes(1);
    expect(run.frames.size).toBe(1);
    interval.mockReturnValue(undefined);
    bus.emit('league:fixtures-settled', { before, after: getState() });
    expect(top).toHaveBeenCalledTimes(2);
    expect(run.frames.size).toBe(0);
    expect(offerCard('bushBus').querySelector('[data-mission-why]')!.textContent).toBe('Need 1 more Electrolytes.');
  });

  it('discards a pending paint and a late settlement notification on navigation', async () => {
    install();
    const run = advancingFrames();
    const top = vi.fn(() => []);
    openMissionsScreen(undefined, undefined, { key: 'events', label: 'Events', lead: () => [], top });
    const competitions = getState().competitions!;
    setState({ week: 7, competitions: { ...competitions,
      calendar: { ...competitions.calendar!, elapsedIntervals: count() + 1 },
    } });
    const late = [...run.frames.values()][0]!;
    bus.emit('week:advanced', { week: 7, season: getState().season });
    open();
    expect(run.frames.size).toBe(0);
    late(0);
    await Promise.resolve();
    expect(top).toHaveBeenCalledTimes(1);
    expect(run.frames.size).toBe(0);
    expect(offerCard('roundabout').querySelector('[data-term-by]')!.words()).toContain('2 weeks left');
  });

  it('refreshes a stale Send action before opening a replacement offer with the same name', () => {
    install();
    advancingFrames();
    open();
    const send = select('roundabout');
    const state = getState();
    const missions = state.clubLoop.missions;
    setState({
      week: 7,
      competitions: { ...state.competitions!, calendar: { ...state.competitions!.calendar!, elapsedIntervals: count() + 1 } },
      clubLoop: { ...state.clubLoop, missions: { ...missions,
        offers: [{ ...missions.offers[0]!, offeredAt: count() + 1, lapsesAfter: count() + 4 }],
      } },
    });
    send.click();
    expect(q('[data-mission-pick]')).toBeNull();
    expect(offerCard('roundabout').querySelector('[data-term-by]')!.words()).toContain('4 weeks left');
    send.click();
    expect(q('[data-mission-pick]')).not.toBeNull();
  });

  it('refreshes a stale Call home action when the player away has changed', () => {
    install();
    open();
    send('roundabout');
    const player = ace();
    pick(player.id);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    advancingFrames();
    const before = q('[data-mission-call-home]')!;
    const { clubLoop } = getState();
    const replacement = reserve();
    setState({ clubLoop: { ...clubLoop, missions: { ...clubLoop.missions,
      out: { ...clubLoop.missions.out!, playerId: replacement.id, playerName: replacement.name },
    } } });
    before.click();
    expect(q('[data-mission-call-dialog]')).toBeNull();
    expect(q('[data-mission-away]')!.getAttribute('data-mission-away')).toBe(replacement.id);
    q('[data-mission-call-home]')!.click();
    expect(q('[data-mission-call-dialog]')!.words()).toContain(replacement.name);
  });

  it('responds to a hold change on settlement even when the game state is the same', () => {
    install();
    open();
    const state = getState();
    const original = offerCard('roundabout');
    bus.emit('state:changed', state);
    expect(offerCard('roundabout')).toBe(original);
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    bus.emit('league:fixtures-settled', { before: state, after: state });
    expect(q('[data-mission-send="roundabout"]')!.disabled).toBe(true);
    bytes.delete(liveMatchKey(1));
    bus.emit('league:fixtures-settled', { before: state, after: state });
    expect(q('[data-mission-send="roundabout"]')!.disabled).toBe(false);
  });
});

describe('the screen lists', () => {
  it('each open offer with who goes, the weeks away, the price, what comes back and the weeks left', () => {
    install({ scout: 3 });
    open();
    const r = offerCard('roundabout');
    expect(r.querySelector('[data-term-who]')!.words()).toMatch(/One of your best nine/);
    expect(r.querySelector('[data-term-away]')!.words()).toMatch(/1 week/);
    expect(r.querySelector('[data-term-price]')!.words()).toMatch(/Free/);
    expect(r.querySelector('[data-term-back]')!.words()).toMatch(/\$3,000/);
    expect(r.querySelector('[data-term-by]')!.words()).toMatch(/Week 8 · 3 weeks left/);
    expect(q('[data-mission-offer-line]')!.words()).toMatch(/The council's built a roundabout and wants a first-grader to open it/);
    expect(r.querySelector('[data-mission-why]')).toBeNull();
    const b = offerCard('bushBus');
    expect(b.querySelector('[data-term-away]')!.words()).toMatch(/2 weeks/);
    expect(smartsIn(b.querySelector('[data-term-price]')!)).toBe('16');
    expect(b.querySelector('[data-term-back]')!.words()).toMatch(/A recruit in the position you pick, 21 or under/);
    expect(select('bushBus').disabled).toBe(false);
  });

  it('uses one action bar and lets a refused card explain itself without opening the player picker', () => {
    install({ smarts: 10 });
    open();
    const roundabout = offerCard('roundabout');
    const bus = offerCard('bushBus');
    expect(roundabout.tagName).toBe('BUTTON');
    expect(roundabout.attrs['data-family']).toBe('Club');
    expect(roundabout.attrs['aria-label']).toBe('Mission, Open the New Roundabout, Free');
    expect(roundabout.attrs['aria-pressed']).toBe('true');
    const action = select('bushBus');
    expect(body().querySelectorAll('[data-mission-send]')).toEqual([action]);
    expect(roundabout.attrs['aria-pressed']).toBe('false');
    expect(bus.attrs['aria-pressed']).toBe('true');
    expect(bus.attrs['aria-disabled']).toBe('true');
    expect(q('[data-missions-status]')!.textContent).toBe('Need 6 more Electrolytes.');
    action.click();
    expect(q('[data-mission-pick]')).toBeNull();
  });

  it.each([
    ['no Scout Office', { scout: 0 as const }, 'Needs a Scout Office.'],
    ['too little Electrolytes', { smarts: 10 }, 'Need 6 more Electrolytes.'],
  ])('an offer that can’t be taken says why (%s), and its button is off', (_label, opts, why) => {
    install(opts);
    open();
    const b = offerCard('bushBus');
    expect(b.querySelector('[data-mission-why]')!.textContent).toBe(why);
    expect(select('bushBus').disabled).toBe(true);
    expect(offerCard('roundabout').querySelector('[data-mission-why]')).toBeNull();
  });

  it('a week that is settling (a parked match) holds every offer, and says so', () => {
    install();
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    open();
    expect(offerCard('roundabout').querySelector('[data-mission-why]')!.textContent).toBe('Finish the current match and week before sending anyone away.');
    expect(select('roundabout').disabled).toBe(true);
  });

  it.each([
    ['skills-camp', '../v33-assignments/v33-au-week-4.json'],
    ['showground', '../v34-challenges/v34-au-week-5.json'],
    ['invitational', '../v34-challenges/v34-au-week-13.json'],
  ])('%s opens its existing screen during its registration week', (id, path) => {
    expect(installImportedSave(fixture(path), 1).ok).toBe(true);
    reload();
    const view = missionsView(getState());
    expect(view.events.map(e => e.id)).toEqual([id]);
    open();
    for (const e of view.events) {
      const row = q(`[data-missions-event="${e.id}"]`)!;
      expect(row.words()).toContain(e.name);
      expect(row.words()).toContain(e.detail);
      row.querySelector('.nrl-btn')!.click();
      // The same dialog the Events list opens.
      expect(q(e.id === 'skills-camp' ? '[data-camp-status]' : '[data-challenge-dialog]') ?? q('[role="dialog"]')).not.toBeNull();
      closeModal();
    }
  });

  it('what else can turn up and how, and what a locked one needs', () => {
    install({ offers: [], scout: 0 });
    open();
    const more = q('[data-missions-more]')!;
    expect(more.querySelector('[data-missions-more-row="roundabout"]')!.words()).toMatch(/Turns up now and then\. 1 week away · free · \$3,000\./);
    const bus = more.querySelector('[data-missions-more-row="bushBus"]')!;
    expect(bus.words()).toMatch(/or when someone’s out for three weeks or more\. 2 weeks away · 16 Electrolytes · a recruit\./);
    expect(bus.querySelector('[data-mission-needs]')!.textContent).toBe('Needs a Scout Office.');
    expect(q('[data-missions-offers]')!.words()).toMatch(/No jobs on/);
  });

  it('shows the earliest school visit and whether the Canteen is in place', () => {
    install({ offers: [], extra: s => ({ facilities: s.facilities.filter(f => f.defId !== 'canteen') }) });
    open();
    const tell = () => q('[data-missions-more-row="showAndTell"]')!;
    expect(tell().words()).toContain('from Week 5');
    expect(tell().querySelector('[data-mission-needs]')!.textContent).toBe('Needs a Canteen.');
    closeScreen();
    install({ offers: [], extra: s => ({ facilities: [...s.facilities.filter(f => f.defId !== 'canteen'),
      { id: 'tell-canteen', defId: 'canteen', level: 1, x: 0, y: 14 }] }) });
    open();
    expect(tell().words()).toContain('In place: Canteen.');
    expect(tell().querySelector('[data-mission-needs]')).toBeNull();
  });

  it('the last few receipts, newest first', () => {
    install({ offers: [], extra: s => {
      const now = count(s);
      const p = s.squad[0]!;
      const log: MissionReceipt[] = [
        { missionId: 'roundabout', playerId: p.id, playerName: p.name, season: s.season, leftAt: now - 3, backAt: now - 2, calledHome: false, reward: { kind: 'cash', amount: 3000 } },
        { missionId: 'bushBus', playerId: p.id, playerName: p.name, season: s.season, leftAt: now - 1, backAt: now - 1, calledHome: true, reward: null },
      ];
      return { clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, log } } };
    } });
    open();
    const lines = body().querySelectorAll('[data-mission-receipt]').map(n => n.textContent);
    const name = getState().squad[0]!.name;
    expect(lines).toEqual([
      `Two Weeks on the Bush Bus · ${name} · Week 5 · called home, came back with nothing`,
      `Open the New Roundabout · ${name} · Week 4 · came back with $3,000`,
    ]);
    expect(receiptText(getState(), { ...getState().clubLoop.missions.log[0]!, season: 0 })).toMatch(/· Season 0 ·/);
  });
});

describe('sending one', () => {
  it('lists every squad player for the job, each who can’t go with his reason', () => {
    install();
    open();
    send('roundabout');
    const d = q('[data-mission-pick]')!;
    const rows = d.querySelectorAll('[data-mission-player]');
    expect(rows).toHaveLength(getState().squad.length);
    const cones = d.querySelector(`[data-mission-player="${reserve().id}"]`)!;
    expect(cones.attrs['data-mission-block']).toBe('not-first-grade');
    expect(cones.words()).toContain('They asked for a first-grader, not the bloke who carries the cones.');
    // A blocked row does nothing.
    cones.click();
    expect(q('[data-mission-pick]')).not.toBeNull();
    expect(confirm()).toBeNull();
  });

  it('the Roundabout: player → confirm with the preview’s matches, back week, price, Electrolytes left and reward; Cancel spends nothing', () => {
    install();
    open();
    const before = getState();
    const saved = bytes.get(slotKey(1));
    const goer = ace();
    const want = previewMission(before, 'roundabout', goer.id);
    if (!want.ok) throw Error(want.message);
    send('roundabout');
    pick(goer.id);
    const d = confirm()!;
    expect(d.words()).toContain(`Send ${goer.name}?`);
    expect(d.querySelectorAll('[data-confirm-match]').map(n => n.textContent)).toEqual(want.preview.matches.map(m => `Week ${m.week} · ${m.label}`));
    expect(d.querySelector('[data-confirm-back]')!.words()).toContain(`Week ${want.preview.backWeek}`);
    expect(d.querySelector('[data-confirm-price]')!.words()).toContain('Free');
    expect(smartsIn(d.querySelector('[data-confirm-left]')!)).toBe(String(want.preview.balanceAfter.smarts));
    expect(d.querySelector('[data-confirm-reward]')!.words()).toContain('$3,000');
    d.querySelector('[data-mission-cancel]')!.click();
    expect(confirm()).toBeNull();
    expect(getState()).toBe(before);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it('a confirm sends him: away with the week he is back for, the offer gone, and a reload keeps him away', () => {
    install();
    open();
    const goer = ace();
    send('roundabout');
    pick(goer.id);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    expect(confirm()).toBeNull();
    const out = getState().clubLoop.missions.out!;
    expect(out).toMatchObject({ missionId: 'roundabout', playerId: goer.id, weeksToGo: 1 });
    expect(getState().clubLoop.missions.offers.map(o => o.missionId)).toEqual(['bushBus']);
    const away = q(`[data-mission-away="${goer.id}"]`)!;
    expect(away.words()).toContain('Open the New Roundabout');
    expect(away.querySelector('[data-mission-back]')!.textContent).toBe(`Back for Week ${getState().week + 1}`);
    expect(toasts[toasts.length - 1]).toMatchObject({ text: `${goer.name} is off: Open the New Roundabout. Back for Week ${getState().week + 1}.` });
    // One out at a time: the bus says why.
    expect(offerCard('bushBus').querySelector('[data-mission-why]')!.textContent).toBe('Open the New Roundabout is still out. One at a time, coach.');
    closeScreen();
    reload();
    expect(getState().clubLoop.missions.out).toMatchObject({ playerId: goer.id });
    open();
    expect(q(`[data-mission-away="${goer.id}"]`)).not.toBeNull();
  });

  it('the Bush Bus: the ask has four groups, and the confirm says what comes back in stars, never who', () => {
    install({ scout: 3, smarts: 20 });
    open();
    const goer = ace();
    send('bushBus');
    pick(goer.id);
    const ask = q('[data-mission-ask]')!;
    expect(ask.querySelectorAll('[data-mission-ask-group]').map(n => n.attrs['data-mission-ask-group'])).toEqual(['outside-backs', 'halves', 'hooker', 'forwards']);
    // Cancel at the ask spends nothing.
    ask.querySelector('[data-mission-cancel]')!.click();
    expect(getState().clubLoop.smarts).toBe(20);
    send('bushBus');
    pick(goer.id);
    q('[data-mission-ask]')!.querySelector('[data-mission-ask-group="halves"]')!.click();
    const want = previewMission(getState(), 'bushBus', goer.id, 'halves');
    if (!want.ok || want.preview.reward.kind !== 'recruit') throw Error('expected the bus');
    const d = confirm()!;
    const reward = d.querySelector('[data-confirm-reward]')!;
    expect(reward.words()).toContain('A half, about');
    expect(reward.querySelector('[data-stars]')!.attrs['data-stars']).toBe(String(starsForOverall(want.preview.reward.rating.target)));
    expect(reward.words()).toContain('give or take · 21 or under');
    // Not the rating range, and nobody by name.
    expect(reward.words()).not.toMatch(/\d+–\d+/);
    for (const p of getState().freeAgents) expect(d.words()).not.toContain(p.name);
    expect(rewardText(want.preview)).toBe(`A half, about ${starsLabel(starsForOverall(want.preview.reward.rating.target)).toLowerCase()}, give or take · 21 or under`);
    expect(smartsIn(d.querySelector('[data-confirm-price]')!)).toBe('16');
    expect(smartsIn(d.querySelector('[data-confirm-left]')!)).toBe('4');
    expect(d.querySelectorAll('[data-confirm-match]')).toHaveLength(want.preview.matches.length);
    d.querySelector('[data-mission-confirm]')!.click();
    expect(getState().clubLoop.smarts).toBe(4);
    expect(getState().clubLoop.missions.out).toMatchObject({ missionId: 'bushBus', ask: 'halves', smartsPaid: 16, weeksToGo: 2 });
  });

  it('when the Electrolytes moved under the confirm, it shows the new preview and asks again, spending nothing', () => {
    install({ smarts: 40 });
    open();
    const goer = ace();
    send('bushBus');
    pick(goer.id);
    q('[data-mission-ask-group="forwards"]')!.click();
    setState({ clubLoop: { ...getState().clubLoop, smarts: 30 } });
    const saved = bytes.get(slotKey(1));
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    expect(getState().clubLoop.smarts).toBe(30);
    expect(getState().clubLoop.missions.out).toBeNull();
    expect(bytes.get(slotKey(1))).toBe(saved);
    const d = confirm()!;
    expect(d.querySelector('[data-mission-confirm-status]')!.textContent).toMatch(/changed\. Check the new preview/);
    expect(smartsIn(d.querySelector('[data-confirm-left]')!)).toBe('14');
    d.querySelector('[data-mission-confirm]')!.click();
    expect(getState().clubLoop.smarts).toBe(14);
  });

  it('a held week closes the confirm with its message and spends nothing', () => {
    install();
    open();
    send('roundabout');
    pick(ace().id);
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    const before = getState();
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    expect(confirm()).toBeNull();
    expect(getState()).toBe(before);
    expect(q('[data-missions-status]')!.textContent).toBe('Finish the current match and week before sending anyone away.');
  });

  it('a failed save closes the confirm with its message, and nobody leaves', () => {
    install();
    open();
    send('roundabout');
    pick(ace().id);
    const store = { getItem: (k: string) => bytes.get(k) ?? null, setItem: () => { throw Error('full'); }, removeItem: (k: string) => { bytes.delete(k); } };
    vi.stubGlobal('localStorage', store);
    __setStorage(store);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    expect(confirm()).toBeNull();
    expect(getState().clubLoop.missions.out).toBeNull();
    expect(getState().clubLoop.missions.offers).toHaveLength(2);
    expect(q('[data-missions-status]')!.textContent).toBe('The trip could not be saved. Nothing was spent and nobody left.');
  });
});

describe('calling him home', () => {
  /** Send the bus with `goer` through the screen. */
  function sendBus(goer: string): void {
    send('bushBus');
    pick(goer);
    q('[data-mission-ask-group="forwards"]')!.click();
    confirm()!.querySelector('[data-mission-confirm]')!.click();
  }

  it('its own confirm: back for the next match, nothing comes back, the Electrolytes not refunded; Cancel changes nothing', () => {
    install({ smarts: 40 });
    open();
    const goer = ace();
    sendBus(goer.id);
    const before = getState();
    q('[data-mission-call-home]')!.click();
    const d = q('[data-mission-call-dialog]')!;
    expect(d.words()).toContain(`Call ${goer.name} home?`);
    expect(d.querySelector('[data-call-back]')!.words()).toContain(`Week ${before.week}`);
    expect(d.querySelector('[data-call-reward]')!.words()).toContain('Nothing');
    expect(d.querySelector('[data-call-smarts]')!.words()).toContain('paid, not refunded');
    expect(smartsIn(d.querySelector('[data-call-smarts]')!)).toBe('16');
    d.querySelector('[data-mission-cancel]')!.click();
    expect(getState()).toBe(before);
    q('[data-mission-call-home]')!.click();
    q('[data-mission-call-confirm]')!.click();
    expect(q('[data-mission-call-dialog]')).toBeNull();
    expect(getState().clubLoop.missions.out).toBeNull();
    expect(getState().clubLoop.smarts).toBe(24);
    expect(getState().clubLoop.missions.log[getState().clubLoop.missions.log.length - 1]).toMatchObject({ missionId: 'bushBus', playerId: goer.id, calledHome: true, reward: null });
    expect(q('[data-mission-away]')).toBeNull();
    expect(body().querySelectorAll('[data-mission-receipt]')[0]!.textContent).toMatch(/Two Weeks on the Bush Bus · .* · called home, came back with nothing/);
    expect(toasts[toasts.length - 1]!.text).toMatch(/got off the bus early/);
  });
});

describe('who is away, elsewhere', () => {
  it('a gear wearer away on a mission keeps the icon on his name line in Squad (#1011)', () => {
    install();
    const goer = ace();
    const granted = grantGear(getState(), 'nogginBucket', 'openCupTie').state;
    const preview = previewGear(granted, 'nogginBucket', goer.id);
    if (!preview.ok) throw new Error(preview.message);
    setState(applyGear(granted, preview.preview));
    open();
    send('roundabout');
    pick(goer.id);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    closeScreen();
    openSquadScreen('list');
    const row = q(`[data-mission-absence="${goer.id}"]`)!;
    const who = row.querySelector('[data-trip-mission]')!;
    expect(who).not.toBeNull();
    expect(who.querySelector('[data-worn-gear="nogginBucket"]')).not.toBeNull();
    expect(row.attrs['aria-label']).toContain('wearing The Noggin Bucket');
    expect(SQUAD_CSS).toContain('[data-trip-mission] > .nrl-gear-icon + .nrl-row-name');
    closeScreen();
  });

  it('Lineup, Squad and the player page name the mission and the week he is back for', () => {
    install();
    open();
    const goer = ace();
    send('roundabout');
    pick(goer.id);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    closeScreen();
    const s = getState();
    const trip = clubReservations(s).find(r => r.playerId === goer.id)!;
    const back = s.week + 1;
    expect(tripLabel(trip)).toBe('Open the New Roundabout');
    expect(tripShort(trip)).toBe('Away');
    expect(tripLine(trip)).toBe(`Open the New Roundabout · back Week ${back}`);
    expect(reservationText(clubReservations(s), goer.id)).toBe(`Open the New Roundabout · Away now · Back Week ${back}`);
    // Squad's list: the short line under his name (the full name has no room there at large text), and the row marked as a mission.
    openSquadScreen('list');
    const row = q(`[data-mission-absence="${goer.id}"]`)!;
    expect(row.words()).toContain(`Roundabout · back Wk ${back}`);
    expect(row.attrs['aria-label']).toContain(`Open the New Roundabout · Away now · Back Week ${back}`);
    expect(row.words()).not.toContain('Contest');
    closeScreen();
    // The player page.
    expect(playerPageModel(goer, { kind: 'squad' }, s).assignment).toBe(`Open the New Roundabout · Away now · Back Week ${back}`);
    // The Lineup: his card says where he is and when he is back.
    openLineupScreen(); // MATCHDAY ▸ Lineup (#1377; was Squad's pitch)
    const card = body().all().find(n => n.attrs['data-player-open'] === goer.id && (n.attrs['aria-label'] ?? '').includes('away at'));
    expect(card?.attrs['aria-label']).toContain(`away at Open the New Roundabout, back Week ${back}`);
  });

  it('a two-week trip is back the week after its second', () => {
    const trip = { id: 'mission:1:bushBus', playerId: 'p', week: 6, lastWeek: 7, title: MISSIONS.bushBus.name, away: true };
    expect(tripLine(trip)).toBe('Two Weeks on the Bush Bus · back Week 8');
    expect(tripLine(trip, { short: true })).toBe('Bush Bus · back Wk 8');
    expect(tripLabel({ id: 'skills-camp:s1:player', title: 'Skills Camp' })).toBe('Camp');
    expect(tripLabel({ id: 'x', title: "Big Mick's Break the Line" })).toBe('Contest');
  });

  it('SEASON\'s dot says missions are on offer, and SEASON ▸ Events lists them first (#1378)', () => {
    install({ smarts: 0 });
    const hud = createHud();
    // Nothing on the grounds; the dot on SEASON names the offers.
    expect(q('[data-home-events]')).toBeNull();
    expect(seasonDotLabel(getState())).toContain('2 missions on offer');
    openEvents();
    expect(q('[data-events-screen]')).toBe(screen());
    expect(body().querySelectorAll('[data-mission-offer]').map(c => c.attrs['data-mission-offer'])).toEqual(['roundabout', 'bushBus']);
    expect(offerCard('roundabout').querySelector('[data-term-by]')!.words()).toContain('Week 8 · 3 weeks left');
    offerCard('bushBus').click();
    expect(q('[data-missions-status]')!.textContent).toBe('Need 16 more Electrolytes.');
    // Send him, and the Events list names him and his week back.
    send('roundabout');
    pick(ace().id);
    confirm()!.querySelector('[data-mission-confirm]')!.click();
    closeScreen();
    expect(missionEventRows(getState())[0]).toEqual({ key: 'away:roundabout', name: 'Open the New Roundabout', detail: `${ace().name} is away · back Week ${getState().week + 1}` });
    expect(seasonDotLabel(getState())).toContain('1 mission on offer');
    hud.destroy();
  });
});

describe('what the Scout Office and the Guide say about missions', () => {
  it('the Build tile and the facility card name the Bush Bus beside the scouts', () => {
    install({ scout: 1 });
    const def = FACILITY_CATALOG.scoutOffice;
    expect(facilityBlurb(def, { level: 1, reputation: 30, loop: true })).toMatch(/Sends the scouts from Recruit: 4 new faces from 40 Electrolytes\. Lets the Bush Bus turn up: a player away 2 weeks for 16 Electrolytes, home with a recruit/);
    openBuildScreen(null);
    body().querySelector('[data-build-layout="list"]')!.click(); // these check the List rows' copy
    expect(body().querySelector('[data-build-tile="scoutOffice"]')!.words()).toMatch(/3 Electrolytes a week · the scouts: 4 new faces · the Bush Bus/);
    closeScreen();
    openFacilityPopup(getState().facilities.find(f => f.defId === 'scoutOffice')!);
    expect(body().querySelector('[data-facility-popup]')!.querySelectorAll('[data-facility-loop]')[0]!.words()).toMatch(/Lets the Bush Bus turn up/);
    closeModal();
    setState({ cardWeek: newCardWeek(5) });
    openFacilityPopup(getState().facilities.find(f => f.defId === 'scoutOffice')!);
    expect(body().querySelector('[data-facility-popup]')!.words()).not.toMatch(/Bush Bus/);
  });

  it('the Guide’s Squad page has a Missions section and the Grounds page’s Scout Office names the bus; Card Week reads as before', () => {
    install();
    const page = (id: string, s: GameState) => guidePageForCareer(CLUB_PAGES.find(p => p.id === id)!, s);
    const missions = page('squad', getState()).sections.find(s => s.heading === 'Missions')!;
    expect(missions.bullets!.join(' ')).toMatch(/Season ▸ Events/);
    expect(missions.bullets!.join(' ')).toMatch(/best nine/);
    expect(missions.bullets!.join(' ')).toMatch(/Open the New Roundabout: 1 week, free, back with \$3,000/);
    expect(missions.bullets!.join(' ')).toMatch(/Two Weeks on the Bush Bus: 2 weeks for 16 Electrolytes, needs a Scout Office/);
    expect(JSON.stringify(page('grounds', getState()).sections)).toMatch(/sends the scouts \(4 \/ 6 \/ 8 new faces by level\); lets the Bush Bus turn up/);
    expect(JSON.stringify(page('squad', { ...getState(), cardWeek: newCardWeek(5) }).sections)).not.toMatch(/Missions/);
  });

  it('the reasons a player can’t go read as the spec has them', () => {
    expect(missionBlockText({ reason: 'not-first-grade' })).toBe('They asked for a first-grader, not the bloke who carries the cones.');
  });
});

describe('The Long Lunch (#1002)', () => {
  const snagsIn = (n: StubNode): string | undefined => n.querySelector('[data-currency="snags"]')?.querySelector('.nrl-num')?.textContent;

  /** The week-6 career with a Sponsor Board, Bolts & All unlocked and three steps in, its lunch on offer, and `snags`. */
  function installLunch(snags = 90): void {
    install({ offers: [], extra: s => {
      const now = count(s);
      return {
        facilities: [...s.facilities, { id: 'lunch-board', defId: 'sponsorBoard', level: 1, x: 0, y: 14 }],
        clubLoop: { ...s.clubLoop, snags,
          supporters: { ...s.clubLoop.supporters, reached: ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] },
          sponsors: { ...s.clubLoop.sponsors, steps: { boltsAndAll: 3 } },
          missions: { ...s.clubLoop.missions, offers: [{ missionId: 'longLunch', offeredAt: now, lapsesAfter: now + 2, why: 'lunch:boltsAndAll' }],
            lastOffered: { longLunch: { season: s.season, elapsedIntervals: now } } } },
      };
    } });
  }

  it('the offer names the sponsor, your best player, the Snags and the steps; only the star can be picked', () => {
    installLunch();
    open();
    const card = offerCard('longLunch');
    expect(card.words()).toContain('The Long Lunch');
    expect(q('[data-mission-offer-line]')!.words()).toContain('Bolts & All Hardware has booked a table');
    expect(card.querySelector('[data-term-who]')!.words()).toMatch(/Your best player/);
    expect(snagsIn(card.querySelector('[data-term-price]')!)).toBe('40');
    expect(card.querySelector('[data-term-back]')!.words()).toContain('2 steps with Bolts & All Hardware (3 of 5 → 5 of 5 · signs)');
    send('longLunch');
    const rows = q('[data-mission-pick]')!.querySelectorAll('[data-mission-player]');
    const star = bestPlayerId(getState().squad)!;
    expect(rows.filter(r => !r.getAttribute('data-mission-block')).map(r => r.getAttribute('data-mission-player'))).toEqual([star]);
    expect(rows.some(r => r.getAttribute('data-mission-block') === 'not-best')).toBe(true);
    expect(q('[data-mission-pick]')!.words()).toContain('They asked for your best player, and nobody else.');
  });

  it('the confirm counts Snags, and sending him takes them; CALL HOME says the Snags stay spent', () => {
    installLunch();
    open();
    const star = getState().squad.find(p => p.id === bestPlayerId(getState().squad))!;
    send('longLunch');
    pick(star.id);
    const d = confirm()!;
    expect(snagsIn(d.querySelector('[data-confirm-price]')!)).toBe('40');
    expect(snagsIn(d.querySelector('[data-confirm-left]')!)).toBe('50');
    expect(d.querySelector('[data-confirm-reward]')!.words()).toContain('2 steps with Bolts & All Hardware');
    d.querySelector('[data-mission-confirm]')!.click();
    expect(getState().clubLoop.snags).toBe(50);
    expect(getState().clubLoop.missions.out).toMatchObject({ missionId: 'longLunch', playerId: star.id });
    expect(getState().clubLoop.sponsors.lunched).toEqual(['boltsAndAll']);
    expect(tripLine(clubReservations(getState()).find(r => r.playerId === star.id)!)).toBe('The Long Lunch · back Week 7');
    q('[data-mission-call-home]')!.click();
    const call = q('[data-mission-call-dialog]')!;
    expect(snagsIn(call.querySelector('[data-call-snags]')!)).toBe('40');
    expect(call.querySelector('[data-call-snags]')!.words()).toContain('paid, not refunded');
    expect(call.querySelector('[data-call-smarts]')).toBeNull();
  });

  it('too few Snags blocks the offer in Snags, and with none open it sits under Could turn up with its Sponsor Board', () => {
    installLunch(39);
    open();
    expect(offerCard('longLunch').querySelector('[data-mission-why]')!.words()).toContain('Need 1 more Snags.');
    closeScreen();
    install({ offers: [] });
    const more = missionsView(getState()).more.find(m => m.missionId === 'longLunch')!;
    expect(more).toMatchObject({ name: 'The Long Lunch', needs: 'Needs a Sponsor Board.', missing: true });
    expect(more.how).toContain("From Week 5, Crackin' Backs Physio, Studs & Duds Sports, Bolts & All Hardware, Big Reg's Worm Farm can each ask once.");
    expect(more.how).toContain('at least half full with 2 or more steps to go and keep a sign space free');
    expect(more.terms).toContain('Your best player, 1 week away');
  });

  it('the Guide’s Missions section says what it is and what it costs', () => {
    install();
    const missions = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'squad')!, getState()).sections.find(s => s.heading === 'Missions')!;
    const text = missions.bullets!.join(' ');
    expect(text).toMatch(/The Long Lunch: once a sponsor with a longer bar \(Crackin’ Backs Physio, Studs & Duds Sports, Bolts & All Hardware, Big Reg’s Worm Farm\) is half won over/);
    expect(text).toMatch(/Your best fit player goes for 1 week, for the Snags of one sit-down with that sponsor, and its bar moves 2 steps/);
    expect(text).toMatch(/no sooner than 4 weeks after the last lunch offer/);
  });
});

describe('Show and Tell (#1001)', () => {
  const snagsIn = (n: StubNode): string | undefined => n.querySelector('[data-currency="snags"]')?.querySelector('.nrl-num')?.textContent;

  /** The week-6 career with a Canteen, Show and Tell on offer, and `snags`. */
  function installTell(snags = 90, offers: MissionId[] = []): void {
    install({ offers, extra: s => {
      const now = count(s);
      return {
        facilities: [...s.facilities.filter(f => f.defId !== 'canteen'), { id: 'tell-canteen', defId: 'canteen', level: 1, x: 0, y: 14 }],
        clubLoop: { ...s.clubLoop, snags,
          missions: { ...s.clubLoop.missions, offers: [...s.clubLoop.missions.offers,
            { missionId: 'showAndTell', offeredAt: now, lapsesAfter: now + 2, why: 'afterOutreach' }],
            lastOffered: { ...s.clubLoop.missions.lastOffered, showAndTell: { season: s.season, elapsedIntervals: now } } } },
      };
    } });
  }

  it('News opens the exact Show and Tell offer and removes the action when it lapses', () => {
    installTell(90, ['roundabout']);
    const inbox = new NewsInbox();
    initNewsInbox(inbox);
    const s = getState();
    const [roundabout, tell] = s.clubLoop.missions.offers;
    for (const notice of missionOfferNotices(s, { posted: [tell!], lapsed: [roundabout!] })) bus.emit('ui:notify', notice);
    openInboxScreen(inbox);
    const action = '[aria-label="Open mission: Show and Tell"]';
    expect(q('.nrl-news')!.querySelectorAll('.nrl-btn').filter(b => b.textContent === 'Open mission')).toHaveLength(1);
    expect(q(action)!.closest('.nrl-news-item')!.words()).toContain('Take it by Week 8');
    q(action)!.click();
    expect(q('[data-mission-offer]')).toBe(offerCard('showAndTell'));
    expect(q('[data-term-by]')!.words()).toContain('Week 8');
    q('[data-back]')!.click();
    expect(q(action)).not.toBeNull();

    setState({ week: 9, competitions: { ...s.competitions!, calendar: { ...s.competitions!.calendar!, elapsedIntervals: tell!.lapsesAfter + 1 } } });
    expect(q(action)).toBeNull();
    const later = { ...tell!, offeredAt: count(), lapsesAfter: count() + 2 };
    setState({ clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, offers: [later] } } });
    expect(q(action)).toBeNull();
  });

  it('the offer names the school, one of your best nine, 45 Snags and the supporters', () => {
    installTell();
    open();
    const card = offerCard('showAndTell');
    expect(card.words()).toContain('Show and Tell');
    expect(q('[data-mission-offer-line]')!.words()).toContain('The local primary wants a first-grader for Show and Tell.');
    expect(card.querySelector('[data-term-who]')!.words()).toMatch(/One of your best nine/);
    expect(snagsIn(card.querySelector('[data-term-price]')!)).toBe('45');
    expect(snagsIn(card.querySelector('[data-term-bank]')!)).toBe('90');
    expect(card.querySelector('[data-term-back]')!.words()).toContain('+90 supporters (1,200 → 1,290)');
    send('showAndTell');
    expect(q('[data-mission-pick]')!.words()).toContain('Only your best nine will do.');
  });

  it('shows a 26-Snag bank and 19-Snag shortfall on the school visit offer', () => {
    installTell(26);
    open();
    const card = offerCard('showAndTell');
    expect(snagsIn(card.querySelector('[data-term-price]')!)).toBe('45');
    expect(snagsIn(card.querySelector('[data-term-bank]')!)).toBe('26');
    expect(card.querySelector('[data-mission-why]')!.textContent).toBe('Need 19 more Snags.');
    expect(select('showAndTell').disabled).toBe(true);
  });

  it('the confirm counts Snags and supporters; sending him takes 45 Snags; CALL HOME says they stay spent', () => {
    installTell();
    open();
    const goer = ace();
    send('showAndTell');
    pick(goer.id);
    const d = confirm()!;
    expect(snagsIn(d.querySelector('[data-confirm-price]')!)).toBe('45');
    expect(snagsIn(d.querySelector('[data-confirm-left]')!)).toBe('45');
    expect(d.querySelector('[data-confirm-reward]')!.words()).toMatch(/\+90 supporters/);
    d.querySelector('[data-mission-confirm]')!.click();
    expect(getState().clubLoop.snags).toBe(45);
    expect(getState().clubLoop.missions.out).toMatchObject({ missionId: 'showAndTell', playerId: goer.id });
    q('[data-mission-call-home]')!.click();
    const call = q('[data-mission-call-dialog]')!;
    expect(snagsIn(call.querySelector('[data-call-snags]')!)).toBe('45');
    expect(call.querySelector('[data-call-snags]')!.words()).toContain('paid, not refunded');
    expect(call.querySelector('[data-call-snags]')!.words()).not.toContain('lunch');
  });

  it('only the receipt that earned Nan’s Scarf opens its wearer picker, including after loading a save', () => {
    install({ offers: [], extra: s => {
      const now = count(s);
      const player = ace(s);
      const earned: MissionReceipt = { missionId: 'showAndTell', playerId: player.id, playerName: player.name,
        season: s.season, leftAt: now - 1, backAt: now, calledHome: false, reward: { kind: 'supporters', amount: 90 } };
      const log: MissionReceipt[] = [
        { ...earned, leftAt: now - 4, backAt: now - 3 },
        { ...earned, leftAt: now - 2, backAt: now - 2, calledHome: true, reward: null },
        earned,
      ];
      const { state } = grantGear(s, 'nansScarf', 'showAndTell');
      return { clubLoop: { ...state.clubLoop, missions: { ...state.clubLoop.missions, log } } };
    } });
    open();
    const [earned, calledHome, older] = body().querySelectorAll('[data-mission-receipt]');
    expect(earned!.textContent).toContain("and Nan's Scarf");
    expect(earned!.querySelector('[data-gear-icon="nansScarf"]')?.attrs['aria-hidden']).toBe('true');
    expect(calledHome!.querySelector('[data-gear-icon]')).toBeNull();
    expect(older!.querySelector('[data-gear-icon]')).toBeNull();
    expect(calledHome!.querySelector('.nrl-btn')).toBeNull();
    expect(older!.querySelector('.nrl-btn')).toBeNull();
    const action = earned!.querySelector('.nrl-btn')!;
    expect(action.textContent).toBe('View gear');
    action.click();

    const bag = q('[data-kit-bag]')!;
    expect(bag.querySelector('[data-kit-item="nansScarf"]')!.getAttribute('aria-pressed')).toBe('true');
    const player = ace();
    bag.querySelector(`[data-kit-player="${player.id}"]`)!.click();
    const dialog = q('.nrl-kit-dialog')!;
    expect(dialog.getAttribute('aria-label')).toBe(`Give ${player.name} Nan's Scarf?`);
    dialog.querySelector('.nrl-btn-primary')!.click();
    reload();
    expect(getState().clubLoop.gear.worn.nansScarf?.playerId).toBe(player.id);

    const back = bag.querySelector('[data-back]')!;
    expect(back.textContent).toBe('◂ Missions');
    back.click();
    expect(screen()).not.toBeNull();
  });

  it('labels the gear button on the player’s Stats tab', () => {
    installTell();
    const player = ace();
    openPlayerPage(player, { kind: 'squad' });
    const change = q('[data-player-gear]')!.querySelector('.nrl-btn')!;
    expect(change.textContent).toBe('Change gear');
    change.click();
    expect(q('[data-kit-bag]')!.querySelector('[data-back]')!.textContent).toBe('◂ Player');
  });

  it('the Guide’s Missions section says what it is, what it costs and what turns it up', () => {
    install();
    const missions = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'squad')!, getState()).sections.find(s => s.heading === 'Missions')!;
    const text = missions.bullets!.join(' ');
    expect(text).toMatch(/Show and Tell: the week after an outreach day, the local primary asks for a first-grader/);
    expect(text).toMatch(/goes for 1 week for 45 Snags and brings back 90 supporters, with any milestone they reach\. It needs a Canteen\./);
  });
});
