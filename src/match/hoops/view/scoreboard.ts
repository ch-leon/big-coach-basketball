// src/match/hoops/view/scoreboard.ts — the broadcast scoreboard (spec §10): both sides and
// their scores with a mark on the side that has the ball, the quarter, the game clock and
// the shot clock, each side's fouls this half (lit once its next one gives free throws), and
// under each name a bar for each man on the floor: his legs, with a mark over it in foul trouble.
// The words come from a pure model of the snapshot, so they are tested without a browser;
// the DOM strip sits in the layout's board rectangle. Timeouts (M5) join it later.
import { el, mount } from '../../../ui/dom';
import { periodName } from '../clock';
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsSnapshot } from '../snapshot';
import { clubNickname } from '../words/clubName';
import type { HoopsLayout } from './layout';

/** The two sides' colours, shared by the scoreboard, the feed and the summary. The lab's, unless `colourBoards` has set a club match's. */
export const SIDE_CSS: Readonly<Record<Side, string>> = { home: 'var(--hoops-home, #c62828)', away: 'var(--hoops-away, #1e4fa8)' };
/** Lettering on those. */
export const SIDE_INK: Readonly<Record<Side, string>> = { home: 'var(--hoops-home-ink, #fff)', away: 'var(--hoops-away-ink, #fff)' };

/** Round a mark in a side's colour on the dark cards, so a dark kit's still shows. */
export const SIDE_EDGE = 'rgba(255, 255, 255, 0.55)';

/** A match's colours on everything beside the court (`#rrggbb`, and what is lettered on it), or none for the lab's. */
export function colourBoards(colours: Readonly<Record<Side, { jersey: string; ink: string }>> | null): void {
  const s = document.documentElement.style;
  for (const k of ['home', 'away'] as const) {
    if (!colours) for (const v of [`--hoops-${k}`, `--hoops-${k}-ink`]) s.removeProperty(v);
    else {
      s.setProperty(`--hoops-${k}`, colours[k].jersey);
      s.setProperty(`--hoops-${k}-ink`, colours[k].ink);
    }
  }
}
/** The shot clock turns red with this many seconds or fewer on it. */
const URGENT_S = 3;
/** The last seconds of a quarter show tenths. */
const TENTHS_S = 10;

/** The board's own sizes, CSS px. Upright, a side's name has a line to itself over its fouls and score; on its side the three share one. */
const SIZE = {
  portrait: { pad: 5, clock: 60, shot: 34, name: 13, beside: 0 },
  landscape: { pad: 7, clock: 112, shot: 34, name: 13, beside: 70 },
} as const;
/** Round the whole strip, between its boxes, each box's border, the mark for the ball, and the widest a side's box gets. */
const EDGE = 8;
const GAP = 3;
const BORDER = 2;
const BALL = 12;
const WIDEST = 240;
/** On a board narrower than this a name is lettered a size smaller. */
const NARROW = 380;

/** The room a side's name has, and the size it is lettered in, CSS px. */
export function nameRoom(l: HoopsLayout): { w: number; px: number } {
  const z = SIZE[l.orientation];
  const side = Math.min(WIDEST, (l.board.w - 2 * EDGE - 3 * GAP - z.clock - z.shot) / 2);
  return { w: side - 2 * (z.pad + BORDER) - z.beside - BALL, px: l.board.w < NARROW ? z.name - 1 : z.name };
}

/** The most letters of a name the board shows whole. */
export const BOARD_NAME = 14;

/** What to call two sides where there is no room for all of it: `Kingaroy Peanuts` is `Peanuts`, unless the other side are Peanuts too. */
export function boardNames(teams: Readonly<Record<Side, string>>): Record<Side, string> {
  const fits = (s: string): boolean => s.length <= BOARD_NAME;
  const words = (s: string): string[] => s.trim().split(/\s+/);
  const last = (s: string): string => {
    if (fits(s)) return s;
    const w = words(s);
    const end = clubNickname(s);
    // `Echidnas FC`, not `FC`.
    const two = w.slice(-2).join(' ');
    return end.length <= 3 && fits(two) ? two : end;
  };
  const first = (s: string): string => (fits(s) ? s : words(s)[0]!);
  for (const cut of [last, first]) {
    const out = { home: cut(teams.home), away: cut(teams.away) };
    if (out.home.toLowerCase() !== out.away.toLowerCase()) return out;
  }
  return { ...teams };
}

export interface BoardSide {
  /** The side's name as the board has room for it, and all of it. */
  name: string;
  full: string;
  score: string;
  ball: boolean;
  /** Team fouls this half, and whether the next one gives the other side free throws. */
  fouls: string;
  penalty: boolean;
  /** The five on the floor, in position order: legs left (0 to 100), how tired that is, and whether he is in foul trouble. */
  five: { num: number; legs: number; state: 'fresh' | 'tired' | 'spent'; trouble: boolean }[];
}

export interface BoardModel {
  home: BoardSide;
  away: BoardSide;
  /** `Q2`, `Tip-off`, `End Q1`, `Half-time`, `Full time`, `OT`. */
  period: string;
  time: string;
  /** The shot clock's number, or an empty string when it is off. */
  shot: string;
  urgent: boolean;
}

/** `1:23`, and `8.4` in the last ten seconds. A clock shows the second it is in until it is gone. */
export function clockText(s: number): string {
  if (s > 0 && s < TENTHS_S) return s.toFixed(1);
  const whole = Math.ceil(s - 1e-9);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** The five's bars. Tired is where a man on the bench would not be sent back yet; spent is where the rotation wants him off. */
function five(s: HoopsSnapshot, k: Side): BoardSide['five'] {
  return s.players
    .filter((p) => p.side === k)
    .map((p) => s.men[p.man]!)
    .map((m) => ({ num: m.num, legs: Math.round(m.legs), state: m.legs < HOOPS.rotation.off ? 'spent' : m.legs < HOOPS.rotation.back ? 'tired' : 'fresh', trouble: m.trouble || m.out }));
}

export function boardModel(s: HoopsSnapshot): BoardModel {
  const c = s.clock;
  const half = c.quarters % 2 === 0 && c.quarter === c.quarters / 2;
  const period = s.phase === 'over' ? 'Full time' : s.phase === 'interval' ? (half ? 'Half-time' : `End ${periodName(c, c.quarter)}`) : s.phase === 'tip' ? 'Tip-off' : periodName(c, c.quarter);
  const live = s.phase !== 'over' && s.phase !== 'interval' && s.phase !== 'tip';
  const names = boardNames(s.teams);
  const side = (k: Side): BoardSide => ({ name: names[k], full: s.teams[k], score: String(s.score[k]), ball: live && s.offence === k, fouls: String(s.teamFouls[k]), penalty: s.penalty[k], five: five(s, k) });
  return { home: side('home'), away: side('away'), period, time: clockText(c.game), shot: c.shot === null ? '' : String(Math.ceil(c.shot - 1e-9)), urgent: c.shot !== null && c.shot <= URGENT_S };
}

const STYLE_ID = 'hoops-board-styles';

export class Scoreboard {
  private readonly root: HTMLElement;
  private readonly parts: Record<Side, { team: HTMLElement; name: HTMLElement; score: HTMLElement; fouls: HTMLElement; bars: HTMLElement[] }>;
  private readonly period = el('span', { class: 'hb-period' });
  private readonly time = el('span', { class: 'hb-time' });
  private readonly shot = el('span', { class: 'hb-shot' });
  private last = '';

  constructor() {
    ensureStyles();
    const part = (k: Side): { team: HTMLElement; name: HTMLElement; score: HTMLElement; fouls: HTMLElement; bars: HTMLElement[] } => {
      const name = el('span', { class: 'hb-name' });
      const score = el('span', { class: 'hb-score' });
      const fouls = el('span', { class: 'hb-fouls' });
      fouls.title = 'Team fouls this half';
      const bars = Array.from({ length: 5 }, () => el('span', { class: 'hb-bar' }, el('i')));
      const legs = el('span', { class: 'hb-legs' }, ...bars);
      legs.title = 'Legs of the five on the floor; a white line over one is foul trouble';
      return { team: el('div', { class: `hb-team hb-${k}` }, name, el('i', { class: 'hb-ball' }), el('i', { class: 'hb-break' }), fouls, score, legs), name, score, fouls, bars };
    };
    this.parts = { home: part('home'), away: part('away') };
    this.shot.title = 'Shot clock';
    this.root = el('div', { class: 'hb-board' }, this.parts.home.team, this.parts.away.team, el('div', { class: 'hb-clock' }, this.period, this.time), this.shot);
    mount(this.root);
  }

  place(l: HoopsLayout): void {
    const s = this.root.style;
    s.left = `${l.board.x}px`;
    s.top = `${l.board.y}px`;
    s.width = `${l.board.w}px`;
    s.height = `${l.board.h}px`;
    s.fontSize = `${l.boardPx}px`;
    this.root.setAttribute('data-orient', l.orientation);
    for (const k of ['home', 'away'] as const) this.parts[k].name.style.fontSize = `${nameRoom(l).px}px`;
  }

  sync(snap: HoopsSnapshot): void {
    const m = boardModel(snap);
    const key = JSON.stringify(m);
    if (key === this.last) return;
    this.last = key;
    for (const k of ['home', 'away'] as const) {
      const p = this.parts[k];
      p.name.textContent = m[k].name;
      p.name.setAttribute('aria-label', m[k].full);
      p.score.textContent = m[k].score;
      p.team.toggleAttribute('data-ball', m[k].ball);
      p.fouls.textContent = `F${m[k].fouls}`;
      p.fouls.toggleAttribute('data-penalty', m[k].penalty);
      m[k].five.forEach((f, i) => {
        const bar = p.bars[i]!;
        (bar.firstChild as HTMLElement).style.width = `${f.legs}%`;
        bar.dataset.legs = f.state;
        bar.toggleAttribute('data-trouble', f.trouble);
      });
    }
    this.period.textContent = m.period;
    this.time.textContent = m.time;
    this.shot.textContent = m.shot || '–';
    this.shot.toggleAttribute('data-off', !m.shot);
    this.shot.toggleAttribute('data-urgent', m.urgent);
  }

  destroy(): void {
    this.root.remove();
  }
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.hb-board {
  position: fixed; box-sizing: border-box; z-index: 31; padding: 4px ${EDGE}px; pointer-events: none;
  display: flex; align-items: stretch; justify-content: center; gap: ${GAP}px;
  color: #fff; font-family: sans-serif; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums;
}
.hb-board > * { display: flex; align-items: center; border-radius: 4px; }
.hb-team { position: relative; flex: 1 1 0; max-width: ${WIDEST}px; min-width: 0; box-sizing: border-box; gap: 6px; padding: 0 ${SIZE.landscape.pad}px; border: ${BORDER}px solid transparent; }
.hb-home { background: ${SIDE_CSS.home}; color: ${SIDE_INK.home}; }
.hb-away { background: ${SIDE_CSS.away}; color: ${SIDE_INK.away}; }
.hb-team[data-ball] { border-color: #ffe14d; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.45); }
.hb-ball { flex: 0 0 auto; width: 6px; height: 6px; margin-left: -1px; border-radius: 50%; }
.hb-team[data-ball] .hb-ball { background: #ffe14d; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45); }
.hb-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.15; }
.hb-fouls { color: #fff; flex: 0 0 auto; margin-left: auto; padding: 2px 4px; border-radius: 3px; background: rgba(0, 0, 0, 0.6); font-size: 0.75em; }
.hb-fouls[data-penalty] { background: #ffe14d; color: #0d1222; }
.hb-score { font-size: 1.2em; }
.hb-legs { position: absolute; left: 6px; right: 6px; bottom: 0; display: flex; gap: 2px; }
.hb-bar { flex: 1; height: 3px; background: rgba(0, 0, 0, 0.55); border-top: 2px solid transparent; background-clip: padding-box; }
.hb-bar i { display: block; height: 100%; background: #6fe07a; }
.hb-bar[data-legs='tired'] i { background: #ffd23d; }
.hb-bar[data-legs='spent'] i { background: #ff8a3d; }
.hb-bar[data-trouble] { border-top-color: #fff; }
.hb-clock { flex: 0 0 ${SIZE.landscape.clock}px; box-sizing: border-box; justify-content: space-between; gap: 6px; padding: 0 6px; background: #0d1222; white-space: nowrap; }
.hb-period { font-size: 0.75em; color: #c9d1ea; }
.hb-time { min-width: 2.4em; text-align: right; }
.hb-shot { flex: 0 0 ${SIZE.landscape.shot}px; justify-content: center; background: #0d1222; color: #ffb52e; }
.hb-shot[data-off] { color: #5d6785; }
.hb-shot[data-urgent] { background: #d32f2f; color: #fff; }
.hb-board[data-orient='portrait'] .hb-team { flex-wrap: wrap; align-content: flex-start; gap: 1px 6px; padding: 1px ${SIZE.portrait.pad}px 0; }
.hb-board[data-orient='portrait'] .hb-name { max-width: calc(100% - ${BALL}px); }
/* The name's line ends here: the fouls and the score go under it. */
.hb-board[data-orient='portrait'] .hb-break { flex: 0 0 100%; height: 0; }
.hb-board[data-orient='portrait'] .hb-score { font-size: 1em; }
.hb-board[data-orient='portrait'] .hb-fouls { margin: 0 auto 0 0; }
.hb-board[data-orient='portrait'] .hb-clock { flex-basis: ${SIZE.portrait.clock}px; flex-direction: column; justify-content: center; gap: 4px; padding: 0; }
.hb-board[data-orient='portrait'] .hb-period { font-size: 12px; }
.hb-board[data-orient='portrait'] .hb-time { min-width: 0; }`;
  document.head.appendChild(style);
}
