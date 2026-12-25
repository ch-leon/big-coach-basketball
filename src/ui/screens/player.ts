import { emptyTally } from '../../systems/matchEventStats';
import { seasonAverages, type SeasonAverages } from '../../systems/seasonStats';
import { careerActionClock } from '../../core/season';
import { quotePlayerSale } from '../../systems/playerTransfers';
import { saleConfirmation } from '../saleConfirmation';
import { playerHistory } from '../playerHistory';
import { discoveredFreeAgents } from '../../systems/playerCareer';
// src/ui/screens/player.ts — the player page (N7, GitHub #185).
//
// Tap a row on the Squad or Recruit screen, or of a rival's squad, and this
// page opens over it as a full sheet (3f, Broadcast Quiet) in three columns.
// Left: ◂ back to where it was opened, the portrait, name, position, age and
// the number he wears, overall and fitness, the contract. Middle: the stat bars
// with this week's training gain, every trait with its tip, morale and why,
// injury risk, this season's and the career tallies. Right: his roles in the
// side (captain) and, pinned at the foot, the actions that apply
// where the player is (sign a free agent; renew, sell or release one of yours)
// through the same system functions the Recruit, Squad and Contracts screens
// call. The view-model (playerPageModel) is pure and unit-tested; the DOM
// renders it. Rename (#398), beside ◂ back, swaps the name for a name field
// for any player: yours, a free agent or a rival's. No Phaser.

import { bus } from '../../core/events';
import { importRoom, importsFullText } from '../../data/imports';
import { heightText } from '../../systems/growth';
import { academyLevel } from '../../systems/youth';
import { getState, setState, stateInstallation, type GameState, type Player, type PlayerStats, type RivalClub, type StatTally } from '../../core/state';
import { save } from '../../core/save';
import { overallRating, playerStars, positionLabel, shownStats } from '../../data/player';
import { gearDef, type GearId } from '../../data/gear';
import { ROMAN, TRAITS, headlineTrait, traitTier, traitTip, type TraitLevel } from '../../data/traits';
import { traitsWithGear } from '../../systems/gear';
import { activeMiniMission, miniMissionComparison, miniMissionLink, miniMissionPending } from '../miniMission';
import { curfewLabels } from '../../systems/miniMissions/curfew';
import { PROGRESSION, MORALE, SQUAD_CAP } from '../../config';
import { moralePoints } from '../../data/morale';
import { renewEarly, renewalRefusal, sellPlayer } from '../../systems/contracts';
import { releasePlayer, signingFee, signingFeeBasis } from '../../systems/freeagency';
import { capRoomFor, releaseTerms, renewalAsk, salaryDemand, contractActionView, activeSalary, leastSalaryDemand } from '../../systems/cap';
import type { Role } from '../../data/promises';
import { moodReasons, moodText, moraleWord, promiseText, resultRun } from '../mood';
import { rolePicker } from '../rolePicker';
import { RECRUIT_NEEDS_CSS, effectView } from '../recruitNeedsView';
import { signingEffect } from '../../systems/recruitNeeds';
import { hasStaff } from '../../systems/staff';
import { signWithUndo } from '../../systems/undo';
import { activePack } from '../../content';
import { PLAYER_ID } from '../../systems/fixtures';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { kitFromColors, type Kit } from '../../art/match/kit';
import { PORTRAIT_H, PORTRAIT_W, TRAINING_KIT, portraitDataUrl } from '../../art/portrait';
import { RAIL_QUERY, ARMED_CLASS, activeScreen, armGuard, armedTap, backButton, button, closeModal, dialogOpen, el, onScreenChange, openModal, segmented, type SegItem } from '../dom';
import { cardFace, ensureCardPartStyles } from '../cards';
import { ensurePartsStyles, fitnessTone, skillIcon, starsEl, statTile, statusPill, type Tone } from '../parts';
import { ensurePlayerTableStyles } from '../playerTable';
import { fmtMoney } from './finance';
import { clubLoopOn } from '../../systems/clubLoop';
import { wornGear } from '../../systems/gear';
import { gearIcon } from '../clubLoop';
import { ensureKitBagStyles, openKitBagScreen } from './kitBag';
import { openSquadScreen } from './squad';
import { formerClubStart, centreGainText, centreUpgrade } from '../../systems/miniMissions/conversion';
import { conditioningStamina, conditioningTrainingText } from '../../systems/miniMissions/conditioning';
import { promiseWords, startsPromise } from '../../systems/miniMissions/promises';
import { missionSpendWarning } from '../../systems/miniMissions/headroom';
import { firstUseText } from '../../systems/miniMissions/evidence';
import { xpText, focusLabel, spendPoint, spendPointBlock, spendSquadPoint } from '../../systems/training';
import { LINEUP_SLOTS, commitLineup, effectiveRating, resolveLineup, setCaptain, learningCentre, statsAt } from '../../systems/lineup';
import { sideCaptain } from '../../match/club/sheets';
import { potentialText } from '../../systems/potential';
import { renamePlayer } from '../../systems/rename';
import { nameField, renameButton } from '../rename';
import { awayPlayerIds, campDisposalProblem } from '../../systems/playerAssignments';
import { EVENT_NAMES } from '../../match/hoops/allstar/words';
import { AT_ALL_STAR, atAllStar, clubReservations, curfewOmitted, lineupAbsences } from '../../systems/playerAvailability';
import { nextReservation, reservationText, tripAttr, tripKind } from '../playerReservations';
import { ordinal } from '../../utils/ordinal';

// ── View-model (pure) ───────────────────────────────────────────────────────

/** Where the player was opened from; decides the actions and the kit. */
export type PlayerContext =
  | { kind: 'squad' }
  | { kind: 'freeAgent' }
  | { kind: 'rival'; club: RivalClub };

export type PlayerActionId = 'sign' | 'renew' | 'sell' | 'release';

export interface PlayerAction {
  id: PlayerActionId;
  /** Button text, e.g. "Renew · $38,000", "Sell +$12,000". */
  label: string;
  /** Small print under the buttons, e.g. "$1,200/wk for 52 weeks". */
  detail?: string;
  enabled: boolean;
  /** Why it is disabled. */
  why?: string;
  danger?: boolean;
  /** Two-tap guard: the button reads this after the first tap. */
  confirm?: string;
}

export interface PlayerPageModel {
  id: string;
  name: string;
  position: string;
  age: number;
  /** "188 cm", with the range he could reach while he is still growing. */
  height: string;
  /** He takes one of a squad's import spots (data/imports.ts). */
  import: boolean;
  overall: number;
  /** "Your squad", "Free agent" or the rival's name. */
  where: string;
  assignment: string | null;
  /** Each stat, and (your own players, N11) what a week's training under the squad focus adds. */
  stats: { label: string; value: number; gain?: number; key: keyof PlayerStats; ceiling?: number; focus?: boolean }[];
  /** The squad's training focus in words, for your own players (N11). */
  trainingFocus: string | null;
  traits: { label: string; tip: string; bad: boolean; name?: string; level?: TraitLevel; blurb?: string; headline?: boolean; lentBy?: GearId }[];
  /** His rating in half stars (SuperCOOKED §3.5: no number on the page). */
  stars?: number;
  /** Level points banked for the coach to spend (your own players only; §7 #1). */
  unspent?: number;
  /** The season his deal ends, when he has a signed one. */
  endSeason?: number | null;
  /** `match`: what it does to his stats in a match, for your own players. */
  morale: { value: number; word: string; reasons: string[]; match: string | null };
  /** "Fit" or "Out 3 weeks". */
  fitness: string;
  /** Fitness as a %, as the Squad table shows it ({@link fitnessPct}). */
  fitnessPct: number;
  /** The number he wears this week (squad only, {@link squadNumbers}), or null. */
  number: number | null;
  /** His jobs in the side (squad only, N11): null for anyone else. */
  roles: { starter: boolean; captain: boolean } | null;
  injured: boolean;
  /** The minutes his deal promises, or null. */
  promise: string | null;
  /** "low", "moderate" or "high". */
  injuryRisk: string;
  /** The contract as it stands: weeks and the weekly wage as paid. */
  contract: { text: string; expiring: boolean };
  /** "Joined in season 1 · 3rd season at the club", squad only. */
  tenure: string | null;
  season: StatTally | null;
  /** This season a game at a time, for anyone who has played in it (#111). */
  averages: SeasonAverages | null;
  career: StatTally | null;
  potential: string;
  xp: string;
  actions: PlayerAction[];
}

const STAT_LABELS: readonly [keyof PlayerStats, string][] = [
  ['speed', 'Speed'], ['strength', 'Strength'], ['stamina', 'Stamina'], ['handling', 'Handling'], ['shooting', 'Shooting'], ['hoopsIQ', ''],
];

/** What his morale does in a match to the stats his page shows: "+4 Handling, +4 Hoops IQ in matches", or null when it moves none. */
export function moraleMatchText(p: Pick<Player, 'morale' | 'stats' | 'position'>): string | null {
  const { handling, hoopsIQ } = moralePoints(p);
  const shown = shownStats(p.position);
  const part = (n: number, stat: string): string[] => (n === 0 ? [] : [`${n > 0 ? '+' : '−'}${Math.abs(n)} ${stat}`]);
  const parts = [...(shown.includes('handling') ? part(handling, 'Handling') : []), ...part(hoopsIQ, activePack().vocab.iqStat)];
  return parts.length ? `${parts.join(', ')} in matches` : null;
}

/** Injury risk in a word, by thirds of the 1–100 range. */
export function riskWord(risk: number): string {
  return risk < 34 ? 'low' : risk < 67 ? 'moderate' : 'high';
}

export { positionLabel } from '../../data/player';

const weeksText = (w: number): string => `${w} week${w === 1 ? '' : 's'}`;

/** The actions that apply where the player is, priced the way the screens price them. */
export function playerActions(p: Player, ctx: PlayerContext, state: GameState): PlayerAction[] {
  const clock = careerActionClock(state);
  p = contractActionView(state, p);
  if (ctx.kind === 'rival') return [];
  if (ctx.kind === 'freeAgent') {
    const fee = signingFee(state, p);
    const salary = salaryDemand(p);
    const full = state.squad.length >= SQUAD_CAP;
    const broke = state.money < fee;
    const imports = !importRoom(state.squad, p);
    const overCap = !capRoomFor(state.squad, state.capAccount, clock.season, leastSalaryDemand(p));
    return [{
      id: 'sign',
      label: `Sign · ${fmtMoney(fee)}`,
      detail: `${signingFeeBasis(state, p)} · ${fmtMoney(salary)} a season on the cap`,
      enabled: !full && !imports && !broke && !overCap,
      ...(full ? { why: `Squad full (${SQUAD_CAP})` }
        : imports ? { why: importsFullText(state.squad) }
        : broke ? { why: `Not enough cash. The signing fee is ${fmtMoney(fee)}.` }
        : overCap ? { why: `Not enough cap room. He costs ${fmtMoney(leastSalaryDemand(p))} a season or more.` }
        : {}),
    }];
  }
  const ask = renewalAsk(p, hasStaff(state, 'welfare'));
  const queued = p.deal?.renewal;
  const start = queued?.startSeason ?? (p.deal && p.deal.endSeason >= clock.season ? p.deal.endSeason + 1 : clock.season);
  const changed = p.deal && ask.salary !== p.deal.salary ? ` ${ask.why}.` : '';
  const blocked = renewalRefusal(state, p, 'starter'); // the least he asks: no role fits when this one doesn't
  const terms = releaseTerms(p, clock.season, clock.week, clock.duration);
  const short = state.money < terms.payout;
  const sale = quotePlayerSale(state, p.id);
  const campReleaseBlock = campDisposalProblem(state, p.id);
  return [
    {
      id: 'renew',
      label: 'Renew',
      detail: queued
        ? `From season ${queued.startSeason} at ${fmtMoney(queued.salary)} a season. No fee.`
        : blocked
          ? blocked.message
          : `From season ${start} at ${fmtMoney(ask.salary)} a season. No fee.${changed}`,
      enabled: !blocked,
      ...(blocked ? { why: blocked.message } : {}),
    },
    {
      id: 'sell',
      label: sale.ok ? `Sell +${fmtMoney(sale.offer.fee)}` : 'No buyer',
      enabled: sale.ok,
      ...(sale.ok ? { detail: `Review offer from ${state.league.clubs.find(c => c.id === sale.offer.buyerId)!.name}.` } : { why: sale.message }),
    },
    {
      id: 'release',
      label: `Release · ${fmtMoney(terms.payout)}`,
      detail: `Frees ${fmtMoney(terms.capFreed)} of this season's cap${terms.nextCapFreed ? ` and ${fmtMoney(terms.nextCapFreed)} next season` : ''}. No signing fee back.`,
      enabled: !short && !campReleaseBlock,
      danger: true,
      confirm: 'Really release?',
      ...(campReleaseBlock ? { why: campReleaseBlock } : short ? { why: `Not enough cash. Releasing him costs ${fmtMoney(terms.payout)}.` } : {}),
    },
  ];
}

/**
 * Where your player sits in the coach's five (N14, #263): "Starting point guard",
 * "On the bench" or "Not picked". Pure.
 */
export function lineupSlotText(state: GameState, playerId: string): string {
  const away = clubReservations(state).find(t=>t.away && t.playerId===playerId);
  if (away) return `Away at ${away.title}`;
  if (atAllStar(state).has(playerId)) return AT_ALL_STAR;
  if (curfewOmitted(state) === playerId) return 'Left out this game';
  if (state.miniMissions?.active?.terms.kind === 'missedCurfew' && state.miniMissions.active.terms.people[0].id === playerId
    && state.squad.find(p => p.id === playerId)?.suspendedWeeks) return 'Suspended';
  // The side as it runs out (injured men covered, the bench topped up), not the saved sheet.
  const side = resolveLineup(state.lineup, state.squad, lineupAbsences(state));
  const slot = side.starters.findIndex((p) => p?.id === playerId);
  if (slot >= 0) return `Starting ${positionLabel(LINEUP_SLOTS[slot]!).toLowerCase()}`;
  if (side.bench.some((p) => p.id === playerId)) return 'On the bench';
  const picked = state.lineup.starters.includes(playerId) || state.lineup.bench.includes(playerId);
  return picked ? 'Picked, but injured' : 'Not picked';
}

/**
 * Fitness, for the Squad table and the player page: 100 less his injury risk
 * (how much his body can take), 0 while he is injured. A ban does not touch it.
 */
export function fitnessPct(p: Pick<Player, 'injuredWeeks' | 'injuryRisk'>): number {
  if (p.injuredWeeks > 0) return 0;
  return Math.max(0, Math.min(100, Math.round(100 - p.injuryRisk)));
}

/**
 * The number each man wears this week, by id: 1–5 the starters by slot
 * (LINEUP_SLOTS order), 6–10 the bench, as the side runs out (injured men
 * covered). Men not in the side have none. Pure.
 */
export function squadNumbers(state: GameState): Map<string, number> {
  const side = resolveLineup(state.lineup, state.squad, lineupAbsences(state));
  const out = new Map<string, number>();
  side.starters.forEach((p, slot) => { if (p) out.set(p.id, slot + 1); });
  side.bench.forEach((p, i) => out.set(p.id, LINEUP_SLOTS.length + 1 + i));
  return out;
}

/** Who starts, and who captains the side that runs out (N11): the coach's pick when he is in the five, else the default, as the Lineup screen and the match work it out. Pure. */
export function sideRoles(state: GameState): { starters: Set<string>; captain?: string } {
  const side = resolveLineup(state.lineup, state.squad, lineupAbsences(state));
  const five = side.starters.flatMap((p, slot) => (p ? [{ ...p, position: LINEUP_SLOTS[slot]!, stats: statsAt(p, LINEUP_SLOTS[slot]!, learningCentre(state)) }] : []));
  const captain = sideCaptain(five, state.lineup.captain);
  return { starters: new Set(five.map((p) => p.id)), ...(captain ? { captain } : {}) };
}

/** One man's jobs from {@link sideRoles}. */
function rolesOf(r: ReturnType<typeof sideRoles>, id: string): { starter: boolean; captain: boolean } {
  return { starter: r.starters.has(id), captain: r.captain === id };
}

/** Everything the page shows, from the player, where he is and the game state. */
export function playerPageModel(p: Player, ctx: PlayerContext, state: GameState): PlayerPageModel {
  const clock = careerActionClock(state);
  p = contractActionView(state, p);
  const squad = ctx.kind === 'squad';
  const headline = headlineTrait(p.traits);
  const queuedDeal = p.deal?.renewal;
  const annual = clock.structural ? activeSalary(p, clock.season) : p.deal?.salary ?? salaryDemand(p);
  const contract = ctx.kind === 'freeAgent'
    ? { text: `Fee ${fmtMoney(signingFee(state, p))} · ${fmtMoney(salaryDemand(p))} a season for the rest of ${clock.structural ? `season ${clock.season}` : 'this season'}`, expiring: false }
    : queuedDeal
      ? { text: `${weeksText(p.contractWeeks)} left on this deal · renewed from season ${queuedDeal.startSeason} at ${fmtMoney(queuedDeal.salary)}/season`, expiring: false }
      : { text: `${weeksText(p.contractWeeks)} left · ${fmtMoney(annual)}/season on the cap`, expiring: p.contractWeeks <= MORALE.EXPIRING_WEEKS };
  const seasonsAtClub = p.joinedSeason !== undefined ? clock.season - p.joinedSeason + 1 : null;
  // Keep the squad focus visible: it now controls level-point spending.
  const focus = state.training?.focus ?? 'balanced';
  const assignment = squad ? reservationText(clubReservations(state), p.id) : null;
  return {
    xp: `Level ${p.level ?? 1} · XP ${Math.floor(p.xp ?? 0)}/${PROGRESSION.XP_PER_LEVEL}`,
    id: p.id,
    name: p.name,
    position: positionLabel(p.position),
    age: p.age,
    import: p.import === true,
    height: heightText(p, academyLevel(state.facilities)),
    overall: overallRating(p),
    where: ctx.kind === 'squad' ? (awayPlayerIds(state).has(p.id) ? 'Your squad' : `Your squad · ${lineupSlotText(state, p.id)}`) : ctx.kind === 'freeAgent' ? (p.junior ? 'Academy prospect' : 'Free agent') : ctx.club.name,
    assignment,
    // Stats train in fractions; the page shows whole numbers.
    stats: shownStats(p.position).map((key) => ({
      label: key === 'hoopsIQ' ? activePack().vocab.iqStat : STAT_LABELS.find(([k]) => k === key)![1],
      value: Math.round(p.stats[key]),
      key,
      ceiling: Math.round(p.ceilings[key] ?? p.stats[key]),
      focus: squad && focus === key,
    })),
    trainingFocus: squad ? focusLabel(focus) : null,
    // Worn-in gear can lend a trait for the match (Specials, #1583): shown here with the item that lends it.
    traits: traitsWithGear(state, p)
      .filter(({ trait: t }) => t.id in TRAITS)
      .map(({ trait: t, lentBy }) => ({
        label: `${TRAITS[t.id].name} ${ROMAN[t.level]}`, tip: `${t.id === headline?.id ? 'Headline trait. ' : ''}${traitTip(t.id)}${lentBy ? ` Lent by ${gearDef(lentBy).name}.` : ''}`, bad: TRAITS[t.id].bad ?? false,
        name: TRAITS[t.id].name, level: t.level, blurb: TRAITS[t.id].blurb, headline: t.id === headline?.id,
        ...(lentBy ? { lentBy } : {}),
      })),
    stars: playerStars(p),
    unspent: squad ? p.unspentPoints ?? 0 : 0,
    endSeason: ctx.kind === 'freeAgent' ? null : (queuedDeal ? null : p.deal?.endSeason ?? null),
    morale: { value: p.morale, word: moraleWord(p.morale), reasons: squad ? moodReasons(p, resultRun(state)) : [], match: squad ? moraleMatchText(p) : null },
    promise: squad ? promiseText(p) : null,
    fitness: p.injuredWeeks > 0 ? `Out ${weeksText(p.injuredWeeks)}` : (p.suspendedWeeks ?? 0) > 0 ? `Banned ${weeksText(p.suspendedWeeks ?? 0)}` : 'Fit',
    injured: p.injuredWeeks > 0 || (p.suspendedWeeks ?? 0) > 0,
    fitnessPct: fitnessPct(p),
    number: squad ? squadNumbers(state).get(p.id) ?? null : null,
    roles: squad ? rolesOf(sideRoles(state), p.id) : null,
    injuryRisk: riskWord(p.injuryRisk),
    contract,
    tenure: squad && seasonsAtClub !== null
      ? `Joined in season ${p.joinedSeason} · ${ordinal(seasonsAtClub)} season at the club`
      : null,
    season: squad && p.seasonStats && p.seasonStats.season === state.season
      ? p.seasonStats : squad ? emptyTally() : null,
    averages: p.seasonStats?.season === state.season ? seasonAverages(p.seasonStats) : null,
    career: p.career ?? null,
    potential: potentialText(p),
    actions: playerActions(p, ctx, state),
  };
}

/** "12 games · 140 points · 61 rebounds · 33 assists". */
export function fmtTally(t: StatTally): string {
  const n = (v: number, one: string, many: string): string => `${v} ${v === 1 ? one : many}`;
  return [n(t.games, 'game', 'games'), n(t.points, 'point', 'points'), n(t.rebounds, 'rebound', 'rebounds'), n(t.assists, 'assist', 'assists')].join(' · ');
}

/** A season's averages as a strip: the head, what it stands for and the number; – for what was not counted or never tried. */
export function averageCells(a: SeasonAverages): { head: string; name: string; value: string }[] {
  const n = (v: number | null): string => (v === null ? '–' : v.toFixed(1));
  const pct = (v: number | null): string => (v === null ? '–' : `${Math.round(v)}%`);
  return [
    { head: 'GP', name: 'Games played', value: String(a.games) },
    { head: 'MIN', name: 'Minutes a game', value: n(a.minutes) },
    { head: 'PTS', name: 'Points a game', value: n(a.points) },
    { head: 'REB', name: 'Rebounds a game', value: n(a.rebounds) },
    { head: 'AST', name: 'Assists a game', value: n(a.assists) },
    { head: 'STL', name: 'Steals a game', value: n(a.steals) },
    { head: 'BLK', name: 'Blocks a game', value: n(a.blocks) },
    { head: 'FG', name: 'Shots made', value: pct(a.shots) },
    { head: '3PT', name: 'Threes made', value: pct(a.threes) },
    { head: 'FT', name: 'Free throws made', value: pct(a.frees) },
  ];
}

// ── DOM ─────────────────────────────────────────────────────────────────────

const PLAYER_STYLE_ID = 'nrl-player-styles';

function ensurePlayerStyles(): void {
  ensurePlayerTableStyles();
  if (document.getElementById(PLAYER_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PLAYER_STYLE_ID;
  style.textContent = PLAYER_CSS;
  document.head.appendChild(style);
}

/** The page's stylesheet (exported for tests). */
export const PLAYER_CSS = `
/* SuperCOOKED 35–37: one sheet over the one it was opened from (a region dialog, #203: the dock stays
   whole below it). Solid navy: the sheet under it must not show through. */
.nrl-dialog-region .nrl-modal.nrl-player-modal {
  width: 100%;
  max-width: 1180px;
  height: 100%;
  max-height: 100%;
  background: var(--nrl-navy);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  padding: 12px 16px;
}
/* The header (who he is, how he is), the tabs, the tab's page (it scrolls), its foot (it holds still). */
.nrl-player {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 0.8125rem;
}
.nrl-player > * { flex: 0 0 auto; min-width: 0; }
.nrl-player-head { display: flex; align-items: center; gap: 12px; min-width: 0; }
.nrl-player-head .nrl-back { flex: 0 0 auto; }
.nrl-player-portrait { flex: 0 0 auto; width: 64px; height: auto; border-radius: 8px; background: var(--nrl-raised); image-rendering: pixelated; }
.nrl-player-id { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nrl-player-name { font-family: var(--nrl-f-display); font-size: 1.375rem; line-height: 1; letter-spacing: -0.02em; text-transform: uppercase; overflow-wrap: anywhere; }
.nrl-player-meta { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-player-pills { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }
.nrl-player-head .nrl-stars { flex: 0 0 auto; font-size: 1.625rem; }
.nrl-player-bar { display: flex; align-items: center; gap: 10px; min-width: 0; }
.nrl-player-bar .nrl-seg { flex: 0 1 auto; }
.nrl-player-bar .nrl-rename-open { margin-left: auto; }
/* His season a game: ten numbers in a row, five by two on a narrow phone. */
.nrl-player-season dl { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; margin: 4px 0 0; }
.nrl-player-season dl > div { padding: 5px 2px; border-radius: 8px; background: var(--nrl-panel); text-align: center; }
.nrl-player-season dt { font: 700 0.75rem var(--nrl-f-num); color: var(--nrl-muted); }
.nrl-player-season dd { margin: 0; font: 700 0.9375rem var(--nrl-f-num); font-variant-numeric: tabular-nums; }
@media (max-width: 600px) { .nrl-player-season dl { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
/* The tab's page: it scrolls on its own; the header, the tabs and the foot hold still (#415). */
.nrl-player-panel { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 8px; }
.nrl-player-panel > * { flex-shrink: 0; }
.nrl-player-foot { display: flex; align-items: center; gap: 10px; min-height: 44px; }
.nrl-player-foot > .nrl-player-where { flex: 1 1 auto; min-width: 0; }
.nrl-player-where { font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-player-out { color: var(--nrl-neg); }
/* Stats: his four as big tiles (00's stat tile); the faint bar is the ceiling. */
.nrl-player-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.nrl-player-stats .nrl-stat-tile { display: grid; grid-template-columns: 1fr auto; grid-template-rows: 1fr auto auto; align-items: center; }
.nrl-player-stats :is(.nrl-stat-label, .nrl-stat-bar) { grid-column: 1 / -1; }
.nrl-player-stats :is(.nrl-spend-plus, .nrl-spend-capped) { grid-area: 2 / 2; }
.nrl-player-stats .nrl-stat-value { grid-area: 2 / 1; }
@media (max-width: 520px) {
  .nrl-player-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.nrl-btn.nrl-spend-plus { position: relative; width: 36px; min-width: 36px; min-height: 36px; height: 36px; padding: 0; border-radius: 8px; font-family: var(--nrl-f-display); font-size: 1.25rem; }
.nrl-btn.nrl-spend-plus::after { content: ''; position: absolute; inset: -4px; }
.nrl-spend-capped { display: grid; align-items: center; min-height: 36px; max-width: 4em; text-align: end; font-family: var(--nrl-f-label); font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-spend-left { font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-accent); }
/* Trait faces wrap into the scrollable tab, with room for the full trait copy. */
.nrl-player-traits { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; padding: 2px 0 8px; }
.nrl-player-trait .nrl-cardpart-title { display: block; overflow: visible; }
.nrl-player:has(> [data-player-panel="traits"]) .nrl-back { min-height: 44px; }
/* Deal: his jobs in the side, then the contract card with its deals. */
.nrl-player-deal-tab { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.nrl-player-deal-tab.nrl-player-deal-one { grid-template-columns: minmax(0, 1fr); }
.nrl-player-jobs { display: flex; flex-direction: column; gap: 8px; }
.nrl-player h3 { margin: 0; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-btn.nrl-player-role { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 48px; padding: 0 12px 0 14px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); font-size: 1rem; }
.nrl-player-role .nrl-skill-icon { margin-inline-end: .25em; }
.nrl-player-role-knob { flex: 0 0 auto; width: 38px; height: 22px; padding: 3px; box-sizing: border-box; border-radius: 11px; background: var(--nrl-line); display: flex; align-items: center; }
.nrl-player-role-knob::before { content: ''; width: 16px; height: 16px; border-radius: 50%; background: var(--nrl-muted); }
.nrl-player-role[aria-pressed="true"] .nrl-player-role-knob { background: var(--nrl-accent); justify-content: flex-end; }
.nrl-player-role[aria-pressed="true"] .nrl-player-role-knob::before { background: var(--nrl-on-accent); }
.nrl-player-role-state { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.nrl-player-contract { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-player-contract-ends { font-family: var(--nrl-f-display); font-size: 1.375rem; line-height: 1; text-transform: uppercase; letter-spacing: -0.02em; }
${RECRUIT_NEEDS_CSS}
.nrl-player-deal { font-size: 0.8125rem; line-height: 1.35; color: var(--nrl-text-2); }
.nrl-player-expiring { color: var(--nrl-neg); }
/* What he says about a promised run of starts (#1777), and when it ended: in the space beside the deals. */
.nrl-player-actions:has(> .nrl-player-promise) { align-self: stretch; align-items: center; flex-wrap: nowrap; }
.nrl-player-promise { flex: 1 1 0; min-width: 0; font-size: 0.8125rem; line-height: 1.3; color: var(--nrl-text); }
.nrl-player-promise small { font-size: 0.6875rem; color: var(--nrl-muted); white-space: nowrap; }
.nrl-player-promise-short { display: none; }
/* A short sheet at Larger text has room for the Contracts wording only, so Renew stays on screen. */
@media (max-height: 400px) {
  html[data-text-size="larger"] .nrl-player-promise-long { display: none; }
  html[data-text-size="larger"] .nrl-player-promise-short { display: inline; }
}
@media (max-width: 600px) {
  .nrl-player-actions:has(> .nrl-player-promise) { flex-wrap: wrap; justify-content: flex-end; }
  .nrl-player-promise { flex-basis: 100%; }
}
/* The deals sit in the page's foot (3f), pinned while there's room for the panel. */
.nrl-player-deal-foot { flex-direction: column; align-items: flex-end; gap: 6px; }
.nrl-player-deal-foot .nrl-player-why { flex: 0 0 auto; align-self: stretch; }
.nrl-player-actions { flex: 0 0 auto; display: flex; gap: 8px; }
.nrl-player-actions .nrl-btn { min-width: 7.5rem; padding: 0 14px; white-space: normal; }
/* What each deal costs, and why one is shut (in amber, SuperCOOKED §3.2). Whole lines, wrapped (#415). */
.nrl-player-why { display: flex; flex-direction: column; gap: 2px; font-size: 0.6875rem; line-height: 1.35; color: var(--nrl-muted); }
.nrl-player-why .nrl-attn { color: var(--nrl-neg); }
/* Record: the lines the first view leaves out (level, potential, condition, tallies, club history). */
.nrl-player-line { font-size: 0.8125rem; line-height: 1.45; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-player-line b { color: var(--nrl-muted); font-weight: 500; }
.nrl-player [data-club-history] { flex: 0 0 auto; }
.nrl-player [data-club-history] h3 { margin-top: 6px; }
/* Short sheets (667×375, 956×330): the tiles and the head close up so the stats fit unscrolled. */
@media (max-height: 400px) {
  .nrl-dialog-region .nrl-modal.nrl-player-modal { padding: 8px 12px; }
  .nrl-player { gap: 6px; }
  .nrl-player-name { font-size: 1.125rem; }
  .nrl-player-portrait { width: 52px; }
  .nrl-player-head .nrl-stars { font-size: 1.25rem; }
  .nrl-player-stats { gap: 6px; }
  .nrl-player-stats .nrl-stat-tile { padding: 6px 8px; gap: 3px; }
  .nrl-player-stats .nrl-stat-label { line-height: 1.1; letter-spacing: .025em; }
  .nrl-player-stats .nrl-stat-value { font-size: 1.75rem; }
  .nrl-player-head .nrl-back { min-height: 36px; }
}
/* While a mission player is spending, Done restores the tab bar. Reserve
   the short phone sheet for the tiles and the two confirmation controls. */
@media (max-height: 420px) {
  .nrl-player:has([data-mini-spending]) :is(.nrl-player-bar,.nrl-player-pills,.nrl-stars,.nrl-player-portrait,.nrl-player-meta) { display: none; }
  .nrl-player:has([data-mini-spending]) .nrl-player-head .nrl-back { min-height: 44px; }
  .nrl-player:has([data-mini-spending]) .nrl-player-foot { gap: 6px; }
  .nrl-player:has([data-mini-spending]) .nrl-player-foot .nrl-btn { flex: none; padding-inline: 8px; }
  .nrl-player [data-mini-spending] .nrl-spend-plus { min-width: 44px; width: 44px; height: 44px; top: 4px; right: 4px; }
}
/* The shortest landscape sheets still have room to read the Deal panel above its actions. */
@media (max-height: 340px) {
  .nrl-dialog-region .nrl-modal.nrl-player-modal { padding-block: 4px; }
  .nrl-player { gap: 4px; }
  .nrl-player-portrait { width: 44px; }
}
/* A narrow phone (667): the pills give way to the name; the deal's two halves stack when Large. */
@media (max-width: 760px) {
  .nrl-player-head { gap: 8px; }
  .nrl-player-pills { gap: 4px; }
  .nrl-player-pills .nrl-pill { min-height: 1.375rem; padding: 0 7px; font-size: 0.6875rem; gap: 4px; }
  .nrl-player-head .nrl-stars { font-size: 1.125rem; }
  .nrl-player-portrait { width: 44px; image-rendering: auto; }
}
/* Give long names room without squeezing the scrollable tab below a readable line. */
@media (max-width: 600px) {
  .nrl-player-pills { flex-direction: column; align-items: flex-start; }
  .nrl-player-portrait { width: 36px; image-rendering: auto; }
}
/* Give the name the rest of the first line on a narrow portrait sheet. */
@media (max-width: 420px) and (orientation: portrait) {
  .nrl-player-head { display: grid; grid-template-columns: fit-content(7rem) 36px minmax(0, 1fr) auto; gap: 6px 8px; }
  .nrl-player-head .nrl-back { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .nrl-player-id { grid-column: 3 / -1; }
  .nrl-player-pills { grid-row: 2; grid-column: 1 / 4; flex-flow: row wrap; align-items: center; }
  .nrl-player-head .nrl-stars { grid-row: 2; grid-column: 4; justify-self: end; }
}
/* A short, narrow sheet cannot fit the full header, tabs and Deal actions around
   a readable panel. Scroll the whole sheet so every line and control stays reachable. */
@media (max-width: 600px) and (max-height: 400px) {
  .nrl-player { display: block; overflow-y: auto; overscroll-behavior: contain; }
  .nrl-player > * + * { margin-top: 6px; }
  .nrl-player-panel { overflow-y: visible; }
  .nrl-player:has([data-mini-spending]) { padding-inline-end: 8px; }
}
/* A narrow rail leaves less space for a long name. Keep the header small enough for the tabs;
   give the Deal actions one row and let their supporting copy wrap below it. */
@media ${RAIL_QUERY} and (max-height: 440px) and (max-width: 900px) {
  .nrl-player-head { gap: 6px; }
  .nrl-player-id .nrl-player-name { overflow-wrap: anywhere; }
  .nrl-player-pills { flex: 0 1 auto; min-width: 0; flex-wrap: wrap; }
  .nrl-player-bar .nrl-seg { min-width: 0; overflow-x: auto; }
  .nrl-player-bar .nrl-seg > .nrl-btn { flex: 0 0 auto; }
  .nrl-player-bar .nrl-rename-open { flex: none; padding-inline: 6px; }
  .nrl-player-actions { flex-wrap: wrap; max-width: 100%; gap: 4px; }
  .nrl-player-actions .nrl-btn { min-width: 44px; padding-inline: 8px; }
}
/* A short Deal sheet at Larger text needs the same fallback when several
   explanations in the footer leave too little room for contract text (#1459). */
@media (max-height: 400px) {
  html[data-text-size="larger"] .nrl-player:has(> .nrl-player-deal-foot .nrl-player-why > :nth-child(2)) {
    display: block;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  html[data-text-size="larger"] .nrl-player:has(> .nrl-player-deal-foot .nrl-player-why > :nth-child(2)) > * + * { margin-top: 6px; }
  html[data-text-size="larger"] .nrl-player:has(> .nrl-player-deal-foot .nrl-player-why > :nth-child(2)) > .nrl-player-panel { overflow-y: visible; }
}
html[data-text-size] .nrl-player-name { font-size: 1.125rem; overflow-wrap: break-word; }
@media (max-width: 760px) {
  html[data-text-size] .nrl-player-deal-tab { grid-template-columns: minmax(0, 1fr); }
  html[data-text-size] .nrl-player-head .nrl-stars { font-size: 0.875rem; }
  html[data-text-size] .nrl-player-stats .nrl-stat-label { font-size: 0.6875rem; }
}
`;

const FAILURE: Record<string, string> = {
  'squad-full': 'Squad is full — release a player first.',
  'insufficient-funds': 'Not enough cash.',
  'over-cap': 'Not enough salary-cap room.',
  'not-found': 'That player is no longer there.',
  'already-renewed': 'A renewal is already queued.',
  'not-final-season': 'A renewal waits until the last season of his deal.',
  'no-buyer': 'No club has bought him. Nothing was changed.',
};

/** Run an action through the system function that owns it. */
function runAction(id: PlayerActionId, playerId: string, role?: Role): { ok: boolean; reason?: string; message?: string } {
  const s = getState();
  switch (id) {
    case 'sign': return signWithUndo(playerId, role); // with a 5-second Undo (#370)
    case 'renew': return renewEarly(s, playerId, role);
    case 'sell': return sellPlayer(s, playerId);
    case 'release': return releasePlayer(s, playerId);
  }
}

/** The kit the portrait wears: the club's on a squad or rival player, the training top on a free agent. */
function kitFor(ctx: PlayerContext, state: GameState): Kit {
  if (ctx.kind === 'freeAgent') return TRAINING_KIT;
  if (ctx.kind === 'rival') return kitFromColors(ctx.club.colors, ctx.club.id);
  const colors = state.league.clubs.find((c) => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS;
  return kitFromColors(colors, PLAYER_ID);
}

/** Where the player is now, by id, or null once he has moved on. */
function findPlayer(id: string, ctx: PlayerContext, state: GameState): Player | null {
  const list = ctx.kind === 'squad' ? state.squad : ctx.kind === 'freeAgent' ? discoveredFreeAgents(state) : (ctx.club.squad ?? []);
  return list.find((p) => p.id === id) ?? null;
}

/** The back button's label: the sheet the page was opened from. */
function backLabel(ctx: PlayerContext): string {
  return ctx.kind === 'squad' ? 'Squad' : ctx.kind === 'freeAgent' ? 'Recruit' : ctx.club.name;
}

/** The page's four tabs (SuperCOOKED 35–37, and Record for what the first view leaves out). */
type PlayerTab = 'stats' | 'traits' | 'deal' | 'record';
const PLAYER_TABS: readonly SegItem<PlayerTab>[] = [
  { id: 'stats', label: 'Stats' },
  { id: 'traits', label: 'Traits' },
  { id: 'deal', label: 'Deal' },
  { id: 'record', label: 'Record', title: 'Level, potential, condition, tallies and club history' },
];

/** Morale's tone for its pill (SuperCOOKED §3.7, moraleWord's bands): happy good, content neither, then watch, then bad. */
export function moraleTone(m: number): Tone {
  return m >= 70 ? 'pos' : m >= 50 ? 'muted' : m >= 30 ? 'neg' : 'alert';
}

/** The fitness pill: "Fit 88%" in its tone, or "Out 3 wk" / "Banned 2 wk" in red. */
function fitnessPill(p: Player, pct: number): HTMLElement {
  if (p.injuredWeeks > 0) return statusPill(`Out ${p.injuredWeeks} wk`, 'alert');
  if ((p.suspendedWeeks ?? 0) > 0) return statusPill(`Banned ${p.suspendedWeeks} wk`, 'alert');
  return statusPill(`Fit ${pct}%`, fitnessTone(pct));
}

/**
 * Open the page for `player` as found in `opened`. It follows the player through
 * state changes (a renewal updates the contract card; a sale, release or
 * signing closes it). `onClose` runs once. Back and backdrop taps can return
 * to the rival squad, while navigation and replacement keep the new destination.
 */
export function openPlayerPage(player: Player, opened: PlayerContext, opts: {
  onClose?: (returnToOwner: boolean) => void; spend?: boolean; restoreSquad?: () => void;
} = {}): HTMLElement {
  ensurePlayerStyles();
  ensurePartsStyles();
  const content = el('div', { class: `nrl-player${opened.kind === 'rival' ? ' nrl-player-rival' : ''}`, attrs: { 'data-player-page': player.id } });
  let tab: PlayerTab = 'stats';
  // Spending level points by hand (§7 #1): the tiles take a + while it is open.
  let spending = opts.spend === true;
  let armed: PlayerActionId | null = null;
  // The armed button's wait (#612, dom.ts armGuard): four seconds or a tap anywhere else puts
  // it back in place, with no re-render under that tap.
  let stopWait: (() => void) | null = null;
  let atRest: (() => void) | null = null;
  // When it was armed: a second tap inside ARMED_REPEAT_MS is the first one again (#617).
  let armedAt = 0;
  const arm = (id: PlayerActionId | null): void => {
    armed = id;
    armedAt = performance.now();
    stopWait?.();
    stopWait = id ? armGuard(() => { armed = null; stopWait = null; atRest?.(); }) : null;
  };
  let review: HTMLElement | null = null;
  const owner = activeScreen();
  const invoker = document.activeElement as HTMLElement | null;
  let returnToOwner = false;
  const finish = (): void => {
    if (!backdrop.isConnected) return;
    returnToOwner = true;
    closeModal();
  };
  const removed = (): void => {
    stopWait?.();
    offState();
    offOwner();
    const doc = document;
    if (returnToOwner && invoker?.isConnected && invoker !== doc.body) {
      invoker.focus({ preventScroll: true });
    }
    // openScreen removes this dialog before detaching the old card and
    // marking the new tab. Let that finish before choosing a fallback.
    queueMicrotask(() => {
      const active = doc.activeElement;
      if (dialogOpen() || (active?.isConnected && active !== doc.body)) return;
      const tab = doc.querySelector<HTMLElement>('.nrl-nav [aria-current="page"]')
        ?? doc.querySelector<HTMLElement>('.nrl-nav > .nrl-btn');
      tab?.focus({ preventScroll: true });
    });
    opts.onClose?.(returnToOwner);
  };
  // Rename (#398): the field's open, and what's typed survives a re-render.
  let renaming: string | null = null;
  const back = backButton(backLabel(opened), finish);

  /** The deals (Sign / Renew / Sell / Release) as buttons, with the two-tap Release and the sale review. */
  const dealButtons = (p: Player, m: PlayerPageModel): HTMLElement | null => {
    atRest = null;
    const renderedInstallation = stateInstallation();
    // Sell shows only once a club would buy him (SuperCOOKED 37: "No buyer" stays out of sight).
    const shown = m.actions.filter((a) => a.id !== 'sell' || a.enabled);
    if (!shown.length) return null;
    const actions = el('div', { class: 'nrl-player-actions' });
    for (const a of shown) {
      // Renew or Sign is the tab's one primary; Sell and Release are destructive.
      const primary = a.id === 'renew' || a.id === 'sign';
      const ask = armed === a.id ? a.confirm : undefined;
      const btn = button(ask ?? a.label, () => {
        if (a.id === 'sign' && (btn.disabled || !btn.isConnected || renderedInstallation !== stateInstallation())) return;
        if (a.id === 'sell') {
          arm(null);
          review = saleConfirmation(p.id, {
            back,
            onCancel: () => { review = null; render(); content.querySelector<HTMLButtonElement>('[data-player-action="sell"]')?.focus(); },
            onSold: () => finish(),
          });
          render(); review.querySelector<HTMLButtonElement>('[data-sale-cancel]')?.focus(); return;
        }
        if (a.confirm && armed !== a.id) { arm(a.id); render(); return; }
        if (a.confirm && !armedTap(performance.now() - armedAt)) return;
        arm(null);
        const run = (role?: Role): void => {
          const res = runAction(a.id, p.id, role);
          if (!res.ok) bus.emit('ui:notify', { text: res.message ?? FAILURE[res.reason ?? ''] ?? 'Not possible.', kind: 'info' });
        };
        if (!primary) { run(); return; }
        // A deal is for a role: asked in place, as the page is a dialog itself.
        const done = (): void => { review = null; render(); };
        review = rolePicker({ playerId: p.id, onCancel: () => { done(); content.querySelector<HTMLButtonElement>(`[data-player-action="${a.id}"]`)?.focus(); },
          onPick: (role) => { done(); if (renderedInstallation === stateInstallation()) run(role); } });
        render(); review.querySelector<HTMLButtonElement>('[data-role-confirm]')?.focus();
      }, { class: primary ? 'nrl-btn-primary' : ask ? `nrl-btn-danger ${ARMED_CLASS}` : 'nrl-btn-danger' });
      if (ask) atRest = () => { btn.classList.remove(ARMED_CLASS); btn.textContent = a.label; };
      btn.setAttribute('data-player-action', a.id);
      if (!a.enabled) { btn.disabled = true; btn.title = a.why ?? ''; }
      else if (a.detail) btn.title = a.detail;
      actions.append(btn);
    }
    return actions;
  };

  const render = (): void => {
    const state = getState();
    // A club edit replaces the object. Resolve the roster, name and strip together.
    const ctx: PlayerContext = opened.kind === 'rival'
      ? { kind: 'rival', club: state.league.clubs.find(c => c.id === opened.club.id) ?? opened.club }
      : opened;
    const p = findPlayer(player.id, ctx, state);
    if (!p) { finish(); return; }
    content.classList.toggle('nrl-player-sale', review !== null);
    if (review) {
      content.replaceChildren(review);
      return;
    }
    if (ctx.kind === 'rival') back.textContent = `◂ ${ctx.club.name}`;
    const m = playerPageModel(p, ctx, state);
    const lessons = state.miniMissions?.lessons?.filter(l => l.pupil.id === p.id) ?? [];
    const exchanges = state.miniMissions?.exchanges?.filter(e => e.player.id === p.id) ?? [];
    const kit = kitFor(ctx, state);
    const trip = nextReservation(clubReservations(state),p.id);
    // Away at a contest or on a mission: his points wait till he's back (the camp never held them).
    const challengeAway = !!trip?.away && tripKind(trip) !== 'camp';
    const unspent = m.unspent ?? 0;
    if (unspent <= 0 || challengeAway) spending = false;

    // The header: ◂ back, who he is, how he is (fitness and morale, each a word, §3.7), his stars.
    const portrait = el('img', {
      class: 'nrl-player-portrait',
      attrs: { src: portraitDataUrl(p, kit), alt: '', width: String(PORTRAIT_W), height: String(PORTRAIT_H) },
    });
    const meta = [m.position, m.height, `age ${m.age}`, ...(m.import ? ['Import'] : []), ...(m.number !== null ? [`#${m.number}`] : [])].join(' · ');
    const rename = renaming === null
      ? null
      : nameField({
        value: renaming,
        kept: p.name,
        label: 'Player name',
        attr: 'data-player-rename',
        onDraft: (text) => { renaming = text; },
        onCancel: () => { renaming = null; render(); },
        onSave: (name) => {
          const res = renamePlayer(getState(), p.id, name);
          if (!res.ok) return res.why;
          renaming = null;
          if (res.patch) {
            // The page draws again with the new name: no toast.
            setState(res.patch);
            save(getState());
          } else render();
          return null;
        },
      });
    const head = el('div', { class: 'nrl-player-head' }, back, portrait,
      el('div', { class: 'nrl-player-id' },
        ...(rename ? [rename] : [el('div', { class: 'nrl-player-name', text: m.name })]),
        el('div', { class: 'nrl-player-meta', text: meta })),
      el('div', { class: 'nrl-player-pills' },
        fitnessPill(p, m.fitnessPct),
        statusPill(m.morale.word, moraleTone(m.morale.value))),
      starsEl(m.stars ?? 0));

    // The tabs, and Rename at the row's end.
    const tabs = segmented(PLAYER_TABS, tab, (id) => { tab = id; spending = false; render(); }, { label: 'Player page', class: 'nrl-player-tabs' });
    for (const [id, b] of tabs.buttons) b.setAttribute('data-player-tab', id);
    const bar = el('div', { class: 'nrl-player-bar' }, tabs.el,
      ...(rename ? [] : [renameButton(() => { renaming = m.name; render(); })]));

    const panel = el('div', { class: 'nrl-player-panel', attrs: { 'data-player-panel': tab } });
    let foot: HTMLElement | null = null;
    const line = (label: string, text: string, attrs: Record<string, string> = {}): HTMLElement =>
      el('div', { class: 'nrl-player-line', attrs }, el('b', { text: `${label}: ` }), text);

    const learned = p.learnedCentre;
    const role = learned ? [line('Learned position',
      `Centre ${effectiveRating(p,'C')} · 100% fit · Taught by ${learned.teacher.name} · S${learned.season} Week ${learned.week}`,
      {'data-learned-centre':p.id})] : [];
    if (tab === 'stats') {
      // His four stats (shownStats), the training focus in the accent, the ceiling the faint bar.
      const tiles = el('div', { class: 'nrl-player-stats' }, ...m.stats.map((st) => {
        const tile = statTile({ ...st, label: st.focus ? `${st.label} · Training` : st.label });
        tile.classList.add('nrl-statrow');
        if (spending) {
          const key = st.key;
          if (spendPointBlock(p, key) === 'at-ceiling') tile.append(el('span', { class: 'nrl-spend-capped', text: 'At ceiling' }));
          else {
            const plus = button('+', () => {
              if (!plus.isConnected || state !== getState()) return;
              const warning = missionSpendWarning(state,p,key,spendPoint(p,key).stats[key]);
              if (!warning) { spendSquadPoint(p.id,key); return; }
              const confirm = button('Spend', () => {
                if (confirm.isConnected && state === getState()) spendSquadPoint(p.id,key);
              },{class:'nrl-btn-primary'});
              confirm.setAttribute('data-mini-spend-confirm','');
              confirm.setAttribute('aria-label',`Spend point on ${st.label}`);
              const top = content.scrollTop;
              const cancel = button('Cancel', () => {
                render();
                content.scrollTop = top;
              },{class:'nrl-btn-outline'});
              cancel.setAttribute('data-mini-spend-cancel','');
              foot!.replaceChildren(el('span',{class:'nrl-player-where',text:warning,attrs:{role:'alert','data-mini-spend-warning':''}}),
                cancel,confirm);
              // On a short SE the entire profile scrolls. Bring both replies
              // into view and take Cancel back to the selected stat.
              if (content.scrollHeight > content.clientHeight) foot!.scrollIntoView({block:'nearest'});
            }, { class: 'nrl-spend-plus nrl-btn-outline' });
            plus.setAttribute('data-spend-stat', key);
            plus.setAttribute('aria-label', `Put a point into ${st.label}`);
            tile.append(plus);
          }
        }
        return tile;
      }));
      panel.append(tiles, ...role, el('div', { class: 'nrl-player-line', attrs: { 'data-player-development': '' } },
        el('b', { text: 'Development' }),
        ` · ${m.xp} · Every ${PROGRESSION.XP_PER_LEVEL} XP earns ${PROGRESSION.POINTS_PER_LEVEL} stat point.`));
      if (ctx.kind === 'squad' && clubLoopOn(state) && !p.junior && !p.departed) {
        ensureKitBagStyles();
        const gear = wornGear(state, p.id);
        const change = button('Change gear', () => {
          finish();
          openKitBagScreen({ playerId: p.id, backLabel: 'Player', back: () => {
            openSquadScreen();
            const live = findPlayer(p.id, ctx, getState());
            if (live) openPlayerPage(live, ctx, opts);
          } });
        }, { class: 'nrl-btn-outline' });
        panel.append(el('div', { class: 'nrl-player-gear', attrs: { 'data-player-gear': p.id } },
          ...(gear ? [gearIcon(gear.item.id, { size: 48 })] : []),
          el('div', { class: 'nrl-kit-details' },
            el('strong', { text: gear?.item.name ?? 'No gear' }),
            ...(gear ? [
              el('span', { text: gear.item.effect }),
              ...(!gear.wornIn ? [el('span', { class: 'nrl-kit-wearer', text: 'Still wearing in' })] : []),
            ] : [])),
          change));
      }
      foot = el('div', { class: 'nrl-player-foot' },
        el('div', { class: `nrl-player-where${m.injured ? ' nrl-player-out' : ''}`, text: m.injured ? `${m.where} · ${m.fitness}` : m.where }),
        ...(m.assignment ? [el('div', { class: 'nrl-player-where', text: m.assignment, attrs: { [trip ? tripAttr(trip) : 'data-camp-absence']: p.id } })] : []));
      if (spending) {
        const done = button('Done', () => { spending = false; render(); }, { class: 'nrl-btn-outline' });
        done.setAttribute('data-spend-done', '');
        foot.append(el('span', { class: 'nrl-spend-left', text: `${unspent} point${unspent === 1 ? '' : 's'} to spend` }), done);
      } else if (challengeAway && unspent > 0) {
        foot.append(el('span',{text:'Level points can be spent when the player returns.'}));
      } else if (unspent > 0) {
        const spend = button(`Spend ${unspent} point${unspent === 1 ? '' : 's'} ▸`, () => { spending = true; render(); }, { class: 'nrl-btn-primary' });
        spend.setAttribute('data-spend-open', '');
        spend.title = 'Each tap of + puts one point into that stat, up to its ceiling';
        foot.append(spend);
      }
    } else if (tab === 'traits') {
      ensureCardPartStyles();
      for (const e of exchanges) {
        const {from,to} = curfewLabels(e);
        panel.append(el('span',{text:`Earn the singlet back · ${from} → ${to}`,attrs:{'data-curfew-credit':e.runKey}}));
      }
      for (const lesson of lessons) panel.append(el('span',{
        text:`${TRAITS[lesson.skill].name} I · Taught by ${lesson.teacher.name}`,attrs:{'data-taught-by':lesson.teacher.id},
      }));
      panel.append(m.traits.length > 0
        ? el('div', { class: 'nrl-player-traits' }, ...m.traits.map((t) => {
          const trait = cardFace({
            family: 'Squad', type: t.bad ? 'Trait · bad' : 'Trait', title: t.label,
            level: { current: t.level ?? 1 }, badTrait: t.bad, effect: t.blurb ?? t.tip,
            // Its tier's frame and word (specials.md, Tiers): Common, Rare or Gold for I, II or III.
            tier: traitTier(t.level ?? 1),
            ...(t.lentBy ? { gearId: t.lentBy, bandWord: 'Lent' } : t.headline ? { bandWord: 'Headline trait' } : {}),
            ...(t.lentBy ? { hint: `Lent by ${gearDef(t.lentBy).name} for the match` } : {}),
          });
          if (t.lentBy) trait.setAttribute('data-lent-by', t.lentBy);
          trait.classList.add('nrl-player-trait');
          if (t.headline) trait.setAttribute('data-headline', '');
          return trait;
        }))
        : el('div', { class: 'nrl-player-line', text: 'None — a solid citizen' }));
    } else if (tab === 'deal') {
      const notes: { text: string; attn: boolean }[] = [];
      const jobs = el('div', { class: 'nrl-player-jobs' });
      if (m.roles) {
        const roles = m.roles;
        // The captain switch: picking the man already chosen goes back to the default.
        const role = (job: string, on: boolean, attr: 'captain', pick: () => void): HTMLButtonElement => {
          const b = button('', pick, { class: 'nrl-player-role' });
          b.append(el('span', {}, skillIcon('captain'), job), el('span', { class: 'nrl-player-role-knob', attrs: { 'aria-hidden': 'true' } }),
            el('span', { class: 'nrl-player-role-state', text: on ? 'On' : 'Off' }));
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('data-player-role', attr);
          b.disabled = !roles.starter;
          b.title = !roles.starter ? 'Starters only' : on ? 'His job: tap to go back to the default' : `Make him the ${job.toLowerCase()}`;
          return b;
        };
        jobs.append(el('h3', { text: 'In the side' }),
          role('Captain', roles.captain, 'captain', () => {
            const live = getState();
            commitLineup(setCaptain(live.lineup, p.id, lineupAbsences(live)));
          }));
        if (!roles.starter) notes.push({ text: 'Roles: starters only — pick him in the five', attn: true });
      }
      for (const a of m.actions) {
        if (a.id === 'sell' && !a.enabled) continue; // no buyer: Sell stays out of sight
        const verb = a.label.split(/[ ·+]/)[0];
        if (a.why) notes.push({ text: `${verb}: ${a.why}`, attn: true });
        else if (a.detail) notes.push({ text: `${verb}: ${a.detail}`, attn: false });
      }
      if (ctx.kind === 'rival') notes.push({ text: `Plays for ${ctx.club.name}: not for sale`, attn: false });
      const card = el('div', { class: 'nrl-player-contract' },
        el('h3', { text: ctx.kind === 'freeAgent' ? 'To sign him' : 'Contract' }),
        ...(m.endSeason ? [el('div', { class: 'nrl-player-contract-ends', text: `Ends season ${m.endSeason}` })] : []),
        el('div', { class: `nrl-player-deal${m.contract.expiring ? ' nrl-player-expiring' : ''}`, text: ctx.kind === 'freeAgent' ? m.contract.text : `Contract: ${m.contract.text}` }),
        ...(m.promise ? [el('div', { class: 'nrl-player-deal', text: m.promise, attrs: { 'data-player-minutes': '' } })] : []),
        ...(ctx.kind === 'squad' ? [el('div', { class: `nrl-player-deal${m.morale.value < 30 ? ' nrl-player-expiring' : ''}`, text: moodText(m.morale.word, m.morale.reasons), attrs: { 'data-player-mood': '' } })] : []),
        ...(ctx.kind === 'freeAgent' ? [effectView(signingEffect(state, p))] : []),
        ...(m.tenure ? [el('div', { class: 'nrl-player-deal', text: m.tenure })] : []));
      // What each deal costs sits under the contract; why one is shut (§3.2: disabled says why) goes
      // above the deals in the foot, so players can see it on a phone without a tooltip.
      const whyLines = (list: typeof notes): HTMLElement => el('div', { class: 'nrl-player-why' },
        ...list.map((n) => el('div', { class: n.attn ? 'nrl-attn' : '', text: n.text, attrs: { title: n.text } })));
      const costs = notes.filter((n) => !n.attn);
      const shut = notes.filter((n) => n.attn);
      if (costs.length) card.append(whyLines(costs));
      panel.append(el('div', { class: `nrl-player-deal-tab${m.roles ? '' : ' nrl-player-deal-one'}` }, ...(m.roles ? [jobs] : []), card));
      // The deals stay beside the explanations when the whole sheet needs to scroll.
      const deals = dealButtons(p, m);
      // The promise he remembers (#1777), beside Renew and only while it's open: the card above can be scrolled out of sight.
      const promise = m.actions.some((a) => a.id === 'renew' && a.enabled) && startsPromise(state, p.id);
      if (deals && promise) {
        const { line: said, when, short } = promiseWords(promise);
        deals.prepend(el('div', { class: 'nrl-player-promise', attrs: { 'data-player-promise': promise.outcome } },
          el('span', { class: 'nrl-player-promise-long' }, `${said} `, el('small', { text: when })),
          el('span', { class: 'nrl-player-promise-short', text: short })));
      }
      if (deals) foot = el('div', { class: 'nrl-player-foot nrl-player-deal-foot' }, ...(shut.length ? [whyLines(shut)] : []), deals);
    } else {
      // Record: what the first view leaves out, all still here (SuperCOOKED 35, "moved off the page").
      const moraleText = `${m.morale.word} (${m.morale.value})${m.morale.match ? ` · ${m.morale.match}` : ''}${m.morale.reasons.length ? ' · ' + m.morale.reasons.join('. ') : ''}`;
      const block = state.miniMissions.conditioning?.find(r => r.player.id === p.id);
      const signing = learned && state.miniMissions.results.find(r => r.terms.runKey === learned.runKey);
      const first = signing && formerClubStart(state,signing);
      panel.append(
        ...(m.averages ? [el('div', { class: 'nrl-player-season', attrs: { 'data-season-averages': '' } },
          el('span', { class: 'nrl-label', text: 'This season, a game' }),
          el('dl', {}, ...averageCells(m.averages).map((c) => el('div', { attrs: { title: c.name } }, el('dt', { text: c.head, attrs: { 'aria-label': c.name } }), el('dd', { text: c.value })))))]
          : m.season ? [line('This season', 'No games yet')] : []),
        ...role,
        ...(learned ? [line('At completion',
          `Centre ${effectiveRating(learned.before,'C')} → ${centreUpgrade(learned.before).rating} · ${centreGainText(learned.before)}`,
          {'data-player-centre-gain':''})] : []),
        ...(first ? [el('div',{class:'nrl-player-line',text:first,attrs:{'data-player-old-club':''}})] : []),
        ...(block ? [line('Two weeks on the stairs',`S${block.season} · Week ${block.week} · ${conditioningStamina(block).text}`,
          {'data-conditioning-history':block.runKey}),line('Training',conditioningTrainingText(block),{'data-conditioning-training':''})] : []),
        ...exchanges.map(e => {
          const {from,to} = curfewLabels(e);
          return line('Earn the singlet back',`S${e.season} · Week ${e.week} · ${from} → ${to}`
            + (e.firstUse ? ` · ${firstUseText(e.firstUse)}` : ''),{'data-curfew-history':e.runKey});
        }),
        ...lessons.map(l => line(`${TRAITS[l.skill].name} I`,
          `S${l.season} · Week ${l.week} · Taught by ${l.teacher.name} · ${xpText(l.xp)} XP forgone`
            + (l.firstUse ? ` · ${firstUseText(l.firstUse)}` : ''), {'data-lesson-history':l.skill})),
        line('Level', m.xp.replace(/^Level /, ''), { 'data-xp': '' }),
        el('div', { class: 'nrl-player-line', attrs: { 'data-potential': '' }, text: m.potential }),
        ...(m.trainingFocus ? [line("This week's training", m.trainingFocus)] : []),
        line('Morale', moraleText),
        line('Injury risk', m.injuryRisk),
        ...(m.career ? [line('Career', fmtTally(m.career))] : []),
        ...(p.allStarWins ?? []).map(w => line('All-Star weekend', `Won the ${EVENT_NAMES[w.event].toLowerCase()} · S${w.season}`, { 'data-all-star-win': w.event })),
        ...(m.tenure ? [el('div', { class: 'nrl-player-line', text: m.tenure })] : []),
        playerHistory(p, state),
      );
    }

    const talent = state.miniMissions?.discoveries?.find(d => d.playerId === p.id);
    if (talent && (tab === 'stats' || tab === 'record')) {
      panel.append(line('Hidden talent', `Give me three games · Season ${talent.season} · Week ${talent.week} · ${m.potential}`,
        {'data-mini-talent':p.id}));
    }
    const mission = ctx.kind === 'squad' && activeMiniMission(state);
    const claim = ctx.kind === 'squad' && !miniMissionPending() && state.miniMissions?.results.find(r =>
      r.curfew?.decision === 'pending' && r.terms.people[0]?.id === p.id);
    const active = mission && mission.people.some(person => person.id === p.id && person.relevant) && mission;
    if (claim || active) {
      // The mission replaces the screen under this modal. Rebuild that
      // screen first, even when a sale means the player can no longer open.
      const restoreSquad = opts.restoreSquad ?? openSquadScreen;
      const origin = { label:'Player', back:() => {
        restoreSquad();
        const live = findPlayer(p.id,ctx,getState());
        if (live) openPlayerPage(live,ctx,{restoreSquad});
      } };
      const links = [];
      if (claim) links.push(miniMissionLink(claim,claim.reason,'data-mini-claim',origin));
      if (active) {
        const link = miniMissionComparison(active,origin);
        link.setAttribute('data-mini-marker', p.id);
        links.push(link);
      }
      if (tab === 'stats' && spending) {
        panel.setAttribute('data-mini-spending','');
        panel.append(...links);
      } else panel.prepend(...links);
    }
    // A redraw (a job switched, a point spent, Rename) keeps the tab's place (#614).
    const top = content.querySelector<HTMLElement>('.nrl-player-panel')?.getAttribute('data-player-panel') === tab
      ? content.querySelector<HTMLElement>('.nrl-player-panel')!.scrollTop : 0;
    content.replaceChildren(head, bar, panel, ...(foot ? [foot] : []));
    if (top && !panel.hasAttribute('data-mini-spending')) panel.scrollTop = top;
  };

  // A full sheet in the band above the dock (#203); ◂ back is the one close (#349 A5).
  // A drill-in from a list: it cuts in, with no dialog's entrance (#606).
  // nrl-player-free: a free agent's page (Sign on its Deal tab), the one the tutorial's signing step rings (#838).
  const backdrop = openModal(content, { class: `nrl-player-modal${opened.kind === 'freeAgent' ? ' nrl-player-free' : ''}`, region: true, cut: true, onRemove: removed });
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) returnToOwner = true;
  }, true);
  const offState = bus.on('state:changed', () => { if (backdrop.isConnected) render(); });
  const offOwner = onScreenChange(() => {
    if (activeScreen() !== owner && backdrop.isConnected) closeModal();
  });
  render();
  return backdrop;
}
