// src/match/hoops/view/callSheet.ts — the coach's calls (spec §8): one button that is always there, and
// the card it opens over the panel. The match waits while he chooses. The words and what can be
// pressed come from a pure model of the snapshot, so they are tested without a browser. It knows
// the match by its host: the lab and the club's match each keep the calls their own way.
import { button, el, mount } from '../../../ui/dom';
import type { Runner } from '../../core/engine';
import { CALL_NAMES, cannotCall, LIVE_CALLS, lookAt, type CallInput, type LiveCall } from '../calls';
import { otherSide, type Side } from '../court';
import { PLAYS, type PlayId } from '../plays/book';
import { chosen, guarding, matchUpsText, OWN_MEN, putOn, type MatchUps } from '../matchups';
import { POSITIONS, type HoopsTeamSheet, type PlanChange } from '../sheets';
import type { HoopsSnapshot, ManView } from '../snapshot';
import { DEFENCES, DEFENCE_NAMES, OFFENCES, OFFENCE_NAMES, type Defence, type Offence } from '../tactics';
import type { HoopsLayout } from './layout';

type Call = LiveCall | 'timeout';

/** What each does, in a line. */
export const CALL_BLURB: Readonly<Record<Call, string>> = {
  inside: 'A shot at the rim, this trip',
  three: 'A three, this trip',
  pace: 'Run, for three trips',
  press: 'Full court, for their next two',
  double: 'Two men on one, for three trips',
  clear: 'One man, on his own',
  hold: 'Wait, then shoot late',
  foul: 'Send them to the line, quickly',
  timeout: 'Rest a little, change things, call a play',
};

export interface CallChoice {
  call: Call;
  name: string;
  /** What it does, or why it cannot be made now. */
  line: string;
  /** Left this half. */
  left: number;
  ok: boolean;
}
export interface CallMenu {
  /** On the button. */
  label: string;
  /** Under the card's heading. */
  left: string;
  choices: CallChoice[];
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What `side`'s coach can do now. `made` are his calls on this tick, which the match takes as it moves on. Null when he has none to make. */
export function callMenu(s: HoopsSnapshot, side: Side, made: readonly Pick<CallInput, 'call'>[] = []): CallMenu | null {
  const c = s.calls[side];
  if (!c) return null;
  const look = lookAt(s);
  const asked = made.find((m) => m.call !== 'timeout');
  const stop = c.asked !== null || made.some((m) => m.call === 'timeout');
  const choices = (['timeout', ...LIVE_CALLS] as const).map((call): CallChoice => {
    const why = call === 'timeout' ? (stop ? 'It is coming' : null) : asked ? `${CALL_NAMES[asked.call as LiveCall]} is next` : null;
    const no = why ?? cannotCall(look, side, call, 'any');
    const left = call === 'timeout' ? c.timeouts : Math.max(0, Math.min(c.live, c.allow.each - c.used[call]));
    return { call, name: call === 'timeout' ? 'Timeout' : CALL_NAMES[call], line: no ?? CALL_BLURB[call], left, ok: no === null };
  });
  const on = asked ? CALL_NAMES[asked.call as LiveCall] : c.active ? CALL_NAMES[c.active.call] : null;
  return {
    label: stop ? 'Timeout coming' : on ?? `Make a call (${c.live + c.timeouts})`,
    left: `${count(c.live, 'call')} and ${count(c.timeouts, 'timeout')} left this half`,
    choices,
  };
}

/** Who can be picked for a place in a timeout: whoever holds it first, then the rest of the ten who can still play. */
export function fiveChoices(men: readonly ManView[], side: Side): { now: number[]; can: ManView[] } {
  const can = men.filter((m) => m.side === side && !m.out && !m.hurt);
  const now = [0, 1, 2, 3, 4].map((slot) => men.find((m) => m.side === side && m.place !== null && m.place % 5 === slot)?.id ?? -1);
  return { now, can };
}

/** `five` with `man` put in `slot`; the man he replaces takes his place if he was in another. */
export function swapIn(five: readonly number[], slot: number, man: number): number[] {
  const from = five.indexOf(man);
  return five.map((m, i) => (i === slot ? man : i === from ? five[slot]! : m));
}

export interface CallHost {
  readonly runner: Runner<HoopsSnapshot>;
  /** The coach's side. */
  readonly side: Side;
  /** What his side runs now. */
  plan(): { offence: Offence; defence: Defence };
  /** His ten, as they were picked. */
  team(): Pick<HoopsTeamSheet, 'players' | 'bench'>;
  /** The set plays he can call for. */
  plays(): readonly PlayId[];
  /** Calls made on this tick. */
  made(): readonly CallInput[];
  /** Make it, on this tick. */
  make(call: Omit<CallInput, 'tick' | 'side'>): void;
  /** The match goes on from the card, if that takes more than the runner's play. */
  play?(): void;
}

/** What he has picked in a timeout so far. */
interface Draft {
  was: { offence: Offence; defence: Defence };
  plan: { offence: Offence; defence: Defence };
  five: readonly number[];
  matchUps: MatchUps;
  /** The set play to run next. */
  play: PlayId | 'none';
}

export class CallSheet {
  /** For the panel. */
  readonly button: HTMLButtonElement;
  private readonly card: HTMLElement;
  private open = false;
  private wasPlaying = false;
  private last = '';

  /** `short`: the button has little room. */
  constructor(private readonly host: CallHost, cls: string, private readonly short = false) {
    ensureStyles();
    this.button = button('', () => this.show(), { class: cls });
    this.button.setAttribute('data-calls', '');
    this.card = el('div', { class: 'cs-card', attrs: { role: 'dialog', 'aria-label': 'Make a call' } });
    this.card.hidden = true;
    this.card.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    mount(this.card);
    this.sync();
  }

  private menu(): CallMenu | null {
    return callMenu(this.host.runner.cur, this.host.side, this.host.made());
  }

  place(l: HoopsLayout): void {
    const s = this.card.style;
    s.left = `${l.panel.x}px`;
    s.top = `${l.panel.y}px`;
    s.width = `${l.panel.w}px`;
    s.height = `${l.panel.h}px`;
  }

  /** Once a frame. */
  sync(): void {
    const m = this.menu();
    const { finished } = this.host.runner;
    const key = `${m?.label}|${finished}`;
    if (key === this.last) return;
    this.last = key;
    this.button.hidden = !m;
    this.button.disabled = finished;
    this.button.textContent = `📣 ${(this.short && m?.label.replace('Make a call', 'Call')) || (m?.label ?? '')}`;
    if (finished && this.open) this.close();
  }

  private show(): void {
    if (this.open) return;
    this.wasPlaying = this.host.runner.playing;
    this.host.runner.pause();
    this.open = true;
    this.card.hidden = false;
    this.list();
  }

  private close(play = this.wasPlaying): void {
    this.open = false;
    this.card.hidden = true;
    if (play && !this.host.runner.finished) {
      if (this.host.play) this.host.play();
      else this.host.runner.play();
    }
    this.sync();
    this.button.focus?.({ preventScroll: true });
  }

  private make(call: Omit<CallInput, 'tick' | 'side'>): void {
    this.host.make(call);
    // Made to be seen: the match goes on, though it was standing still.
    this.close(true);
  }

  /** The card, with its heading, a line under it, what is on it and the ways back. */
  private fill(title: string, line: string, body: readonly HTMLElement[], foot: readonly HTMLElement[]): void {
    this.card.replaceChildren(el('div', { class: 'cs-head' }, el('strong', { text: title }), el('span', { text: line })), el('div', { class: 'cs-body' }, ...body), el('div', { class: 'cs-foot' }, ...foot));
    this.card.scrollTop = 0;
    (this.card.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private option(name: string, line: string, press: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
    const b = button('', press, { class: 'cs-btn' });
    b.append(el('b', { text: name }), el('small', { text: line }));
    for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
    return b;
  }

  private list(): void {
    const m = this.menu();
    if (!m) return this.close();
    const back = button('Back to the match', () => this.close(), { class: 'cs-btn cs-wide' });
    this.fill('Make a call', m.left, m.choices.map((c) => {
      const press = (): void => (c.call === 'timeout' ? this.timeout() : c.call === 'double' || c.call === 'clear' ? this.who(c.call) : this.make({ call: c.call }));
      const b = this.option(`${c.name} (${c.left})`, c.line, press, { 'data-call': c.call });
      b.disabled = !c.ok;
      return b;
    }), [back]);
  }

  private who(call: 'double' | 'clear'): void {
    const { cur } = this.host.runner;
    const side = call === 'double' ? otherSide(this.host.side) : this.host.side;
    const five = cur.players.filter((p) => p.side === side).sort((a, b) => a.slot - b.slot);
    this.fill(CALL_NAMES[call], call === 'double' ? 'Which of theirs?' : 'Which of yours?',
      five.map((p) => this.option(p.name || `Number ${p.num}`, `${p.pos} · ${p.num}`, () => this.make({ call, man: p.man }), { 'data-man': String(p.man) })),
      [button('Back', () => this.list(), { class: 'cs-btn cs-wide' })]);
  }

  private timeout(draft = this.draft()): void {
    const { men } = this.host.runner.cur;
    const { now, can } = fiveChoices(men, this.host.side);
    let { five, plan, play } = draft;
    const { was } = draft;
    const keep = (): Draft => ({ ...draft, five, plan, play });
    const row = <K extends string>(label: string, ids: readonly K[], names: Readonly<Record<K, string>>, on: () => K, set: (id: K) => void): HTMLElement => {
      const all = ids.map((id) => button(names[id], () => {
        set(id);
        mark();
      }, { class: 'cs-btn cs-pick' }));
      const mark = (): void => all.forEach((b, i) => b.setAttribute('aria-pressed', String(ids[i] === on())));
      mark();
      return el('div', { class: 'cs-row', attrs: { role: 'group', 'aria-label': label } }, el('span', { text: label }), ...all);
    };
    const picks = POSITIONS.map((pos, slot) => {
      const p = el('select', { attrs: { 'aria-label': pos } }, ...can.map((m) => el('option', { text: `${m.name || `Number ${m.num}`} · ${Math.round(m.legs)}% legs${m.fouls ? ` · ${count(m.fouls, 'foul')}` : ''}`, attrs: { value: String(m.id) } })));
      p.addEventListener('change', () => {
        five = swapIn(five, slot, Number(p.value));
        show();
      });
      return p;
    });
    const book = this.host.plays();
    const names = { none: 'None', ...Object.fromEntries(book.map((id) => [id, PLAYS[id].name])) } as Record<PlayId | 'none', string>;
    const show = (): void => picks.forEach((p, slot) => (p.value = String(five[slot])));
    show();
    const go = button('Call timeout', () => {
      const change: PlanChange = { ...(plan.offence === was.offence ? {} : { offence: plan.offence }), ...(plan.defence === was.defence ? {} : { defence: plan.defence }) };
      if (matchUpsText(draft.matchUps) !== matchUpsText(this.matchUps())) change.matchUps = draft.matchUps;
      this.make({ call: 'timeout', ...(Object.keys(change).length ? { plan: change } : {}), ...(five.some((m, i) => m !== now[i]) ? { five } : {}), ...(play === 'none' ? {} : { play }) });
    }, { class: 'cs-btn cs-wide cs-go' });
    go.setAttribute('data-timeout-go', '');
    this.fill('Timeout', 'It comes when your side has the ball, or at the next whistle. A five you change stays on for the quarter', [
      ...(book.length ? [row('Run this next', ['none', ...book] as const, names, () => play, (id) => (play = id))] : []),
      row('Offence', OFFENCES, OFFENCE_NAMES, () => plan.offence, (offence) => (plan = { ...plan, offence })),
      row('Defence', DEFENCES, DEFENCE_NAMES, () => plan.defence, (defence) => (plan = { ...plan, defence })),
      ...picks.map((p, slot) => el('label', { class: 'cs-man' }, el('span', { text: POSITIONS[slot]! }), p)),
      this.option('Who guards whom', chosen(draft.matchUps) ? 'You have changed it from every man his own' : 'Every man has his own', () => this.guards(keep()), { 'data-guards-open': '' }),
    ], [button('Back', () => this.list(), { class: 'cs-btn cs-wide' }), go]);
  }

  /** Who has whom now, by position. */
  private matchUps(): MatchUps {
    return this.host.runner.cur.matchUps[this.host.side] ?? { guards: OWN_MEN };
  }
  private draft(): Draft {
    const was = this.host.plan();
    return { was, plan: { offence: was.offence, defence: was.defence }, five: fiveChoices(this.host.runner.cur.men, this.host.side).now, matchUps: this.matchUps(), play: 'none' };
  }

  /** From the timeout: a pick for each of theirs, and one for a second man. */
  private guards(draft: Draft): void {
    const { men } = this.host.runner.cur;
    const theirs = fiveChoices(men, otherSide(this.host.side)).now.map((id) => men[id]);
    const ours = draft.five.map((id) => men[id]);
    const team = this.host.team();
    const ten = [...team.players, ...team.bench];
    // How well each defends that position, as on the Game plan.
    const rate = (o: ManView | undefined, on: number): string => (o ? `${Math.round(guarding(ten[o.id % ten.length]!, on))} · ` : '');
    const called = (m: ManView | undefined): string => m?.name || `Number ${m?.num ?? ''}`;
    let m = draft.matchUps;
    const option = (text: string, value: string): HTMLElement => el('option', { text, attrs: { value } });
    const picks = POSITIONS.map((pos, on) => {
      const p = el('select', { attrs: { 'data-guards': pos } }, ...ours.map((o, by) => option(`${rate(o, on)}${POSITIONS[by]} ${called(o)}`, String(by))));
      p.addEventListener('change', () => {
        m = { ...m, guards: putOn(m.guards, Number(p.value), on) };
        show();
      });
      return p;
    });
    const two = el('select', { attrs: { 'data-two-on': '' } }, option('Nobody', ''), ...theirs.map((o, on) => option(`${POSITIONS[on]} ${called(o)}`, String(on))));
    two.addEventListener('change', () => (m = { guards: m.guards, ...(two.value ? { double: Number(two.value) } : {}) }));
    const show = (): void => picks.forEach((p, on) => (p.value = String(m.guards[on])));
    show();
    two.value = m.double === undefined ? '' : String(m.double);
    const row = (text: string, p: HTMLElement): HTMLElement => el('label', { class: 'cs-man cs-guards' }, el('span', { text }), p);
    this.fill('Who guards whom', 'Theirs on the left, and your man for each, with how well he defends that position', [...picks.map((p, on) => row(`${POSITIONS[on]} ${called(theirs[on])}`, p)), row('Two men on', two)],
      [button('Done', () => this.timeout({ ...draft, matchUps: m }), { class: 'cs-btn cs-wide cs-go' })]);
  }

  destroy(): void {
    this.card.remove();
    this.button.remove();
  }
}

const STYLE_ID = 'hoops-calls-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.cs-card {
  position: fixed; box-sizing: border-box; z-index: 32; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px calc(10px + env(safe-area-inset-right, 0px)) calc(10px + env(safe-area-inset-bottom, 0px)) 10px;
  background: #0d1222; color: #fff; font-family: sans-serif; line-height: 1.25;
  /* What is scrolled to stops above the foot, not under it. */
  scroll-padding-bottom: calc(72px + env(safe-area-inset-bottom, 0px));
}
.cs-card[hidden] { display: none; }
.cs-head { display: flex; flex-direction: column; gap: 2px; }
.cs-head strong { font-size: 18px; }
.cs-head span { font-size: 13px; color: #c9d1ea; }
.cs-body { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.cs-card .cs-btn {
  font: inherit; font-size: 14px; letter-spacing: 0; text-transform: none; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px;
  height: auto; min-width: 0; min-height: 48px; padding: 6px 9px; border: 1px solid #3a4a7d; border-radius: 9px; background: #1b264a; color: #fff; box-shadow: none; text-align: left; white-space: normal;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.cs-card .cs-btn small { font-size: 12px; font-weight: 400; color: #c9d1ea; }
.cs-card .cs-btn:disabled { background: #141a2c; border-color: #242e50; color: #9aa5c4; opacity: 1; }
.cs-card .cs-btn:disabled small { color: #9aa5c4; }
.cs-card .cs-btn:focus-visible, .cs-man select:focus-visible { outline: 2px solid #ffe14d; }
.cs-card .cs-wide { flex: 1 1 0; align-items: center; font-weight: 700; }
.cs-card .cs-go, .cs-card .cs-pick[aria-pressed='true'] { background: #ffe14d; border-color: #ffe14d; color: #0d1222; }
.cs-row { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 5px; }
.cs-row > span { flex: 0 0 100%; font-size: 13px; color: #c9d1ea; }
.cs-card .cs-pick { flex: 1 1 auto; align-items: center; min-height: 44px; }
.cs-man { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; font-size: 14px; }
.cs-man span { flex: 0 0 2em; color: #c9d1ea; }
.cs-guards span { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-body > .cs-btn[data-guards-open] { grid-column: 1 / -1; }
/* 16px: iOS Safari zooms the page into any smaller field it focuses. */
.cs-man select { flex: 1 1 0; min-width: 0; min-height: 44px; font: inherit; font-size: 16px; border: 1px solid #3a4a7d; border-radius: 9px; background: #1b264a; color: #fff; padding: 4px 6px; }
.cs-foot { position: sticky; bottom: calc(-10px - env(safe-area-inset-bottom, 0px)); display: flex; gap: 6px; margin: auto -10px calc(-10px - env(safe-area-inset-bottom, 0px)); padding: 8px 10px calc(10px + env(safe-area-inset-bottom, 0px)); background: #0d1222; }
`;
  document.head.appendChild(style);
}
