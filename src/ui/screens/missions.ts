// src/ui/screens/missions.ts — the Missions screen (#999, docs/specs/club-loop-stage-3a.md:
// On screen). Its sections sit under the event list on SEASON ▸ Events (#1377, the
// `events` mode below); on its own, keyed 'missions', it is a shortcut's. Select an offer to see its
// terms and send someone from the bar. The other column keeps who is away and when
// he is back, Call home, the camp and contests, future offers and recent receipts.
// Sending one is offer → player → the ask (the Bush Bus only) →
// confirm. Nothing on this screen works a number out: the confirm shows the preview
// captureMissionPreview took and hands it to confirmMission, and CALL HOME does the same
// with captureCallHomePreview and confirmCallHome. Cancel at any step spends nothing.
// Only in League careers with Card Week off (clubLoopOn).

import { advanceInProgress } from '../../core/advance';
import { leagueIntervalStart } from '../../core/time';
import { bus } from '../../core/events';
import { getState, stateInstallation, type GameState, type MissionOut, type MissionReceipt, type Player } from '../../core/state';
import { CHALLENGE_EDITIONS, type ChallengeEditionId } from '../../data/individualChallengeRules';
import { MISSION_FIRST_WEEK, MISSION_IDS, MISSION_OFFER_RULES, missionCost, MISSIONS, type MissionDef, type MissionId } from '../../data/missions';
import { CLUB_CURRENCIES, CURRENCY_LABEL, FACILITY_CATALOG, type ClubCurrency } from '../../data/facility';
import { LUNCH_SPONSOR_IDS, SPONSORS } from '../../data/sponsors';
import { gearDef, type GearId } from '../../data/gear';
import { playerStars, starsForOverall, type PositionGroup } from '../../data/player';
import { clubLoopOn } from '../../systems/clubLoop';
import { eventOpportunities, type EventOpportunity } from '../../systems/eventOpportunities';
import {
  captureCallHomePreview, captureMissionPreview, confirmCallHome, confirmMission, missionHeldProblem,
} from '../../systems/missionCommit';
import { missionOfferLine, offerLastWeek, openMissionOffers } from '../../systems/missionOffers';
import {
  bushBusMaxAge, lunchOfferFor, MISSION_ASKS, missionBlockText, missionCandidates, missionGearBrought, missionGearOnOffer, missionOptionBlock,
  missionPrice, supporterGain,
  type CallHomePreview, type MissionPlayerBlock, type MissionPreview,
} from '../../systems/missions';
import { sponsorStepsPreview } from '../../systems/sponsors';
import { fmtSupporters } from '../../systems/supporters';
import { clubReservations } from '../../systems/playerAvailability';
import { fmtMoney } from '../../utils/money';
import { cardFace, ensureCardPartStyles, priceBadge, type CardPrice } from '../cards';
import { ensureClubOfferStyles } from '../cards/clubOffers';
import { balanceRow, currencyAmount, ensureLoopStyles, gearIcon } from '../clubLoop';
import { backButton, button, closeModal, el, openModal, openScreen, screenHead } from '../dom';
import { miniMissionHistory, miniMissionPending, miniMissionRows, onMiniMissionSettled } from '../miniMission';
import { ensurePartsStyles, starsEl, starsLabel } from '../parts';
import { ensureDrillStyles } from './drills';
import { openIndividualChallenge } from './individualChallenges';
import { openKitBagScreen } from './kitBag';
import { openSkillsCamp } from './playerAssignments';
import { ensurePlayerTableStyles, posShort } from '../playerTable';

// ── What the screen shows (pure: the tests read it) ─────────────────────────

/** The groups the Bush Bus can be asked for, as the ask step and the confirm name them. */
export const ASK_LABEL: Readonly<Record<PositionGroup, string>> = { forwards: 'Forwards', halves: 'Halves', hooker: 'Hooker', 'outside-backs': 'Outside backs' };
const ASK_ONE: Readonly<Record<PositionGroup, string>> = { forwards: 'A forward', halves: 'A half', hooker: 'A hooker', 'outside-backs': 'An outside back' };

const weeksText = (n: number): string => `${n} week${n === 1 ? '' : 's'}`;

/** Who is away on a mission now, and the week he is back for. */
export interface AwayView { missionId: MissionId; mission: string; playerId: string; playerName: string; backWeek: number }

export interface OfferView {
  missionId: MissionId;
  name: string;
  /** Mick's line, as the News line had it. */
  line: string;
  /** "One of your best nine", or for The Long Lunch "Your best player". */
  who: string;
  away: string;
  /** Electrolytes for the bus, Snags for a lunch; null when free. */
  price: { currency: ClubCurrency; amount: number } | null;
  back: string;
  /** "Week 9 · 3 weeks left", or "This week · last chance". */
  takeBy: string;
  /** Why it can't be taken now, or null. */
  why: string | null;
  lastChance: boolean;
}

export interface EventRowView { id: ChallengeEditionId | 'skills-camp'; name: string; detail: string }
const CAMP_AND_CONTEST_IDS = new Set<string>(['skills-camp', ...Object.keys(CHALLENGE_EDITIONS)]);
export interface MoreView { missionId: MissionId; name: string; how: string; terms: string; needs: string | null; missing: boolean }
interface ReceiptView { text: string; gearId: GearId | null }

export interface MissionsView {
  away: AwayView | null;
  offers: OfferView[];
  events: EventRowView[];
  more: MoreView[];
  receipts: ReceiptView[];
}

const stepsText = (n: number): string => `${n} step${n === 1 ? '' : 's'}`;

/** What a mission asks for in who goes. */
const whoText = (mission: MissionDef): string => (mission.who === 'best' ? 'Your best player' : 'One of your best nine');

/** The first currency a price is in (a mission is priced in one), or null when it is free. */
function priceOf(cost: Readonly<Record<ClubCurrency, number>>): { currency: ClubCurrency; amount: number } | null {
  const currency = CLUB_CURRENCIES.find(c => cost[c] > 0);
  return currency ? { currency, amount: cost[currency] } : null;
}

/** The Long Lunch's steps as the offer and the confirm say them: "2 steps with Bolts & All Hardware (3 of 5 → 5 of 5 · signs)". */
export function lunchText(r: Extract<MissionPreview['reward'], { kind: 'sponsorProgress' }>): string {
  return `${stepsText(r.steps)} with ${SPONSORS[r.sponsorId].name} (${r.stepsBefore} of ${r.sitDowns} → ${r.stepsAfter} of ${r.sitDowns}${r.signs ? ' · signs' : ''})`;
}

/**
 * Show and Tell's supporters as the offer and the confirm say them: "+90 supporters
 * (1,290 → 1,380 · The Hill Has Regulars, +20 Snags)", then Nan's Scarf and what it
 * does while the club doesn't own it (#1013).
 */
export function supportersText(r: Omit<Extract<MissionPreview['reward'], { kind: 'supporters' }>, 'kind'>): string {
  const reached = r.milestones.length ? ` · ${r.milestones.map(m => m.name).join(', ')}, +${r.gift} Snags` : '';
  const gear = r.gear ? ` and ${gearDef(r.gear).name}. ${gearDef(r.gear).effect}` : '';
  return `+${fmtSupporters(r.amount)} supporters (${fmtSupporters(r.supportersBefore)} → ${fmtSupporters(r.supportersAfter)}${reached})${gear}`;
}

/** Kev's Specialist Session's boots as the offer and the confirm say them: the item, what it lends and what that opens. */
export function gearBroughtText(gearId: GearId): string {
  const item = gearDef(gearId);
  return `${item.name}. ${item.effect}`;
}

/** What a mission brings back, before anyone is picked. */
function backText(mission: MissionDef, state: GameState): string {
  if (mission.reward.kind === 'cash') return fmtMoney(mission.reward.amount);
  // Show and Tell (#1001): the supporters it would add as the club stands, milestones included, and the scarf while it's on offer.
  if (mission.reward.kind === 'supporters')
    return supportersText({ ...supporterGain(state, mission.reward.amount), gear: missionGearOnOffer(state, mission.id) });
  if (mission.reward.kind === 'gear') return gearBroughtText(mission.reward.gearId);
  if (mission.reward.kind === 'sponsorProgress') {
    // The steps the open offer would add as the club stands, by the sit-down's own rule; with no offer, the catalogue's.
    const sponsorId = lunchOfferFor(state);
    if (!sponsorId) return `${stepsText(mission.reward.steps)} with the sponsor that asks`;
    const bar = sponsorStepsPreview(state, sponsorId, mission.reward.steps);
    return lunchText({ kind: 'sponsorProgress', sponsorId, steps: bar.stepsAfter - bar.stepsBefore, ...bar });
  }
  const young = bushBusMaxAge(state);
  return `A recruit in the position you pick${young === null ? '' : `, ${young} or under`}`;
}

/** The mission out now, from the one list of who is away. */
export function awayView(state: GameState): AwayView | null {
  const out = clubLoopOn(state) ? state.clubLoop.missions.out : null;
  if (!out || out.season !== state.season) return null;
  const trip = clubReservations(state).find(r => r.playerId === out.playerId && r.title === MISSIONS[out.missionId].name);
  return { missionId: out.missionId, mission: MISSIONS[out.missionId].name, playerId: out.playerId, playerName: out.playerName,
    backWeek: (trip?.lastWeek ?? state.week + out.weeksToGo - 1) + 1 };
}

/** The calendar count the career is on, to put a receipt's counts into weeks. */
const calendarCount = (state: GameState): number => state.competitions?.calendar?.elapsedIntervals ?? 0;

/** One receipt as a line: "Open the New Roundabout · Jake Smith · back Week 7 with $3,000". */
export function receiptText(state: GameState, r: MissionReceipt): string {
  return receiptView(state, r).text;
}

function receiptView(state: GameState, r: MissionReceipt): ReceiptView {
  const when = r.season === state.season ? `Week ${state.week - (calendarCount(state) - r.backAt)}` : `Season ${r.season}`;
  const what = r.calledHome || !r.reward ? 'called home, came back with nothing'
    : r.reward.kind === 'cash' ? `came back with ${fmtMoney(r.reward.amount)}`
    : r.reward.kind === 'sponsorProgress' ? `moved ${SPONSORS[r.reward.sponsorId].name} ${stepsText(r.reward.steps)}`
    : r.reward.kind === 'supporters' ? `came back with +${fmtSupporters(r.reward.amount)} supporters`
    : r.reward.kind === 'gear' ? `came back with ${gearDef(r.reward.gearId).name}`
    : `came back with a recruit, ${r.reward.playerName}`;
  // The scarf is kept in the kit bag, not on the receipt (#1013); the receipt line still says it came back.
  const gearId = missionGearBrought(state, r);
  // A gear reward already names the item in `what`; only a scarf riding along on another reward is added.
  const text = `${MISSIONS[r.missionId].name} · ${r.playerName} · ${when} · ${what}${gearId && r.reward?.kind !== 'gear' ? ` and ${gearDef(gearId).name}` : ''}`;
  return { text, gearId };
}

/** How each mission turns up (MISSION_OFFER_RULES, and #996's long-injury trigger). */
const HOW: Readonly<Record<MissionId, string>> = {
  roundabout: 'Turns up now and then.',
  bushBus: 'Turns up now and then, or when someone’s out for three weeks or more.',
  longLunch: `From Week ${MISSION_FIRST_WEEK}, ${LUNCH_SPONSOR_IDS.map(id => SPONSORS[id].name).join(', ')} can each ask once. Get their bar at least half full with 2 or more steps to go and keep a sign space free. There are at least ${MISSION_OFFER_RULES.longLunch.gapWeeks} weeks between lunch offers.`,
  showAndTell: `Can turn up the week after an outreach day, from Week ${MISSION_FIRST_WEEK}.`,
  kevSession: `Turns up now and then from Week ${MISSION_FIRST_WEEK}, until the club has the boots it hands out.`,
};

/** The last few receipts shown. */
export const RECEIPTS_SHOWN = 5;

/** Everything the screen lists, as it stands on `state`. */
export function missionsView(state: GameState): MissionsView {
  return buildMissionsView(state, missionHeldProblem(state)?.message);
}

function buildMissionsView(state: GameState, held: string | undefined, includeEvents = true): MissionsView {
  const offers = openMissionOffers(state).map((offer): OfferView => {
    const mission = MISSIONS[offer.missionId];
    const block = missionOptionBlock(state, mission.id);
    const last = offerLastWeek(state, offer);
    const left = last - state.week + 1;
    return {
      missionId: mission.id, name: mission.name, line: missionOfferLine(offer), who: whoText(mission),
      away: weeksText(mission.weeks), price: priceOf(missionPrice(state, mission.id)), back: backText(mission, state),
      takeBy: `Week ${last} · ${left === 1 ? 'last chance' : `${weeksText(left)} left`}`,
      why: block ? missionBlockText(block) : held ?? null, lastChance: left === 1,
    };
  });
  const m = state.clubLoop.missions;
  const busy = new Set<MissionId>([...m.offers.map(o => o.missionId), ...(m.out ? [m.out.missionId] : [])]);
  const more = MISSION_IDS.filter(id => !busy.has(id)).map((id): MoreView => {
    const mission = MISSIONS[id];
    const price = priceOf(missionCost(id));
    // A lunch costs what one sit-down with its sponsor does, so the catalogue has no one price for it.
    const terms = mission.reward.kind === 'sponsorProgress'
      ? `Your best player, ${weeksText(mission.weeks)} away · the Snags of one sit-down · ${stepsText(mission.reward.steps)} of that sponsor’s bar`
      : `${weeksText(mission.weeks)} away · ${price ? `${price.amount} ${CURRENCY_LABEL[price.currency]}` : 'free'} · ${mission.reward.kind === 'cash' ? fmtMoney(mission.reward.amount)
        : mission.reward.kind === 'supporters' ? `+${fmtSupporters(mission.reward.amount)} supporters`
          : mission.reward.kind === 'gear' ? gearDef(mission.reward.gearId).name : 'a recruit'}`;
    const missing = !!mission.building && !state.facilities.some(f => f.defId === mission.building);
    return { missionId: id, name: mission.name, how: HOW[id], terms,
      needs: mission.building ? `${missing ? 'Needs a' : 'In place:'} ${FACILITY_CATALOG[mission.building].name}.` : null,
      missing };
  });
  // SEASON ▸ Events already renders these opportunities in its own list above Missions.
  const events = includeEvents ? eventOpportunities(state)
    .filter((e): e is EventOpportunity & { id: EventRowView['id'] } => CAMP_AND_CONTEST_IDS.has(e.id))
    .map(e => ({ id: e.id, name: e.name, detail: e.detail })) : [];
  return { away: awayView(state), offers, events, more,
    receipts: m.log.slice(-RECEIPTS_SHOWN).reverse().map(r => receiptView(state, r)) };
}

/** The Bush Bus's recruit as the confirm says it: "A forward, about ★★★½, give or take · 21 or under". Never who. */
export function rewardText(preview: MissionPreview): string {
  const r = preview.reward;
  if (r.kind === 'cash') return fmtMoney(r.amount);
  if (r.kind === 'sponsorProgress') return lunchText(r);
  if (r.kind === 'supporters') return supportersText(r);
  if (r.kind === 'gear') return gearBroughtText(r.gearId);
  return `${ASK_ONE[r.group]}, about ${starsLabel(starsForOverall(r.rating.target)).toLowerCase()}, give or take${r.maxAge === null ? '' : ` · ${r.maxAge} or under`}`;
}

/** The Events list's mission rows (#999): each open offer with the weeks left, and whoever is out. */
export function missionEventRows(state: GameState): { key: string; name: string; detail: string; offerId?: MissionId }[] {
  // A raw older save read before migration has no missions part: nothing to list.
  if (!clubLoopOn(state) || !state.clubLoop?.missions) return [];
  const view = missionsView(state);
  return [
    ...(view.away ? [{ key: `away:${view.away.missionId}`, name: view.away.mission, detail: `${view.away.playerName} is away · back Week ${view.away.backWeek}` }] : []),
    ...view.offers.map(o => ({ key: `offer:${o.missionId}`, name: o.name, detail: `On offer · take it by ${o.takeBy}${o.why ? ` · ${o.why}` : ''}`, offerId: o.missionId })),
  ];
}

// ── The screen ──────────────────────────────────────────────────────────────

const MISSION_ICONS: Readonly<Record<MissionId, string>> = {
  roundabout: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 3v5M12 16v5M3 12h5M16 12h5',
  bushBus: 'M4 6h16v10H4zM4 11h16M7 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M14 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  longLunch: 'M5 11h14l-1 9H6zM8 11V8M12 11V6M16 11V8',
  showAndTell: 'M4 9h16v11H4zM8 9V6h8v3M12 13v3',
  kevSession: 'M5 5h5v8l7 2v4H5zM5 15h12',
};

function offerPrice(offer: OfferView): CardPrice {
  return offer.price ? { kind: 'currency', ...offer.price } : { kind: 'free' };
}

/**
 * SEASON ▸ Events (#1377) opens the club loop's Missions with the event list on top: its own
 * key and segments, the list (`top`) first in the offers' column, and no Camp and contests
 * section, which the list already is.
 */
export interface MissionsEventsMode {
  key: string;
  label: string;
  lead: () => Node[];
  top: (state: GameState) => Node[];
}

function watchMissionsScreen(screen: HTMLElement, render: () => void): () => void {
  let frame: number | null = null;
  const cancel = (): void => {
    if (frame === null) return;
    cancelAnimationFrame(frame);
    frame = null;
  };
  const refresh = (): void => {
    if (!screen.isConnected) return;
    // Coalesce intermediate changes only. A normal Play Week publishes the settled
    // fixtures before the interval closes. Paint that result (or a Stop) immediately.
    if ((leagueIntervalStart() || advanceInProgress()) && typeof requestAnimationFrame === 'function') {
      frame ??= requestAnimationFrame(() => {
        frame = null;
        if (screen.isConnected) render();
      });
      return;
    }
    cancel();
    render();
  };
  const offs = [bus.on('state:changed', refresh), onMiniMissionSettled(refresh),
    // The interval (and therefore the hold on sending) clears after week:advanced.
    bus.on('week:advanced', () => queueMicrotask(refresh))];
  return () => { cancel(); offs.forEach(off => off()); };
}

/** Card Week gets a mini mission list only when there's a task or history. */
export function openMissionsScreen(back?: () => void, from?: { label: string; offer: MissionId }, events?: MissionsEventsMode): HTMLElement | null {
  const origin = { label: events?.label ?? 'Missions', back: () => openMissionsScreen(back, from, events) };
  if (!clubLoopOn(getState())) {
    const s = getState();
    if (!s.cardWeek || !s.miniMissions?.active && !s.miniMissions?.results.length) return null;
    ensurePlayerTableStyles();
    const lead = back ? [backButton(from?.label ?? 'Back', back)] : [];
    const rows = el('div', { class:'nrl-screen-body' });
    const screen = el('div', { class:'nrl-screen', attrs:{ 'data-missions-screen':'' } }, screenHead('Missions', { lead }), rows);
    let lastPaint: { state: GameState; installation: number; pending: boolean } | undefined;
    const render = (): void => {
      const state = getState();
      const installation = stateInstallation();
      const pending = miniMissionPending();
      if (lastPaint?.state === state && lastPaint.installation === installation && lastPaint.pending === pending) return;
      rows.replaceChildren(...miniMissionRows(state, origin), ...miniMissionHistory(state, origin));
      lastPaint = { state, installation, pending };
    };
    openScreen(screen, watchMissionsScreen(screen, render), 'missions');
    render();
    return screen;
  }
  ensurePlayerTableStyles();
  ensureLoopStyles();
  ensureCardPartStyles();
  ensureClubOfferStyles();
  ensurePartsStyles();
  ensureDrillStyles(); // the confirm is the Drills dialog
  ensureMissionStyles();

  let message = '';
  let picked = from?.offer;
  let lastPaint: { state: GameState; installation: number; held: string | undefined; pending: boolean } | undefined;
  let selectedOffer: OfferView | undefined;
  const sub = el('div', { class: 'nrl-screen-sub nrl-drills-bank' });
  const status = el('p', { class: 'nrl-drills-status nrl-missions-status', attrs: { role: 'status', 'data-missions-status': '' } });
  const left = el('div', { class: 'nrl-missions-col' });
  const right = el('div', { class: 'nrl-missions-col' });
  const offerLine = el('p', { class: 'nrl-missions-line nrl-missions-offer-line', attrs: { 'data-mission-offer-line': '' } });
  const cards = el('div', { class: 'nrl-club-offers-grid' });
  const summary = el('div', { class: 'nrl-drills-summary' });
  const send = button('Send someone', () => {
    if (!send.isConnected) return;
    const s = getState();
    const shown = lastPaint?.state;
    const previous = shown?.clubLoop.missions.offers.find(o => o.missionId === picked);
    const offer = openMissionOffers(s).find(o => o.missionId === picked);
    if (shown?.season === s.season && lastPaint?.installation === stateInstallation() && previous && offer
      && previous.offeredAt === offer.offeredAt && previous.why === offer.why
      && !missionOptionBlock(s, offer.missionId) && !missionHeldProblem(s)) pickPlayer(offer.missionId);
    else render();
  }, { class: 'nrl-btn-primary' });
  const bar = el('div', { class: 'nrl-club-offers-bar' },
    el('div', { class: 'nrl-club-offers-details' }, summary, status), send);

  const section = (title: string, attr: string, ...rows: Node[]): HTMLElement =>
    el('section', { class: 'nrl-missions-section', attrs: { [attr]: '' } }, el('h3', { class: 'nrl-missions-h', text: title }), ...rows);
  const empty = (text: string): HTMLElement => el('p', { class: 'nrl-missions-empty', text });

  function renderSelection(offer: OfferView | undefined): void {
    selectedOffer = offer;
    for (const card of cards.querySelectorAll<HTMLElement>('[data-mission-offer]')) {
      const on = card.getAttribute('data-mission-offer') === picked;
      card.setAttribute('aria-pressed', String(on));
      card.toggleAttribute('data-selected', on);
    }
    bar.hidden = !offer && !message;
    offerLine.hidden = !offer;
    offerLine.textContent = offer?.line ?? '';
    send.disabled = !offer || !!offer.why;
    if (offer) send.setAttribute('data-mission-send', offer.missionId);
    else send.removeAttribute('data-mission-send');
    summary.replaceChildren(...(offer ? [
      el('strong', { text: offer.name }),
      el('span', { class: 'nrl-drills-sumline', text: `Away ${offer.away} · ${offer.who}` }),
      priceBadge(offerPrice(offer), 'long'),
    ] : []));
    status.textContent = message || offer?.why || '';
    status.classList.toggle('nrl-drills-warn', !!status.textContent);
  }

  function offerCard(o: OfferView, s: GameState): HTMLElement {
    const building = MISSIONS[o.missionId].building;
    const needs = building && (s.facilities.some(f => f.defId === building)
      ? `In place: ${FACILITY_CATALOG[building].name}`
      : `Needs a ${FACILITY_CATALOG[building].name}`);
    const deadline = o.lastChance ? 'This week · last chance' : o.takeBy;
    const inBank = o.price?.currency === 'snags';
    const card = cardFace({
      family: 'Club', type: 'Mission', title: o.name, iconPath: MISSION_ICONS[o.missionId],
      artTag: `Away ${o.away}`,
      ...(inBank ? { facts: [[{ kind: 'currency', currency: 'snags', amount: s.clubLoop.snags, suffix: ' in bank' }]] } : {}),
      effect: `Brings back: ${o.back}`, hint: deadline, promise: o.who, price: offerPrice(o),
      ...(o.why ? { availability: { kind: 'refused', reason: o.why } } : {}),
      description: [`Away ${o.away}`, o.who, `Brings back: ${o.back}`, deadline, needs, o.line].filter(Boolean).join('. '),
    }, {
      selected: picked === o.missionId,
      onSelect: () => {
        if (!card.isConnected) return;
        picked = o.missionId;
        message = '';
        renderSelection(o);
      },
    });
    card.setAttribute('data-mission-offer', o.missionId);
    const gear = missionGearOnOffer(s, o.missionId);
    if (gear) card.querySelector('.nrl-cardpart-effect')?.prepend(gearIcon(gear));
    const body = card.querySelector('.nrl-cardpart-body')!;
    if (needs) body.append(el('span', { class: 'nrl-cardpart-hint', text: needs }));
    const terms = {
      tag: 'data-term-away', promise: 'data-term-who', prices: 'data-term-price',
      facts: 'data-term-bank', effect: 'data-term-back', hint: 'data-term-by', reason: 'data-mission-why',
    };
    for (const [part, attr] of Object.entries(terms)) card.querySelector(`.nrl-cardpart-${part}`)?.setAttribute(attr, '');
    return card;
  }

  function awayCard(a: AwayView, trip: MissionOut): HTMLElement {
    const call = button('Call home', () => {
      if (!call.isConnected) return;
      const current = getState().clubLoop.missions.out;
      if (lastPaint?.installation === stateInstallation() && current?.season === trip.season
        && current.leftAt === trip.leftAt && current.playerId === trip.playerId
        && current.missionId === trip.missionId) callHome();
      else render();
    }, { class: 'nrl-btn-outline nrl-missions-call' });
    call.setAttribute('data-mission-call-home', '');
    return el('article', { class: 'nrl-missions-card', attrs: { 'data-mission-away': a.playerId } },
      el('div', { class: 'nrl-missions-top' }, el('span', { class: 'nrl-missions-name', text: a.playerName }), call),
      el('p', { class: 'nrl-missions-line', text: a.mission }),
      el('p', { class: 'nrl-missions-line', text: `Back for Week ${a.backWeek}`, attrs: { 'data-mission-back': '' } }));
  }

  function eventRow(e: EventRowView): HTMLElement {
    const open = button('Open', () => {
      const opener = (): HTMLElement | null => document.querySelector<HTMLElement>(`[data-missions-event="${e.id}"]`)?.querySelector<HTMLElement>('.nrl-btn') ?? null;
      if (e.id === 'skills-camp') openSkillsCamp(opener);
      else openIndividualChallenge(e.id, opener);
    }, { class: 'nrl-btn-outline' });
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-label', `Open ${e.name}`);
    return el('div', { class: 'nrl-missions-row', attrs: { 'data-missions-event': e.id } },
      el('span', { class: 'nrl-missions-who' }, el('span', { class: 'nrl-missions-name', text: e.name }), el('span', { class: 'nrl-missions-line', text: e.detail })),
      open);
  }

  function receiptRow({ text, gearId }: ReceiptView): HTMLElement {
    return el('div', { class: 'nrl-missions-receipt', attrs: { 'data-mission-receipt': '' } },
      el('span', {}, ...(gearId ? [gearIcon(gearId)] : []), text),
      ...(gearId ? [button('View gear', () => {
        openKitBagScreen({ gearId, backLabel: origin.label, back: origin.back });
      }, { class: 'nrl-btn-outline' })] : []));
  }

  function render(): void {
    if (!screen.isConnected) return;
    const s = getState();
    if (!clubLoopOn(s)) return;
    const installation = stateInstallation();
    const held = s.clubLoop.missions.offers.length ? missionHeldProblem(s)?.message : undefined;
    const pending = !!(s.miniMissions?.active || s.miniMissions?.results.length) && miniMissionPending();
    if (lastPaint?.state === s && lastPaint.installation === installation && lastPaint.held === held && lastPaint.pending === pending) {
      if (status.textContent !== (message || selectedOffer?.why || '')) renderSelection(selectedOffer);
      return;
    }
    const view = buildMissionsView(s, held, !events);
    sub.replaceChildren(el('span', { class: 'nrl-drills-bank-label', text: 'Bank ' }), balanceRow(s.clubLoop));
    const linked = view.offers.find(o => o.missionId === from?.offer);
    const offers = linked ? [linked, ...view.offers.filter(o => o !== linked)] : view.offers;
    const focused = document.activeElement?.getAttribute('data-mission-offer');
    const selected = offers.find(o => o.missionId === picked) ?? offers[0];
    picked = selected?.missionId;
    cards.replaceChildren(...offers.map(o => offerCard(o, s)));
    // A mission on the go first, as it was atop the Events list (#1377), then the events.
    left.replaceChildren(...miniMissionRows(s, origin), ...(events ? events.top(s) : []), ...miniMissionHistory(s, origin), offers.length
      ? el('section', { class: 'nrl-missions-section', attrs: { 'data-missions-offers': '', 'aria-label': 'On offer' } }, cards)
      : section('On offer', 'data-missions-offers', empty('No jobs on. They turn up when they turn up; you can’t go looking.')));
    right.replaceChildren(
      section('Away now', 'data-missions-away', view.away && s.clubLoop.missions.out ? awayCard(view.away, s.clubLoop.missions.out)
        : empty('Nobody’s away. The whole squad’s home eating the oranges.')),
      offerLine,
      ...(events ? [] : [section('Camp and contests', 'data-missions-events', ...(view.events.length ? view.events.map(eventRow) : [empty('Nothing on the calendar this season.')]))]),
      section('Could turn up', 'data-missions-more', ...(view.more.length ? view.more.map(m => el('div', { class: 'nrl-missions-row nrl-missions-more', attrs: { 'data-missions-more-row': m.missionId } },
        el('span', { class: 'nrl-missions-who' }, el('span', { class: 'nrl-missions-name', text: m.name }),
          el('span', { class: 'nrl-missions-line', text: `${m.how} ${m.terms}.` }),
          ...(m.needs ? [el('span', { class: `nrl-missions-line${m.missing ? ' nrl-missions-needs' : ''}`, text: m.needs, attrs: m.missing ? { 'data-mission-needs': '' } : {} })] : [])))) : [empty('Every job’s on offer or out.')])),
      section('Receipts', 'data-missions-receipts', ...(view.receipts.length ? view.receipts.map(receiptRow)
        : [empty('Nobody’s been anywhere yet.')])));
    lastPaint = { state: s, installation, held, pending };
    renderSelection(selected);
    if (focused) cards.querySelector<HTMLElement>(`[data-mission-offer="${focused}"]`)?.focus({ preventScroll: true });
  }

  /** Close the step's dialog and say why on the screen. Nothing was spent. */
  function stop(text: string): void {
    closeModal();
    message = text;
    render();
  }

  const dialog = (label: string, attr: string, ...children: Node[]): HTMLElement =>
    el('div', { class: 'nrl-drills-dialog nrl-missions-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': label, [attr]: '' } }, ...children);
  const cancelButton = (): HTMLButtonElement => {
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    cancel.setAttribute('data-mission-cancel', '');
    return cancel;
  };

  /** Step one: who goes. Everyone in the squad, those who can go first; the rest say why not. */
  function pickPlayer(missionId: MissionId): void {
    message = '';
    const mission = MISSIONS[missionId];
    const candidates = missionCandidates(getState(), missionId);
    const free = candidates.filter(c => !c.block);
    const row = (player: Player, block: MissionPlayerBlock | null): HTMLElement => {
      const b = el('button', { class: `nrl-drills-player nrl-missions-player${block ? ' nrl-drills-blocked' : ''}`,
        attrs: { type: 'button', 'data-mission-player': player.id, ...(block ? { 'aria-disabled': 'true', 'data-mission-block': block.reason } : {}) } },
      el('span', { class: 'nrl-drills-who' }, el('span', { class: 'nrl-drills-pname', text: player.name }),
        el('span', { class: 'nrl-drills-pos' }, `${posShort(player.position)} · ${player.age} · `, starsEl(playerStars(player), { size: 10 }))),
      block ? el('span', { class: 'nrl-drills-why', text: missionBlockText(block), attrs: { 'data-mission-player-why': '' } })
        : el('span', { class: 'nrl-missions-pick', text: 'Pick ▸' }));
      b.addEventListener('click', () => {
        if (block) return;
        if (mission.reward.kind === 'recruit') pickAsk(missionId, player);
        else review(missionId, player.id, null);
      });
      return b;
    };
    openModal(dialog(`Who goes on ${mission.name}`, 'data-mission-pick',
      // The heading and its line side by side, so the list keeps three rows on a short phone at large text.
      el('div', { class: 'nrl-missions-dhead' }, el('h2', { text: 'Who goes?' }),
        el('p', { class: 'nrl-scouts-line', text: `${mission.name}: ${weeksText(mission.weeks)} away from this week. ${mission.who === 'best' ? 'They asked for your best player, and nobody else.' : 'Only your best nine will do.'}` })),
      el('div', { class: 'nrl-drills-dlist' },
        ...(free.length ? [] : [el('p', { class: 'nrl-drills-none', text: 'Nobody can go right now.' })]),
        ...[...free, ...candidates.filter(c => c.block)].map(c => row(c.player, c.block))),
      el('div', { class: 'nrl-drills-actions' }, cancelButton())), { region: true, class: 'nrl-drills-modal' });
  }

  /** Step two, the Bush Bus only: what the bus is looking for. */
  function pickAsk(missionId: MissionId, player: Player): void {
    openModal(dialog('What the bus is looking for', 'data-mission-ask',
      el('h2', { text: 'What are we after?' }),
      el('p', { class: 'nrl-scouts-line', text: `${player.name} comes home with one recruit in the position you pick. Who he is, you find out when the bus gets back.` }),
      el('div', { class: 'nrl-missions-asks' }, ...MISSION_ASKS.map(group => {
        const b = button(ASK_LABEL[group], () => review(missionId, player.id, group), { class: 'nrl-btn-outline' });
        b.setAttribute('data-mission-ask-group', group);
        return b;
      })),
      el('div', { class: 'nrl-drills-actions' }, cancelButton())), { region: true, class: 'nrl-drills-modal' });
  }

  /** Step three: the preview the rules took, then Confirm. */
  function review(missionId: MissionId, playerId: string, ask: PositionGroup | null): void {
    const captured = captureMissionPreview(missionId, playerId, ask);
    if (!captured.ok) { stop(captured.message); return; }
    openConfirm(captured.preview);
  }

  function openConfirm(preview: MissionPreview, notice = ''): void {
    const mission = MISSIONS[preview.missionId];
    const paid = priceOf(preview.cost);
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-mission-confirm-status': '' } });
    const go = button('Send him', () => {
      const result = confirmMission(preview);
      if (result.ok) {
        closeModal();
        message = '';
        render();
        bus.emit('ui:notify', { text: `${result.preview.playerName} is off: ${mission.name}. Back for Week ${result.preview.backWeek}.`, kind: 'success' });
        return;
      }
      // Something moved since the preview: nothing was spent; confirm the new one or cancel.
      if (result.reason === 'changed') { openConfirm(result.preview, result.message); return; }
      stop(result.message);
    }, { class: 'nrl-btn-primary' });
    go.setAttribute('data-mission-confirm', '');
    const line = (label: string, attr: string, ...value: (Node | string)[]): HTMLElement =>
      el('div', { class: 'nrl-missions-cline', attrs: { [attr]: '' } }, el('span', { class: 'nrl-drills-sumlabel', text: label }), el('span', { class: 'nrl-missions-cvalue' }, ...value));
    openModal(dialog(`Send ${preview.playerName}`, 'data-mission-dialog',
      el('h2', { text: `Send ${preview.playerName}?` }),
      el('div', { class: 'nrl-drills-dlist nrl-missions-clist' },
        line('Job', 'data-confirm-mission', mission.name),
        line('Misses', 'data-confirm-matches', ...(preview.matches.length
          ? preview.matches.map(m => el('span', { class: 'nrl-missions-match', text: `Week ${m.week} · ${m.label}`, attrs: { 'data-confirm-match': m.id } }))
          : ['No matches'])),
        line('Back for', 'data-confirm-back', `Week ${preview.backWeek}`),
        // The price and the Electrolytes left share a line, so a short phone at large text shows every line at once.
        // A lunch and Show and Tell are priced in Snags, so their line counts Snags.
        line('Price', 'data-confirm-price', ...(paid ? [currencyAmount(paid.currency, paid.amount)] : ['Free']),
          el('span', { class: 'nrl-missions-left', attrs: { 'data-confirm-left': '' } }, '· ', currencyAmount(paid?.currency ?? 'smarts', preview.balanceAfter[paid?.currency ?? 'smarts']), ' left')),
        line('Brings back', 'data-confirm-reward',
          ...(preview.reward.kind === 'supporters' && preview.reward.gear ? [gearIcon(preview.reward.gear)] : []),
          ...(preview.reward.kind === 'gear' ? [gearIcon(preview.reward.gearId)] : []),
          ...(preview.reward.kind === 'recruit'
          ? [`${ASK_ONE[preview.reward.group]}, about `, starsEl(starsForOverall(preview.reward.rating.target), { size: 12 }), `, give or take${preview.reward.maxAge === null ? '' : ` · ${preview.reward.maxAge} or under`}`]
          : [rewardText(preview)]))),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancelButton(), go)), { region: true, class: 'nrl-drills-modal' });
    go.focus();
  }

  /** CALL HOME: its own confirm. Back for the next match, nothing comes back, the Electrolytes stay spent. */
  function callHome(): void {
    message = '';
    const captured = captureCallHomePreview();
    if (!captured.ok) { stop(captured.message); return; }
    openCallHome(captured.preview);
  }

  function openCallHome(preview: CallHomePreview, notice = ''): void {
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-mission-confirm-status': '' } });
    const go = button('Call him home', () => {
      const result = confirmCallHome(preview);
      if (result.ok) { closeModal(); message = ''; render(); return; }
      if (result.reason === 'changed') { openCallHome(result.preview, result.message); return; }
      stop(result.message);
    }, { class: 'nrl-btn-primary' });
    go.setAttribute('data-mission-call-confirm', '');
    const line = (label: string, attr: string, ...value: (Node | string)[]): HTMLElement =>
      el('div', { class: 'nrl-missions-cline', attrs: { [attr]: '' } }, el('span', { class: 'nrl-drills-sumlabel', text: label }), el('span', { class: 'nrl-missions-cvalue' }, ...value));
    openModal(dialog(`Call ${preview.playerName} home`, 'data-mission-call-dialog',
      el('h2', { text: `Call ${preview.playerName} home?` }),
      el('p', { class: 'nrl-scouts-line', text: `He’s back for the next match and comes home with nothing. ${MISSIONS[preview.missionId].name} is off.` }),
      el('div', { class: 'nrl-drills-dlist nrl-missions-clist' },
        line('Back for', 'data-call-back', `Week ${preview.backWeek}`),
        line('Brings back', 'data-call-reward', 'Nothing'),
        preview.snagsPaid
          ? line('Snags', 'data-call-snags', currencyAmount('snags', preview.snagsPaid),
            preview.missionId === 'longLunch' ? ' paid, not refunded. That sponsor’s lunch is used up' : ' paid, not refunded')
          : line('Electrolytes', 'data-call-smarts', ...(preview.smartsPaid ? [currencyAmount('smarts', preview.smartsPaid), ' paid, not refunded'] : ['None paid']))),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancelButton(), go)), { region: true, class: 'nrl-drills-modal' });
    go.focus();
  }

  const lead = [...(back ? [backButton(from?.label ?? 'Back', back)] : []), ...(events ? events.lead() : [])];
  const screen = el('div', { class: 'nrl-screen nrl-missions nrl-club-offers', attrs: { 'data-missions-screen': '', 'data-screen-action-bar': '', ...(events ? { 'data-events-screen': '' } : {}) } },
    screenHead(events ? '' : 'Missions', { lead, sub }),
    el('div', { class: 'nrl-missions-body' }, left, right),
    bar);
  openScreen(screen, watchMissionsScreen(screen, render), events?.key ?? 'missions');
  render();
  if (from) screen.querySelector<HTMLElement>(`[data-mission-offer="${from.offer}"]`)?.focus();
  return screen;
}

const MISSIONS_STYLE_ID = 'nrl-missions-styles';
function ensureMissionStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(MISSIONS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MISSIONS_STYLE_ID;
  style.textContent = MISSIONS_CSS;
  document.head.appendChild(style);
}

/**
 * Offers and the club's mission activity scroll separately on a wide sheet.
 * Narrow sheets stack them in one scroller, with the action fixed below.
 */
export const MISSIONS_CSS = `
.nrl-missions-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 3fr) minmax(208px, 1fr); grid-template-rows: minmax(0, 1fr); gap: 8px 10px; }
.nrl-missions-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-missions-section { flex: 0 0 auto; }
@media (max-width: 600px) {
  .nrl-missions-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-auto-rows: max-content; overflow-y: auto; }
  .nrl-missions-col { overflow: visible; }
}
.nrl-missions-section { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.nrl-missions-h { margin: 0; padding: 0 4px; font-family: var(--nrl-f-num); font-size: 0.6875rem; font-weight: 400; letter-spacing: 0.1em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-missions-card, .nrl-missions-row { border-radius: 10px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); padding: 6px 10px; box-sizing: border-box; min-width: 0; }
.nrl-missions-card { display: flex; flex-direction: column; gap: 4px; }
.nrl-missions-row { display: flex; align-items: center; gap: 8px; min-height: 44px; }
.nrl-missions-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px; min-width: 0; }
.nrl-missions-who { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
.nrl-missions-name { font-family: var(--nrl-f-label); font-weight: 700; font-size: 0.875rem; letter-spacing: 0.03em; text-transform: uppercase; line-height: 1.15; overflow-wrap: anywhere; min-width: 0; }
.nrl-missions-line { margin: 0; font-size: 0.75rem; line-height: 1.3; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-missions-offer-line { font-style: italic; padding: 0 4px; }
.nrl-missions-needs { color: var(--nrl-neg); }
.nrl-missions-call, .nrl-missions-row > .nrl-btn { flex: 0 0 auto; }
.nrl-missions-empty { margin: 0; padding: 4px; font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-missions-receipt { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px 10px; font-size: 0.75rem; line-height: 1.3; color: var(--nrl-text-2); border-radius: 8px; background: var(--nrl-panel); overflow-wrap: anywhere; }
.nrl-missions-receipt > span { flex: 1 1 12rem; min-width: 0; }
.nrl-missions-receipt > .nrl-btn { min-height: 44px; }
.nrl-missions-status { margin: 0 0 4px; }
/* The steps: who goes, the ask, the confirm. */
.nrl-missions-player { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; width: 100%; }
.nrl-missions-player .nrl-drills-why { text-align: right; max-width: 60%; overflow-wrap: anywhere; }
.nrl-missions-player .nrl-drills-pos { display: inline-flex; align-items: center; gap: 0; }
.nrl-missions-pick { font-size: 0.75rem; color: var(--nrl-accent); white-space: nowrap; }
/* The four groups in one row on a phone on its side (two by two on anything narrower), so the ask fits a short screen at large text. */
.nrl-missions-asks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; flex: 0 0 auto; }
@media (max-width: 600px) { .nrl-missions-asks { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.nrl-missions-asks .nrl-btn { min-height: 44px; white-space: normal; line-height: 1.1; padding-left: 6px; padding-right: 6px; }
.nrl-missions-clist { gap: 2px; padding: 4px 10px; border-radius: 10px; background: var(--nrl-panel); }
.nrl-missions-cline { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 2px 10px; align-items: baseline; padding: 1px 0; flex: 0 0 auto; }
.nrl-missions-left { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; color: var(--nrl-text-2); }
.nrl-missions-cvalue { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; min-width: 0; overflow-wrap: anywhere; }
.nrl-missions-cline[data-confirm-matches] .nrl-missions-cvalue { flex-direction: column; align-items: flex-start; }
.nrl-missions-dialog .nrl-scouts-line { flex: 0 0 auto; }
/* Who goes: the heading and its line share a row, so three players show on a short phone at large text. */
.nrl-missions-dhead { display: flex; align-items: baseline; gap: 4px 12px; flex: 0 0 auto; min-width: 0; }
.nrl-missions-dhead > h2 { white-space: nowrap; }
.nrl-missions-dhead > .nrl-scouts-line { margin: 0; min-width: 0; flex: 1 1 auto; }
@media (max-width: 600px) { .nrl-missions-dhead { flex-wrap: wrap; } }
@media (max-height: 400px) {
  .nrl-missions-dialog[data-mission-pick] { gap: 4px; }
  .nrl-missions-dialog[data-mission-pick] .nrl-drills-dlist { gap: 2px; }
}
@media (max-height: 340px) {
  .nrl-missions .nrl-screen-head { margin-bottom: 4px; }
  .nrl-missions-card, .nrl-missions-row { padding: 4px 8px; }
}
`;
