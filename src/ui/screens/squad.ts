// src/ui/screens/squad.ts — the Squad sheet's header parts and its Cards and List views.
// The header: Squad / Recruit (the main switch), the line, Pitch / Cards / List,
// and a ⋯ for the game plan, the set plays and the training focus. The pitch view is the
// Lineup screen (lineup.ts). The list: the squad by position group with each group's four
// stats, stars, fitness and where he is in the side; sorted by position, rating, fitness or
// age. A row opens the player's page, where the deals live (#336). DOM UI kit only; no Phaser.

import { button, closeModal, el, hintScroll, openModal, openScreen, screenHead, segmented } from '../dom';
import { getState, type GameState, type Player, type PlayerStats, type Position, type TrainingFocus } from '../../core/state';
import { bus } from '../../core/events';
import { CAMP_WEEK } from '../../data/economySinks';
import { campMatchesLeft, captureCampPreview, confirmCamp } from '../../systems/campWeek';
import { save } from '../../core/save';
import { SQUAD_VIEW_KEY } from '../../core/storageKeys';
import { layoutPref } from '../layoutPref';
import { POSITION_GROUPS, overallRating, playerStars, shownStats, type PositionGroup } from '../../data/player';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { TRAINING_FOCI, focusLabel, playersWithSpendablePoints, setTrainingFocus } from '../../systems/training';
import { ensurePlayerTableStyles, fitChips, posShort, tableRow, traitChips, whoCell } from '../playerTable';
import { openRecruitScreen } from './recruit';
import { openLineupScreen, openPlanSheet, openPlaysSheet, planLabel, playsLabels } from './lineup';
import { fitnessPct, openPlayerPage, positionLabel, squadNumbers } from './player';
import { contractActionView } from '../../systems/cap';
import { contractsEndingSoon, endsInTag } from '../../systems/contracts';
import { fmtMoney } from '../../utils/money';
import { PLAYER_ID } from '../../systems/fixtures';
import { kitFromColors } from '../../art/match/kit';
import { portraitDataUrl } from '../../art/portrait';
import { ensurePartsStyles, fitnessTone, skillIcon, starsEl, statusDot } from '../parts';
import { cardFace, ensureCardPartStyles } from '../cards';
import { clubReservations } from '../../systems/playerAvailability';
import { nextReservation, reservationText, tripAttr, tripKind, tripLine, tripShort } from '../playerReservations';
import { anchoredMenu, popMenu, type PopItem } from '../anchoredMenu';
import { activeMiniMission, markMiniMission, miniMissionComparison } from '../miniMission';

// ── Squad's segments ────────────────────────────────────────────────────────

import { weeklyFatigueOf } from '../../systems/weeklyFatigue';
import { clubLoopOn } from '../../systems/clubLoop';
import { GEAR } from '../../data/gear';
import { wornGear } from '../../systems/gear';
import { balanceRow, ensureLoopStyles, gearIcon } from '../clubLoop';
import { openKitBagScreen } from './kitBag';
import { ensureDrillStyles, openDrillsScreen } from './drills';
import { openMissionsScreen } from './missions';
import { appendFatigueBar, FATIGUE_LEGEND } from '../weeklyFatigue';

export type SquadTab = 'squad' | 'lineup' | 'recruit';
/** SuperCOOKED 30: Squad and Recruit, the screen's main switch (orange). The pitch is the lineup. */
const SQUAD_TABS: readonly { id: 'squad' | 'recruit'; label: string; title: string }[] = [
  { id: 'squad', label: 'Squad', title: 'Your players: Pitch, Cards or List' },
  { id: 'recruit', label: 'Recruit', title: 'Free agents' },
];

/**
 * SQUAD / RECRUIT: the segmented control at the left of the sheets' header row. Squad
 * opens the coach's preferred view; the dock lights SQUAD for all of them.
 */
export function squadTabs(selected: SquadTab): HTMLElement {
  const on = selected === 'recruit' ? 'recruit' : 'squad';
  return segmented(SQUAD_TABS, on, (id) => (id === 'recruit' ? openRecruitScreen() : openSquadScreen()),
    { class: 'nrl-sq-tabs', label: 'Squad', main: true }).el;
}

export type SquadView = 'pitch' | 'cards' | 'list';

const squadViewPref = layoutPref<SquadView>(SQUAD_VIEW_KEY, ['pitch', 'cards', 'list'], 'cards');

/** The view switch is the only place that writes the device preference. */
export function squadViewSeg(selected: SquadView): HTMLElement {
  ensureSquadStyles();
  const labels = { pitch: 'Pitch', cards: 'Cards', list: 'List' };
  const icons = { pitch: '⊞', list: '☰' };
  const seg = segmented<SquadView>([
    { id: 'pitch', label: labels.pitch, title: 'Pitch: the side as it lines up' },
    { id: 'cards', label: labels.cards, title: 'Player cards, by position group' },
    { id: 'list', label: labels.list, title: 'List: player stats, by position group' },
  ], selected, (id) => {
    squadViewPref.write(id);
    if (id !== selected) openSquadScreen(id);
  }, { class: 'nrl-squad-view', label: 'Squad view', repeat: true });
  for (const [id, b] of seg.buttons) {
    b.setAttribute('data-squad-view', id);
    if (id === 'cards') continue;
    b.setAttribute('aria-label', labels[id]);
    b.replaceChildren(
      el('span', { class: 'nrl-squad-view-word', text: `${labels[id]} ` }),
      el('span', { text: icons[id], attrs: { 'aria-hidden': 'true' } }),
    );
  }
  if (!getState().competitions?.leagueCareer) return seg.el;
  return el('div', { class: 'nrl-camp-tools' }, campButton(), seg.el);
}

export function squadPointsButton(view: SquadView): HTMLButtonElement {
  return button('', () => openSquadRoster(view === 'pitch' ? 'cards' : view, true),
    { class: 'nrl-btn-outline nrl-squad-points-filter' });
}

export function showSquadPoints(btn: HTMLButtonElement, players: number): void {
  btn.hidden = players === 0;
  btn.textContent = `Stat points (${players})`;
  btn.setAttribute('aria-label', `Show ${players} player${players === 1 ? '' : 's'} with stat points to spend`);
}

export function squadPointBadge(points: number): HTMLElement {
  const title = `${points} stat point${points === 1 ? '' : 's'} to spend`;
  return el('span', { class: 'nrl-squad-banked', text: `+${points}`, attrs: { title, 'aria-hidden': 'true' } });
}

/**
 * The header's ⋯ (Leon, 18 Nov): the game plan, the set plays and the training focus,
 * which the drawn header has no room for. Each still opens what it did on the old screens.
 */
export function squadMoreControl(view: SquadView = 'pitch'): { button: HTMLButtonElement; dispose: () => void } {
  const mini = () => getState().miniMissions?.active || getState().miniMissions?.results.length;
  const back = (): void => openSquadScreen(view);
  const btn = button('⋯', () => (lifetime.isOpen ? lifetime.close() : open()), { class: 'nrl-squad-more nrl-btn-outline' });
  const lifetime = anchoredMenu(btn);
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', clubLoopOn(getState()) ? 'Plan, plays, drills, missions, kit bag and training'
    : mini() ? 'Plan, plays, missions and training' : 'Plan, plays and training');
  btn.setAttribute('data-squad-more', '');
  btn.title = 'Game plan, set plays and training focus';
  function open(): void {
    const plan = button(planLabel(), () => { lifetime.close(); openPlanSheet(); });
    plan.setAttribute('data-plan', '');
    plan.setAttribute('aria-haspopup', 'dialog');
    plan.setAttribute('role', 'menuitem');
    plan.title = 'Attack, defence and the bench: the coach’s plan for the match';
    const labels = playsLabels();
    const plays = button('', () => { lifetime.close(); openPlaysSheet(); });
    plays.append(el('span', { class: 'nrl-lineup-plays-full', text: labels.full }), el('span', { class: 'nrl-lineup-plays-short', text: labels.short }));
    plays.setAttribute('data-plays', '');
    plays.setAttribute('aria-haspopup', 'dialog');
    plays.setAttribute('role', 'menuitem');
    plays.title = `${labels.full}: the set plays you take into the match; your half calls them when they’re on`;
    // Training focus (N11): saved at once.
    const focusNow = (): TrainingFocus => getState().training?.focus ?? 'balanced';
    const focus = el('div', { class: 'nrl-squad-focus', attrs: { role: 'group', 'aria-label': 'Training focus' } },
      ...TRAINING_FOCI.map((f) => {
        const b = button(focusLabel(f), () => { lifetime.close(); setTrainingFocus(f); save(getState()); btn.focus(); });
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(f === focusNow()));
        b.setAttribute('data-focus', f);
        b.title = focusLine(f);
        b.classList.toggle('nrl-sort-active', f === focusNow());
        return b;
      }));
    // The club loop (#965): Drills, with the bank, in League careers with Card Week off.
    const drills = clubLoopOn(getState()) ? button('', () => { lifetime.close(); openDrillsScreen(back); }) : null;
    if (drills) {
      ensureLoopStyles();
      drills.classList.add('nrl-squad-drills');
      drills.append(el('span', { text: 'Drills' }), balanceRow(getState().clubLoop));
      drills.setAttribute('data-squad-drills', '');
      drills.setAttribute('aria-haspopup', 'dialog');
      drills.setAttribute('role', 'menuitem');
      drills.title = 'Spend Protein and Electrolytes on up to three players at a time';
    }
    // Missions (#999), beside Drills: who is away, the offers open now, the camp and the contests.
    const missions = drills || getState().cardWeek && mini() ? button('', () => { lifetime.close(); openMissionsScreen(back); }) : null;
    if (missions) {
      const offers = getState().clubLoop.missions.offers.length;
      missions.classList.add('nrl-squad-drills');
      const note = !drills ? 'Mini mission log' : offers ? `${offers} on offer` : 'Away and on offer';
      missions.append(el('span', { text: 'Missions' }), el('span', { class: 'nrl-squad-missions-note', text: note }));
      missions.setAttribute('data-squad-missions', '');
      missions.setAttribute('aria-haspopup', 'dialog');
      missions.setAttribute('role', 'menuitem');
      missions.title = drills ? 'Who’s away, the jobs on offer, the camp and the contests' : 'Mini missions and results';
    }
    const kitBag = clubLoopOn(getState()) ? button(`Kit bag ${getState().clubLoop.gear.owned.length} of ${GEAR.length}`, () => {
      lifetime.close();
      openKitBagScreen({ back });
    }) : null;
    kitBag?.setAttribute('role', 'menuitem');
    kitBag?.setAttribute('data-squad-kit-bag', '');
    const t = el('div', { class: 'nrl-pop nrl-squad-more-tray', attrs: { role: 'menu' } },
      plan, plays, ...(drills ? [drills] : []), ...(missions ? [missions] : []), ...(kitBag ? [kitBag] : []),
      el('div', { class: 'nrl-squad-more-label', text: `Training: ${focusLabel(focusNow())}`, attrs: { 'data-focus-menu': '' } }),
      focus,
      el('div', { class: 'nrl-pop-note', text: focusLine(focusNow()) }));
    lifetime.open(t);
  }
  return { button: btn, dispose: () => lifetime.dispose() };
}

function campButton(): HTMLButtonElement {
  const left = campMatchesLeft(getState());
  const label = left ? `Camp: ${left} ${left === 1 ? 'match' : 'matches'} left` : 'Camp week';
  const entry = button(label, () => {
    ensureDrillStyles();
    const result = captureCampPreview();
    const line = el('p', { class: 'nrl-drills-status', attrs: { role: 'status' } });
    const cancel = button(result.ok ? 'Cancel' : 'Close', () => { closeModal(); entry.focus(); });
    const actions = el('div', { class: 'nrl-drills-actions' }, cancel);
    if (result.ok) {
      const p = result.preview;
      line.textContent = `${p.price} Protein · ${p.proteinAfter} Protein left after camp.`;
      actions.append(button('Confirm', () => {
        const saved = confirmCamp(p);
        if (!saved.ok) { line.textContent = saved.message; return; }
        closeModal();
        const chip = campButton();
        entry.replaceWith(chip);
        chip.focus();
      }, { class: 'nrl-btn-primary' }));
    } else line.textContent = result.message;
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-label': 'Camp week' } },
      el('h2', { text: 'Camp week' }),
      el('p', { text: `Whole squad +${CAMP_WEEK.GAIN} speed, strength and stamina for your next ${CAMP_WEEK.MATCHES} matches (League or finals).` }),
      line, actions), { region: true, class: 'nrl-drills-modal' });
    cancel.focus();
  }, { class: 'nrl-btn-outline nrl-camp' });
  entry.setAttribute('aria-haspopup', 'dialog');
  return entry;
}

/** Named route from Squad: choose the weekly emphasis or spend on a drill. */
export function squadTrainingButton(view: SquadView): HTMLButtonElement {
  const open = (): void => {
    ensureDrillStyles();
    const current = getState().training?.focus ?? 'balanced';
    const close = button('Close', () => { closeModal(); entry.focus(); }, { class: 'nrl-btn-outline' });
    const drills = button('Open Drills', () => { closeModal(); openDrillsScreen(() => openSquadScreen(view)); }, { class: 'nrl-btn-primary' });
    drills.setAttribute('data-training-drills', '');
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Training', 'data-squad-training-dialog': '' } },
      el('h2', { text: 'Training' }),
      el('div', { class: 'nrl-drills-dlist' },
        el('p', { class: 'nrl-drills-status', text: `Weekly focus · ${focusLabel(current)}. Free. ${focusLine(current)}` }),
        el('div', { class: 'nrl-squad-focus', attrs: { role: 'group', 'aria-label': 'Weekly training focus' } },
          ...TRAINING_FOCI.map(f => {
            const pick = button(focusLabel(f), () => { setTrainingFocus(f); save(getState()); closeModal(); entry.focus(); });
            pick.setAttribute('aria-pressed', String(f === current));
            pick.setAttribute('data-training-focus', f);
            pick.title = focusLine(f);
            return pick;
          })),
        el('p', { class: 'nrl-drills-status', text: 'Drills: spend Protein or Electrolytes to train selected players now.' })),
      el('div', { class: 'nrl-drills-actions' }, close, drills)), { region: true, class: 'nrl-drills-modal' });
    close.focus();
  };
  const entry = button('Training', open, { class: 'nrl-btn-outline' });
  entry.setAttribute('aria-haspopup', 'dialog');
  entry.setAttribute('data-squad-training', '');
  return entry;
}

// ── Sorting ─────────────────────────────────────────────────────────────────

/** Canonical position order for the "by position" sort. */
const POSITION_ORDER: readonly Position[] = [
  'fullback', 'winger', 'centre', 'five-eighth', 'halfback',
  'hooker', 'prop', 'second-row', 'lock',
];

type SortKey = 'position' | 'rating' | 'fitness' | 'age';
const SORTS: readonly PopItem<SortKey>[] = [
  { id: 'position', label: 'Pos', title: 'By position' },
  { id: 'rating', label: 'Ovr', title: 'By overall rating' },
  { id: 'fitness', label: 'Fitness', title: 'Fittest first' },
  { id: 'age', label: 'Age', title: 'Youngest first' },
];

/** Return a sorted copy of the squad by the given key. Stable within groups. */
function sortSquad(squad: readonly Player[], key: SortKey): Player[] {
  const out = squad.slice();
  if (key === 'rating') out.sort((a, b) => overallRating(b) - overallRating(a));
  else if (key === 'fitness') out.sort((a, b) => fitnessPct(b) - fitnessPct(a) || overallRating(b) - overallRating(a));
  else if (key === 'age') out.sort((a, b) => a.age - b.age || overallRating(b) - overallRating(a));
  else out.sort((a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position));
  return out;
}

let unsub: (() => void) | null = null;
let sortKey: SortKey = 'position';

/** Teardown run by the shared screen slot whenever this screen closes. */
function onSquadClosed(): void {
  if (unsub) { unsub(); unsub = null; }
}

/** Where each training focus spends automatic stat points. */
export function focusLine(f: TrainingFocus): string {
  return f === 'balanced'
    ? 'Auto-spends stat points where there’s the most room to grow.'
    : `Auto-spends stat points on ${focusLabel(f)} first when it can.`;
}

/** "out 2 wk", "banned 1 wk", or null for a man who can play. */
function availabilityNote(p: Player): string | null {
  if (p.injuredWeeks > 0) return `out ${p.injuredWeeks} wk`;
  if ((p.suspendedWeeks ?? 0) > 0) return `banned ${p.suspendedWeeks} wk`;
  return null;
}

/** The list's groups, top to bottom (SuperCOOKED 31), each with its own four stats. */
const LIST_GROUPS: readonly { group: PositionGroup; label: string }[] = [
  { group: 'halves', label: 'Halves' },
  { group: 'hooker', label: 'Hooker' },
  { group: 'forwards', label: 'Forwards' },
  { group: 'outside-backs', label: 'Outside backs' },
];
/** A stat's column head (SuperCOOKED 31). */
const STAT_HEAD: Readonly<Record<keyof PlayerStats, string>> = { speed: 'Spd', strength: 'Str', stamina: 'Sta', handling: 'Hnd', kicking: 'Kck', footyIQ: 'IQ' };

/** Open the requested view or the coach's device preference. */
export function openSquadScreen(view = squadViewPref.read()): void {
  if (view === 'pitch') { openLineupScreen(); return; }
  openSquadRoster(view);
}

function squadPlayerCard(
  state: GameState, p: Player, portrait: string, inSide: string,
  trip: ReturnType<typeof nextReservation>, absence: string | null,
  contract: string | undefined, gear: ReturnType<typeof wornGear>, pointBadge: HTMLElement | null,
  onSelect: () => void,
): HTMLElement {
  const availability = availabilityNote(p);
  const chip = availability ?? (trip ? tripShort(trip) : contract);
  const fitness = p.injuredWeeks > 0 ? 'OUT' : `Fitness ${fitnessPct(p)}%`;
  const tripNote = trip && tripLine(trip, { camp: 'label', short: true });
  const traits = traitChips(p);
  const side = `In side ${inSide}`;
  const wearing = gear && `wearing ${gear.item.name}`;
  const card = cardFace({
    family: 'Squad', type: 'Player', title: p.name,
    player: { overall: overallRating(p), position: posShort(p.position), age: p.age, portraitSrc: portrait },
    ...(chip ? { chip: { text: chip, tone: 'new' } } : {}),
    facts: [[fitness, side], ...(tripNote ? [[tripNote]] : []), ...(contract && contract !== chip ? [[contract]] : [])],
    description: [positionLabel(p.position), fitness, side, availability, contract,
      ...traits.filter(trait => trait.hasAttribute('data-trait')).map(trait => trait.textContent),
    ].filter(Boolean).join('. '),
  }, { onSelect });
  card.setAttribute('data-squad-card', p.id);
  card.removeAttribute('aria-pressed');
  card.setAttribute('aria-label', [card.getAttribute('aria-label'), absence, wearing, pointBadge?.title, 'Open player page'].filter(Boolean).join('. '));
  if (pointBadge) card.querySelector('.nrl-cardpart-art')?.append(pointBadge);
  if (absence) {
    card.setAttribute(trip ? tripAttr(trip) : 'data-camp-absence', p.id);
    card.title = absence;
  }
  const body = card.querySelector<HTMLElement>('.nrl-cardpart-body')!;
  if (trip && tripKind(trip) === 'mission') body.setAttribute('data-trip-mission', '');
  if (gear || traits.length) body.append(el('span', { class: 'nrl-cardpart-facts nrl-squad-card-badges' },
    ...(gear ? [el('span', { class: 'nrl-squad-wearing' }, gearIcon(gear.item.id), gear.item.name)] : []), ...traits));
  if (state.cardWeek) appendFatigueBar(card, p, weeklyFatigueOf(state, p.id), '', body);
  return card;
}

/**
 * The list (SuperCOOKED 31): the squad by position group, each group with its own four
 * stats (shownStats order), the training focus's stat in the accent, 80+ in green, his
 * lowest grey; stars, fitness, and where he is in the side this week. Sorted within each
 * group by position, rating, fitness or age. A row opens the player's page, where the
 * deals live (#336). Re-renders on 'state:changed'.
 */
function openSquadRoster(view: 'cards' | 'list', pointsOnly = false): void {
  const cards = view === 'cards';
  const restoreSquad = () => openSquadRoster(view, pointsOnly);
  ensurePlayerTableStyles();
  ensurePartsStyles();
  if (cards) ensureCardPartStyles();

  const list = el('div', { class: `nrl-grid-body ${cards ? 'nrl-squad-card-list' : 'nrl-squad-list'}` });
  if (!cards) hintScroll(list); // four whole rows of twenty looked like the squad (#610)
  const points = pointsOnly
    ? button('All players', () => openSquadRoster(view), { class: 'nrl-btn-outline nrl-squad-points-filter' })
    : squadPointsButton(view);
  const summary = el('span', { class: 'nrl-squad-summary-copy' });
  const sub = el('div', { class: 'nrl-screen-sub nrl-squad-summary' }, points, summary);

  const sort = popMenu<SortKey>({
    label: () => `Sort: ${SORTS.find((s) => s.id === sortKey)!.label}`,
    items: SORTS,
    current: () => sortKey,
    onPick: (k) => { sortKey = k; render(); },
    itemAttr: 'data-sort',
    title: 'Sort the squad',
  });
  sort.button.setAttribute('data-sort-menu', '');
  sort.button.classList.add('nrl-btn-outline');

  const render = (): void => {
    list.replaceChildren();
    const s = getState();
    const mission = activeMiniMission(s);
    if (mission) list.append(miniMissionComparison(mission, { label:'Squad', back:restoreSquad }));
    const eligible = playersWithSpendablePoints(s);
    const pointsByPlayer = new Map(eligible.map(p => [p.id, p.unspentPoints ?? 0]));
    if (pointsOnly) {
      summary.textContent = `${eligible.length} with stat points to spend`;
      sub.title = summary.textContent;
    } else {
      showSquadPoints(points, eligible.length);
      const fit = s.squad.filter((p) => p.injuredWeeks <= 0 && (p.suspendedWeeks ?? 0) <= 0).length;
      const out = s.squad.length - fit;
      const wageBill = s.squad.reduce((sum, p) => sum + p.wage, 0);
      summary.replaceChildren(`${s.squad.length} players · `,
        el('span', { class: 'nrl-pos', text: `${fit} fit` }),
        ...(out ? [' · ', el('span', { class: 'nrl-squad-out', text: `${out} out` })] : []),
        ` · wages ${fmtMoney(wageBill)}/wk`);
      sub.title = `${s.squad.length} players: ${fit} fit, ${out} injured or banned · wages ${fmtMoney(wageBill)}/wk`;
    }

    const players = pointsOnly ? eligible : s.squad;
    if (players.length === 0) {
      list.appendChild(el('div', { class: 'nrl-screen-empty', text: pointsOnly ? 'No players have stat points to spend.' : 'Your squad is empty.' }));
      fitted = list.clientWidth;
      return;
    }
    const numbers = squadNumbers(s);
    const trips = clubReservations(s);
    const onBench = new Set(s.lineup.bench.filter((id): id is string => id !== null));
    const focus = s.training?.focus ?? 'balanced';
    const kit = kitFromColors(s.league.clubs.find((c) => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS, PLAYER_ID);
    // The dock's red dot leads here (#369): the same dot on each of those names.
    const ending = new Set(contractsEndingSoon(s).map((p) => p.id));
    const sorted = sortSquad(players.map((p) => contractActionView(s, p)), sortKey);
    for (const { group, label } of LIST_GROUPS) {
      const men = sorted.filter((p) => POSITION_GROUPS[p.position] === group);
      if (!men.length) continue;
      const keys = SHOWN_BY_GROUP[group];
      const grid = cards ? el('div', { class: 'nrl-player-card-grid nrl-squad-card-grid' }) : list;
      // The group name is a heading a screen reader steps between; the column labels repeat the row's own cells, so they stay silent.
      const quiet = { 'aria-hidden': 'true' };
      if (cards) list.append(el('h3', { class: 'nrl-squad-group-name nrl-squad-card-heading', text: label, attrs: { 'data-group': group } }), grid);
      else list.appendChild(el('div', { class: 'nrl-squad-group', attrs: { role: 'heading', 'aria-level': '3', 'data-group': group } },
        el('span', { attrs: quiet }), el('span', { class: 'nrl-squad-group-name', text: label }), el('span', { text: 'Pos', attrs: quiet }), el('span', { text: 'Rating', attrs: quiet }),
        ...keys.map((k) => el('span', { class: 'nrl-num-head nrl-squad-stat-head', attrs: quiet }, skillIcon(k), STAT_HEAD[k])),
        el('span', { text: 'Fitness', attrs: quiet }), el('span', { class: 'nrl-num-head', text: 'In side', attrs: quiet })));
      for (const p of men) {
        const no = numbers.get(p.id);
        const absence = reservationText(trips, p.id);
        const trip = nextReservation(trips, p.id);
        const inSide = no && no <= 9 ? `#${no}` : no || onBench.has(p.id) ? 'Bench' : '—';
        const gear = wornGear(s, p.id);
        const contract = ending.has(p.id) ? `contract ${endsInTag(p)}` : undefined;
        const portrait = portraitDataUrl(p, kit);
        const banked = pointsByPlayer.get(p.id);
        const pointBadge = banked ? squadPointBadge(banked) : null;
        const inspect = () => openPlayerPage(p,{kind:'squad'},{restoreSquad});
        if (cards) {
          const card = squadPlayerCard(s, p, portrait, inSide, trip, absence, contract, gear, pointBadge, inspect);
          markMiniMission(card, p.id, mission);
          grid.append(card);
          continue;
        }
        const pct = fitnessPct(p);
        const values = keys.map((k) => Math.round(p.stats[k]));
        const lowest = Math.min(...values);
        const statCells = keys.map((k, i) => {
          const v = values[i]!;
          const tone = focus === k ? 'nrl-squad-focus-stat' : v >= 80 ? 'nrl-pos' : v === lowest ? 'nrl-muted' : '';
          return el('span', { class: `nrl-num nrl-squad-stat ${tone}`.trim(), text: String(v), attrs: { title: focus === k ? `${STAT_HEAD[k]}: this week's training focus` : STAT_HEAD[k] } });
        });
        const injured = p.injuredWeeks > 0;
        const who = whoCell(p.name, trip ? tripLine(trip, { camp: 'label', short: true }) : availabilityNote(p), traitChips(p), contract);
        if (gear) who.prepend(gearIcon(gear.item.id, { label: true }));
        if (pointBadge) who.prepend(pointBadge);
        // Away on a mission: his name on its own line, the short mission line and his chips under it (#999).
        if (trip && tripKind(trip) === 'mission') who.setAttribute('data-trip-mission', '');
        const row = tableRow(p, [
          el('img', { class: 'nrl-squad-face', attrs: { src: portrait, alt: '', width: '28', height: '32' } }),
          who,
          el('span', { class: 'nrl-row-pos', text: posShort(p.position), attrs: { title: positionLabel(p.position) } }),
          starsEl(playerStars(p), { size: 12, class: 'nrl-row-ovr' }),
          ...statCells,
          el('span', { class: 'nrl-squad-fit', attrs: { title: injured ? `Injured: out ${p.injuredWeeks} wk` : `Fitness ${pct}%: 100 less his injury risk (${p.injuryRisk})` } },
            statusDot(injured ? 'alert' : fitnessTone(pct), injured ? 'Injured' : `Fitness ${pct}%`),
            el('span', { class: 'nrl-num', text: injured ? 'OUT' : `${pct}%` })),
          el('span', { class: 'nrl-num nrl-squad-inside', text: trip ? tripShort(trip) : inSide, attrs: { title: no ? (no <= 9 ? 'Starting this week' : 'On the bench this week') : 'Not in the side this week' } }),
        ], inspect);
        if (absence || gear || pointBadge) {
          const label = [p.name, absence, gear ? `wearing ${gear.item.name}` : null, pointBadge?.title].filter(Boolean).join(', ');
          row.setAttribute('aria-label', `${label}. Open player page.`);
        }
        if (absence) {
          row.setAttribute(trip ? tripAttr(trip) : 'data-camp-absence', p.id);
          row.title = absence;
        }
        if (s.cardWeek) appendFatigueBar(row, p, weeklyFatigueOf(s, p.id));
        markMiniMission(row, p.id, mission);
        list.append(row);
      }
    }
    if (!cards) {
      fitChips(list);
      fitted = list.clientWidth;
    }
  };
  // The phone turned or the window moved: the chips fold again for the room the cells have now (#614).
  let fitted = 0;
  const turned = !cards && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (list.clientWidth !== fitted) render(); }) : null;

  const more = squadMoreControl(view);
  const head = screenHead('', { lead: [squadTabs('squad'), ...(clubLoopOn(getState()) ? [squadTrainingButton(view)] : [])], sub,
    controls: [squadViewSeg(view), sort.button, more.button] });
  const content = [head, ...(getState().cardWeek ? [el('p', { class: 'nrl-weekly-fatigue-heading', text: FATIGUE_LEGEND })] : []), list];
  const screen = el('div', { class: `nrl-screen nrl-sq nrl-squad${cards ? ' nrl-squad-cards' : ''}` },
    ...(cards ? [el('div', { class: 'nrl-squad-card-browser' }, ...content)] : content));
  // openScreen closes any other open screen (running its teardown) first.
  openScreen(screen, () => {
    sort.dispose();
    more.dispose();
    onSquadClosed();
  }, 'squad');
  render();
  const off = bus.on('state:changed', render);
  turned?.observe(list);
  unsub = () => { off(); turned?.disconnect(); };
}

/** Each position group's four shown stats, in shownStats order (data/player.ts). */
const SHOWN_BY_GROUP: Readonly<Record<PositionGroup, readonly (keyof PlayerStats)[]>> = {
  halves: shownStats('halfback'),
  hooker: shownStats('hooker'),
  forwards: shownStats('prop'),
  'outside-backs': shownStats('fullback'),
};

const SQUAD_STYLE_ID = 'nrl-squad-styles';
function ensureSquadStyles(): void {
  if (document.getElementById(SQUAD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SQUAD_STYLE_ID;
  style.textContent = SQUAD_CSS;
  document.head.appendChild(style);
}

export const SQUAD_CSS = `
.nrl-camp-tools { display: flex; align-items: center; gap: 4px; }
.nrl-camp-tools .nrl-camp { min-height: 44px; max-width: 7rem; padding: 2px 6px; white-space: normal; line-height: 1.1; }
@media (max-width: 1000px) {
  .nrl-sq .nrl-camp-tools .nrl-camp { width: 80px; font-size: .75rem; }
  .nrl-sq .nrl-camp-tools .nrl-squad-view-word { display: none; }
  .nrl-sq .nrl-camp-tools .nrl-squad-view > .nrl-btn { padding-inline: 5px; min-width: 44px; }
  .nrl-sq .nrl-screen-head:has(.nrl-camp) .nrl-sq-tabs > .nrl-btn { padding-inline: 6px; }
  .nrl-sq.nrl-lineup .nrl-screen-tools:has(.nrl-camp) > .nrl-btn { padding-inline: 4px; }
  .nrl-lineup .nrl-screen-head:has(.nrl-camp) .nrl-lineup-extras { margin-right: 2px; }
}
/* 3d Squad: # · PLAYER · POS · OVR · FITNESS · TO, then wage and morale where the sheet has room.
   OVR is rem, not px (#600): "4½★ 76" is 47px at Normal and grows with Settings › Text size. The track is
   3.25rem for the text (room for a wider ★ from a fallback font) and the gap after it; the name gives up the room. */
.nrl-squad .nrl-grid-head, .nrl-squad .nrl-row { grid-template-columns: 32px minmax(0, 1fr) 52px 3.875rem 130px 64px 84px 84px; }
@media (max-width: 760px) {
  .nrl-squad .nrl-grid-head, .nrl-squad .nrl-row { grid-template-columns: 32px minmax(0, 1fr) 44px 3.875rem 118px 56px; }
  .nrl-squad .nrl-sq-wide { display: none; }
}
.nrl-squad-no { color: var(--nrl-muted); }
.nrl-btn.nrl-squad-more { width: 44px; min-width: 44px; padding: 0; font-size: 1.125rem; letter-spacing: 0; }
/* The ⋯ tray: the plan, the plays, and the training focus's choices. */
.nrl-squad-more-tray { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important; width: min(26rem, calc(100vw - 48px)); }
.nrl-squad-more-tray > .nrl-btn { justify-content: flex-start; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nrl-squad-more-tray > :not(.nrl-btn) { grid-column: 1 / -1; }
.nrl-squad-more-tray > .nrl-btn[data-plan] { padding-block: 4px; white-space: normal; }
.nrl-squad-more-label { padding: 4px 4px 0; font-family: var(--nrl-f-label); font-size: 0.75rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-squad-focus { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.nrl-squad-focus > .nrl-btn { min-height: 40px; padding: 0 6px; border-radius: 8px; font-size: 0.8125rem; }
@media (pointer: coarse) { .nrl-squad-focus > .nrl-btn { min-height: 44px; } }
.nrl-lineup-plays-short { display: none; }
@media (max-width: 560px) {
  .nrl-squad-more-tray > :is([data-plan], [data-plays]) { grid-column: 1 / -1; }
}
.nrl-sq .nrl-squad-view > .nrl-btn { min-width: 44px; gap: .25em; }
.nrl-sq .nrl-squad-summary:has(> .nrl-squad-points-filter:not([hidden])) { display: flex; align-items: center; gap: 8px; }
.nrl-sq .nrl-squad-summary > .nrl-squad-points-filter { flex: 0 0 auto; min-height: 36px; padding-inline: 8px; color: var(--nrl-accent); }
.nrl-sq .nrl-squad-points-filter[hidden] { display: none; }
.nrl-squad-summary-copy { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.nrl-squad-banked { flex: 0 0 auto; padding: 1px 4px; border-radius: 4px; background: var(--nrl-accent); color: var(--nrl-on-accent); font: 700 .75rem/1.2 var(--nrl-f-num); white-space: nowrap; }
.nrl-squad-card-grid .nrl-cardpart-art > .nrl-squad-banked { position: absolute; inset-block-start: 4px; inset-inline-end: 5px; }
.nrl-squad-cards .nrl-screen-head { flex-wrap: wrap; gap: 4px 8px; }
.nrl-squad-cards .nrl-screen-head > .nrl-screen-titles { display: contents; }
.nrl-squad-cards .nrl-screen-head > .nrl-screen-tools { margin-inline-start: auto; max-width: 100%; gap: 4px 8px; }
.nrl-squad-cards .nrl-screen-sub { order: 1; flex-basis: 100%; display: block; }
.nrl-squad-cards .nrl-screen-head .nrl-btn { min-width: 44px; min-height: 44px; }
@media (max-width: 900px) {
  /* Keep the List summary readable when the third view button takes its room. */
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-head { flex-wrap: wrap; row-gap: 4px; }
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-head > .nrl-screen-titles { display: contents; }
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-head > .nrl-screen-tools { margin-inline-start: auto; max-width: 100%; }
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-sub { order: 1; flex-basis: 100%; display: block; }
  html[data-text-size] .nrl-squad-view-word { display: none; }
  html[data-text-size] .nrl-sq .nrl-squad-view > .nrl-btn { padding-inline: 8px; }
  html[data-text-size] .nrl-squad .nrl-screen-head,
  html[data-text-size] .nrl-squad .nrl-screen-tools,
  html[data-text-size] .nrl-squad .nrl-screen-titles { column-gap: 4px; }
  html[data-text-size] .nrl-squad .nrl-screen-head :is(.nrl-sq-tabs > .nrl-btn, [data-squad-training], [data-sort-menu]) { padding-inline: 8px; }
}
/* On short screens the header scrolls with the cards, giving every row room to come into view. */
.nrl-squad-card-browser { flex: 1 1 auto; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; }
.nrl-squad-card-browser > .nrl-grid-body { overflow: visible; }
.nrl-squad-card-heading { flex: none; margin: 6px 6px 0; }
.nrl-screen .nrl-squad-card-grid { flex: none; padding-block-start: 4px; }
.nrl-squad-wearing { color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-squad-card-badges .nrl-chip { max-width: 100%; white-space: normal; }
.nrl-squad-card-badges .nrl-chip[hidden] { display: none; }
/* The List summary gives way before the view switch, Sort and ⋯. */
.nrl-squad .nrl-screen-titles, .nrl-squad .nrl-screen-titles > .nrl-screen-sub { min-width: 0; }
.nrl-squad [data-squad-training] { flex: 0 0 auto; }
/* Sized for a notched phone on its side too (844 less its safe bands): the name gives way first. */
.nrl-squad .nrl-squad-list { --nrl-squad-cols: 36px minmax(7rem, 1fr) 2.75rem 5rem repeat(4, 2.5rem) 4.5rem 3.75rem; }
.nrl-squad-list > .nrl-row, .nrl-squad-group { display: grid; grid-template-columns: var(--nrl-squad-cols); align-items: center; column-gap: 8px; }
/* A row is 44 with its rule, so four of them and a group's head show at 844×390 (the layout check). */
.nrl-squad-list > .nrl-row { box-sizing: border-box; }
.nrl-squad-group { min-height: 20px; padding: 2px 4px; font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); position: sticky; top: 0; background: var(--nrl-sheet); z-index: 1; }
.nrl-squad-group-name { font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.1em; color: var(--nrl-text); }
.nrl-squad-group .nrl-num-head, .nrl-squad-stat, .nrl-squad-inside { text-align: right; }
.nrl-squad-face { width: 28px; height: 32px; border-radius: 6px; background: var(--nrl-raised); image-rendering: auto; }
.nrl-squad-stat-head { display: flex; align-items: center; justify-content: flex-end; gap: 1px; letter-spacing: 0; }
.nrl-squad-stat { font-size: 0.8125rem; }
.nrl-squad-focus-stat { color: var(--nrl-accent); }
.nrl-squad-fit { display: inline-flex; align-items: center; gap: 6px; font-size: 0.75rem; }
.nrl-squad-inside { font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-squad-out { color: #ff6a52; }
/* Away on a mission (#999): his name on a line of its own, the short mission line and his chips under
   it. The row grows to hold both lines rather than being squeezed to 44 by the list (a flex column). */
.nrl-squad-list > .nrl-row[data-mission-absence] { flex-shrink: 0; padding: 3px 0; }
.nrl-squad-list .nrl-row-who[data-trip-mission] { flex-wrap: wrap; align-content: center; row-gap: 1px; }
.nrl-squad-list .nrl-row-who[data-trip-mission] > .nrl-row-name { flex: 1 1 100%; min-width: 0; }
/* Wearing gear too: the icon stays on the name's line (#1011). */
.nrl-squad-list .nrl-row-who[data-trip-mission] > .nrl-gear-icon + .nrl-row-name { flex-basis: calc(100% - max(16px, 1.15em) - 6px); }
.nrl-squad-list .nrl-row-who[data-trip-mission] > .nrl-row-note { flex: 0 1 auto; min-width: 0; white-space: normal; line-height: 1.15; }
/* A narrow phone (667): the who-cell and the stats close up; the four stats stay. */
@media (max-width: 760px) {
  .nrl-squad:not(.nrl-squad-cards) .nrl-squad-view-word { display: none; }
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-head,
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-tools,
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-titles { column-gap: 4px; }
  .nrl-squad:not(.nrl-squad-cards) .nrl-screen-head :is(.nrl-sq-tabs > .nrl-btn, [data-squad-training], [data-sort-menu]) { padding-inline: 8px; }
  .nrl-squad .nrl-squad-list { --nrl-squad-cols: 30px minmax(7rem, 1fr) 2.4rem 4.6rem repeat(4, 2.2rem) 4rem 3rem; column-gap: 4px; }
  .nrl-squad-list > .nrl-row, .nrl-squad-group { column-gap: 4px; }
}
/* 956×330 (Safari's toolbars up): a slimmer group head, so four rows still show under it. */
@media (max-height: 340px) {
  .nrl-squad-group { min-height: 18px; padding: 1px 4px; }
  .nrl-squad .nrl-screen-head { margin-bottom: 2px; }
}
html[data-text-size] .nrl-squad .nrl-squad-list { --nrl-squad-cols: 30px minmax(6rem, 1fr) 2.6rem 4.2rem repeat(4, 2.3rem) 4rem 3rem; }
@media (max-width: 760px) {
  html[data-text-size] .nrl-squad-list > .nrl-row, html[data-text-size] .nrl-squad-group { column-gap: 3px; }
  html[data-text-size] .nrl-squad-group { letter-spacing: 0.04em; }
}
`;
