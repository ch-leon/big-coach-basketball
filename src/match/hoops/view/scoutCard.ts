// src/match/hoops/view/scoutCard.ts — the scout report before the tip (insight/scout.ts), in
// words, on a card over the court window. It is there while the match waits at the tip and
// gone once it is played, stepped, sought into or skipped. The words come from a pure
// model, so they are tested without a browser. The home side is the coach's.
import { button, el, mount } from '../../../ui/dom';
import type { AreaKey, HeightGap, ScoutReport } from '../insight/scout';
import type { HoopsPlayerSheet, Position } from '../sheets';
import type { HoopsLayout } from './layout';

export interface ScoutLine {
  label: string;
  /** Who or what, with its numbers. */
  fact: string;
  /** What to make of it. */
  so: string;
}

const POS: Readonly<Record<Position, string>> = { PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'centre' };
const AREA: Readonly<Record<AreaKey, { name: string; ours: string; theirs: string }>> = {
  shooting: { name: 'Shooting', ours: 'Our jump shots should drop more than theirs', theirs: 'Their jump shots should drop. Get a hand up' },
  handling: { name: 'Handling', ours: 'We should cough it up less', theirs: 'They look after the ball. So must we' },
  speed: { name: 'Speed', ours: 'Drive at them. They will be chasing', theirs: 'They will get past us now and then. Get help to the ring' },
  inside: { name: 'Strength inside', ours: 'Rebounds should come our way', theirs: 'They should win a few extra rebounds. Box out' },
};

const who = (p: HoopsPlayerSheet): string => `#${p.num} ${p.name}`;

function heightLine(g: HeightGap): ScoutLine {
  const [tall, short] = g.taller === 'us' ? [g.us, g.them] : [g.them, g.us];
  const guard = tall.pos === 'PG' || tall.pos === 'SG';
  const ours = guard ? 'He can shoot over his man' : 'He should get more rebounds than his man';
  const theirs = guard ? 'He can shoot over our man' : 'Put a body on him when a shot goes up';
  return { label: g.taller === 'us' ? 'Our height' : 'Their height', fact: `${who(tall)}, ${POS[tall.pos]}: ${tall.heightCm} cm v ${short.heightCm} cm (+${g.cm})`, so: g.taller === 'us' ? ours : theirs };
}

export function scoutLines(r: ScoutReport): ScoutLine[] {
  const area = (side: 'ours' | 'theirs', label: string): ScoutLine[] => {
    const e = r[side];
    return e ? [{ label, fact: `${AREA[e.key].name}: ${Math.round(e.us)} v ${Math.round(e.them)}`, so: AREA[e.key][side] }] : [];
  };
  const areas = [...area('ours', 'We are better at'), ...area('theirs', 'They are better at')];
  return [
    { label: 'Main man', fact: `${who(r.scorer)}, ${POS[r.scorer.pos]}: Shooting ${r.scorer.stats.shooting}`, so: r.scorer.pos === 'PG' ? 'Has the ball most and usually scores most' : 'Best shot they have got. Make him work' },
    { label: 'Stay close to', fact: `${who(r.shooter)}, ${POS[r.shooter.pos]}: Shooting ${r.shooter.stats.shooting}`, so: 'Leave him open and you will hear about it' },
    r.height ? heightLine(r.height) : { label: 'Height', fact: 'Nobody has much on his opposite number', so: 'No free lunches up there' },
    ...(areas.length ? areas : [{ label: 'The rest', fact: 'Little in it for shooting, handling, speed or strength', so: 'Could go either way' }]),
  ];
}

const STYLE_ID = 'hoops-scout-styles';

export class ScoutCard {
  private readonly root = el('div', { class: 'ht-card', attrs: { role: 'dialog', 'aria-label': 'Scout report' } });
  private closed = false;

  constructor(them: string, report: ScoutReport, tipOff: () => void) {
    ensureStyles();
    this.root.hidden = true;
    this.root.append(
      el('div', { class: 'ht-title', text: `Scout report: ${them}` }),
      ...scoutLines(report).map((l) => el('div', { class: 'ht-line' }, el('span', { class: 'ht-label', text: l.label }), el('b', { text: l.fact }), el('span', { class: 'ht-so', text: l.so }))),
      el('div', { class: 'ht-buttons' }, button('Tip off', tipOff, { class: 'hl-btn' }), button('Skip', () => {
        this.closed = true;
        this.root.hidden = true;
      }, { class: 'hl-btn' })),
    );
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

  sync(r: { tick: number; playing: boolean }): void {
    if (r.playing) this.closed = true;
    const hidden = this.closed || r.tick > 0;
    if (hidden !== this.root.hidden) this.root.hidden = hidden;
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
.ht-card {
  position: fixed; box-sizing: border-box; z-index: 32; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  padding: 8px 12px; border-radius: 10px; background: rgba(13, 18, 34, 0.95); color: #fff; font-family: sans-serif; line-height: 1.3;
}
.ht-card[hidden] { display: none; }
.ht-title { font-size: 1.25em; font-weight: 700; text-align: center; }
.ht-line { display: flex; flex-direction: column; margin-top: 4px; padding-top: 3px; border-top: 1px solid #26304f; }
.ht-label { color: #ffe14d; font-size: 0.93em; }
.ht-so { color: #c9d1ea; }
.ht-buttons { display: flex; justify-content: center; gap: 8px; margin-top: 6px; }
.ht-card .hl-btn { font: inherit; font-weight: 700; min-height: 40px; padding: 2px 14px; border-radius: 9px; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }`;
  document.head.appendChild(style);
}
