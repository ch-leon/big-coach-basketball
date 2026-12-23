import { playerChoices } from './playerChoices';
import { fitByKickoff, kickoffSquad } from '../../systems/kickoffFitness';
import { missionHeldProblem } from '../../systems/missionCommit';
import { cardPairingLines } from '../../systems/cardPairings';
import { activeMiniMission, curfewOmissionButton, markMiniMission, miniMissionComparison, type MiniMissionOrigin } from '../miniMission';
import { weekHeld } from '../../core/time';
import { leagueSeasonView, nextSeasonFixture } from '../../systems/leagueSeasonView';
import { roundLabel } from '../../systems/matchday';
// src/ui/screens/lineup.ts — the Lineup screen (GitHub #69; 3e Broadcast Quiet):
// pick the nine starters and the interchange bench, and how hard the bench is
// rotated. Nine tiles on a mini-pitch laid out like the formation (the hooker
// and prop at the ruck, the line behind them, the fullback deepest), a bench
// strip of four above it, and the squad list beside them. Tap a slot or a seat,
// then tap a player to put him there (whoever was there takes his place); tap
// two slots to swap them. Each tile shows the man's rating as he plays that
// slot: a man out of position plays below his rating (systems/lineup.ts,
// tuning reference §21), in amber. Auto pick rebuilds the best side at kickoff. It is
// MATCHDAY's first segment (#1377); Game plan (the attack, defence and bench presets,
// #342) and Plays (the set plays taken into the match, #326) are the other two,
// screens of their own below. Saved at once, so a side picked and then
// the app closed is not lost. DOM UI kit only; the rules are pure and tested
// in systems/lineup.ts. No Phaser.
import { RAIL_QUERY, el, button, hintScroll, openScreen, openModal, closeModal, screenHead, segmented } from '../dom';
import { matchdayTabs } from '../dockTabs';
import { openCoachCallsScreen } from './coachCalls';
import { getState, type GameState, type Player, type Position } from '../../core/state';
import { bus } from '../../core/events';
import { overallRating, playerStars } from '../../data/player';
import { BENCH, ROTATIONS, type Rotation } from '../../match/league/bench';
import { ATTACK_PRESETS, DEFENCE_PRESETS, PRESET_LABEL, type AttackPreset, type DefencePreset } from '../../match/league/presets';
import { PLAN_SHEET_CSS } from '../planSheet';
import { renderPlanFit, PLAN_FIT_CSS } from '../planFit';
import { TACTIC_BLURB, styleLine } from '../tacticsBlurbs';
import { nextFixture } from '../../systems/league';
import { PLAYER_ID } from '../../systems/fixtures';
import { playerRivalContext, rivalStyle } from '../../systems/rivalRound';
import { kickerAndCaptain } from '../../match/league/sheets';
import {
  LINEUP_SLOTS, POSITION_SHORT, autoPickKeepingPlan, commitLineup, setRotation, describeFills, effectiveRating, isSelectable, lineupAverage, lineupChanges, occupant, placeAt, playerFit,
  resolveLineup, sameSpot, setCaptain, setKicker, setTactics, spotOf, learningProp, statsAt, swapSpots, validTactics, type Spot,
} from '../../systems/lineup';
import { showSquadPoints, squadPointBadge, squadPointsButton } from './squad';
import { playersWithSpendablePoints } from '../../systems/training';
import { ensurePlayerTableStyles } from '../playerTable';
import { lineupSpecials, type LineupSpecialRow, type LineupSpecials } from '../lineupSpecials';
import { PLAYS_BY_ID } from '../../data/plays';
import { PLAYS } from '../../match/league/plays';
import { ownedPlays, takePlay, validPlays } from '../../systems/playbook';
import { playFitLine, playFitShort, playWhenLine, todaysNine } from '../playbookText';
import { openPlaybookScreen } from './playbook';
import { fitnessPct, openPlayerPage } from './player';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { kitFromColors, type Kit } from '../../art/match/kit';
import { portraitDataUrl } from '../../art/portrait';
import { traitsWithGear, wornGear } from '../../systems/gear';
import { gearDef } from '../../data/gear';
import { ROMAN, TRAITS, playerTraitTier } from '../../data/traits';
import { gearIcon } from '../clubLoop';
import { ensurePartsStyles, fitnessTone, playerCard, skillIcon, starsEl, statusPill } from '../parts';
import { clubReservations, curfewOmitted, lineupAbsences } from '../../systems/playerAvailability';
import { lineupBoosterLabels } from '../../systems/matchBoosters';
import { previewWeeklyFatigue, type WeeklyFatiguePreview } from '../../systems/fatiguePreview';
import { weeklyFatigueOf } from '../../systems/weeklyFatigue';
import { LANES } from '../lanes';
import { appendFatigueBar, cupFatigueText, FATIGUE_LEGEND, fatigueBonusMatchNote, fatigueLineupText, nextOpenCupTie } from '../weeklyFatigue';
import { nextReservation, reservationText, tripAttr, tripLine, tripShort } from '../playerReservations';

const STYLE_ID = 'nrl-lineup-styles';


const ROTATION_LABEL: Readonly<Record<Rotation, string>> = { off: 'Off', standard: 'Standard', heavy: 'Heavy' };
const ROTATION_TIP: Readonly<Record<Rotation, string>> = {
  off: 'Off: the nine play the whole match (only a hurt man comes off, or Fresh legs when you call it)',
  standard: 'Standard: tired men come off under 55% legs, two at a stoppage',
  heavy: 'Heavy: men come off under 70% legs, three at a stoppage',
};

export function ensureLineupStyles(): void {
  ensurePlayerTableStyles();
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = LINEUP_CSS;
  document.head.appendChild(style);
}

const LINEUP_CSS = `
/* SuperCOOKED 30: the pitch (four lanes of cards) and, beside it, the bench and the reserves, or
   while a man is being swapped (32), who can go there. */
.nrl-lineup-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 13.5rem; gap: 12px; }
.nrl-lineup-field {
  position: relative; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 4px; padding: 6px 8px;
  border-radius: 12px; box-shadow: inset 0 0 0 1px #23573a;
  background: repeating-linear-gradient(180deg, #164029 0, #164029 28px, #1a4830 28px, #1a4830 56px);
}
.nrl-cup-fatigue-cost { color: var(--nrl-text); font: 500 .6875rem/1.25 var(--nrl-f-num); overflow-wrap: anywhere; }
.nrl-lineup[data-cup-lineup] .nrl-weekly-fatigue-heading { flex: none; max-height: 30%; overflow-y: auto; overscroll-behavior: contain; }
.nrl-lineup[data-cup-lineup] [data-cup-lineup-heading] { color: var(--nrl-accent); font-weight: 700; }
.nrl-lineup-pairings { position: relative; padding: 5px 8px; border-radius: 6px; background: var(--nrl-panel); font-size: 0.8125rem; }
.nrl-lineup-pairings summary { cursor: pointer; font-weight: 600; }
.nrl-lineup-pairings p { margin: 4px 0; }
.nrl-lineup-specials h3 { margin: 6px 0 2px; font-size: 0.75rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-lineup-specials ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
.nrl-lineup-specials li { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
.nrl-lineup-special-man { font-weight: 600; }
.nrl-pitch-halfway { position: absolute; left: 0; right: 0; top: 50%; height: 2px; background: rgba(255, 255, 255, 0.18); pointer-events: none; }
.nrl-pitch-lane { position: relative; flex: 1 0 48px; display: flex; align-items: center; gap: 8px; }
.nrl-pitch-lane-label { flex: 0 0 4.5rem; font-family: var(--nrl-f-label); font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(255, 255, 255, 0.7); }
.nrl-pitch-cards { flex: 1 1 auto; min-width: 0; display: flex; justify-content: center; gap: 8px; }
.nrl-pitch-cards > .nrl-pcard { flex: 0 1 7.5rem; min-width: 0; width: auto; box-shadow: inset 0 0 0 1px var(--nrl-line-2), 0 4px 12px rgba(0, 0, 0, 0.35); }
.nrl-btn.nrl-pitch-empty { flex: 0 1 7.5rem; min-width: 0; min-height: 52px; border-radius: 10px; background: rgba(11, 18, 32, 0.6); border: 1px dashed var(--nrl-outline); font-size: 0.8125rem; }
/* A swap under way (32): the picked card wears the accent ring, the rest dim. */
.nrl-pcard[data-selected], .nrl-btn.nrl-pitch-empty[data-selected] { box-shadow: 0 0 0 2px var(--nrl-accent), 0 4px 12px rgba(0, 0, 0, 0.35); }
.nrl-pcard[data-dim] { opacity: 0.5; }
.nrl-lineup .nrl-pcard-body > .nrl-pill { align-self: start; min-height: 0; padding: 1px 3px; font: 600 .625rem/1.2 var(--nrl-f-label); }
.nrl-lineup .nrl-pcard-body > .nrl-pill .nrl-pill-dot { display: none; }
.nrl-pcard[data-out], .nrl-pcard[data-banned] { opacity: 0.7; }
/* Keep lineup badges in the card body, clear of the portrait and within the same button. */
.nrl-lineup .nrl-lineup-badges { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
.nrl-lineup .nrl-lineup-badges > .nrl-pcard-tag { position: static; display: inline-flex; min-height: 0; border-radius: 4px; white-space: nowrap; padding: 1px 2px; }
.nrl-lineup .nrl-lineup-badges > .nrl-squad-banked { padding-inline: 3px; font-size: .625rem; }
.nrl-lineup .nrl-lineup-badges .nrl-skill-icon { width: 1em; height: 1em; }
/* A trait the gear lends (#1583): the gear icon and the trait, in a tag that wraps with the others. */
.nrl-lineup .nrl-lineup-badges > .nrl-lineup-lent { background: var(--nrl-raised); color: var(--nrl-text); box-shadow: inset 0 0 0 1px var(--nrl-accent); gap: 2px; }
.nrl-lineup .nrl-lineup-lent > .nrl-gear-icon { width: 12px; height: 12px; margin: 0; flex: none; }
.nrl-lineup[data-fatigue] .nrl-lineup-badges > .nrl-pcard-fit { position: static; flex: 0 0 8px; margin-inline-start: auto; }
/* The side: Bench n / Reserves n, then the cards; or the swap's candidates. */
.nrl-lineup-side { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.nrl-lineup-side > .nrl-seg { align-self: stretch; }
.nrl-lineup-side > .nrl-seg > .nrl-btn { flex: 1 1 0; padding: 0 8px; font-size: 0.875rem; }
.nrl-side-cards { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding: 2px; }
.nrl-side-cards > .nrl-pcard, .nrl-side-cards > .nrl-pitch-empty { flex: 0 0 auto; width: 100%; min-height: 48px; }
.nrl-swap-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; }
.nrl-swap-title { font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.nrl-btn.nrl-swap-x { width: 36px; min-width: 36px; min-height: 36px; height: 36px; padding: 0; border-radius: 8px; font-family: var(--nrl-f-body); position: relative; }
.nrl-btn.nrl-swap-x::after { content: ''; position: absolute; inset: -4px; }
.nrl-lineup-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; }
.nrl-lineup-row {
  pointer-events: auto; cursor: pointer; flex: 0 0 auto; display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 8px;
  min-height: 48px; padding: 4px 8px; border: 0; border-radius: 10px; background: var(--nrl-navy); box-shadow: inset 0 0 0 1px var(--nrl-line-2);
  color: var(--nrl-text); font: inherit; text-align: left;
}
@media (hover: hover) and (pointer: fine) { .nrl-lineup-row:hover { background: var(--nrl-raised-hover); } }
.nrl-lineup-row:active { background: var(--nrl-raised-hover); }
.nrl-lineup-row:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -2px; }
.nrl-lineup-row[data-injured], .nrl-lineup-row[data-banned], .nrl-lineup-row[data-away] { opacity: 0.55; cursor: default; }
.nrl-swap-face { width: 28px; height: 32px; border-radius: 6px; background: var(--nrl-raised); image-rendering: auto; }
.nrl-lineup-row-id { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.nrl-lineup-row-name { font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-swap-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.nrl-swap-meta .nrl-pill { min-height: 1.25rem; padding: 0 7px; font-family: var(--nrl-f-label); font-size: 0.625rem; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-lineup-where { font-family: var(--nrl-f-num); font-size: 0.5625rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); white-space: nowrap; }
.nrl-swap-row [data-swap-rating] { font: 600 .6875rem/1.2 var(--nrl-f-label); letter-spacing: .02em; color: var(--nrl-text-2); white-space: normal; }
.nrl-lineup-where[data-away] { color: var(--nrl-alert); }
.nrl-lineup-booster { font-size: 0.75rem; line-height: 1.15; color: var(--nrl-pos); white-space: normal; overflow-wrap: anywhere; }
.nrl-lineup-pick { flex: 0 0 auto; margin: 0; font-size: 0.6875rem; line-height: 1.35; color: var(--nrl-muted); }
/* The header (30): Lineup / Game plan / Plays, Roles, the line, Swap, Auto pick (#1377). */
.nrl-lineup .nrl-screen-titles:has([data-lineup-roles]) > .nrl-screen-sub { min-width: 0; }
.nrl-lineup .nrl-lineup-extras { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.nrl-sq .nrl-squad-view > .nrl-btn { padding: 0 12px; font-size: 0.8125rem; }
.nrl-btn[data-swap-start][aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--nrl-accent); color: var(--nrl-accent); }
.nrl-lineup-roles .nrl-skill-icon { margin-inline-end: .25em; }
.nrl-role-row { display: flex; gap: 6px; margin-bottom: 6px; }
.nrl-lineup-roles [data-lineup-role] { flex: 1; min-width: 0; white-space: normal; height: auto; }
/* A narrow phone (667): the side panel gives the pitch a little, the lane labels shrink. */
@media (max-width: 760px) {
  .nrl-lineup-body { grid-template-columns: minmax(0, 1fr) 11rem; gap: 8px; }
  .nrl-pitch-lane-label { flex-basis: 3.4rem; font-size: 0.5625rem; letter-spacing: 0.08em; }
  .nrl-pitch-cards { gap: 5px; }
  .nrl-pitch-cards > .nrl-pcard .nrl-pcard-face { flex-basis: 23px; }
  .nrl-pitch-cards > .nrl-pcard .nrl-pcard-body { padding-inline: 4px; }
  .nrl-pitch-cards > .nrl-pcard .nrl-pcard-fit { inset: 4px 3px auto auto; }
  /* Keep the surname readable on narrow cards with badges. The portrait sits below the gear icon. */
  .nrl-lineup:not([data-fatigue]) .nrl-pitch-cards > .nrl-pcard:has(.nrl-lineup-badges):has(.nrl-gear-icon) { min-height: 60px; }
  .nrl-lineup:not([data-fatigue]) .nrl-pitch-cards > .nrl-pcard:has(.nrl-lineup-badges) .nrl-pcard-name > .nrl-gear-icon {
    position: absolute; inset: 2px auto auto 2px; width: 18px; height: 18px; margin: 0;
  }
  .nrl-sq .nrl-squad-view > .nrl-btn { padding: 0 8px; }
  .nrl-lineup .nrl-screen-head { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 6px; }
  .nrl-lineup .nrl-screen-head > .nrl-screen-titles { display: contents; }
  .nrl-lineup .nrl-screen-titles .nrl-screen-sub { grid-row: 2; grid-column: 1 / -1; min-width: 0; }
  .nrl-sq.nrl-lineup .nrl-screen-tools { gap: 4px; max-width: none; }
  .nrl-sq.nrl-lineup .nrl-screen-tools > .nrl-btn { padding-inline: 8px; }
  .nrl-lineup-summary > span { display: inline-block; white-space: nowrap; }
  /* Roles (#1074) shares the summary's row (row 2), at the right: the tools row has no room left at Larger text. */
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) { grid-template-columns: max-content minmax(0, 1fr) max-content; }
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) .nrl-screen-titles .nrl-screen-sub { grid-column: 1 / 3; }
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) > .nrl-screen-tools { grid-row: 1; grid-column: 2 / -1; }
  .nrl-lineup .nrl-screen-head .nrl-lineup-extras { grid-row: 2; grid-column: 3; justify-self: end; align-self: center; }
  .nrl-lineup .nrl-lineup-extras > .nrl-btn { min-height: 36px; height: 36px; position: relative; }
  .nrl-lineup .nrl-lineup-extras > .nrl-btn::after { content: ''; position: absolute; inset: -4px -2px; }
}
/* 761–900 (844×390 with its safe bands): Roles and Training share the summary's row too, or the line is left 39px wide. */
@media (min-width: 761px) and (max-width: 900px) {
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras) { display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; gap: 2px 6px; }
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras) > .nrl-screen-titles { display: contents; }
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras) .nrl-screen-titles .nrl-screen-sub { grid-row: 2; grid-column: 1 / 3; min-width: 0; }
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras) > .nrl-screen-tools { grid-row: 1; grid-column: 2 / -1; }
  .nrl-sq.nrl-lineup .nrl-screen-tools { max-width: none; } /* the shared player table caps it at 60%, which would leave a gap in the grid area */
  .nrl-lineup .nrl-screen-head .nrl-lineup-extras { grid-row: 2; grid-column: 3; justify-self: end; align-self: center; }
  .nrl-lineup .nrl-lineup-extras > .nrl-btn { min-height: 36px; height: 36px; position: relative; }
  .nrl-lineup .nrl-lineup-extras > .nrl-btn::after { content: ''; position: absolute; inset: -4px -2px; }
}
@media (max-width: 560px) {
  .nrl-lineup .nrl-screen-head { grid-template-columns: minmax(0, 1fr); }
  .nrl-lineup .nrl-screen-tools { grid-row: 3; flex-wrap: wrap; justify-content: flex-end; }
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) { grid-template-columns: minmax(0, 1fr) max-content; }
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) .nrl-screen-titles .nrl-screen-sub { grid-column: 1; }
  .nrl-lineup .nrl-screen-head:has([data-lineup-roles]) > .nrl-screen-tools { grid-row: 3; grid-column: 1 / -1; }
  .nrl-lineup .nrl-screen-head .nrl-lineup-extras { grid-column: 2; }
  /* Roles and Training together would squeeze the line at Larger text: they take their own row under it, the controls the row after. */
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras > :nth-child(2)) .nrl-screen-titles .nrl-screen-sub { grid-column: 1 / -1; }
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras > :nth-child(2)) .nrl-lineup-extras { grid-row: 3; grid-column: 1 / -1; }
  .nrl-lineup .nrl-screen-head:has(.nrl-lineup-extras > :nth-child(2)) > .nrl-screen-tools { grid-row: 4; }
  .nrl-lineup-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .nrl-pitch-lane-label { flex-basis: 2.9rem; }
}
@media (max-width: 420px) {
  .nrl-lineup-body[data-has-booster] { grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; overflow-y: auto; }
  .nrl-lineup-body[data-has-booster] .nrl-pitch-lane-label { flex-basis: 2.9rem; }
}
/* With a rail, give the pitch enough width for the 44px starter targets and their badges. */
@media ${RAIL_QUERY} and (max-width: 740px) {
  .nrl-lineup-body { grid-template-columns: minmax(0, 1fr) clamp(92px, 27%, 10rem); gap: 6px; }
  .nrl-pitch-lane-label { flex-basis: 2.9rem; }
  .nrl-pitch-cards { gap: 4px; }
  .nrl-pitch-cards > .nrl-pcard, .nrl-btn.nrl-pitch-empty { min-width: 44px; }
}
@media ${RAIL_QUERY} and (max-width: 500px) {
  .nrl-lineup-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); overflow-y: auto; }
  .nrl-pitch-cards { flex-wrap: wrap; }
}
/* Short sheets (667×375, 956×330): the lanes share less height; the cards keep 44px to tap. */
@media (max-height: 400px) {
  .nrl-lineup-field { padding: 4px 6px; gap: 2px; }
  .nrl-pitch-lane { flex-basis: 44px; }
  .nrl-pitch-cards > .nrl-pcard, .nrl-btn.nrl-pitch-empty { min-height: 44px; }
  .nrl-pitch-cards > .nrl-pcard .nrl-pcard-body { padding-block: 3px; }
  .nrl-side-cards > .nrl-pcard { min-height: 44px; }
  /* Fit the recovery pill inside the same 44px pitch row at Larger text. */
  .nrl-lineup .nrl-pitch-cards .nrl-pcard-body:has(> .nrl-pill) { padding-block: 0; gap: 0; }
  .nrl-lineup .nrl-pcard-body:has(> .nrl-pill) .nrl-pcard-name { font-size: .75rem; line-height: 1; }
  .nrl-lineup .nrl-pcard-body:has(> .nrl-pill) .nrl-pcard-pos { font-size: .5625rem; line-height: 1; }
  .nrl-lineup .nrl-pcard-body > .nrl-pill { font-size: max(10px, .5625rem); line-height: 1.1; padding-block: 0; }
  /* Captain, kicker and points share the same 44px pitch row: a tight third line. */
  .nrl-lineup .nrl-pitch-cards .nrl-pcard-body:has(> .nrl-lineup-badges) { padding-block: 0; gap: 0; }
  .nrl-lineup .nrl-pitch-cards .nrl-pcard-body:has(> .nrl-lineup-badges) .nrl-pcard-name { font-size: .75rem; line-height: 1; }
  .nrl-lineup .nrl-pitch-cards .nrl-pcard-body:has(> .nrl-lineup-badges) .nrl-pcard-pos { font-size: .5625rem; line-height: 1; }
  .nrl-lineup .nrl-pitch-cards .nrl-lineup-badges { gap: 1px 2px; line-height: 1; }
  .nrl-lineup .nrl-pitch-cards .nrl-lineup-badges > :is(.nrl-pcard-tag, .nrl-squad-banked) { padding-block: 0; line-height: 1; font-size: max(9px, .5625rem); }
}
@media (min-width: 561px) and (max-width: 760px) and (max-height: 400px) {
  .nrl-lineup .nrl-screen-head { margin-bottom: 0; }
  .nrl-lineup-field { padding-block: 1px; gap: 0; }
}
/* The first-use hint and the extra tip can use up the whole Swap list on
   phones. Keep the control and a full candidate row visible together. */
@media (max-height: 420px) {
  .nrl-lineup:has(.nrl-swap-head) > .nrl-hint,
  .nrl-lineup .nrl-swap-list + .nrl-lineup-pick { display: none; }
  .nrl-lineup-body:has(.nrl-swap-head) .nrl-lineup-field { gap: 5px; padding-block: 3px; }
  .nrl-lineup-body:has(.nrl-swap-head) .nrl-pitch-lane { flex-basis: auto; min-height: 44px; }
  .nrl-lineup-side:has(.nrl-swap-head) { overflow-y: auto; overscroll-behavior: contain; }
  .nrl-lineup-side > .nrl-swap-head { flex-shrink: 0; }
  .nrl-lineup .nrl-swap-list { min-height: 56px; --nrl-scroll-fade: 12px; }
}
@media (max-height: 360px) {
  .nrl-lineup:has(.nrl-swap-head) > :is(.nrl-screen-head,.nrl-weekly-fatigue-heading) { display: none; }
}
/* At SE landscape height, scroll the bench tabs and cards together so a card
   can reach its full tap height between the header and the two-row dock. */
@media (max-width: 620px) and (max-height: 340px) {
  .nrl-lineup-side { overflow-y: auto; overscroll-behavior: contain; }
  .nrl-lineup-side > .nrl-seg, .nrl-lineup-side > .nrl-swap-head { flex-shrink: 0; }
  .nrl-side-cards { flex: none; overflow: visible; }
}
/* At small touch sizes the native overlay scroll thumb can catch taps meant
   for the rightmost card. The pitch still scrolls and keeps its existing fade. */
@media (max-width: 760px) and (max-height: 400px) and (pointer: coarse) {
  .nrl-lineup-field { scrollbar-width: none; }
  .nrl-lineup-field::-webkit-scrollbar { display: none; }
}
/* MATCHDAY ▸ Game plan and Plays (#342, #326; screens since #1377): the half-time sheet's rows (3r). */
.nrl-lineup-plan { display: flex; flex-direction: column; gap: 4px; }
.nrl-matchday-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-matchday-body.nrl-lineup-plays { overflow: hidden; }
.nrl-matchday-body .nrl-lineup-plays-list { flex: 1 1 auto; min-height: 0; max-height: none; }
.nrl-lineup-plan-head { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
.nrl-lineup-plan-title { flex: 0 0 auto; font-family: var(--nrl-f-label); font-size: 1.5rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-lineup-plan-sub { flex: 0 1 auto; min-width: 0; font-size: 0.8125rem; color: var(--nrl-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-lineup-opp { margin-left: auto; flex: 0 1 auto; min-width: 0; font-size: 0.75rem; color: var(--nrl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-lineup-opp[hidden] { display: none; }
${PLAN_FIT_CSS}
.nrl-lineup-plan-rows { display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: 6px 12px; }
.nrl-lineup-plan-label { font-family: var(--nrl-f-label); font-size: 0.875rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-lineup-plan .nrl-seg { display: flex; padding: 3px; }
.nrl-lineup-plan .nrl-seg > .nrl-btn { flex: 1 1 0; min-height: 38px; padding: 0 8px; font-size: 1.0625rem; letter-spacing: 0.02em; text-transform: none; }
@media (pointer: coarse) { .nrl-lineup-plan .nrl-seg > .nrl-btn { min-height: 44px; } }
.nrl-lineup-rot-row { display: flex; align-items: center; gap: 12px; min-width: 0; }
.nrl-lineup-rot-row .nrl-seg { flex: 0 0 300px; max-width: 60%; }
.nrl-lineup-rot-tip { flex: 1 1 auto; min-width: 0; font-size: 0.75rem; color: var(--nrl-muted); line-height: 1.3; }
.nrl-lineup-plan-foot { display: flex; align-items: center; gap: 12px; margin-top: 2px; }
.nrl-lineup-tac-hint { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 0.8125rem; line-height: 1.35; color: var(--nrl-text-2); }
.nrl-lineup-tac-hint b { color: var(--nrl-text); font-weight: 600; }
.nrl-lineup-plan-foot > .nrl-btn { flex: 0 0 auto; min-height: 44px; }
@media (max-height: 440px) {
  .nrl-lineup-plan { gap: 2px; }
  .nrl-lineup-plan-rows { row-gap: 2px; }
  .nrl-lineup-plan-foot { margin-top: 0; }
  .nrl-lineup-rot-tip { display: none; }
  .nrl-lineup-rot-row .nrl-seg { max-width: 100%; }
  .nrl-lineup-plan .nrl-seg > .nrl-btn { min-height: 36px; font-size: 1rem; }
  .nrl-lineup-tac-hint { font-size: 0.75rem; }
}
@media (max-height: 340px) {
  .nrl-lineup-plan .nrl-seg { padding: 1px; }
}
/* A narrow upright window (#1377, a screen now): each row's label over its picks, two picks a line. */
@media (max-width: 560px) {
  .nrl-lineup-plan-rows { grid-template-columns: minmax(0, 1fr); }
  .nrl-lineup-plan .nrl-lineup-tac { flex-wrap: wrap; }
  .nrl-lineup-plan .nrl-lineup-tac > .nrl-btn { flex: 1 1 calc(50% - 4px); }
  .nrl-lineup-rot-row .nrl-seg { flex: 1 1 auto; max-width: 100%; }
}
/* The Plays sheet (#326): the plays owned as rows, a numbered tick for each taken, in the order taken. */
.nrl-lineup-plays-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 6px; max-height: min(52vh, 320px); max-height: min(52dvh, 320px); overflow-y: auto; overscroll-behavior: contain; }
.nrl-lineup-play { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 4px 10px; border: 0; border-radius: 10px; background: var(--nrl-button); color: var(--nrl-text); text-align: left; cursor: pointer; min-width: 0; font: inherit; }
.nrl-lineup-play[aria-pressed="true"] { background: var(--nrl-me); }
/* Pressed (#604): a button's pressed fill, so it shows under reduced motion too (dom.ts adds the scale). */
.nrl-lineup-play:not([aria-pressed="true"]):active { background: var(--nrl-raised-hover); }
.nrl-lineup-play[data-full] { opacity: 0.55; }
.nrl-lineup-play:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -2px; }
.nrl-lineup-play-tick { flex: 0 0 auto; width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--nrl-line); display: flex; align-items: center; justify-content: center; font-family: var(--nrl-f-num); font-size: 0.875rem; font-weight: 700; box-sizing: border-box; }
.nrl-lineup-play[aria-pressed="true"] .nrl-lineup-play-tick { background: var(--nrl-accent); border-color: var(--nrl-accent); color: var(--nrl-navy); }
.nrl-lineup-play-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
.nrl-lineup-play-name { font-size: 0.875rem; font-weight: 600; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.nrl-lineup-play-fit { font-size: 0.6875rem; font-weight: 500; color: var(--nrl-pos); }
.nrl-lineup-play-fit.nrl-lineup-play-short { color: var(--nrl-accent); }
.nrl-lineup-play-when { font-size: 0.6875rem; color: var(--nrl-muted); overflow-wrap: anywhere; }
.nrl-lineup-plays-empty { margin: 4px 0; font-size: 0.8125rem; color: var(--nrl-text-2); }
@media (max-width: 760px) {
  .nrl-lineup-plan .nrl-seg > .nrl-btn { font-size: 0.9375rem; padding: 0 4px; }
}
${PLAN_SHEET_CSS}
`;

/** Human label for a position (title-cased, hyphens kept). */
const positionLabel = (pos: string): string => pos.replace(/(^|-)([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());

/** What AUTO PICK says it did (#614), by the spots it changed: a tap on a side already the best is not a dead one. */
export function autoPickNote(changes: number): string {
  return changes === 0 ? 'Already your best side.' : `Auto pick: ${changes} change${changes === 1 ? '' : 's'}.`;
}

let unsub: (() => void) | null = null;
/** The spot being swapped (SuperCOOKED 32): the right panel lists who can go there. */
let swapping: Spot | null = null;
/** "Swap" tapped: the next card tapped is the one to swap. */
let choosing = false;
/** The right panel's tab when nobody is being swapped (SuperCOOKED 33). */
let sideTab: 'bench' | 'reserves' = 'bench';

function onLineupClosed(): void {
  if (unsub) {
    unsub();
    unsub = null;
  }
  swapping = null;
  choosing = false;
  closeModal(); // the roles picker, if it is open
}

export function pitchLanes(cardAt: (slot: number, position: Position) => HTMLElement): HTMLElement[] {
  return [el('span', { class: 'nrl-pitch-halfway', attrs: { 'aria-hidden': 'true' } }),
    ...LANES.map(lane => el('div', { class: 'nrl-pitch-lane', attrs: { 'data-lane': lane.label } },
      el('span', { class: 'nrl-pitch-lane-label', text: lane.label }),
      el('div', { class: 'nrl-pitch-cards' },
        ...LINEUP_SLOTS.flatMap((pos, slot) => lane.positions.includes(pos) ? [cardAt(slot, pos)] : []))))];
}

/** Hold this long on a card to start a swap with it (SuperCOOKED §5: long-press or Swap). */
const LONG_PRESS_MS = 450;

/** What a man is to a slot (SuperCOOKED 32): his slot, one he plays, or out of position. Pure. */
export function swapFit(fit: number): { tag: string; tone: 'pos' | 'muted' | 'neg' } {
  return fit >= 1 ? { tag: 'fits', tone: 'pos' } : fit >= 0.9 ? { tag: 'plays it', tone: 'muted' } : { tag: 'out of pos', tone: 'neg' };
}

/** Where a candidate comes from (SuperCOOKED 32): RESERVE, BENCH, or NOW <slot>. Pure. */
export function swapFrom(where: Spot | null): string {
  if (!where) return 'Reserve';
  return where.kind === 'bench' ? 'Bench' : `Now ${POSITION_SHORT[LINEUP_SLOTS[where.slot]!]}`;
}

// A held match has already run this week's injury hook.
function selectionSquad(state: GameState): Player[] {
  return weekHeld() ? state.squad : kickoffSquad(state);
}

/**
 * Open the squad's pitch view as a sheet above the dock (SuperCOOKED 30–33; it is the
 * Lineup screen of old, under the Squad tab). The nine in four lanes, the bench and the
 * reserves at the side. A tap on a card opens his page; a long press, or Swap then a card,
 * starts a swap: the side panel lists who can go there, best fit first, and a tap puts him
 * in (whoever was there takes his place). Re-renders on 'state:changed'; every change goes
 * through the pure rules in systems/lineup.ts and is saved at once.
 */
export function openLineupScreen(missionEdit?: { runKey: string; from?: MiniMissionOrigin; captain?: boolean }): void {
  ensureLineupStyles();
  ensurePartsStyles();
  swapping = null;
  choosing = false;

  const points = squadPointsButton('pitch');
  const summary = el('span', { class: 'nrl-squad-summary-copy' });
  const sub = el('div', { class: 'nrl-screen-sub nrl-squad-summary' }, points, summary);
  const field = el('div', { class: 'nrl-lineup-field' });
  hintScroll(field); // on a short screen (956×330) the fullback's lane runs under the sheet's foot
  const side = el('div', { class: 'nrl-lineup-side' });

  // An injury or a ban keeps the man out of the side: red (#339). A hint is neutral.
  const toast = (text: string, kind: 'info' | 'danger' = 'info'): void => bus.emit('ui:notify', { text, kind });

  /** Start swapping `spot`, or swap it with the one being swapped. */
  const swapSpot = (spot: Spot): void => {
    choosing = false;
    if (swapping && sameSpot(swapping, spot)) swapping = null;
    else if (swapping) {
      const s = getState();
      const away = lineupAbsences(s);
      const next = swapSpots(s.lineup, swapping, spot, away);
      const swappingAway = [occupant(s.lineup, swapping), occupant(s.lineup, spot)].some((id) => id !== null && away.has(id));
      swapping = null;
      if (next !== s.lineup) { commitLineup(next); return; }
      if (swappingAway) toast('Tap a slot and choose an available player from the squad list.');
    } else swapping = spot;
    render();
  };

  /** A mission can name its player or cover for this fixture when the next
   * recovery tick clears the injury. The saved injury still runs its course. */
  const missionFitByKickoff = (id: string): boolean => {
    const pick = mission?.cover ?? mission?.subject;
    return !!mission && mission.action === 'swap' && pick?.id === id && pick.fitByKickoff
      && !!mission.spot && sameSpot(swapping,mission.spot) && !missionHeldProblem();
  };
  const returnsForKickoff = (p: Player) => p.injuredWeeks > 0
    && ((!weekHeld() && fitByKickoff(p, getState())) || missionFitByKickoff(p.id));

  /** A tap on a candidate in the swap panel: into the spot being swapped. */
  const tapPlayer = (id: string): void => {
    const s = getState();
    const p = s.squad.find(person => person.id === id);
    if (!p || !swapping) return;
    const away = lineupAbsences(s);
    if (away.has(p.id)) {
      const absence = curfewOmitted(s) === p.id ? 'Left out this game' : reservationText(clubReservations(s), p.id);
      toast(`${p.name} · ${absence ?? 'Away from the club'}`, 'danger');
      return;
    }
    if (p.injuredWeeks > 0 && !returnsForKickoff(p)) {
      toast(`${p.name} is injured — out ${p.injuredWeeks}w.`, 'danger');
      return;
    }
    if ((p.suspendedWeeks ?? 0) > 0) {
      toast(`${p.name} is suspended — banned ${p.suspendedWeeks}w.`, 'danger');
      return;
    }
    const lineup = s.lineup;
    const next = placeAt(lineup, swapping, p.id, away);
    const covering = missionEdit && mission?.run.terms.runKey === missionEdit.runKey
      && mission.cover?.id === id && mission.spot && sameSpot(swapping,mission.spot);
    swapping = null;
    if (next === lineup || !commitLineup(next)) { render(); return; }
    // Each choice changes the projected nine. A second vacancy can pull
    // him in again, so show the next swap until he is actually benched.
    if (covering && mission?.spot && !mission.blocked && mission.projected === mission.earned) {
      swapping = mission.spot;
      render();
    }
  };

  // Who kicks and who captains today (N11): the coach's picks, or the defaults.
  let roles: { kicker?: string; captain?: string } = {};
  let mission: ReturnType<typeof activeMiniMission> = null;
  let pointsByPlayer = new Map<string, number>();
  let fatigue: WeeklyFatiguePreview | undefined;
  let cupFatigue: WeeklyFatiguePreview | undefined;
  let boosters: ReadonlyMap<string, string>;
  // The spot the swap list was last drawn for (#614).
  let swapFor: Spot | null = null;
  // A long press that just opened a swap. It re-renders the field, so on touch the press's own
  // click lands on a new card whose closure never saw the hold: the screen keeps the flag, the
  // next click uses it up, and the next pointerdown drops it (a mouse hold sends no click).
  let heldOpen = false;
  const kit = (): Kit => kitFromColors(getState().league.clubs.find((c) => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS, PLAYER_ID);

  /** A card for `p` in `spot` (or a reserve, spot null): tap opens his page, a long press swaps. */
  const card = (p: Player | null, spot: Spot | null, slotPos: Position | null, cover?: Player | null, tileName?: string): HTMLElement => {
    const label = spot?.kind === 'starter' ? POSITION_SHORT[slotPos!] : spot ? `B${spot.index + 1}` : '';
    if (!p) {
      // An empty slot or seat: a dashed card that starts the swap for it.
      const empty = button(`Pick ${label}`, () => spot && swapSpot(spot), { class: 'nrl-pitch-empty' });
      if (spot) empty.setAttribute('data-spot', spot.kind === 'starter' ? `s${spot.slot}` : `b${spot.index}`);
      empty.setAttribute('data-empty', '');
      empty.title = spot?.kind === 'starter' ? `${positionLabel(slotPos!)}: nobody picked` : 'Bench seat: nobody picked';
      if (swapping && spot && sameSpot(swapping, spot)) empty.setAttribute('data-selected', '');
      return empty;
    }
    const returning = returnsForKickoff(p);
    const injured = p.injuredWeeks > 0 && !returning;
    const banned = (p.suspendedWeeks ?? 0) > 0;
    const pct = fitnessPct(p);
    const away = clubReservations(getState()).find(t=>t.away && t.playerId===p.id);
    const omitted = curfewOmitted(getState()) === p.id;
    const word = omitted ? `left out this game${cover ? `, ${cover.name} covers` : ''}`
      : away ? `away at ${away.title}, back Week ${away.lastWeek + 1}${cover ? `, ${cover.name} covers` : ''}` : injured ? `injured, out ${p.injuredWeeks} weeks` : banned ? `banned ${p.suspendedWeeks} weeks` : `fit ${pct}%`;
    // The traits his match sheet will carry, lent gear included: his card wears their tier's frame (#1584).
    const sheetTraits = traitsWithGear(getState(), p);
    const tier = playerTraitTier(sheetTraits.map(t => t.trait));
    const c = playerCard({
      portrait: portraitDataUrl(p, kit()),
      name: tileName ?? shortName(p.name),
      stars: playerStars(p),
      position: slotPos ? POSITION_SHORT[slotPos] : POSITION_SHORT[p.position],
      fitness: { tone: omitted || away || injured || banned ? 'alert' : fitnessTone(pct), word: returning ? 'Fit by kickoff' : word },
      captain: spot?.kind === 'starter' && roles.captain === p.id,
      kicker: spot?.kind === 'starter' && roles.kicker === p.id,
      ...(tier ? { tier } : {}),
    });
    const body = c.querySelector<HTMLElement>('.nrl-pcard-body')!;
    if (returning) body.append(statusPill('Fit by kickoff', 'pos'));
    const state = getState();
    const gear = wornGear(state, p.id);
    if (gear) {
      c.querySelector('.nrl-pcard-name')?.prepend(gearIcon(gear.item.id, { label: true }));
      c.setAttribute('aria-label', `${c.getAttribute('aria-label')}. Wearing ${gear.item.name}`);
    }
    if (state.cardWeek) appendFatigueBar(c, p, weeklyFatigueOf(state, p.id), spot ? fatigueLineupText(fatigue, p.id) : '',
      body);
    if (cupFatigue) {
      const cost = cupFatigueText(cupFatigue, p.id);
      body.append(el('span', { class: 'nrl-cup-fatigue-cost', text: cost, attrs: { 'data-cup-fatigue': p.id } }));
      c.setAttribute('aria-label', `${c.getAttribute('aria-label')}. ${cost}`);
    }
    const boost = boosters.get(p.id);
    if (boost) {
      body.append(el('span', { class: 'nrl-lineup-booster', attrs: { 'data-lineup-booster': p.id }, text: boost }));
      c.setAttribute('aria-label', `${c.getAttribute('aria-label') ?? p.name}. ${boost}`);
    }
    const roleTag = c.querySelector('.nrl-pcard-tag');
    const banked = pointsByPlayer.get(p.id);
    // Worn-in gear that lends a trait for the match (#1583): the trait, marked with the gear icon.
    const lent = sheetTraits.find(t => t.lentBy);
    if (roleTag || banked || lent) {
      const badges = el('span', { class: 'nrl-lineup-badges' });
      if (roleTag) badges.append(roleTag);
      if (lent) {
        const text = `${TRAITS[lent.trait.id].name} ${ROMAN[lent.trait.level]}`;
        const tag = el('span', { class: 'nrl-pcard-tag nrl-lineup-lent', attrs: { 'data-lent-trait': lent.trait.id, title: `${text}, lent by ${gearDef(lent.lentBy!).name}` } },
          gearIcon(lent.lentBy!), `${TRAITS[lent.trait.id].short} ${ROMAN[lent.trait.level]}`);
        badges.append(tag);
        // A card with no label of its own must not be read out as "null." (#1583 review).
        const prior = c.getAttribute('aria-label');
        const lentText = `${text}, lent by ${gearDef(lent.lentBy!).name}`;
        c.setAttribute('aria-label', prior ? `${prior}. ${lentText}` : lentText);
      }
      if (banked) {
        const badge = squadPointBadge(banked);
        badges.append(badge);
        c.setAttribute('aria-label', `${c.getAttribute('aria-label')}. ${badge.title}`);
      }
      if (state.cardWeek) badges.append(c.querySelector('.nrl-pcard-fit')!);
      body.append(badges);
    }
    if (spot) c.setAttribute('data-spot', spot.kind === 'starter' ? `s${spot.slot}` : `b${spot.index}`);
    c.setAttribute('data-player-open', p.id);
    markMiniMission(c, p.id, mission);
    if (omitted) c.setAttribute('data-curfew-out',p.id);
    if (omitted || away || injured) c.setAttribute('data-out', '');
    else if (banned) c.setAttribute('data-banned', '');
    if (swapping && spot && sameSpot(swapping, spot)) c.setAttribute('data-selected', '');
    if (swapping && !(spot && sameSpot(swapping, spot))) c.setAttribute('data-dim', '');
    const fit = slotPos ? playerFit(p, slotPos) : 1;
    c.title = `${p.name} · ${positionLabel(p.position)}${slotPos && fit < 1 ? ` · at ${positionLabel(slotPos)} ×${fit}` : ''}${away ? ` · Away at ${away.title} · back Week ${away.lastWeek + 1}${cover ? ` · ${cover.name} covers` : ''}` : injured ? ` · injured, out ${p.injuredWeeks}w` : banned ? ` · suspended, banned ${p.suspendedWeeks}w` : ''}`;
    // A tap opens his page; while choosing or swapping, it picks the card for the swap.
    let pressed = 0;
    let held = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    c.addEventListener('pointerdown', () => {
      held = false;
      heldOpen = false;
      pressed = Date.now();
      if (spot) timer = setTimeout(() => { held = true; heldOpen = true; swapSpot(spot); }, LONG_PRESS_MS);
    });
    const cancel = (): void => { if (timer) { clearTimeout(timer); timer = null; } };
    c.addEventListener('pointerup', cancel);
    c.addEventListener('pointerleave', cancel);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('click', () => {
      cancel();
      if (held || heldOpen || (pressed && Date.now() - pressed >= LONG_PRESS_MS)) { held = false; heldOpen = false; return; }
      if (spot && (choosing || swapping)) { swapSpot(spot); return; }
      openPlayerPage(p, { kind: 'squad' }, {restoreSquad:openLineupScreen});
    });
    if (omitted) c.title = `${p.name} · ${word}`;
    return c;
  };

  const render = (): void => {
    const s = getState();
    mission = activeMiniMission(s);
    // A man who has left the club is replaced in the saved lineup as soon as the screen sees it.
    const away = lineupAbsences(s);
    const trips = clubReservations(s);
    const squad = selectionSquad(s);
    const today = resolveLineup(s.lineup, squad, away);
    // Topping up a saved bench can change who fills an injury vacancy.
    // Keep the reviewed side intact until the coach chooses his cover.
    const benchEdit = missionEdit && mission?.run.terms.runKey === missionEdit.runKey && mission.stage === 'bench';
    if (today.changed && !benchEdit) {
      // Subscribe first (openLineupScreen): a short bench topped up from a reserve used to
      // commit and return here before any listener was attached, leaving the pitch blank.
      if (commitLineup(today.lineup, 'repair')) return; // state:changed renders again
      // Commit refused (a camp replay, or an away man): still draw today's side.
    }
    pointsByPlayer = new Map(playersWithSpendablePoints(s).map(p => [p.id, p.unspentPoints ?? 0]));
    showSquadPoints(points, pointsByPlayer.size);
    const lineup = s.lineup;
    fatigue = previewWeeklyFatigue(s, undefined, weekHeld());
    const cup = nextOpenCupTie(s);
    const event = fatigue?.event?.fixture;
    cupFatigue = cup && event?.id === cup.fixture.id ? fatigue : undefined;
    screen.toggleAttribute('data-cup-lineup', !!cupFatigue);
    boosters = lineupBoosterLabels(s);
    body.toggleAttribute('data-has-booster', boosters.size > 0);
    if (fatigueHead) {
      const note = fatigueBonusMatchNote(fatigue, s.squad);
      const open = fatigueHead.querySelector<HTMLDetailsElement>('[data-fatigue-match-preview]')?.open;
      if (note && open) (note as HTMLDetailsElement).open = true;
      const nextLeague = el('div', { text: fatigue?.league
        ? `Next League match · ${fatigue.league.label} · Week ${fatigue.league.week}`
        : 'No League fixture scheduled.' });
      const legend = el('div', { text: FATIGUE_LEGEND });
      const cupHeading = cupFatigue && event ? el('div', {
        text: `Open Cup lineup · ${event.label} · Week ${event.week}`,
        attrs: { 'data-cup-lineup-heading': '' },
      }) : null;
      if (cupHeading && note) note.append(nextLeague, legend);
      fatigueHead.replaceChildren(...(cupHeading ? [cupHeading] : []),
        ...(cupHeading && note ? [] : [nextLeague, legend]), ...(note ? [note] : []));
    }
    const nine = today.starters.flatMap((p, slot) => (p ? [{ ...p, position: LINEUP_SLOTS[slot]!, stats: statsAt(p, LINEUP_SLOTS[slot]!, learningProp(s)) }] : []));
    roles = kickerAndCaptain(nine, lineup);
    const byId = new Map(s.squad.map((p) => [p.id, p] as const));
    const at = (id: string | null): Player | null => (id ? byId.get(id) ?? null : null);

    const pitchNames = lineup.starters.map((id) => {
      const p = at(id);
      return p ? shortName(p.name) : '';
    });
    // A man away at camp keeps his place on the sheet; the card says who covers him on the day.
    const coverCard = (slot: number, pos: Position): HTMLElement => {
      const p = at(lineup.starters[slot] ?? null);
      const name = pitchNames[slot]!;
      // Put the slot first when even the initials match, so it survives an ellipsis.
      const slotLabel = pos === 'winger' ? `W${slot - LINEUP_SLOTS.indexOf(pos) + 1}` : POSITION_SHORT[pos];
      const tileName = pitchNames.some((other, i) => i !== slot && other.toUpperCase() === name.toUpperCase())
        ? `${slotLabel} · ${name}` : name;
      return card(p, { kind: 'starter', slot }, pos, p && away.has(p.id) ? today.starters[slot] ?? null : undefined, tileName);
    };
    // The pitch: the nine in four lanes (SuperCOOKED 30), in LINEUP_SLOTS order within each.
    const pairingsOpen = field.querySelector<HTMLDetailsElement>('[data-lineup-pairings]')?.open ?? false;
    field.replaceChildren(...pitchLanes(coverCard));
    if (mission) {
      const omit = curfewOmissionButton(mission);
      field.prepend(miniMissionComparison(mission,
        missionEdit?.runKey === mission.run.terms.runKey ? missionEdit.from : { label:'Squad', back:() => openLineupScreen() }),
        ...(omit ? [omit] : []));
    }
    if (s.cardWeek) {
      const lines = cardPairingLines({ ...s, squad });
      if (lines.length) {
        const details = el('details', { class: 'nrl-lineup-pairings', attrs: { 'data-lineup-pairings': '' } },
          el('summary', { text: 'Player combinations' }), ...lines.map(text => el('p', { text })));
        details.open = pairingsOpen;
        field.append(details);
      }
    }
    // Under the nine (#1584): the specials the match sheet carries, and the rival's when their squad is known.
    const specialsOpen = field.querySelector<HTMLDetailsElement>('[data-lineup-specials]')?.open ?? true;
    const specials = specialsPanel(lineupSpecials(s));
    if (specials) { specials.open = specialsOpen; field.append(specials); }
    field.toggleAttribute('data-swapping', swapping !== null);

    // The side: who is being swapped and who can go there, or the bench and the reserves.
    const picked = new Set([...lineup.starters, ...lineup.bench].filter((id): id is string => id !== null));
    const reserves = s.squad.filter((p) => !picked.has(p.id))
      .sort((a, b) => overallRating(b) - overallRating(a) || a.name.localeCompare(b.name));
    if (swapping) {
      const target = swapping;
      const slotPos = target.kind === 'starter' ? LINEUP_SLOTS[target.slot]! : null;
      const what = slotPos ? positionLabel(slotPos) : `bench seat ${(target as { index: number }).index + 1}`;
      const occupantId = occupant(lineup, target);
      const guided = missionEdit && mission?.run.terms.runKey === missionEdit.runKey
        && mission.spot && sameSpot(target, mission.spot) ? mission : undefined;
      const intended = guided?.cover?.id ?? guided?.subject?.id;
      const rows = s.squad.filter((p) => p.id !== occupantId).sort((a, b) => {
        if (intended && (a.id === intended || b.id === intended)) return a.id === intended ? -1 : 1;
        const fa = slotPos ? playerFit(a, slotPos) : 1;
        const fb = slotPos ? playerFit(b, slotPos) : 1;
        const ea = slotPos ? effectiveRating(a, slotPos) : overallRating(a);
        const eb = slotPos ? effectiveRating(b, slotPos) : overallRating(b);
        return fb - fa || eb - ea || overallRating(b) - overallRating(a) || a.name.localeCompare(b.name);
      });
      const close = button('✕', () => { swapping = null; render(); }, { class: 'nrl-swap-x' });
      close.setAttribute('aria-label', 'Cancel the swap');
      close.setAttribute('data-swap-cancel', '');
      const list = el('div', { class: 'nrl-lineup-list nrl-swap-list' }, ...rows.map((p) => {
        const where = spotOf(lineup, p.id);
        const trip = nextReservation(trips,p.id);
        const isAway = away.has(p.id);
        const returning = returnsForKickoff(p);
        const injured = p.injuredWeeks > 0 && !returning;
        const banned = (p.suspendedWeeks ?? 0) > 0;
        const fit = slotPos ? swapFit(playerFit(p, slotPos)) : null;
        const gear = wornGear(s, p.id);
        const row = el('button', { class: 'nrl-lineup-row nrl-swap-row', attrs: { type: 'button', 'data-player': p.id },
          onClick: () => { if (row.isConnected && sameSpot(swapping,target)) tapPlayer(p.id); } },
          el('img', { class: 'nrl-swap-face', attrs: { src: portraitDataUrl(p, kit()), alt: '', width: '28', height: '32' } }),
          el('span', { class: 'nrl-lineup-row-id' },
            el('span', { class: 'nrl-lineup-row-name' }, ...(gear ? [gearIcon(gear.item.id, { label: true })] : []), shortName(p.name)),
            trip ? el('span', { class: 'nrl-lineup-row-meta', text: tripLine(trip) })
              : slotPos ? el('span',{class:'nrl-lineup-where',attrs:{'data-swap-rating':p.id},
                text:`${POSITION_SHORT[slotPos]} ${effectiveRating(p,slotPos)} · ${Math.round(100 * playerFit(p,slotPos))}% fit`})
              : starsEl(playerStars(p), { size: 11 })),
          el('span', { class: 'nrl-swap-meta' },
            curfewOmitted(s) === p.id ? statusPill('Left out','alert')
              : isAway && trip ? statusPill(tripShort(trip), 'alert') : injured ? statusPill(`Out ${p.injuredWeeks}w`, 'alert') : banned ? statusPill(`Ban ${p.suspendedWeeks}w`, 'alert')
              : returning ? statusPill('Fit by kickoff', 'pos')
              : fit ? statusPill(fit.tag === 'fits' ? `${POSITION_SHORT[slotPos!]} ✓` : fit.tag === 'plays it' ? `Plays ${POSITION_SHORT[slotPos!]}` : 'Out of pos', fit.tone)
                : statusPill(POSITION_SHORT[p.position], 'muted'),
            el('span', { class: 'nrl-lineup-where', text: swapFrom(where), attrs: isAway ? { 'data-away': '' } : {} })));
        if (isAway) row.setAttribute('data-away', '');
        else if (injured) row.setAttribute('data-injured', '');
        else if (banned) row.setAttribute('data-banned', '');
        if (trip) row.setAttribute(tripAttr(trip), p.id);
        row.title = reservationText(trips,p.id) ?? (slotPos ? `Rating at ${positionLabel(slotPos)}: ${effectiveRating(p, slotPos)} (overall ${Math.round(overallRating(p))})` : `Overall ${Math.round(overallRating(p))}`);
        if (s.cardWeek) appendFatigueBar(row, p, weeklyFatigueOf(s, p.id));
        markMiniMission(row, p.id, mission, !!guided?.cover);
        if (intended === p.id && guided?.cover) row.setAttribute('data-mini-cover',p.id);
        else if (intended === p.id && (guided?.run.terms.kind === 'missedCurfew' || guided?.stage === 'bench'))
          row.setAttribute(`data-mini-${guided.stage}`,p.id);
        return row;
      }));
      hintScroll(list);
      // The same spot drawn again (a kicker, an injury) leaves the list where it was; another spot
      // starts it at the top, where the best man for it is (#614).
      const prev = side.querySelector<HTMLElement>('.nrl-swap-list');
      const keep = prev && swapFor && sameSpot(swapFor, target) ? prev.scrollTop : 0;
      swapFor = target;
      const leaving = occupantId ? byId.get(occupantId) : undefined;
      const hint = el('p', { class: 'nrl-lineup-pick', text: leaving ? `Tap a man to swap him in. ${shortName(leaving.name)} goes where he came from.` : 'Tap a man to put him there.' });
      side.replaceChildren(
        el('div', { class: 'nrl-swap-head' }, el('span', { class: 'nrl-swap-title', text: `Swap ${what}` }), close),
        list, ...(intended ? [] : [hint]));
      if (keep) list.scrollTop = keep;
    } else {
      swapFor = null;
      const tabs = segmented<'bench' | 'reserves'>([
        { id: 'bench', label: `Bench ${lineup.bench.filter((id) => id !== null).length}` },
        { id: 'reserves', label: `Reserves ${reserves.length}` },
      ], sideTab, (id) => { sideTab = id; render(); }, { class: 'nrl-side-tabs', label: 'Bench and reserves' });
      for (const [id, b] of tabs.buttons) b.setAttribute('data-side-tab', id);
      const cards = sideTab === 'bench'
        ? Array.from({ length: BENCH.size }, (_, i) => {
          const p = at(lineup.bench[i] ?? null);
          const cover = p && away.has(p.id) ? today.bench.find((b) => !lineup.bench.includes(b.id)) ?? null : undefined;
          return card(p, { kind: 'bench', index: i }, null, cover);
        })
        : reserves.map((p) => card(p, null, null));
      const empty = sideTab === 'reserves' && cards.length === 0
        ? el('p', { class: 'nrl-lineup-pick', text: 'No reserves. Everyone in the squad is in the nine or on the bench. Sign more from Recruit.' })
        : null;
      const list = el('div', { class: 'nrl-lineup-bench nrl-side-cards' }, ...cards, ...(empty ? [empty] : []));
      hintScroll(list);
      side.replaceChildren(tabs.el, list);
    }

    const fitCount = squad.filter((p) => isSelectable(p, away)).length;
    const starters = away.size ? today.starters.map((p) => p?.id ?? null) : lineup.starters;
    const pickedN = starters.filter((id) => id !== null).length;
    const omitted = curfewOmitted(s);
    const notes = today.fills.length ? ` · on the day: ${describeFills(today.fills,s.squad.find(p => p.id === omitted)?.name).replace(/^Lineup: /, '')}` : '';
    const avg = lineupAverage({ ...lineup, starters }, s.squad);
    if (swapping) {
      const slotPos = swapping.kind === 'starter' ? LINEUP_SLOTS[swapping.slot]! : null;
      summary.textContent = slotPos ? `Pick who plays ${positionLabel(slotPos).toLowerCase()}` : `Pick who sits on bench seat ${(swapping as { index: number }).index + 1}`;
      sub.title = summary.textContent;
    } else if (choosing) {
      summary.textContent = 'Tap the card to swap';
      sub.title = summary.textContent;
    } else {
      summary.replaceChildren(el('span', { class: 'nrl-lineup-summary' },
        el('span', { text: `${pickedN}/${LINEUP_SLOTS.length} picked · rated ${avg} ·` }), ' ',
        el('span', { text: `${fitCount}/${s.squad.length} fit` })), notes);
      sub.title = `${pickedN}/${LINEUP_SLOTS.length} picked · nine rated ${avg} as they play · ${fitCount} fit of ${s.squad.length}${notes}`;
    }
    swapBtn.setAttribute('aria-pressed', String(choosing || swapping !== null));
  };

  const autoBtn = button('Auto pick', () => {
    swapping = null;
    choosing = false;
    const state = getState();
    const cur = state.lineup;
    const best = autoPickKeepingPlan(selectionSquad(state), cur, lineupAbsences(state));
    commitLineup(best);
    toast(autoPickNote(lineupChanges(cur, best)));
  }, { class: 'nrl-btn-outline' });
  autoBtn.title = 'Best nine at kickoff by slot and the next four';
  autoBtn.setAttribute('data-auto-pick', '');
  // A swap without a long press: Swap, then the card (SuperCOOKED §5).
  const swapBtn = button('Swap', () => {
    if (choosing || swapping) { choosing = false; swapping = null; } else choosing = true;
    render();
  }, { class: 'nrl-btn-outline' });
  swapBtn.setAttribute('data-swap-start', '');
  swapBtn.title = 'Tap Swap, then the card to swap (or hold a card)';

  const rolesBtn = button('Roles', () => openRolesPicker(rolesBtn), { class: 'nrl-btn-outline' });
  rolesBtn.setAttribute('data-lineup-roles', '');
  // Roles lives in the title block, not the controls row, which is full at 844×390 with the safe bands.
  const head = screenHead('', { lead: [matchdayTabs('lineup'), el('div', { class: 'nrl-lineup-extras' }, rolesBtn)], sub, controls: [swapBtn, autoBtn] });
  const body = el('div', { class: 'nrl-lineup-body' }, field, side);
  const fatigueHead = getState().cardWeek ? el('div', { class: 'nrl-weekly-fatigue-heading', attrs: { 'data-lineup-fatigue': '' } }) : null;
  const screen = el('div', { class: 'nrl-screen nrl-sq nrl-lineup', attrs: fatigueHead ? { 'data-fatigue': '' } : {} },
    head, ...(fatigueHead ? [fatigueHead] : []), body);
  if (missionEdit) screen.setAttribute('data-mini-edit','');
  openScreen(screen, onLineupClosed, 'lineup');
  unsub = bus.on('state:changed', render);
  const editing = missionEdit && activeMiniMission(getState());
  if (editing && editing.run.terms.runKey === missionEdit.runKey && !missionEdit.captain) {
    swapping = editing.stage === 'out' ? null : editing.spot ?? null;
    choosing = !swapping && editing.stage !== 'out';
  }
  render();
  if (editing && editing.run.terms.runKey === missionEdit.runKey) {
    if (missionEdit.captain) openRolesPicker(rolesBtn);
    else if (editing.stage === 'out') field.querySelector<HTMLElement>('[data-mini-omit]')?.focus({preventScroll:true});
    else side.querySelector<HTMLElement>('[data-mini-marker]')?.focus({ preventScroll:true });
  }
}

function openRolesPicker(opener: HTMLButtonElement): void {
  const roles = [
    ['captain', 'Captain', setCaptain],
    ['kicker', 'Goal-kicker', setKicker],
  ] as const;
  let expanded: 'captain' | 'kicker' | null = null;
  const fields = el('div');
  const picker = el('div', { class: 'nrl-lineup-roles', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Roles' } },
    el('h2', { text: 'Roles' }),
    el('p', { text: 'Starters only. Choose Automatic to use the default.' }),
    fields, button('Done', closeModal, { class: 'nrl-btn-primary' }));

  function render(): void {
    const state = getState();
    const starters = resolveLineup(state.lineup, selectionSquad(state), lineupAbsences(state)).starters
      .filter((p): p is Player => !!p);
    fields.replaceChildren();
    for (const [role, label, setRole] of roles) {
      const picked = state.lineup[role];
      const name = picked ? starters.find(p => p.id === picked)?.name ?? 'Saved pick unavailable' : 'Automatic';
      const open = expanded === role;
      const toggle = button(`${label} · ${name} ${open ? '▴' : '▾'}`, () => {
        expanded = open ? null : role;
        render();
        focusRole(role);
      });
      if (role === 'captain') toggle.prepend(skillIcon('captain'));
      toggle.setAttribute('data-lineup-role', role);
      toggle.setAttribute('aria-expanded', String(open));
      const row = el('div', { class: 'nrl-role-row' }, toggle);
      fields.append(row);
      if (!open) continue;

      const choose = (id: string | null): void => {
        expanded = null;
        const target = id ?? picked;
        // Selecting the incumbent toggles the role back to Automatic in the model.
        if (!target || id === picked || !commitLineup(setRole(state.lineup, target, lineupAbsences(state)))) render();
        focusRole(role);
      };
      const automatic = button('Automatic', () => choose(null));
      automatic.setAttribute('data-role-auto', role);
      automatic.setAttribute('aria-pressed', String(!picked));
      row.append(automatic);
      fields.append(playerChoices(state, starters, label, picked, choose));
    }
  }
  function focusRole(role: string): void {
    const toggle = fields.querySelector<HTMLElement>(`[data-lineup-role="${role}"]`);
    toggle?.focus();
    if (expanded === role) toggle?.scrollIntoView({ block: 'start' });
  }
  render();
  const off = bus.on('state:changed', render);
  openModal(picker, { region: true, onRemove: () => { off(); if (opener.isConnected) opener.focus(); } });
  focusRole('captain');
}

/** One side's specials: "J. Mere · Flat chat · Jets III" and its tier, framed as a trait chip is. */
function specialsList(side: 'own' | 'rival', heading: string, rows: readonly LineupSpecialRow[]): HTMLElement {
  return el('div', { class: 'nrl-lineup-specials-side', attrs: { 'data-lineup-specials-side': side } },
    el('h3', { text: heading }),
    rows.length === 0 ? el('p', { text: 'No specials on the sheet.' }) : el('ul', {}, ...rows.map((r) => el('li', {
      attrs: { 'data-lineup-special': r.id, 'data-tier': r.tier, 'aria-label': `${r.name}, ${r.special}, ${r.trait}, ${r.tierLabel}` },
    }, el('span', { class: 'nrl-lineup-special-man', text: shortName(r.name) }),
      el('span', { text: `${r.special} · ${r.trait}` }),
      el('span', { class: 'nrl-chip', text: r.tierLabel, attrs: { 'data-tier': r.tier, 'aria-hidden': 'true' } })))));
}

/** The specials under the nine (#1584): ours, then the rival's when known. Null when neither side has a list to show. */
export function specialsPanel(v: LineupSpecials): HTMLDetailsElement | null {
  if (v.own.length === 0 && !v.rival?.rows.length) return null;
  const count = `${v.own.length} ours${v.rival ? ` · ${v.rival.rows.length} theirs` : ''}`;
  return el('details', { class: 'nrl-lineup-pairings nrl-lineup-specials', attrs: { 'data-lineup-specials': '' } },
    el('summary', { text: `Specials · ${count}` }),
    specialsList('own', 'Our sheet', v.own),
    ...(v.rival ? [specialsList('rival', v.rival.name, v.rival.rows)] : []));
}

/** "J. Mere": the first initial and the surname, for a card (SuperCOOKED 30). */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]![0]}. ${parts[parts.length - 1]}` : name;
}

/**
 * MATCHDAY ▸ Game plan (N11, #342; a screen since #1377): attack, defence and the bench
 * rotation. Each pick is kept as it is tapped, and the screen follows the save while it is
 * open. Coach calls ▸ opens the calls the coach can make in the match.
 */
export function openPlanScreen(): HTMLElement {
  ensureLineupStyles();
  const rotation = segmented<Rotation>(ROTATIONS.map((r) => ({ id: r, label: ROTATION_LABEL[r], title: ROTATION_TIP[r] })), null,
    (r) => commitLineup(setRotation(getState().lineup, r)), { class: 'nrl-lineup-rot', label: 'Bench' });
  for (const [r, b] of rotation.buttons) b.setAttribute('data-rotation', r);
  const rotTip = el('span', { class: 'nrl-lineup-rot-tip' });
  const attack = segmented<AttackPreset>(ATTACK_PRESETS.map((p) => ({ id: p, label: PRESET_LABEL[p], title: TACTIC_BLURB[p] })), null,
    (p) => commitLineup(setTactics(getState().lineup, { attack: p })), { class: 'nrl-lineup-tac', label: 'Attack' });
  const defence = segmented<DefencePreset>(DEFENCE_PRESETS.map((p) => ({ id: p, label: PRESET_LABEL[p], title: TACTIC_BLURB[p] })), null,
    (p) => commitLineup(setTactics(getState().lineup, { defence: p })), { class: 'nrl-lineup-tac', label: 'Defence' });
  for (const seg of [attack, defence]) for (const [p, b] of seg.buttons as Map<string, HTMLButtonElement>) b.setAttribute('data-tactic', p);
  // Each side's pick explained in the foot (#351 L2), and what the next opponent plays in the head.
  const hint = el('p', { class: 'nrl-lineup-tac-hint' });
  const planSub = el('span', { class: 'nrl-lineup-plan-sub' });
  const oppLine = el('span', { class: 'nrl-lineup-opp', attrs: { 'data-plan-opponent': '' } });
  const calls = button('Coach calls ▸', () => openCoachCallsScreen({ label: 'Game plan', open: openPlanScreen }), { class: 'nrl-btn-outline' });
  calls.setAttribute('data-plan-calls', '');
  const plan = el('div', { class: 'nrl-lineup nrl-lineup-plan nrl-matchday-body' },
    el('div', { class: 'nrl-lineup-plan-head' }, planSub, oppLine),
    el('div', { class: 'nrl-lineup-plan-rows' },
      el('span', { class: 'nrl-lineup-plan-label', text: 'Attack' }), attack.el,
      el('span', { class: 'nrl-lineup-plan-label', text: 'Defence' }), defence.el,
      el('span', { class: 'nrl-lineup-plan-label', text: 'Bench' }), el('div', { class: 'nrl-lineup-rot-row' }, rotation.el, rotTip)),
    el('div', { class: 'nrl-lineup-plan-foot' }, hint, calls),
  );
  const screen = el('div', { class: 'nrl-screen nrl-matchday-screen', attrs: { 'data-plan-screen': '' } },
    screenHead('', { lead: [matchdayTabs('plan')] }), plan);
  const render = (): void => {
    const s = getState();
    const today = resolveLineup(s.lineup, selectionSquad(s), lineupAbsences(s));
    const lineup = s.lineup;
    const nine = today.starters.flatMap((p, slot) => (p ? [{ ...p, position: LINEUP_SLOTS[slot]!, stats: statsAt(p, LINEUP_SLOTS[slot]!, learningProp(s)) }] : []));
    const tactics = validTactics(lineup.tactics);
    for (const seg of [attack, defence]) for (const [p, b] of seg.buttons) renderPlanFit(b, nine, p);
    attack.set(tactics.attack);
    defence.set(tactics.defence);
    rotation.set(lineup.rotation);
    rotTip.textContent = ROTATION_TIP[lineup.rotation];
    hint.replaceChildren(
      el('b', { text: `${PRESET_LABEL[tactics.attack]}: ` }), TACTIC_BLURB[tactics.attack], el('br'),
      el('b', { text: `${PRESET_LABEL[tactics.defence]}: ` }), TACTIC_BLURB[tactics.defence],
    );
    const league = leagueSeasonView(s);
    const next = league ? nextSeasonFixture(s) : nextFixture(s.league.fixtures, s.week, PLAYER_ID);
    const opp = next ? s.league.clubs.find((c) => c.id === (next.homeId === PLAYER_ID ? next.awayId : next.homeId)) : undefined;
    planSub.textContent = next && opp ? `${league?.next ? `${league.next.dateLabel} · ${league.next.stageLabel}` : roundLabel(next.round)} · v ${opp.name} · ${league?.next?.fixture.neutral ? 'neutral' : next.homeId === PLAYER_ID ? 'home' : 'away'}` : league?.choiceRequired ? 'Choose a league before the next match' : 'Before kick-off';
    oppLine.hidden = !opp;
    if (opp) {
      oppLine.textContent = `${opp.name} play ${styleLine(rivalStyle(opp, playerRivalContext(s)))}`;
      oppLine.title = oppLine.textContent;
    }
  };
  render();
  const off = bus.on('state:changed', () => { if (plan.isConnected) render(); });
  return openScreen(screen, off, 'plan');
}

/** MATCHDAY ▸ Plays (#326; a screen since #1377): the plays owned, tap to take or leave out; a way to the Playbook. */
export function openPlaysScreen(): HTMLElement {
  ensureLineupStyles();
  const playsSub = el('span', { class: 'nrl-lineup-plan-sub' });
  const playsList = el('div', { class: 'nrl-lineup-plays-list', attrs: { 'data-plays-list': '' } });
  const toBook = button('Playbook ▸', () => openPlaybookScreen({ label: 'Plays', open: openPlaysScreen }), { class: 'nrl-btn-outline' });
  toBook.setAttribute('data-plays-playbook', '');
  const body = el('div', { class: 'nrl-lineup nrl-lineup-plan nrl-lineup-plays nrl-matchday-body' },
    el('div', { class: 'nrl-lineup-plan-head' }, playsSub),
    playsList,
    el('div', { class: 'nrl-lineup-plan-foot' }, toBook),
  );
  const sheet = el('div', { class: 'nrl-screen nrl-matchday-screen', attrs: { 'data-plays-sheet': '' } },
    screenHead('', { lead: [matchdayTabs('plays')] }), body);
  const render = (): void => {
    const s = getState();
    const owned = ownedPlays(s);
    const taken = validPlays(s.lineup.plays, owned);
    playsSub.textContent = owned.length === 0 ? 'None bought yet' : `${taken.length} of ${PLAYS.takeMax} · your half calls them in this order`;
    if (owned.length === 0) {
      playsList.replaceChildren(el('p', { class: 'nrl-lineup-plays-empty', text: 'Buy plays on the Playbook: hire an attack coach and he opens a family of them.' }));
      return;
    }
    const nine = todaysNine(s);
    playsList.replaceChildren(...owned.flatMap((id) => {
      const play = PLAYS_BY_ID[id];
      if (!play) return [];
      const at = taken.indexOf(id);
      const full = at < 0 && taken.length >= PLAYS.takeMax;
      const short = playFitShort(play, nine);
      const row = el('button', {
        class: 'nrl-lineup-play',
        attrs: { type: 'button', 'data-play': id, 'aria-pressed': String(at >= 0), title: full ? 'Three is the most' : playFitLine(play, nine) },
        onClick: () => takePlay(id),
      },
      el('span', { class: 'nrl-lineup-play-tick', attrs: { 'aria-hidden': 'true' }, text: at >= 0 ? String(at + 1) : '' }),
      el('span', { class: 'nrl-lineup-play-text' },
        el('span', { class: 'nrl-lineup-play-name' }, play.name, el('span', { class: `nrl-lineup-play-fit${short.ok ? '' : ' nrl-lineup-play-short'}`, text: short.text })),
        el('span', { class: 'nrl-lineup-play-when', text: full ? 'Three is the most: leave one out first' : playWhenLine(play) })));
      if (full) row.setAttribute('data-full', '');
      return [row];
    }));
  };
  render();
  const off = bus.on('state:changed', () => { if (sheet.isConnected) render(); });
  return openScreen(sheet, off, 'plays');
}
