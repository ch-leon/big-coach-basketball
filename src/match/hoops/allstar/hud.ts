// src/match/hoops/allstar/hud.ts — everything round the court in an All-Star contest: who is up
// and the clock on the strip, and in the panel the four men and their scores, the coach's
// choice, the judges' cards or the racks, and the ways out. The words are words.ts's; the scene
// owns the contest and this only asks and shows.
import { button, el, mount } from '../../../ui/dom';
import type { HoopsLayout } from '../view/layout';
import type { StarSetup } from './contest';
import type { DunkTurn } from './dunks';
import { ALLSTAR, type Pace, type Tier } from './knobs';
import type { DunkShow, ThreeShow } from './show';
import { favouriteSpot, PACES, type ThreePick } from './threes';
import { EVENT_NAMES, goWords, moveName, oddsWords, ordinal, PACE_NAMES, paceWords, RACK_NAMES, rackWords, scoreWords, type StarEvent } from './words';

/** A man in the field as the panel names him. */
export interface StarName {
  name: string;
  club: string;
}
export interface StarHudHooks {
  /** A choice made. False when it could not be kept: it stays open to him. */
  dunk(tier: Tier): boolean;
  threes(pick: ThreePick): boolean;
  skip(): void;
  mute(): void;
  leave(): void;
}
/** How it came out, for the card at the end. */
export interface StarResult {
  places: readonly number[];
  totals: readonly number[];
  /** What it was worth to the club, a line each. */
  prizes: readonly string[];
}
export interface HudFacts {
  event: StarEvent;
  names: readonly StarName[];
  ours: number | null;
  muted: boolean;
  result: StarResult | null;
}

const TIER_NAMES: Readonly<Record<Tier, string>> = { easy: 'Safe', mid: 'Solid', hard: 'Showtime' };

export class StarHud {
  private readonly strip = el('div', { class: 'as-strip', attrs: { role: 'status' } });
  private readonly table = el('div', { class: 'as-table' });
  private readonly body = el('div', { class: 'as-body' });
  private readonly foot = el('div', { class: 'as-foot' });
  private readonly root = el('div', { class: 'as-panel', attrs: { 'data-all-star': '' } }, this.table, this.body, this.foot);
  private readonly mute: HTMLButtonElement;
  private readonly skip: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;
  private last = { strip: '', table: '', body: '', foot: '' };
  private want: ThreePick | null = null;

  constructor(private readonly hooks: StarHudHooks) {
    ensureStyles();
    this.skip = button('Skip', () => hooks.skip(), { class: 'as-btn' });
    this.skip.setAttribute('data-all-star-skip', '');
    this.mute = button('', () => hooks.mute(), { class: 'as-btn as-mute' });
    this.leave = button('', () => hooks.leave(), { class: 'as-btn' });
    this.leave.setAttribute('data-all-star-leave', '');
    this.foot.append(this.skip, this.leave, this.mute);
    mount(this.strip);
    mount(this.root);
  }

  place(l: HoopsLayout): void {
    const at = (e: HTMLElement, r: HoopsLayout['board'], px: number): void => {
      e.style.left = `${r.x}px`;
      e.style.top = `${r.y}px`;
      e.style.width = `${r.w}px`;
      e.style.height = `${r.h}px`;
      e.style.fontSize = `${px}px`;
    };
    at(this.strip, l.board, l.boardPx);
    at(this.root, l.panel, l.panelPx);
    this.root.setAttribute('data-orient', l.orientation);
  }

  destroy(): void {
    this.strip.remove();
    this.root.remove();
  }

  /** Redraw a part only when what it says has changed. */
  private show(part: keyof StarHud['last'], key: unknown, draw: () => void): void {
    const k = JSON.stringify(key);
    if (k === this.last[part]) return;
    this.last[part] = k;
    draw();
  }

  private common(f: HudFacts, up: number, scores: readonly (number | null)[], live: number | null): void {
    // Best first, whoever is still to go last.
    const men = f.names.map((_, m) => m);
    const order = f.result ? f.result.places : men.sort((a, b) => (scores[b] ?? -1) - (scores[a] ?? -1) || a - b);
    const shown = f.result ? f.result.totals : scores;
    this.show('table', [order, shown, live, up, !!f.result], () => {
      this.table.replaceChildren(...order.map((m, place) => {
        const s = m === up && live !== null && !f.result ? live : shown[m];
        return el('div', { class: `as-row${m === f.ours ? ' as-ours' : ''}${m === up && !f.result ? ' as-up' : ''}` },
          el('span', { class: 'as-place', text: f.result ? ordinal(place) : m === up ? '▸' : '' }),
          el('span', { class: 'as-name' }, el('b', { text: f.names[m]!.name }), el('small', { text: f.names[m]!.club })),
          el('span', { class: 'as-score', text: s === null || s === undefined ? '–' : String(s) }));
      }));
    });
    this.show('foot', [f.muted, !!f.result], () => {
      this.skip.hidden = !!f.result;
      this.leave.textContent = f.result ? 'Back to the club' : 'Save and exit';
      this.leave.classList.toggle('as-main', !!f.result);
      this.mute.textContent = f.muted ? '🔇' : '🔊';
      this.mute.setAttribute('aria-label', f.muted ? 'Sound on' : 'Sound off');
    });
  }

  private head(event: StarEvent, where: string, right: string, urgent = false): void {
    this.show('strip', [where, right, urgent], () => {
      this.strip.replaceChildren(
        el('span', { class: 'as-title' }, el('b', { text: EVENT_NAMES[event] }), el('small', { text: where })),
        el('span', { class: `as-clock${urgent ? ' as-urgent' : ''}`, text: right }));
    });
  }

  private result(f: HudFacts): void {
    const r = f.result!;
    const won = r.places[0]!;
    this.head(f.event, 'All over', '');
    this.show('body', ['result', r], () => {
      const ours = f.ours === null ? -1 : r.places.indexOf(f.ours);
      this.body.replaceChildren(el('div', { class: 'as-result', attrs: { 'data-all-star-result': String(ours) } },
        el('h2', { text: ours === 0 ? `${f.names[won]!.name} wins it!` : `${f.names[won]!.name} wins.` }),
        ...(ours > 0 ? [el('p', { text: `${f.names[f.ours!]!.name} came ${ordinal(ours)}.` })] : []),
        ...r.prizes.map((p) => el('p', { class: 'as-prize', text: p }))));
    });
  }

  syncDunks(show: DunkShow, f: HudFacts): void {
    const { contest: c, current } = show;
    const marked = c.goes.slice(0, show.marked);
    const scores = f.names.map((_, m) => {
      const his = marked.filter((g) => g.man === m && g.score !== null);
      return his.length ? his.reduce((a, g) => a + g.score!, 0) : null;
    });
    this.common(f, show.man, scores, null);
    if (f.result) return this.result(f);
    const round = current?.round ?? c.waiting?.round ?? 0;
    this.head('dunk', `Round ${round + 1} of ${ALLSTAR.dunk.rounds}`, f.names[show.man]!.name);
    const turn = !current && c.waiting;
    if (turn) return this.choose(turn, f);
    if (!current) return;
    const cards = show.part === 'after' && show.marked > show.index;
    this.show('body', ['go', show.index, show.part === 'after', cards], () => {
      const { pick } = current;
      this.body.replaceChildren(el('div', { class: 'as-go' },
        el('small', { text: `${f.names[current.man]!.name}${current.go ? ', second go' : ''}` }),
        el('b', { class: 'as-move', text: moveName(pick.move) }),
        cards && current.score !== null
          ? el('div', { class: 'as-cards', attrs: { 'aria-label': `The judges give it ${current.score}` } }, ...current.cards.map((n) => el('span', { text: String(n) })), el('b', { text: String(current.score) }))
          : el('p', { text: show.part === 'after' && current.score === null ? '' : oddsWords(pick.chance) + '.' }),
        show.part === 'after' && (cards || current.score === null) ? el('p', { text: goWords(current) }) : ''));
    });
  }

  private choose(turn: DunkTurn, f: HudFacts): void {
    this.show('body', ['choose', turn], () => {
      const pick = (tier: Tier): void => {
        if (this.hooks.dunk(tier)) for (const b of this.body.querySelectorAll('button')) b.disabled = true;
      };
      this.body.replaceChildren(
        el('h2', { text: turn.go ? 'Missed. One more go, for less.' : `What's ${f.names[turn.man]!.name} got?` }),
        el('div', { class: 'as-picks' }, ...turn.options.map((o) => {
          const b = button('', () => pick(o.tier), { class: `as-pick as-${o.tier}` });
          b.setAttribute('data-dunk-pick', o.tier);
          b.append(el('small', { text: TIER_NAMES[o.tier] }), el('b', { text: moveName(o.move) }), el('span', { text: `${oddsWords(o.chance)}: ${scoreWords(o)}` }));
          return b;
        })));
    });
  }

  syncThrees(show: ThreeShow, f: HudFacts, setup: StarSetup): void {
    const { contest: c, current } = show;
    const scores = f.names.map((_, m) => {
      const k = c.rounds.findIndex((r) => r.man === m);
      return k >= 0 && k < show.index ? c.rounds[k]!.score : null;
    });
    const down = show.down;
    const live = current && show.part !== 'podium' ? down.reduce((a, b) => a + b.points, 0) : null;
    this.common(f, show.man, scores, live);
    if (f.result) return this.result(f);
    const left = Math.max(0, ALLSTAR.threes.clock - show.clock);
    this.head('threes', f.names[show.man]!.name, left < 10 ? left.toFixed(1) : String(Math.ceil(left)), left < 10);
    if (!current) {
      if (c.waiting) this.askThrees(f, setup);
      return;
    }
    const racks = Array.from({ length: ALLSTAR.threes.racks }, (_, r) => current.balls.filter((b) => b.rack === r).map((b) => {
      const done = down.includes(b);
      return (b.money ? 'm' : 'p') + (!done ? '?' : b.made ? '1' : '0');
    }));
    this.show('body', ['racks', racks, show.index], () => {
      this.body.replaceChildren(el('div', { class: 'as-racks' }, ...racks.map((balls) =>
        el('div', { class: 'as-rack' }, ...balls.map((b) => el('i', { class: `${b[0] === 'm' ? 'as-money' : ''} ${b[1] === '1' ? 'as-in' : b[1] === '0' ? 'as-out' : ''}` }))))),
      el('p', { class: 'as-key' }, el('i', { class: 'as-money as-in' }), ' Money ball: worth 2'));
    });
  }

  private askThrees(f: HudFacts, { seed, field, ours }: StarSetup): void {
    const man = field[ours!]!;
    const want = (this.want ??= { rack: favouriteSpot(seed, ours!), pace: 'steady' });
    this.show('body', ['threes', want], () => {
      const set = (p: Partial<ThreePick>): void => {
        this.want = { ...want, ...p };
        this.askThrees(f, { seed, field, ours });
      };
      const pick = (label: string, on: boolean, p: Partial<ThreePick>, attr: string, value: string, title: string): HTMLButtonElement => {
        const b = button(label, () => set(p), { class: 'as-btn as-tog' });
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute(attr, value);
        b.setAttribute('aria-label', title);
        return b;
      };
      const go = button('Start the clock', () => {
        go.disabled = this.hooks.threes(want);
      }, { class: 'as-btn as-main' });
      go.setAttribute('data-threes-go', '');
      this.body.replaceChildren(
        el('h2', { text: 'Where\'s the money rack?' }),
        el('div', { class: 'as-togs' }, ...RACK_NAMES.map((n, r) => pick(String(r + 1), want.rack === r, { rack: r }, 'data-money-rack', String(r), n))),
        el('p', {}, el('b', { text: `${RACK_NAMES[want.rack]}. ` }), rackWords(seed, ours!, man, want.rack, want.pace)),
        el('div', { class: 'as-togs' }, ...PACES.map((p: Pace) => pick(PACE_NAMES[p], want.pace === p, { pace: p }, 'data-pace', p, PACE_NAMES[p]))),
        el('p', { text: paceWords(man, want.pace) }), go);
    });
  }
}

const STYLE_ID = 'hoops-all-star-styles';
const COLOURS = { money: '#46e0d0', ball: '#e8822e', ours: '#ffe14d', bad: '#ff6a5c' } as const;
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const { money, ball, ours, bad } = COLOURS;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.as-strip, .as-panel { position: fixed; box-sizing: border-box; z-index: 30; pointer-events: auto; background: rgba(13, 18, 34, 0.97); color: #fff; font-family: sans-serif; line-height: 1.25; }
.as-strip { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 12px; }
.as-title { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; min-width: 0; }
.as-title small { color: #c9d1ea; font-size: 0.75em; }
.as-clock { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-urgent { color: ${bad}; }
.as-panel { display: flex; flex-direction: column; gap: 6px; padding: 8px 12px; padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px)); padding-right: calc(12px + env(safe-area-inset-right, 0px)); }
.as-panel button { min-width: 0; text-transform: none; letter-spacing: 0; white-space: normal; box-shadow: none; }
.as-row { display: flex; align-items: center; gap: 6px; padding: 2px 6px; border-radius: 6px; }
.as-row.as-up { background: #26304f; }
.as-row.as-ours b { color: ${ours}; }
.as-place { width: 2em; color: #c9d1ea; }
.as-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-name small { margin-left: 6px; color: #aab4d2; }
.as-score { font-weight: 700; font-size: 1.2em; font-variant-numeric: tabular-nums; }
.as-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; border-top: 1px solid #26304f; padding-top: 6px; }
.as-body h2 { margin: 0 0 4px; font-size: 1.15em; }
.as-body p { margin: 3px 0; color: #dfe5f7; }
.as-picks { display: flex; flex-direction: column; gap: 6px; }
.as-pick { display: flex; flex-direction: column; text-align: left; min-height: 48px; padding: 5px 10px; border: 0; border-left: 5px solid; border-radius: 8px; background: #26304f; color: #fff; font: inherit; touch-action: manipulation; }
.as-pick small { color: #c9d1ea; }
.as-pick b { font-size: 1.1em; }
.as-easy { border-left-color: #7ddc8a; }
.as-mid { border-left-color: ${ours}; }
.as-hard { border-left-color: ${bad}; }
.as-go { display: flex; flex-direction: column; }
.as-move { font-size: 1.4em; }
.as-cards { display: flex; align-items: center; gap: 5px; margin-top: 6px; }
.as-cards span { min-width: 1.6em; padding: 5px 0; text-align: center; font-weight: 700; font-size: 1.3em; color: #191629; background: #fff6df; border-radius: 4px; }
.as-cards b { margin-left: 8px; font-size: 1.8em; color: ${ours}; }
.as-racks { display: flex; justify-content: space-between; gap: 3px; }
.as-rack { display: flex; gap: 1px; flex: 1; max-width: 80px; justify-content: center; }
.as-panel i { display: inline-block; width: 8px; height: 8px; box-sizing: border-box; border-radius: 50%; border: 2px solid ${ball}; }
.as-panel i.as-money { border-color: ${money}; }
.as-panel i.as-in { background: ${ball}; }
.as-panel i.as-money.as-in { background: ${money}; }
.as-panel i.as-out { opacity: 0.3; }
.as-key { font-size: 0.93em; }
.as-togs { display: flex; gap: 5px; margin: 4px 0; }
.as-btn { flex: 1; min-height: 44px; padding: 2px 8px; border: 0; border-radius: 8px; background: #26304f; color: #fff; font: inherit; font-weight: 700; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.as-btn[hidden] { display: none; }
.as-tog { min-height: 40px; }
.as-tog[aria-pressed="true"] { background: #fff6df; color: #191629; }
.as-main { background: #ff8540; color: #191629; }
.as-body .as-main { position: sticky; bottom: 0; width: 100%; }
.as-pick:active, .as-btn:active { filter: brightness(1.2); }
.as-pick:disabled, .as-btn:disabled { opacity: 0.5; }
.as-mute { flex: 0 0 44px; }
.as-foot { display: flex; gap: 6px; }
.as-foot [data-all-star-skip] { flex: 0.6; }
.as-panel[data-orient="landscape"] .as-row { padding: 0 6px; }
.as-panel[data-orient="landscape"] .as-pick { min-height: 44px; padding: 3px 8px; line-height: 1.15; }
.as-panel[data-orient="landscape"] .as-pick small { display: none; }
.as-panel[data-orient="landscape"] .as-picks { gap: 4px; }
.as-panel[data-orient="landscape"] .as-body { padding-top: 3px; line-height: 1.15; }
.as-panel[data-orient="landscape"] .as-body h2 { margin-bottom: 0; }
.as-panel[data-orient="landscape"] .as-body p { margin: 1px 0; }
.as-panel[data-orient="landscape"] .as-togs { margin: 2px 0; }
.as-panel[data-orient="landscape"] { gap: 4px; padding-top: 5px; }
.as-prize { font-weight: 700; }`;
  document.head.appendChild(style);
}
