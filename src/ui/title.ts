// Title screen (SuperCOOKED 11): the wordmark on the left, the three save slots on the
// right, each slot's exports, New club and Delete behind its ⋯. Setting up a new club
// has two steps: Club (names and colours with a live jersey) and Start (difficulty and options).
// A new club always starts a League career.
// The loading screen (SuperCOOKED 10) is showLeagueLoading.
//
// Built from document.createElement and one <style> element, no dom.ts helpers:
// it runs before the game's UI is up, and its tests drive it through a tiny stub
// DOM (createElement, appendChild, setAttribute, click listeners, querySelector
// on data attributes). Every hook the tests and e2e scripts use is a data-nrl-*
// attribute. The two steps are all built at once and only shown one at a time
// (data-nrl-setup-step on the panel), so every field keeps its value going back
// and forth, and Start reads them all.

import { initReleaseNotes } from './whatsNew';
import { CLASSIC_RETIRED_TEXT, isClassicSave } from '../core/classicSave';
import {
  captureDeleteSlotTarget, capturePlayerSlot, deleteSlotForPlayer, downloadOriginalSave, exportRecoverySaves, getSlotSummaries, inspectSlots,
  installImportedSaveForPlayer, pickSaveFile, retireClassicSaves, retireClassicSavesForPlayer, setActiveSlot, type DeleteSlotTarget, type SlotInspection, type SlotSummary,
} from '../core/save';
import { cleanName, GROUND_MAX, NAME_MAX } from '../data/names';
import type { LeagueCareerDestination } from '../systems/leagueCareerSetup';
import { buildLabel } from './buildInfo';
import {
  DEFAULT_DIFFICULTY, DEFAULT_PLAYER_COLORS, DIFFICULTIES, PLAYER_PRIMARY_COLORS,
  PLAYER_SECONDARY_COLORS, isValidColorPair, type Difficulty,
} from '../config';
import { defaultKitDesign, kitFromDesign, type Kit } from '../art/match/kit';
import { kitPreviewArt } from '../art/kitPreview';
import { appearanceFor } from '../art/prototype/player';
import { startTitleMusic, stopTitleMusic } from '../fx/titleMusic';
import { CAPTAIN_ID, OPENING_CATALOGUE } from '../content/career/playerCatalogue';
import { profileAppearanceKey } from '../data/playerAppearance';
import { LINEUP_SLOTS } from '../systems/lineup';
import { LOOKS, drawPlayerFrame } from '../art/match/players';
import { encodeCanvas } from '../art/portrait';
import { PLAYER_ID } from '../systems/fixtures';
import { BRAND, type Brand } from '../brand';
import { COLOR_TOKENS as C } from './tokens';
import { titleArt } from './titleArt';
import { fillParentLine, fillWordmark } from './wordmark';
import { COMMERCIAL_AVAILABLE, commercialEnabled } from '../commercial/flags';
import { claimedClub, needsDemo, readPrologue, type Prologue } from '../prologue/session';
import { getEntitlementService } from '../commercial/entitlements';
import { finalsJustEnded, showPrologueEntry } from './prologue/entry';
import { openLoginDialog, openPaywall } from './screens/paywall';
import { HOVER_FILL, listenForPress, MOTION_CSS } from './dom';
import { HINTS } from './tutorial';
import { bus } from '../core/events';
import { ladderStanding } from '../systems/board';
import { ordinal } from './hud';
import { academyClubUnlocked, academyGoalPinned, pinAcademyGoal } from '../core/rogueliteProfile';
import { CARD_WEEK } from '../data/cards';
import { ACADEMY_REQUIREMENT, OPENING_PACK_SIZE, OPENING_LIBRARY_PICKS, type StartingClubId } from '../data/roguelite';
import { experimentOn } from '../labs/flags';
import { currentCareerMode } from '../labs/coordinateSwitch';
import { watchLogoTaps } from '../labs/logoUnlock';
import { careerNamespace, setCareerNamespace } from '../core/storage/local';
import { FINALS_PREFIX } from '../core/storageKeys';
import { FINALS_SLOT } from '../prologue/finalsTrial';
import { acquireSlotWriterSession, releaseSlotWriterSession, slotWriterLocksSupported, withSlotWriter } from '../core/storage/writerSession';
import { reloadApp } from './back';

export type TitleChoice = {
  prologue?: Prologue;
  clubName?: string;
  coachName?: string;
  openAll?: boolean;
  /** Card week (#846, Labs): only a League career takes it, and only with the Labs switch on. */
  cardWeek?: boolean;
  roguelite?: boolean;
  startingClub?: StartingClubId;
  mickPreset?: import('../data/mickDerby').MickPreset;
  difficulty?: Difficulty;
  colors?: [string, string];
  seed?: number;
  groundName?: string;
} & (
  | { mode: 'continue' }
  | { mode: 'new'; careerMode: 'league'; destination: LeagueCareerDestination }
  /** The launch demo's club weeks (#1321), in their own namespace. */
  | { mode: 'finals'; prologue: Prologue }
);

const DEFAULT_CLUB_NAME = 'Cavehole Crushers';
const DEFAULT_GROUND_NAME = 'Cavehole Oval';

const COLOR_NAMES: Record<string, string> = {
  '#f4d03f': 'Gold', '#c0392b': 'Crimson', '#2e6fd8': 'Royal blue', '#e67e22': 'Orange',
  '#8e44ad': 'Purple', '#16a0b8': 'Teal', '#ecf0f1': 'White', '#ffffff': 'White', '#1a1a2e': 'Navy-black',
};

const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export const DIFFICULTY_BLURB: Record<Difficulty, string> = {
  easy: 'More money, cheaper wages, rivals a step slower.',
  normal: "The game as it's meant to be played.",
  hard: 'Less money, dearer wages, sharper rivals.',
};

const modeChanged = 'Another tab switched careers. Reload before continuing.';

/** The two steps of a new club, in order. */
const STEPS = ['Club', 'Start'] as const;
type Step = 1 | 2;

// The pill tint (SuperCOOKED §2): the colour at 12% under the word, 45% round it.
const POS_TINT = 'rgba(20, 195, 142, 0.12)';
const POS_RING = 'rgba(20, 195, 142, 0.45)';
// The outline button (SuperCOOKED §4): 1px white at 30%.
const OUTLINE = 'rgba(255, 255, 255, 0.3)';

// The overlay scrolls when its content is taller than the screen; the auto
// margins on .nrl-title-main centre it only while it fits (justify-content:center
// would push the top of tall content out of reach). Safe-area insets pad every
// side (#347): with the phone turned either way the notch takes one of them. The
// insets come through the frame's --nrl-safe-* (dom.ts) where they are set, env()
// before the frame's stylesheet is in.
export const TITLE_CSS = `
${MOTION_CSS}
.nrl-title { position: absolute; inset: 0; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; align-items: center; box-sizing: border-box;
  padding: calc(12px + var(--nrl-safe-t, env(safe-area-inset-top, 0px))) calc(12px + var(--nrl-safe-r, env(safe-area-inset-right, 0px)))
    calc(24px + var(--nrl-safe-b, env(safe-area-inset-bottom, 0px))) calc(12px + var(--nrl-safe-l, env(safe-area-inset-left, 0px)));
  background: ${C.ink}; color: ${C.text};
  font-family: 'Inter', system-ui, sans-serif; font-size: 0.875rem;
  /* dom.ts's hover fills, under the names its sheet gives them (the title is up before that sheet). */
  --nrl-raised-hover: ${HOVER_FILL.raised}; --nrl-accent-hover: ${HOVER_FILL.accent}; }
.nrl-title * { box-sizing: border-box; }
/* The picture behind the title (#1723, src/scenes/titleScene.ts): a corner of the ground under lights, its foot
   on the screen's foot and wide enough to cover, with the captain and his mates in front. New Club leaves the
   players out, so the kit is the one to look at. The shade over it keeps the words readable. */
.nrl-title { isolation: isolate; }
.nrl-title-scene { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; container-type: size; opacity: 0; }
.nrl-title-scene[data-ready] { opacity: 1; }
.nrl-title-scene canvas { position: absolute; left: 0; bottom: 0; width: max(100cqw, calc(100cqh * 480 / 440)); image-rendering: pixelated; }
.nrl-title-scene .nrl-title-team { z-index: 1; }
.nrl-title-scene:not([data-view="slots"]) .nrl-title-team { display: none; }
.nrl-title-scene::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, rgba(5, 8, 16, 0.62), rgba(5, 8, 16, 0.48) 55%, rgba(5, 8, 16, 0.58)); }
.nrl-title-scene[data-view="setup"]::after { background: rgba(5, 8, 16, 0.8); }
/* Words straight on the picture: a step brighter, on their own dark edge. */
.nrl-title-scene[data-ready] ~ .nrl-title-main :is(.nrl-title-parent, .nrl-title-label, .nrl-title-slottag, .nrl-title-swatch-why, .nrl-title-build),
.nrl-title-scene[data-ready] ~ .nrl-title-build { color: ${C.text2}; }
.nrl-title-scene[data-ready] ~ .nrl-title-main :is(h1, h2, .nrl-title-parent, .nrl-title-label, .nrl-title-slottag, .nrl-title-swatch-why, .nrl-title-btn-text, .nrl-title-veteran, .nrl-title-build),
.nrl-title-scene[data-ready] ~ .nrl-title-build { text-shadow: 0 0 2px ${C.ink}, 0 0 4px ${C.ink}, 0 0 8px ${C.ink}; }
@media (prefers-reduced-motion: no-preference) { .nrl-title-scene { transition: opacity var(--nrl-dur-sheet) var(--nrl-ease-out); } }
/* Controls, as in the game's sheet (#604): no browser tap box, no long-press selection or callout, no double-tap zoom. */
.nrl-title, .nrl-title * { -webkit-tap-highlight-color: transparent; }
.nrl-title :is(button, label) { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
.nrl-title-main { margin: auto 0; width: 100%; max-width: 880px; display: flex; flex-direction: column; gap: 14px; }
.nrl-title-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
/* The wordmark (SuperCOOKED §2): the title text in Archivo Black, its last word in the accent. */
.nrl-title h1 { margin: 0; text-align: center; font-family: 'Archivo Black', 'Arial Black', sans-serif;
  font-weight: 400; font-size: 4.75rem; letter-spacing: -0.04em; line-height: 0.88; text-transform: uppercase; }
.nrl-title h1 .nrl-wordmark-accent { color: ${C.accent}; }
/* The logo takes the Developer settings taps (labs/logoUnlock.ts) without looking or acting like a control:
   no selection, callout or double-tap zoom, and no cursor of its own. */
.nrl-title-name, .nrl-title-name * { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-user-drag: none; }
.nrl-title-logo { display: block; margin: 0 auto; max-width: min(70vw, 360px); max-height: 72px; object-fit: contain; }
.nrl-title-parent { margin: 0; line-height: 1.2; text-align: center; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.625rem;
  letter-spacing: 0.2em; text-transform: uppercase; color: ${C.muted}; }
/* "A SUPERCOOKED GAME": SUPER in Archivo Black, COOKED in the accent. */
.nrl-title-parent :is(.nrl-parent-lead, .nrl-wordmark-accent) { font-family: 'Archivo Black', 'Arial Black', sans-serif; font-weight: 400;
  font-size: 0.875rem; letter-spacing: 0; color: ${C.text}; }
.nrl-title-parent .nrl-wordmark-accent { color: ${C.accent}; }
.nrl-title-parent .nrl-parent-a { margin-right: 0.6em; }
.nrl-title-parent .nrl-parent-z { margin-left: 0.6em; }

/* Loading (SuperCOOKED 10): the wordmark, the parent line, the bar, what it is doing, and a tip at the foot. */
.nrl-title-main-loading { align-items: center; gap: 14px; }
.nrl-title-main-loading h1 { font-size: min(4.75rem, 13vw); }
.nrl-title-main-loading .nrl-title-parent :is(.nrl-parent-lead, .nrl-wordmark-accent) { font-size: 0.8125rem; }
/* Above the dock, below modal and rotation controls. Move a ball along the rail
   using transforms so the compositor can keep moving it during setup tasks. */
[data-nrl-league-loading] { z-index: 60; }
.nrl-title-bar { position: relative; width: min(280px, 70vw); height: 24px; margin-top: 4px; }
.nrl-title-bar::before { content: ''; position: absolute; inset: 10px 0; border-radius: 2px; background: ${C.raised}; }
.nrl-title-bar-run { position: absolute; inset: 0; display: grid; place-items: center; }
.nrl-title-bar-run::before { content: ''; position: absolute; width: 38%; height: 4px;
  background: linear-gradient(90deg, transparent, ${C.accent} 40% 60%, transparent); }
.nrl-title-bar-run::after { content: ''; width: 24px; height: 15px; transform: rotate(-28deg);
  border-radius: 66% 34% 66% 34% / 60% 40% 60% 40%; box-shadow: 0 0 0 2px ${C.ink};
  background: linear-gradient(${C.navy}, ${C.navy}) center / 7px 2px no-repeat,
    linear-gradient(90deg, ${C.accent} 0 21%, ${C.text} 21% 79%, ${C.accent} 79%); }
@media (prefers-reduced-motion: no-preference) {
  .nrl-title-bar-run { animation: nrl-title-run calc(var(--nrl-dur-sheet) * 6) var(--nrl-ease-in-out) infinite alternate; }
  .nrl-title-bar-run::after { animation: nrl-title-spin calc(var(--nrl-dur-sheet) * 4) linear infinite; }
}
@keyframes nrl-title-run {
  from { transform: translateX(max(-40%, var(--nrl-rise) * -10)); }
  to { transform: translateX(min(40%, var(--nrl-rise) * 10)); }
}
@keyframes nrl-title-spin { from { transform: rotate(-28deg); } to { transform: rotate(332deg); } }
.nrl-title-doing { margin: 0; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.8125rem; letter-spacing: 0.1em;
  text-transform: uppercase; color: ${C.text2}; }
.nrl-title-tip { margin: 12px 0 0; max-width: 40rem; text-align: center; font-size: 0.8125rem; line-height: 1.4; color: ${C.muted}; }
.nrl-title-tip b { font-weight: 600; color: ${C.text}; }

/* The slots (SuperCOOKED 11): the wordmark left, the slot cards right. */
.nrl-title-main-slots { flex-direction: row; align-items: center; gap: 40px; max-width: 860px; }
.nrl-title-brand { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 10px; container-type: inline-size; }
/* BIG over COACH, as wide as the column lets it be. */
.nrl-title-brand h1 { text-align: left; font-size: 4rem; font-size: min(5.75rem, 26cqi); }
.nrl-title-brand h1 .nrl-wordmark-lead { display: block; }
.nrl-title-brand h1::after { content: 'Club manager'; display: block; margin-top: 10px; font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.75rem; font-weight: 500; letter-spacing: 0.34em; line-height: 1.2; color: ${C.text2}; }
.nrl-title-brand .nrl-title-parent { margin-top: 4px; text-align: left; }
.nrl-title-side { flex: 0 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.nrl-title-slots { display: flex; flex-direction: column; gap: 8px; }
/* A slot: its words in the first column, its Continue (or New club) and ⋯ beside them, the ⋯'s row under. */
.nrl-title-card { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-rows: repeat(4, auto);
  column-gap: 10px; row-gap: 2px; align-items: center; min-width: 0;
  padding: 10px 10px 10px 14px; border-radius: 12px; background: ${C.navy}; border: 1px solid ${C.line}; }
.nrl-title-card[data-last] { border-color: rgba(255, 107, 26, 0.55); }
.nrl-title-card[data-empty] { border-style: dashed; }
.nrl-title-card > * { grid-column: 1; min-width: 0; }
.nrl-title-card > :is(.nrl-title-btn-go, .nrl-title-btn-row) { grid-column: 2; grid-row: 1 / span 4; }
.nrl-title-card > .nrl-title-more { grid-column: 3; grid-row: 1 / span 4; }
.nrl-title-card > .nrl-title-menu { grid-column: 1 / -1; grid-row: 5; }
.nrl-title-card > .nrl-title-retry { grid-column: 1 / -1; grid-row: 6; padding-top: 4px;
  font-size: 0.8125rem; line-height: 1.35; color: ${C.text}; }
.nrl-title-slotno { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.625rem; letter-spacing: 0.16em; line-height: 1.3;
  text-transform: uppercase; color: ${C.muted}; }
.nrl-title-club { font-family: 'Oswald', 'Arial Narrow', sans-serif; font-weight: 700; font-size: 1.125rem; letter-spacing: 0.03em; line-height: 1.15;
  text-transform: uppercase; overflow-wrap: anywhere; }
.nrl-title-card[data-empty] .nrl-title-club { color: ${C.muted}; }
.nrl-title-when { font-size: 0.75rem; color: ${C.text2}; }
.nrl-title-warn { font-size: 0.75rem; color: ${C.neg}; }
/* The ⋯'s row: the exports, New club over a season, and Delete. */
.nrl-title-menu { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 8px; }
.nrl-title-card:not([data-open="true"]) > .nrl-title-menu { display: none; }
.nrl-title-menu > .nrl-title-btn { flex: 1 1 auto; }
.nrl-title-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 4px; }

/* Buttons (SuperCOOKED §4). */
.nrl-title-btn { min-height: 44px; padding: 0 14px; font-family: 'Oswald', 'Arial Narrow', sans-serif; font-size: 1rem; font-weight: 700;
  letter-spacing: 0.06em; text-transform: uppercase; color: #fff; cursor: pointer;
  background: ${C.button}; border: 0; border-radius: 10px; white-space: nowrap;
  transition: background-color var(--nrl-dur-press) ease; }
/* Hover for a mouse only; a press takes the same fill and shrinks a little (#604), and snaps back. */
@media (hover: hover) and (pointer: fine) { .nrl-title-btn:hover { background: var(--nrl-raised-hover); } }
.nrl-title-btn:active:not(:disabled) { background: var(--nrl-raised-hover); transform: scale(var(--nrl-press));
  transition: background-color var(--nrl-dur-press) ease, transform var(--nrl-dur-press) var(--nrl-ease-out); }
.nrl-title-btn:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.nrl-title-btn-go, .nrl-title-btn-go:hover { background: ${C.accent}; color: ${C.onAccent}; }
.nrl-title-btn-go:active:not(:disabled) { background: var(--nrl-accent-hover); }
.nrl-title-card > .nrl-title-btn-go { min-height: 48px; padding: 0 18px; }
/* A slot's own Continue or New club when another slot holds the screen's one orange (#613): an outline. */
.nrl-title-btn-row, .nrl-title-btn-row:hover { background: transparent; box-shadow: inset 0 0 0 1px ${OUTLINE}; font-size: 0.875rem; padding: 0 16px; }
/* Disabled stays visible and its label says why (#613). */
.nrl-title-btn:disabled, .nrl-title-btn:disabled:hover { background: #1a2540; color: #8f98ab; cursor: default;
  white-space: normal; line-height: 1; }
.nrl-title-btn-small { font-size: 0.875rem; padding: 0 10px; }
.nrl-title-more { width: 44px; padding: 0; font-size: 1rem; letter-spacing: 0; color: ${C.text2}; background: ${C.raised}; }
.nrl-title-more[aria-expanded="true"], .nrl-title-more[aria-expanded="true"]:hover, .nrl-title-more[aria-expanded="true"]:active:not(:disabled) {
  background: ${C.text}; color: ${C.onAccent}; }
/* A quiet word for a button: Import save, Edit. */
.nrl-title-btn-text, .nrl-title-btn-text:hover { background: transparent; color: ${C.text2}; font-size: 0.8125rem; padding: 0 6px; }
/* Destructive (SuperCOOKED §3): amber words on the navy button, never the orange. */
.nrl-title-btn[data-nrl-delete-1], .nrl-title-btn[data-nrl-delete-2], .nrl-title-btn[data-nrl-delete-3],
.nrl-title-btn[data-nrl-start-confirm] { color: ${C.neg}; }
.nrl-title-btn[data-armed], .nrl-title-btn[data-armed]:active:not(:disabled) { background: rgba(255, 138, 61, 0.16); color: ${C.neg};
  box-shadow: inset 0 0 0 1px rgba(255, 138, 61, 0.6); }
.nrl-title-build { position: fixed; right: calc(8px + var(--nrl-safe-r, env(safe-area-inset-right, 0px)));
  bottom: calc(4px + var(--nrl-safe-b, env(safe-area-inset-bottom, 0px))); pointer-events: none; color: ${C.muted};
  font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.625rem; letter-spacing: 0.14em; text-transform: uppercase; }

/* A new club (SuperCOOKED 12–14): the head with ◂ Back and the step bar, the step, and the foot with Next or Start. */
.nrl-title-main-setup { flex: 1 1 auto; min-height: 0; max-height: 36rem; gap: 12px; }
.nrl-title-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.nrl-title-head .nrl-title-btn { flex: 0 0 auto; font-size: 0.8125rem; padding: 0 12px; }
.nrl-title-head h2 { margin: 0; font-family: 'Archivo Black', 'Arial Black', sans-serif; font-size: 1.25rem; font-weight: 400; line-height: 1.1;
  letter-spacing: -0.02em; text-transform: uppercase; flex: 1 0 auto; }
.nrl-title-slottag { margin-left: 0.5em; white-space: nowrap; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.625rem; letter-spacing: 0.14em; color: ${C.muted}; }
.nrl-title-steps { display: flex; gap: 6px; flex: 0 0 auto; }
.nrl-title-stepchip { display: flex; align-items: center; min-height: 1.875rem; padding: 0 12px; border-radius: 999px; white-space: nowrap;
  font-family: 'Oswald', 'Arial Narrow', sans-serif; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  color: ${C.muted}; background: ${C.panel}; border: 1px solid ${C.line}; }
.nrl-title-stepchip[data-state="done"] { color: ${C.pos}; }
.nrl-title-stepchip[aria-current="step"] { background: ${C.text}; color: ${C.onAccent}; border-color: ${C.text}; }
.nrl-title-stepchip > span { white-space: pre; }
.nrl-title-setup { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.nrl-title-setup > .nrl-title-panel { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-title-setup[data-nrl-setup-step="1"] > :not([data-nrl-panel="1"]),
.nrl-title-setup[data-nrl-setup-step="2"] > :not([data-nrl-panel="2"]) { display: none; }
.nrl-title-setupfoot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px 16px; }
.nrl-title-setupfoot .nrl-title-btn-go { min-height: 50px; padding: 0 24px; font-size: 1.0625rem; }
/* The build label sits in the foot, clear of the step (N7, #181), on two lines where it must. */
.nrl-title-setupfoot > .nrl-title-build { position: static; max-width: 12.5em; margin-right: auto; line-height: 1.3; }
.nrl-title-setup:not([data-nrl-setup-step="2"]) ~ .nrl-title-setupfoot > :is(.nrl-title-veteran, .nrl-title-go) { display: none; }
.nrl-title-setup[data-nrl-setup-step="2"] ~ .nrl-title-setupfoot > [data-nrl-next] { display: none; }
.nrl-title-veteran { flex: 1 1 10rem; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 44px;
  font-size: 0.8125rem; line-height: 1.3; color: ${C.text2}; cursor: pointer; }
.nrl-title-veteran[hidden] { display: none; }
.nrl-title-veteran input { width: 20px; height: 20px; flex: 0 0 auto; margin: 0; accent-color: ${C.accent}; }
.nrl-title-go { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px 8px; }
/* Start over? reads first, then Cancel, then Start over on the right (SuperCOOKED §4's confirm). */
.nrl-title-confirm { order: -2; flex: 1 1 100%; text-align: right; font-size: 0.8125rem; line-height: 1.3; color: ${C.neg}; }
.nrl-title-go > [data-nrl-start-cancel] { order: -1; }
.nrl-title-label { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.625rem; letter-spacing: 0.16em; text-transform: uppercase; color: ${C.muted}; }
.nrl-title-input { width: 100%; min-height: 44px; padding: 0 12px; font: inherit; font-size: 0.9375rem; min-width: 0; color: #fff;
  background: ${C.panel}; border: 1px solid ${C.line}; border-radius: 10px; }
.nrl-title-input:focus { outline: none; border-color: ${C.accent}; }
/* A name box and, while the name won't do, why (#616): the rename field's rule and words. */
.nrl-title-entry { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nrl-title-input[aria-invalid="true"] { border-color: ${C.neg}; }
.nrl-title-why { font-size: 0.6875rem; line-height: 1.2; color: ${C.neg}; }
.nrl-title-why:empty { display: none; }

/* Club: the jersey, the names, the two colours. */
.nrl-title-panel-club { display: grid; grid-template-columns: clamp(7.5rem, 20vw, 12.5rem) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 20px; }
.nrl-title-kit { margin: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  padding: 10px; border-radius: 16px; background: ${C.navy}; border: 1px solid ${C.line}; text-align: center; }
.nrl-title-kit img { width: 112px; height: 120px; image-rendering: pixelated; }
.nrl-title-kit-name { max-width: 100%; font-family: 'Oswald', 'Arial Narrow', sans-serif; font-size: 1rem; font-weight: 700; line-height: 1.15;
  letter-spacing: 0.06em; text-transform: uppercase; overflow-wrap: anywhere; }
.nrl-title-panel-club[data-kit-pair] { grid-template-columns: clamp(8rem, 26vw, 15rem) minmax(0, 1fr); }
.nrl-title-kit-pair { display: grid; width: 100%; max-width: clamp(152px, 68vh, 308px); grid-template-columns: repeat(2, minmax(0, 1fr)); border-radius: 10px; overflow: hidden; }
.nrl-title-kit-view { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.nrl-title-kit .nrl-title-kit-pair img { display: block; width: 100%; height: clamp(76px, 34vh, 154px); object-fit: cover; background: linear-gradient(#407950 86%, #326541 86%); }
.nrl-title-kit-side { font-size: 0.625rem; color: ${C.text2}; }
.nrl-title-kit-note { font-size: 0.6875rem; color: ${C.muted}; }
/* The names and colours scroll on short phones. A drag past the list's end stays in the list (#609):
   chained to the screen, it slid BACK and the heading off the top. */
.nrl-title-details { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-content: start; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 3px; }
@media (min-width: 810px) {
  .nrl-title-panel-club[data-kit-pair] .nrl-title-details { grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); }
}
.nrl-title-names, .nrl-title-colours { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.nrl-title-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.nrl-title-swatches { --nrl-sw: 32px; display: flex; flex-wrap: wrap; gap: 10px; max-width: calc(var(--nrl-sw) * 4 + 30px); }
/* A finger's swatches (N14, #263) take six to a row where the column has room, so both colours fit a phone on its side. */
@media (pointer: coarse) { .nrl-title-swatches { --nrl-sw: 44px; gap: 8px; max-width: calc(var(--nrl-sw) * 6 + 40px); } }
.nrl-title-swatch { width: var(--nrl-sw); height: var(--nrl-sw); padding: 0; border: 2px solid transparent; border-radius: 50%; cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15); }
.nrl-title-swatch[aria-pressed="true"] { border-color: ${C.text}; box-shadow: 0 0 0 2px ${C.accent}; }
.nrl-title-swatch:disabled { opacity: 0.3; cursor: default; }
.nrl-title-swatch:active:not(:disabled) { transform: scale(var(--nrl-press)); transition: transform var(--nrl-dur-press) var(--nrl-ease-out); }
.nrl-title-swatch-why { font-size: 0.6875rem; line-height: 1.3; color: ${C.muted}; }

/* Start keeps the mode and club choices in the scroller, with one action at the foot. */
.nrl-title-panel-start { display: flex; flex-direction: column; gap: 10px; padding: 3px; }
.nrl-title-panel-start > * { flex-shrink: 0; }
.nrl-title-modes { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 5fr); gap: 8px; }
.nrl-title-mode { position: relative; min-width: 0; min-height: 44px; display: flex; flex-direction: column; gap: 5px;
  border-radius: 14px; background: ${C.navy}; padding: 12px 14px; cursor: pointer; }
.nrl-title-mode:nth-child(3) { grid-column: 1 / -1; }
.nrl-title-mode input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer;
  -webkit-appearance: none; appearance: none; background: none; border-radius: inherit; border: 1px solid ${C.line}; }
.nrl-title-mode input:checked { border: 2px solid ${C.accent}; }
.nrl-title-mode input:focus-visible { outline: 2px solid ${C.text}; outline-offset: 1px; }
.nrl-title-mode-name { display: flex; align-items: center; gap: 8px; font-family: 'Archivo Black', 'Arial Black', sans-serif; font-size: 1.125rem;
  line-height: 1.1; letter-spacing: -.01em; text-transform: uppercase; overflow-wrap: anywhere; }
.nrl-title-mode-name::before { content: ''; flex: 0 0 14px; height: 14px; border-radius: 50%; border: 2px solid ${C.muted}; box-sizing: border-box; }
.nrl-title-mode input:checked + .nrl-title-mode-name::before { background: ${C.accent}; border-color: ${C.accent}; box-shadow: inset 0 0 0 2px ${C.navy}; }
.nrl-title-mode-copy { font-size: .8125rem; line-height: 1.35; color: ${C.text2}; }
.nrl-title-summary .nrl-title-btn { min-width: 44px; }
.nrl-title-summary { display: flex; align-items: center; gap: 14px; padding: 8px 8px 8px 14px; border-radius: 14px; background: ${C.navy}; border: 1px solid ${C.line}; }
.nrl-title-summary img { width: 48px; height: 52px; flex: 0 0 auto; image-rendering: pixelated; }
.nrl-title-summary .nrl-title-summary-kit-trial { object-fit: contain; }
.nrl-title-summary-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nrl-title-summary-name { font-family: 'Oswald', 'Arial Narrow', sans-serif; font-size: 1.25rem; font-weight: 700; line-height: 1.15; letter-spacing: 0.03em;
  text-transform: uppercase; overflow-wrap: anywhere; }
.nrl-title-summary-line { font-size: 0.75rem; color: ${C.text2}; overflow-wrap: anywhere; }
.nrl-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.nrl-title-choices { display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-title-pick { background: ${C.raised}; }
.nrl-title-pick[aria-pressed="true"], .nrl-title-pick[aria-pressed="true"]:hover, .nrl-title-pick[aria-pressed="true"]:active:not(:disabled) { background: ${C.text}; color: ${C.onAccent}; }
.nrl-title-difs { display: flex; gap: 8px; }
.nrl-title-pick.nrl-title-dif { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 12px 14px;
  border-radius: 14px; background: ${C.panel}; box-shadow: inset 0 0 0 1px ${C.line}; text-align: left; white-space: normal;
  font-family: 'Inter', system-ui, sans-serif; font-weight: 400; letter-spacing: 0; text-transform: none; color: ${C.text}; }
.nrl-title-dif[aria-pressed="true"], .nrl-title-dif[aria-pressed="true"]:hover, .nrl-title-dif[aria-pressed="true"]:active:not(:disabled) {
  background: ${C.panel}; color: ${C.text}; box-shadow: inset 0 0 0 2px ${C.accent}; }
.nrl-title-dif-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
.nrl-title-dif-name { font-family: 'Archivo Black', 'Arial Black', sans-serif; font-size: 1.25rem; line-height: 1.1; letter-spacing: -0.01em; text-transform: uppercase; }
.nrl-title-starting-clubs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
  align-items: center; padding: 12px; background: ${C.navy}; border-radius: 14px; }
.nrl-title-presets { flex-wrap: wrap; }
.nrl-title-presets .nrl-title-preset.nrl-title-dif { background: ${C.raised}; flex: 1 1 10rem; min-width: 0; display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: 6px; padding: 12px 14px; }
.nrl-title-presets .nrl-title-preset[aria-pressed="true"], .nrl-title-presets .nrl-title-preset[aria-pressed="true"]:hover, .nrl-title-presets .nrl-title-preset[aria-pressed="true"]:active:not(:disabled) { background: ${C.text}; color: ${C.onAccent}; }
.nrl-title-starting-clubs[hidden], .nrl-title-starting-clubs [hidden], .nrl-title-starting-clubs p:empty { display: none; }
.nrl-title-starting-clubs > :not([data-starting-local], [data-starting-academy]) { grid-column: 1 / -1; }
.nrl-title-starting-clubs .nrl-title-btn { white-space: normal; overflow-wrap: anywhere; padding-block: 6px; }
.nrl-title-academy-goal { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.nrl-title-academy-goal p { flex: 1 1 20rem; }
.nrl-title-starting-clubs [data-pin-academy] { flex: none; justify-self: start; }
.nrl-title-starting-clubs [data-pin-academy][aria-pressed="true"] { color: ${C.pos}; }
.nrl-title-starting-clubs p { margin: 0; font-size: .8125rem; line-height: 1.4; color: ${C.text2}; }
.nrl-title-dif .nrl-title-difficulty-copy { font-size: 0.75rem; line-height: 1.4; color: ${C.text2}; }
.nrl-title-tag { padding: 3px 7px; border-radius: 999px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.5625rem; line-height: 1.2;
  letter-spacing: 0.12em; text-transform: uppercase; color: ${C.pos}; background: ${POS_TINT}; border: 1px solid ${POS_RING}; }

@media (max-height: 500px) {
  .nrl-title-main { gap: 10px; }
  .nrl-title-main-setup { gap: 8px; }
  .nrl-title-build { position: static; align-self: flex-end; margin-top: 8px; }
  .nrl-title-logo { max-height: 48px; }
  .nrl-title-kit img { width: 84px; height: 90px; }
  .nrl-title-details { gap: 16px; }
  .nrl-title-names, .nrl-title-colours { gap: 8px; }
  .nrl-title-panel-start { gap: 8px; }
  .nrl-title-mode { gap: 4px; padding: 8px 12px; }
  .nrl-title-mode-name { font-size: 1rem; }
  .nrl-title-mode-copy { font-size: .75rem; }
  .nrl-title-summary { padding: 4px 6px 4px 12px; }
  .nrl-title-summary img { width: 37px; height: 40px; }
  .nrl-title-summary-name { font-size: 1.0625rem; }
  .nrl-title-pick.nrl-title-dif { gap: 4px; padding: 8px 12px; }
  .nrl-title-dif-name { font-size: 1.0625rem; }
  .nrl-title-setupfoot .nrl-title-btn-go { min-height: 46px; }
}
@media (max-height: 340px) {
  .nrl-title { padding-bottom: calc(18px + var(--nrl-safe-b, env(safe-area-inset-bottom, 0px))); }
  .nrl-title-main { gap: 6px; }
  /* The jersey gives its column to the names and colours; it is on the Start step's card. */
  .nrl-title-panel-club { grid-template-columns: minmax(0, 1fr); }
  .nrl-title-kit { display: none; }
  .nrl-title-panel-club[data-kit-pair] { grid-template-columns: minmax(7rem, 20vw) minmax(0, 1fr); gap: 8px; }
  .nrl-title-panel-club[data-kit-pair] .nrl-title-kit { display: flex; padding: 4px; }
  .nrl-title-kit-pair { max-width: 128px; }
  .nrl-title-kit .nrl-title-kit-pair img { height: 64px; }
  .nrl-title-summary img { display: none; }
  /* Keep the difficulty cards in view on the 568×320 Start step at the usual text size. */
  .nrl-title-panel-start { gap: 4px; }
  .nrl-title-summary { padding-block: 0; }
  .nrl-title-mode { padding-block: 5px; }
  .nrl-title-pick.nrl-title-dif { padding: 5px 8px; }
  .nrl-title-tag { padding-inline: 4px; }
  .nrl-title-starting-clubs { padding: 8px; }
  html[data-text-size] .nrl-title-starting-clubs > .nrl-title-label { display: none; }
}
/* An iPhone SE on its side (568×320): the build label follows the page instead of sitting in the corner
   over the panel. A phone held upright gets the rotate card. */
@media (max-width: 600px) and (orientation: landscape) {
  .nrl-title-build { position: static; align-self: flex-end; margin-top: 8px; }
}
@media (max-width: 760px) {
  .nrl-title-main-slots { gap: 24px; }
  .nrl-title-head h2 { flex: 1 1 0; min-width: 0; }
  .nrl-title-setupfoot { gap: 6px 8px; }
  .nrl-title-setupfoot .nrl-title-btn-go { padding-inline: 14px; }
  .nrl-title-veteran { flex-basis: 7rem; }
}
/* A narrow phone: the steps not on show are their number (or ✓), so the head keeps one line. */
@media (max-width: 600px) {
  .nrl-title-stepchip:not([aria-current="step"]) .nrl-title-stepname { display: none; }
  html[data-text-size] .nrl-title-slottag { display: block; margin-left: 0; }
  html[data-text-size] .nrl-title-head { column-gap: 8px; }
  html[data-text-size] .nrl-title-setupfoot > .nrl-title-build { max-width: 7.6em; overflow-wrap: anywhere; }
}
@media (max-width: 520px) {
  .nrl-title-main-slots { flex-direction: column; align-items: stretch; gap: 16px; }
  .nrl-title-brand { flex: 0 0 auto; }
  .nrl-title-side { flex: 0 0 auto; }
  .nrl-title-panel-club, .nrl-title-panel-club[data-kit-pair] { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .nrl-title-kit { flex-direction: row; }
  .nrl-title-kit img { width: 48px; height: 52px; }
  .nrl-title-kit-pair { width: min(100%, 8rem); }
  .nrl-title-kit .nrl-title-kit-pair img { height: 54px; }
  .nrl-title-details { grid-template-columns: minmax(0, 1fr); }
  .nrl-title-difs { flex-direction: column; }
  .nrl-title-modes, .nrl-title-starting-clubs { grid-template-columns: minmax(0, 1fr); }
}
`;

// The commercial entries' row (#364), added to the sheet with the commercial flag on only.
const TITLE_COMMERCIAL_CSS = `
.nrl-title-buy { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-title-buy .nrl-title-btn { flex: 1 1 auto; }
`;

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.setAttribute('class', cls);
  if (text !== undefined) e.textContent = text;
  return e;
}

function mkButton(label: string, dataAttr: string, cls = ''): HTMLButtonElement {
  const b = mk('button', `nrl-title-btn${cls ? ` ${cls}` : ''}`, label);
  b.type = 'button';
  b.setAttribute(dataAttr, '');
  return b;
}

/**
 * The title's heading (#363): the brand's logo (the wordmark, or an image from
 * public/), then the parent-brand line when the brand shows it.
 */
export function titleHeading(brand: Brand = BRAND): HTMLElement[] {
  const h1 = mk('h1', 'nrl-title-name');
  if (brand.logo.kind === 'image') {
    const img = mk('img', 'nrl-title-logo');
    img.setAttribute('src', `${import.meta.env.BASE_URL}${brand.logo.src}`);
    img.setAttribute('alt', brand.name);
    h1.appendChild(img);
  } else {
    // The wordmark (SuperCOOKED §2): text, its last word in the accent; named whole for a screen reader.
    fillWordmark(h1, brand);
    h1.setAttribute('aria-label', brand.titleText);
  }
  const out: HTMLElement[] = [h1];
  if (brand.parentBrand.show) {
    // "A SUPERCOOKED GAME", COOKED in the accent.
    const line = fillParentLine(mk('p', 'nrl-title-parent'), brand);
    line.setAttribute('data-nrl-parent-brand', '');
    out.push(line);
  }
  return out;
}

/** The jersey a club in these colours runs out in, as an image URL ('' without a canvas). */
function jerseyUrl(kit: Kit): string {
  try {
    return encodeCanvas(drawPlayerFrame(kit, LOOKS[0]!, 'idle', 0));
  } catch {
    return '';
  }
}

/**
 * The tip under the loading bar: one of the game's first-visit hints (tutorial.ts HINTS), so the
 * loading screen says nothing the game doesn't already say. A different one most times.
 */
export function loadingTip(now = Date.now()): string {
  const hints = Object.values(HINTS);
  return hints.length ? hints[now % hints.length]! : '';
}

/**
 * The loading screen (SuperCOOKED 10) while a League career is prepared: the wordmark, the
 * parent line, a bar that runs (the set-up reports no progress, so it shows none), what it is
 * doing, and a tip at the foot.
 */
export function showLeagueLoading(root: HTMLElement, mode: TitleChoice['mode'] = 'new') {
  const overlay = mk('div', 'nrl-title');
  overlay.setAttribute('data-nrl-league-loading', '');
  overlay.setAttribute('role', 'status');
  const style = document.createElement('style');
  style.textContent = TITLE_CSS;
  overlay.appendChild(style);
  const main = mk('div', 'nrl-title-main nrl-title-main-loading');
  for (const e of titleHeading()) main.appendChild(e);
  const bar = mk('div', 'nrl-title-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-labelledby', 'nrl-loading-stage');
  bar.appendChild(mk('span', 'nrl-title-bar-run'));
  main.appendChild(bar);
  const stage = mk('p', 'nrl-title-doing', mode === 'new' ? 'Preparing your leagues…' : 'Opening your club…');
  stage.setAttribute('id', 'nrl-loading-stage');
  main.appendChild(stage);
  overlay.appendChild(main);
  const hint = loadingTip();
  if (hint) {
    const tip = mk('p', 'nrl-title-tip');
    tip.appendChild(mk('b', '', 'Tip:'));
    tip.appendChild(mk('span', '', ` ${hint}`));
    overlay.appendChild(tip);
  }
  root.appendChild(overlay);
  return {
    element: overlay,
    grounds: () => { stage.textContent = 'Preparing your grounds…'; },
    remove: () => overlay.remove(),
  };
}

// The developer preset always uses playtest slot 1. A retry must re-read
// the marker in case the other page has returned to normal careers.
export function showPlaytestRetry(root: HTMLElement, busy: boolean): void {
  const overlay = mk('div', 'nrl-title');
  overlay.setAttribute('data-nrl-title', '');
  const style = document.createElement('style');
  style.textContent = TITLE_CSS;
  const main = mk('div', 'nrl-title-main nrl-title-main-loading');
  const message = mk('p', 'nrl-title-doing', busy
    ? 'This playtest career is open in another tab. Close it, then retry.'
    : 'Could not open the playtest career. Check storage and retry.');
  message.setAttribute('role', 'alert');
  const retry = mkButton('Retry', 'data-nrl-playtest-retry');
  retry.addEventListener('click', () => location.reload());
  main.append(...titleHeading(), message, retry);
  overlay.append(style, main);
  root.appendChild(overlay);
}

/**
 * Renders the title overlay into `root` (#ui-root). Resolves once with the
 * player's choice, after making that slot active so load()/save() target it,
 * then removes itself.
 */
export function showTitleFlow(root: HTMLElement, error?: string | { retrySlot: number; message: string }): Promise<TitleChoice> {
  initReleaseNotes();
  startTitleMusic();
  return new Promise<TitleChoice>((resolve) => {
    listenForPress();
    const overlay = mk('div', 'nrl-title');
    overlay.setAttribute('data-nrl-title', '');
    const style = document.createElement('style');
    style.textContent = commercialEnabled() ? TITLE_CSS + TITLE_COMMERCIAL_CSS : TITLE_CSS;
    overlay.appendChild(style);

    // The picture behind it all (#1723) comes in once it is painted. Nothing here waits for it.
    const scene = titleArt()?.(overlay);

    const main = mk('div', 'nrl-title-main');
    overlay.appendChild(main);

    // Which build this is (N7, #181): in the screen's corner (at the foot of the page on a phone), or in a
    // new club's foot beside Next; never over the panel.
    const build = mk('div', 'nrl-title-build', `Build ${buildLabel()}`);
    build.setAttribute('data-nrl-build', '');
    overlay.appendChild(build);

    const settingsButton = (onRemove?: () => void, onArchiveDelete?: () => void): HTMLButtonElement => {
      const settings = mkButton('Settings', 'data-nrl-settings', 'nrl-title-btn-small');
      settings.addEventListener('click', () => {
        void import('../fx/audio').then((m) => {
          if (settings.isConnected) m.openTitleSettings(onRemove, onArchiveDelete);
        });
      });
      return settings;
    };

    let settled = false;
    let slotScreenGeneration = 0;
    let opening = false;
    let unsubscribe: (() => void) | undefined;
    const finish = async (slot: number, choice: TitleChoice, refused?: (message: string) => void): Promise<void> => {
      if (settled || opening) return;
      const namespace = choice.mode === 'finals' ? FINALS_PREFIX : careerNamespace();
      if (slotWriterLocksSupported()) {
        const generation = slotScreenGeneration;
        opening = true;
        overlay.inert = true;
        const result = await acquireSlotWriterSession(slot, namespace);
        overlay.inert = false;
        opening = false;
        const stale = generation !== slotScreenGeneration;
        if (stale || !currentCareerMode()) {
          if (result === 'acquired') releaseSlotWriterSession();
          if (!stale) showSlots(modeChanged);
          return;
        }
        if (result === 'cancelled') return;
        if (result !== 'acquired') {
          if (!refused) return showWriterProblem(slot, result);
          return refused(result === 'busy' ? 'The Reapers are open in another tab. Close that tab, then try again.'
            : 'Couldn’t open the Reapers. Check your storage and try again.');
        }
      }
      settled = true;
      unsubscribe?.();
      slotScreenGeneration++;
      setCareerNamespace(namespace);
      setActiveSlot(slot);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      stopTitleMusic();
      resolve(choice);
    };

    const showWriterProblem = (slot: number, status: string): void => {
      showSlots();
      const card = main.querySelector<HTMLElement>(`[data-nrl-slot-${slot}]`);
      if (!card) return;
      const notice = mk('div', 'nrl-title-retry', status === 'busy'
        ? 'Open in another tab. Close that tab, then retry.'
        : 'Could not check this slot. Check storage and try again.');
      notice.setAttribute('role', 'alert');
      card.appendChild(notice);
      card.querySelector('button')?.focus({ preventScroll: true });
      notice.scrollIntoView({ block: 'nearest' });
    };

    // Title operations borrow a slot briefly. Never act on an old screen after
    // a lock grant, file picker or native confirmation. Preserve synchronous
    // deletion on browsers without Web Locks.
    const withTitleSlot = <T>(slot: number, run: (owns: () => boolean) => T | Promise<T>,
      done: (value: T) => void, failure: string): void => {
      const generation = slotScreenGeneration;
      const current = () => !settled && generation === slotScreenGeneration;
      const failed = () => { if (current()) showSlots(failure); };
      if (!slotWriterLocksSupported()) {
        try {
          const value = run(current);
          if (value instanceof Promise) void value.then(v => { if (current()) done(v); }, failed);
          else done(value);
        } catch { failed(); }
        return;
      }
      void withSlotWriter(slot, careerNamespace(), owns => {
        if (!current() || !currentCareerMode()) return null;
        return run(() => current() && owns());
      }).then(result => {
        if (!current()) return;
        if (!('value' in result)) showWriterProblem(slot, result.status);
        else if (result.value === null) showSlots(modeChanged);
        else done(result.value);
      }, failed);
    };

    /** Each slot's ⋯ and its card: opening one closes the others. */
    let menus: { card: HTMLElement; more: HTMLButtonElement }[] = [];
    let opened: HTMLElement | null = null;
    const openMenu = (card: HTMLElement | null): void => {
      opened = card;
      for (const m of menus) {
        const open = m.card === card;
        m.card.setAttribute('data-open', String(open));
        m.more.setAttribute('aria-expanded', String(open));
      }
    };

    const slotCard = (s: SlotSummary, isPrimary: boolean, deleteTarget: DeleteSlotTarget | null): HTMLElement => {
      const renderedGeneration = slotScreenGeneration;
      const newClub = () => {
        if (renderedGeneration === slotScreenGeneration) prepareSetup(s);
      };
      const lead = isPrimary ? 'nrl-title-btn-go' : 'nrl-title-btn-row';
      const card = mk('div', 'nrl-title-card');
      card.setAttribute(`data-nrl-slot-${s.slot}`, '');
      if (s.status === 'empty') card.setAttribute('data-empty', '');
      // The save written last carries the screen's one orange (#613) and says so.
      const last = isPrimary && s.status === 'ok' && !s.classic;
      if (last) card.setAttribute('data-last', '');
      const slotLabel = [`Slot ${s.slot}`, last && 'Last played', s.roguelite && 'Roguelite'].filter(Boolean).join(' · ');
      card.appendChild(mk('div', 'nrl-title-slotno', slotLabel));
      const club = mk('div', 'nrl-title-club',
        s.status === 'ok' ? String(s.clubName)
        : s.status === 'future' ? 'Newer game version'
        : s.status === 'corrupt' ? 'Unreadable save'
        : 'Empty');
      club.setAttribute(`data-nrl-slot-label-${s.slot}`, '');
      card.appendChild(club);
      if (s.status === 'ok') card.appendChild(mk('div', 'nrl-title-when', `Season ${s.season} · Week ${s.week}${s.ladder ? ` · ${ordinal(s.ladder)}` : ''}${s.careerScore === undefined ? '' : ` · Score ${s.careerScore.toLocaleString('en-AU')}`}`));
      if (s.message) card.appendChild(mk('div', 'nrl-title-warn', s.message));

      // The card's one button: Continue on a season, New club where there is none to continue
      // (a retired Classic career sharing its slot with League data is never continued, #819).
      if (s.status === 'ok' && !s.classic) {
        const retry = s.pack === 'uk' && typeof error === 'object' && error.retrySlot === s.slot ? error : undefined;
        const label = retry ? 'Reload to retry' : isPrimary ? 'Continue ▸' : 'Continue';
        const cont = mkButton(label, `data-nrl-continue-${s.slot}`, lead);
        cont.addEventListener('click', () => {
          if (renderedGeneration !== slotScreenGeneration) return;
          // Another tab may have replaced this career since the retry card was painted.
          if (retry) {
            const { result } = capturePlayerSlot(s.slot);
            if (result.status === 'ok' && result.state.pack === 'uk') {
              reloadApp(); // A fresh page can retry a failed module import.
              return;
            }
          }
          void finish(s.slot, { mode: 'continue' });
        });
        card.appendChild(cont);
        if (retry) {
          const notice = mk('div', 'nrl-title-retry', retry.message);
          notice.setAttribute('role', 'alert');
          card.appendChild(notice);
        }
      } else if (s.status !== 'future') {
        const newBtn = mkButton(isPrimary ? 'New club ▸' : 'New club', `data-nrl-new-${s.slot}`, lead);
        newBtn.addEventListener('click', newClub);
        card.appendChild(newBtn);
      }

      // The ⋯: the recovery copies, New club over a season, the original's export, and Delete.
      const menu = mk('div', 'nrl-title-menu');
      menu.id = `nrl-title-menu-${s.slot}`;
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', `Slot ${s.slot}`);
      const what: string[] = [];
      try {
        const originals = exportRecoverySaves(s.slot);
        for (let i = 0; i < originals.length; i++) {
          const copies = mkButton(`Export recovery copy ${i + 1}`, `data-nrl-recovery-${s.slot}-${i}`, 'nrl-title-btn-small');
          copies.addEventListener('click', () => downloadOriginalSave(s.slot, i));
          menu.appendChild(copies);
        }
        if (originals.length) what.push('export');
      } catch { /* unreadable storage is already described on the card */ }
      if (s.status === 'ok' && !s.classic) {
        const newBtn = mkButton('New club', `data-nrl-new-${s.slot}`, 'nrl-title-btn-small');
        newBtn.addEventListener('click', newClub);
        menu.appendChild(newBtn);
        what.push('new club');
      }
      if (s.status !== 'empty') {
        const recover = mkButton('Export original', `data-nrl-recover-${s.slot}`, 'nrl-title-btn-small');
        recover.addEventListener('click', () => downloadOriginalSave(s.slot));
        menu.appendChild(recover);
        // Two taps so a stray one never destroys a season.
        const del = mkButton('Delete', `data-nrl-delete-${s.slot}`, 'nrl-title-btn-small');
        let armed = false;
        del.addEventListener('click', () => {
          if (renderedGeneration !== slotScreenGeneration) return;
          if (!deleteTarget?.current()) {
            showSlots('This slot changed. Review the save and try again.');
            return;
          }
          if (!armed) {
            armed = true;
            del.textContent = 'Really delete?';
            del.setAttribute('data-armed', '');
            return;
          }
          del.disabled = true;
          withTitleSlot(s.slot, owns => deleteSlotForPlayer(s.slot, deleteTarget, owns),
            () => showSlots(), 'Could not delete the slot. The original save was kept.');
        });
        menu.appendChild(del);
        if (!what.includes('export')) what.push('export');
        what.push('delete');
      }
      if (what.length) {
        const more = mkButton('⋯', `data-nrl-more-${s.slot}`, 'nrl-title-more');
        more.setAttribute('aria-label', `More for slot ${s.slot}: ${what.join(', ')}`);
        more.setAttribute('aria-expanded', 'false');
        more.setAttribute('aria-controls', menu.id);
        more.addEventListener('click', () => openMenu(opened === card ? null : card));
        card.setAttribute('data-open', 'false');
        card.appendChild(more);
        card.appendChild(menu);
        menus.push({ card, more });
      }
      return card;
    };

    const inspectTitle = () => inspectSlots((st) => ladderStanding(st).rank);

    // One orange button on the slots screen (#613): Continue on the save written last
    // (SaveMeta.updatedAt; a tie, or saves from before meta, go to the lower slot). With
    // nothing to continue, New club on the first empty slot.
    const primarySlot = ({ summaries, listings: meta }: SlotInspection): number | undefined => {
      const when = (slot: number): number => meta.find((m) => m.slot === slot)?.meta?.updatedAt ?? 0;
      const saved = summaries.filter((s) => s.status === 'ok' && !s.classic);
      if (saved.length) return saved.reduce((a, b) => (when(b.slot) > when(a.slot) ? b : a)).slot;
      return summaries.find((s) => s.status === 'empty')?.slot;
    };

    // Play without holding a career slot. The coach chooses a destination only
    // after the final. A return to the title always inspects the slots afresh.
    const showPrologue = (slots: readonly SlotSummary[]): void => {
      if (!COMMERCIAL_AVAILABLE) return;
      const progress = readPrologue();
      if (!progress.ok) return showSlots(progress.message);
      const previous = progress.run;
      const waiting = slots.some(s => s.prologueId);
      const finished = previous && claimedClub(previous, slots);
      const replay = !!finished || !!(previous?.replay && previous.answered) || (!previous && (waiting || !needsDemo()));
      const generation = ++slotScreenGeneration;
      const current = () => !settled && generation === slotScreenGeneration;
      scene?.clear();
      showPrologueEntry({
        main, current,
        leave: () => { if (current()) showSlots(); },
        open: (run, refused) => { if (current()) void finish(FINALS_SLOT, { mode: 'finals', prologue: run }, refused); },
        setup: run => {
          if (!current()) return;
          const free = getSlotSummaries().find(s => s.status === 'empty');
          if (free) prepareSetup(free, undefined, run);
          else showSlots('Choose a slot for your Local club. You’ll confirm before replacing a save.', 'info');
        },
      }, previous, replay);
    };

    // A message for the player (a failed import or load, a repaired save): a toast over the title
    // (§6), danger unless it is good news, rather than a line under the slots.
    const showSlots = (notice?: string, kind: 'danger' | 'info' = 'danger', inspection = inspectTitle()): void => {
      slotScreenGeneration++;
      main.replaceChildren();
      main.setAttribute('class', 'nrl-title-main nrl-title-main-slots');
      overlay.appendChild(build);
      menus = [];
      opened = null;
      const brand = mk('div', 'nrl-title-brand');
      const heading = titleHeading();
      for (const e of heading) brand.appendChild(e);
      // Five quick taps on the logo show Developer settings in Settings (Leon, 8 Dec 2026).
      watchLogoTaps(heading[0]!);
      main.appendChild(brand);
      const side = mk('div', 'nrl-title-side');
      const slots = mk('div', 'nrl-title-slots');
      const primary = primarySlot(inspection);
      scene?.slots(primary === undefined ? undefined : inspection.careers.get(primary));
      for (const s of inspection.summaries) slots.appendChild(slotCard(s, s.slot === primary, inspection.deleteTargets.get(s.slot) ?? null));
      side.appendChild(slots);

      const foot = mk('div', 'nrl-title-foot');
      const importBtn = mkButton('Import save', 'data-nrl-import', 'nrl-title-btn-text');
      importBtn.addEventListener('click', () => {
        const generation = slotScreenGeneration;
        void pickSaveFile().then((text) => {
          if (text === null || generation !== slotScreenGeneration) return;
          if (isClassicSave(text)) return showSlots(CLASSIC_RETIRED_TEXT);
          const free = getSlotSummaries().find((x) => x.status === 'empty');
          if (!free) return showSlots('All slots are full — delete one before importing.');
          const done = (res: Awaited<ReturnType<typeof installImportedSaveForPlayer>>) => {
            if (!res.ok) return showSlots(res.message === CLASSIC_RETIRED_TEXT ? CLASSIC_RETIRED_TEXT : res.message ? `Import failed: ${res.message}` : 'Import failed: could not write to storage.');
            showSlots(res.repairs.length ? res.repairs[0]!.notification : undefined, 'info');
          };
          // A different tab may fill the last empty slot while the lock is pending.
          const target = captureDeleteSlotTarget(free.slot);
          withTitleSlot(free.slot, owns => {
            if (!target?.current() || capturePlayerSlot(free.slot).result.status !== 'empty') {
              return { ok: false as const, message: 'This slot changed. Review the save and try again.' };
            }
            return installImportedSaveForPlayer(text, free.slot, owns);
          }, done, 'Import failed: could not write to storage.');
        });
      });
      foot.appendChild(importBtn);
      foot.appendChild(settingsButton(undefined, () => showSlots()));
      // #364: the full game and "Already bought? Log in", with the commercial flag on only.
      if (commercialEnabled()) {
        const demo = mkButton('Grand Final Week ▸', 'data-nrl-prologue-entry', 'nrl-title-btn-row');
        demo.addEventListener('click', () => showPrologue(getSlotSummaries()));
        brand.appendChild(demo);
        const buy = mk('div', 'nrl-title-buy');
        const full = mkButton('Get the full game', 'data-nrl-full-game');
        full.addEventListener('click', () => void openPaywall({ reason: 'title' }));
        buy.appendChild(full);
        const login = mkButton('Already bought? Log in', 'data-nrl-login', 'nrl-title-btn-text');
        login.addEventListener('click', () => void openLoginDialog());
        buy.appendChild(login);
        foot.appendChild(buy);
      }
      side.appendChild(foot);
      main.appendChild(side);
      if (notice) bus.emit('ui:notify', { text: notice, kind });
    };

    const prepareSetup = (slot: SlotSummary, summaries?: readonly SlotSummary[], run?: Prologue): void => {
      if (needsDemo() && !run) {
        const slots = summaries ?? getSlotSummaries();
        const progress = readPrologue();
        if (!progress.ok) return showSlots(progress.message);
        if (!progress.run?.accepted || claimedClub(progress.run, slots)) return showPrologue(slots);
        run = progress.run;
      }
      withTitleSlot(slot.slot, () => undefined, () => showSetup(slot, summaries, run), 'Could not check the slot. Try again.');
    };

    // A new club for slot `s.slot`, in two steps. A slot that holds a season asks before Start replaces it.
    const showSetup = (slot: SlotSummary, summaries: readonly SlotSummary[] = getSlotSummaries(), run?: Prologue): void => {
      const generation = ++slotScreenGeneration;
      const currentSetup = (): boolean => !settled && generation === slotScreenGeneration;
      const s = summaries.find((x) => x.slot === slot.slot) ?? slot;
      main.replaceChildren();
      main.setAttribute('class', 'nrl-title-main nrl-title-main-setup');
      let step: Step = 1;

      // ── The head: ◂ Back (a step back; from Club, the slots), the title, the step bar.
      const head = mk('div', 'nrl-title-head');
      const back = mkButton('◂ Back', 'data-nrl-back');
      head.appendChild(back);
      head.appendChild(settingsButton(() => refreshCardWeek()));
      const title = mk('h2', 'nrl-title-step');
      title.appendChild(mk('span', '', 'New club'));
      title.appendChild(mk('span', 'nrl-title-slottag', `Slot ${s.slot}`));
      head.appendChild(title);
      const bar = mk('nav', 'nrl-title-steps');
      bar.setAttribute('aria-label', 'Steps');
      const chips = STEPS.map((name, i) => {
        const chip = mk('span', 'nrl-title-stepchip');
        chip.setAttribute('data-nrl-stepchip', String(i + 1));
        bar.appendChild(chip);
        return { chip, name };
      });
      head.appendChild(bar);
      main.appendChild(head);

      // Reuse the game's existing seed, without drawing from its simulation stream.
      const seed = Date.now() >>> 0;
      let primary = DEFAULT_PLAYER_COLORS[0];
      let secondary = DEFAULT_PLAYER_COLORS[1];
      let difficulty: Difficulty = DEFAULT_DIFFICULTY;

      const setup = mk('div', 'nrl-title-setup');
      setup.setAttribute(`data-nrl-form-${s.slot}`, '');
      setup.setAttribute('data-nrl-setup-step', '1');
      const panel = (n: Step, cls: string): HTMLElement => {
        const p = mk('section', `nrl-title-panel ${cls}`);
        p.setAttribute('data-nrl-panel', String(n));
        p.setAttribute('aria-label', `Step ${n} of ${STEPS.length}: ${STEPS[n - 1]}`);
        setup.appendChild(p);
        return p;
      };
      const field = (label: string, control: HTMLElement): HTMLElement => {
        const row = mk('div', 'nrl-title-field');
        row.appendChild(mk('span', 'nrl-title-label', label));
        row.appendChild(control);
        return row;
      };

      // ── 1 Club: the jersey, the names, the colours.
      const clubPanel = panel(1, 'nrl-title-panel-club');
      const kit = mk('figure', 'nrl-title-kit');
      const jersey = mk('img', 'nrl-title-jersey');
      jersey.setAttribute('alt', 'Your jersey');
      const previewArt = kitPreviewArt();
      const captain = previewArt && OPENING_CATALOGUE.find((player) => player.id === CAPTAIN_ID);
      // Use the opening captain in his natural slot to model the new kit.
      const sample = captain && {
        look: appearanceFor(profileAppearanceKey(captain.id), captain.position),
        number: LINEUP_SLOTS.indexOf(captain.position) + 1,
      };
      const jerseyBack = mk('img', 'nrl-title-jersey');
      if (sample) {
        clubPanel.setAttribute('data-kit-pair', '');
        const pair = mk('div', 'nrl-title-kit-pair');
        for (const [view, image] of [['Front', jersey], ['Back', jerseyBack]] as const) {
          const side = mk('div', 'nrl-title-kit-view');
          image.setAttribute('alt', `Your jersey, ${view.toLowerCase()} view`);
          side.appendChild(image);
          const label = mk('span', 'nrl-title-kit-side', view);
          label.setAttribute('aria-hidden', 'true');
          side.appendChild(label);
          pair.appendChild(side);
        }
        kit.appendChild(pair);
      } else {
        kit.appendChild(jersey);
      }
      const kitName = mk('figcaption', 'nrl-title-kit-name');
      kit.appendChild(kitName);
      kit.appendChild(mk('span', 'nrl-title-kit-note', 'Colours are for looks only'));
      clubPanel.appendChild(kit);
      const details = mk('div', 'nrl-title-details');
      clubPanel.appendChild(details);
      // The club, coach and ground names take the rename rule (#616): a name that won't do
      // says why under its box and holds Next and Start, never cut short. Empty is fine (a default, or no coach).
      const checks: (() => boolean)[] = [];
      const reasons: HTMLElement[] = [];
      const named = (box: HTMLInputElement, max: number, hook: string): HTMLElement => {
        box.setAttribute('maxlength', String(max * 2)); // room past the limit, so the reason shows
        const why = mk('div', 'nrl-title-why');
        why.setAttribute('aria-live', 'polite');
        why.setAttribute(hook, '');
        const check = (): boolean => {
          const c = box.value.trim() ? cleanName(box.value, max) : null;
          const bad = c !== null && !c.ok;
          box.setAttribute('aria-invalid', String(bad));
          why.textContent = c && !c.ok ? c.why : '';
          return !bad;
        };
        box.addEventListener('input', () => { check(); });
        checks.push(check);
        reasons.push(why);
        const entry = mk('div', 'nrl-title-entry');
        entry.appendChild(box);
        entry.appendChild(why);
        return entry;
      };

      const input = mk('input', 'nrl-title-input');
      input.addEventListener('input', () => showNames());
      input.type = 'text';
      input.value = DEFAULT_CLUB_NAME;
      input.setAttribute('data-nrl-clubname', '');
      input.setAttribute('aria-label', 'Club name');
      const names = mk('div', 'nrl-title-names');
      names.appendChild(field('Club name', named(input, NAME_MAX, 'data-nrl-clubname-why')));

      const coachInput = mk('input', 'nrl-title-input');
      coachInput.type = 'text';
      if (run) coachInput.value = run.coachName;
      coachInput.setAttribute('data-nrl-coachname', '');
      coachInput.setAttribute('aria-label', 'Your name');
      coachInput.setAttribute('placeholder', 'Coach');
      names.appendChild(field('Your name', named(coachInput, NAME_MAX, 'data-nrl-coachname-why')));

      const ground = mk('input', 'nrl-title-input');
      ground.type = 'text';
      ground.value = DEFAULT_GROUND_NAME;
      ground.setAttribute('data-nrl-groundname', '');
      ground.setAttribute('aria-label', 'Ground name');
      names.appendChild(field('Ground', named(ground, GROUND_MAX, 'data-nrl-groundname-why')));
      details.appendChild(names);
      const colours = mk('div', 'nrl-title-colours');
      details.appendChild(colours);

      // Curated swatches only; a colour that can't be had stays, faded, and says why.
      const swatches = (label: string, aria: string, attr: string, palette: readonly string[], pick: (c: string) => void) => {
        const box = mk('div', 'nrl-title-swatches');
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', label);
        const buttons: HTMLButtonElement[] = [];
        for (const c of palette) {
          const b = mk('button', 'nrl-title-swatch');
          b.type = 'button';
          b.setAttribute(attr, c);
          b.style.background = c;
          b.addEventListener('click', () => { pick(c); refresh(); });
          buttons.push(b);
          box.appendChild(b);
        }
        colours.appendChild(field(label, box));
        /** Name the swatch, and while it is faded, why. */
        const name = (b: HTMLButtonElement, c: string, why: string): void => {
          const text = `${aria} ${COLOR_NAMES[c] ?? c}${why ? `, ${why}` : ''}`;
          b.setAttribute('aria-label', text);
          b.setAttribute('title', why ? `${COLOR_NAMES[c] ?? c}: ${why}` : (COLOR_NAMES[c] ?? c));
        };
        return { buttons, palette, name };
      };
      const prim = swatches('Main colour', 'Primary', 'data-nrl-primary', PLAYER_PRIMARY_COLORS, (c) => {
        primary = c;
        if (!isValidColorPair(primary, secondary)) {
          secondary = PLAYER_SECONDARY_COLORS.find((x) => isValidColorPair(primary, x)) ?? secondary;
        }
      });
      const sec = swatches('Second colour', 'Secondary', 'data-nrl-secondary', PLAYER_SECONDARY_COLORS, (c) => { secondary = c; });
      colours.appendChild(mk('span', 'nrl-title-swatch-why', 'Faded colours are too close together'));

      // ── 2 Start: the club in a card, difficulty. A new club is a League career.
      const startPanel = panel(2, 'nrl-title-panel-start');
      const summary = mk('div', 'nrl-title-summary');
      const summaryKit = mk('img', sample ? 'nrl-title-summary-kit-trial' : '');
      summaryKit.setAttribute('alt', '');
      summary.appendChild(summaryKit);
      const summaryText = mk('div', 'nrl-title-summary-text');
      const summaryName = mk('span', 'nrl-title-summary-name');
      const summaryLine = mk('span', 'nrl-title-summary-line');
      summaryText.appendChild(summaryName);
      summaryText.appendChild(summaryLine);
      summary.appendChild(summaryText);
      const edit = mkButton('Edit', 'data-nrl-edit', 'nrl-title-btn-text');
      edit.setAttribute('aria-label', 'Edit the club');
      edit.addEventListener('click', () => goTo(1));
      summary.appendChild(edit);
      startPanel.appendChild(summary);

      // The mode lives only in this new-club form. Continue always reads the saved career.
      const modes = mk('div', 'nrl-title-modes');
      modes.setAttribute('role', 'radiogroup');
      modes.setAttribute('aria-label', 'Game mode');
      const mode = (id: string, name: string, copy: string) => {
        const row = mk('label', 'nrl-title-mode');
        const input = mk('input', '');
        input.type = 'radio';
        input.name = `nrl-career-mode-${s.slot}`;
        input.value = id;
        input.setAttribute(`data-nrl-${id}`, '');
        const title = mk('span', 'nrl-title-mode-name', name);
        const detail = mk('span', 'nrl-title-mode-copy', copy);
        title.id = `nrl-mode-${id}`;
        detail.id = `nrl-mode-${id}-detail`;
        input.setAttribute('aria-labelledby', title.id);
        input.setAttribute('aria-describedby', detail.id);
        row.append(input, title, detail);
        return { row, input };
      };
      const { input: management, row: managementRow } = mode('management', 'Management',
        'Train players, recruit and grow your club season by season.');
      const { input: roguelite, row: rogueliteRow } = mode('roguelite', 'Roguelite',
        `Open ${OPENING_PACK_SIZE} cards. Pick up to ${CARD_WEEK.PICKS.match.keep} per League match. Finish a season to save your pack in the library.`);
      management.checked = true;
      modes.append(managementRow, rogueliteRow);
      // Grand Final Week (prologue) starts a Management club only.
      modes.hidden = !!run;
      startPanel.appendChild(modes);

      const diffBox = mk('div', 'nrl-title-difs');
      diffBox.setAttribute('role', 'group');
      diffBox.setAttribute('aria-label', 'Difficulty');
      const firstCareer = summaries.every((x) => x.status === 'empty');
      const diffButtons = new Map<Difficulty, HTMLButtonElement>();
      for (const d of DIFFICULTIES) {
        const b = mkButton('', `data-nrl-difficulty-${d}`, 'nrl-title-pick nrl-title-dif');
        const top = mk('span', 'nrl-title-dif-top');
        top.appendChild(mk('span', 'nrl-title-dif-name', DIFFICULTY_LABEL[d]));
        // A first career: Easy is tagged (#480). The tag reads FIRST CAREER; a screen reader hears the whole hint.
        if (d === 'easy' && firstCareer) {
          const hint = mk('span', 'nrl-title-tag');
          hint.setAttribute('data-nrl-difficulty-hint', '');
          hint.appendChild(mk('span', '', 'First career'));
          hint.appendChild(mk('span', 'nrl-title-sr', '? Start on Easy.'));
          top.appendChild(hint);
        }
        b.appendChild(top);
        b.appendChild(mk('span', 'nrl-title-difficulty-copy', DIFFICULTY_BLURB[d]));
        b.addEventListener('click', () => { difficulty = d; refresh(); });
        diffButtons.set(d, b);
        diffBox.appendChild(b);
      }
      startPanel.appendChild(diffBox);
      // Each card shows its own line; this says the picked one aloud.
      const blurb = mk('p', 'nrl-title-sr');
      blurb.setAttribute('data-nrl-difficulty-blurb', '');
      blurb.setAttribute('aria-live', 'polite');
      startPanel.appendChild(blurb);
      main.appendChild(setup);

      // ── The foot: Next on Club; on Start, the veteran switch and Start.
      const foot = mk('div', 'nrl-title-setupfoot');
      const veteran = mk('input', '');
      veteran.type = 'checkbox';
      veteran.setAttribute('data-nrl-open-all', '');
      const veteranRow = mk('label', 'nrl-title-veteran');
      veteranRow.appendChild(veteran);
      const veteranLabel = mk('span', '');
      veteranRow.appendChild(veteranLabel);
      if (!run) foot.appendChild(veteranRow);
      // Only the separate Card Week test and Silver City presets need Labs.
      const { input: cardWeek, row: cardWeekRow } = mode('card-week', 'Card week (test)',
        'Get starter picks and choose cards after League matches.');
      let startingClub: StartingClubId = 'local';
      const clubs = mk('div', 'nrl-title-starting-clubs');
      clubs.setAttribute('role', 'group');
      clubs.setAttribute('aria-label', 'Starting club');
      const localClub = mkButton('Local · Standard squad', 'data-starting-local', 'nrl-title-dif');
      const academyClub = mkButton('Academy Club', 'data-starting-academy', 'nrl-title-dif');
      const academyStatus = mk('p', '', ACADEMY_REQUIREMENT);
      const pin = mkButton('Pin goal', 'data-pin-academy', 'nrl-title-btn-row');
      const goal = mk('div', 'nrl-title-academy-goal');
      goal.append(academyStatus, pin);
      const pinStatus = mk('p', '');
      pinStatus.setAttribute('role', 'status');
      const refreshClubs = (): void => {
        clubs.hidden = !roguelite.checked;
        if (clubs.hidden) {
          startingClub = 'local';
          return;
        }
        const unlocked = academyClubUnlocked();
        if (!unlocked) startingClub = 'local';
        academyClub.disabled = !unlocked;
        academyClub.textContent = unlocked ? 'Academy Club' : 'Academy Club · Locked';
        localClub.setAttribute('aria-pressed', String(startingClub === 'local'));
        academyClub.setAttribute('aria-pressed', String(startingClub === 'academy'));
        goal.hidden = unlocked;
        academyStatus.hidden = unlocked;
        pin.hidden = unlocked;
        const pinned = academyGoalPinned();
        pin.textContent = pinned ? 'Unpin goal' : 'Pin goal';
        pin.setAttribute('aria-pressed', String(pinned));
      };
      localClub.addEventListener('click', () => { startingClub = 'local'; refreshClubs(); });
      academyClub.addEventListener('click', () => {
        if (academyClubUnlocked()) startingClub = 'academy';
        refreshClubs();
      });
      pin.addEventListener('click', () => {
        if (!currentSetup() || !roguelite.checked) return;
        pinStatus.textContent = pinAcademyGoal(!academyGoalPinned()) ? '' : 'The goal could not be saved. Try again.';
        refreshClubs();
      });
      clubs.append(mk('strong', 'nrl-title-label', 'Starting club'), localClub, academyClub,
        mk('p', '', 'Academy Club starts with 17 players, two young starters, an Assistant Coach and thin veteran cover.'),
        goal, pinStatus,
        mk('p', '', `Bring up to ${OPENING_LIBRARY_PICKS} cards from your library into a new run.`));
      startPanel.insertBefore(clubs, diffBox);
      const silverCity = mk('div', 'nrl-title-starting-clubs');
      silverCity.setAttribute('role', 'group');
      silverCity.setAttribute('aria-label', 'Local squad setup');
      silverCity.appendChild(mk('strong', '', 'Local squad setup'));
      const presets = mk('div', 'nrl-title-difs nrl-title-presets');
      let mickPreset: 'local' | import('../data/mickDerby').MickPreset = 'local';
      const presetButtons = ([
        ['local', 'Local · Standard squad'],
        ['thin', 'Silver City · Thin halves cover'],
        ['ready', 'Silver City · Ready reserve half'],
      ] as const).map(([id, label]) => {
        const button = mkButton(label, 'data-nrl-mick-preset', 'nrl-title-dif nrl-title-preset');
        button.setAttribute('data-nrl-mick-preset', id);
        button.addEventListener('click', () => {
          mickPreset = id;
          refreshSilverCity();
        });
        presets.appendChild(button);
        return [id, button] as const;
      });
      silverCity.appendChild(presets);
      silverCity.appendChild(mk('small', '', ' Silver City presets use the Silver City Miners, Silver City Oval, Normal difficulty and a fixed schedule. Your club name, ground and difficulty apply to Local.'));
      startPanel.appendChild(silverCity);
      // Silver City is a Local preset, so it never pairs with the Academy Club.
      const refreshSilverCity = (): void => {
        const academy = startingClub === 'academy';
        const locked = !roguelite.checked || academy || !experimentOn('card-week');
        if (locked) mickPreset = 'local';
        for (const [id, button] of presetButtons) {
          button.disabled = locked;
          button.setAttribute('aria-pressed', String(id === mickPreset));
        }
      };
      localClub.addEventListener('click', refreshSilverCity);
      academyClub.addEventListener('click', refreshSilverCity);
      const refreshVeteranLabel = (): void => {
        refreshClubs();
        refreshSilverCity();
        silverCity.hidden = !roguelite.checked;
        if (!run) start.textContent = roguelite.checked ? 'Open pack ▸' : 'Start season ▸';
        veteranLabel.textContent = cardWeek.checked || roguelite.checked
          ? "I've played before: open Club tiles now. Four buildings start open. Unlock the rest with blueprints."
          : "I've played before: open every building and Club tile now";
      };
      for (const input of [management, roguelite, cardWeek]) {
        input.addEventListener('change', () => {
          refreshVeteranLabel();
          // Scroll only the panel. scrollIntoView can also take the header off a short phone.
          if (roguelite.checked && startPanel.clientHeight) {
            const top = startPanel.getBoundingClientRect().top;
            const first = modes.getBoundingClientRect().top - 3;
            const last = academyClub.getBoundingClientRect().bottom - startPanel.clientHeight + 3;
            startPanel.scrollTop += Math.max(first, last) - top;
          }
          if (start.parentNode !== go) go.replaceChildren(start);
        });
      }
      const refreshCardWeek = (): void => {
        if (!run && experimentOn('card-week')) {
          if (!cardWeekRow.parentNode) {
            modes.appendChild(cardWeekRow);
            clubs.appendChild(silverCity);
          }
        } else {
          // Closing Labs must not undo an independently selected Roguelite start.
          if (cardWeek.checked) management.checked = true;
          cardWeek.checked = false;
          cardWeekRow.remove();
          silverCity.remove();
        }
        refreshVeteranLabel();
      };
      foot.appendChild(build);
      const next = mkButton('Next ▸', 'data-nrl-next', 'nrl-title-btn-go');
      foot.appendChild(next);
      const go = mk('div', 'nrl-title-go');
      foot.appendChild(go);
      main.appendChild(foot);

      /** The club name and ground as Start would take them, for the jersey's caption and the Start card. */
      const showNames = (): void => {
        const club = cleanName(input.value);
        const name = club.ok ? club.name : (input.value.trim() || DEFAULT_CLUB_NAME);
        kitName.textContent = name;
        summaryName.textContent = name;
        const g = cleanName(ground.value, GROUND_MAX);
        const coach = cleanName(coachInput.value);
        summaryLine.textContent = [
          g.ok ? g.name : DEFAULT_GROUND_NAME,
          coach.ok ? `Coach ${coach.name}` : '',
        ].filter(Boolean).join(' · ');
      };

      const refresh = (): void => {
        prim.buttons.forEach((b, i) => {
          const c = prim.palette[i]!;
          b.disabled = !PLAYER_SECONDARY_COLORS.some((x) => isValidColorPair(c, x));
          b.setAttribute('aria-pressed', String(c === primary));
          prim.name(b, c, b.disabled ? 'no contrasting second colour' : '');
        });
        sec.buttons.forEach((b, i) => {
          const c = sec.palette[i]!;
          const close = !isValidColorPair(primary, c);
          b.disabled = close;
          b.setAttribute('aria-pressed', String(c === secondary));
          sec.name(b, c, close ? 'too close to your main colour' : '');
        });
        for (const [d, b] of diffButtons) b.setAttribute('aria-pressed', String(d === difficulty));
        blurb.textContent = DIFFICULTY_BLURB[difficulty];
        const newKit = kitFromDesign(primary, defaultKitDesign([primary, secondary], PLAYER_ID));
        const url = sample && previewArt ? previewArt(sample.look, newKit, sample.number, 'front') : jerseyUrl(newKit);
        if (url) { jersey.setAttribute('src', url); summaryKit.setAttribute('src', url); }
        if (sample && previewArt) {
          const back = previewArt(sample.look, newKit, sample.number, 'back');
          if (back) jerseyBack.setAttribute('src', back);
        }
        scene?.setup([primary, secondary]);
        showNames();
      };

      /** Show step `n`: its panel, the step bar, what ◂ Back goes to. */
      const goTo = (n: Step): void => {
        step = n;
        setup.setAttribute('data-nrl-setup-step', String(n));
        for (const [i, { chip, name }] of chips.entries()) {
          const at = i + 1;
          chip.replaceChildren();
          chip.appendChild(mk('span', '', `${at < n ? '✓' : at} `));
          chip.appendChild(mk('span', 'nrl-title-stepname', name));
          chip.setAttribute('data-state', at < n ? 'done' : at === n ? 'now' : 'next');
          chip.setAttribute('aria-current', at === n ? 'step' : 'false');
        }
        back.setAttribute('aria-label', n === 1 ? 'Back to the save slots' : `Back to ${STEPS[n - 2]}`);
        refresh();
      };
      back.addEventListener('click', () => {
        if (currentSetup()) step === 1 ? showSlots() : goTo((step - 1) as Step);
      });

      /** Every name passes (each says why when not); show the Club step and focus the first that doesn't. */
      const namesOk = (): boolean => {
        const bad = [0, 1, 2].filter((i) => !checks[i]!());
        if (bad.length) {
          if (step !== 1) goTo(1);
          [input, coachInput, ground][bad[0]!]!.focus();
          // On a short phone the details scroll: bring the reason into view, not only the box.
          reasons[bad[0]!]!.scrollIntoView?.({ block: 'nearest' });
        }
        return bad.length === 0;
      };
      next.addEventListener('click', () => {
        if (!namesOk()) return;
        goTo(2);
        startPanel.scrollTop = 0;
        (roguelite.checked ? roguelite : cardWeek.checked ? cardWeek : management).focus({ preventScroll: true });
      });

      // The phone keyboard (#609): names start with a capital and are not "corrected", and the
      // return key says what it does: on to the next name, then done (the keyboard goes away).
      const nameInputs = [input, coachInput, ground];
      nameInputs.forEach((box, i) => {
        const after = nameInputs[i + 1];
        box.setAttribute('autocapitalize', 'words');
        box.setAttribute('autocorrect', 'off');
        box.setAttribute('spellcheck', 'false');
        box.setAttribute('enterkeyhint', after ? 'next' : 'done');
        box.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          if (after) after.focus(); else box.blur();
        });
      });

      goTo(1);

      const begin = (destination: LeagueCareerDestination): void => {
        if (!currentSetup() || !namesOk()) return;
        const club = cleanName(input.value);
        const name = club.ok ? club.name : DEFAULT_CLUB_NAME;
        const coach = cleanName(coachInput.value);
        const groundName = cleanName(ground.value, GROUND_MAX);
        const labs = experimentOn('card-week');
        const preset = labs && startingClub === 'local' ? mickPreset : 'local';
        void finish(s.slot, {
          mode: 'new', careerMode: 'league', destination, seed, ...(run ? { prologue: run } : {}), clubName: name,
          ...(coach.ok ? { coachName: coach.name } : {}), difficulty, colors: [primary, secondary],
          groundName: groundName.ok ? groundName.name : DEFAULT_GROUND_NAME,
          ...(veteran.checked ? { openAll: true } : {}),
          ...(labs && cardWeek.checked && !roguelite.checked ? { cardWeek: true } : {}),
          ...(roguelite.checked ? {
            roguelite: true, startingClub,
            ...(preset === 'thin' || preset === 'ready' ? { mickPreset: preset } : {}),
          } : {}),
        });
      };
      const start = mkButton(run ? 'See my grounds ▸' : 'Start season ▸', 'data-nrl-start', 'nrl-title-btn-go');
      start.addEventListener('click', () => {
        if (!currentSetup() || !namesOk()) return;
        const {raw, result} = capturePlayerSlot(s.slot);
        if (result.status !== 'ok' && result.status !== 'empty') return showSlots(result.message);
        const destination: LeagueCareerDestination = {slot: s.slot, expectedOriginal: raw};
        const occupant: SlotSummary = result.status === 'empty' ? {slot: s.slot, status:'empty'} : {
          slot: s.slot, status: 'ok', clubName: result.state.clubName, season: result.state.season, week: result.state.week,
        };
        if (occupant.status === 'empty') return begin(destination);
        // A season (or an unreadable save) is in this slot: say what Start replaces first.
        go.replaceChildren();
        const what = occupant.status === 'ok' ? `${occupant.clubName} (S${occupant.season} W${occupant.week})` : 'the unreadable save';
        const ask = mk('div', 'nrl-title-confirm', `Start over? This replaces ${what}.`);
        ask.setAttribute('data-nrl-confirm', '');
        ask.setAttribute('role', 'alert');
        go.appendChild(ask);
        const yes = mkButton('Start over', 'data-nrl-start-confirm');
        yes.addEventListener('click', () => { if (yes.parentNode === go) begin(destination); });
        go.appendChild(yes);
        const no = mkButton('Cancel', 'data-nrl-start-cancel');
        no.addEventListener('click', () => { go.replaceChildren(); go.appendChild(start); });
        go.appendChild(no);
      });
      go.appendChild(start);
      refreshCardWeek();
    };

    // Keep the Classic career before presenting its slot as available for a new club.
    const renderTitle = (retired: boolean): void => {
      const inspection = inspectTitle();
      const { summaries } = inspection;
      if (error) showSlots(typeof error === 'string' ? error : undefined, 'danger', inspection);
      else if (retired) showSlots(CLASSIC_RETIRED_TEXT, 'info', inspection);
      else if (commercialEnabled() && typeof location !== 'undefined' && location.hash === '#replay-prologue') {
        history.replaceState(null, '', location.pathname + location.search);
        showPrologue(summaries);
      }
      // Back from the finals club at full time: straight to how it ended (#1321).
      else if (commercialEnabled() && finalsJustEnded()) showPrologue(summaries);
      else if (summaries.every(x => x.status === 'empty')) prepareSetup(summaries[0]!, summaries);
      else showSlots(undefined, 'danger', inspection);
    };
    if (commercialEnabled()) unsubscribe = getEntitlementService().onChange(() => {
      if (!settled && !needsDemo() && main.classList.contains('gf-entry')) showSlots();
    });
    if (slotWriterLocksSupported()) void retireClassicSavesForPlayer(currentCareerMode).then(renderTitle, () => renderTitle(false));
    else renderTitle(retireClassicSaves());

    root.appendChild(overlay);
  });
}
