// src/ui/screens/build.ts — DOM build menu + facility upgrade/info popup (BAK-178).
//
// The build menu (Broadcast Quiet 3c) is a sheet of tiles, three across, with a
// category control (ALL / TRAINING / CLUB): each tile has the name, cost, what it
// does at L1, and its footprint. A tile the club can't
// build stays visible, dimmed, and says why in place of its meta line.
// Selecting a buildable tile closes the menu and hands off to the live
// GroundsScene's placement mode via the scene registry in world/placement.ts
// (DOM never imports Phaser).
//
// openFacilityPopup() renders the tap-a-placed-facility card (3b) on the right
// of the grounds, so the building stays in view: its level pips, what it does,
// the upgrade priced via upgradeCost (capped at L3; unaffordable says
// how much more is needed), Move (placement mode with that facility's ghost, for
// a fee) and Demolish (two taps, part refund) — GitHub #78.

import { el, button, openModal, closeModal, closeScreen, openScreen, screenHead, segmented, ensureStyles, guardDoubleTap } from '../dom';
import {
  CURRENCY_LABEL,
  FACILITY_CATALOG,
  LEVEL_MULT,
  SPECIAL_MAGNITUDE,
  type FacilityDefId,
  type FacilityDef,
} from '../../data/facility';
import type { GameState, PlacedFacility } from '../../core/state';
import { STADIUM_SITE, STADIUM_TIERS, type GroundCell } from '../../data/grounds';
import { isFacilityOpen, unlockReason } from '../../systems/unlocks';
import type { LeagueReadState } from '../../systems/leagueSeasonView';
import { getState } from '../../core/state';
import { BUILD_VIEW_KEY } from '../../core/storageKeys';
import { cardsListSwitch, layoutPref, type CardsList } from '../layoutPref';
import { ECON, PROGRESSION } from '../../config';
import { fmtMoney, fmtMoneyShort } from '../../utils/money';
import { bus } from '../../core/events';
import { sponsorReturn } from '../../systems/economy';
import { OUTREACH_DAY_IDS, OUTREACH_DAYS, type OutreachDayDef } from '../../data/outreach';
import { buildPrice, buildPriceView, type BuildPriceState } from '../../systems/buildPrice';
import { matchIncomeTier } from '../../systems/matchIncome';
import { demolishWithUndo } from '../../systems/undo';
import { POOL_POINTS_PER_BIAS, SCOUT_BIAS_PER_LEVEL, SCOUT_FEE_DISCOUNT_PER_LEVEL } from '../../systems/freeagency';
import { REP_BASELINE } from '../../systems/league';
import { coachsOfficeLevel } from '../../systems/matchday';
import { officeUnlockLine } from '../coachCallsText';
import { openCoachCallsScreen } from './coachCalls';
import { drillDef, drillsFor } from '../../data/drills';
import { openDrillsScreen } from './drills';
import { clubLoopOn } from '../../systems/clubLoop';
import { drillClub, drillPriceView } from '../../systems/drills';
import { REFRESH_PRICE_STEP, refreshNewFaces } from '../../systems/recruitRefresh';
import { MISSIONS } from '../../data/missions';
import { SIGN_SPACES } from '../../data/sponsors';
import { focusLabel } from '../../systems/training';
import { currencyAmount, ensureLoopStyles } from '../clubLoop';
import { facilityPicture } from '../cards/clubPictures';
import { cardFace, ensureCardPartStyles, priceBadge, type CardFact, type CardPrice, type CardView } from '../cards';
import {
  activeGroundsScene, buildFacility, demolishRefund, moveFee, upgradeFacility, type GroundsSceneLike,
} from '../../world/placement';

/** The free-agent pool's lift a level, in overall points (freeagency.poolTarget). */
const poolLift = (bias: number): number => Math.round(bias * POOL_POINTS_PER_BIAS * 10) / 10;

/** What each special actually does, matching the systems that read it. */
const SPECIAL_COPY: Record<FacilityDefId, string> = {
  sponsorBoard: '', // depends on the level and the club's reputation: sponsorCopy
  grandstand: `Seats ${ECON.CAPACITY.slice(1).map((n) => n.toLocaleString('en-US')).join(' / ')} by level; the hill holds ${ECON.CAPACITY[0].toLocaleString('en-US')}. One only`,
  academy: `Better free-agent pool (+${poolLift(SPECIAL_MAGNITUDE.recruitQuality)} overall per level)`,
  scoutOffice: `Better free-agent pool (+${poolLift(SCOUT_BIAS_PER_LEVEL)} overall per level); signing fees ${Math.round(SCOUT_FEE_DISCOUNT_PER_LEVEL * 100)}% cheaper per level`,
  physioCentre: 'Injured players recover 1 week faster',
  medicalBay: 'Injured players recover 1 week faster per level',
  canteen: `+${SPECIAL_MAGNITUDE.morale} squad morale/week per level`,
  coachsOffice: '', // depends on the club's best Coach's Office: officeCopy
  trainingPaddock: '', weightsRoom: '', videoRoom: '', teamGym: '',
};

/**
 * Which level a blurb describes and the club's reputation now (the Sponsor Board's return depends on both),
 * and the club's best Coach's Office (0 = none; the Coach's Office names the calls its next level unlocks).
 */
export interface BlurbContext {
  level: 1 | 2 | 3;
  reputation: number;
  officeLevel?: number;
  tier?: import('../../data/financeRules').FinanceTier;
  /** The club loop is on (#965): no XP bonus; the building's weekly production and the drills it unlocks instead. */
  loop?: boolean;
  /** A Build tile (#965): the club loop's line in brief, so four tiles still show whole on a phone on its side. */
  tile?: boolean;
}

/** "Makes 6 Protein a week" at that level, or null for a building that makes nothing. Snags too since Stage 2 (#987). */
export function productionCopy(def: FacilityDef, level: 1 | 2 | 3): string | null {
  const p = def.production;
  return p ? `Makes ${p.weekly[level - 1]} ${CURRENCY_LABEL[p.currency]} a week` : null;
}

/** The outreach days a building opens (#987): the Canteen's Sausage Sizzle Open Day, and so on. */
export function outreachDaysFor(def: Pick<FacilityDef, 'id'>): OutreachDayDef[] {
  return OUTREACH_DAY_IDS.map(id => OUTREACH_DAYS[id]).filter(d => d.unlock.kind === 'building' && d.unlock.building === def.id);
}

/** "Opens Sausage Sizzle Open Day (Club ▸ Supporters)", or null for a building that opens no outreach day. */
export function outreachUnlockCopy(def: Pick<FacilityDef, 'id'>): string | null {
  const days = outreachDaysFor(def);
  return days.length ? `Opens ${days.map(d => d.name).join(' and ')} (Club ▸ Supporters)` : null;
}

/** "Unlocks Chase the Ute (Speed) and Hot Potato (Handling)", or null for a building that unlocks no drill. */
export function drillUnlockCopy(def: FacilityDef): string | null {
  const drills = drillsFor(def.id);
  return drills.length ? `Unlocks ${drills.map(d => `${d.name} (${d.effect.kind === 'stat' ? focusLabel(d.effect.stat) : 'injuries'})`).join(' and ')}` : null;
}

/**
 * The Scout Office in the club loop (#994): "Sends the scouts from Recruit: 4 new faces
 * from 40 Electrolytes", the faces at that level; null for any other building.
 */
export function scoutsCopy(def: Pick<FacilityDef, 'id'>, level: 1 | 2 | 3): string | null {
  return def.id === 'scoutOffice' ? `Sends the scouts from Recruit: ${refreshNewFaces(level)} new faces from ${REFRESH_PRICE_STEP} Electrolytes` : null;
}

/**
 * The Scout Office's mission (#999): "Lets the Bush Bus turn up: a player away two
 * weeks for 16 Electrolytes, home with a recruit"; null for any other building.
 */
export function bushBusCopy(def: Pick<FacilityDef, 'id'>): string | null {
  const trip = MISSIONS.bushBus;
  return def.id === trip.building ? `Lets the Bush Bus turn up: a player away ${trip.weeks} weeks for ${trip.cost.smarts ?? 0} Electrolytes, home with a recruit` : null;
}

/**
 * The Sponsor Board's sign spaces in the club loop (#1023): "Holds 3 sponsors' signs
 * (Club ▸ Sponsors); 5 at level 2", or at level 3 the 8 alone. Null for any other building.
 */
export function signSpacesCopy(def: Pick<FacilityDef, 'id'>, level: 1 | 2 | 3, brief = false): string | null {
  if (def.id !== 'sponsorBoard') return null;
  const now = SIGN_SPACES[level]!;
  const next = SIGN_SPACES[level + 1];
  if (brief) return `${now} signs${next === undefined ? '' : `, ${next} at L${level + 1}`}`;
  return `Holds ${now} sponsors' signs (Club ▸ Sponsors)${next === undefined ? '' : `; ${next} at level ${level + 1}`}`;
}

/**
 * The Coach's Office's line (N9.6): morale, and the coach calls it unlocks, with
 * what the club's next level unlocks ("Level 2 unlocks Kick early, Run it, …"), or
 * that every call is unlocked. The calls come from CALLS.unlocks.
 */
function officeCopy({ officeLevel = 0 }: BlurbContext): string {
  return `+${SPECIAL_MAGNITUDE.morale} squad morale/week per level. Unlocks coach calls. ${officeUnlockLine(officeLevel)}`;
}

/**
 * Sponsor Board's fixed per-match return at this tier and level.
 */
function sponsorCopy({ level, reputation, tier = 'premier', loop, tile }: BlurbContext): string {
  const now = fmtMoney(sponsorReturn(level, reputation, tier));
  // A club loop tile also carries Snags and sign spaces (#1023), so its cash is brief; the card has the long form.
  if (loop && tile) return `+${now} a played match. One only`;
  return `+${now} per played non-trial match at L${level}. No income while idle. One only`;
}

function facilitySpecialCopy(def: FacilityDef, ctx: BlurbContext): string {
  if (def.id === 'sponsorBoard') return sponsorCopy(ctx);
  if (def.id === 'coachsOffice') return officeCopy(ctx);
  return SPECIAL_COPY[def.id];
}

function extraLoopDetails(def: FacilityDef, level: 1 | 2 | 3): (string | null)[] {
  return [def.id === 'scoutOffice' ? `the scouts: ${refreshNewFaces(level)} new faces` : null,
    def.id === MISSIONS.bushBus.building ? 'the Bush Bus' : null, signSpacesCopy(def, level, true)];
}

/**
 * Human XP / special-effect copy derived from the facility definition.
 * `ctx` is the level described (the build menu's L1, a placed facility's own)
 * and the club's reputation; without it, L1 at the baseline reputation.
 */
export function facilityBlurb(def: FacilityDef, ctx: BlurbContext = { level: 1, reputation: REP_BASELINE }): string {
  const parts: string[] = [];
  if (ctx.loop && ctx.tile) {
    // "4 Protein a week · Chase the Ute, Hot Potato" ("3 Electrolytes a week · the scouts: 4 new faces · the Bush Bus"): the facility card has the long form.
    const made = def.production ? `${def.production.weekly[ctx.level - 1]} ${CURRENCY_LABEL[def.production.currency]} a week` : null;
    const drills = drillsFor(def.id).map(d => d.name).join(', ');
    // The outreach day a building opens is on the facility card only: the tile stays a line (#987).
    const loopLine = [made, drills || null, ...extraLoopDetails(def, ctx.level)].filter(Boolean).join(' · ');
    if (loopLine) parts.push(loopLine);
  } else if (ctx.loop) parts.push(...[productionCopy(def, ctx.level), signSpacesCopy(def, ctx.level), drillUnlockCopy(def), scoutsCopy(def, ctx.level), bushBusCopy(def), outreachUnlockCopy(def)].filter((p): p is string => !!p));
  else if (def.training) parts.push(`+${Math.round(PROGRESSION.FACILITY_XP_BONUS * LEVEL_MULT[ctx.level - 1] * 100)}% XP (total cap ${PROGRESSION.FACILITY_XP_CAP * 100}%)`);
  if (def.special) parts.push(facilitySpecialCopy(def, ctx));
  return parts.length > 0 ? parts.join('. ') : 'A club facility.';
}

/** The Build menu's categories (3c): TRAINING is every training facility (an XP boost, or drills in the club loop), CLUB the rest. */
export type BuildCategory = 'all' | 'training' | 'club';

/** Which category a facility is listed under (besides ALL). */
export function facilityCategory(def: Pick<FacilityDef, 'training'>): Exclude<BuildCategory, 'all'> {
  return def.training ? 'training' : 'club';
}

/**
 * Why a facility can't be built now, or null when it can: a unique one already
 * on the grounds, or the money short ("Need $23,390 more"). Pure.
 */
export function buildBlocker(def: FacilityDef, state: { money: number; facilities: readonly { defId: string }[]; unlocks?: { facilities: FacilityDefId[] } | undefined } & Partial<LeagueReadState> & Pick<GameState, 'cardWeek'> & BuildPriceState): string | null {
  if (!isFacilityOpen(state, def.id)) return unlockReason(def.id, state);
  if (state.facilities.some((f) => f.defId === def.id)) return 'Built: upgrade it on the grounds';
  const price = buildPrice(state, def, 1);
  if (state.money < price) return `Need ${fmtMoney(price - state.money)} more`;
  return null;
}

/** A tile's price: the price alone, or with the usual one struck through beside it while a sponsor takes something off (#1022). */
function buildCostEl(view: { price: number; was: number | null } | null): HTMLElement {
  if (!view) return el('span', { class: 'nrl-build-cost nrl-num', text: '—' });
  if (view.was === null) return el('span', { class: 'nrl-build-cost nrl-num', text: fmtMoney(view.price) });
  return el('span', { class: 'nrl-build-cost nrl-num', attrs: { 'data-build-discount': '' } },
    el('s', { class: 'nrl-build-was', text: fmtMoney(view.was), attrs: { 'aria-label': `Usually ${fmtMoney(view.was)}` } }),
    ' ', fmtMoney(view.price));
}

function footprint(def: FacilityDef): string {
  return `${def.footprint.w}×${def.footprint.h}`;
}

/** What the catalogue can offer at L1, or what an existing one-only facility does now. */
export function buildCardOffer(def: FacilityDef, s: GameState) {
  const placed = s.facilities.find(f => f.defId === def.id);
  const level = placed?.level ?? 1;
  const built = placed && `Built · L${level} · tap it on the grounds`;
  const blocked = buildBlocker(def, s);
  const locked = !isFacilityOpen(s, def.id);
  const { price, was } = buildPriceView(s, def, 1);
  const loop = clubLoopOn(s);
  const facts: CardFact[][] = [];
  if (loop && def.production) facts.push([{
    kind: 'currency', currency: def.production.currency, amount: def.production.weekly[level - 1], suffix: ' a week',
  }]);
  const drills = loop ? drillsFor(def.id).map(d => d.name) : [];
  const hint = drills.length ? `Opens ${drills.join(' and ')}.` : undefined;
  const ctx: BlurbContext = { level, reputation: s.reputation, officeLevel: coachsOfficeLevel(s), tier: matchIncomeTier(s), loop, tile: true };
  const details = loop ? [extraLoopDetails(def, level).filter(Boolean).join(' · '), facilitySpecialCopy(def, ctx)].filter(Boolean).join('. ')
    : facilityBlurb(def, ctx);
  const cash: CardPrice | undefined = built || locked ? undefined : { kind: 'cash', amount: price, ...(was === null ? {} : { was }) };
  const face: CardView = {
    family: 'Club', type: 'Facility', title: def.name, picture: facilityPicture(def.id, level),
    artTag: 'One only', level: { current: placed?.level ?? 0 },
    facts, hint: [hint, details].filter(Boolean).join(' '),
    ...(!locked || built ? { promise: built ? 'Built' : 'Build' } : {}),
    ...(cash ? { price: blocked && was === null ? { kind: 'short', amount: price - s.money } : cash } : {}),
    ...(blocked ? { availability: { kind: locked ? 'locked' : 'refused', reason: built ?? blocked } } : {}),
    description: ['One only', placed && `Level ${level}`, loop && productionCopy(def, level), hint, details].filter(Boolean).join('. '),
  };
  return { face, blocked, built, cash };
}

/** Cards unless the coach picked List on this device (#1115: Cards is the default view). */
const buildLayoutPref = layoutPref<CardsList>(BUILD_VIEW_KEY, ['cards', 'list'], 'cards');

/** The category the menu last showed; holds while the game is open. */
let lastCategory: BuildCategory = 'all';

/**
 * Open the build menu. Renders one tile per catalog entry (name, cost, what it
 * does, and footprint). Tiles the club cannot build are dimmed and say
 * why. Clicking a buildable tile closes the menu and enters placement mode on
 * the active GroundsScene.
 *
 * `scene` is optional — defaults to the registered active GroundsScene so the
 * orchestrator can nav-register this as a zero-arg opener.
 */
export function openBuildScreen(scene: GroundsSceneLike | null = activeGroundsScene(), category = lastCategory, plot?: GroundCell): void {
  ensureBuildStyles();
  ensureCardPartStyles();
  let layout = buildLayoutPref.read();
  let selected: FacilityDefId | null = null;
  let selectedCard: HTMLElement | null = null;
  const list = el('div', { class: 'nrl-build-list' });
  const browser = el('div', { class: 'nrl-build-browser' });
  const cardBar = el('div', { class: 'nrl-build-bar', attrs: { role: 'group', 'aria-label': 'Selected facility', hidden: '' } });

  const place = (def: FacilityDef): void => {
    if (def.id === 'grandstand') {
      closeScreen();
      openStadiumPopup(scene ?? activeGroundsScene());
      return;
    }
    if (buildBlocker(def, getState())) return;
    closeScreen();
    // The first tutorial tap can open Build before the grounds are up.
    const grounds = scene ?? activeGroundsScene();
    if (plot) grounds?.enterPlacementMode(def.id, plot);
    else grounds?.enterPlacementMode(def.id);
  };

  const showOffer = (def: FacilityDef, card: HTMLElement, offer: ReturnType<typeof buildCardOffer>): void => {
    if (selectedCard && selectedCard !== card) {
      selectedCard.removeAttribute('data-selected');
      selectedCard.setAttribute('aria-pressed', 'false');
    }
    selected = def.id;
    selectedCard = card;
    card.setAttribute('data-selected', '');
    card.setAttribute('aria-pressed', 'true');

    const { blocked, built, cash } = offer;
    const action = button(def.id === 'grandstand' ? 'View stadium ▸' : 'Place it ▸', () => place(def), { class: 'nrl-btn-primary' });
    action.disabled = def.id !== 'grandstand' && blocked !== null;
    if (!action.disabled) action.setAttribute('data-place-facility', def.id);
    const detail = el('div', { class: 'nrl-build-bar-detail' });
    if (cash) detail.append(priceBadge(cash, 'long'));
    detail.append(el('span', { text: built ?? blocked ?? 'No recurring upkeep · upgrades happen on the grounds' }));
    cardBar.replaceChildren(el('div', { class: 'nrl-build-bar-copy' },
      el('strong', { text: `${def.name} · ${footprint(def)}${built ? '' : ' · one-off cost'}` }), detail),
    el('div', { class: 'nrl-build-bar-actions' }, button('Close', () => closeScreen(), { class: 'nrl-btn-outline' }), action));
    cardBar.hidden = false;
  };

  const render = (): void => {
    const s = getState();
    const reputation = s.reputation;
    const officeLevel = coachsOfficeLevel(s);
    const loop = clubLoopOn(s);
    const tiles = Object.values(FACILITY_CATALOG)
      .filter(def => !plot || def.id !== 'grandstand')
      .filter((def) => category === 'all' || facilityCategory(def) === category)
      .map((def) => {
        if (layout === 'cards') {
          const offer = buildCardOffer(def, s);
          const { face, built, blocked } = offer;
          const card = cardFace(face, { onSelect: () => showOffer(def, card, offer) });
          card.setAttribute('data-build-card', def.id);
          if (!blocked) card.setAttribute('data-facility', def.id);
          if (built) {
            card.setAttribute('data-built', '');
            card.querySelector('.nrl-cardpart-foot')?.append(el('span', {
              class: 'nrl-cardpart-price', text: '—', attrs: { 'data-price-tone': 'free' },
            }));
          }
          if (def.id === selected) showOffer(def, card, offer);
          return el('div', { class: 'nrl-build-card-slot' }, card, ...(def.id === 'coachsOffice' ? [seeCallsButton()] : []));
        }
        const blocked = buildBlocker(def, s);
        const canOpen = !blocked || def.id === 'grandstand';
        const placed = s.facilities.find((f) => f.defId === def.id);
        const built = !!placed;
        const meta = `${footprint(def)} · one-off cost`;
        const row = el(
          'div',
          {
            class: blocked ? 'nrl-build-row nrl-build-row-disabled' : 'nrl-build-row',
            // aria-disabled is inherited: the Office's separate calls button stays available.
            attrs: {
              ...(canOpen ? { role: 'button', tabindex: '0' } : def.id === 'coachsOffice' ? {} : { 'aria-disabled': 'true' }),
              ...(!blocked ? { 'data-facility': def.id } : {}),
            },
          },
          el('div', { class: 'nrl-build-top' },
            el('span', { class: 'nrl-build-title', text: def.name }),
            // A unique facility already built has no price to pay (3c: "—").
            buildCostEl(built ? null : buildPriceView(s, def, 1))),
          el('div', { class: 'nrl-build-blurb', text: facilityBlurb(def, { level: 1, reputation, officeLevel, tier: matchIncomeTier(s), loop, tile: true }) }),
          // Can't build: the meta line turns amber and says why first. One only and on the grounds (SuperCOOKED 22):
          // green, its level, and where to upgrade it.
          blocked
            ? el('div', { class: `nrl-build-meta nrl-build-why${built ? ' nrl-build-built' : ''}`,
              text: built ? `Built · L${placed!.level} · tap it on the grounds` : !isFacilityOpen(s, def.id) ? blocked : `${blocked} · ${meta}`,
              ...(built ? { attrs: { title: blocked } } : {}) })
            : el('div', { class: 'nrl-build-meta', text: meta }),
        );
        row.setAttribute('data-build-tile', def.id);
        // The Coach's Office's tile opens the Coach calls page, built or not, buildable or not.
        if (def.id === 'coachsOffice') row.append(seeCallsButton());
        if (canOpen) {
          const go = (): void => place(def);
          row.addEventListener('click', go);
          row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        }
        return row;
      });
    list.replaceChildren(...tiles);
  };

  const clearSelection = (): void => {
    selected = null;
    selectedCard = null;
    cardBar.hidden = true;
  };

  const seg = segmented<BuildCategory>(
    [{ id: 'all', label: 'All' }, { id: 'training', label: 'Training' }, { id: 'club', label: 'Club' }],
    category,
    (id) => { category = lastCategory = id; seg.set(id); clearSelection(); render(); list.scrollTop = browser.scrollTop = 0; },
    { label: 'Category' },
  );
  const layoutSwitch = cardsListSwitch({
    pref: buildLayoutPref, current: layout, label: 'Build view', dataAttr: 'data-build-layout',
    onPick: (id) => {
      layout = id;
      clearSelection();
      setLayout();
      render();
      list.scrollTop = browser.scrollTop = 0;
    },
  });
  const head = screenHead('Build', { controls: [seg.el, layoutSwitch.el] });
  const sheet = el('div', { class: 'nrl-screen nrl-build-menu' });
  function setLayout(): void {
    const cards = layout === 'cards';
    list.classList.toggle('nrl-build-card-grid', cards);
    sheet.toggleAttribute('data-screen-action-bar', cards);
    if (cards) {
      browser.replaceChildren(head, list);
      sheet.replaceChildren(browser, cardBar);
    } else sheet.replaceChildren(head, list);
  }
  setLayout();
  render();
  // Money moves under an open menu (a week advanced from the dock): re-price the tiles.
  const off = bus.on('state:changed', () => { if (sheet.isConnected) render(); });
  openScreen(sheet, off, 'build');
}

/**
 * Open the card for a placed facility (3b), on the right so the building stays
 * in view: no dimmed screen behind it, so the grounds beside it still take taps
 * (another building opens its own card). Closed by its ✕, a sheet opening from
 * the dock, or a match.
 */
export function openFacilityPopup(facility: PlacedFacility): void {
  if (facility.defId === 'grandstand') {
    openStadiumPopup();
    return;
  }
  const def = FACILITY_CATALOG[facility.defId];
  ensureBuildStyles();

  const card = el('div', { class: 'nrl-facility-popup', attrs: { 'data-facility-popup': facility.id } });
  card.append(renderFacilityBody(facility, def));
  // An upgrade redraws the card with the next level's Upgrade in the same spot, and has no Undo (#598).
  guardDoubleTap(card);
  // cut: the card rises by itself (nrl-sheet-up below), so it takes no dialog's entrance as well (#606).
  openModal(card, { class: 'nrl-facility-modal', cut: true, floating: true }).classList.add('nrl-facility-backdrop');
}

/** The stadium grows in its own place. The saved Grandstand still owns the gate. */
export function openStadiumPopup(scene: GroundsSceneLike | null = activeGroundsScene()): void {
  ensureBuildStyles();
  const card = el('div', { class: 'nrl-facility-popup', attrs: { 'data-stadium-popup': '' } });
  guardDoubleTap(card);
  let preview = false;
  const draw = () => {
    const state = getState();
    const stand = state.facilities.find(f => f.defId === 'grandstand');
    const level = stand?.level ?? 0;
    const x = button('✕', closeModal, { class: 'nrl-screen-x nrl-facility-close' });
    x.setAttribute('aria-label', 'Close');
    const body = el('div', { class: 'nrl-facility-body' },
      el('div', { class: 'nrl-facility-head' }, el('h2', { class: 'nrl-facility-name', text: 'Home stadium' }), x),
      el('p', { text: `${STADIUM_TIERS[level]} · ${ECON.CAPACITY[level].toLocaleString('en-AU')} capacity` }));
    card.replaceChildren(body);
    if (level === 3) {
      body.append(el('p', { class: 'nrl-facility-max', text: 'Fully upgraded' }));
      return;
    }
    const next = (level + 1) as 1 | 2 | 3;
    const def = FACILITY_CATALOG.grandstand;
    const price = buildPriceView(state, def, next);
    const blocked = !stand && !isFacilityOpen(state, def.id)
      ? unlockReason(def.id, state)
      : state.money < price.price ? `Need ${fmtMoney(price.price - state.money)} more` : null;
    const previewButton = button(preview ? 'Show current stadium' : 'Preview next tier', () => {
      preview = !preview;
      scene?.previewStadium?.(preview ? next : null);
      draw();
      card.querySelector<HTMLButtonElement>('[data-stadium-preview]')?.focus();
    }, { class: 'nrl-btn-outline' });
    previewButton.setAttribute('data-stadium-preview', '');
    const upgrade = button(`Upgrade · ${fmtMoney(price.price)}`, () => {
      preview = false;
      scene?.previewStadium?.(null);
      if (stand) upgradeFacility(stand.id);
      else buildFacility('grandstand', STADIUM_SITE.x, STADIUM_SITE.y);
      draw();
    }, { class: 'nrl-btn-primary' });
    upgrade.disabled = blocked !== null;
    upgrade.setAttribute('data-stadium-upgrade', '');
    body.append(
      el('div', { class: 'nrl-facility-box nrl-facility-next' },
        el('span', { class: 'nrl-facility-box-tag', text: 'Next tier' }),
        el('strong', { text: STADIUM_TIERS[next] }),
        el('span', { text: `${ECON.CAPACITY[next].toLocaleString('en-AU')} capacity` }),
        ...(price.was === null ? [] : [buildCostEl(price)])),
      el('div', { class: 'nrl-facility-actions' }, previewButton, upgrade),
      ...(blocked ? [el('p', { class: 'nrl-facility-why', text: blocked })] : []));
  };
  openModal(card, {
    class: 'nrl-facility-modal', cut: true, floating: true, onRemove: () => scene?.previewStadium?.(null),
  }).classList.add('nrl-facility-backdrop');
  draw();
}

/**
 * "See coach calls" (the Coach's Office's tile and card): opens the Coach calls
 * page. On a tile that is itself a button, so its tap and Enter stop here.
 */
function seeCallsButton(): HTMLButtonElement {
  const b = button('See coach calls ▸', () => {
    closeModal();
    openCoachCallsScreen();
  }, { class: 'nrl-build-calls' });
  b.setAttribute('data-see-calls', '');
  b.addEventListener('click', (e) => e.stopPropagation());
  b.addEventListener('keydown', (e) => e.stopPropagation());
  return b;
}

/** "▬▬▭ LEVEL 2 of 3" (SuperCOOKED 21). */
function levelPips(level: number): HTMLElement {
  const pips = el('span', { class: 'nrl-facility-pips', attrs: { 'aria-hidden': 'true' } });
  for (let i = 1; i <= 3; i++) pips.append(el('i', i <= level ? { class: 'nrl-facility-pip-on' } : {}));
  return el('div', { class: 'nrl-facility-level', attrs: { 'aria-label': `Level ${level} of 3` } },
    pips, el('span', { class: 'nrl-facility-level-text', text: `Level ${level} of 3` }));
}

/**
 * One of the card's level boxes (SuperCOOKED 21): a training facility's XP boost as the big figure and the
 * rest of its line under it; anything else, its whole line. Its line is the same blurb the card always showed.
 */
function levelBox(def: FacilityDef, level: 1 | 2 | 3, tag: string, next: boolean): HTMLElement {
  const s = getState();
  const loop = clubLoopOn(s);
  const blurb = facilityBlurb(def, { level, tier: matchIncomeTier(s), reputation: s.reputation, officeLevel: coachsOfficeLevel(s), loop });
  // The club loop (#965): the big figure is the week's production, the line the drills and the rest.
  const made = loop && def.production ? def.production : null;
  if (loop) {
    return el('div', { class: next ? 'nrl-facility-box nrl-facility-next' : 'nrl-facility-box', attrs: { 'data-facility-loop': '' } },
      el('span', { class: 'nrl-facility-box-tag', text: tag }),
      ...(made ? [el('span', { class: 'nrl-facility-box-big' }, currencyAmount(made.currency, made.weekly[level - 1], { suffix: ' a week', attr: 'data-facility-production' }))] : []),
      el('p', { class: next ? 'nrl-facility-box-text' : 'nrl-facility-box-text nrl-facility-blurb',
        text: made ? blurb.replace(/^Makes \d+ \w+ a week\.?\s*/, '') : blurb }));
  }
  const xp = def.training ? `+${Math.round(PROGRESSION.FACILITY_XP_BONUS * LEVEL_MULT[level - 1] * 100)}% XP` : null;
  // The big figure says the boost; the line keeps the cap and whatever else the facility does.
  const rest = xp ? blurb.replace(/^\+\d+% XP \(total cap (\d+)%\)\.?\s*/, (_m, cap: string) => `Training boost (total cap ${cap}%). `).trim() : blurb;
  return el('div', { class: next ? 'nrl-facility-box nrl-facility-next' : 'nrl-facility-box' },
    el('span', { class: 'nrl-facility-box-tag', text: tag }),
    ...(xp ? [el('span', { class: 'nrl-facility-box-big', text: xp })] : []),
    el('p', { class: next ? 'nrl-facility-box-text' : 'nrl-facility-box-text nrl-facility-blurb', text: rest }));
}

/** Point the first Paddock drill at the bank the coach actually has. */
function paddockDrill(facility: PlacedFacility): HTMLElement {
  const drill = drillDef('chaseTheUte')!;
  const club = drillClub(getState());
  const { cost } = drillPriceView(drill, club);
  const bank = club.balance.electrolytes;
  const price = `${cost.electrolytes} Protein per session`;
  const text = bank >= cost.electrolytes ? `Bank covers ${drill.name}: ${price}.`
    : `${drill.name} costs ${price}. Bank: ${bank}.`;
  const link = button('Open Drills', () => { closeModal(); openDrillsScreen(() => { closeScreen(); openFacilityPopup(facility); }, drill.id, 'Paddock'); }, { class: 'nrl-btn-outline nrl-build-calls' });
  link.setAttribute('data-paddock-drills', '');
  return el('div', { attrs: { 'data-paddock-training': '' } }, el('p', { class: 'nrl-facility-box-text', text }), link);
}

function renderFacilityBody(facility: PlacedFacility, def: FacilityDef): HTMLElement {
  const money = getState().money;
  const atMax = facility.level >= 3;
  const nextLevel = (facility.level + 1) as 1 | 2 | 3;
  const cost = atMax ? 0 : buildPrice(getState(), def, nextLevel);
  const affordable = !atMax && money >= cost;

  const container = el('div', { class: 'nrl-facility-body' });
  // Running cost now, and what the next level would cost to run (N6).
  const upkeepText = 'No recurring upkeep';
  const x = button('✕', () => closeModal(), { class: 'nrl-screen-x nrl-facility-close' });
  x.setAttribute('aria-label', 'Close');
  container.append(
    el('div', { class: 'nrl-facility-head' }, el('h2', { class: 'nrl-facility-name', text: def.name }), x),
    levelPips(facility.level),
    el('div', { class: 'nrl-facility-info' },
      // Now and the next level side by side (SuperCOOKED 21); at L3, now alone.
      el('div', { class: 'nrl-facility-boxes' },
        levelBox(def, facility.level as 1 | 2 | 3, 'Now', false),
        ...(atMax ? [] : [levelBox(def, nextLevel, `Level ${nextLevel}`, true)])),
      el('div', { class: 'nrl-facility-upkeep', text: upkeepText }),
      ...(def.id === 'coachsOffice' ? [seeCallsButton()] : []),
      ...(def.id === 'trainingPaddock' && clubLoopOn(getState()) ? [paddockDrill(facility)] : [])),
  );

  const actions = el('div', { class: 'nrl-facility-actions' });
  if (def.id === 'sponsorBoard' && clubLoopOn(getState())) {
    const sponsors = button('Open Sponsors', () => bus.emit('ui:openScreen', { id: 'sponsors' }), { class: 'nrl-btn-outline' });
    sponsors.setAttribute('data-open-sponsors', '');
    actions.append(sponsors);
  }
  if (atMax) {
    actions.append(el('div', { class: 'nrl-facility-max', text: 'Fully upgraded · L3' }));
  } else {
    const upBtn = button(
      `Upgrade to L${nextLevel} · ${fmtMoney(cost)}`,
      () => {
        if (!upgradeFacility(facility.id)) return;
        // Re-render the popup body against the new state.
        const updated = getState().facilities.find((f) => f.id === facility.id);
        if (updated) {
          const parent = container.parentElement;
          const fresh = renderFacilityBody(updated, def);
          if (parent) parent.replaceChild(fresh, container);
        }
      },
      { class: 'nrl-btn-primary nrl-facility-upgrade' },
    );
    actions.append(upBtn);
    // Disabled stays visible and says why.
    if (!affordable) {
      upBtn.disabled = true;
      actions.append(el('div', { class: 'nrl-facility-why', text: `Need ${fmtMoney(cost - Math.max(0, money))} more to upgrade` }));
    }
  }

  // Move / Demolish (#78).
  const fee = moveFee(def);
  const refund = demolishRefund(def, facility.level, facility.constructionSpend ?? 0);
  const moveBtn = button(`Move · ${fmtMoney(fee)}`, () => {
    if (getState().money < fee) return;
    closeModal();
    activeGroundsScene()?.enterMoveMode(facility.id);
  }, { class: 'nrl-facility-move' });
  if (money < fee || !activeGroundsScene()) moveBtn.disabled = true;

  // One tap: the toast's 5-second Undo puts it back (#370; it replaced the "Really demolish?" tap).
  // Written in caps here, so the money keeps its small k (3b: "DEMOLISH +$9k").
  const demoBtn = button(`DEMOLISH +${fmtMoneyShort(refund, { places: 1 })}`, () => {
    demolishWithUndo(facility.id);
    closeModal();
  }, { class: 'nrl-btn-danger nrl-facility-demolish' });
  demoBtn.title = `Refunds ${fmtMoney(refund)}; Undo for 5 seconds`;

  actions.append(el('div', { class: 'nrl-facility-row' }, moveBtn, demoBtn));
  if (money < fee) actions.append(el('div', { class: 'nrl-facility-why', text: `Need ${fmtMoney(fee - Math.max(0, money))} more to move` }));
  container.append(actions);
  return container;
}

// ── Styles (injected once, beside the shared kit in ui/dom.ts) ─────────────

const BUILD_STYLE_ID = 'nrl-build-styles';

function ensureBuildStyles(): void {
  if (typeof document === 'undefined') return;
  ensureStyles();
  ensureLoopStyles();
  if (document.getElementById(BUILD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BUILD_STYLE_ID;
  style.textContent = BUILD_CSS;
  document.head.appendChild(style);
}

export const BUILD_CSS = `
/* SuperCOOKED 22: the Build sheet. Three tiles across on ringed panels; only the grid scrolls. */
.nrl-build-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  align-content: start;
}
@media (max-width: 600px) { .nrl-build-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1100px) { .nrl-build-list { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.nrl-build-menu .nrl-screen-tools { overflow: visible; flex-wrap: wrap; justify-content: flex-end; }
.nrl-build-menu .nrl-screen-tools > :first-child { margin-left: 0; }
.nrl-build-menu .nrl-seg > .nrl-btn { min-height: 44px; min-width: 44px; padding-inline: 10px; }
@media (min-width: 601px) {
  .nrl-build-menu .nrl-screen-tools { min-width: max-content; }
}
@media (min-width: 601px) and (max-height: 380px) {
  .nrl-build-menu .nrl-screen-head { margin-bottom: 2px; }
  .nrl-build-menu .nrl-seg { padding-block: 0; }
}
@media (max-width: 600px) {
  .nrl-build-menu .nrl-screen-head { flex-wrap: wrap; gap: 4px 8px; }
  .nrl-build-menu .nrl-screen-titles { width: 100%; }
  .nrl-build-menu .nrl-screen-tools { justify-content: flex-start; }
}
.nrl-build-browser { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-build-card-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(148px, 100%), 148px));
  gap: 16px 12px; align-items: start; overflow: visible; padding: 16px 8px 8px;
}
.nrl-build-card-slot { display: grid; gap: 4px; min-width: 0; }
.nrl-build-card-slot .nrl-cardpart-body { grid-template-columns: minmax(0, 1fr); }
.nrl-build-card-slot .nrl-cardpart-facts .nrl-loop-amount { max-width: 100%; align-items: baseline; }
.nrl-build-card-slot .nrl-cardpart-facts .nrl-loop-label { min-width: 0; white-space: normal; }
.nrl-build-card-slot .nrl-cardpart[data-built] .nrl-cardpart-band { background: var(--nrl-cardpart-band-fill); color: var(--nrl-ink); }
.nrl-build-card-slot .nrl-cardpart[data-built] .nrl-cardpart-picture { filter: none; }
.nrl-build-card-slot [data-built] .nrl-cardpart-promise,
.nrl-build-card-slot [data-built] .nrl-cardpart-reason { color: var(--nrl-pos); }
@media (max-height: 450px) {
  .nrl-build-card-slot .nrl-cardpart { --nrl-cardpart-height: 188px; }
}
@media (max-height: 400px) {
  .nrl-build-card-slot .nrl-cardpart { --nrl-cardpart-height: 164px; --nrl-cardpart-picture: 70px; }
  /* At Normal text a whole card has to fit while the "Add to Home Screen" notice lifts the sheet,
     or the tutorial can't ring it. The level goes on the band, and "One only" is dropped: every
     building is, and the description says so. */
  .nrl-build-card-slot .nrl-cardpart-caption {
    position: absolute; inset-block-start: 0; inset-inline-end: 0; block-size: 22px; padding: 0 8px; background: none; border: 0;
  }
  .nrl-build-card-slot .nrl-cardpart-caption > .nrl-cardpart-tag { display: none; }
  .nrl-build-card-slot .nrl-cardpart:is([data-built], :not([data-state])) .nrl-cardpart-pips > span { border-color: var(--nrl-ink); background: none; }
  .nrl-build-card-slot .nrl-cardpart:is([data-built], :not([data-state])) .nrl-cardpart-pips > [data-pip="on"] { background: var(--nrl-ink); }
}
@media (max-height: 350px) {
  .nrl-build-card-slot .nrl-cardpart { --nrl-cardpart-picture: 52px; }
}
.nrl-build-bar[hidden] { display: none; }
.nrl-build-bar {
  flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
  padding: 6px 8px; margin-top: 4px; background: var(--nrl-ink); border-radius: 10px;
  box-shadow: inset 0 0 0 1px var(--nrl-line);
}
.nrl-build-bar-copy { flex: 1 1 14rem; min-width: 0; overflow-wrap: anywhere; }
.nrl-build-bar-detail { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; color: var(--nrl-text-2); font-size: .6875rem; }
.nrl-build-bar-actions { margin-left: auto; display: flex; gap: 6px; }
.nrl-build-bar-actions .nrl-btn { min-width: 44px; min-height: 44px; }
.nrl-build-row {
  pointer-events: auto;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  background: var(--nrl-panel);
  box-shadow: inset 0 0 0 1px var(--nrl-line);
  border-radius: 12px;
  padding: 8px 12px;
  box-sizing: border-box;
  transition: background-color var(--nrl-dur-press) ease;
}
@media (hover: hover) and (pointer: fine) { .nrl-build-row:hover:not(.nrl-build-row-disabled) { background: var(--nrl-raised-hover); } }
.nrl-build-row:active:not(.nrl-build-row-disabled) { background: var(--nrl-raised-hover); }
.nrl-build-row:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-build-row-disabled { cursor: default; opacity: 0.55; }
.nrl-build-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.nrl-build-title { font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; letter-spacing: 0.04em; line-height: 1.15; text-transform: uppercase; min-width: 0; }
.nrl-build-cost { font-family: var(--nrl-f-num); font-size: 0.8125rem; font-weight: 700; color: var(--nrl-accent); white-space: nowrap; }
.nrl-build-was { font-weight: 400; color: var(--nrl-muted, inherit); opacity: 0.7; text-decoration: line-through; }
/* The whole line, never clamped: it is the only place a facility's effect reads before you pay (#740 review). */
.nrl-build-blurb { font-size: 0.8125rem; line-height: 1.3; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-build-meta { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-build-meta.nrl-build-why { color: var(--nrl-neg); }
.nrl-build-meta.nrl-build-why.nrl-build-built { color: var(--nrl-pos); }
/* The Coach's Office's way to the Coach calls page: a 44px link-style button at the foot of its tile and card. */
.nrl-btn.nrl-build-calls {
  align-self: flex-start; min-height: 44px; padding: 0 10px; margin-top: 2px;
  background: transparent; box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-accent);
  font-size: 0.875rem; text-transform: none; letter-spacing: 0.02em; white-space: normal; text-align: left;
}
/* An unaffordable Coach's Office still opens the page: its tile dims all but the button. */
.nrl-build-row-disabled:has(.nrl-build-calls) { opacity: 1; }
.nrl-build-row-disabled:has(.nrl-build-calls) > :not(.nrl-build-calls) { opacity: 0.55; }

/* SuperCOOKED 21: the facility card, on the right so the building stays in view. No dim and
   no catch-all behind it: taps beside it reach the grounds. */
.nrl-modal-backdrop.nrl-facility-backdrop { pointer-events: none; background: transparent; }
.nrl-facility-backdrop .nrl-modal.nrl-facility-modal {
  pointer-events: auto;
  position: fixed;
  top: calc(12px + var(--nrl-safe-t));
  right: calc(12px + var(--nrl-safe-r));
  bottom: calc(var(--nrl-nav-h, 0px) + 12px);
  width: 330px;
  max-width: calc(100vw - 24px);
  max-height: 440px;
  border-radius: 16px;
  background: var(--nrl-sheet);
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  padding: 14px 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-facility-popup { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.nrl-facility-body { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; }
.nrl-facility-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: 0 0 auto; }
.nrl-modal .nrl-facility-name { margin: 0; font-family: var(--nrl-f-label); font-size: 1.5rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; min-width: 0; }
.nrl-facility-head .nrl-screen-x { position: relative; top: auto; right: auto; flex: 0 0 auto; }
.nrl-facility-level { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.nrl-facility-pips { display: inline-flex; gap: 4px; }
.nrl-facility-pips i { width: 34px; height: 7px; border-radius: 4px; background: var(--nrl-line); }
.nrl-facility-pips i.nrl-facility-pip-on { background: var(--nrl-text); }
.nrl-facility-level-text { font-family: var(--nrl-f-num); font-size: 0.6875rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--nrl-text-2); }
/* Now and the next level, and the upkeep line, scroll if a long line meets a short phone. */
.nrl-facility-info { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; }
.nrl-facility-boxes { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
.nrl-facility-box { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 8px 10px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-facility-box.nrl-facility-next { box-shadow: inset 0 0 0 1px rgba(20, 195, 142, 0.45); }
.nrl-facility-box-tag { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-facility-next .nrl-facility-box-tag { color: var(--nrl-pos); }
.nrl-facility-box-big { font-family: var(--nrl-f-display); font-size: 1.375rem; line-height: 1.1; color: var(--nrl-text); }
.nrl-facility-next .nrl-facility-box-big { color: var(--nrl-pos); }
.nrl-facility-box-text { margin: 0; font-size: 0.75rem; line-height: 1.35; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-facility-upkeep { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-facility-actions { display: flex; flex-direction: column; gap: 6px; flex: 0 0 auto; }
.nrl-btn.nrl-facility-upgrade { width: 100%; min-height: 44px; font-size: 1.0625rem; border-radius: 10px; }
.nrl-facility-max {
  min-height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 10px;
  background: var(--nrl-panel); color: var(--nrl-pos);
  font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
}
.nrl-facility-why { font-size: 0.75rem; color: var(--nrl-neg); text-align: center; }
.nrl-facility-row { display: flex; flex-wrap: wrap; gap: 6px; }
/* Side by side while both labels fit; a larger text size (#371) puts DEMOLISH under MOVE rather than cut it. */
.nrl-facility-row .nrl-btn { flex: 1 1 auto; min-width: 0; min-height: 44px; font-size: 1rem; padding: 0 8px; border-radius: 10px; white-space: nowrap; }
.nrl-btn.nrl-facility-demolish { text-transform: none; }
`;
