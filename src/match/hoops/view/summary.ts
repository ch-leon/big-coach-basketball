// src/match/hoops/view/summary.ts — full time in the lab: a card laid over the court window
// with the result and the player of the match, and a tab for each way of looking at it. It
// shows only while the match on screen is over, so scrubbing back puts it away.
//
// The first tab is here: the score by quarter and the two sides' totals beside each other.
// Every other tab is a `CardTab` in its own file. To add one, import it and put it in TABS.
import { periodName } from '../clock';
import { button, el, mount } from '../../../ui/dom';
import type { Side } from '../court';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { gameScore, playerLines, shooting, teamTotals, THREES, type TeamTotals } from '../totals';
import { boxScoreTab } from './boxScore';
import { fullTime, type About, type CardTab, type FullTime, type Room } from './cardTab';
import { flowTab } from './flowChart';
import { TOUCH_PX, type HoopsLayout } from './layout';
import { reasonsTab } from './reasonsTab';
import { reportTab } from './reportTab';
import { SIDE_CSS, SIDE_EDGE } from './scoreboard';
import { shotsTab } from './shotChart';

export interface SummaryModel {
  title: string;
  /** Header then one row a side: `['', 'Q1', …, 'T']`. */
  periods: string[][];
  /** Label, home, away. */
  rows: [string, string, string][];
}

const of = (x: { made: number; taken: number }): string => `${x.made}/${x.taken}${x.taken ? ` · ${Math.round((100 * x.made) / x.taken)}%` : ''}`;

export function summaryModel(s: HoopsSnapshot, events: readonly HoopsEvent[]): SummaryModel {
  const t = teamTotals(events);
  const lines = playerLines(events, s.men);
  const { home, away } = s.score;
  const row = (label: string, f: (x: TeamTotals) => string | number): [string, string, string] => [label, String(f(t.home)), String(f(t.away))];
  const top = (k: Side): string => {
    const best = lines.filter((l) => l.side === k).reduce((a, b) => (b.points > a.points ? b : a));
    return `${s.men[best.id]!.name} ${best.points}`;
  };
  // Foul trouble and legs (§10): who had the most fouls, who went out on them, and what the starters had left.
  const most = (k: Side): string => {
    const worst = s.men.filter((m) => m.side === k).reduce((a, b) => (b.fouls > a.fouls ? b : a));
    return worst.fouls ? `${worst.name} ${worst.fouls}` : '–';
  };
  const gone = (k: Side): string => s.men.filter((m) => m.side === k && m.out).map((m) => m.name).join(', ') || '–';
  const legs = (k: Side): string => `${Math.round(s.men.filter((m) => m.side === k).slice(0, 5).reduce((a, m) => a + m.legs, 0) / 5)}%`;
  return {
    title: home === away ? `All square, ${home}–${away}` : `${s.teams[home > away ? 'home' : 'away']} win ${Math.max(home, away)}–${Math.min(home, away)}`,
    periods: [['', ...s.periods.home.map((_, i) => periodName(s.clock, i + 1)), 'T'], ...(['home', 'away'] as const).map((k) => [s.teams[k], ...s.periods[k].map(String), String(s.score[k])])],
    rows: [
      row('Shots', (x) => of(shooting(x))),
      row('Threes', (x) => of(shooting(x, THREES))),
      row('Free throws', (x) => of({ made: x.freeMade, taken: x.freeTaken })),
      row('Rebounds (off.)', (x) => `${x.offReb + x.defReb} (${x.offReb})`),
      row('Assists', (x) => x.assists),
      row('Steals', (x) => x.steals),
      row('Blocks', (x) => x.blocks),
      row('Turnovers', (x) => x.turnovers),
      row('Fouls', (x) => x.fouls),
      ['Most fouls', most('home'), most('away')],
      ['Fouled out', gone('home'), gone('away')],
      ['Starters\' legs left', legs('home'), legs('away')],
      row('Fast-break points', (x) => x.breakPoints),
      row('Possessions', (x) => x.possessions),
      ['Top scorer', top('home'), top('away')],
    ],
  };
}

/** Who it was and why: `Player of the match: Barrett (Red), game score 24`. */
export function bestText(ft: FullTime): string {
  const m = ft.snap.men[ft.best.id]!;
  return `Player of the match: ${m.name} (${ft.snap.teams[m.side]}), game score ${gameScore(ft.best)}`;
}

const table = (cls: string, rows: readonly (readonly string[])[]): HTMLElement =>
  el('table', { class: cls }, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { text: c })))));

const teamsTab: CardTab = {
  label: 'Teams',
  draw: (ft) => {
    const m = summaryModel(ft.snap, ft.events);
    return el('div', {}, table('hs-periods', m.periods), table('hs-rows', m.rows.map(([label, h, a]) => [h, label, a])));
  },
  css: `
.hs-periods, .hs-rows { width: 100%; border-collapse: collapse; margin-top: 4px; }
.hs-periods td, .hs-rows td { padding: 1px 4px; text-align: center; }
.hs-periods td:first-child { text-align: left; font-weight: 700; }
.hs-periods td:last-child { font-weight: 700; }
.hs-periods tr:first-child td { color: #8a96b8; font-weight: 400; }
.hs-periods tr:nth-child(2) td:first-child { border-left: 4px solid ${SIDE_CSS.home}; }
.hs-periods tr:nth-child(3) td:first-child { border-left: 4px solid ${SIDE_CSS.away}; }
.hs-periods tr:nth-child(n + 2) td:first-child { box-shadow: inset 1px 0 0 ${SIDE_EDGE}; }
.hs-rows td { width: 33%; border-top: 1px solid #26304f; }
.hs-rows td:nth-child(2) { color: #aab4d0; }`,
};

/** The card's tabs, left to right; it opens on the first. */
export const TABS: readonly CardTab[] = [teamsTab, boxScoreTab, shotsTab, flowTab, reasonsTab, reportTab];

const STYLE_ID = 'hoops-summary-styles';
/** The card's own padding, each side, and the widest it gets, CSS px. */
const PAD = 8;
const WIDEST = 440;
/** What the card takes round the open tab: the result, the player of the match and the tabs, a line each. */
const HEAD_PX = 114;

export class FullTimeCard {
  private readonly title = el('div', { class: 'hs-title' });
  private readonly best = el('div', { class: 'hs-best' });
  private readonly body = el('div', { class: 'hs-body' });
  private readonly tabs = TABS.map((t) => button(t.label, () => this.open(t), { class: 'hl-btn' }));
  private readonly root = el(
    'div',
    { class: 'hs-card', attrs: { role: 'dialog', 'aria-label': 'Full time' } },
    el('div', { class: 'hs-head' }, this.title, button('New match', () => this.playAgain(), { class: 'hl-btn' }), button('Close', () => this.close(), { class: 'hl-btn' })),
    this.best,
    el('div', { class: 'hs-tabs' }, ...this.tabs),
    this.body,
  );
  private tab = TABS[0]!;
  private room: Room = { w: 0, h: 0 };
  /** The match on the card; null while it is away. */
  private ft: FullTime | null = null;
  private closed = false;

  constructor(private readonly playAgain: () => void, private readonly about?: About) {
    ensureStyles();
    this.body.addEventListener('scroll', () => this.hint(), { passive: true });
    this.root.hidden = true;
    mount(this.root);
  }

  /** Over the court window, never past its edges. */
  place(l: HoopsLayout): void {
    const s = this.root.style;
    const w = Math.min(l.court.w - 12, WIDEST);
    const h = l.court.h - 8;
    s.left = `${l.court.x + (l.court.w - w) / 2}px`;
    s.top = `${l.court.y + 4}px`;
    s.width = `${w}px`;
    s.maxHeight = `${h}px`;
    s.fontSize = `${l.panelPx}px`;
    const room = { w: w - 2 * PAD, h: Math.max(0, h - HEAD_PX) };
    if (room.w === this.room.w && room.h === this.room.h) return;
    this.room = room;
    // A tab may draw to size, so a turned phone draws it again.
    if (this.ft) this.open(this.tab);
  }

  sync(snap: HoopsSnapshot, events: readonly HoopsEvent[]): void {
    if (!snap.finished) this.closed = false;
    const show = snap.finished && !this.closed;
    if (show === !!this.ft) return;
    this.ft = show ? fullTime(snap, events, this.about) : null;
    this.root.hidden = !show;
    if (!this.ft) return;
    this.title.textContent = summaryModel(snap, events).title;
    this.best.textContent = bestText(this.ft);
    this.open(this.tab);
  }

  private open(tab: CardTab): void {
    this.tab = tab;
    this.tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(TABS[i] === tab)));
    if (this.ft) this.body.replaceChildren(tab.draw(this.ft, this.room));
    this.body.scrollTop = 0;
    this.hint();
  }

  /** A phone hides its scroll bars, so the card says when a tab goes on below. */
  private hint(): void {
    const b = this.body;
    this.root.toggleAttribute('data-more', b.scrollHeight - b.clientHeight - b.scrollTop > 4);
  }

  /** Put away by hand, and asked for again. */
  reopen(): void {
    this.closed = false;
  }

  private close(): void {
    this.closed = true;
    this.ft = null;
    this.root.hidden = true;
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
.hs-card {
  position: fixed; box-sizing: border-box; z-index: 32; pointer-events: auto; display: flex; flex-direction: column; gap: 4px;
  padding: 6px ${PAD}px; border-radius: 10px; background: #0d1222; color: #fff; font-family: sans-serif; line-height: 1.3; font-variant-numeric: tabular-nums;
}
.hs-card[hidden] { display: none; }
.hs-card > * { flex: 0 0 auto; }
.hs-card > .hs-body { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.hs-card[data-more]::after {
  content: '▼'; position: absolute; left: 0; right: 0; bottom: 0; height: 26px; padding-top: 12px; box-sizing: border-box; pointer-events: none;
  border-radius: 0 0 10px 10px; background: linear-gradient(transparent, #0d1222 60%); color: #ffe14d; font-size: 10px; line-height: 1; text-align: center;
}
.hs-head { display: flex; align-items: center; gap: 6px; }
.hs-title { flex: 1; min-width: 0; font-size: 1.25em; font-weight: 700; }
.hs-best { color: #ffe14d; }
.hs-tabs { display: flex; gap: 4px; }
.hs-tabs .hl-btn { flex: 1 1 0; min-width: 0; padding: 2px; }
.hs-card .hl-btn { font: inherit; font-weight: 700; min-height: ${TOUCH_PX}px; border-radius: 9px; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.hs-head .hl-btn { min-width: ${TOUCH_PX}px; padding: 2px 10px; }
.hs-card .hs-tabs .hl-btn { font-size: 12px; text-transform: none; letter-spacing: 0; }
.hs-card .hl-btn[aria-pressed='true'] { outline: 2px solid #ffe14d; outline-offset: -2px; }${TABS.map((t) => t.css ?? '').join('')}`;
  document.head.appendChild(style);
}
