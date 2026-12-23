// src/match/hoops/view/summary.ts — full time in the lab: the result, the score by quarter,
// the two sides' totals beside each other and each side's top scorer. A pure model of the
// last snapshot and the event log, and a card laid over the court window. It shows only
// while the match on screen is over, so scrubbing back puts it away.
import { periodName } from '../clock';
import { button, el, mount } from '../../../ui/dom';
import type { Side } from '../court';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { playerLines, shooting, teamTotals, THREES, type TeamTotals } from '../totals';
import type { HoopsLayout } from './layout';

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

const STYLE_ID = 'hoops-summary-styles';

export class FullTimeCard {
  private readonly root = el('div', { class: 'hs-card', attrs: { role: 'dialog', 'aria-label': 'Full time' } });
  private shown = false;
  private closed = false;

  constructor(private readonly playAgain: () => void) {
    ensureStyles();
    this.root.hidden = true;
    mount(this.root);
  }

  /** Over the court window, never past its edges. */
  place(l: HoopsLayout): void {
    const s = this.root.style;
    const w = Math.min(l.court.w - 12, 440);
    s.left = `${l.court.x + (l.court.w - w) / 2}px`;
    s.top = `${l.court.y + 4}px`;
    s.width = `${w}px`;
    s.maxHeight = `${l.court.h - 8}px`;
    s.fontSize = `${l.panelPx}px`;
  }

  sync(snap: HoopsSnapshot, events: readonly HoopsEvent[]): void {
    if (!snap.finished) this.closed = false;
    const show = snap.finished && !this.closed;
    if (show === this.shown) return;
    this.shown = show;
    this.root.hidden = !show;
    if (show) this.fill(summaryModel(snap, events));
  }

  private fill(m: SummaryModel): void {
    const table = (cls: string, rows: readonly (readonly string[])[]): HTMLElement =>
      el('table', { class: cls }, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { text: c })))));
    this.root.replaceChildren(
      el('div', { class: 'hs-title', text: `Full time: ${m.title}` }),
      table('hs-periods', m.periods),
      table('hs-rows', m.rows.map(([label, h, a]) => [h, label, a])),
      el(
        'div',
        { class: 'hs-buttons' },
        button('New match', () => this.playAgain(), { class: 'hl-btn' }),
        button('Close', () => {
          this.closed = true;
          this.shown = false;
          this.root.hidden = true;
        }, { class: 'hl-btn' }),
      ),
    );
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
  position: fixed; box-sizing: border-box; z-index: 32; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  padding: 8px 12px; border-radius: 10px; background: rgba(13, 18, 34, 0.95); color: #fff; font-family: sans-serif; line-height: 1.3;
}
.hs-card[hidden] { display: none; }
.hs-title { font-size: 1.25em; font-weight: 700; text-align: center; }
.hs-card table { width: 100%; border-collapse: collapse; margin-top: 4px; font-variant-numeric: tabular-nums; }
.hs-card td { padding: 1px 4px; text-align: center; }
.hs-periods td:first-child { text-align: left; font-weight: 700; }
.hs-periods td:last-child { font-weight: 700; }
.hs-periods tr:first-child td { color: #8a96b8; font-weight: 400; }
.hs-periods tr:nth-child(2) td:first-child { border-left: 4px solid #c62828; }
.hs-periods tr:nth-child(3) td:first-child { border-left: 4px solid #1e4fa8; }
.hs-rows td { width: 33%; border-top: 1px solid #26304f; }
.hs-rows td:nth-child(2) { color: #aab4d0; }
.hs-buttons { display: flex; justify-content: center; gap: 8px; margin-top: 6px; }
.hs-card .hl-btn { font: inherit; font-weight: 700; min-height: 40px; padding: 2px 14px; border-radius: 9px; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }`;
  document.head.appendChild(style);
}
