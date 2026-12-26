import { sideNeeds, signingEffect } from '../../systems/recruitNeeds';
import { RECRUIT_NEEDS_CSS, effectView, needsStrip } from '../recruitNeedsView';
import { careerActionClock } from '../../core/season';
import { missionFinds } from '../../systems/playerCareer';
// src/ui/screens/recruit.ts — free-agency browser screen (BAK-179, WU-9; SuperCOOKED 34).
// Renders the available free agents as a table, filtered by position group, each with
// his face, age, traits or what he grows to, stars, fee and cap, and SIGN inline.
// Built on the DOM UI kit (src/ui/dom.ts). No Phaser imports.

import { el, button, closeModal, guardDoubleTap, hintScroll, openModal, openScreen, RAIL_QUERY, segmented } from '../dom';
import { getState, stateInstallation, type GameState, type Player } from '../../core/state';
import { headlineTrait, traitLabel } from '../../data/traits';
import { bus } from '../../core/events';
import { RECRUIT_VIEW_KEY } from '../../core/storageKeys';
import { cardsListSwitch, layoutPref, type CardsList } from '../layoutPref';
import { POSITION_GROUPS, overallRating, playerStars, positionLabel, type PositionGroup } from '../../data/player';
import { portraitDataUrl, TRAINING_KIT } from '../../art/portrait';
import { ensurePartsStyles, starsEl } from '../parts';
import {
  scoutFeeDiscount, signingFee, signingFeeBasis, weeksToPoolRefresh,
} from '../../systems/freeagency';
import { commitment, leastSalaryDemand, publishedCap, salaryDemand } from '../../systems/cap';
import type { Role } from '../../data/promises';
import { openRolePicker } from '../rolePicker';
import { signWithUndo } from '../../systems/undo';
import { heightText } from '../../systems/growth';
import { academyLevel } from '../../systems/youth';
import { importCountText, importRoom, importSpotText, importsFullText, importsIn, IMPORT_SPOTS } from '../../data/imports';
import { SQUAD_CAP } from '../../config';
import { openPlayerPage } from './player';
import { squadTabs } from './squad';
import { fitBarText, positionWord, recruitPools, type RecruitView } from '../recruitShortlist';
import { animateCardUi, cardMotionAvailable, cardMotionLayer, cardSnapshot, placeCardMotionPiece, takeCardMotion } from '../cardMotion';
import { RECRUIT_SIGN_MOTION } from '../tokens';
import { isFacilityOpen, unlockReason } from '../../systems/unlocks';
import { weeklyIncome } from '../../systems/economy';
import { fmtMoney, fmtMoneyShort } from '../../utils/money';
import { clubLoopOn } from '../../systems/clubLoop';
import { REFRESH_PRICE_STEP, refreshesUsed, refreshNewFaces, refreshPrice, scoutOfficeLevel, type RefreshPreview } from '../../systems/recruitRefresh';
import { captureRefreshPreview, confirmRefresh, refreshHeldProblem } from '../../systems/recruitRefreshCommit';
import { currencyAmount, ensureLoopStyles } from '../clubLoop';
import { ensureDrillStyles } from './drills';
import { cardFace, ensureCardPartStyles, type CardPrice } from '../cards';
import { popMenu, type PopItem } from '../anchoredMenu';
import { ensurePlayerTableStyles, fitChips, gridHead, posShort, tableRow, traitChips, importChip } from '../playerTable';

const STYLE_ID = 'nrl-recruit-styles';

function ensureRecruitStyles(): void {
  const shared = ensurePlayerTableStyles();
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = RECRUIT_CSS;
  // Keep Recruit at the shared sheet's cascade position, even when another screen opened first.
  shared.after(style);
}

const RECRUIT_CSS = `
.nrl-chip-academy { color: var(--nrl-accent); }
/* SuperCOOKED 34 Recruit: face · PLAYER (name, then age and traits) · POS · RATING · FEE · CAP / SEASON · action. */
.nrl-recruit { --nrl-recruit-cols: 36px minmax(0, 1fr) 2.75rem 5.25rem 4.75rem 5.25rem 6.5rem; }
.nrl-recruit .nrl-grid-head, .nrl-recruit .nrl-row { grid-template-columns: var(--nrl-recruit-cols); column-gap: 8px; }
@media (max-width: 760px) { .nrl-recruit { --nrl-recruit-cols: 30px minmax(0, 1fr) 2.25rem 4.6rem 4.25rem 4.5rem 6rem; } .nrl-recruit .nrl-grid-head, .nrl-recruit .nrl-row { column-gap: 5px; } }
html[data-text-size] .nrl-recruit { --nrl-recruit-cols: 30px minmax(0, 1fr) 2.6rem 4.4rem 4.5rem 4.5rem 6.5rem; }
.nrl-recruit .nrl-grid-head { font-size: 0.6875rem; height: 16px; }
.nrl-recruit .nrl-row { min-height: 44px; box-sizing: border-box; }
/* The header (docs/specs/recruit-redesign.md §1): two short rows. Squad / Recruit, the position filter and the
   gauges; then Upgrades / Can sign / All, when the pool changes, and the tools on the right. A row wraps
   rather than cut a control off (Large text, a narrow phone); the filter may scroll sideways (#611). */
.nrl-recruit-head { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; margin-bottom: 4px; container: recruit-head / inline-size; }
.nrl-recruit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.nrl-recruit .nrl-sq-tabs { flex-shrink: 0; }
.nrl-recruit-gauges, .nrl-recruit-tools { margin-left: auto; flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px 8px; }
.nrl-recruit-gauges { gap: 4px 14px; }
.nrl-recruit-gauge { display: flex; flex-direction: column; gap: 3px; min-width: 7.25rem; }
.nrl-recruit-gauge-label { display: flex; justify-content: space-between; align-items: baseline; gap: 8px;
  font: 600 0.625rem/1.2 var(--nrl-f-label); letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-recruit-gauge-label > b { font: 600 0.6875rem/1.2 var(--nrl-f-num); letter-spacing: 0; text-transform: none; color: var(--nrl-text); }
.nrl-recruit-gauge-bar { display: block; height: 5px; border-radius: 3px; background: var(--nrl-button); overflow: hidden; }
.nrl-recruit-gauge-bar > em { display: block; height: 100%; border-radius: 3px; background: var(--nrl-pos); }
.nrl-recruit-gauge[data-recruit-squad] .nrl-recruit-gauge-bar > em { background: #4aa3ff; }
/* Cap room under about a quarter of the cap: amber. */
.nrl-recruit-gauge[data-tight] .nrl-recruit-gauge-bar > em { background: #ffcf4a; }
.nrl-recruit-gauge[data-tight] .nrl-recruit-gauge-label > b { color: #ffcf4a; }
/* Which players, each with its count. */
.nrl-recruit-which { flex: 0 0 auto; }
.nrl-recruit-which > .nrl-btn { padding: 0 10px; white-space: nowrap; }
.nrl-recruit-which-count { margin-left: 5px; font: 500 0.6875rem/1 var(--nrl-f-num); opacity: 0.7; }
.nrl-recruit-discovery { flex: 1 1 0; min-width: 0; font-size: 0.75rem; color: var(--nrl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-recruit .nrl-recruit-head .nrl-btn { min-height: 44px; min-width: 44px; }
.nrl-recruit-tools > .nrl-btn { padding: 0 12px; border-radius: 8px; }
.nrl-recruit .nrl-recruit-layout { flex: 0 0 auto; }
.nrl-recruit .nrl-recruit-layout > .nrl-btn { min-width: 44px; padding: 0 8px; font-size: 1rem; letter-spacing: 0; }
@media (max-width: 539px) {
  .nrl-recruit .nrl-recruit-groups { flex: 1 1 100%; }
  /* Larger text: the filter and Upgrades / Can sign / All wrap rather than scroll a choice away. */
  .nrl-recruit .nrl-recruit-head .nrl-seg { flex-wrap: wrap; overflow: visible; max-width: 100%; box-sizing: border-box; }
  .nrl-recruit .nrl-recruit-head .nrl-seg > .nrl-btn { padding: 0 8px; }
  .nrl-recruit-gauges, .nrl-recruit-tools { margin-left: 0; flex: 1 1 100%; min-width: 0; justify-content: flex-start; }
  .nrl-recruit-discovery { flex-basis: 100%; }
  .nrl-recruit-tools > .nrl-btn.nrl-recruit-scouts { white-space: normal; text-align: center; }
}
/* A small phone held sideways (667 wide), a notch's safe area or Large text: the same two
   rows, tighter. When the pool changes goes to the All count's title; the scouts' button
   wraps its second line. */
@container recruit-head (max-width: 760px) {
  .nrl-recruit-row { gap: 4px 6px; }
  .nrl-recruit .nrl-recruit-head .nrl-seg > .nrl-btn { padding: 0 8px; letter-spacing: 0.04em; }
  .nrl-recruit .nrl-recruit-head .nrl-recruit-which-count { margin-left: 3px; }
  .nrl-recruit-gauges { gap: 4px 10px; }
  .nrl-recruit-gauge { min-width: 4.5rem; }
  .nrl-recruit-gauge-label { flex-direction: column; align-items: flex-start; gap: 1px; letter-spacing: 0.04em; }
  .nrl-recruit-discovery { display: none; }
  .nrl-recruit-tools { gap: 4px 6px; }
  .nrl-recruit-tools > .nrl-btn { padding: 0 8px; }
  .nrl-recruit-tools > .nrl-btn.nrl-recruit-scouts { max-width: 8.5rem; padding: 2px 6px; white-space: normal; text-align: center; }
}
@container recruit-head (max-width: 550px) {
  .nrl-recruit-row { gap: 2px 4px; }
  .nrl-recruit-gauges { gap: 4px; }
  .nrl-recruit-gauge { min-width: 3.7rem; }
  .nrl-recruit .nrl-recruit-head .nrl-seg > .nrl-btn { padding-inline: 4px; letter-spacing: 0.02em; }
  .nrl-recruit-tools { gap: 4px; }
  .nrl-recruit-tools > .nrl-btn { padding-inline: 4px; }
  .nrl-recruit-tools > .nrl-btn.nrl-recruit-scouts { max-width: 6.5rem; }
}
@media ${RAIL_QUERY} and (max-width: 740px) {
  html:root .nrl-recruit { --nrl-recruit-cols: 28px minmax(0, 1fr) 36px 3.7rem 3.15rem 3.35rem 5rem; }
  .nrl-recruit .nrl-grid-head, .nrl-recruit .nrl-row { column-gap: 4px; }
  .nrl-recruit-name { gap: 3px; }
  .nrl-recruit-name > .nrl-row-name { min-width: min(3em, 100%); }
}
/* The fit line (§3): green when he'd start, gold when he grows, plain for depth, muted when he adds nothing. */
.nrl-recruit-fit { font-size: 0.6875rem; line-height: 1.25; font-weight: 600; color: var(--nrl-text-2); }
.nrl-recruit-fit[data-fit="starts"] { color: var(--nrl-pos); }
.nrl-recruit-fit[data-fit="grows"] { color: #ffcf4a; }
.nrl-recruit-fit[data-fit="bench"] { color: var(--nrl-muted); font-weight: 500; }
.nrl-recruit-face { width: 28px; height: 32px; border-radius: 6px; background: var(--nrl-raised); image-rendering: auto; }
.nrl-recruit-who { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.nrl-recruit-name { display: flex; align-items: center; gap: 6px; min-width: 0; }
.nrl-recruit-name > .nrl-row-name { flex: 0 1 auto; min-width: 3em; overflow: hidden; text-overflow: ellipsis; font-size: 0.875rem; font-weight: 600; }
.nrl-recruit-line { font-size: 0.6875rem; color: var(--nrl-muted); padding-right: 0; }
${RECRUIT_NEEDS_CSS}
.nrl-recruit-reach { font-size: 0.6875rem; color: var(--nrl-neg); white-space: normal; }
.nrl-recruit .nrl-row .nrl-num { font-size: 0.75rem; }
.nrl-recruit .nrl-recruit-fee { font-weight: 700; }
/* The position filter: All, then each group (SuperCOOKED 34); the counts are on Upgrades / Can sign / All. */
.nrl-recruit-groups { flex: 0 1 auto; min-width: 0; }
.nrl-recruit-groups > .nrl-btn { padding: 0 11px; font-size: 0.875rem; white-space: nowrap; }
@media (max-width: 760px) { .nrl-recruit-groups > .nrl-btn { padding: 0 8px; font-size: 0.8125rem; } }
.nrl-recruit-scouts-help { font: 600 0.625rem/1.1 var(--nrl-f-body); color: var(--nrl-text-2); letter-spacing: 0; text-transform: none; }
.nrl-recruit-scouts-help[hidden] { display: none; }
/* SEND THE SCOUTS (#994), beside Sort: its label, then the price, or why it can't go (.nrl-btn-why). */
.nrl-recruit-tools > .nrl-btn.nrl-recruit-scouts { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 2px 10px; line-height: 1.1; }
.nrl-recruit-scouts-price { display: inline-flex; font-family: var(--nrl-f-body); font-size: 0.6875rem; font-weight: 600; letter-spacing: 0; text-transform: none; }
.nrl-recruit-scouts-price[hidden] { display: none; }
@container recruit-head (max-width: 550px) {
  .nrl-recruit-tools > .nrl-btn.nrl-recruit-scouts { padding-inline: 4px; max-width: 5.25rem; }
  .nrl-recruit-scouts-price { min-width: 0; max-width: 100%; }
  .nrl-recruit-scouts-price .nrl-loop-amount { flex-wrap: wrap; justify-content: center; gap: 1px 3px; max-width: 100%; }
  .nrl-recruit-scouts-price .nrl-loop-label { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .nrl-recruit-tools > [data-sort-menu] { min-width: 44px; font-size: 0.75rem; }
  .nrl-recruit .nrl-recruit-layout > .nrl-btn { padding-inline: 4px; }
  .nrl-recruit-which > .nrl-btn { font-size: 0.75rem; }
}
/* A face the scouts just brought: marked until the screen closes. */
.nrl-chip-new { color: var(--nrl-pos); }
/* A Bush Bus recruit (#998): who found him, by surname so the name keeps its room. The name gives way
   first (to its 3em); then the chip cuts with an ellipsis rather than leave the name cell. */
.nrl-recruit-name > .nrl-chip-found { color: var(--nrl-accent); white-space: nowrap; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* So large the chip's share is under a layout unit until the name is at its floor (a share would cut it). */
.nrl-recruit-name-found > .nrl-row-name { flex-shrink: 100000; }
.nrl-scouts-line { margin: 0; font-size: 0.875rem; line-height: 1.35; color: var(--nrl-text-2); flex: 0 0 auto; }
/* 956×330: the column heads (decorative; each cell says what it is) give their line to a fourth row. */
@media (max-height: 340px) {
  .nrl-recruit .nrl-grid-head { display: none; }
  .nrl-recruit .nrl-screen-head { margin-bottom: 0; }
}
/* Written in caps already, so a sum keeps its small k ("NEED $18k"). */
.nrl-row .nrl-row-action { min-height: 36px; min-width: 0; width: 100%; padding: 0 6px; border-radius: 8px; font-size: 0.875rem; text-transform: none; }
/* #389: a finger's height on a touch screen; the row is 44 tall already. */
@media (pointer: coarse) { .nrl-row .nrl-row-action { min-height: 44px; } }
/* Can't sign: the label says why (NEED $18k, SQUAD FULL), raised and amber, not faded (SuperCOOKED 34). */
.nrl-row .nrl-row-action:disabled { background: var(--nrl-raised); color: var(--nrl-neg); border-color: transparent; opacity: 1; }
.nrl-recruit-browser { flex: 1 1 auto; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; }
.nrl-recruit:not(.nrl-recruit-cards) .nrl-recruit-browser > .nrl-grid-body { overflow: visible; }
.nrl-recruit:not(.nrl-recruit-cards) .nrl-recruit-browser > .nrl-grid-head { position: sticky; top: 0; z-index: 1; background: var(--nrl-sheet); }
/* A landscape phone: the header's two rows as slim as their 44px controls allow, so List keeps four whole rows. */
@media (max-height: 480px) and (min-width: 540px) {
  .nrl-recruit-head { gap: 2px; margin-bottom: 0; }
  .nrl-recruit .nrl-recruit-head .nrl-seg { padding: 0; }
  .nrl-recruit .nrl-grid-head { height: 14px; }
}
.nrl-recruit-card-grid {
  overflow: visible; -webkit-mask-image: none; mask-image: none;
}
.nrl-recruit-card-grid .nrl-screen-empty { grid-column: 1 / -1; }
.nrl-recruit-card-grid .nrl-cardpart-band:has([data-coach-pick]) { padding-inline: 5px; column-gap: 2px; }
.nrl-recruit-card-grid .nrl-cardpart-band [data-coach-pick] {
  min-width: 0; padding: 0; background: none; color: inherit;
  font: inherit; font-size: .625rem; letter-spacing: .02em;
}
.nrl-recruit-card-badges .nrl-chip { max-width: 100%; white-space: normal; }
.nrl-recruit-card-grid .nrl-cardpart-promise { color: var(--nrl-cardpart-family); }
/* Out of reach (All only, §4): the face dims under how far off he is. */
.nrl-recruit-card-grid .nrl-cardpart[data-state="refused"] .nrl-cardpart-body { opacity: 0.55; }
/* What's left past Upgrades: a dashed tile (§2). */
.nrl-recruit-more { display: flex; flex-direction: column; justify-content: center; gap: 6px; align-self: stretch; justify-self: stretch;
  min-height: 9rem; padding: 6px; border: 1.5px dashed var(--nrl-line-2); border-radius: 12px; box-sizing: border-box; }
.nrl-recruit-more-go { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 44px; padding: 4px 6px; border: 0; border-radius: 8px;
  background: none; color: var(--nrl-text-2); font: 500 0.75rem/1.3 var(--nrl-f-body); text-align: left; text-transform: none; letter-spacing: 0;
  min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.nrl-recruit-more-go > strong { font: 700 0.875rem/1.1 var(--nrl-f-label); letter-spacing: 0.04em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-recruit-more-all { color: var(--nrl-muted); }
.nrl-recruit-list-wrap .nrl-recruit-more, .nrl-recruit:not(.nrl-recruit-cards) .nrl-recruit-more { flex-direction: row; flex-wrap: wrap; min-height: 0; margin-top: 6px; }
.nrl-recruit-gap { justify-self: center; }
/* The sign bar takes the dock's place while a card is picked (§5), and gives it back. */
.nrl-recruit-signbar {
  position: fixed; z-index: 56;
  left: calc(12px + var(--nrl-safe-l)); right: calc(12px + var(--nrl-safe-r)); bottom: max(12px, var(--nrl-safe-b));
  max-width: 1180px; margin: 0 auto; box-sizing: border-box; min-height: 64px;
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; padding: 4px 8px 4px 14px;
  border-radius: 16px; background: rgba(5, 7, 13, 0.97); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  animation: nrl-recruit-bar-in var(--nrl-dur-sheet) var(--nrl-ease-out);
}
@keyframes nrl-recruit-bar-in { from { opacity: 0; } }
.nrl-recruit-signbar[hidden] { display: none; }
#ui-root:has(> .nrl-recruit) > .nrl-dock-wrap { transition: opacity var(--nrl-dur-sheet) var(--nrl-ease-out), visibility var(--nrl-dur-sheet); }
#ui-root:has(> .nrl-recruit-cards .nrl-recruit-signbar:not([hidden])):not(:has(> .nrl-dialog-region)) > .nrl-dock-wrap { opacity: 0; visibility: hidden; }
/* Taps go to the sign bar at once, not to the dock while it fades. */
#ui-root:has(> .nrl-recruit-cards .nrl-recruit-signbar:not([hidden])):not(:has(> .nrl-dialog-region)) > .nrl-dock-wrap * { pointer-events: none; }
/* A player page over Recruit: the dock comes back and the sign bar waits underneath (Sign is on the page's Deal tab). */
#ui-root:has(> .nrl-dialog-region) > .nrl-recruit-cards .nrl-recruit-signbar { display: none; }
@media (max-height: 340px) { .nrl-recruit-signbar { bottom: max(6px, var(--nrl-safe-b)); min-height: 52px; } }
/* The words and the amounts: loose in the bar, so they wrap with its buttons; a box of their own beside the rail. */
.nrl-recruit-signbar-info { display: contents; }
/* A phone on its side (#1633): the rail stays, and the sign bar is the sheet's own foot, under the
   cards rather than over them. Its share of the sheet is capped, so its text wraps and scrolls on the
   left while Player page and Sign keep their place on the right, whole however long the lines are (#1744). */
@media ${RAIL_QUERY} {
  .nrl-recruit-signbar { position: static; flex: 0 0 auto; flex-wrap: nowrap; max-width: none; min-height: 52px; max-height: max(52px, 32%); overflow: hidden; margin: 6px 0 0; }
  .nrl-recruit-signbar-info { display: flex; flex-wrap: wrap; align-items: flex-start; align-content: flex-start; align-content: safe center; gap: inherit; flex: 1 1 0; align-self: stretch; min-width: 0; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; --nrl-scroll-fade: 14px; }
  /* What he costs comes first, so it is on show before the words wrap or scroll. */
  .nrl-recruit-signbar-deal { order: 1; }
  #ui-root:has(> .nrl-recruit-cards .nrl-recruit-signbar:not([hidden])):not(:has(> .nrl-dialog-region)) > .nrl-dock-wrap { opacity: 1; visibility: visible; }
  #ui-root:has(> .nrl-recruit-cards .nrl-recruit-signbar:not([hidden])):not(:has(> .nrl-dialog-region)) > .nrl-dock-wrap * { pointer-events: auto; }
}
.nrl-recruit-signbar-deal { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
.nrl-recruit-signbar-name { font: 700 0.875rem/1.2 var(--nrl-f-label); letter-spacing: 0.04em; text-transform: uppercase; }
.nrl-recruit-signbar-fit { font-size: 0.75rem; line-height: 1.3; font-weight: 600; color: var(--nrl-text-2); }
.nrl-recruit-signbar-fit[data-fit="starts"] { color: var(--nrl-pos); }
.nrl-recruit-amount { display: flex; flex-direction: column; gap: 1px; padding-left: 12px; border-left: 1px solid var(--nrl-line); }
.nrl-recruit-amount-label { font: 600 0.625rem/1.2 var(--nrl-f-label); letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-recruit-amount > strong { font-size: 0.9375rem; font-weight: 700; }
.nrl-recruit-amount-under { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-recruit-signbar-actions { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-left: auto; }
.nrl-recruit-signbar-actions .nrl-btn { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; min-width: 44px; padding: 0 14px; }
@media ${RAIL_QUERY} {
  .nrl-recruit-amount { padding: 0 12px 0 0; border-left: 0; border-right: 1px solid var(--nrl-line); }
  .nrl-recruit-amount-under { max-width: 8rem; } /* "cap room after $158,900" on one line */
  .nrl-recruit-signbar-actions { flex: 0 0 auto; flex-wrap: nowrap; align-items: center; }
  /* A refusal ("OVER CAP · $500 short of room") wraps in its button rather than squeeze the words out. */
  .nrl-recruit-signbar-actions .nrl-recruit-sign { max-width: 11rem; padding-block: 4px; white-space: normal; }
}
@media ${RAIL_QUERY} and (max-width: 740px) {
  .nrl-recruit-signbar { gap: 4px 6px; padding-inline: 6px; }
  .nrl-recruit-signbar-deal { flex-basis: 7rem; }
  .nrl-recruit-signbar-actions { gap: 4px; }
  .nrl-recruit-signbar-actions .nrl-btn { padding-inline: 6px; }
}
.nrl-recruit-signbar-actions .nrl-btn:disabled { background: var(--nrl-raised); color: var(--nrl-neg); opacity: 1; text-transform: none; }
/* The Recruit tutorial normally docks at the foot. Keep it clear of the selected player's actions; the promise asked over them has the foot free. */
#ui-root:has(> .nrl-recruit-cards .nrl-recruit-signbar:not([hidden])):not(:has([data-role-picker])) .nrl-tutorial-bubble[data-step="recruit"] {
  top: calc(var(--nrl-hud-h, 0px) + var(--nrl-safe-t) + 4px); bottom: auto;
}
.nrl-card-motion-signed { position: absolute; inset-inline: 10px; top: 42%; text-align: center; font: 400 1.125rem/1 var(--nrl-f-display); border-width: 2px; }
`;

// ── Recruit screen ──────────────────────────────────────────────────────────

type RecruitSort = 'gain' | 'rating' | 'fee' | 'age';
const RECRUIT_SORTS: readonly PopItem<RecruitSort>[] = [
  { id: 'gain', label: 'Gain', title: 'Biggest lift to your side first' },
  { id: 'rating', label: 'OVR', title: 'Best first' }, { id: 'fee', label: 'Fee', title: 'Cheapest first' }, { id: 'age', label: 'Age', title: 'Youngest first' },
];
/** Gain in Upgrades and Can sign, OVR in All (§2). */
const defaultSort = (view: RecruitView): RecruitSort => view === 'all' ? 'rating' : 'gain';

/** Which players (§2): what each lists, for its button's title. */
const RECRUIT_VIEWS: readonly { id: RecruitView; label: string; title: string }[] = [
  { id: 'upgrades', label: 'Upgrades', title: 'Players you can sign now who would start ahead of someone' },
  { id: 'canSign', label: 'Can sign', title: 'Everyone you can sign now' },
  { id: 'all', label: 'All', title: 'Every free agent the scouts know about' },
];

let unsub: (() => void) | null = null;

type RecruitGroup = 'all' | PositionGroup;
/** The position filter (SuperCOOKED 34): the squad list's groups. */
const RECRUIT_GROUPS: readonly { id: RecruitGroup; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'guards', label: 'Guards' }, { id: 'forwards', label: 'Forwards' }, { id: 'centres', label: 'Centres' },
];
/** Cards unless the coach picked List on this device (§7). */
const recruitLayoutPref = layoutPref<CardsList>(RECRUIT_VIEW_KEY, ['cards', 'list'], 'cards');

function signRecruit(id: string, role: Role): boolean {
  const res = signWithUndo(id, role); // "Signed …" with a 5-second Undo (#370)
  if (!res.ok) bus.emit('ui:notify', { text: signFailureText(res.reason, res.message), kind: 'info' });
  return res.ok;
}

export { growsToText } from '../recruitShortlist';

/**
 * Why a man can't be signed, and how far off he is (§4): "SQUAD FULL", "OVER CAP · $500 short
 * of room", "IMPORTS FULL · Vane and Okafor", "NEED $3.8k · about 2 weeks away" (just "NEED $3.8k" when the weekly income can't
 * say). `short` is the refusal alone, for the List's SIGN button. Null when he can be signed. Pure.
 */
export function recruitRefusal(opts: { full: boolean; imports?: string | null; capShort: number; cashShort: number; income: number }):
  { short: string; long: string } | null {
  const amount = (n: number): string => fmtMoneyShort(n, { roundUp: true, places: 1 });
  if (opts.full) return { short: 'SQUAD FULL', long: 'SQUAD FULL' };
  if (opts.imports) return { short: 'IMPORTS FULL', long: `IMPORTS FULL · ${opts.imports}` };
  if (opts.capShort > 0) return { short: 'OVER CAP', long: `OVER CAP · ${amount(opts.capShort)} short of room` };
  if (opts.cashShort <= 0) return null;
  const need = `NEED ${amount(opts.cashShort)}`;
  if (opts.income <= 0) return { short: need, long: need };
  const weeks = Math.ceil(opts.cashShort / opts.income);
  return { short: need, long: `${need} · about ${weeks} week${weeks === 1 ? '' : 's'} away` };
}

/** "6 more can sign" and "13 out of reach in All", the dashed tile at the end of Upgrades (§2). */
export function recruitMoreText(moreCanSign: number, outOfReach: number): { canSign: string | null; all: string | null } {
  return {
    canSign: moreCanSign > 0 ? `${moreCanSign} more can sign` : null,
    all: outOfReach > 0 ? `${outOfReach} out of reach in All` : null,
  };
}

// ── Send the scouts (#994) ──────────────────────────────────────────────────

/** "Six" for a count of new faces; the figure past ten. */
const COUNT_WORD = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const countWord = (n: number): string => COUNT_WORD[n] ?? String(n);

/**
 * SEND THE SCOUTS in the Recruit header (#994, docs/specs/club-loop-stage-3a.md, Send the
 * scouts): the next refresh's price and how many new faces it brings, or why it can't go
 * now ("Needs a Scout Office", "Need 12 more Electrolytes", a week still settling), with the
 * longer reason for its title. Null outside the club loop: no button.
 */
export function scoutsButtonState(state: GameState): { price: number; why: string | null; title: string; officeHelp: string | null } | null {
  if (!clubLoopOn(state)) return null;
  const price = refreshPrice(state);
  const faces = refreshNewFaces(scoutOfficeLevel(state));
  const short = price - state.clubLoop.smarts;
  const held = refreshHeldProblem(state);
  const officeHelp = faces > 0 ? null : isFacilityOpen(state, 'scoutOffice')
    ? 'Find it in Build.'
    : `${unlockReason('scoutOffice', state)} in Build.`;
  const [why, title] = officeHelp ? ['Needs a Scout Office', `Needs a Scout Office. ${officeHelp}`]
    : short > 0 ? [`Need ${short} more Electrolytes`, `Sending the scouts costs ${price} Electrolytes.`]
    : held ? [held.reason === 'held' ? 'Finish the week first' : 'Last week not saved', held.message]
    : [null, `${price} Electrolytes for ${faces} new faces on the Recruit list.`];
  return { price, why, title, officeHelp };
}

/** How often the scouts have gone this season, for the button's title: "Scouts sent 2 this season." */
export function scoutsCountText(used: number): string {
  return `Scouts sent ${used} this season.`;
}

/** The toast when they're back: "Six new names, coach. One of them can apparently catch." */
export function scoutsBackText(faces: number): string {
  return `${countWord(faces)} new names, coach. One of them can apparently catch.`;
}

/** Teardown run by the shared screen slot whenever this screen closes. */
function onRecruitClosed(): void {
  if (unsub) { unsub(); unsub = null; }
}

/** A small labelled gauge in the header: "Cap room $31,500" or "Squad 24/30", with a bar. */
let zoomRectsUnscaled: boolean | undefined;
/**
 * What a zoomed element's getBoundingClientRect needs multiplying by to be in screen pixels:
 * 1 where the browser reports zoomed boxes as drawn (Chromium), the zoom where it reports
 * them in the element's own unzoomed units (WebKit). Measured once with a probe.
 */
function zoomedRectScale(zoom: number): number {
  if (zoomRectsUnscaled === undefined) {
    const probe = el('div', { attrs: { style: 'position: fixed; left: 0; top: 0; width: 100px; height: 1px; zoom: 0.5; visibility: hidden; pointer-events: none' } });
    document.body.append(probe);
    zoomRectsUnscaled = probe.getBoundingClientRect().width > 75;
    probe.remove();
  }
  return zoomRectsUnscaled ? zoom : 1;
}

function headerGauge(label: string, attr: string): { el: HTMLElement; set(value: string, share: number, title: string, tight?: boolean): void } {
  const value = el('b', { class: 'nrl-num' });
  const fill = el('em');
  const gauge = el('div', { class: 'nrl-recruit-gauge', attrs: { [attr]: '', role: 'group' } },
    el('span', { class: 'nrl-recruit-gauge-label' }, el('span', { text: label }), value),
    el('i', { class: 'nrl-recruit-gauge-bar', attrs: { 'aria-hidden': 'true' } }, fill));
  return {
    el: gauge,
    set(text, share, title, tight = false) {
      value.textContent = text;
      const was = fill.style.width;
      const width = `${Math.round(Math.max(0, Math.min(1, share)) * 1000) / 10}%`;
      fill.style.width = width;
      // A signing shrinks the bar over 300ms (Undo grows it back); reduced motion just swaps the number.
      if (was && was !== width && cardMotionAvailable() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animateCardUi(fill, 'recruit-gauge', [{ width: was }, { width }], RECRUIT_SIGN_MOTION.gauge);
      }
      gauge.toggleAttribute('data-tight', tight);
      gauge.setAttribute('title', title);
      gauge.setAttribute('aria-label', title);
    },
  };
}

/** A signing on its way into the Squad tab (§6): the gap the card leaves, and the counts as they were. */
interface SigningHold { index: number; width: number; height: number; counts: Record<RecruitView, number>; squad: number; imports: number }
interface SigningMotion { id: string; hold: SigningHold | null; stop?: () => void }

/**
 * Open the recruit / free-agency screen (docs/specs/recruit-redesign.md): a two-row header
 * (Squad / Recruit, the position filter, the cap room and squad gauges; then Upgrades / Can
 * sign / All with counts, when the pool changes, Cards / List, Sort and Send the scouts),
 * then the players. Upgrades, the default, lists who the club can sign now and who would
 * start ahead of someone, biggest gain first; Can sign lists everyone affordable; All the
 * whole discovered pool, the ones out of reach saying how far. Every player carries a fit
 * line (recruitFit). In Cards a tap on a card puts the sign bar where the dock was: the
 * fee from cash, the wage on the cap and the cap room after, who he'd start ahead of, and
 * Sign ▸, which plays the signing (the card stamps SIGNED and flies into the Squad tab). The
 * List keeps its rows and SIGN inline. Re-renders on every 'state:changed', so a signing or
 * its Undo shows live. Idempotent: reopening replaces the open instance. A Bush Bus recruit
 * (#998) and the scouts' new faces (#994) are pinned first wherever they are listed.
 */
export function openRecruitScreen(): void {
  ensureRecruitStyles();

  ensurePartsStyles();
  let view: RecruitView = 'upgrades';
  let recruitSort: RecruitSort = defaultSort(view);
  let group: RecruitGroup = 'all';
  let layout = recruitLayoutPref.read();
  let selectedId: string | null = null;
  let selectedCard: HTMLElement | null = null;
  let signingMotion: SigningMotion | null = null;
  let installation = stateInstallation();
  const list = el('div', { class: 'nrl-grid-body nrl-screen-body' });
  const catalog = el('div', { class: 'nrl-recruit-browser' });
  const signBar = el('div', { class: 'nrl-recruit-signbar', attrs: { role: 'group', 'aria-label': 'Selected free agent' } });
  signBar.hidden = true;
  const signInfo = el('div', { class: 'nrl-recruit-signbar-info' });
  hintScroll(signInfo); // beside the rail long lines scroll in it, and its foot fades while there is more (#1744)
  const needsRow = el('div'); // what the side lacks (docs/specs/basketball-recruiting.md §4)
  const layoutSwitch = cardsListSwitch({
    pref: recruitLayoutPref, current: layout, label: 'Recruit view', dataAttr: 'data-recruit-layout', class: 'nrl-recruit-layout',
    onPick: (id) => {
      cancelSigningMotion();
      layout = id;
      selectedId = null;
      setLayout();
      render();
      catalog.scrollTop = 0;
      list.scrollTop = 0;
    },
  });
  // A small icon switch (§1): the words stay for a screen reader and the tooltip.
  for (const [id, b] of layoutSwitch.buttons) {
    const word = id === 'cards' ? 'Cards' : 'List';
    b.textContent = id === 'cards' ? '▦' : '≡';
    b.setAttribute('aria-label', word);
    b.title = word;
  }
  // A signing redraws the rows: the next man's SIGN is then under the finger (#598).
  guardDoubleTap(list);
  hintScroll(list); // the pool runs past the sheet's foot (#610)
  const groups = segmented<RecruitGroup>(RECRUIT_GROUPS.map((g) => ({ id: g.id, label: g.label })), group, (id) => {
    cancelSigningMotion();
    group = id;
    render();
  }, { class: 'nrl-recruit-groups', label: 'Position' });
  for (const [id, b] of groups.buttons) { b.setAttribute('data-recruit-group', id); b.removeAttribute('data-seg'); }
  const views = segmented<RecruitView>(RECRUIT_VIEWS.map((v) => ({ id: v.id, label: v.label, title: v.title })), view, (id) => pickView(id),
    { class: 'nrl-recruit-which', label: 'Which players' });
  for (const [id, b] of views.buttons) { b.setAttribute('data-recruit-which', id); b.removeAttribute('data-seg'); }
  const pickView = (id: RecruitView): void => {
    cancelSigningMotion();
    view = id;
    recruitSort = defaultSort(id);
    sort.refresh();
    selectedId = null;
    render();
    catalog.scrollTop = 0;
    list.scrollTop = 0;
  };
  const capGauge = headerGauge('Cap room', 'data-recruit-cap');
  const squadGauge = headerGauge('Squad', 'data-recruit-squad');
  const importGauge = headerGauge('Imports', 'data-recruit-imports');
  // When the pool changes, muted, after the switch (§1).
  const discovery = el('span', { class: 'nrl-recruit-discovery', attrs: { 'data-recruit-discovery': '' } });
  const sort = popMenu<RecruitSort>({
    label: () => `Sort: ${RECRUIT_SORTS.find((s) => s.id === recruitSort)!.label}`,
    items: RECRUIT_SORTS,
    current: () => recruitSort,
    onPick: (k) => { cancelSigningMotion(); recruitSort = k; render(); },
    itemAttr: 'data-sort',
    title: 'Sort the free agents',
  });
  sort.button.setAttribute('data-sort-menu', '');
  // SEND THE SCOUTS (#994): the price under the label, or why it can't go. Club loop only.
  ensureLoopStyles();
  ensureDrillStyles(); // its confirm is the Drills dialog
  let fresh = new Set<string>(); // the faces a refresh on this screen brought: marked New until it closes
  const scoutsPrice = el('span', { class: 'nrl-recruit-scouts-price', attrs: { 'data-scouts-price': '' } });
  const scoutsWhy = el('span', { class: 'nrl-btn-why', attrs: { 'data-scouts-why': '' } });
  const scouts = button('', () => sendScouts(), { class: 'nrl-btn-outline nrl-recruit-scouts' });
  const scoutsHelp = el('span', { class: 'nrl-recruit-scouts-help', attrs: { id: 'nrl-recruit-scouts-help' } });
  scouts.append(el('span', { text: 'Send the scouts' }), scoutsPrice, scoutsWhy, scoutsHelp);
  scouts.setAttribute('data-recruit-scouts', '');

  /** Preview the refresh, then ask (as RUN DRILL does). */
  const sendScouts = (): void => {
    const captured = captureRefreshPreview();
    if (!captured.ok) { bus.emit('ui:notify', { text: captured.message, kind: 'info' }); render(); return; }
    openScoutsConfirm(captured.preview);
  };

  /** The confirm: the price, the Electrolytes left and how many new faces. Never who: he's not paid for yet. */
  const openScoutsConfirm = (preview: RefreshPreview, notice = ''): void => {
    const faces = preview.players.length;
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-scouts-confirm-status': '' } });
    const go = button('Send them', () => {
      const result = confirmRefresh(preview);
      if (result.ok) {
        fresh = new Set(result.preview.players.map((p) => p.id));
        // The whole list, the new faces first, whichever position was picked.
        view = 'all';
        recruitSort = defaultSort(view);
        sort.refresh();
        group = 'all';
        closeModal();
        render();
        bus.emit('ui:notify', { text: scoutsBackText(fresh.size), kind: 'success' });
        return;
      }
      // Something moved since the preview: nothing was spent; confirm the new one or cancel.
      if (result.reason === 'changed') { openScoutsConfirm(result.preview, result.message); return; }
      closeModal();
      render();
      bus.emit('ui:notify', { text: result.message, kind: 'info' });
    }, { class: 'nrl-btn-primary' });
    go.setAttribute('data-scouts-confirm', '');
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    cancel.setAttribute('data-scouts-cancel', '');
    const line = (label: string, attr: string, value: HTMLElement): HTMLElement =>
      el('span', { class: 'nrl-drills-sumline', attrs: { [attr]: '' } }, el('span', { class: 'nrl-drills-sumlabel', text: `${label} ` }), value);
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Send the scouts', 'data-scouts-dialog': '' } },
      el('h2', { text: 'Send the scouts?' }),
      el('p', { class: 'nrl-scouts-line', text: `${countWord(faces)} new faces for the Recruit list. You meet them when they’re back.` }),
      el('div', { class: 'nrl-drills-summary' },
        line('Price', 'data-scouts-cost', currencyAmount('smarts', preview.price)),
        line('Left after', 'data-scouts-left', currencyAmount('smarts', preview.smartsAfter)),
        line('New faces', 'data-scouts-faces', el('span', { class: 'nrl-num', text: String(faces) }))),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancel, go)), { region: true, class: 'nrl-drills-modal' });
    go.focus();
  };

  /** The dashed tile at the end of Upgrades: what's left in Can sign and All (§2). */
  const moreTile = (moreCanSign: number, outOfReach: number): HTMLElement | null => {
    const text = recruitMoreText(moreCanSign, outOfReach);
    if (!text.canSign && !text.all) return null;
    const tile = el('div', { class: 'nrl-recruit-more', attrs: { 'data-recruit-more': '' } });
    if (text.canSign) {
      const go = button('', () => pickView('canSign'), { class: 'nrl-recruit-more-go' });
      go.setAttribute('data-recruit-more-to', 'canSign');
      go.append(el('strong', { text: text.canSign }), el('span', { text: 'Depth and young ones in Can sign ▸' }));
      tile.append(go);
    }
    if (text.all) {
      const go = button(text.all, () => pickView('all'), { class: 'nrl-recruit-more-go nrl-recruit-more-all' });
      go.setAttribute('data-recruit-more-to', 'all');
      tile.append(go);
    }
    return tile;
  };

  /** The sign bar up or away. While it is up the sheet has a bar at its foot, so a toast lifts it clear (toasts.ts, #1747). */
  const showSignBar = (on: boolean): void => {
    signBar.hidden = !on;
    screen.toggleAttribute('data-screen-action-bar', on);
  };

  const deselect = (): void => {
    selectedCard?.removeAttribute('data-selected');
    selectedCard?.setAttribute('aria-pressed', 'false');
    selectedCard = null;
    selectedId = null;
    showSignBar(false);
    signBar.replaceChildren();
  };

  function cancelSigningMotion(): void {
    signingMotion?.stop?.();
    signingMotion = null;
  }

  /** Sign once his role is picked. The state redraw holds the gap for the visual sequence (§6). */
  const signFromBar = (id: string, card: HTMLElement, sign: HTMLButtonElement, role: Role): void => {
    if (sign.disabled || !sign.isConnected || selectedCard !== card || !card.isConnected || installation !== stateInstallation()) return;
    const canAnimate = cardMotionAvailable();
    const reduced = !canAnimate || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const snapshot = canAnimate ? cardSnapshot(card) : undefined;
    if (snapshot) {
      // A landscape phone draws the faces at 0.78 (the stylesheet): the flying copy keeps that scale.
      const zoom = getComputedStyle(card).getPropertyValue('zoom');
      if (zoom && zoom !== '1') {
        snapshot.node.style.setProperty('zoom', zoom);
        // Safari measures a zoomed box in its own unzoomed units: bring it back to the screen's.
        const z = zoomedRectScale(Number(zoom));
        if (z !== 1) snapshot.box = new DOMRect(snapshot.box.left * z, snapshot.box.top * z, snapshot.box.width * z, snapshot.box.height * z);
      }
      snapshot.node.removeAttribute('data-recruit-card');
      snapshot.node.removeAttribute('aria-pressed');
    }
    const press = reduced ? undefined : cardSnapshot(sign);
    const previous = signingMotion;
    const hold: SigningHold | null = snapshot ? {
      index: Array.from(list.querySelectorAll('[data-recruit-card]')).indexOf(card),
      width: snapshot.box.width, height: snapshot.box.height, counts: shownCounts, squad: getState().squad.length, imports: importsIn(getState().squad).length,
    } : null;
    const motion: SigningMotion | null = snapshot || press ? { id, hold } : null;
    signingMotion = motion;
    sign.disabled = true;
    if (!signRecruit(id, role)) {
      if (signingMotion === motion) signingMotion = previous;
      else previous?.stop?.();
      sign.disabled = false;
      return;
    }
    previous?.stop?.();
    if (!motion || signingMotion !== motion || !screen.isConnected) return;

    const playback = new AbortController();
    // The live bar is already gone. Its inert copy gives the tap the same press without holding up the dock.
    if (press) {
      const pressLayer = cardMotionLayer();
      press.node.classList.remove('nrl-recruit-sign');
      placeCardMotionPiece(pressLayer, press.node, press.box).classList.add('nrl-recruit-signbar-actions');
      const animation = animateCardUi(press.node, 'recruit-sign-press', [{ transform: 'scale(1)' }, { transform: 'scale(.97)' }, { transform: 'scale(1)' }], RECRUIT_SIGN_MOTION.press);
      const removePress = () => {
        playback.signal.removeEventListener('abort', stopPress);
        pressLayer.remove();
      };
      const stopPress = () => { animation.cancel(); removePress(); };
      playback.signal.addEventListener('abort', stopPress, { once: true });
      void animation.finished.then(removePress, removePress);
    }
    let gapTimer: ReturnType<typeof setTimeout> | undefined;
    if (snapshot) {
      const afterPress = reduced ? 0 : RECRUIT_SIGN_MOTION.press;
      const end = takeCardMotion(snapshot, document.querySelector<HTMLElement>('.nrl-nav > [data-screen="squad"]'), 'var(--nrl-pos)', {
        wait: afterPress + RECRUIT_SIGN_MOTION.liftAt,
        stamp: { text: 'Signed', at: afterPress + RECRUIT_SIGN_MOTION.stampAt },
        minScale: .2, signal: playback.signal, layerClass: 'nrl-card-motion-under-toasts', // the Undo toast stays on top (#1656)
      }) ?? 0;
      gapTimer = setTimeout(() => {
        if (signingMotion !== motion) return;
        motion.hold = null;
        closeGap();
      }, end);
    }
    motion.stop = () => {
      clearTimeout(gapTimer);
      playback.abort();
    };
  };

  /** The signed man has landed: the other cards close his gap (FLIP) and the counts drop. */
  const closeGap = (): void => {
    if (!screen.isConnected) return;
    const reduced = !cardMotionAvailable() || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const key = (n: Element): string | null => n.getAttribute('data-recruit-card') ?? (n.hasAttribute('data-recruit-more') ? 'more' : null);
    const boxes = new Map<string, DOMRect>();
    if (!reduced) for (const n of Array.from(list.children)) { const k = key(n); if (k) boxes.set(k, n.getBoundingClientRect()); }
    render();
    if (reduced) return;
    for (const n of Array.from(list.children) as HTMLElement[]) {
      const k = key(n);
      const was = k ? boxes.get(k) : undefined;
      if (!was) continue;
      const now = n.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      animateCardUi(n, 'recruit-close-gap', [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        RECRUIT_SIGN_MOTION.close, { easing: RECRUIT_SIGN_MOTION.closeCurve });
    }
  };

  /** The counts on Upgrades / Can sign / All as shown now (a signing in flight keeps the old ones). */
  let shownCounts: Record<RecruitView, number> = { upgrades: 0, canSign: 0, all: 0 };

  const render = (): void => {
    const s = getState();
    const renderedInstallation = stateInstallation();
    if (installation !== renderedInstallation) {
      installation = renderedInstallation;
      selectedId = null;
      cancelSigningMotion();
    }
    // Undo restores the player before this redraw. Cancel the flight even if it has reached the dock.
    const motion = signingMotion;
    if (motion && s.freeAgents.some((p) => p.id === motion.id)) cancelSigningMotion();
    list.replaceChildren();
    selectedCard = null;
    showSignBar(false);
    signBar.replaceChildren();
    const scouting = scoutsButtonState(s);
    scouts.style.display = scouting ? '' : 'none';
    scoutsHelp.hidden = !scouting?.officeHelp;
    scoutsHelp.textContent = scouting?.officeHelp ?? '';
    const { season, structural } = careerActionClock(s);
    if (scouting) {
      scoutsPrice.replaceChildren(currencyAmount('smarts', scouting.price));
      scoutsPrice.hidden = !!scouting.why;
      scoutsWhy.textContent = scouting.why ?? '';
      scoutsWhy.hidden = !scouting.why;
      scouts.disabled = !!scouting.why;
      // The trips this season, and when the price resets: the old summary line's facts.
      const used = refreshesUsed(s);
      scouts.setAttribute('title', `${scouting.title} ${scoutsCountText(used)} The price starts at ${REFRESH_PRICE_STEP} Electrolytes again next season.`);
    }
    const pools = recruitPools(s);
    const pool = pools.all;
    const needs = sideNeeds(s);
    const strip = needsStrip(needs);
    needsRow.replaceChildren(...(strip ? [strip] : []));
    needsRow.hidden = !strip;
    const finds = missionFinds(s);
    const matchesGroup = (p: Player): boolean => group === 'all' || POSITION_GROUPS[p.position] === group;
    const lists: Record<RecruitView, Player[]> = {
      upgrades: pools.upgrades.filter(matchesGroup), canSign: pools.canSign.filter(matchesGroup), all: pool.filter(matchesGroup),
    };
    const live = signingMotion?.hold;
    shownCounts = live ? live.counts : { upgrades: lists.upgrades.length, canSign: lists.canSign.length, all: lists.all.length };
    for (const v of RECRUIT_VIEWS) {
      const b = views.buttons.get(v.id)!;
      b.replaceChildren(el('span', { text: v.label }), el('small', { class: 'nrl-recruit-which-count', text: String(shownCounts[v.id]) }));
    }
    views.set(view);
    for (const g of RECRUIT_GROUPS) {
      const n = g.id === 'all' ? pool.length : pool.filter((p) => POSITION_GROUPS[p.position] === g.id).length;
      groups.buttons.get(g.id)!.title = `${n} ${g.id === 'all' ? 'free agents' : g.label.toLowerCase()} in the pool`;
    }
    groups.set(group);
    let discoveryDetail = 'New players arrive when you choose next season’s league.';
    discovery.textContent = 'new at league choice';
    if (!structural) {
      const n = weeksToPoolRefresh(s.week);
      const when = n === 1 ? 'after this week' : `in ${n} weeks`;
      discovery.textContent = `next discovery ${when}`;
      discoveryDetail = `Discovery refreshes ${when}.`;
    }
    discovery.setAttribute('title', `${pool.length} free agents in the pool. ${discoveryDetail}`);
    // A small phone hides the line (CSS): All's title still says when the pool changes.
    views.buttons.get('all')!.setAttribute('title', `${RECRUIT_VIEWS.find((v) => v.id === 'all')!.title}. ${discoveryDetail}`);
    // The gauges (§1): cap room, amber under about a quarter of the cap; the squad. The bank is in the strip.
    const cap = publishedCap(s.capAccount);
    const committed = commitment(s.squad, season);
    const roomNow = Math.max(0, cap - committed);
    capGauge.set(fmtMoney(roomNow), cap > 0 ? roomNow / cap : 0,
      `Cap room ${fmtMoney(roomNow)} this season: the cap is ${fmtMoney(cap)} and ${fmtMoney(committed)} is committed.`, roomNow < cap / 4);
    const squadNow = live ? live.squad : s.squad.length;
    squadGauge.set(`${squadNow}/${SQUAD_CAP}`, squadNow / SQUAD_CAP, `Squad ${squadNow} of ${SQUAD_CAP}.`, false);
    const importsNow = live ? live.imports : importsIn(s.squad).length;
    importGauge.set(`${importsNow}/${IMPORT_SPOTS}`, importsNow / IMPORT_SPOTS, importCountText(s.squad), false);
    if (pool.length === 0) {
      selectedId = null;
      list.appendChild(el('div', { class: 'nrl-screen-empty', text: `No free agents available. ${discoveryDetail}` }));
      return;
    }
    const full = s.squad.length >= SQUAD_CAP;
    const income = structural ? 0 : weeklyIncome(s);
    const agents = lists[view].map((p) => ({ p, fee: signingFee(s, p), ovr: overallRating(p), fit: pools.fits.get(p.id)! }));
    // A Bush Bus recruit first (#998), then the scouts' new faces (#994), then the sort picked.
    agents.sort((a, b) => Number(finds.has(b.p.id)) - Number(finds.has(a.p.id)) || Number(fresh.has(b.p.id)) - Number(fresh.has(a.p.id))
      || (recruitSort === 'fee' ? a.fee - b.fee : recruitSort === 'age' ? a.p.age - b.p.age : recruitSort === 'gain' ? b.fit.rankingGain - a.fit.rankingGain || a.fee - b.fee : 0)
      || b.ovr - a.ovr || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0));
    const label = RECRUIT_GROUPS.find((g) => g.id === group)!.label.toLowerCase();
    if (agents.length === 0) list.append(el('div', { class: 'nrl-screen-empty', text:
      view === 'upgrades' ? `No ${group === 'all' ? '' : `${label} `}upgrades you can sign today. Can sign has depth and young ones.`
      : view === 'canSign' ? (full ? 'Squad full: release or sell a player first.' : `No ${group === 'all' ? 'one' : label} you can sign today. All shows who is out of reach, and why.`)
      : `No ${label} in the pool.` }));
    for (const { p: agent, fee, ovr, fit } of agents) {
      const salary = salaryDemand(agent);
      const capShort = committed + leastSalaryDemand(agent) - cap;
      const cashShort = fee - s.money;
      const imports = importRoom(s.squad, agent) ? null : importsIn(s.squad).map((p) => p.name.split(' ').pop()).join(' and ');
      const refusal = recruitRefusal({ full, imports, capShort, cashShort, income });
      const usualFee = signingFee({ facilities: [] }, agent);
      const discount = fee < usualFee ? `Scout Office −${Math.round(scoutFeeDiscount(s) * 100)}%` : null;
      const basis = signingFeeBasis(s, agent);
      const actionTitle = full
        ? `Squad full (${SQUAD_CAP}): release a player first`
        : imports ? importsFullText(s.squad)
        : capShort > 0
          ? `Not enough cap room. He costs ${fmtMoney(salary)} a season, ${fmtMoney(capShort)} more than the room.`
          : cashShort > 0
            ? `The ${fmtMoney(fee)} fee is ${fmtMoney(cashShort)} more than the bank`
            : `Signing fee ${fmtMoney(fee)} (${basis}), then ${fmtMoney(salary)} a season on the cap`;
      const height = heightText(agent, academyLevel(s.facilities));
      const openAgent = (): void => { openPlayerPage(agent, { kind: 'freeAgent' }); };
      // Keep discovery and Academy badges with the facts, and highlight the pick in the header.
      const badges: HTMLElement[] = [];
      const finder = finds.get(agent.id);
      if (finder) badges.push(el('span', { class: 'nrl-chip nrl-chip-found', text: `Found by ${finder.split(' ').pop()}`,
        attrs: { 'data-recruit-found': finder, title: `Found on the Bush Bus by ${finder}. On the list until next season's.` } }));
      if (fresh.has(agent.id)) badges.push(el('span', { class: 'nrl-chip nrl-chip-new', text: 'New', attrs: { 'data-recruit-new': '', title: 'Just in from the scouts' } }));
      badges.push(...importChip(agent));
      if (agent.id === pools.pickId) badges.push(el('span', {
        class: 'nrl-chip', text: "Coach's pick",
        attrs: { 'data-coach-pick': '', title: 'The biggest lift to your starting side you can sign today.' },
      }));
      if (agent.junior) badges.push(el('span', { class: 'nrl-chip nrl-chip-academy', text: 'Academy', attrs: { title: "Academy prospect: a quarter of the usual fee" } }));
      const fitLine = (): HTMLElement => el('span', { class: 'nrl-recruit-fit', text: fit.text, attrs: { 'data-fit': fit.kind } });
      const portrait = portraitDataUrl(agent, TRAINING_KIT);
      if (layout === 'cards') {
        const price: CardPrice = { kind: 'cash', amount: fee, ...(discount ? { was: usualFee } : {}) };
        const headline = headlineTrait(agent.traits);
        const showDeal = (): void => {
          if (selectedId === agent.id && selectedCard === card) { deselect(); return; }
          selectedCard?.removeAttribute('data-selected');
          selectedCard?.setAttribute('aria-pressed', 'false');
          selectedCard = card;
          selectedId = agent.id;
          card.setAttribute('data-selected', '');
          card.setAttribute('aria-pressed', 'true');
          const sign = button(refusal?.long ?? 'Sign ▸', () => {
            if (sign.disabled || !sign.isConnected || selectedCard !== card || renderedInstallation !== stateInstallation()) return;
            openRolePicker(agent.id, (role) => signFromBar(agent.id, card, sign, role));
          }, { class: 'nrl-btn-primary nrl-recruit-sign' });
          sign.disabled = refusal !== null;
          sign.title = actionTitle;
          const amount = (title: string, attr: string, value: string, under: string | null): HTMLElement =>
            el('div', { class: 'nrl-recruit-amount', attrs: { [attr]: '' } },
              el('span', { class: 'nrl-recruit-amount-label', text: title }),
              el('strong', { class: 'nrl-num', text: value }),
              ...(under ? [el('span', { class: 'nrl-recruit-amount-under', text: under })] : []));
          const roomAfter = cap - committed - salary;
          signInfo.replaceChildren(
            el('div', { class: 'nrl-recruit-signbar-deal', attrs: { 'aria-live': 'polite' } },
              el('div', { class: 'nrl-recruit-signbar-name', text: [agent.name, positionWord(agent.position), headline ? traitLabel(headline) : null].filter(Boolean).join(' · ') }),
              el('div', { class: 'nrl-recruit-signbar-fit', text: fitBarText(fit), attrs: { 'data-fit': fit.kind, 'data-signbar-fit': '' } }),
              effectView(signingEffect(s, agent, needs)),
              ...(agent.import && !imports ? [el('div', { class: 'nrl-recruit-amount-under', text: importSpotText(s.squad), attrs: { 'data-signbar-import': '' } })] : [])),
            amount('Fee · from cash', 'data-signbar-fee', fmtMoney(fee), discount),
            amount('Wage · on the cap', 'data-signbar-wage', fmtMoney(salary),
              roomAfter >= 0 ? `cap room after ${fmtMoney(roomAfter)}` : refusal ? `${fmtMoney(-roomAfter)} over the cap` : 'fits if you promise a start'),
          );
          signBar.replaceChildren(
            signInfo,
            el('div', { class: 'nrl-recruit-signbar-actions' }, button('Player page', openAgent, { class: 'nrl-btn-outline' }), sign),
          );
          showSignBar(true);
          signInfo.scrollTop = 0; // the last man's place in it is not this one's
        };
        const card = cardFace({
          family: 'Squad', type: 'Player', title: agent.name,
          player: { overall: ovr, position: posShort(agent.position), age: agent.age, heightText: height, portraitSrc: portrait },
          facts: [[`Wage ${fmtMoneyShort(salary, { places: 1 })}/season`, ...(agent.import ? ['one season'] : [])]],
          promise: 'Fee', price,
          ...(refusal ? { availability: { kind: 'refused', reason: refusal.long } } : {}),
          description: [positionLabel(agent.position), ...badges.map((badge) => badge.textContent), fit.text,
            `Fee ${fmtMoney(fee)}`, `Wage ${fmtMoney(salary)} a season on the cap`].filter(Boolean).join('. '),
        }, { onSelect: showDeal });
        card.setAttribute('data-recruit-card', agent.id);
        const pickBadge = badges.find((badge) => badge.hasAttribute('data-coach-pick'));
        if (pickBadge) card.querySelector('.nrl-cardpart-band')?.append(pickBadge);
        const body = card.querySelector('.nrl-cardpart-body');
        // The fit line sits under his stars and age, above the wage (§3).
        const wage = body?.querySelectorAll('.nrl-cardpart-facts')[1];
        if (body && wage) body.insertBefore(fitLine(), wage);
        const factBadges = badges.filter((badge) => badge !== pickBadge);
        if (factBadges.length) body?.append(el('span', { class: 'nrl-cardpart-facts nrl-recruit-card-badges' }, ...factBadges));
        list.append(card);
        if (agent.id === selectedId) showDeal();
        continue;
      }
      const action = button(refusal?.short ?? 'SIGN', () => {
        if (action.disabled || !action.isConnected || renderedInstallation !== stateInstallation()) return;
        openRolePicker(agent.id, (role) => signRecruit(agent.id, role));
      }, { class: `nrl-row-action${refusal ? '' : ' nrl-btn-outline'}` });
      action.addEventListener('click', (e) => e.stopPropagation());
      action.disabled = refusal !== null;
      action.title = actionTitle;
      const chips = traitChips(agent);
      // The fit line is the second line (§7), then his age and the chips (which fold into "+n"
      // for the room the line has, fitChips); how far out of reach he is goes under it.
      const line = el('span', { class: 'nrl-row-who nrl-recruit-line' }, fitLine(),
        el('span', { text: `· Age ${agent.age}`, attrs: { 'data-age': '' } }), el('span', { text: `· ${height}` }), ...chips);
      const who = el('span', { class: 'nrl-recruit-who' },
        el('span', { class: finder ? 'nrl-recruit-name nrl-recruit-name-found' : 'nrl-recruit-name' }, el('span', { class: 'nrl-row-name', text: agent.name }), ...badges), line);
      if (refusal && refusal.long !== refusal.short) {
        who.append(el('span', { class: 'nrl-recruit-reach', text: refusal.long.slice(refusal.short.length + 3), attrs: { title: actionTitle } }));
      }
      const feeCell = el('span', { class: 'nrl-num nrl-recruit-fee', text: fmtMoneyShort(fee), attrs: { title: `Signing fee ${fmtMoney(fee)} (${basis})` } });
      list.appendChild(tableRow(agent, [
        el('img', { class: 'nrl-recruit-face', attrs: { src: portrait, alt: '', width: '28', height: '32' } }),
        who,
        el('span', { class: 'nrl-row-pos', text: posShort(agent.position), attrs: { title: positionLabel(agent.position) } }),
        starsEl(playerStars(agent), { size: 12, class: 'nrl-row-ovr' }),
        feeCell,
        el('span', { class: 'nrl-num nrl-row-dim', text: fmtMoneyShort(salary), attrs: { title: `${fmtMoney(salary)} a season on the cap` } }),
        action,
        effectView(signingEffect(s, agent, needs)), // under the row, its whole width
      ], openAgent));
    }
    // The signed man's gap holds until his card lands in the Squad tab (§6).
    if (live && layout === 'cards') {
      const gap = el('div', { class: 'nrl-recruit-gap', attrs: { 'aria-hidden': 'true' } });
      gap.style.width = `${live.width}px`;
      gap.style.height = `${live.height}px`;
      const at = list.children[Math.min(live.index, list.children.length)];
      if (at) list.insertBefore(gap, at); else list.append(gap);
    }
    if (view === 'upgrades') {
      const outOfReach = lists.all.length - lists.canSign.length;
      const tile = moreTile(lists.canSign.length - lists.upgrades.length, outOfReach);
      if (tile) list.append(tile);
    }
    if (layout === 'cards' && !selectedCard) selectedId = null;
    if (layout === 'list') fitChips(list);
    fitted = list.clientWidth;
  };
  // The phone turned or the window moved: the chips fold again for the room the cells have now (#617; as Squad, #614).
  // The width is read after fitChips, so a redraw that settles at a new width does not wake it again.
  let fitted = 0;
  const turned = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (layout === 'list' && list.clientWidth !== fitted) render(); }) : null;

  sort.button.classList.add('nrl-btn-outline');
  const tabs = squadTabs('recruit');
  // Two short rows (§1): what and where, then which players and the tools.
  const head = el('div', { class: 'nrl-recruit-head' },
    el('div', { class: 'nrl-recruit-row' }, tabs, groups.el,
      el('div', { class: 'nrl-recruit-gauges' }, capGauge.el, squadGauge.el, importGauge.el)),
    el('div', { class: 'nrl-recruit-row' }, views.el, discovery,
      el('div', { class: 'nrl-recruit-tools' }, layoutSwitch.el, sort.button, scouts)),
    needsRow);
  const columns = gridHead(['', 'Player', 'Pos', 'Rating', 'Fee', 'Cap / season', '']);
  const screen = el('div', { class: 'nrl-screen nrl-sq nrl-recruit' });
  // A tap on the grid between the cards, or Escape, puts the dock back.
  list.addEventListener('click', (e) => { if (layout === 'cards' && e.target === list && selectedId) deselect(); });
  screen.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selectedId && layout === 'cards') deselect(); });
  function setLayout(): void {
    const cards = layout === 'cards';
    screen.classList.toggle('nrl-recruit-cards', cards);
    list.classList.toggle('nrl-recruit-card-grid', cards);
    list.classList.toggle('nrl-player-card-grid', cards);
    // On a short phone (or at Large text) the header scrolls away with the faces or rows,
    // so they always have room; List's column labels stay pinned at the top.
    if (cards) {
      ensureCardPartStyles();
      catalog.replaceChildren(head, list);
      screen.replaceChildren(catalog, signBar);
    } else {
      catalog.replaceChildren(head, columns, list);
      screen.replaceChildren(catalog);
    }
  }
  setLayout();
  // openScreen closes any other open screen (running its teardown) first.
  openScreen(screen, () => {
    sort.dispose();
    onRecruitClosed();
  }, 'recruit');
  render();
  const off = bus.on('state:changed', render);
  turned?.observe(list);
  unsub = () => { off(); turned?.disconnect(); cancelSigningMotion(); };
}

/** Map a signPlayer failure reason to player-facing copy. */
function signFailureText(reason?: string, message?: string): string {
  if (message) return message;
  switch (reason) {
    case 'squad-full': return 'Squad is full — release a player first.';
    case 'insufficient-funds': return 'Not enough cash for the signing fee.';
    case 'import-spots': return 'Both import spots are taken.';
    case 'over-cap': return 'Not enough salary-cap room.';
    case 'not-found': return 'That free agent is no longer available.';
    default: return 'Could not sign player.';
  }
}
