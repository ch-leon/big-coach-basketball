// src/match/hoops/view/banners.ts — the broadcast banners: a run of points, a man one foul
// from fouling out, a big scoring night and a tight last half-minute, one at a time in the
// corner of the court window. The rules read every tick's snapshot in turn, and a seek plays
// its way to the tick it lands on, so what is up there is what playing to it shows. They are
// tested without a browser; the DOM strip at the end only draws what they say.
import { TICK_S } from '../../core/engine';
import { el, mount } from '../../../ui/dom';
import { lastPeriod } from '../clock';
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import type { HoopsLayout } from './layout';
import { SIDE_CSS, SIDE_EDGE } from './scoreboard';

/** The banners' own numbers. None of them is a match knob. */
export const BANNER = {
  /** Points without reply that make a run, and how many more before the same run is called again. */
  run: 8,
  runMore: 6,
  /** Points for one man worth a banner. */
  milestones: [10, 20, 30, 40],
  /** A one-score game: this many points or fewer in it, with this long or less on the clock of the last quarter or an overtime, seconds. */
  close: 3,
  closeFrom: 30,
  /** How long one stays up, and how long one waits for the screen before it is old news, seconds of match time. */
  hold: 3.5,
  wait: 6,
} as const;

export type BannerKind = 'closing' | 'foul' | 'run' | 'milestone';
/** Who goes first when two are waiting. One that is up is never cut short. */
export const PRIORITY: readonly BannerKind[] = ['closing', 'foul', 'run', 'milestone'];

export interface Banner {
  kind: BannerKind;
  /** Whose colour it wears; null for the match's own. */
  side: Side | null;
  title: string;
  line: string;
  /** The tick what it says happened. */
  tick: number;
  /** foul and milestone: which of the twenty. */
  man?: number;
}

/** The match so far, as far as the banners go. Only `readBanners` changes it. */
export interface BannerDesk {
  /** The last tick read. */
  tick: number;
  lead: number;
  points: number[];
  run: { side: Side | null; points: number; next: number };
  waiting: Banner[];
  up: Banner | null;
  /** The first tick the screen is free again. */
  free: number;
  /** The last quarter or overtime the closing banner was called in; 0 for none. */
  closing: number;
}

export const newDesk = (): BannerDesk => ({ tick: 0, lead: 0, points: [], run: { side: null, points: 0, next: BANNER.run }, waiting: [], up: null, free: 0, closing: 0 });

const inTicks = (s: number): number => Math.round(s / TICK_S);
/** One of a few lines, by the moment, so a replay reads the same. */
const oneOf = (lines: readonly string[], tick: number): string => lines[tick % lines.length]!;

const RUN_LINES = ['Nobody has an answer', 'Somebody stop the bleeding', 'The other bench has gone quiet'] as const;
const FOUL_LINES = ['One more foul and he sits', 'One more and he is a spectator', 'Hands to himself from here'] as const;
const POINT_LINES = ['Feed the man', 'He will want the match ball', 'Somebody might like to guard him'] as const;

/** When the screen is free it goes to the most important one waiting that is still news. */
function settle(d: BannerDesk, tick: number): void {
  if (tick < d.free) return;
  drop(d, (b) => tick - b.tick > inTicks(BANNER.wait));
  d.up = [...d.waiting].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || a.tick - b.tick)[0] ?? null;
  if (!d.up) return;
  d.waiting.splice(d.waiting.indexOf(d.up), 1);
  d.free = tick + inTicks(BANNER.hold);
}

const drop = (d: BannerDesk, gone: (b: Banner) => boolean): void => void (d.waiting = d.waiting.filter((b) => !gone(b)));

function readEvent(d: BannerDesk, e: HoopsEvent, s: HoopsSnapshot): void {
  const man = e.man === undefined ? undefined : s.men[e.man];
  const who = man ? `#${man.num} ${man.name}` : '';
  // The horn: no longer the last anything.
  if (e.kind === 'quarter-end') drop(d, (b) => b.kind === 'closing');
  if (e.kind === 'foul-out') drop(d, (b) => b.kind === 'foul' && b.man === e.man);
  if (e.kind === 'foul' && man && e.personal === HOOPS.foul.out - 1) {
    d.waiting.push({ kind: 'foul', side: man.side, title: `FOUL TROUBLE: ${who}`, line: oneOf(FOUL_LINES, e.tick), tick: e.tick, man: man.id });
  }
  // A timeout ends the other side's run (§8).
  if (e.kind === 'timeout' && d.run.side !== e.side) {
    d.run = { side: null, points: 0, next: BANNER.run };
    drop(d, (b) => b.kind === 'run');
  }
  if (e.kind !== 'make') return;
  const n = e.points!;
  d.lead += e.side === 'home' ? n : -n;
  // Out of reach before it was said: it may be said yet.
  if (Math.abs(d.lead) > BANNER.close && d.waiting.some((b) => b.kind === 'closing')) {
    drop(d, (b) => b.kind === 'closing');
    d.closing = 0;
  }
  if (d.run.side !== e.side) {
    d.run = { side: e.side, points: 0, next: BANNER.run };
    drop(d, (b) => b.kind === 'run');
  }
  d.run.points += n;
  if (d.run.points >= d.run.next) {
    d.run.next = d.run.points + BANNER.runMore;
    drop(d, (b) => b.kind === 'run');
    d.waiting.push({ kind: 'run', side: e.side, title: `${d.run.points}-0 RUN: ${s.teams[e.side].toUpperCase()}`, line: oneOf(RUN_LINES, e.tick), tick: e.tick });
  }
  if (!man) return;
  const before = d.points[man.id] ?? 0;
  const after = (d.points[man.id] = before + n);
  if (BANNER.milestones.some((m) => before < m && after >= m)) {
    d.waiting.push({ kind: 'milestone', side: man.side, title: `${after} POINTS: ${who}`, line: oneOf(POINT_LINES, e.tick), tick: e.tick, man: man.id });
  }
}

/**
 * Read the next tick's snapshot: the banner on screen at it, or null. Every tick has to be
 * read, in order; one that is not after the last starts the match again. One a reel skips
 * (not `seen`) is counted and clears the screen: nothing in it is news by the next clip.
 */
export function readBanners(d: BannerDesk, s: HoopsSnapshot, seen = true): Banner | null {
  if (s.tick <= d.tick) Object.assign(d, newDesk());
  d.tick = s.tick;
  for (const e of s.events) readEvent(d, e, s);
  if (!seen) {
    // A close finish nobody has seen called is called at the cut, if it is still close.
    if (d.waiting.some((b) => b.kind === 'closing')) d.closing = 0;
    d.waiting = [];
    d.up = null;
    d.free = 0;
    return null;
  }
  const c = s.clock;
  const gap = Math.abs(d.lead);
  if (d.closing !== c.quarter && lastPeriod(c) && s.phase !== 'over' && c.game > 0 && c.game <= BANNER.closeFrom && gap <= BANNER.close) {
    d.closing = c.quarter;
    d.waiting.push({ kind: 'closing', side: null, title: gap ? `${gap}-POINT GAME` : 'ALL SQUARE', line: `Inside the last ${BANNER.closeFrom} seconds. Nobody sit down`, tick: s.tick });
  }
  settle(d, s.tick);
  return s.finished ? null : d.up;
}

const STYLE_ID = 'hoops-banner-styles';

/** The strip itself, in the bottom left corner of the court window: the scoreboard is over it and the pop-ups keep to the players. */
export class BannerStrip {
  private readonly title = el('div', { class: 'hn-title' });
  private readonly line = el('div', { class: 'hn-line' });
  private readonly root = el('div', { class: 'hn-banner' }, this.title, this.line);
  private readonly desk = newDesk();
  private up: Banner | null = null;
  private shown: Banner | null = null;

  constructor() {
    ensureStyles();
    this.root.hidden = true;
    mount(this.root);
  }

  place(l: HoopsLayout): void {
    const s = this.root.style;
    s.left = `${l.court.x + 8}px`;
    s.bottom = `${l.vp.h - l.court.y - l.court.h + 8}px`;
    s.maxWidth = `${Math.min(l.court.w - 16, 340)}px`;
    s.fontSize = `${l.panelPx}px`;
  }

  /** Every tick, those of a seek's replay too (the controller's onStep). */
  read(snap: HoopsSnapshot, seen = true): void {
    this.up = readBanners(this.desk, snap, seen);
  }

  /** The man whose points are up there now, so the commentary need not say them too. */
  get tallied(): number | undefined {
    return this.up?.kind === 'milestone' ? this.up.man : undefined;
  }

  /** Every frame. Back at the tip nothing has been read yet, so nothing is up. */
  sync(snap: HoopsSnapshot): void {
    const b = snap.tick === this.desk.tick ? this.up : null;
    if (b?.tick === this.shown?.tick && b?.title === this.shown?.title) return;
    this.shown = b;
    this.root.hidden = !b;
    if (!b) return;
    this.title.textContent = b.title;
    this.line.textContent = b.line;
    this.root.style.borderLeftColor = b.side ? SIDE_CSS[b.side] : '#ffe14d';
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
.hn-banner {
  position: fixed; box-sizing: border-box; z-index: 30; pointer-events: none; padding: 5px 12px 6px 9px;
  border-left: 7px solid #ffe14d; box-shadow: -1px 0 0 ${SIDE_EDGE}; border-radius: 4px; background: rgba(13, 18, 34, 0.94); color: #fff; font-family: sans-serif; line-height: 1.25;
  animation: hn-in 180ms ease-out;
}
.hn-banner[hidden] { display: none; }
.hn-title { font-size: 1.15em; font-weight: 700; color: #ffe14d; overflow-wrap: anywhere; }
.hn-line { color: #c9d1ea; }
@keyframes hn-in { from { opacity: 0; transform: translateX(-12px); } }
@media (prefers-reduced-motion: reduce) { .hn-banner { animation: none; } }`;
  document.head.appendChild(style);
}
