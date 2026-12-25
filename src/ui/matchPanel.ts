// src/ui/matchPanel.ts — the coach's panel beside a club match: play, speed, his plan, who he
// has on the floor and how their legs are, how much of it he watches, and the way out. Thin: the
// scene owns the match.
import { DEFENCES, DEFENCE_NAMES, OFFENCES, OFFENCE_NAMES, type TeamTactics } from '../match/club/plans';
import { WatchBar } from '../match/hoops/highlights/bar';
import type { ManView } from '../match/hoops/snapshot';
import { CallSheet, type CallHost } from '../match/hoops/view/callSheet';
import type { HoopsLayout } from '../match/hoops/view/layout';
import { slowMotion } from '../match/hoops/view/moment';
import { button, el, mount } from './dom';

export const CLUB_SPEEDS = [1, 2, 4, 8] as const;
export type ClubSpeed = (typeof CLUB_SPEEDS)[number];

export interface MatchPanelHooks {
  toggle(): void;
  speed(s: ClubSpeed): void;
  /** The coach's side's new plan, from the next possession. */
  plan(t: TeamTactics): void;
  saveAndExit(): void;
  mute(): void;
}

export interface MatchPanelView {
  playing: boolean;
  /** What play does now. */
  go: 'Play' | 'Play on' | 'Result';
  speed: number;
  muted: boolean;
  tactics: TeamTactics;
  /** The coach's ten. */
  men: readonly ManView[];
}

export class MatchPanel {
  private readonly root: HTMLElement;
  private readonly play: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly offence: HTMLButtonElement[];
  private readonly defence: HTMLButtonElement[];
  private readonly five: HTMLElement;
  private readonly calls: CallSheet;
  private readonly watchBar: WatchBar;
  private last = '';
  private tactics: TeamTactics;

  constructor(first: TeamTactics, hooks: MatchPanelHooks, coach: CallHost, watch: ConstructorParameters<typeof WatchBar>[0]) {
    ensureStyles();
    this.calls = new CallSheet(coach, 'nrl-mp-btn nrl-mp-wide');
    this.tactics = first;
    this.play = button('▶', () => hooks.toggle(), { class: 'nrl-mp-btn nrl-mp-play' });
    this.muteBtn = button('', () => hooks.mute(), { class: 'nrl-mp-btn' });
    // Big moments slowed: a choice of this device, so the panel keeps it itself.
    const slow = button('🎬', () => {
      slowMotion.toggle();
      slow.setAttribute('aria-pressed', String(slowMotion.on));
    }, { class: 'nrl-mp-btn' });
    slow.setAttribute('aria-label', 'Slow motion on big moments');
    slow.setAttribute('aria-pressed', String(slowMotion.on));
    slow.disabled = slowMotion.barred;
    this.speeds = CLUB_SPEEDS.map((s) => {
      const b = button(`×${s}`, () => hooks.speed(s), { class: 'nrl-mp-btn' });
      b.setAttribute('aria-label', `Speed ${s}`);
      return b;
    });
    const choice = <K extends string>(ids: readonly K[], names: Readonly<Record<K, string>>, pick: (id: K) => TeamTactics): HTMLButtonElement[] =>
      ids.map((id) => button(names[id], () => hooks.plan(pick(id)), { class: 'nrl-mp-btn nrl-mp-pick' }));
    this.offence = choice(OFFENCES, OFFENCE_NAMES, (offence) => ({ ...this.tactics, offence }));
    this.defence = choice(DEFENCES, DEFENCE_NAMES, (defence) => ({ ...this.tactics, defence }));
    this.five = el('div', { class: 'nrl-mp-five' });
    this.watchBar = new WatchBar(watch, { cls: 'nrl-mp-btn', sure: true });
    const exit = button('Save and exit', () => hooks.saveAndExit(), { class: 'nrl-mp-btn nrl-mp-wide' });
    exit.setAttribute('data-match-exit', '');
    const group = (label: string, row: readonly HTMLElement[]): HTMLElement =>
      el('div', { class: 'nrl-mp-group', attrs: { role: 'group', 'aria-label': label } }, el('span', { class: 'nrl-mp-label', text: label }), el('div', { class: 'nrl-mp-row' }, ...row));
    this.root = el('div', { class: 'nrl-mp', attrs: { 'data-match-panel': '' } },
      el('div', { class: 'nrl-mp-row' }, this.play, slow, this.muteBtn),
      el('div', { class: 'nrl-mp-row' }, ...this.speeds),
      this.watchBar.root,
      el('div', { class: 'nrl-mp-row' }, this.calls.button),
      group('Offence', this.offence), group('Defence', this.defence),
      el('div', { class: 'nrl-mp-group' }, el('span', { class: 'nrl-mp-label', text: 'On the floor' }), this.five),
      el('div', { class: 'nrl-mp-row nrl-mp-foot' }, exit));
    mount(this.root);
  }

  place(l: HoopsLayout): void {
    const s = this.root.style;
    s.left = `${l.panel.x}px`;
    s.top = `${l.panel.y}px`;
    s.width = `${l.panel.w}px`;
    s.height = `${l.panel.h}px`;
    s.fontSize = `${l.panelPx}px`;
    this.calls.place(l);
  }

  sync(v: MatchPanelView): void {
    this.calls.sync();
    this.watchBar.sync();
    const floor = v.men.filter((m) => m.place !== null).sort((a, b) => a.place! - b.place!)
      .map((m) => ({ name: m.name, pos: m.pos, fouls: m.fouls, trouble: m.trouble, legs: Math.round(m.legs / 5) * 5 }));
    const key = JSON.stringify([v.playing, v.go, v.speed, v.muted, v.tactics, floor]);
    if (key === this.last) return;
    this.last = key;
    this.tactics = v.tactics;
    this.play.textContent = v.playing ? '⏸' : v.go === 'Play' ? '▶' : `▶ ${v.go}`;
    this.play.toggleAttribute('data-waiting', v.go === 'Play on');
    this.play.setAttribute('aria-label', v.playing ? 'Pause' : v.go === 'Result' ? 'See the result' : v.go);
    this.muteBtn.textContent = v.muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-label', v.muted ? 'Sound on' : 'Mute');
    const press = (buttons: readonly HTMLButtonElement[], on: number): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === on)));
    press(this.speeds, CLUB_SPEEDS.indexOf(v.speed as ClubSpeed));
    press(this.offence, OFFENCES.indexOf(v.tactics.offence));
    press(this.defence, DEFENCES.indexOf(v.tactics.defence));
    this.five.replaceChildren(...floor.map((m) => {
      const bar = el('i');
      bar.style.width = `${m.legs}%`;
      return el('div', { class: 'nrl-mp-man', ...(m.legs < 35 ? { attrs: { 'data-tired': '' } } : {}) },
        el('span', { class: 'nrl-mp-pos', text: m.pos }), el('bdi', { text: m.name }),
        el('span', { class: 'nrl-mp-fouls', text: m.fouls ? `${m.fouls} foul${m.fouls === 1 ? '' : 's'}` : '', ...(m.trouble ? { attrs: { 'data-trouble': '' } } : {}) }),
        el('span', { class: 'nrl-mp-legs', attrs: { title: `Legs ${m.legs}%`, 'aria-label': `Legs ${m.legs}%`, role: 'img' } }, bar));
    }));
  }

  destroy(): void {
    this.watchBar.destroy();
    this.calls.destroy();
    this.root.remove();
  }
}

const STYLE_ID = 'nrl-match-panel-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.nrl-mp {
  position: fixed; box-sizing: border-box; z-index: 30; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; gap: 8px; padding: calc(8px + var(--nrl-safe-t)) calc(10px + var(--nrl-safe-r)) 8px 10px;
  /* A border and not padding, so a button being scrolled past never sits under the home bar. */
  border: 0 solid var(--nrl-navy); border-bottom-width: var(--nrl-safe-b);
  background: var(--nrl-navy); color: var(--nrl-text); font-family: var(--nrl-f-body);
}
.nrl-mp-row { display: flex; flex-wrap: wrap; gap: 5px; }
.nrl-mp-group { display: flex; flex-direction: column; gap: 4px; }
.nrl-mp-label { font-size: 0.75rem; font-weight: 600; color: var(--nrl-muted); }
.nrl-btn.nrl-mp-btn { flex: 1 1 auto; min-width: 40px; min-height: 40px; height: auto; padding: 2px 8px; border-radius: 9px; font-size: 0.8125rem; touch-action: manipulation; }
@media (pointer: coarse) { .nrl-btn.nrl-mp-btn { min-width: 44px; min-height: 44px; } }
.nrl-btn.nrl-mp-btn[aria-pressed="true"], .nrl-btn.nrl-mp-btn[data-waiting] { background: var(--nrl-accent); color: var(--nrl-on-accent); }
.nrl-btn.nrl-mp-play { flex: 1 0 45%; }
.nrl-mp .hl-row { display: flex; gap: 5px; }
.nrl-mp .hl-row .nrl-mp-btn { min-width: 0; padding: 2px; font-size: 0.75rem; letter-spacing: 0; text-transform: none; white-space: nowrap; }
.nrl-mp-five { display: flex; flex-direction: column; gap: 3px; }
.nrl-mp-man { display: grid; grid-template-columns: 2em minmax(0, 1fr) auto 46px; align-items: center; gap: 6px; font-size: 0.8125rem; }
.nrl-mp-man bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nrl-mp-pos, .nrl-mp-fouls { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-mp-fouls[data-trouble] { color: var(--nrl-neg); }
.nrl-mp-legs { height: 6px; border-radius: 3px; overflow: hidden; background: var(--nrl-line); }
.nrl-mp-legs > i { display: block; height: 100%; background: var(--nrl-pos); }
.nrl-mp-man[data-tired] .nrl-mp-legs > i { background: var(--nrl-neg); }
.nrl-mp-foot { margin-top: auto; }
`;
  document.head.appendChild(style);
}
