// src/match/hoops/lab/panel.ts — the basketball lab's DOM: the running feed of what just
// happened, in words, and the controls (seed and Go, play/pause, step, speeds, scrub,
// Flag and load a code, sound on or off). Thin: the state is HoopLabController's. It takes the panel
// rectangle the layout gives it, below the court upright and beside it on its side.
import { button, el, mount } from '../../../ui/dom';
import { RUN_SPEEDS, TICK_S } from '../../core/engine';
import { clockText, SIDE_CSS, SIDE_EDGE } from '../view/scoreboard';
import { HOOPS } from '../knobs';
import { flagParams, playParams, playShown, type HoopLabController, type HoopLabParams } from './controller';
import { WatchBar } from '../highlights/bar';
import type { Watch } from '../highlights/watch';
import { TOUCH_PX, type HoopsLayout } from '../view/layout';
import { CallSheet } from '../view/callSheet';
import { PLAY_IDS, PLAYS, type PlayId } from '../plays/book';
import { slowMotion } from '../view/moment';
import { parseTeamId } from '../sheets';
import { LAB_TEAMS, withTeam } from '../words/clubs';

export interface HoopLabPanelHooks {
  restart(params: HoopLabParams): void;
  notify(text: string): void;
  sound: { readonly muted: boolean; toggle(): void; hush(): void };
  watch: Watch;
}

const STYLE_ID = 'hoops-lab-styles';
/** Lines of the running feed. */
const FEED_LINES = 4;

/** The panel beside the court, CSS px: two lines of the feed, a line of buttons, and what is between and round them. */
const SIDE = { feed: 36, row: TOUCH_PX, gap: 5, pad: 8, wrap: 5 } as const;

/** How much of the panel beside the court its first `rows` rows of controls take: the play buttons, the speeds and the coach's calls take three lines, the rest one. */
export const sidePanelHeight = (rows: number): number => SIDE.feed + rows * SIDE.row + 2 * (SIDE.row + SIDE.wrap) + rows * SIDE.gap + SIDE.pad;

export class HoopLabPanel {
  private readonly root: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly readout: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly slowBtn: HTMLButtonElement;
  private readonly scrub: HTMLInputElement;
  private readonly speedBtns: HTMLButtonElement[];
  private readonly hint: HTMLElement;
  private readonly watchBar: WatchBar;
  private readonly calls: CallSheet | null;
  private scrubbing = false;
  private lastLen = -1;
  private lastTick = -1;

  constructor(private readonly ctrl: HoopLabController, private readonly hooks: HoopLabPanelHooks) {
    ensureStyles();
    const p = ctrl.params;
    this.feed = el('div', { class: 'hl-feed', attrs: { 'aria-live': 'polite' } });
    this.playBtn = button('▶', () => {
      ctrl.toggle();
      this.sync();
    }, { class: 'hl-btn' });
    const step = button('⏭', () => {
      ctrl.step();
      this.sync();
    }, { class: 'hl-btn' });
    step.title = 'Step one tick';
    this.playBtn.title = 'Play or pause';
    for (const b of [this.playBtn, step]) b.setAttribute('aria-label', b.title);
    this.speedBtns = RUN_SPEEDS.map((s) =>
      button(s < 1 ? (s === 0.25 ? '×¼' : '×½') : `×${s}`, () => {
        ctrl.setSpeed(s);
        this.sync();
      }, { class: 'hl-btn' }),
    );
    this.speedBtns.forEach((b, i) => b.setAttribute('data-speed', String(RUN_SPEEDS[i])));
    this.readout = el('span', { class: 'hl-readout' });
    this.muteBtn = button('', () => {
      hooks.sound.toggle();
      this.showMute();
    }, { class: 'hl-btn' });
    this.muteBtn.setAttribute('aria-label', 'Mute');
    this.showMute();
    this.slowBtn = button('🎬', () => {
      slowMotion.toggle();
      this.showSlow();
    }, { class: 'hl-btn' });
    this.showSlow();
    this.scrub = el('input', { class: 'hl-scrub', attrs: { type: 'range', min: '0', max: '1', value: '0', step: '1', title: 'Scrub' } });
    this.scrub.addEventListener('pointerdown', () => (this.scrubbing = true));
    this.scrub.addEventListener('input', () => {
      ctrl.seek(Number(this.scrub.value));
      this.sync();
    });
    this.scrub.addEventListener('change', () => (this.scrubbing = false));

    // Who plays whom: a new match of the same seed, each side keeping its rating and options.
    const team = (side: 'home' | 'away'): HTMLSelectElement => {
      const now = parseTeamId(p[side]).id;
      const known = LAB_TEAMS.some((t) => t.id === now) ? LAB_TEAMS : [{ id: now, name: now }, ...LAB_TEAMS];
      const pick = el('select', { class: 'hl-input hl-team', attrs: { 'aria-label': side === 'home' ? 'Home side' : 'Away side' } }, ...known.map((t) => el('option', { text: t.name, attrs: { value: t.id } })));
      pick.value = now;
      pick.addEventListener('change', () => hooks.restart({ ...p, [side]: withTeam(p[side], pick.value), tick: 0, note: '' }));
      return pick;
    };

    // Set plays: three in each side's book, or one of them, run by the home side every time down to be looked at.
    const plays = el(
      'select',
      { class: 'hl-input hl-team', attrs: { 'aria-label': 'Set plays' } },
      el('option', { text: 'No plays', attrs: { value: '' } }),
      el('option', { text: 'Both run plays', attrs: { value: 'plays' } }),
      ...PLAY_IDS.map((id) => el('option', { text: PLAYS[id].name, attrs: { value: id } })),
    );
    plays.value = playShown(p);
    plays.addEventListener('change', () => hooks.restart(playParams(p, plays.value as PlayId | 'plays' | '')));

    const seed = el('input', { class: 'hl-input hl-seed', attrs: { type: 'number', min: '1', step: '1', value: String(p.seed), title: 'Seed', inputmode: 'numeric' } });
    const go = button('Go', () => {
      const s = Math.max(1, Math.floor(Number(seed.value) || 1));
      hooks.restart({ ...p, seed: s, tick: 0, note: '' });
    }, { class: 'hl-btn' });
    // Beside the court there is room for the picture and not the word.
    const pictured = (picture: string, word: string, press: () => void): HTMLButtonElement => {
      const b = button('', press, { class: 'hl-btn' });
      b.append(picture, el('span', { class: 'hl-word', text: ` ${word}` }));
      b.setAttribute('aria-label', word);
      return b;
    };
    const dice = pictured('🎲', 'New', () => {
      seed.value = String(1 + Math.floor(Math.random() * 999_999));
      go.click();
    });
    dice.title = 'A new match on a random seed';
    const again = button('⟲', () => {
      ctrl.seek(0);
      ctrl.play();
      this.sync();
    }, { class: 'hl-btn' });
    again.title = 'Restart this match from the tip';
    const flag = pictured('⚑', 'Flag', () => {
      // The prompt stops the page, and with it whatever would tell the crowd to stop.
      hooks.sound.hush();
      const note = window.prompt('What did you see? (one line)', '') ?? '';
      const code = ctrl.flag(note);
      void copyText(code).then((ok) => hooks.notify(ok ? `Flag copied: ${code.slice(0, 28)}…` : `Flag: ${code}`));
    });
    flag.title = 'Copy a code for this moment';
    const codeIn = el('input', { class: 'hl-input hl-code', attrs: { type: 'text', placeholder: 'paste hoops1:… code', spellcheck: 'false' } });
    const load = button('Load', () => {
      const f = flagParams(codeIn.value);
      if (!f) return hooks.notify('Not a valid Flag code');
      hooks.restart(f);
    }, { class: 'hl-btn' });

    this.calls = p.reel || !ctrl.side ? null : new CallSheet({
      runner: ctrl.runner, side: ctrl.side, plan: () => ctrl.plan(), team: () => ctrl.team(), plays: () => ctrl.plays(), made: () => ctrl.made(),
      make: (call) => {
        ctrl.make(call);
        hooks.watch.called();
      },
    }, 'hl-btn hl-call', true);

    // A Flag is a moment of a match; the reel isn't one.
    if (p.reel) flag.disabled = true;
    const reel = button(p.reel ? 'Match' : 'Dunks', () => {
      const { reel: on, ...match } = p;
      hooks.restart({ ...match, ...(on ? {} : { reel: 'all' }), tick: 0, note: '' });
    }, { class: 'hl-btn' });
    reel.title = p.reel ? 'Back to the match' : 'Every dunk and alley-oop, one after another';

    this.root = el(
      'div',
      { class: 'hl-panel' },
      this.feed,
      (this.watchBar = new WatchBar(hooks.watch)).root,
      el('div', { class: 'hl-row hl-plays' }, this.playBtn, step, again, ...this.speedBtns, ...(this.calls ? [this.calls.button] : [])),
      el('div', { class: 'hl-row hl-scrubrow' }, this.scrub, this.readout, this.slowBtn, this.muteBtn),
      el('div', { class: 'hl-row hl-teams' }, team('home'), el('span', { text: 'v' }), team('away'), plays),
      el('div', { class: 'hl-row hl-line1' }, el('span', { class: 'hl-word', text: 'Seed' }), seed, go, dice, flag),
      el('div', { class: 'hl-row hl-line1' }, codeIn, load, reel),
      (this.hint = el('div', { class: 'hl-hint', text: p.note ? `Flag note: ${p.note}` : `M2 · ${ctrl.runner.cur.clock.quarters} × ${clockText(HOOPS.clock.quarter)} · ⚑ what you can't follow` })),
    );
    mount(this.root);
    this.sync();
  }

  /** Sit in the layout's panel rectangle. */
  place(l: HoopsLayout): void {
    const s = this.root.style;
    s.left = `${l.panel.x}px`;
    s.top = `${l.panel.y}px`;
    s.width = `${l.panel.w}px`;
    s.height = `${l.panel.h}px`;
    s.fontSize = `${l.panelPx}px`;
    this.root.setAttribute('data-orient', l.orientation);
    this.hint.style.fontSize = `${l.hintPx}px`;
    this.calls?.place(l);
  }

  /** Refresh readouts (every frame). Returns the runner it shows, for the scoreboard beside it. */
  sync(): HoopLabController['runner'] {
    const r = this.ctrl.runner;
    this.watchBar.sync();
    this.calls?.sync();
    const label = r.playing ? '❚❚' : '▶';
    if (this.playBtn.textContent !== label) this.playBtn.textContent = label;
    for (const b of this.speedBtns) b.toggleAttribute('data-active', Number(b.getAttribute('data-speed')) === r.speed);
    if (r.tick !== this.lastTick) {
      this.lastTick = r.tick;
      this.readout.textContent = `${(r.tick * TICK_S).toFixed(1)}s`;
      if (!this.scrubbing) {
        this.scrub.max = String(Math.max(1, r.maxTick));
        this.scrub.value = String(r.tick);
      }
    }
    if (r.history.length !== this.lastLen) {
      this.lastLen = r.history.length;
      const lines = this.ctrl.feed(FEED_LINES);
      // Each line carries its side's colour, so "#13" on either side reads apart.
      this.feed.replaceChildren(...lines.map((l, i) => el('div', { class: `hl-line hl-${l.side}${i === 0 ? ' hl-new' : ''}`, text: l.text })));
    }
    return r;
  }

  private showSlow(): void {
    const { on, barred } = slowMotion;
    this.slowBtn.disabled = barred;
    this.slowBtn.title = barred ? 'Slow motion is off: this device asks for less motion' : `Slow motion on big moments is ${on ? 'on' : 'off'}`;
    this.slowBtn.setAttribute('aria-label', 'Slow motion');
    this.slowBtn.setAttribute('aria-pressed', String(on));
    this.slowBtn.toggleAttribute('data-active', on);
  }

  private showMute(): void {
    const { muted } = this.hooks.sound;
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.title = muted ? 'Sound is off' : 'Sound is on';
    this.muteBtn.setAttribute('aria-pressed', String(muted));
  }

  destroy(): void {
    this.calls?.destroy();
    this.root.remove();
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
/* The lab owns the page: no rubber-band scroll, no double-tap zoom, no text selection off a long press. */
html, body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
#game-root canvas { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.hl-panel {
  position: fixed; box-sizing: border-box; z-index: 30; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; gap: 6px; padding: ${SIDE.pad}px calc(10px + env(safe-area-inset-right, 0px)) ${SIDE.pad}px 10px;
  /* A border and not padding, so a row being scrolled past never shows, or takes a tap, under the home bar. */
  border: 0 solid #141a2c; border-bottom-width: env(safe-area-inset-bottom, 0px);
  background: #141a2c; color: #fff; font-family: sans-serif; line-height: 1.25;
}
.hl-feed { flex: 0 0 auto; display: flex; flex-direction: column; gap: 2px; min-height: 5.2em; }
.hl-line { color: #aab4d0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-left: 4px solid transparent; padding-left: 6px; }
.hl-line.hl-home { border-left-color: ${SIDE_CSS.home}; }
.hl-line.hl-away { border-left-color: ${SIDE_CSS.away}; }
.hl-line.hl-home, .hl-line.hl-away { box-shadow: inset 1px 0 0 ${SIDE_EDGE}; }
.hl-line.hl-new { color: #fff; font-weight: 700; }
.hl-row { flex: 0 0 auto; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.hl-panel .hl-btn {
  font: inherit; font-weight: 700; min-height: ${TOUCH_PX}px; min-width: ${TOUCH_PX}px; padding: 2px 9px; border-radius: 9px;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none;
}
.hl-panel .hl-btn:active { transform: translateY(1px); filter: brightness(0.9); }
.hl-panel .hl-btn[data-active] { outline: 2px solid #ffe14d; }
.hl-readout { flex: 0 0 auto; min-width: 3.6em; text-align: right; font-variant-numeric: tabular-nums; color: #c9d1ea; }
.hl-scrub { flex: 1 1 ${TOUCH_PX}px; width: auto; min-width: ${TOUCH_PX}px; margin: 0; accent-color: #ffe14d; min-height: ${TOUCH_PX}px; touch-action: pan-x; }
/* Eight across a phone upright. */
.hl-panel[data-orient='portrait'] .hl-plays { gap: 2px; }
.hl-panel[data-orient='landscape'] .hl-btn { padding: 2px 7px; }
.hl-panel .hl-call { flex: 1 1 90px; min-width: 0; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; letter-spacing: 0; text-transform: none; }
.hl-panel .hl-call[hidden] { display: none; }
/* 16px or more: iOS Safari zooms the page into any smaller field it focuses. */
.hl-input { font: inherit; font-size: max(16px, 1em); border: 1px solid #2c3a66; border-radius: 6px; background: #1b264a; color: #fff; padding: 4px 6px; min-width: 0; min-height: ${TOUCH_PX}px; box-sizing: border-box; }
.hl-seed { width: 6em; }
.hl-code { flex: 1 1 8em; }
.hl-teams { flex-wrap: nowrap; }
.hl-team { flex: 1 1 0; text-overflow: ellipsis; }
.hl-hint { color: #8a96b8; }
/* Beside the court: everything that plays the match is on it at once (sidePanelHeight); the sides, the seed, the codes and the reel are a scroll below. */
.hl-panel[data-orient='landscape'] { gap: ${SIDE.gap}px; }
.hl-panel[data-orient='landscape'] .hl-feed { min-height: 0; height: ${SIDE.feed}px; overflow: hidden; }
.hl-panel[data-orient='landscape'] .hl-line:nth-child(n + 3) { display: none; }
.hl-panel[data-orient='landscape'] .hl-word { display: none; }
.hl-panel[data-orient='landscape'] .hl-line1 .hl-input { flex: 1 1 0; min-width: ${TOUCH_PX}px; }
.hl-panel[data-orient='landscape'] .hl-hint { white-space: nowrap; overflow: hidden; text-overflow: ellipsis;}`;
  document.head.appendChild(style);
}
