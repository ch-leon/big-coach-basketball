// src/ui/matchHint.ts — Mick's one word on making a call (#101): the first time the highlights stop for
// a new coach, a line over the foot of the court and a ring on Make a call. Shown once in a career, and
// gone as soon as the match goes on. The tutorial itself never shows over a match.
import { getState, setState } from '../core/state';
import type { HoopsLayout } from '../match/hoops/view/layout';
import { coachAddress } from './coachName';
import { coachLine } from './coachVoice';
import { el, mount } from './dom';
import { hintsArmed, markHintSeen } from './tutorial';

export const CALL_HINT = 'match-call';
export const CALL_HINT_TEXT = {
  break: (coach: string): string => `End of the quarter, ${coach}. Make a call or change the plan if you like, then Play on.`,
  run: (coach: string): string => `They're on a run, ${coach}. Make a call: a timeout stops it.`,
} as const;

/** Whether Mick has said it in this career. */
export const callHinted = (): boolean => getState().settings.hintsSeen?.includes(CALL_HINT) ?? false;

export function markCallHinted(): void {
  const { settings } = getState();
  if (hintsArmed(settings) && !callHinted()) setState({ settings: markHintSeen(settings, CALL_HINT) });
}

export class CallHint {
  private card: HTMLElement | null = null;
  private layout: HoopsLayout | null = null;

  /** Once a frame: why the match is waiting for him, or null while it plays. True on the frame it shows. */
  sync(waiting: 'break' | 'run' | null): boolean {
    if (!waiting) {
      this.hide();
      return false;
    }
    const { settings } = getState();
    if (this.card || !hintsArmed(settings) || callHinted()) return false;
    ensureStyles();
    this.card = mount(el('div', { class: 'nrl-match-hint', attrs: { 'data-match-hint': waiting, role: 'status' } },
      coachLine(CALL_HINT_TEXT[waiting](coachAddress(getState())))));
    document.body.classList.add('nrl-match-hinting');
    if (this.layout) this.place(this.layout);
    markCallHinted();
    return true;
  }

  place(l: HoopsLayout): void {
    this.layout = l;
    if (!this.card) return;
    const w = Math.min(l.court.w - 16, 460);
    Object.assign(this.card.style, { left: `${l.court.x + (l.court.w - w) / 2}px`, width: `${w}px`, top: `${l.court.y + 8}px` });
  }

  private hide(): void {
    if (!this.card) return;
    this.card.remove();
    this.card = null;
    document.body.classList.remove('nrl-match-hinting');
  }

  destroy(): void {
    this.hide();
  }
}

const STYLE_ID = 'nrl-match-hint-styles';
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.nrl-match-hint { position: fixed; box-sizing: border-box; z-index: 31; pointer-events: none; padding: 10px 14px; border-radius: 14px; background: var(--nrl-navy); color: var(--nrl-text); box-shadow: inset 0 0 0 1px var(--nrl-line), 0 6px 20px rgba(0, 0, 0, 0.45); font-family: var(--nrl-f-body); }
body.nrl-match-hinting [data-calls] { box-shadow: 0 0 0 2px var(--nrl-accent), 0 0 18px 2px rgba(255, 107, 26, 0.45); }
`;
  document.head.appendChild(style);
}
