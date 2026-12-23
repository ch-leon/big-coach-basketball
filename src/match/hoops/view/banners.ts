// src/match/hoops/view/banners.ts — the broadcast banners: a run of points, a man one foul
// from fouling out, a big scoring night and a tight last half-minute, one at a time in the
// corner of the court window. What is up at a tick is worked out from the match's events and
// the snapshot alone, so it is the same whether the match was played to there or sought
// to, and the rules are tested without a browser. The DOM strip at the end only draws it.
import { TICK_S } from '../../core/engine';
import { el, mount } from '../../../ui/dom';
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import type { HoopsLayout } from './layout';
import { SIDE_CSS } from './scoreboard';

/** The banners' own numbers. None of them is a match knob. */
export const BANNER = {
  /** Points without reply that make a run, and how many more before the same run is called again. */
  run: 8,
  runMore: 6,
  /** Points for one man worth a banner. */
  milestones: [10, 20, 30, 40],
  /** A one-score game: this many points or fewer in it, with this long or less on the last quarter's clock, seconds. */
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
  /** foul: which of the twenty. */
  man?: number;
}

/** The match so far, as far as the banners go. Only `readBanners` changes it. */
export interface BannerDesk {
  /** Events read so far, and the tick it was last brought up to. */
  read: number;
  tick: number;
  lead: number;
  points: number[];
  run: { side: Side | null; points: number; next: number };
  waiting: Banner[];
  up: Banner | null;
  /** The tick the last banner went up, and the first tick the screen is free again. */
  from: number;
  free: number;
  /** Since when it has been a one-score game, and whether the closing banner has been called. */
  closeSince: number;
  closing: boolean;
}

export const newDesk = (): BannerDesk => ({
  read: 0, tick: 0, lead: 0, points: [], run: { side: null, points: 0, next: BANNER.run }, waiting: [], up: null, from: 0, free: 0, closeSince: 0, closing: false,
});

const inTicks = (s: number): number => Math.round(s / TICK_S);
/** One of a few lines, by the moment, so a replay reads the same. */
const oneOf = (lines: readonly string[], tick: number): string => lines[tick % lines.length]!;

const RUN_LINES = ['Nobody has an answer', 'Somebody stop the bleeding', 'The other bench has gone quiet'] as const;
const FOUL_LINES = ['One more foul and he sits', 'One more and he is a spectator', 'Hands to himself from here'] as const;
const POINT_LINES = ['Feed the man', 'He will want the match ball', 'Somebody might like to guard him'] as const;

/** Put up whatever is due by `tick`: the screen's next free moment goes to the most important one waiting. */
function settle(d: BannerDesk, tick: number): void {
  while (d.waiting.length) {
    const at = Math.max(d.free, Math.min(...d.waiting.map((b) => b.tick)));
    if (at > tick) return;
    d.waiting = d.waiting.filter((b) => at - b.tick <= inTicks(BANNER.wait));
    const due = d.waiting.filter((b) => b.tick <= at).sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || a.tick - b.tick)[0];
    if (!due) continue;
    d.waiting.splice(d.waiting.indexOf(due), 1);
    d.up = due;
    d.from = at;
    d.free = at + inTicks(BANNER.hold);
  }
}

const drop = (d: BannerDesk, gone: (b: Banner) => boolean): void => void (d.waiting = d.waiting.filter((b) => !gone(b)));

function readEvent(d: BannerDesk, e: HoopsEvent, s: HoopsSnapshot): void {
  const man = e.man === undefined ? undefined : s.men[e.man];
  const who = man ? `#${man.num} ${man.name}` : '';
  if (e.kind === 'foul-out') drop(d, (b) => b.kind === 'foul' && b.man === e.man);
  if (e.kind === 'foul' && man && e.personal === HOOPS.foul.out - 1) {
    d.waiting.push({ kind: 'foul', side: man.side, title: `FOUL TROUBLE: ${who}`, line: oneOf(FOUL_LINES, e.tick), tick: e.tick, man: man.id });
  }
  if (e.kind !== 'make') return;
  const n = e.points!;
  const was = Math.abs(d.lead);
  d.lead += e.side === 'home' ? n : -n;
  const now = Math.abs(d.lead);
  if (was > BANNER.close && now <= BANNER.close) d.closeSince = e.tick;
  // Out of reach before it was said: it may be said yet.
  if (now > BANNER.close && d.waiting.some((b) => b.kind === 'closing')) {
    drop(d, (b) => b.kind === 'closing');
    d.closing = false;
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
    d.waiting.push({ kind: 'milestone', side: man.side, title: `${after} POINTS: ${who}`, line: oneOf(POINT_LINES, e.tick), tick: e.tick });
  }
}

/**
 * The banner on screen at snapshot `s`, or null. `events` is every event of the match up to
 * it, `d` the desk from the last call: it reads on from there, and from the start after a
 * jump back. Only a new match needs a new desk.
 */
export function readBanners(d: BannerDesk, events: readonly HoopsEvent[], s: HoopsSnapshot): Banner | null {
  if (s.tick < d.tick || events.length < d.read) Object.assign(d, newDesk());
  d.tick = s.tick;
  for (; d.read < events.length; d.read++) {
    const e = events[d.read]!;
    // Everything on one tick is weighed together.
    settle(d, e.tick - 1);
    readEvent(d, e, s);
  }
  const c = s.clock;
  if (!d.closing && c.quarter === c.quarters && s.phase !== 'over' && c.game > 0 && c.game <= BANNER.closeFrom && Math.abs(d.lead) <= BANNER.close) {
    d.closing = true;
    // No event says when the clock got there. After a jump, count back; a stopped clock can only make that late.
    const tick = Math.max(d.closeSince, s.tick - inTicks(BANNER.closeFrom - c.game));
    const gap = Math.abs(d.lead);
    d.waiting.push({ kind: 'closing', side: null, title: gap ? `${gap}-POINT GAME` : 'ALL SQUARE', line: `Inside the last ${BANNER.closeFrom} seconds. Nobody sit down`, tick });
  }
  settle(d, s.tick);
  return d.up && s.tick >= d.from && s.tick < d.free && !s.finished ? d.up : null;
}

const STYLE_ID = 'hoops-banner-styles';

/** The strip itself, in the bottom left corner of the court window: the scoreboard is over it and the pop-ups keep to the players. */
export class BannerStrip {
  private readonly title = el('div', { class: 'hn-title' });
  private readonly line = el('div', { class: 'hn-line' });
  private readonly root = el('div', { class: 'hn-banner' }, this.title, this.line);
  private readonly desk = newDesk();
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

  sync(snap: HoopsSnapshot, events: readonly HoopsEvent[]): void {
    const b = readBanners(this.desk, events, snap);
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
  border-left: 7px solid #ffe14d; border-radius: 4px; background: rgba(13, 18, 34, 0.94); color: #fff; font-family: sans-serif; line-height: 1.25;
  animation: hn-in 180ms ease-out;
}
.hn-banner[hidden] { display: none; }
.hn-title { font-size: 1.15em; font-weight: 700; color: #ffe14d; overflow-wrap: anywhere; }
.hn-line { color: #c9d1ea; }
@keyframes hn-in { from { opacity: 0; transform: translateX(-12px); } }
@media (prefers-reduced-motion: reduce) { .hn-banner { animation: none; } }`;
  document.head.appendChild(style);
}
