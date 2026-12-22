import { renderPlanFit, PLAN_FIT_CSS } from '../planFit';
import { halfTimeNumbers } from '../matchupRead';
import type { RosterEntry } from '../../sim/events';
// src/ui/screens/matchOverlay.ts — the live match HUD (BAK-196, WU-12; Broadcast
// Quiet 3m–3r, docs/specs/ui-broadcast-quiet.md). DOM-only (ARCHITECTURE §1.6),
// mounted into #ui-root when the Match scene starts and removed on scene exit.
//
// The running score and stats come from `reduceEvent`, shared by live
// 'match:event' updates and the saved match's recorded events on resume.
// At full-time the accumulated score/tries/errors match
// MatchResult exactly; possession/tackles are self-consistent (possession is the
// tackle-count ratio, mirroring the engine) and land within rounding of
// MatchResult.stats — see tests/ui/matchOverlayAccumulator.test.ts.
//
// The score bug sits top left (tap for stats), with the tackle count and
// key-moment banner below. Coach sits at bottom left. Playback controls and the
// Plan chip sit at bottom right. While mounted the overlay puts
// `nrl-match-active` on <body>, which hides the dock (no Advance Week or screen
// hopping mid-match); the toast lane (toasts.ts) moves to the row under the
// score bug. It stays on through full time (GitHub #14: the match view stays
// clean until Back to Club), when `nrl-match-final` is added too and the full-time
// card (matchReport.ts) takes over. Both are removed on destroy (the scene's
// teardown when leaving), which hands the dock back.
import { SET_TACKLES } from '../../config';
import type { ReplayCall } from '../../match/view/highlights';
import { newReplayOffer, stepReplayOffer, type ReplayOffer } from '../../match/view/replay';
import type { ClockSnap, Side } from '../../match/core/snapshot';
import { el, button, mount, ensureStyles, getRoot, segmented, type Segmented } from '../dom';
import { bus } from '../../core/events';
import type { MatchEvent, MatchResult, TeamSheet, WeatherKind } from '../../sim/events';
import { ATTACK_PRESETS, DEFENCE_PRESETS, PRESET_LABEL, type AttackPreset, type DefencePreset, type TeamTactics } from '../../match/league/presets';
import { TACTIC_BLURB } from '../tacticsBlurbs';
import { CALL_LABEL, callIsBench, callIsDefence, callIsKickoff, callIsPenalty, type CoachCall } from '../../match/league/calls';
import type { KickoffCall, RestartLane } from '../../match/league/kickoff';
import { PLAYS_BY_ID, type PlayId } from '../../data/plays';
import { SPECIALS_BY_ID, type SpecialId } from '../../data/specials';
import { PLAYS } from '../../match/league/plays';
import { surnameOf } from '../../match/view/popups';
import { officeLevelName } from '../coachCallsText';
import { teamTags } from '../teamTag';
import { MOMENTUM_STEP_MIN, momentumLabel, momentumLeader, momentumShapes, momentumWindow, type MomentumEvent } from '../../match/view/momentum';

// ── Pure accumulator (unit-tested independent of the DOM) ─────────────────────

export interface LiveState {
  homeScore: number;
  awayScore: number;
  /** Tackle-loop iterations per side; normalised to possession % at render. */
  possessionTicks: [number, number];
  tackles: [number, number];
  errors: [number, number];
  tries: [number, number];
  minute: number;
  half: 1 | 2;
  /** Internal: was the previous event a big-hit (so a following error is the
   *  same tackle iteration, not a new one)? Kept on the state so the reducer
   *  stays pure/replayable. */
  _prevBigHit: boolean;
}

export function initLiveState(): LiveState {
  return {
    homeScore: 0,
    awayScore: 0,
    possessionTicks: [0, 0],
    tackles: [0, 0],
    errors: [0, 0],
    tries: [0, 0],
    minute: 0,
    half: 1,
    _prevBigHit: false,
  };
}

/**
 * Fold one event into running state (pure — returns a new object). Scoring:
 * try +4, conversion +2 (only when successful — engine emits `conversion` with
 * detail 'good'/'missed'), penalty-goal +2 / field-goal +1 when not `missed`,
 * to the side matching `ev.teamId === homeId`. Tackles count one per
 * tackle-loop iteration: run/break/fend/break-tackle/penalty for the
 * possessing side; big-hit/tackle attributed to the DEFENDING teamId but counted
 * for the possessing (opposing) side; errors that are NOT the coughed-up ball
 * from a big-hit (same iteration). Last-tackle `kick` is not a new iteration
 * (the set already consumed SET_TACKLES contests). Possession ticks mirror tackles.
 * `half` flips on `half-time` and via `ev.t >= halfMinutes` (40 for the old
 * engine's 80-minute log, NINES.halfMinutes for the live sim's).
 */
export function reduceEvent(s: LiveState, ev: MatchEvent, homeId: string, halfMinutes = 40): LiveState {
  if (ev.kind === 'card-week-play') return s;
  const next: LiveState = {
    ...s,
    possessionTicks: [s.possessionTicks[0], s.possessionTicks[1]],
    tackles: [s.tackles[0], s.tackles[1]],
    errors: [s.errors[0], s.errors[1]],
    tries: [s.tries[0], s.tries[1]],
  };
  const i = ev.teamId === homeId ? 0 : 1;

  // Minute / half.
  next.minute = Math.max(next.minute, Math.min(2 * halfMinutes, ev.t));
  if (ev.kind === 'half-time') next.half = 2;
  else if (ev.t >= halfMinutes) next.half = 2;

  // Scoring + counters.
  switch (ev.kind) {
    case 'try':
      // A Nines bonus-zone try (grounded between the posts) is worth five.
      addScore(next, i, ev.detail === 'bonus' ? 5 : 4);
      next.tries[i]++;
      break;
    case 'conversion':
    case 'penalty-goal':
      if (ev.detail !== 'missed') addScore(next, i, 2);
      break;
    case 'field-goal':
      if (ev.detail !== 'missed') addScore(next, i, 1);
      break;
    case 'error':
      next.errors[i]++;
      break;
    default:
      break;
  }

  // Tackle iterations (possessing side). set-start resets the big-hit latch.
  if (ev.kind === 'set-start') {
    next._prevBigHit = false;
  } else if (
    ev.kind === 'run' ||
    ev.kind === 'break' ||
    ev.kind === 'fend' ||
    ev.kind === 'break-tackle' ||
    ev.kind === 'penalty'
  ) {
    bumpTackle(next, i);
    next._prevBigHit = false;
  } else if (ev.kind === 'big-hit' || ev.kind === 'tackle') {
    // teamId is the DEFENDING side; the iteration belongs to the possessing side.
    bumpTackle(next, i === 0 ? 1 : 0);
    next._prevBigHit = ev.kind === 'big-hit';
  } else if (ev.kind === 'error') {
    if (!next._prevBigHit) bumpTackle(next, i);
    next._prevBigHit = false;
  } else {
    next._prevBigHit = false;
  }

  return next;
}

function addScore(s: LiveState, side: number, pts: number): void {
  if (side === 0) s.homeScore += pts;
  else s.awayScore += pts;
}

function bumpTackle(s: LiveState, side: number): void {
  s.tackles[side]++;
  s.possessionTicks[side]++;
}

/** Possession percentages [home, away] from ticks; 0/0 → 50/50. */
export function possessionPct(s: LiveState): [number, number] {
  const sum = s.possessionTicks[0] + s.possessionTicks[1];
  if (sum === 0) return [50, 50];
  const home = Math.round((s.possessionTicks[0] / sum) * 100);
  return [home, 100 - home];
}

/** MM:SS clock from a sim minute (minute 40 → "40:00"), clamped to the full match (80:00 by default). */
export function formatClock(minute: number, maxMinutes = 80): string {
  const m = Math.max(0, Math.min(maxMinutes, Math.floor(minute)));
  return `${String(m).padStart(2, '0')}:00`;
}

/** MM:SS from match seconds (the live sim's running clock), clamped to the full match. */
export function formatClockSeconds(seconds: number, maxMinutes: number): string {
  const s = Math.max(0, Math.min(maxMinutes * 60, Math.floor(seconds)));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ── Score banner (pure) ────────────────────────────────────────────────────────

/** What the big centre-screen pop-up says for a scoring event. */
export interface ScoreBanner {
  /** 0 = home, 1 = away (the side that kicked / scored). */
  side: 0 | 1;
  /** TRY!, CONVERTED, PENALTY GOAL, FIELD GOAL! — or the miss. */
  headline: string;
  /** Who did it (falls back to the team when the event has no name). */
  scorer: string;
  team: string;
  /** Points added: 4 / 2 / 1, or 0 for a miss. */
  points: number;
  /** A conversion: folds into the try banner if that is still showing. */
  conversion: boolean;
}

/** Banner for any points-scoring attempt (try, conversion, penalty goal, field goal); null otherwise. */
export function scoreBanner(ev: MatchEvent, homeId: string, teamNames: readonly [string, string]): ScoreBanner | null {
  const side: 0 | 1 = ev.teamId === homeId ? 0 : 1;
  const missed = ev.detail === 'missed';
  let headline: string;
  let points: number;
  switch (ev.kind) {
    case 'try':
      headline = ev.detail === 'bonus' ? 'BONUS TRY!' : 'TRY!';
      points = ev.detail === 'bonus' ? 5 : 4;
      break;
    case 'conversion':
      headline = missed ? 'CONVERSION MISSED' : 'CONVERTED';
      points = missed ? 0 : 2;
      break;
    case 'penalty-goal':
      headline = missed ? 'PENALTY GOAL MISSED' : 'PENALTY GOAL';
      points = missed ? 0 : 2;
      break;
    case 'field-goal':
      headline = missed ? 'FIELD GOAL MISSED' : 'FIELD GOAL!';
      points = missed ? 0 : 1;
      break;
    default:
      return null;
  }
  const team = teamNames[side];
  const scorer = ev.player?.trim() || team;
  return { side, headline, scorer, team, points, conversion: ev.kind === 'conversion' };
}

/** Readable text colour (black or white) on a team colour background. */
export function inkFor(hex: string): '#000' | '#fff' {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  let h = m[1]!;
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.4 ? '#000' : '#fff';
}

/** How long a banner stays up (real ms): tries longest, a conversion extends it. */
export const BANNER_MS = { try: 3200, kick: 2400 } as const;

/**
 * How long this headline stays up. A bonus try gets the try's window, so its
 * conversion has the same time to fold in (N15.6, the show log's note 1).
 */
export function bannerLife(headline: string): number {
  return headline === 'TRY!' || headline === 'BONUS TRY!' ? BANNER_MS.try : BANNER_MS.kick;
}

// ── Key-moment banner (pure) ───────────────────────────────────────────────────

/** What the key-moment banner under the score bug says (3n): the big word, who, and the team line. */
export interface BannerText {
  /** TRY, GOAL, FIELD GOAL, MISSED, SIN BIN. */
  head: string;
  who: string;
  /** "LIVE TEST FC · +4", "STORM · PENALTY GOAL · +2". */
  sub: string;
  tone: 'score' | 'miss' | 'bin' | 'stand';
}

/** The banner for a scoring attempt: the headline as one big word, the kind and points on the team line. */
export function bannerText(b: ScoreBanner): BannerText {
  const pts = `+${b.points}`;
  switch (b.headline) {
    case 'TRY!':
      return { head: 'TRY', who: b.scorer, sub: `${b.team} · ${pts}`, tone: 'score' };
    case 'BONUS TRY!':
      return { head: 'TRY', who: b.scorer, sub: `${b.team} · bonus ${pts}`, tone: 'score' };
    case 'CONVERTED':
      return { head: 'GOAL', who: b.scorer, sub: `${b.team} · conversion · ${pts}`, tone: 'score' };
    case 'PENALTY GOAL':
      return { head: 'GOAL', who: b.scorer, sub: `${b.team} · penalty goal · ${pts}`, tone: 'score' };
    case 'FIELD GOAL!':
      return { head: 'FIELD GOAL', who: b.scorer, sub: `${b.team} · ${pts}`, tone: 'score' };
    default:
      // A miss: the kind it was, no points.
      return { head: 'MISSED', who: b.scorer, sub: `${b.team} · ${b.headline.replace(/ MISSED$/, '').toLowerCase()}`, tone: 'miss' };
  }
}

// ── Score bug and stats (pure) ─────────────────────────────────────

/** The score bug's codes are the sides' tags (#371: src/ui/teamTag.ts), kept under these names for the report and the tests. */
export { teamTag as teamCode, teamTags as teamCodes } from '../teamTag';

/** The home share (0–100) of a stat row's split bar: the leading numbers of "54%", "312", "4/6"; 50 when both are nothing. */
export function statSplit(home: string, away: string): number {
  const n = (s: string): number => {
    const m = /\d+(\.\d+)?/.exec(s);
    return m ? Number(m[0]) : 0;
  };
  const h = n(home);
  const a = n(away);
  return h + a > 0 ? Math.round((h / (h + a)) * 100) : 50;
}

/** One stat line, home value · label · away value (the report's rows have this shape). */
export interface StatRow {
  label: string;
  home: string;
  away: string;
}

/**
 * The stats column (3t, and the score bug's stats in 3m): a head row with both
 * codes, then a 34px row per stat with a 4px split bar in the sides' colours.
 */
export function statTable(rows: readonly StatRow[], heads: readonly [string, string], colours: { home: string; away: string }): HTMLElement {
  const table = el('div', { class: 'nrl-mo-stattable' }, el('div', { class: 'nrl-mo-stathead' }, el('span', { text: heads[0] }), el('span', { text: 'Match stats' }), el('span', { text: heads[1] })));
  for (const r of rows) {
    const h = el('i');
    h.style.width = `${statSplit(r.home, r.away)}%`;
    h.style.background = colours.home;
    const a = el('i');
    a.style.background = colours.away;
    table.append(
      el('div', { class: 'nrl-mo-statrow' },
        el('span', { class: 'nrl-mo-stat-h', text: r.home }),
        el('span', { class: 'nrl-mo-stat-mid' }, el('span', { class: 'nrl-mo-stat-label', text: r.label }), el('span', { class: 'nrl-mo-stat-bar' }, h, a)),
        el('span', { class: 'nrl-mo-stat-a', text: r.away })),
    );
  }
  return table;
}

// ── Coach calls (pure) ─────────────────────────────────────────────────────────

/** The caption for a call the sim refuses (#348 M6): the sim's reason, short. */
const CALL_CAPTION: Readonly<Record<string, string>> = {
  'not now': 'wait for play',
  'one call a set': 'one a set',
  'not while you have the ball': 'when defending',
  'not your ball': 'with the ball',
  'tackles 3–4': 'tackles 3–4',
  'late in the set': 'tackle 4+',
  'not in range': 'not in range',
  'full time': 'full time',
  'used this half': 'used this half',
  'no one’s tired yet': 'nobody tired',
  'bench is spent': 'bench spent',
  // #396
  'tackles 1–4': 'tackles 1–4',
  'not inside their 25': 'in their 25',
  'not behind your 40': 'behind your 40',
  '40/20 off on this field': '40/20 off',
  'out of reach of their 20': 'out of reach',
  'the kick’s away': 'kick’s away',
  'no penalty': 'no penalty',
  'one call a penalty': 'one a penalty',
  'too far out': 'too far out',
  'the captain’s call': 'captain’s call',
  'the siren’s gone': 'siren’s gone',
};

/** Why a call is off, in a few words; "called" once made this set, nothing while it can be made. */
export function callCaption(why: string | null, made: boolean): string {
  if (made) return 'called';
  if (why === null) return '';
  return CALL_CAPTION[why] ?? why;
}

/** When each call can be made, and what it does (coach-calls.md §3). */
export const CALL_WHEN: Readonly<Record<CoachCall, string>> = {
  'hit-up': 'with the ball: the forwards take the next carry',
  'shift-left': 'with the ball: the next play goes wide left',
  'shift-right': 'with the ball: the next play goes wide right',
  'kick-early': 'tackles 3–4: kick on the next tackle',
  'run-it': 'tackle 4+: run the last, no kick',
  bomb: 'tackle 4+: the last-tackle kick is a bomb',
  'field-goal': 'late, close and in range: drop for goal',
  rush: 'defending: rush up for the next set',
  hold: 'defending: hold the line for the next set',
  'fresh-legs': 'once a half: tired man off, fresh man on',
  offload: 'tackles 1–4: the next two carries look to offload',
  'gang-tackle': 'defending: an extra man in the next two tackles',
  grubber: 'tackle 4+, inside their 25: grubber the last for the line',
  'forty-twenty': 'tackle 4+, behind your 40 and in reach of their 20: kick the last for touch inside their 20',
  'take-two': 'a penalty won, in range: a shot at goal for two',
  'tap-go': 'a penalty won, in range: tap it and run',
  'kickoff-short': 'your kick-off: short and high, the chase tries to win it back',
  'kickoff-long': 'your kick-off: deep for the in-goal, pins them in (can go dead)',
  'set-play': 'with the ball: run one of your plays at the next play-the-ball',
  special: 'once a half: a player’s own move, through him at the next play-the-ball',
};

/** What a call does, in plain English, on its row in the coach tray (3o): CALL_WHEN less its "when". */
export function callEffect(call: CoachCall): string {
  const w = CALL_WHEN[call];
  const i = w.indexOf(': ');
  return i < 0 ? w : w.slice(i + 2);
}

/** What a call does on its tile in the coach tray (#396): CALL_WHEN's effect, short enough for a tile two a line. */
export const CALL_TILE: Readonly<Record<CoachCall, string>> = {
  'hit-up': 'forwards take it in',
  'shift-left': 'next play goes left',
  'shift-right': 'next play goes right',
  'kick-early': 'kick on the next tackle',
  'run-it': 'run the last, no kick',
  bomb: 'the last kick is a bomb',
  'field-goal': 'drop for goal',
  rush: 'rush up, next set',
  hold: 'hold the line, next set',
  'fresh-legs': 'tired man off, fresh on',
  offload: 'look to offload, 2 carries',
  'gang-tackle': 'extra man in, 2 tackles',
  grubber: 'grubber it for the line',
  'forty-twenty': 'kick for touch in their 20',
  'take-two': 'a shot at goal for two',
  'tap-go': 'tap it and run',
  'kickoff-short': 'high, chase to win it',
  'kickoff-long': 'deep, pin them in',
  'set-play': 'run one of your plays',
  special: 'his own move',
};

/** When a call that is not on yet comes on, from the sim's refusal (the coach tray's footer). */
const UNLOCK_WHEN: Readonly<Record<string, string>> = {
  'tackles 3–4': 'from tackle 3',
  'late in the set': 'from tackle 4',
  'not in range': 'when in range',
  'not now': 'once play restarts',
  'used this half': 'next half',
  'no one’s tired yet': 'once someone tires',
  'not inside their 25': 'inside their 25',
  'not behind your 40': 'behind your 40',
  'out of reach of their 20': 'in reach of their 20',
};

/**
 * The coach tray's footer (3o): when the calls that are not on now come on
 * ("Kick early from tackle 3 · Bomb, Run it from tackle 4"), that the set's call
 * is made, and the locked calls that fit the moment but not the tray. `waiting`
 * is this side's calls for the play now (attack or defence) with the sim's refusal.
 * `hidden`: calls on now that the five-row cap left out of the tray (#396),
 * said first ("+2 more: Hit-up, Offload") so a legal call never just vanishes.
 * `locked`: the locked rows trayWithLocked had no room for, said last
 * ("+3 locked: Coach's Office 2").
 */
export function callsUnlockLine(
  waiting: readonly { call: CoachCall; why: string | null }[],
  locked: readonly { call: CoachCall; level: number }[],
  hidden: readonly CoachCall[] = [],
): string {
  const parts: string[] = [];
  if (hidden.length > 0) parts.push(`+${hidden.length} more: ${hidden.map((c) => CALL_LABEL[c]).join(', ')}`);
  const groups = new Map<string, string[]>();
  let called = false;
  for (const { call, why } of waiting) {
    if (why === null) continue;
    if (why === 'one call a set') called = true;
    const when = UNLOCK_WHEN[why];
    if (when) groups.set(when, [...(groups.get(when) ?? []), CALL_LABEL[call]]);
  }
  if (called) parts.push('Called this set: the next call with the next set');
  for (const [when, names] of groups) parts.push(`${names.join(', ')} ${when}`);
  if (locked.length > 0) {
    const levels = [...new Set(locked.map((l) => l.level))].sort((p, q) => p - q);
    parts.push(`+${locked.length} locked: Coach's Office ${levels.length > 1 ? `${levels[0]}–${levels[levels.length - 1]}` : levels[0]}`);
  }
  return parts.join(' · ');
}

/**
 * A button in the coach tray (#396): a call, and the sim's refusal (null when it can be made now).
 * `locked`: the Coach's Office level it needs, for a call the club hasn't unlocked (greyed, never made).
 */
export interface TrayButton {
  call: CoachCall;
  why: string | null;
  locked?: number;
  /** A special's tile (specials.md): `call` is 'special', and this says whose and which. */
  special?: TraySpecial;
}

/** A special as its tray tile shows it: the man (his shirt, name and face), the move, his level, and whether it is called and waiting. */
export interface TraySpecial {
  id: SpecialId;
  slot: number;
  name: string;
  /** His face's data URL ('' for none). */
  portrait: string;
  level: number;
  pending: boolean;
}

/** A row of the coach tray (#396): one call, or two side by side (`shift`: left and right; `penalty`: Take the two and Tap and go). */
export interface TrayRow {
  id: string;
  buttons: readonly TrayButton[];
}

/** The most rows the tray shows (#396), and the most buttons: two rows of three or three of two, so it never scrolls. */
export const TRAY_MAX_ROWS = 5;
export const TRAY_MAX_BUTTONS = 6;

/** How many rows and buttons the calls part of the tray may take. */
export interface TrayCap {
  rows: number;
  buttons: number;
}
export const TRAY_CAP: TrayCap = { rows: TRAY_MAX_ROWS, buttons: TRAY_MAX_BUTTONS };
/**
 * The calls' share of the tray while its Plays section shows (#326): three tiles
 * (one line at three a line, two at two), so the calls, a line of plays and the
 * footer fit the shortest phone (568×320) without the tray scrolling. The calls
 * keep TRAY_PRIORITY's order; the rest are named in the footer ("+2 more").
 */
export const TRAY_CAP_WITH_PLAYS: TrayCap = { rows: 3, buttons: 3 };

/**
 * Calls that share a row, side by side. The kick-off calls (#397) join as one more pair,
 * `['kickoff', <short>, <long>]`, which TRAY_PRIORITY and TRAY_ORDER already rank first: a
 * restart is over in seconds, and nothing else is on while it waits.
 */
const TRAY_PAIRS: readonly (readonly [string, CoachCall, CoachCall])[] = [
  ['shift', 'shift-left', 'shift-right'],
  ['penalty', 'take-two', 'tap-go'],
  ['kickoff', 'kickoff-short', 'kickoff-long'],
];

/** A refusal that still shows a pair's other half, greyed: it says why that half is not on (#396). */
const PAIR_SHOWS = new Set(['the captain’s call', 'the siren’s gone']);

/**
 * Which rows win when more are on than fit (#396): a kick-off (#397) or a penalty (gone
 * in seconds), the last-tackle kicks, Kick early (on two tackles only), Fresh legs, then
 * the next play's calls. Defending, four rows at most are ever on. The rest are named in
 * the footer ("+2 more").
 */
const TRAY_PRIORITY: readonly string[] = ['kickoff', 'penalty', 'special', 'field-goal', 'grubber', 'forty-twenty', 'bomb', 'run-it', 'kick-early', 'fresh-legs', 'hit-up', 'shift', 'offload', 'rush', 'hold', 'gang-tackle'];

/** The order the rows show in: a restart or a penalty, the next play, the set's kick, defence, the bench. */
const TRAY_ORDER: readonly string[] = ['kickoff', 'penalty', 'special', 'special-off', 'hit-up', 'shift', 'offload', 'kick-early', 'run-it', 'bomb', 'grubber', 'forty-twenty', 'field-goal', 'rush', 'hold', 'gang-tackle', 'fresh-legs'];

/** Is the call one for this side now: attack calls with the ball, defence calls without it; the bench, a penalty won and its kick-off (#397) either way. */
export function callForRole(call: CoachCall, attacking: boolean): boolean {
  return callIsBench(call) || callIsPenalty(call) || callIsKickoff(call) || callIsDefence(call) !== attacking;
}

/**
 * The coach tray's rows now (#396): the unlocked calls that can be made (the sim's
 * refusal is null) for the side's role, paired where two share a row, at most
 * TRAY_MAX_ROWS rows and TRAY_MAX_BUTTONS buttons, by TRAY_PRIORITY, shown in
 * TRAY_ORDER. A pair keeps its other half greyed when that half says something about
 * this moment (the captain already chose it, the siren has gone). Pure: no dice.
 */
export function trayRows(calls: readonly TrayButton[], attacking: boolean, cap: TrayCap = TRAY_CAP): TrayRow[] {
  // A special goes by its own way (specials.md): an attacking one with the ball, a defending one (Line him up) without.
  const mine = calls.filter((c) => (c.special ? (SPECIALS_BY_ID[c.special.id].way === 'attack') === attacking : callForRole(c.call, attacking)));
  const paired = new Set<CoachCall>(TRAY_PAIRS.flatMap(([, a, b]) => [a, b]));
  const rows: TrayRow[] = [];
  for (const [id, a, b] of TRAY_PAIRS) {
    const half = [a, b].map((call) => mine.find((c) => c.call === call)).filter((c): c is TrayButton => !!c);
    if (!half.some((c) => c.why === null)) continue;
    rows.push({ id, buttons: half.filter((c) => c.why === null || PAIR_SHOWS.has(c.why)) });
  }
  for (const c of mine) if (c.why === null && !paired.has(c.call) && c.call !== 'special') rows.push({ id: c.call, buttons: [c] });
  // Specials (specials.md): one row, every man's tile, greyed with its reason when it can't go. With one that
  // can go it ranks after the penalty pair; with none, after everything ('special-off'), so it only fills spare room.
  const specials = mine.filter((c) => c.call === 'special' && c.special);
  if (specials.length > 0) rows.push({ id: specials.some((c) => c.why === null) ? 'special' : 'special-off', buttons: specials });
  const rank = (r: TrayRow, order: readonly string[]): number => {
    const i = order.indexOf(r.id);
    return i < 0 ? order.length : i;
  };
  const shown: TrayRow[] = [];
  let buttons = 0;
  for (const r of [...rows].sort((p, q) => rank(p, TRAY_PRIORITY) - rank(q, TRAY_PRIORITY))) {
    if (shown.length >= cap.rows || buttons + r.buttons.length > cap.buttons) continue;
    shown.push(r);
    buttons += r.buttons.length;
  }
  return shown.sort((p, q) => rank(p, TRAY_ORDER) - rank(q, TRAY_ORDER));
}

/** Slot coordinates in the bottom-anchored part of the open tray (#624). */
export interface TrayCell {
  row: TrayRow;
  col: number;
  fromBottom: number;
}

/** Keep a retained set call at the same coordinates when the other calls change.
 *  This only places the rows already selected by trayRows/trayWithLocked; neither
 *  the call budget nor the priority for a usable call changes. */
export function anchoredTrayCells(rows: readonly TrayRow[], columns: 2 | 3, withPlays: boolean, rookieDefence = false): TrayCell[] | null {
  // Kick-off/penalty interrupt the set; show their time-sensitive choices first.
  if (!rows.length || rows.some(r => r.id === 'kickoff' || r.id === 'penalty')) return null;
  const height = Math.ceil((withPlays ? TRAY_CAP_WITH_PLAYS : TRAY_CAP).buttons / columns);
  const wide = columns === 3;
  // In a three-tile Plays row Offload and the full Shift pair cannot coexist:
  // Hit-up is always unlocked, shares their gate and is selected before them.
  const slots: Record<string, readonly [col: number, fromBottom: number]> = wide
    ? { 'hit-up': [1, 1], shift: [2, 1], offload: withPlays ? [3, 1] : [1, 2],
        rush: [2, 1], hold: [1, 1], 'gang-tackle': [3, 1] }
    : { 'hit-up': [1, 2], shift: [1, 1], offload: [2, 2],
        // With no Office, both defensive alternatives are only unlock hints.
        // Reserve Hold's upper slot for the entire set, whether or not the hints fit.
        rush: rookieDefence ? [1, 1] : [2, 1],
        hold: rookieDefence ? [1, 2] : [1, 1],
        'gang-tackle': rookieDefence ? [2, 1] : [1, 2] };
  const placed: TrayCell[] = [];
  const free = (row: TrayRow, col: number, fromBottom: number) =>
    col + row.buttons.length - 1 <= columns && fromBottom <= height
      && placed.every(p => p.fromBottom !== fromBottom ||
        col + row.buttons.length <= p.col || p.col + p.row.buttons.length <= col);
  const transient: TrayRow[] = [];
  for (const row of rows) {
    const anchor = slots[row.id];
    if (!anchor) { transient.push(row); continue; }
    const col = anchor[0] + Number(row.id === 'shift' && row.buttons[0]?.call === 'shift-right');
    if (!free(row, col, anchor[1])) return null;
    placed.push({ row, col, fromBottom: anchor[1] });
  }
  // Use the least height that fits. Within that space put temporary calls above
  // the anchors where possible, using any free cells without shuffling an anchor.
  const minHeight = Math.max(1, ...placed.map(p => p.fromBottom), Math.ceil(rows.reduce((n, r) => n + r.buttons.length, 0) / columns));
  const anchors = placed.length;
  for (let h = minHeight; h <= height; h++) {
    placed.length = anchors;
    for (const row of transient) {
      let found = false;
      for (let fromBottom = h; fromBottom >= 1 && !found; fromBottom--) {
        for (let col = 1; col <= columns; col++) {
          if (!free(row, col, fromBottom)) continue;
          placed.push({ row, col, fromBottom });
          found = true;
          break;
        }
      }
      if (!found) break;
    }
    if (placed.length === rows.length) {
      // The DOM follows the visual order (including keyboard focus).
      return placed.sort((a, b) => b.fromBottom - a.fromBottom || a.col - b.col);
    }
  }
  return null;
}

/** The calls on now that the tray's rows leave out (#396): the footer names them. */
export function trayHidden(calls: readonly TrayButton[], attacking: boolean, rows: readonly TrayRow[]): CoachCall[] {
  const shown = new Set(rows.flatMap((r) => r.buttons.map((b) => b.call)));
  return calls.filter((c) => c.why === null && callForRole(c.call, attacking) && !shown.has(c.call)).map((c) => c.call);
}

/**
 * The tray with the locked calls under the usable ones: `rows` (trayRows, never
 * touched) first, then each locked call the sim would take now if it were
 * unlocked (`locked`: refusal null, a level each), paired as trayRows pairs them,
 * the nearest level first, while the tray has rows and buttons to spare. What
 * doesn't fit is `overflow`, for the footer. So a locked call never takes a usable
 * one's place, and only ones that fit the moment show.
 */
export function trayWithLocked(rows: readonly TrayRow[], locked: readonly TrayButton[], cap: TrayCap = TRAY_CAP): { rows: TrayRow[]; overflow: TrayButton[] } {
  const extra: TrayRow[] = [];
  const paired = new Set<CoachCall>(TRAY_PAIRS.flatMap(([, a, b]) => [a, b]));
  for (const [id, a, b] of TRAY_PAIRS) {
    const half = locked.filter((c) => c.call === a || c.call === b);
    if (half.length > 0) extra.push({ id, buttons: half });
  }
  for (const c of locked) if (!paired.has(c.call)) extra.push({ id: c.call, buttons: [c] });
  const level = (r: TrayRow): number => Math.min(...r.buttons.map((b) => b.locked ?? 0));
  const order = (r: TrayRow): number => {
    const i = TRAY_ORDER.indexOf(r.id);
    return i < 0 ? TRAY_ORDER.length : i;
  };
  extra.sort((p, q) => level(p) - level(q) || order(p) - order(q));
  const out = [...rows];
  const overflow: TrayButton[] = [];
  let buttons = rows.reduce((n, r) => n + r.buttons.length, 0);
  for (const r of extra) {
    if (out.length >= cap.rows || buttons + r.buttons.length > cap.buttons) {
      overflow.push(...r.buttons);
      continue;
    }
    out.push(r);
    buttons += r.buttons.length;
  }
  return { rows: out, overflow };
}

/** The calls the tray's rows offer now (for the COACH badge's count): a locked call is not one. */
export function trayCallsOn(rows: readonly TrayRow[]): number {
  return rows.reduce((n, r) => n + r.buttons.filter((b) => b.why === null && b.locked === undefined).length, 0);
}

/** A locked tile's tag, and the note a tap on it shows. */
export const lockedTag = (level: number): string => officeLevelName(level);
export const lockedNote = (level: number): string => `Unlocks with ${officeLevelName(level)}`;

/**
 * The tray's rows as elements (3o, #396): a tile a call, a pair side by side.
 * A usable tile makes its call (`onCall`); a pair's greyed half says why it is
 * off; a locked tile (`locked`) is greyed with its "Coach's Office 2" tag,
 * aria-disabled, and a tap only shows its note (`onLocked`), never a call.
 */
export function trayRowEls(rows: readonly TrayRow[], onCall: (call: CoachCall, b: TrayButton) => void, onLocked: (level: number) => void): HTMLElement[] {
  const tile = (tb: TrayButton): HTMLButtonElement => {
    const { call, why: off, locked } = tb;
    if (tb.special) return specialTile(tb, tb.special, () => onCall(call, tb));
    const b = button('', () => (locked === undefined ? onCall(call, tb) : onLocked(locked)), { class: locked === undefined ? 'nrl-mo-tray-call' : 'nrl-mo-tray-call nrl-mo-tray-locked' });
    const name = document.createElement('b');
    name.textContent = CALL_LABEL[call];
    const what = document.createElement('span');
    // A pair's greyed half (#396) says why it is off: "captain’s call". The tile's text is short; the whole line is its title.
    what.textContent = locked !== undefined ? lockedTag(locked) : off === null ? CALL_TILE[call] : callCaption(off, false);
    b.replaceChildren(name, what);
    b.setAttribute('data-call', call);
    if (locked !== undefined) {
      b.title = `${CALL_LABEL[call]}: ${lockedNote(locked)}`;
      b.setAttribute('aria-disabled', 'true');
      b.setAttribute('data-locked', String(locked));
    } else {
      b.title = `${CALL_LABEL[call]}: ${callEffect(call)}`;
      b.disabled = off !== null;
    }
    return b;
  };
  return rows.map((r) => {
    if (r.buttons.length === 1) return tile(r.buttons[0]!);
    const pair = document.createElement('div');
    pair.className = 'nrl-mo-tray-pair';
    pair.setAttribute('data-row', r.id);
    pair.append(...r.buttons.map(tile));
    return pair;
  });
}

/** A special's caption on its tile: the move while it can go, "next play" once called, else the reason ("not near the posts", "2nd half"). */
export function specialCaption(s: TraySpecial, why: string | null): string {
  if (s.pending) return 'next play';
  return why === null ? SPECIALS_BY_ID[s.id].name : callCaption(why, false);
}

/** A special's tile (specials.md, On screen): his face, his surname, and the move or why not now. */
function specialTile(tb: TrayButton, s: TraySpecial, onTap: () => void): HTMLButtonElement {
  const b = button('', onTap, { class: 'nrl-mo-tray-call nrl-mo-tray-special' });
  const face = document.createElement('img');
  face.className = 'nrl-mo-tray-face';
  face.alt = '';
  if (s.portrait) face.src = s.portrait;
  const text = document.createElement('div');
  text.className = 'nrl-mo-tray-special-text';
  const name = document.createElement('b');
  name.textContent = surnameOf(s.name);
  const what = document.createElement('span');
  what.textContent = specialCaption(s, tb.why);
  text.append(name, what);
  b.replaceChildren(face, text);
  b.setAttribute('data-call', 'special');
  b.setAttribute('data-special', s.id);
  b.setAttribute('data-slot', String(s.slot));
  b.setAttribute('data-level', String(s.level));
  if (s.pending) b.setAttribute('data-pending', '');
  b.title = `${SPECIALS_BY_ID[s.id].name}, ${s.name}: ${tb.why === null ? 'once a half, his own move' : tb.why}`;
  b.disabled = tb.why !== null;
  return b;
}

/**
 * The COACH button's badge (3m/3n): how many calls are on now; the call made this
 * set; or why none are ("THEIR BALL"). It is always there, so the row never shifts.
 */
export function coachBadge(legal: number, attacking: boolean, made: CoachCall | null, plays: { on?: number; made?: PlayId | null; special?: SpecialId | null } = {}): { text: string; state: 'on' | 'off' | 'made' } {
  // A special called (specials.md) reads like a made play: its name, until it has run.
  if (plays.special && SPECIALS_BY_ID[plays.special]) return { text: SPECIALS_BY_ID[plays.special].name, state: 'made' };
  // A set play called (#326) reads like a made call: its short name, until the set's play is spent.
  if (plays.made && PLAYS_BY_ID[plays.made]) return { text: PLAYS_BY_ID[plays.made].short, state: 'made' };
  if (made) return { text: CALL_LABEL[made], state: 'made' };
  const on = plays.on ?? 0;
  const callsText = `${legal} call${legal === 1 ? '' : 's'}`;
  const playsText = `${on} play${on === 1 ? '' : 's'}`;
  if (legal > 0 && on > 0) return { text: `${callsText} · ${playsText}`, state: 'on' };
  if (on > 0) return { text: playsText, state: 'on' };
  if (legal > 0) return { text: callsText, state: 'on' };
  return { text: attacking ? 'No calls' : 'Their ball', state: 'off' };
}

/**
 * Put a coachBadge's text in the COACH badge. Calls and plays together ("2 calls · 1 play",
 * #326) go in as two parts, stacked as two short lines so they fit the badge's one
 * width (#608); anything else is the plain text it always was.
 */
export function renderCoachBadge(el: HTMLElement, text: string): void {
  const parts = text.split(' · ');
  if (parts.length !== 2) {
    if (el.textContent !== text || el.children.length > 0) el.textContent = text;
    el.removeAttribute('data-parts');
    return;
  }
  if (el.textContent === text && el.hasAttribute('data-parts')) return;
  const span = (cls: string, t: string): HTMLSpanElement => {
    const sp = document.createElement('span');
    sp.className = cls;
    sp.textContent = t;
    return sp;
  };
  el.replaceChildren(span('nrl-mo-badge-calls', parts[0]!), span('nrl-mo-badge-sep', ' · '), span('nrl-mo-badge-plays', parts[1]!));
  el.setAttribute('data-parts', '');
}

// ── Set plays in the tray (#326, phase 3) ──────────────────────────────────────

/**
 * A set play's tile in the coach tray: the play, the sim's refusal (null when it
 * can be called now), whether it is the one called and waiting for the next
 * play-the-ball, and its worst man against the play's IQ needs (playFit's).
 */
export interface TrayPlay {
  play: PlayId;
  why: string | null;
  pending: boolean;
  worst: { name: string; iq: number; short: number };
}

/**
 * The tray's Plays section (#326): the side's plays (its three, at most
 * PLAYS.takeMax, in its order), only while it has the ball. Defending, or a club
 * with no playbook, none: the section is not there at all. Pure: no dice.
 */
export function trayPlays(plays: readonly TrayPlay[], attacking: boolean): TrayPlay[] {
  return attacking ? plays.slice(0, PLAYS.takeMax) : [];
}

/** A play's refusal in a few words on its tile (the sim's words are setPlayRefusal's and playWhen's). */
const PLAY_CAPTION: Readonly<Record<string, string>> = {
  'not your ball': 'with the ball',
  'not in your three': 'not taken in',
  'last tackle': 'last tackle',
  'the kick’s away': 'kick’s away',
  'at the breaks': 'wait for play',
  'full time': 'full time',
};

/**
 * A play tile's caption (#326): "next play" once it is called and waiting for the
 * play-the-ball; its refusal ("not from here", "one play a set"); else its worst
 * man against the IQ the play needs: "✓ IQ" when every need is met, "⚠ Jones 49" when not.
 */
export function playCaption(p: TrayPlay): string {
  if (p.pending) return 'next play';
  if (p.why !== null) return PLAY_CAPTION[p.why] ?? p.why;
  return p.worst.short > 0 ? `⚠ ${surnameOf(p.worst.name)} ${Math.round(p.worst.iq)}` : '✓ IQ';
}

/** How many of the section's plays can be called now (the COACH badge's "· 1 play"). */
export function trayPlaysOn(plays: readonly TrayPlay[]): number {
  return plays.filter((p) => p.why === null && !p.pending).length;
}

/**
 * The Plays section's tiles (#326): the calls' tile (.nrl-mo-tray-call, 44px),
 * the play's short name on top and playCaption under it. A play that can be
 * called makes it (`onPlay`); one that can't is greyed and says why.
 */
/**
 * The set-play tile under the finger (#825). Down lights it the same frame, before the
 * click makes the call; up, cancel or leave clears it. A refused tile stays as it is.
 */
export function pressPlayTile(el: { disabled?: boolean; setAttribute(name: string, value: string): void; removeAttribute(name: string): void }, down: boolean): void {
  if (down && !el.disabled) el.setAttribute('data-pressed', '');
  else el.removeAttribute('data-pressed');
}

export function trayPlayEls(plays: readonly TrayPlay[], onPlay: (play: PlayId) => void): HTMLButtonElement[] {
  return plays.map((p) => {
    const play = PLAYS_BY_ID[p.play];
    const b = button('', () => onPlay(p.play), { class: 'nrl-mo-tray-call nrl-mo-tray-play' });
    const name = document.createElement('b');
    name.textContent = play.short;
    const what = document.createElement('span');
    what.textContent = playCaption(p);
    b.replaceChildren(name, what);
    b.setAttribute('data-call', 'set-play');
    b.setAttribute('data-play', p.play);
    if (p.pending) b.setAttribute('data-pending', '');
    const need = p.worst.short > 0 ? `${p.worst.name} has footy IQ ${Math.round(p.worst.iq)}, ${p.worst.short} short` : 'every man has the footy IQ it needs';
    b.title = `${play.name}: ${p.pending ? 'called, at the next play-the-ball' : need}`;
    b.disabled = p.why !== null || p.pending;
    b.addEventListener('pointerdown', () => pressPlayTile(b, true));
    b.addEventListener('pointerup', () => pressPlayTile(b, false));
    b.addEventListener('pointercancel', () => pressPlayTile(b, false));
    b.addEventListener('pointerleave', () => pressPlayTile(b, false));
    return b;
  });
}

/** The bound pack stays in view and the ordinary pause and Skip controls remain reachable. */
export function scrumChoiceTray(plays: readonly TrayPlay[], choose: (play: PlayId | null) => void): HTMLDivElement {
  const delegate = button('Leave to halfback', () => choose(null), { class: 'nrl-mo-tray-call nrl-mo-scrum-delegate' });
  delegate.setAttribute('data-scrum-delegate', '');
  return el('div', { class: 'nrl-mo-tray nrl-mo-scrum', attrs: {
    id: 'nrl-mo-scrum', role: 'dialog', 'aria-label': 'Your scrum feed', 'aria-describedby': 'nrl-mo-scrum-note', tabindex: '-1',
  } },
  el('div', { class: 'nrl-mo-tray-head' },
    el('span', { class: 'nrl-mo-tray-who', text: 'Your scrum feed' }),
    el('span', { class: 'nrl-mo-tray-note', text: 'Feed paused · choose the first play', attrs: { id: 'nrl-mo-scrum-note' } })),
  el('div', { class: 'nrl-mo-scrum-choices' }, ...trayPlayEls(plays, choose), delegate));
}

/** The banner names the restart the coach just called the play for. */
export function calledBanner(label: string, from: 'ptb' | 'scrum' = 'ptb'): BannerText {
  return { head: 'CALLED', who: label, sub: from === 'scrum' ? 'From the scrum' : 'Next play-the-ball', tone: 'score' };
}

/** The tray's key for its Plays section: rebuilt only when a tile's text or state changes. */
export function trayPlaysKey(plays: readonly TrayPlay[]): string {
  return plays.map((p) => `${p.play}:${playCaption(p)}:${p.why === null && !p.pending ? 1 : 0}`).join(',');
}

/** "2/5" for a side's calls paid off of made, "–" when it made none. */
export function callsLine(made: Readonly<Record<'home' | 'away', number>>, paid: Readonly<Record<'home' | 'away', number>>): string {
  const one = (s: 'home' | 'away'): string => (made[s] > 0 ? `${paid[s]}/${made[s]}` : '–');
  return `Calls paid off ${one('home')} / ${one('away')}`;
}

/** How long SKIP in the speed pill stays armed for its second tap (it has no undo, #348 M3). */
export const SKIP_ARM_MS = 3000;
/** A tap this soon after the one that armed SKIP is the same stab at the screen, not an answer (#601). */
export const SKIP_REPEAT_MS = 300;
/** SKIP's words. Armed it keeps the width it had, so its word is no longer than this one (#601). */
export const SKIP_LABEL = 'Skip ▸▸';
export const SKIP_ARMED_LABEL = 'Sure?';
/** The armed button in full, for a screen reader. */
export const SKIP_ARMED_SAY = 'Tap again to skip to full time';

/** What a tap on SKIP does. `armedFor` is how long it has been armed (ms), null when it is not. */
export function skipTap(armedFor: number | null): 'arm' | 'wait' | 'skip' {
  if (armedFor === null) return 'arm';
  return armedFor < SKIP_REPEAT_MS ? 'wait' : 'skip';
}

/** A tap this soon after the open tray's rows changed was aimed at the tile that was there before (#608). */
export const TRAY_SETTLE_MS = 300;
/** How long the tile just called stays lit before the tray shuts (#608). */
export const TRAY_CALLED_MS = 140;

/** What a tap on a tray tile does. `changedFor` is how long ago the open tray's rows last changed (ms), null when they have not since it opened. */
export function trayTap(changedFor: number | null): 'call' | 'wait' {
  return changedFor !== null && changedFor < TRAY_SETTLE_MS ? 'wait' : 'call';
}

/** The pause sheet's Settings (the Office's Settings dialog, fx/audio.ts), set once at boot. */
let settingsOpener: (() => void) | null = null;

/** Give the match's pause sheet the Settings dialog's opener (main.ts, from initAudioUi()). */
export function setMatchSettingsOpener(open: (() => void) | null): void {
  settingsOpener = open;
}

/** The Settings opener for the pause sheet, or null when none was given. */
export function matchSettingsOpener(): (() => void) | null {
  return settingsOpener;
}

// ── The game plan sheet (3r) ───────────────────────────────────────────────────

/** The plan sheet (N11): at half-time (the score, the half's story) or after a try (Plan chip), the side's presets as segmented rows. */
export interface PlanCardOptions {
  /** "Half-time", "Golden point" or "Change the plan". */
  head: string;
  roster?: readonly RosterEntry[] | undefined;
  numbers?: ReturnType<typeof halfTimeNumbers> | undefined;
  /** The score beside the head ("4–6"). */
  score?: string;
  /** One line: who leads, possession, legs, calls. */
  summary?: string;
  /** Older callers' lines; joined into the summary. */
  lines?: string[];
  /** The other side's plan, on the right ("Larrikins play Direct · Rush"). */
  tendency?: string;
  /**
   * The other side, for the header's "v Larrikins" and the tendency card (SuperCOOKED 42): its name, its
   * plan in words, and, with the Analyst hired, the plan it steps to when behind. Shown in place of `tendency`.
   */
  opponent?: { name: string; plan: string; behind?: string | null };
  /** The set plays the side took in, read-only ("Plays: Block play · Cut-out", #326): the three can't change mid-match. */
  plays?: string | undefined;
  /** The primary: "Start 2nd half ▸", "Golden point ▸"; "Continue ▸" by default. */
  go?: string;
  /** The plan the side will play from the restart. */
  tactics: TeamTactics;
  /** A preset was tapped: the new plan (in force from the restart). Returns why not, or null. */
  onPick: (t: TeamTactics) => string | null;
  /** The primary: the match goes on. */
  onDone: () => void;
}

export interface PlanCardHandle {
  readonly el: HTMLElement;
  close(): void;
}

/**
 * Show the plan sheet over the dimmed field until its primary (#341: it waits for
 * the coach at every speed; it used to go on by itself while he was still reading it).
 */
export function showPlanCard(o: PlanCardOptions): PlanCardHandle {
  ensureStyles();
  injectOverlayStyles();
  let current: TeamTactics = { ...o.tactics };
  // The footer explains the preset last tapped; the attack's to begin with.
  let explained: AttackPreset | DefencePreset = current.attack;
  const hint = el('div', { class: 'nrl-mo-plan-hint' });
  const segs: Segmented<AttackPreset | DefencePreset>[] = [];
  const render = (): void => {
    for (const seg of segs) {
      const on = [...seg.buttons.keys()].find((p) => p === current.attack || p === current.defence);
      if (on) seg.set(on);
      for (const [p, b] of seg.buttons) b.toggleAttribute('data-active', p === on);
    }
    hint.replaceChildren(el('b', { class: 'nrl-mo-plan-hint-name', text: `${PRESET_LABEL[explained]}:` }), ` ${TACTIC_BLURB[explained]}`);
  };
  const row = (label: string, presets: readonly (AttackPreset | DefencePreset)[], pick: (p: AttackPreset | DefencePreset) => Partial<TeamTactics>): HTMLElement[] => {
    const seg = segmented<AttackPreset | DefencePreset>(
      presets.map((p) => ({ id: p, label: PRESET_LABEL[p], title: TACTIC_BLURB[p] })),
      null,
      (p) => {
        explained = p;
        const next = { ...current, ...pick(p) };
        if (next.attack !== current.attack || next.defence !== current.defence) {
          if (o.onPick(next) === null) current = next;
        }
        render();
      },
      { label, repeat: true },
    );
    for (const [p, b] of seg.buttons) { b.setAttribute('data-tactic', p); renderPlanFit(b, o.roster ?? [], p); }
    segs.push(seg);
    return [el('span', { class: 'nrl-mo-plan-label', text: label }), seg.el];
  };
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    wrap.remove();
    o.onDone();
  };
  const go = button(o.go ?? 'Continue ▸', close, { class: 'nrl-btn-primary nrl-mo-plan-go' });
  const summary = o.summary ?? (o.lines ?? []).join(' · ');
  // SuperCOOKED 42: the head, score and "v Them" over the read; how they play in a card on the right.
  const tendency = o.opponent
    ? el('div', { class: 'nrl-mo-plan-tend', attrs: { 'data-plan-tendency': '' } },
      el('span', { class: 'nrl-mo-plan-tend-label', text: `${o.opponent.name} play` }),
      el('span', { class: 'nrl-mo-plan-tend-plan', text: o.opponent.plan }),
      ...(o.opponent.behind ? [el('span', { class: 'nrl-mo-plan-tend-behind', text: `Behind: ${o.opponent.behind}`, attrs: { title: 'The Analyst: the plan they go to when they trail' } })] : []))
    : o.tendency ? el('div', { class: 'nrl-mo-plan-tend', attrs: { 'data-plan-tendency': '' } }, el('span', { class: 'nrl-mo-plan-tend-plan', text: o.tendency })) : null;
  const sheet = el(
    'div',
    { class: 'nrl-mo-plan-sheet' },
    el('span', { class: 'nrl-mo-plan-grab', attrs: { 'aria-hidden': 'true' } }),
    el('div', { class: 'nrl-mo-plan-top' },
      el('div', { class: 'nrl-mo-plan-read' },
        el('div', { class: 'nrl-mo-plan-title' },
          el('span', { class: 'nrl-mo-plan-head', text: o.head }),
          ...(o.score ? [el('span', { class: 'nrl-mo-plan-score', text: o.score })] : []),
          ...(o.opponent ? [el('span', { class: 'nrl-mo-plan-vs', text: `v ${o.opponent.name}` })] : [])),
        ...(summary ? [el('span', { class: 'nrl-mo-plan-line', text: summary })] : [])),
      ...(tendency ? [tendency] : []),
    ),
    ...(o.numbers ? [el('div', { class: 'nrl-mo-working', attrs: { 'data-working': '' }, text: `What’s working · half-time guide: ${o.numbers.map(n => `${n.label} ${n.count} ${n.arrow} (aim ${n.label === 'Errors' ? '≤' : '≥'}${n.target})`).join(' · ')}` })] : []),
    el('div', { class: 'nrl-mo-plan-rows' },
      ...row('Attack', ATTACK_PRESETS, (p) => ({ attack: p as AttackPreset })),
      ...row('Defence', DEFENCE_PRESETS, (p) => ({ defence: p as DefencePreset })),
    ),
    el('div', { class: 'nrl-mo-plan-foot' },
      el('div', { class: 'nrl-mo-plan-say' }, hint,
        ...(o.plays ? [el('span', { class: 'nrl-mo-plan-plays', attrs: { 'data-plan-plays': '' }, text: o.plays })] : [])),
      go),
  );
  const wrap = el('div', { class: 'nrl-mo-plan', attrs: { role: 'dialog', 'aria-label': o.head } }, sheet);
  render();
  mount(wrap);
  return { el: wrap, close };
}

/** A player's restart waits behind this card until they choose a kick. */
export function showRestartKickCard(
  kind: 'kickoff' | 'drop-out',
  onPick: (call: KickoffCall, lane: RestartLane) => void,
  onMenu: () => void,
): PlanCardHandle {
  ensureStyles();
  injectOverlayStyles();
  const head = kind === 'kickoff' ? 'Choose your kick-off' : 'Choose your drop-out';
  const choices = el('div', { class: 'nrl-mo-restart-options' });
  const kick = (label: string, call: KickoffCall, lane: RestartLane): HTMLButtonElement => {
    const b = button(label, () => onPick(call, lane));
    b.dataset.restartLane = lane;
    return b;
  };
  const middle = kick('Long Middle', 'kickoff-long', 'middle');
  middle.classList.add('nrl-btn-primary');
  choices.append(
    kick('Short Left', 'kickoff-short', 'left'), kick('Short Right', 'kickoff-short', 'right'),
    kick('Long Left', 'kickoff-long', 'left'), middle, kick('Long Right', 'kickoff-long', 'right'),
  );
  const sheet = el('div', {
    class: 'nrl-mo-plan nrl-mo-restart',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': head },
  }, el('div', { class: 'nrl-mo-plan-sheet' },
    el('div', { class: 'nrl-mo-plan-top' },
      el('div', { class: 'nrl-mo-plan-head', text: head }),
      button('Match menu', onMenu),
    ),
    el('p', {
      class: 'nrl-mo-plan-hint', text: kind === 'kickoff'
        ? 'Go short to contest possession. Long kicks to either side can go dead on the full.'
        : 'Go short to contest possession or kick long to push play away from your line.',
    }),
    choices,
  ));
  mount(sheet);
  middle.focus({ preventScroll: true });
  return { el: sheet, close: () => sheet.remove() };
}

/** A sheet over the field (the pause menu): a head, some lines, a column of actions. */
export interface MatchSheetOptions {
  head: string;
  lines?: (string | HTMLElement)[];
  actions: { label: string; onTap: () => void; attrs?: Record<string, string>; primary?: boolean }[];
  /** The sheet went, by any action, its ✕ or a tap on the dimmed field: the match goes on. */
  onDone: () => void;
}

/** Show a sheet until one of its actions (each closes it first), its ✕ or a tap beside it. */
export function showMatchSheet(o: MatchSheetOptions): PlanCardHandle {
  ensureStyles();
  injectOverlayStyles();
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    sheet.remove();
    o.onDone();
  };
  const x = button('✕', close, { class: 'nrl-mo-sheet-x' });
  x.setAttribute('aria-label', 'Close');
  const actions = o.actions.map((a) => {
    const b = button(a.label, () => {
      close();
      a.onTap();
    }, a.primary ? { class: 'nrl-btn-primary' } : {});
    for (const [k, v] of Object.entries(a.attrs ?? {})) b.setAttribute(k, v);
    return b;
  });
  const card = el(
    'div',
    { class: 'nrl-mo-sheet-card' },
    el('div', { class: 'nrl-mo-sheet-head', text: o.head }),
    x,
    ...(o.lines ?? []).map((l) => (typeof l === 'string' ? el('div', { class: 'nrl-mo-sheet-line', text: l }) : l)),
    el('div', { class: 'nrl-mo-sheet-actions' }, ...actions),
  );
  const sheet = el('div', { class: 'nrl-mo-sheet', attrs: { role: 'dialog', 'aria-label': o.head } }, card);
  // The dimmed field closes it, like the ✕.
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  mount(sheet);
  return { el: sheet, close };
}

/** Anything the coach is reading over the field: the plan sheet, the pause sheet, the full-time card, the report. The replay offer waits under it (#341). */
export const CARD_SELECTOR = '.nrl-mo-plan, .nrl-mo-sheet, .nrl-mo-ft, .nrl-modal';

// ── DOM overlay ────────────────────────────────────────────────────────────────

let active: MatchOverlayHandle | null = null;

/** The sides' pitch colours of the match on screen, for the full-time card and report's stripes and bars. */
let lastColours: { homeId: string; awayId: string; home: string; away: string } | null = null;

/** The colours `homeId` and `awayId` wore in the match just shown, or the design's home/away colours. */
export function matchColours(homeId: string, awayId: string): { home: string; away: string } {
  const c = lastColours;
  return c && c.homeId === homeId && c.awayId === awayId ? { home: c.home, away: c.away } : { home: 'var(--nrl-home)', away: 'var(--nrl-away)' };
}

/** The tackle count chip's words: completed tackles in, "TACKLE n/SET" or the last tackle out. */
export function tackleLabel(count: number): string {
  return count === SET_TACKLES - 1 ? `LAST TACKLE · ${SET_TACKLES}/${SET_TACKLES}` : `TACKLE ${count + 1}/${SET_TACKLES}`;
}

/** Whose ball it is, for the chip (SuperCOOKED 40): "Your ball", "Their ball", or a side's code where neither is the coach's. */
export interface BallWords {
  label: string;
  mine: boolean;
  scrum?: boolean;
  shot?: 'Conversion' | 'Penalty goal';
}

/** The chip's words with whose ball: "YOUR BALL · TACKLE 2/5". */
export function ballLabel(count: number, ball: BallWords | null | undefined): string {
  if (ball?.shot) return `${ball.label} · ${ball.shot}`;
  if (ball?.scrum) return `${ball.label} · SCRUM`;
  return ball ? `${ball.label} · ${tackleLabel(count)}` : tackleLabel(count);
}

/** The parts of the chip's element the overlay writes. */
export type TackleChipEl = Pick<HTMLElement, 'hidden' | 'textContent'> & { classList: Pick<DOMTokenList, 'toggle'> };

/**
 * The tackle count chip in the score row. It writes to the page only when its
 * words, its last-tackle accent or whether it shows change, so a count held
 * frame after frame never touches the DOM (and never reflows the row). Full time
 * hides it for good.
 */
export class TackleChip {
  private text = '';
  private last = false;
  private theirs: boolean | null = null;
  private hidden = true;
  private over = false;

  constructor(private readonly el: TackleChipEl) {
    el.hidden = true;
  }

  /** Completed tackles in the set on screen, or null to hide it (a replay); `ball`, whose set it is. */
  show(count: number | null, ball?: BallWords | null): void {
    const hidden = count === null || this.over;
    if (!hidden) {
      const text = ballLabel(count!, ball);
      const last = !ball?.scrum && !ball?.shot && count === SET_TACKLES - 1;
      if (text !== this.text) this.el.textContent = this.text = text;
      if (last !== this.last) this.el.classList.toggle('nrl-mo-tackle-last', (this.last = last));
      const theirs = ball ? !ball.mine : null;
      if (ball && theirs !== this.theirs) this.el.classList.toggle('nrl-mo-tackle-theirs', (this.theirs = theirs) === true);
    }
    if (hidden !== this.hidden) this.el.hidden = this.hidden = hidden;
  }

  /** The final whistle: hidden from here on. */
  fullTime(): void {
    this.over = true;
    this.show(null);
  }
}

/** The part of an element a held text writes. */
export type HeldTextEl = Pick<HTMLElement, 'textContent'>;

/**
 * Words on the page that are written only when they change (#602), as the tackle
 * chip's are: the clock, the half label, the scores, the Replay chip's seconds.
 * The live clock is set every frame, and writing the same words again still costs
 * a style pass, a layout and a paint. It starts from what its element says and
 * must be that element's only writer; a new overlay builds new ones.
 */
export class HeldText {
  private text: string;

  constructor(private readonly el: HeldTextEl) {
    this.text = el.textContent ?? '';
  }

  set(text: string): void {
    if (text !== this.text) this.el.textContent = this.text = text;
  }
}

/** Recorded events from a sim tick, with its precise match minute for momentum. */
export interface TimedMatchEvents {
  events: readonly MatchEvent[];
  minute: number;
}

export interface MatchOverlayHandle {
  /** Keep the scoreboard measured while the scene prepares the opening frame. */
  setVisible?(visible: boolean): void;
  /** First credited use of a taught skill. Keep scoring and replay controls free. */
  lesson?(line: string): void;
  /** Populate a freshly mounted overlay at the saved tick in one render. */
  restore?(batches: readonly TimedMatchEvents[], clock: ClockSnap, calls: {
    made: Readonly<Record<Side, number>>;
    paid: Readonly<Record<Side, number>>;
  }): void;
  /** Remove the overlay and unsubscribe all bus handlers. Idempotent. */
  destroy(): void;
  /** Completed tackles before this play, or null while there is no meaningful count; `side`, whose set it is. */
  setTackle?(count: number | null, side?: 'home' | 'away', scrum?: boolean, stakes?: string, shot?: BallWords['shot']): void;
  /** Discard historical announcements once the resumed match has caught up. */
  caughtUp?(): void;
  /** Repeat sets ended with the attack losing the ball. */
  lineHeld?(defence: 'home' | 'away', sets: number): void;
  /** The live sim's running clock (match seconds and half), finer than the events' whole minutes. */
  setClock(matchSeconds: number, half: 1 | 2 | 'gp'): void;
  /** Coach calls made and paid off, home and away, for the stats panel. */
  setCalls?(made: Readonly<Record<'home' | 'away', number>>, paid: Readonly<Record<'home' | 'away', number>>): void;
  /** Show Replay for eight seconds after a highlight (N15.5). Tapping hides it and calls `onTap`. */
  offerReplay(onTap: () => void, call?: ReplayCall): void;
  /** "Play on" (#1568), up while a try is celebrated: a tap goes straight to the conversion. Null takes it down. */
  setPlayOn?(onTap: (() => void) | null): void;
  /** How long the re-sim blocked the main thread, in ms. The page's perf read. */
  noteReplayBlock(ms: number): void;
  /** The picture is the replay: a REPLAY tag, cleared when the live view returns. */
  setReplaying(on: boolean): void;
  /** The score bug follows the replay, then the live score again. */
  setScore(home: number, away: number): void;
  /** Put the score bug back on the score the events have accumulated. */
  showLiveScore(): void;
  /** A place in the bottom bar for the scene's controls: COACH, the Plan chip, pause / speed / skip. */
  slot?(name: 'coach' | 'plan' | 'speed'): HTMLElement;
  /** A set play was just tapped (#825): "CALLED" over the action. A try or sin-bin banner stays. */
  flashCalled?(label: string, from?: 'ptb' | 'scrum'): void;
  /** The coach tray is open: the Replay chip and the call tag step out from over it. */
  setTrayOpen?(on: boolean): void;
  /** Possession so far [home, away] in percent (the half-time sheet's summary). */
  possession?(): [number, number];
}

export interface MatchOverlayOptions {
  home: TeamSheet;
  away: TeamSheet;
  /** The recorded match (the classic replay); a live match has none until full time (#73). */
  result?: MatchResult;
  /** The weather (the stats) when there is no result yet. */
  weather?: WeatherKind;
  /** Minutes in a half: 40 for the old engine's log (default), NINES.halfMinutes for a live match (BAK-207 2g). */
  halfMinutes?: number;
  /** The colours the sides show on the pitch (their rings, #340): the stripes, the possession bar and the stats. Default: each club's first colour. */
  worn?: { home: string; away: string };
  /** The coach's side for the star on the scoreboard and the possession chip's wording. */
  mine?: 'home' | 'away';
  /** A knockout final, tagged on the score bug for the whole match. */
  occasion?: 'final';
}

/** A 0xRRGGBB colour as CSS. */
export function cssHex(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** The countdown on the Replay chip: whole seconds left, never 0 while it shows. */
export function replayCountdown(leftMs: number): number {
  return Math.max(1, Math.ceil(leftMs / 1000));
}

/**
 * Mount the match overlay. Idempotent — mounting while one is active tears the
 * old one down first. The score and stats update on 'match:event' and freeze
 * on 'match:finished'. Destroying the overlay unsubscribes both handlers.
 */
export function mountMatchOverlay(opts: MatchOverlayOptions): MatchOverlayHandle {
  if (active) active.destroy();
  ensureStyles();
  injectOverlayStyles();

  const { home, away, result } = opts;
  const homeId = home.clubId;
  const worn = opts.worn ?? { home: home.colors[0], away: away.colors[0] };
  lastColours = { homeId, awayId: away.clubId, ...worn };
  const halfMinutes = opts.halfMinutes ?? 40;
  const weather = opts.weather ?? result?.weather ?? 'clear';
  const codes = teamTags(home.name, away.name);
  /** Set once the live sim drives the clock: events then only move the score and stats. */
  let liveClock = false;
  /** The clock at the final whistle. */
  let finalClock: string | null = null;

  let state = initLiveState();
  /** Line breaks, kicks and big hits per side, counted as the report counts them (by the event's team). */
  const counts = { breaks: [0, 0], kicks: [0, 0], hits: [0, 0] };
  let calls = { made: { home: 0, away: 0 }, paid: { home: 0, away: 0 } };

  const root = el('div', { class: 'nrl-match-overlay' });

  // ── Score bar (SuperCOOKED 40): top left; a stripe at each outer end, the codes, the scores, the clock
  // between them over the half; the momentum line under it. Tap: the stats.
  const teamCell = (side: 'home' | 'away', code: string, colour: string): { cell: HTMLElement; pts: HTMLElement } => {
    const mine = opts.mine === side;
    const stripe = el('span', { class: 'nrl-mo-stripe' });
    stripe.style.background = colour;
    const pts = el('span', { class: 'nrl-mo-pts', text: '0' });
    const codeEl = el('span', { class: 'nrl-mo-code', text: mine ? `${code} ★` : code });
    // The away side mirrors the home: its score next to the clock, its stripe at the far end.
    const cell = el('span', { class: mine ? 'nrl-mo-team nrl-mo-mine' : 'nrl-mo-team', attrs: { 'data-side': side } },
      ...(side === 'home' ? [stripe, codeEl, pts] : [pts, codeEl, stripe]));
    if (mine) cell.title = 'Your club';
    return { cell, pts };
  };
  const homeCell = teamCell('home', codes[0], worn.home);
  const awayCell = teamCell('away', codes[1], worn.away);
  const clockEl = el('span', { class: 'nrl-mo-clock', text: opts.halfMinutes ? formatClockSeconds(0, 2 * halfMinutes) : formatClock(0) });
  // The ball chip (SuperCOOKED 40): under the score bar, whose ball and the tackle count.
  const tackleEl = el('div', { class: 'nrl-mo-tackle', attrs: { role: 'status' } });
  const tackle = new TackleChip(tackleEl);
  const stakesEl = el('div', { class: 'nrl-mo-stakes', attrs: { role: 'status' } });
  const stakesText = new HeldText(stakesEl);
  const ballWords = (side: 'home' | 'away', scrum: boolean, shot?: BallWords['shot']): BallWords => {
    const mine = side === (opts.mine ?? 'home');
    const who = opts.mine ? (mine ? 'Your' : 'Their') : codes[side === 'home' ? 0 : 1];
    if (shot) return { label: `${who} kick`, mine, shot };
    return { label: `${who} ${scrum ? 'feed' : 'ball'}`, mine, scrum };
  };
  const halfEl = el('span', { class: 'nrl-mo-half', text: '1H' });
  // The score in words, for a screen reader (and the e2e's read of it).
  const scoreEl = el('span', { class: 'nrl-mo-score nrl-mo-sr', text: '0 – 0' });
  // The team-colour split under the score bug is the momentum line (#366): who is on top, the last few minutes.
  const momentum = momentumLine(worn, codes);
  // The final tag sits at the foot of the bug's left end.
  if (opts.occasion) momentum.row.prepend(el('span', { class: 'nrl-mo-occasion', text: 'FINAL', attrs: { 'data-occasion': opts.occasion } }));
  const board = el(
    'button',
    { class: 'nrl-mo-scoreboard', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'nrl-mo-stats', title: 'Match stats' } },
    el('span', { class: 'nrl-mo-bug' }, homeCell.cell, el('span', { class: 'nrl-mo-clockbox' }, clockEl, halfEl), awayCell.cell),
    momentum.row,
    scoreEl,
  );

  // The momentum line (#366): the events that move it, at the match-minute they were seen.
  const momentumSeen: MomentumEvent[] = [];
  /** The live clock in match-minutes (golden point after the 14), and the furthest it has been (a replay winds the clock back, not the line). */
  let clockMin = 0;
  let nowMin = 0;
  let drawnAt = -Infinity;
  const drawMomentum = (): void => {
    drawnAt = nowMin;
    const samples = momentumWindow(momentumSeen, homeId, nowMin);
    momentum.draw(samples, momentumLabel(samples, { home: home.name, away: away.name }));
  };

  // Stats (no permanent panel): the score bug opens them, in the report's layout.
  const statsBody = el('div', { class: 'nrl-mo-stats-body' });
  // Possession and the counts stay on the live match while a replay rewinds the score bug.
  const statsNote = el('div', { class: 'nrl-mo-stat-note', text: 'Live match: the replay shows an earlier score.' });
  statsNote.hidden = true;
  const statsSheet = el(
    'div',
    { class: 'nrl-mo-statsheet', attrs: { id: 'nrl-mo-stats', role: 'region', 'aria-label': 'Match stats' } },
    statsBody,
    el('div', { class: 'nrl-mo-stat-foot', text: `Weather: ${weatherWord(weather)}` }),
    statsNote,
  );
  statsSheet.hidden = true;
  let statsOpen = false;
  const statRows = (): StatRow[] => {
    const [ph, pa] = possessionPct(state);
    const pair = (label: string, h: number | string, a: number | string): StatRow => ({ label, home: String(h), away: String(a) });
    const anyCalls = calls.made.home + calls.made.away > 0;
    return [
      pair('Possession', `${ph}%`, `${pa}%`),
      pair('Tackles', state.tackles[0], state.tackles[1]),
      pair('Line breaks', counts.breaks[0]!, counts.breaks[1]!),
      pair('Errors', state.errors[0], state.errors[1]),
      pair('Kicks', counts.kicks[0]!, counts.kicks[1]!),
      pair('Big hits', counts.hits[0]!, counts.hits[1]!),
      ...(anyCalls ? [pair('Calls paid off', `${calls.paid.home}/${calls.made.home}`, `${calls.paid.away}/${calls.made.away}`)] : []),
    ];
  };
  // An event rewrites only the values and bars that changed (#602), so the rows on the page
  // stay the same elements. The table is built again only when its rows change (Calls paid off joins).
  let statsShown: { rows: StatRow[]; cells: { home: HTMLElement; away: HTMLElement; bar: HTMLElement }[] } | null = null;
  const renderStats = (): void => {
    const rows = statRows();
    const shown = statsShown;
    if (!shown || shown.rows.length !== rows.length || rows.some((r, i) => r.label !== shown.rows[i]!.label)) {
      const table = statTable(rows, codes, worn);
      const cells = [...table.querySelectorAll<HTMLElement>('.nrl-mo-statrow')].map((row) => ({
        home: row.querySelector<HTMLElement>('.nrl-mo-stat-h')!,
        away: row.querySelector<HTMLElement>('.nrl-mo-stat-a')!,
        bar: row.querySelector<HTMLElement>('.nrl-mo-stat-bar')!.children[0] as HTMLElement,
      }));
      statsBody.replaceChildren(table);
      statsShown = { rows, cells };
      return;
    }
    rows.forEach((r, i) => {
      const was = shown.rows[i]!;
      const cell = shown.cells[i]!;
      if (r.home !== was.home) cell.home.textContent = r.home;
      if (r.away !== was.away) cell.away.textContent = r.away;
      const split = statSplit(r.home, r.away);
      if (split !== statSplit(was.home, was.away)) cell.bar.style.width = `${split}%`;
    });
    shown.rows = rows;
  };
  board.addEventListener('click', () => {
    statsOpen = !statsOpen;
    statsSheet.hidden = !statsOpen;
    board.setAttribute('aria-expanded', String(statsOpen));
    if (statsOpen) renderStats();
  });

  const slots = {
    coach: el('div', { class: 'nrl-mo-slot nrl-mo-slot-coach' }),
    plan: el('div', { class: 'nrl-mo-slot nrl-mo-slot-plan' }),
    speed: el('div', { class: 'nrl-mo-slot nrl-mo-slot-speed' }),
  };
  const playback = el('div', { class: 'nrl-mo-playback' }, slots.plan, slots.speed);
  const bar = el('div', { class: 'nrl-mo-bar' }, slots.coach, playback);

  // ── Key-moment banner under the score bug.
  const bannerHead = el('span', { class: 'nrl-mo-banner-head' });
  const bannerWho = el('span', { class: 'nrl-mo-banner-who' });
  const bannerSub = el('span', { class: 'nrl-mo-banner-sub' });
  const banner = el('div', { class: 'nrl-mo-banner', attrs: { role: 'status', 'aria-live': 'polite' } }, bannerHead, el('span', { class: 'nrl-mo-banner-text' }, bannerWho, bannerSub));
  banner.hidden = true;
  // Let the golden-point banner make the call first. Keep the small reminder after it clears.
  let reminder = '';
  const showReminder = (): void => stakesText.set(!banner.hidden && reminder === bannerWho.textContent ? '' : reminder);

  const lessons = el('div', { class: 'nrl-mo-lessons', attrs: { role: 'status', 'aria-live': 'polite' } });
  const lessonTimers = new Set<ReturnType<typeof setTimeout>>();
  root.append(board, tackleEl, stakesEl, statsSheet, banner, lessons, bar);
  mount(root);

  // The score bug's foot, for what hangs under it: the banner, the replay chip, the stats, the toasts.
  let boardFrame = 0;
  const placeBoard = (): void => {
    boardFrame = 0;
    const b = board.getBoundingClientRect();
    root.style.setProperty('--nrl-mo-score-right', `${Math.ceil(b.right)}px`);
    // What hangs under the bar (the banner, the replay chip, the stats, the toasts) goes under the ball chip too.
    document.documentElement.style.setProperty(SCORE_FOOT_VAR, `${Math.ceil(b.bottom)}px`);
    const chip = tackleEl.getBoundingClientRect();
    document.documentElement.style.setProperty(BOARD_VAR, `${Math.ceil(Math.max(b.bottom, chip.bottom))}px`);
  };
  const scheduleBoard = (): void => {
    if (!boardFrame) boardFrame = requestAnimationFrame(placeBoard);
  };
  const boardObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleBoard) : null;
  boardObserver?.observe(board);
  window.addEventListener('resize', scheduleBoard);
  placeBoard();

  // The replay offer runs down only while nothing is open over the field: under the
  // half-time sheet, the pause sheet or the full-time card it hides and waits (#341).
  // Under the open coach tray it hides and waits too (#348, stepReplayOffer).
  let replayTimer: ReturnType<typeof setInterval> | null = null;
  let replayBtn: HTMLButtonElement | null = null;
  let replayCount: HeldText | null = null;
  let playOnBtn: HTMLButtonElement | null = null;
  let replayOffer: ReplayOffer = newReplayOffer();
  let replayAt = 0;
  let replayTag: HTMLElement | null = null;
  const clearReplayOffer = (): void => {
    if (replayTimer) clearInterval(replayTimer);
    replayTimer = null;
    replayBtn?.remove();
    replayBtn = null;
    replayCount = null;
  };
  const cardOpen = (): boolean => document.querySelector(CARD_SELECTOR) !== null;
  const tickReplay = (): void => {
    if (!replayBtn) return;
    const now = performance.now();
    const step = stepReplayOffer(replayOffer, now - replayAt, cardOpen() ? 'card' : root.classList.contains('nrl-mo-tray-open') ? 'tray' : null);
    replayOffer = step;
    replayAt = now;
    if (step.gone) {
      clearReplayOffer();
      return;
    }
    replayBtn.hidden = !step.show;
    replayCount?.set(String(replayCountdown(step.leftMs)));
  };
  const cardWatch = new MutationObserver(tickReplay);
  cardWatch.observe(getRoot(), { childList: true });
  document.body?.classList.add(MATCH_ACTIVE_CLASS);

  // The score bug's words, each written only when it changes (#602): the clock is set every frame, the score every event.
  const clockText = new HeldText(clockEl);
  const halfText = new HeldText(halfEl);
  const homePts = new HeldText(homeCell.pts);
  const awayPts = new HeldText(awayCell.pts);
  const scoreText = new HeldText(scoreEl);
  const showScore = (h: number, a: number): void => {
    homePts.set(String(h));
    awayPts.set(String(a));
    scoreText.set(`${h} – ${a}`);
  };
  const render = (): void => {
    showScore(state.homeScore, state.awayScore);
    if (!liveClock) {
      clockText.set(formatClock(state.minute, 2 * halfMinutes));
      halfText.set(state.half === 1 ? '1H' : '2H');
    }
    if (statsOpen) renderStats();
  };

  // ── Key moments ──
  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  let bannerWasTry = false;
  let goldenAnnounced = false;
  /** Built during a burst of events (Skip) and shown once the burst ends. */
  let queued: (() => void) | null = null;
  let flushScheduled = false;

  const hideBanner = (): void => {
    banner.hidden = true;
    showReminder();
    banner.classList.remove('nrl-mo-banner-in');
    bannerWasTry = false;
    bannerTimer = null;
  };
  const holdBanner = (ms: number): void => {
    banner.hidden = false;
    showReminder();
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, ms);
  };
  const showMoment = (t: BannerText): void => {
    bannerHead.textContent = t.head;
    bannerWho.textContent = t.who;
    bannerSub.textContent = t.sub;
    banner.dataset.tone = t.tone;
    banner.classList.toggle('nrl-mo-banner-try', t.head === 'TRY');
    banner.classList.toggle('nrl-mo-banner-long', t.head.length > 6);
    // Restart the slide-in.
    banner.classList.remove('nrl-mo-banner-in');
    void banner.offsetWidth;
    banner.classList.add('nrl-mo-banner-in');
  };
  const pulse = (node: HTMLElement): void => {
    node.classList.remove('nrl-mo-scored');
    void node.offsetWidth;
    node.classList.add('nrl-mo-scored');
  };
  const showBanner = (b: ScoreBanner): void => {
    if (b.conversion && bannerWasTry && !banner.hidden) {
      // The conversion straight after the try: it joins the try's banner.
      bannerSub.querySelector('.nrl-mo-banner-extra')?.remove();
      bannerSub.append(el('span', { class: 'nrl-mo-banner-extra', text: ` · ${b.points > 0 ? `converted +${b.points}` : 'conversion missed'}` }));
    } else {
      showMoment(bannerText(b));
      bannerWasTry = b.headline === 'TRY!' || b.headline === 'BONUS TRY!'; // a bonus try's conversion folds in too (#77)
    }
    holdBanner(bannerLife(b.headline));
    if (b.points > 0) pulse(b.side === 0 ? homeCell.pts : awayCell.pts);
  };
  const queue = (show: () => void): void => {
    queued = show;
    if (flushScheduled) return;
    flushScheduled = true;
    setTimeout(() => {
      flushScheduled = false;
      const q = queued;
      queued = null;
      q?.();
    }, 0);
  };

  /** Count an event without touching the DOM. Returns whether to redraw momentum. */
  const tallyEvent = (ev: MatchEvent, minute: number): boolean => {
    state = reduceEvent(state, ev, homeId, halfMinutes);
    const i = ev.teamId === homeId ? 0 : 1;
    if (ev.kind === 'break') counts.breaks[i]!++;
    else if (ev.kind === 'kick') counts.kicks[i]!++;
    else if (ev.kind === 'big-hit') counts.hits[i]!++;
    if (ev.kind === 'try' || ev.kind === 'big-hit' || ev.kind === 'error' || ev.kind === 'set-start') {
      // Keep the observed time inside the event's own minute and in order.
      const prev = momentumSeen[momentumSeen.length - 1]?.at ?? 0;
      const at = Math.max(prev, Math.min(ev.t + 0.999, Math.max(ev.t, minute)));
      momentumSeen.push({ at, kind: ev.kind, teamId: ev.teamId });
      nowMin = Math.max(nowMin, at);
      return true;
    }
    if (liveClock || ev.t <= nowMin) return false;
    nowMin = ev.t;
    return true;
  };

  /** Events received since the last task tick — more than one means Skip. */
  let burst = 0;
  const onEvent = (ev: MatchEvent): void => {
    if (burst++ === 0) setTimeout(() => (burst = 0), 0);
    const redrawMomentum = tallyEvent(ev, clockMin);
    render();
    if (redrawMomentum) drawMomentum();
    const b = scoreBanner(ev, homeId, [home.name, away.name]);
    if (b) {
      queue(() => showBanner(b));
    } else if (ev.kind === 'sin-bin') {
      const team = ev.teamId === homeId ? home.name : away.name;
      queue(() => {
        showMoment({ head: 'SIN BIN', who: ev.player?.trim() || team, sub: team, tone: 'bin' });
        bannerWasTry = false;
        holdBanner(BANNER_MS.kick);
      });
    }
  };

  const offEvent = bus.on('match:event', onEvent);
  const offStand = bus.on('match:goal-line-stand', ({ side }) => {
    if (finalClock !== null || !banner.hidden || queued) return;
    showMoment({ head: 'GOAL-LINE STAND', who: side === 'home' ? away.name : home.name, sub: 'Repeat set in the 20', tone: 'stand' });
    holdBanner(BANNER_MS.kick);
  });
  let offFinished: () => void = () => {};

  const setClock = (matchSeconds: number, half: 1 | 2 | 'gp', restoring = false): void => {
    liveClock = true;
    clockMin = (half === 'gp' ? 2 * halfMinutes * 60 + matchSeconds : matchSeconds) / 60;
    if (clockMin > nowMin) {
      nowMin = clockMin;
      if (!restoring && nowMin - drawnAt >= MOMENTUM_STEP_MIN) drawMomentum();
    }
    // Full time keeps the clock and the label it had at the whistle, except while a replay
    // shows an earlier half. (After a Skip the paused sim still reports where it stopped.)
    if (finalClock !== null && !root.classList.contains('nrl-mo-replaying')) {
      clockText.set(finalClock);
      tackle.fullTime();
      halfText.set('FT');
      return;
    }
    // Golden point (N9.4): its own clock from 00:00, and the banner once, as the restart is played (#640).
    if (half === 'gp' && !goldenAnnounced && finalClock === null) {
      goldenAnnounced = true;
      showMoment({ head: 'GOLDEN POINT', who: 'Next score wins', sub: '', tone: 'score' });
      bannerWasTry = false;
      holdBanner(BANNER_MS.try);
    }
    clockText.set(formatClockSeconds(matchSeconds, half === 'gp' ? 60 : 2 * halfMinutes));
    halfText.set(half === 1 ? '1H' : half === 2 ? '2H' : 'GP');
  };

  const handle: MatchOverlayHandle = {
    setVisible(visible) { root.style.visibility = visible ? '' : 'hidden'; },
    destroy(): void {
      offEvent();
      offStand();
      offFinished();
      if (bannerTimer) clearTimeout(bannerTimer);
      for (const timer of lessonTimers) clearTimeout(timer);
      clearReplayOffer();
      replayTag?.remove();
      document.documentElement.style.removeProperty(BOARD_VAR);
      document.documentElement.style.removeProperty(SCORE_FOOT_VAR);
      if (boardFrame) cancelAnimationFrame(boardFrame);
      boardObserver?.disconnect();
      cardWatch.disconnect();
      window.removeEventListener('resize', scheduleBoard);
      queued = null;
      root.remove();
      document.body?.classList.remove(MATCH_ACTIVE_CLASS, MATCH_FINAL_CLASS);
      if (active === handle) active = null;
    },
    lesson(line): void {
      const row = el('div', { text: line, attrs: { 'data-lesson-commentary': '' } });
      lessons.append(row);
      const timer = setTimeout(() => { row.remove(); lessonTimers.delete(timer); }, 4000);
      lessonTimers.add(timer);
    },
    setCalls(made, paid): void {
      calls = { made: { ...made }, paid: { ...paid } };
      if (statsOpen) renderStats();
    },
    caughtUp(): void {
      queued = null;
      burst = 0;
    },
    lineHeld(defence, sets): void {
      if (finalClock !== null || queued || (!banner.hidden && banner.dataset.tone !== 'stand')) return;
      showMoment({ head: 'LINE HELD', who: defence === 'home' ? home.name : away.name, sub: `${sets} sets. No try.`, tone: 'stand' });
      holdBanner(BANNER_MS.kick);
    },
    setTackle(count, side, scrum = false, stakes = '', shot): void {
      const wasHidden = tackleEl.hidden;
      tackle.show(finalClock === null ? count : null, side ? ballWords(side, scrum, shot) : null);
      const next = tackleEl.hidden ? '' : stakes;
      if (next !== reminder) {
        reminder = next;
        showReminder();
      }
      // The chip came or went: what hangs under it moves with it.
      if (tackleEl.hidden !== wasHidden) scheduleBoard();
    },
    setClock,
    restore(batches, clock, restoredCalls): void {
      liveClock = true;
      for (const batch of batches) for (const ev of batch.events) tallyEvent(ev, batch.minute);
      calls = { made: { ...restoredCalls.made }, paid: { ...restoredCalls.paid } };
      const half = clock.half === 1 ? 1 : clock.half === 2 ? 2 : 'gp';
      if (half === 'gp') goldenAnnounced = true;
      setClock(half === 'gp' ? clock.seconds : (clock.half - 1) * halfMinutes * 60 + clock.seconds, half, true);
      render();
      drawMomentum();
    },
    offerReplay(onTap, call): void {
      clearReplayOffer();
      // Still offered after the siren: at ×8 the last try's eight seconds often include full time.
      // A small chip under the banner (#348 M5), not a big button over play.
      const label = call?.label ?? 'Replay try';
      replayBtn = button('', () => {
        clearReplayOffer();
        onTap();
      }, { class: 'nrl-mo-replay' });
      const count = el('span', { class: 'nrl-mo-replay-count', attrs: { 'aria-hidden': 'true' } });
      replayCount = new HeldText(count);
      const caption = el('span', { class: 'nrl-mo-replay-caption', text: label });
      if (call?.line) caption.append(el('span', { class: 'nrl-mo-replay-line', text: call.line }));
      replayBtn.append(caption, count);
      replayBtn.setAttribute('aria-label', call?.line ? `${label}. ${call.line}` : label);
      root.append(replayBtn);
      replayOffer = newReplayOffer();
      replayAt = performance.now();
      tickReplay();
      replayTimer = setInterval(tickReplay, 250);
    },
    setPlayOn(onTap): void {
      if (!onTap) {
        playOnBtn?.remove();
        playOnBtn = null;
        return;
      }
      if (playOnBtn) return;
      playOnBtn = button('Play on ▸', onTap, { class: 'nrl-mo-playon' });
      playOnBtn.setAttribute('aria-label', 'Play on past the celebration');
      root.append(playOnBtn);
    },
    noteReplayBlock(ms: number): void {
      root.setAttribute('data-replay-block', String(Math.max(0, Math.round(ms))));
    },
    setReplaying(on: boolean): void {
      root.classList.toggle('nrl-mo-replaying', on);
      replayTag?.remove();
      replayTag = null;
      statsNote.hidden = !on;
      if (on) {
        // The banner may still show a later event. Hide it while the score bug is rewound, and bring it back if its time has not run out.
        banner.hidden = true;
        replayTag = el('div', { class: 'nrl-mo-replay-tag', text: 'REPLAY', attrs: { role: 'status' } });
        root.append(replayTag);
        return;
      }
      if (bannerTimer) banner.hidden = false;
    },
    setScore(h: number, a: number): void {
      showScore(h, a);
    },
    showLiveScore(): void {
      showScore(state.homeScore, state.awayScore);
    },
    slot(name) {
      return slots[name];
    },
    flashCalled(label: string, from?: 'ptb' | 'scrum'): void {
      if (!banner.hidden && (bannerWasTry || banner.dataset.tone === 'bin')) return;
      showMoment(calledBanner(label, from));
      holdBanner(1100);
    },
    setTrayOpen(on: boolean): void {
      root.classList.toggle('nrl-mo-tray-open', on);
      scheduleBoard();
      // The Replay chip steps out from over the tray at once, and back when it shuts (#348).
      tickReplay();
    },
    possession(): [number, number] {
      return possessionPct(state);
    },
  };
  // Full time: freeze on the final score; the full-time card (matchReport.ts) takes over.
  // The dock stays hidden until MatchScene destroys the overlay on Back to Club.
  offFinished = bus.on('match:finished', () => {
    offEvent();
    // Skip emits the remaining events in one go. A natural finish keeps the last score's banner.
    queued = null;
    if (burst > 1) {
      if (bannerTimer) clearTimeout(bannerTimer);
      hideBanner();
    }
    tackle.fullTime();
    halfText.set('FT');
    finalClock = clockEl.textContent ?? '';
    root.classList.add('nrl-mo-final');
    document.body?.classList.add(MATCH_FINAL_CLASS);
  });

  active = handle;
  render();
  drawMomentum();
  return handle;
}

/** Tear down the current overlay if one is mounted (safe no-op otherwise). */
export function unmountMatchOverlay(): void {
  if (active) active.destroy();
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The sparkline's drawing box; CSS stretches it to the score bug's width and 8px tall. */
const MOMENTUM_BOX = { width: 100, height: 12 };

/**
 * The momentum line under the score bug (#366): home's share filled above the middle in its colour, away's below in its;
 * the leaning side's tag at its newest end (#371), so who has it reads without the colours.
 */
function momentumLine(worn: { home: string; away: string }, tags: readonly [string, string]): { row: HTMLElement; draw: (samples: Parameters<typeof momentumShapes>[0], label: string) => void } {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'nrl-mo-momentum');
  svg.setAttribute('viewBox', `0 0 ${MOMENTUM_BOX.width} ${MOMENTUM_BOX.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  const shape = (fill: string): SVGPolygonElement => {
    const p = document.createElementNS(SVG_NS, 'polygon');
    p.setAttribute('fill', fill);
    p.setAttribute('class', 'nrl-mo-momentum-fill');
    return p;
  };
  const homeShape = shape(worn.home);
  const awayShape = shape(worn.away);
  const axis = document.createElementNS(SVG_NS, 'line');
  axis.setAttribute('class', 'nrl-mo-momentum-axis');
  axis.setAttribute('x1', '0');
  axis.setAttribute('x2', String(MOMENTUM_BOX.width));
  axis.setAttribute('y1', String(MOMENTUM_BOX.height / 2));
  axis.setAttribute('y2', String(MOMENTUM_BOX.height / 2));
  svg.append(homeShape, awayShape, axis);
  const tag = el('span', { class: 'nrl-mo-momentum-tag', attrs: { 'aria-hidden': 'true' } });
  return {
    row: el('span', { class: 'nrl-mo-momentum-row' }, svg, tag),
    draw(samples, label): void {
      const sh = momentumShapes(samples, MOMENTUM_BOX.width, MOMENTUM_BOX.height);
      homeShape.setAttribute('points', sh.home);
      awayShape.setAttribute('points', sh.away);
      const leader = momentumLeader(samples);
      const text = leader === 'home' ? tags[0] : leader === 'away' ? tags[1] : '';
      if (tag.textContent !== text) tag.textContent = text;
      if (svg.getAttribute('aria-label') !== label) svg.setAttribute('aria-label', label);
    },
  };
}

function weatherWord(w: WeatherKind): string {
  return w === 'rain' ? 'Rain' : w === 'wind' ? 'Wind' : 'Clear';
}

const OVERLAY_STYLE_ID = 'nrl-match-overlay-styles';
/** The score bug's foot (px from the top), on <html>, for what hangs under it: the banner, the replay chip, the stats, the toasts. */
const BOARD_VAR = '--nrl-mo-board';
/** The score bar's own foot, for the ball chip under it (BOARD_VAR is the chip's foot while it shows). */
const SCORE_FOOT_VAR = '--nrl-mo-score-foot';
/** Body class set while a match overlay is mounted (see header). */
export const MATCH_ACTIVE_CLASS = 'nrl-match-active';
/** Body class added at full-time (alongside MATCH_ACTIVE_CLASS) until exit. */
export const MATCH_FINAL_CLASS = 'nrl-match-final';

/** Inject the match stylesheet once (the report and the full-time card share its stat rows). */
export function injectOverlayStyles(): void {
  if (typeof document === 'undefined') return;
  ensureStyles(); // the shared kit holds the motion tokens and nrl-sheet-up the cards here rise on (#597)
  if (document.getElementById(OVERLAY_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = OVERLAY_STYLE_ID;
  style.textContent = OVERLAY_CSS;
  document.head.appendChild(style);
}

// Broadcast Quiet 3m–3r (docs/specs/ui-broadcast-quiet.md): navy chips over the
// pitch, inset 16 from the edges; Barlow for labels, Plex Mono for every number.
export const OVERLAY_CSS = `
.nrl-match-overlay { font-family: var(--nrl-f-body); color: var(--nrl-text); }
/* Nothing over the field is text to copy: a long press (to hold Skip, say) must not raise iOS's selection handles or callout. */
.nrl-match-overlay { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
/* Match mode (live AND full time, until Back to Club): the dock steps aside. */
body.nrl-match-active .nrl-dock-wrap { display: none; }
.nrl-mo-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Score bar (SuperCOOKED 40): top left on ink, aligned with the bottom bar. The clock and half sit between the scores. */
.nrl-mo-scoreboard {
  position: fixed; top: calc(12px + var(--nrl-safe-t)); left: calc(12px + var(--nrl-safe-l)); z-index: 15;
  width: max-content; max-width: calc(100vw - 24px - var(--nrl-safe-l) - var(--nrl-safe-r));
  pointer-events: auto; cursor: pointer; display: flex; flex-direction: column; margin: 0; padding: 0; border: 0;
  border-radius: 12px; overflow: hidden; background: var(--nrl-ink); color: var(--nrl-text); box-shadow: inset 0 0 0 1px var(--nrl-line), 0 4px 14px rgba(0, 0, 0, 0.35);
  font: inherit; text-align: left;
}
.nrl-mo-scoreboard:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-mo-scoreboard[aria-expanded="true"]::after { content: ''; position: absolute; inset: 0; border-radius: 12px; box-shadow: inset 0 0 0 2px var(--nrl-accent); pointer-events: none; }
/* The ball chip (40): under the score bar, a dot and whose ball, then the tackle; on the last tackle it goes orange.
   One width, room for the longest it says ("Their ball · last tackle · 5/5"), so a new count never moves it. */
.nrl-mo-tackle {
  position: fixed; top: calc(var(--nrl-mo-score-foot, 66px) + 6px); left: calc(12px + var(--nrl-safe-l)); z-index: 15;
  width: 18.5em; max-width: calc(100vw - 24px - var(--nrl-safe-l) - var(--nrl-safe-r));
  display: flex; align-items: center; gap: 8px; height: 24px; padding: 0 12px; box-sizing: border-box; border-radius: 12px; pointer-events: none;
  background: rgba(5, 7, 13, 0.85); color: var(--nrl-text); font: 700 0.75rem var(--nrl-f-label); letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap;
}
/* A separate sibling keeps the tackle count still as the stakes change. */
.nrl-mo-stakes {
  position: fixed; top: calc(var(--nrl-mo-score-foot, 66px) + 6px); left: calc(16px + var(--nrl-safe-l) + 18.5em); z-index: 15;
  display: flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 12px; pointer-events: none;
  background: var(--nrl-ink); color: var(--nrl-accent); font: 700 0.75rem var(--nrl-f-label); letter-spacing: 0.06em; text-transform: uppercase;
}
.nrl-mo-stakes:empty, .nrl-mo-tackle[hidden] + .nrl-mo-stakes, .nrl-mo-tray-open .nrl-mo-stakes, .nrl-mo-final .nrl-mo-stakes { display: none; }
.nrl-mo-tackle::before { content: ''; flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: var(--nrl-accent); }
.nrl-mo-tackle-theirs::before { background: var(--nrl-pos); }
.nrl-mo-tackle[hidden], .nrl-mo-tray-open .nrl-mo-tackle { display: none; }
@media (orientation: portrait) { .nrl-mo-tackle, .nrl-mo-stakes { display: none; } }
.nrl-mo-tackle-last { background: var(--nrl-accent); color: var(--nrl-on-accent); }
.nrl-mo-tackle-last::before { background: var(--nrl-on-accent); }
.nrl-mo-bug { display: flex; height: 48px; }
/* A phone on its side (390 tall or less): the bar and the chip close up, so a full tray fits under them unscrolled (#396). */
@media (max-height: 400px) {
  .nrl-mo-bug { height: 44px; }
  .nrl-mo-tackle, .nrl-mo-stakes { top: calc(var(--nrl-mo-score-foot, 62px) + 4px); height: 22px; }
}
.nrl-mo-team { display: flex; align-items: stretch; }
.nrl-mo-stripe { flex: 0 0 6px; width: 6px; }
.nrl-mo-code { display: flex; align-items: center; padding: 0 10px 0 12px; font-family: var(--nrl-f-label); font-size: 1.125rem; font-weight: 700; letter-spacing: 0.06em; white-space: nowrap; }
.nrl-mo-team[data-side="away"] .nrl-mo-code { padding: 0 12px 0 10px; }
.nrl-mo-pts {
  display: flex; align-items: center; justify-content: center; min-width: 44px; padding: 0 12px; box-sizing: border-box;
  background: var(--nrl-panel); font-family: var(--nrl-f-display); font-size: 1.625rem; font-variant-numeric: tabular-nums;
}
.nrl-mo-clockbox { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 0 12px; color: var(--nrl-text); }
.nrl-mo-clock { font-family: var(--nrl-f-num); font-size: 0.9375rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.nrl-mo-half { font-family: var(--nrl-f-num); font-size: 0.5625rem; letter-spacing: 0.14em; color: var(--nrl-muted); }
@media (max-width: 720px) {
  .nrl-mo-code, .nrl-mo-team[data-side="away"] .nrl-mo-code, .nrl-mo-pts, .nrl-mo-clockbox { padding-inline: 6px; }
}
/* The momentum line (#366), the team-colour split under the bug: home above the middle, away below. */
.nrl-mo-momentum-row { display: flex; align-items: center; background: var(--nrl-panel); }
.nrl-mo-momentum { display: block; flex: 1 1 auto; min-width: 0; height: 8px; }
/* The leaning side's tag at the line's newest end (#371); the same height when even, so the bug never jumps. */
.nrl-mo-momentum-tag { flex: 0 0 auto; min-width: 2.4em; height: 1.2em; padding: 0 4px; font-family: var(--nrl-f-label); font-size: 0.625rem; font-weight: 700; line-height: 1.2; letter-spacing: 0.04em; text-align: right; color: var(--nrl-text-2); }
.nrl-mo-occasion { flex: 0 0 auto; padding: 0 6px; height: 1.2em; font-family: var(--nrl-f-label); font-size: 0.625rem; font-weight: 700; line-height: 1.2; letter-spacing: 0.08em; background: var(--nrl-accent); color: var(--nrl-on-accent); }
.nrl-mo-momentum-fill { stroke: none; }
.nrl-mo-momentum-axis { stroke: rgba(255, 255, 255, 0.25); stroke-width: 1px; vector-effect: non-scaling-stroke; }
/* What a call did (#366): a tag over COACH for two seconds; it never takes a tap or moves the row. */
.nrl-mo-call-result {
  position: fixed; left: calc(16px + var(--nrl-safe-l)); bottom: calc(80px + var(--nrl-safe-b)); z-index: 20; pointer-events: none;
  max-width: calc(100vw - 32px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  padding: 8px 12px; border-radius: 10px; background: var(--nrl-navy); box-shadow: var(--nrl-shadow-chip);
  font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--nrl-text-2);
  animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-mo-call-result[data-paid] { color: var(--nrl-pos); }
.nrl-mo-tray-open ~ .nrl-mo-call-result, .nrl-mo-call-result[hidden] { display: none; }
/* Key moments (#366): the speed a break, a try or the last minutes hold the match at pulses in the pill; the chosen one stays yellow. */
.nrl-mo-controls .nrl-btn.nrl-mo-speed[data-slow] { box-shadow: inset 0 0 0 2px var(--nrl-accent); animation: nrl-mo-slow 0.9s ease-in-out infinite alternate; }
@keyframes nrl-mo-slow { from { color: var(--nrl-text); } to { color: var(--nrl-accent); } }
/* The pulse never ends, so reduced motion stops it; the entrances keep their fade and lose their travel (dom.ts, #597). */
@media (prefers-reduced-motion: reduce) { .nrl-mo-controls .nrl-btn.nrl-mo-speed[data-slow] { animation: none; } }
/* The stats, opened from the score bug: the report's stat column (3t). Asked for, so over the banner.
   dvh follows Safari's toolbars, so the last rows stay above the bottom bar (#609). */
.nrl-mo-statsheet {
  position: fixed; top: calc(var(--nrl-mo-board, 60px) + 6px); left: 0; right: 0; margin: 0 auto; z-index: 19;
  width: min(340px, calc(100vw - 32px)); max-height: calc(100vh - var(--nrl-mo-board, 60px) - 94px);
  max-height: calc(100dvh - var(--nrl-mo-board, 60px) - 94px); overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box;
  padding: 8px 12px 10px; border-radius: 14px; background: var(--nrl-ink); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray); pointer-events: auto;
}
.nrl-mo-statsheet[hidden] { display: none; }
.nrl-mo-stat-foot, .nrl-mo-stat-note { margin-top: 6px; font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-mo-stat-note { color: var(--nrl-accent); }
.nrl-mo-stat-note[hidden] { display: none; }
.nrl-mo-stattable { display: flex; flex-direction: column; }
.nrl-mo-stathead, .nrl-mo-statrow { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; gap: 8px; }
.nrl-mo-stathead { height: 22px; font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-mo-stathead > :nth-child(2) { text-align: center; }
.nrl-mo-stathead > :last-child, .nrl-mo-stat-a { text-align: right; }
.nrl-mo-statrow { height: 34px; border-top: 1px solid var(--nrl-button); font-family: var(--nrl-f-num); font-size: 0.8125rem; font-variant-numeric: tabular-nums; }
.nrl-mo-stat-h { font-weight: 600; }
.nrl-mo-stat-mid { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nrl-mo-stat-label { font-family: var(--nrl-f-body); font-size: 0.75rem; color: var(--nrl-text-2); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-mo-stat-bar { display: flex; height: 4px; border-radius: 2px; overflow: hidden; background: var(--nrl-line); }
.nrl-mo-stat-bar > i { display: block; height: 100%; }
.nrl-mo-stat-bar > i:last-child { flex: 1 1 auto; }
/* Coach anchors the left. Plan and playback sit at the right, with the pitch visible between them. */
.nrl-mo-bar {
  position: fixed; left: calc(12px + var(--nrl-safe-l)); right: calc(12px + var(--nrl-safe-r)); bottom: calc(12px + var(--nrl-safe-b)); z-index: 20;
  display: flex; align-items: center; gap: 8px; pointer-events: none;
}
.nrl-mo-slot { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }
.nrl-mo-slot:empty { display: none; }
.nrl-mo-playback { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.nrl-mo-slot-speed {
  height: 60px; padding: 0 8px; border-radius: 16px;
  background: rgba(5, 7, 13, 0.95); box-shadow: inset 0 0 0 1px var(--nrl-line);
}
.nrl-mo-coach {
  pointer-events: auto; height: 46px; display: flex; align-items: center; margin: 0; border: 0; border-radius: 10px;
  background: var(--nrl-accent); color: var(--nrl-on-accent); cursor: pointer;
  font-family: var(--nrl-f-label); font-weight: 700; letter-spacing: 0.06em; white-space: nowrap;
}
.nrl-mo-coach:focus-visible { outline: 2px solid var(--nrl-text); outline-offset: 2px; }
/* COACH (MatchScene, 40): orange, its badge in navy says how many calls are on, or why none ("THEIR BALL"). The badge
   has room for its longest label ("TAKE THE TWO") so COACH keeps a steady width (#608). */
.nrl-mo-coach { gap: 10px; padding: 0 7px 0 16px; font-size: 1.125rem; }
.nrl-mo-coach-label { position: relative; }
.nrl-mo-coach-badge {
  box-sizing: border-box; width: 6.8em; height: 32px; padding: 0 6px; border-radius: 8px; font-size: 0.8125rem; line-height: 32px; letter-spacing: 0.02em; text-align: center; text-transform: uppercase;
  overflow: hidden; text-overflow: ellipsis;
  background: var(--nrl-navy); color: var(--nrl-muted);
}
.nrl-mo-coach-badge[data-state="on"] { color: var(--nrl-accent); }
.nrl-mo-coach-badge[data-state="made"] { color: var(--nrl-text); }
/* A moment a held call suits (#639): the badge swells once. */
.nrl-mo-coach-badge[data-pulse] { animation: nrl-mo-coach-pulse var(--nrl-dur-sheet) var(--nrl-ease-out) 3; }
/* A ring that spreads and fades, three beats on the motion tokens (#597): nothing moves or scales, so reduced motion keeps it. */
@keyframes nrl-mo-coach-pulse { from { box-shadow: 0 0 0 0 var(--nrl-accent); } to { box-shadow: 0 0 0 8px transparent; } }
/* Calls and plays together ("2 calls · 1 play", #326): two short lines, so they fit the badge's one width (#608). */
.nrl-mo-coach-badge[data-parts] { display: flex; flex-direction: column; justify-content: center; align-items: center; line-height: 1.1; }
.nrl-mo-coach-badge[data-parts] > span { font-size: 0.8em; }
.nrl-mo-coach-badge[data-parts] .nrl-mo-badge-sep { display: none; }
/* Open (41): the ring, and ▾ after COACH. The badge keeps its room unseen and ▾ sits in it, on the same
   padding, so the button is the width it was shut (#608). */
.nrl-mo-coach[aria-expanded="true"] { box-shadow: inset 0 0 0 2px var(--nrl-on-accent), 0 0 0 2px var(--nrl-accent); }
.nrl-mo-coach[aria-expanded="true"] .nrl-mo-coach-badge { visibility: hidden; }
.nrl-mo-coach[aria-expanded="true"] .nrl-mo-coach-label::after { content: '▾'; position: absolute; left: 100%; margin-left: 0.3em; }
/* The coach tray (41): only the calls on now; the match is paused. #396: at most five rows
   (six buttons), as tiles two a line (three on a short wide phone), so it never scrolls. Open, it says
   whose ball and the tackle in its own head, and the ball chip steps aside (41 has none), so the tray
   has the room down to the score bar. */
.nrl-mo-tray {
  position: fixed; left: calc(12px + var(--nrl-safe-l)); bottom: calc(80px + var(--nrl-safe-b)); z-index: 21;
  width: min(440px, calc(100vw - 24px)); max-height: calc(100vh - 88px - var(--nrl-mo-score-foot, 60px));
  max-height: calc(100dvh - 88px - var(--nrl-mo-score-foot, 60px)); overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 6px; padding: 8px 12px; border-radius: 16px; background: var(--nrl-ink);
  box-shadow: inset 0 0 0 1px var(--nrl-line), 0 6px 20px rgba(0, 0, 0, 0.45);
  pointer-events: auto; animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-mo-tray[hidden] { display: none; }
@media (max-height: 400px) { .nrl-mo-tray { padding: 6px 12px; } }
/* Its rows changed while it was open (#608): they dip and come back, so the change reads before a tap lands. */
.nrl-mo-tray[data-changed] .nrl-mo-tray-list, .nrl-mo-tray[data-changed] .nrl-mo-tray-plays { animation: nrl-mo-tray-changed var(--nrl-dur-fast) var(--nrl-ease-out); }
@keyframes nrl-mo-tray-changed { from { opacity: 0.6; } }
.nrl-mo-tray-list {
  --nrl-tray-columns: 2;
  --nrl-tray-row: 44px;
  display: grid; grid-template-columns: repeat(var(--nrl-tray-columns), minmax(0, 1fr)); grid-auto-flow: row dense; gap: 6px;
}
.nrl-mo-tray-list[data-anchored] .nrl-btn.nrl-mo-tray-call { height: 100%; }
/* A special's tile (specials.md): the player's face beside his surname and the move; greyed with its reason when it can't go. */
.nrl-btn.nrl-mo-tray-call.nrl-mo-tray-special { flex-direction: row; align-items: center; justify-content: flex-start; gap: 8px; padding: 0 10px 0 6px; box-shadow: inset 0 0 0 2px var(--nrl-accent); }
.nrl-btn.nrl-mo-tray-call.nrl-mo-tray-special:disabled { box-shadow: inset 0 0 0 1px #2c3757; }
.nrl-btn.nrl-mo-tray-call.nrl-mo-tray-special[data-pending] { box-shadow: inset 0 0 0 2px var(--nrl-pos); }
.nrl-mo-tray-face { flex: 0 0 auto; width: 30px; height: 32px; image-rendering: pixelated; border-radius: 6px; background: var(--nrl-ink); }
.nrl-mo-tray-special-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
/* A pair (#396: Shift ◀ ▶, Take the two / Tap and go) is one row: two tiles that stay together. */
.nrl-mo-tray-pair { grid-column: span 2; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.nrl-mo-tray-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nrl-mo-tray-who { display: flex; align-items: center; gap: 0; font-family: var(--nrl-f-label); line-height: 1.2; font-size: 0.875rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap; }
.nrl-mo-tray-who::before { content: ''; flex: 0 0 auto; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%; background: var(--nrl-accent); }
.nrl-mo-tray-who[data-theirs]::before { background: var(--nrl-pos); }
.nrl-mo-tray-title { color: var(--nrl-text); }
.nrl-mo-tray-tackle { color: var(--nrl-text); }
.nrl-mo-tray-note { min-width: 0; font-size: 0.75rem; color: var(--nrl-muted); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-btn.nrl-mo-tray-call {
  position: relative; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; height: 44px; padding: 0 12px;
  border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px #2c3757; text-transform: none; letter-spacing: 0; text-align: left; overflow: hidden;
}
.nrl-mo-tray-call b { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-family: var(--nrl-f-label); font-size: 1rem; font-weight: 700; line-height: 1.1; letter-spacing: 0.04em; text-transform: uppercase; }
.nrl-mo-tray-call span {
  max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-family: var(--nrl-f-body); font-size: 0.75rem; font-weight: 400; line-height: 1.2; color: var(--nrl-text-2);
}
/* The call just made (#608): the badge's "on" colours, at once, for the moment before the tray shuts. */
.nrl-btn.nrl-mo-tray-call[data-called], .nrl-btn.nrl-mo-tray-call[data-called]:hover, .nrl-btn.nrl-mo-tray-call[data-called]:active { background: var(--nrl-accent); color: var(--nrl-on-accent); transition-property: transform; }
.nrl-mo-tray-call[data-called] span { color: var(--nrl-on-accent); }
/* A locked call (the Coach's Office hasn't unlocked it): greyed, outlined rather than filled, its level as a
   small tag. aria-disabled, not disabled, so a tap can say what unlocks it; it never makes the call. */
.nrl-btn.nrl-mo-tray-call.nrl-mo-tray-locked, .nrl-btn.nrl-mo-tray-call.nrl-mo-tray-locked:hover, .nrl-btn.nrl-mo-tray-call.nrl-mo-tray-locked:active { background: transparent; box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-muted); cursor: default; }
.nrl-mo-tray-locked span { color: var(--nrl-muted); font-family: var(--nrl-f-label); line-height: 1.2; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; font-size: 0.6875rem; }
/* #432: at Large and Larger the tray grows wider, so each caption still fits on one
   line inside the 44px tile (Normal is untouched). A short phone is already three
   a line across the screen, so there the caption draws a little smaller — still
   bigger than Normal — and may use a second line rather than end in an ellipsis.
   The footer keeps its one line on a short phone (#396). On a 375-tall phone at
   Large and Larger it keeps every line: three columns free a row so it need not shrink. */
.nrl-mo-tray-none { grid-column: 1 / -1; padding: 6px 0; font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-mo-tray-foot { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 0.75rem; line-height: 1.3; color: var(--nrl-muted); }
.nrl-mo-tray-foot:empty { display: none; }
/* Set plays (#326): a section above the anchored calls, only while his side has the ball and only for a
   club that took plays in (otherwise it is not in the tray at all). At most PLAYS.takeMax (3)
   tiles, three a line at every size, so it is one line of 44px tiles under a small label. */
.nrl-mo-tray-plays { display: flex; flex-direction: column; gap: 2px; }
.nrl-mo-tray-plays[hidden] { display: none; }
.nrl-mo-tray-plays-label { font-family: var(--nrl-f-num); font-size: 0.5625rem; font-weight: 700; line-height: 1.2; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-mo-tray-plays-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.nrl-mo-scrum-choices { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; }
.nrl-btn.nrl-mo-scrum-delegate { min-height: 44px; padding: 2px 8px; font: 700 0.875rem/1.1 var(--nrl-f-label); white-space: normal; }
/* A set play (41): an orange edge, so it reads as the playbook's, in line with the calls. */
.nrl-btn.nrl-mo-tray-call.nrl-mo-tray-play { padding: 0 8px; box-shadow: inset 0 0 0 1px var(--nrl-accent); }
/* The finger is down (#825): the play's orange, the same frame, before the click lands. Text stays in rem. */
.nrl-btn.nrl-mo-tray-play[data-pressed]:not(:disabled),
.nrl-btn.nrl-mo-tray-play[data-pressed]:not(:disabled):hover,
.nrl-btn.nrl-mo-tray-play[data-pressed]:not(:disabled):active { background: var(--nrl-accent); color: var(--nrl-on-accent); }
.nrl-mo-tray-play[data-pressed] span { color: var(--nrl-on-accent); }
/* A tall screen (a tablet) has room for the mockup's 64px tiles; a phone on its side keeps 44 so the tray never scrolls (#396). */
@media (min-height: 560px) {
  html:not([data-text-size]) .nrl-btn.nrl-mo-tray-call { height: 64px; }
  html:not([data-text-size]) .nrl-mo-tray-list { --nrl-tray-row: 64px; }
}
/* With plays the call-availability note keeps to one line, so the tray fits a short phone unscrolled. */
.nrl-mo-tray:has(.nrl-mo-tray-plays:not([hidden])) > .nrl-mo-tray-foot { flex-shrink: 0; -webkit-line-clamp: 1; }
/* A short wide phone (956×330): three tiles a line in a wider tray, so six fit in two. */
@media (max-height: 360px) and (min-width: 760px) {
  .nrl-mo-tray { width: min(540px, calc(100vw - 32px)); }
  .nrl-mo-tray-list { --nrl-tray-columns: 3; }
}
/* A short narrow phone (568×320, 640×360) fits the full tray into two rows of three (#403). */
@media (max-height: 360px) and (max-width: 759px) {
  .nrl-mo-tray { width: min(540px, calc(100vw - 32px - var(--nrl-safe-l) - var(--nrl-safe-r))); }
  .nrl-mo-tray-list { --nrl-tray-columns: 3; }
}
/* Any short phone (#403 review): a little less padding, and the footer one line that never shrinks
   away (its "+2 more" comes first), so at Larger text a full tray keeps its footer as well. */
@media (max-height: 360px) {
  .nrl-mo-tray { gap: 4px; padding: 6px 12px; }
  .nrl-mo-tray:has(.nrl-mo-tray-plays:not([hidden])) { gap: 2px; }
  .nrl-mo-tray-foot { flex-shrink: 0; -webkit-line-clamp: 1; }
  html[data-text-size] .nrl-btn.nrl-mo-tray-call { height: auto; min-height: 44px; padding: 2px 8px; }
  html[data-text-size] .nrl-mo-tray-call span { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  html[data-text-size="larger"] .nrl-mo-tray-call span { font-size: 0.64rem; }
}
@media (min-height: 361px) {
  html[data-text-size] .nrl-mo-tray { width: min(480px, calc(100vw - 32px - var(--nrl-safe-l) - var(--nrl-safe-r))); }
  html[data-text-size] .nrl-mo-tray-foot { -webkit-line-clamp: 4; }
}
/* 667×375 and 844×390 at Large and Larger (#432): two columns of 44px tiles leave the
   footer to shrink under the tray's max height, so a 4-line clamp still ellipsizes
   inside one leftover line. Three columns drop a row. The footer then keeps every
   line (it does not shrink), the captions still fit one line in the wider tray, and
   a full tray does not scroll. Shorter
   phones (568×320, 956×330) stay on the one-line footer. */
@media (min-height: 361px) and (max-height: 400px) {
  html[data-text-size] .nrl-mo-tray {
    width: min(640px, calc(100vw - 32px - var(--nrl-safe-l) - var(--nrl-safe-r)));
    gap: 4px;
    padding: 6px 10px;
  }
  html[data-text-size] .nrl-mo-tray-list { --nrl-tray-columns: 3; }
  html[data-text-size] .nrl-mo-tray-foot {
    flex-shrink: 0;
    display: block;
    overflow: visible;
    -webkit-line-clamp: unset;
  }
}
/* A narrow window (a phone upright, where a fine pointer still shows the match): two
   columns are too slim for the longest caption, at Normal as well as Large. The caption
   wraps to a second line and the tile grows; a wide phone is unchanged. */
@media (max-width: 520px) {
  .nrl-mo-tray-list { --nrl-tray-row: max(44px, calc(2.9rem + 8px)); }
  .nrl-btn.nrl-mo-tray-call { height: auto; min-height: 44px; padding: 3px 8px; }
  .nrl-mo-tray-call span { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
}
/* Pause / speed / skip (MatchScene, 40): at the bar's right end. Speed is one button that shows the speed
   playing and moves it on a tap; every button a 44×44 target (#389). */
.nrl-mo-controls {
  pointer-events: auto; height: 46px; display: flex; align-items: center; gap: 2px; padding: 0; box-sizing: border-box;
}
.nrl-mo-controls .nrl-btn {
  width: 44px; min-width: 44px; height: 44px; min-height: 44px; padding: 0 10px; border-radius: 10px; background: transparent;
  color: var(--nrl-text-2); font-family: var(--nrl-f-num); font-size: 0.875rem; font-weight: 700; letter-spacing: 0; text-transform: none;
  transition-property: none; /* #604: the fill and its digit change in the same frame */
}
@media (hover: hover) and (pointer: fine) { .nrl-mo-controls .nrl-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.06); } }
.nrl-mo-controls .nrl-btn:active:not(:disabled) { background: rgba(255, 255, 255, 0.06); transition-property: transform; }
.nrl-mo-controls .nrl-btn.nrl-mo-pause { width: 44px; padding: 0; font-size: 0.8125rem; }
.nrl-mo-controls .nrl-btn.nrl-mo-speed, .nrl-mo-controls .nrl-btn.nrl-mo-speed:active:not(:disabled) { width: auto; background: var(--nrl-raised); color: var(--nrl-text); }
.nrl-mo-controls .nrl-btn.nrl-mo-skip { width: auto; padding: 0 10px; color: var(--nrl-text-2); font-family: var(--nrl-f-label); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.nrl-mo-controls .nrl-btn.nrl-mo-skip[data-armed] { color: var(--nrl-accent); }
/* The Plan chip after a try (N11): opens the plan sheet. */
.nrl-btn.nrl-mo-planchip { height: 46px; min-height: 46px; padding: 0 14px; border-radius: 10px; background: var(--nrl-raised); color: var(--nrl-accent); font-size: 1.0625rem; }
.nrl-mo-planchip[hidden] { display: none; }
/* Reduce the control padding on narrow phones. */
@media (max-width: 720px) {
  .nrl-mo-bar, .nrl-mo-playback { gap: 6px; }
  .nrl-mo-slot-speed { padding: 0 6px; }
  .nrl-mo-coach { padding: 0 6px 0 12px; gap: 8px; }
  .nrl-mo-controls .nrl-btn.nrl-mo-skip { padding: 0 6px; }
}
/* Large and Larger text (#371) on a narrow phone: tighter still, and at Larger a smaller coach badge (the controls keep 44, #389). */
@media (max-width: 720px) {
  html[data-text-size] .nrl-mo-bar, html[data-text-size] .nrl-mo-playback { gap: 4px; }
  html[data-text-size] .nrl-mo-coach { padding: 0 4px 0 10px; gap: 6px; }
  html[data-text-size] .nrl-btn.nrl-mo-planchip { padding: 0 10px; }
  html[data-text-size="larger"] .nrl-mo-coach-badge { font-size: 0.75rem; }
}
/* Key-moment banner (3n): under the score bug, about three seconds; never blocks taps. */
.nrl-mo-banner {
  position: fixed; top: calc(var(--nrl-mo-board, 60px) + 12px); left: 0; right: 0; z-index: 17; width: max-content; margin: 0 auto;
  height: 52px; max-width: calc(100vw - 32px); display: flex; border-radius: 12px; overflow: hidden;
  background: var(--nrl-ink); color: var(--nrl-text); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4); pointer-events: none;
}
.nrl-mo-banner[hidden] { display: none; }
.nrl-mo-lessons {
  position: fixed; top: calc(var(--nrl-mo-board, 60px) + 12px); left: 0; right: 0; margin: 0 auto;
  z-index: 17; pointer-events: none; width: max-content; max-width: min(70vw, 38rem); text-align: center;
}
.nrl-mo-banner:not([hidden]) + .nrl-mo-lessons { top: calc(var(--nrl-mo-board, 60px) + 70px); }
.nrl-mo-lessons > div {
  padding: 6px 12px; border-radius: 10px; margin-bottom: 4px; overflow-wrap: anywhere;
  font: 700 0.875rem/1.25 var(--nrl-f-label); color: var(--nrl-accent); background: var(--nrl-ink);
}
.nrl-mo-banner-head {
  display: flex; align-items: center; padding: 0 16px; background: var(--nrl-accent); color: var(--nrl-on-accent);
  font-family: var(--nrl-f-display); font-size: 1.875rem; letter-spacing: -0.03em; text-transform: uppercase; white-space: nowrap;
}
.nrl-mo-banner-long .nrl-mo-banner-head { font-size: 1.375rem; }
.nrl-mo-banner[data-tone="miss"] .nrl-mo-banner-head { background: var(--nrl-raised); color: var(--nrl-muted); }
.nrl-mo-banner[data-tone="bin"] .nrl-mo-banner-head { background: var(--nrl-neg); }
.nrl-mo-banner-text { display: flex; flex-direction: column; justify-content: center; gap: 1px; min-width: 0; padding: 0 16px 0 12px; }
.nrl-mo-banner-who { font-family: var(--nrl-f-label); font-size: 1.1875rem; font-weight: 700; line-height: 1.2; letter-spacing: 0.02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-mo-banner-sub { font-family: var(--nrl-f-num); font-size: 0.6875rem; color: var(--nrl-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-mo-banner-extra { color: var(--nrl-accent); }
/* A stand happens in open play. Leave the contest in the middle of the pitch visible. */
@media (orientation: landscape) and (min-width: 540px) {
  /* Keep takeoff and grounding in view even on a short landscape phone. */
  .nrl-mo-banner-try {
    top: calc(12px + var(--nrl-safe-t)); left: auto; right: calc(12px + var(--nrl-safe-r));
    max-width: calc(100vw - var(--nrl-mo-score-right, 55vw) - var(--nrl-safe-r) - 20px);
  }
  .nrl-mo-banner[data-tone="stand"] {
    top: calc(12px + var(--nrl-safe-t)); left: auto; right: calc(12px + var(--nrl-safe-r)); height: auto; min-height: 56px; padding: 2px 0;
    max-width: calc(100vw - var(--nrl-mo-score-right, 55vw) - var(--nrl-safe-r) - 20px);
    flex-direction: column; justify-content: center; border-left: 5px solid var(--nrl-accent); box-sizing: border-box;
  }
  .nrl-mo-banner[data-tone="stand"] .nrl-mo-banner-head { padding: 0 10px; font-size: min(0.9375rem, 17px); line-height: 1; background: none; color: var(--nrl-accent); }
  .nrl-mo-banner[data-tone="stand"] .nrl-mo-banner-text { padding: 0 10px; }
  .nrl-mo-banner[data-tone="stand"] .nrl-mo-banner-who { font-size: min(1rem, 18px); line-height: 1.2; }
}
.nrl-mo-banner-in { animation: nrl-mo-in-left var(--nrl-dur-fast) var(--nrl-ease-out) both; }
/* Points: the scoring side's box flashes. Colour only, nothing moves, so it plays under reduced motion too (#597). */
.nrl-mo-scored { animation: nrl-mo-scored 1.2s ease-out; }
@keyframes nrl-mo-scored { 0%, 35% { background: var(--nrl-accent); color: var(--nrl-on-accent); } 100% { background: var(--nrl-panel); } }
/* Sideways by the shared travel (#597); the tray, the cards and the sheets rise on dom.ts's nrl-sheet-up. */
@keyframes nrl-mo-in-left { from { opacity: 0; transform: translateX(calc(var(--nrl-rise) * -1)); } to { opacity: 1; transform: none; } }
/* Replay (N15.5, #348 M5): a small chip under the banner, its seconds left beside it. Never
   centred with a transform: the press's scale (.nrl-btn:active, #604) would replace it. */
.nrl-mo-replay, .nrl-mo-replay-tag {
  position: fixed; left: calc(16px + var(--nrl-safe-l)); top: calc(var(--nrl-mo-board, 60px) + 72px);
  z-index: 26; pointer-events: auto; min-height: 44px;
}
/* Leave the kicker's name clear under the score on a landscape phone. */
@media (orientation: landscape) and (max-height: 450px) {
  .nrl-mo-replay { top: max(calc(var(--nrl-mo-board, 60px) + 72px), 50dvh); }
}
.nrl-btn.nrl-mo-replay { display: inline-flex; align-items: center; gap: 8px; padding: 0 8px 0 14px; border-radius: 12px; background: var(--nrl-ink); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip); }
.nrl-mo-replay-caption { display: flex; flex-direction: column; align-items: flex-start; padding: 5px 0; line-height: 1.05; }
.nrl-mo-replay-line {
  max-width: min(14rem, 36vw); margin-top: 3px; text-align: left; white-space: normal; overflow-wrap: anywhere;
  font: 600 0.875rem/1.25 var(--nrl-f-label); text-transform: none; letter-spacing: normal; color: var(--nrl-text-2);
}
.nrl-mo-replay[hidden] { display: none; }
/* Never over the open coach tray (#348): it waits, hidden, for the tray to shut. */
.nrl-mo-tray-open .nrl-mo-replay { display: none; }
.nrl-mo-replay-count {
  display: inline-grid; place-items: center; min-width: 26px; height: 26px; border-radius: 6px; box-sizing: border-box;
  background: var(--nrl-raised); color: var(--nrl-accent); font-family: var(--nrl-f-num); font-size: 0.8125rem; font-weight: 600;
}
.nrl-mo-replay-tag {
  display: grid; place-items: center; box-sizing: border-box; pointer-events: none; padding: 0 14px; border-radius: 12px;
  background: var(--nrl-accent); color: var(--nrl-on-accent); box-shadow: var(--nrl-shadow-chip);
  font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; letter-spacing: 0.08em;
}
/* Play on (#1568): under the thumb, over the speed pill, while a try is celebrated. */
.nrl-btn.nrl-mo-playon {
  position: fixed; right: calc(12px + var(--nrl-safe-r)); bottom: calc(80px + var(--nrl-safe-b)); z-index: 26; pointer-events: auto;
  min-height: 44px; padding: 0 14px; border-radius: 12px; background: var(--nrl-ink); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
}
/* The full-time card (matchReport.ts) takes over from the match controls. */
.nrl-mo-final .nrl-mo-bar, .nrl-mo-final .nrl-mo-tackle { display: none; }
/* The plan sheet (3r) and the pause sheet: over the dimmed field, above every match control
   and the toasts, under a dialog. The plan sheet waits for its primary (#341). */
.nrl-mo-plan, .nrl-mo-sheet { position: fixed; inset: 0; z-index: 65; display: flex; pointer-events: auto; background: rgba(5, 9, 22, 0.5); }
.nrl-mo-plan { align-items: flex-end; justify-content: center; }
.nrl-mo-restart .nrl-mo-plan-sheet { max-width: 480px; min-height: 0; overflow-y: auto; }
.nrl-mo-restart .nrl-mo-plan-top { align-items: center; }
.nrl-mo-restart .nrl-mo-plan-hint { margin: 0; }
.nrl-mo-restart .nrl-btn { min-height: 44px; }
.nrl-mo-restart-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.nrl-mo-restart-options > .nrl-btn { height: auto; white-space: normal; padding: 6px; }
.nrl-mo-restart-options > .nrl-btn:nth-child(2) { grid-column: 3; }
${PLAN_FIT_CSS}
.nrl-mo-working { font-size: 0.8125rem; flex: 0 0 auto; }
.nrl-mo-plan-sheet {
  width: calc(100% - 24px - var(--nrl-safe-l) - var(--nrl-safe-r)); max-width: 1180px; min-height: min(296px, 100%); max-height: 100%; overflow: hidden; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 10px;
  padding: 12px 20px calc(14px + var(--nrl-safe-b));
  border-radius: 22px 22px 0 0; background: var(--nrl-navy); box-shadow: inset 0 0 0 1px var(--nrl-line), 0 -8px 30px rgba(0, 0, 0, 0.4); animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
/* Leave room for both the calls summary and a long attack name to wrap (#1263). */
@media (max-height: 390px) { .nrl-mo-plan-sheet { gap: 6px; } }
.nrl-mo-plan-grab { flex: 0 0 auto; align-self: center; width: 40px; height: 4px; border-radius: 2px; background: var(--nrl-line); }
/* 42: the read on the left (Archivo head and score, "v Them", the line), the tendency card on the right. */
.nrl-mo-plan-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.nrl-mo-plan-read { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.nrl-mo-plan-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 14px; }
.nrl-mo-plan-head { font-family: var(--nrl-f-display); font-size: 1.625rem; line-height: 1; letter-spacing: -0.02em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-mo-plan-score { font-family: var(--nrl-f-display); font-size: 1.625rem; line-height: 1; letter-spacing: -0.02em; color: var(--nrl-text-2); font-variant-numeric: tabular-nums; }
.nrl-mo-plan-vs { font-size: 0.875rem; color: var(--nrl-muted); }
.nrl-mo-plan-line { font-size: 0.9375rem; line-height: 1.35; color: #e6e9ef; }
.nrl-mo-plan-tend { flex: 0 0 auto; max-width: 45%; display: flex; flex-direction: column; gap: 3px; padding: 8px 12px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-mo-plan-tend-label { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-mo-plan-tend-plan { font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-mo-plan-tend-behind { font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-mo-plan-plays { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-mo-plan-top, .nrl-mo-plan-grab { flex: 0 0 auto; }
/* On a short screen the rows scroll and the foot with the primary stays put (#341). */
.nrl-mo-plan-rows { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: 8px 12px; }
.nrl-mo-plan-label { font-family: var(--nrl-f-num); font-size: 0.75rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-mo-plan .nrl-seg { display: flex; gap: 4px; padding: 4px; overflow: visible; }
.nrl-mo-plan .nrl-seg > .nrl-btn { flex: 1 1 0; min-width: 0; height: 40px; min-height: 40px; padding: 0 6px; font-size: 0.9375rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-mo-plan .nrl-seg > .nrl-btn[aria-pressed="true"] { font-weight: 700; }
@media (pointer: coarse) { .nrl-mo-plan .nrl-seg > .nrl-btn { height: 44px; min-height: 44px; } }
.nrl-mo-plan-foot { flex: 0 0 auto; display: flex; align-items: center; gap: 12px; margin-top: auto; padding-top: 4px; }
.nrl-mo-plan-say { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.nrl-mo-plan-hint { min-width: 0; font-size: 0.8125rem; line-height: 1.4; color: #e6e9ef; }
.nrl-mo-plan-hint-name { font-family: var(--nrl-f-label); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-btn.nrl-mo-plan-go { flex: 0 0 auto; height: 50px; padding: 0 22px; border-radius: 10px; font-size: 1.125rem; }
.nrl-mo-sheet { align-items: center; justify-content: center; }
.nrl-mo-sheet-card {
  position: relative; width: min(340px, calc(100vw - 32px)); max-height: calc(100% - 24px); overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 6px; padding: 16px 18px 18px; border-radius: 18px; background: var(--nrl-navy); box-shadow: var(--nrl-shadow-modal);
  animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-mo-sheet-head { padding-right: 44px; font-family: var(--nrl-f-label); font-size: 1.375rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-btn.nrl-mo-sheet-x { position: absolute; top: 10px; right: 10px; width: 36px; min-width: 36px; height: 36px; min-height: 36px; padding: 0; border-radius: 8px; font-family: var(--nrl-f-body); font-size: 0.9375rem; }
.nrl-mo-sheet-x::after { content: ''; position: absolute; inset: -4px; }
.nrl-mo-sheet-line { font-size: 0.875rem; color: var(--nrl-text-2); }
.nrl-mo-sheet-score { font-family: var(--nrl-f-num); font-weight: 600; color: var(--nrl-text); }
.nrl-mo-sheet-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.nrl-mo-sheet-actions .nrl-btn { width: 100%; height: 48px; font-size: 1.125rem; }
@media (max-height: 430px) {
  .nrl-mo-sheet-card { width: min(460px, calc(100vw - 32px)); }
  .nrl-mo-sheet-actions { display: grid; grid-template-columns: 1fr 1fr; }
  .nrl-mo-sheet-actions .nrl-btn:first-child { grid-column: 1 / -1; }
}
`;
