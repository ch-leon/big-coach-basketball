// src/ui/screens/minutes.ts — MATCHDAY ▸ Minutes, the rotation board (docs/specs/basketball-players.md
// §1): five positions, each with a starter and a backup and one bar between them. Slide the bar and
// one man's gain is the other's loss, so the total is right by construction. Tap a man, then another,
// to swap them. Tight, Standard and Deep are the presets; "Do it for me" picks the best side and
// shares its minutes. Each man shows the legs he is likely to finish on. Saved as it is changed.
// The rules are pure: systems/lineup.ts (who) and match/club/minutes.ts (how long).
import { button, el, hintScroll, openScreen, screenHead, segmented } from '../dom';
import { matchdayTabs } from '../dockTabs';
import { bus } from '../../core/events';
import { getState, type GameState, type Lineup, type Player } from '../../core/state';
import { positionLabel } from '../../data/player';
import { ROTATIONS, ROTATION_BLURB, ROTATION_NAMES, type Rotation } from '../../match/club/plans';
import { autoMinutes, clockText, legsGone, likelyLegs, matchSeconds, MINUTES, minutesToday, snapMinutes, starterMinutes } from '../../match/club/minutes';
import { planKeeps, promiseState } from '../../data/promises';
import { startingLegs } from '../../systems/legs';
import { benchWithPromised, keepingPromises, plannedBreaks, plannedShares, type BrokenPlan } from '../../systems/promises';
import {
  autoPickKeepingPlan, commitLineup, coverSeats, effectiveRating, LINEUP_SLOTS, POSITION_SHORT, resolveLineup, setRotation, statsAt, swapOnBoard,
  validTactics, type BoardPlace, type Resolved,
} from '../../systems/lineup';
import { lineupAbsences } from '../../systems/playerAvailability';
import { selectionSquad, shortName } from './lineup';

const STYLE_ID = 'nrl-minutes-styles';

const CSS = `
.nrl-minutes { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 4px; }
.nrl-minutes-rows { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 2px; }
.nrl-minutes-row { flex: 1 0 44px; max-height: 64px; display: grid; grid-template-columns: 2rem minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 1fr); align-items: center; gap: 8px; }
.nrl-minutes-pos { font: 700 .8125rem/1 var(--nrl-f-label); letter-spacing: .08em; color: var(--nrl-muted); text-align: center; }
.nrl-btn.nrl-minutes-man { min-width: 0; min-height: 44px; height: 100%; padding: 3px 8px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 2px;
  border-radius: 10px; background: var(--nrl-navy); box-shadow: inset 0 0 0 1px var(--nrl-line-2); color: var(--nrl-text); text-align: left; text-transform: none; letter-spacing: 0; }
.nrl-btn.nrl-minutes-man[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--nrl-accent); }
.nrl-minutes-name { max-width: 100%; font: 600 .8125rem/1.15 var(--nrl-f-label); letter-spacing: .02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-minutes-meta { max-width: 100%; font: 500 .6875rem/1.15 var(--nrl-f-num); color: var(--nrl-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-minutes-legs[data-tone="pos"] { color: var(--nrl-pos); }
.nrl-minutes-legs[data-tone="mid"] { color: var(--nrl-accent); }
.nrl-minutes-legs[data-tone="low"] { color: var(--nrl-alert); font-weight: 700; }
/* What he was promised: red when the plan gives him less, or too close to it. */
.nrl-minutes-owed[data-short] { color: var(--nrl-alert); font-weight: 700; }
.nrl-minutes-bar { position: relative; height: 44px; cursor: ew-resize; pointer-events: auto; touch-action: pan-y; user-select: none; -webkit-user-select: none; border-radius: 10px; }
.nrl-minutes-bar:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 1px; }
.nrl-minutes-track { position: absolute; inset: 7px 0; border-radius: 8px; overflow: hidden; background: var(--nrl-raised); box-shadow: inset 0 0 0 1px var(--nrl-line-2); }
.nrl-minutes-fill { position: absolute; inset: 0 auto 0 0; background: #2f6fb0; }
.nrl-minutes-thumb { position: absolute; top: 3px; bottom: 3px; width: 12px; margin-left: -6px; border-radius: 6px; background: var(--nrl-text); box-shadow: 0 1px 4px rgba(0, 0, 0, .5); }
.nrl-minutes-num { position: absolute; top: 50%; transform: translateY(-50%); padding: 2px 6px; border-radius: 6px; background: var(--nrl-navy); font: 700 .875rem/1 var(--nrl-f-num); color: var(--nrl-text); pointer-events: none; }
.nrl-minutes-num:first-of-type { left: 6px; }
.nrl-minutes-num:last-of-type { right: 6px; }
.nrl-minutes-foot { flex: none; display: flex; align-items: center; gap: 12px; }
.nrl-minutes-foot > .nrl-btn { flex: none; min-height: 36px; height: 36px; position: relative; }
.nrl-minutes-foot > .nrl-btn[hidden] { display: none; }
.nrl-minutes-foot > .nrl-btn::after { content: ''; position: absolute; inset: -4px 0; }
.nrl-minutes-note { flex: 1 1 auto; min-width: 0; margin: 0; font-size: .75rem; line-height: 1.3; color: var(--nrl-text-2); }
.nrl-minutes-note[data-warn] { color: var(--nrl-alert); }
.nrl-minutes-screen .nrl-minutes-presets > .nrl-btn { padding: 0 10px; font-size: .8125rem; }
@media (max-width: 760px) {
  .nrl-minutes-row { gap: 5px; grid-template-columns: 1.5rem minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1fr); }
  .nrl-btn.nrl-minutes-man { padding-inline: 6px; }
  .nrl-minutes-meta { letter-spacing: -.05em; }
  .nrl-minutes-screen .nrl-minutes-presets > .nrl-btn { padding: 0 7px; }
}
/* Short phones: the five rows come first. */
@media (max-height: 400px) {
  .nrl-minutes-screen > .nrl-screen-head { margin-bottom: 2px; }
}
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** One man on the board: his place, and what the board says about him. */
interface BoardMan {
  player: Player;
  rating: number;
  stamina: number;
  legs: number;
}
export interface BoardRow {
  starter: BoardMan | null;
  backup: BoardMan | null;
}

/** Today's side by position, as the match will seat it. Pure. */
export function boardRows(s: GameState, today: Pick<Resolved, 'starters' | 'bench'>, lineup: Lineup): BoardRow[] {
  const seats = coverSeats(today.bench, lineup.backups);
  // A starter plays his slot at what his fit there leaves him; a backup keeps his own stats, as on the match sheet.
  const man = (p: Player | null | undefined, slot: number, starts: boolean): BoardMan | null => p ? {
    player: p, rating: effectiveRating(p, LINEUP_SLOTS[slot]!), legs: startingLegs(s, p),
    stamina: (starts ? statsAt(p, LINEUP_SLOTS[slot]!) : p.stats).stamina,
  } : null;
  return LINEUP_SLOTS.map((_, slot) => ({ starter: man(today.starters[slot], slot, true), backup: man(seats[slot], slot, false) }));
}

/** The lineup "Do it for me" makes: the best side today with every promised man in it, best-fit cover, and minutes from ratings, legs and promises. */
export function doItForMe(s: GameState): Lineup {
  const squad = selectionSquad(s), away = lineupAbsences(s);
  const { backups: _, ...picked } = autoPickKeepingPlan(squad, s.lineup, away);
  const best = { ...picked, bench: benchWithPromised(squad, picked, away) };
  const rows = boardRows(s, resolveLineup(best, squad, away), best);
  const tactics = validTactics(best.tactics);
  return { ...best, minutes: rows.map((r) => keepingPromises(autoMinutes(r.starter, r.backup, tactics), r.starter?.player, r.backup?.player)) };
}

/** The promises `next` breaks that the lineup as it stands keeps, or breaks by less. Worst first. */
export function newlyBroken(s: GameState, next: Lineup): BrokenPlan[] {
  const squad = selectionSquad(s), away = lineupAbsences(s);
  const breaks = (lineup: Lineup): BrokenPlan[] => plannedBreaks(squad, plannedShares(lineup, resolveLineup(lineup, squad, away)), away);
  const now = new Map(breaks(s.lineup).map((b) => [b.player.id, b.planned]));
  return breaks(next).filter((b) => b.planned < (now.get(b.player.id) ?? 100));
}

/** "Marsh was promised 20% of the match and is not in the side." Null when nobody promised is left out. */
export function leftOutText(s: GameState, lineup: Lineup, today: Pick<Resolved, 'starters' | 'bench'>): string | null {
  const shares = plannedShares(lineup, today);
  const [worst, ...others] = plannedBreaks(selectionSquad(s), shares, lineupAbsences(s)).filter((b) => !shares.has(b.player.id));
  if (!worst) return null;
  return `${shortName(worst.player.name)} was promised ${worst.promised}% of the match and is not in the side${others.length ? `, nor ${others.length === 1 ? 'is' : 'are'} ${others.length} more` : ''}.`;
}

/** "Marsh was promised 20%. This gives him 12%." */
export function breakWarning([worst, ...others]: readonly BrokenPlan[]): string {
  if (!worst) return '';
  const more = others.length ? ` ${others.length} other promise${others.length === 1 ? ' is' : 's are'} at risk too.` : '';
  const close = worst.planned >= worst.promised ? ', too close to be safe' : '';
  return `${shortName(worst.player.name)} was promised ${worst.promised}% of the match. This gives him ${worst.planned || 'none'}${worst.planned ? '%' : ''}${close}.${more}`;
}

const NO_ONE = 'Volunteer';
const samePlace = (a: BoardPlace | null, b: BoardPlace): boolean => a?.role === b.role && a.slot === b.slot;

export function openMinutesScreen(): HTMLElement {
  ensureStyles();
  let picked: BoardPlace | null = null;
  /** The bars being slid, by slot, and where each stands: saved when its finger lifts. */
  const sliding = new Map<number, number>();
  /** A plan that breaks a promise, shown but not saved until the coach says so. */
  let held: { from: Lineup; next: Lineup; breaks: BrokenPlan[]; saved?: string } | null = null;
  const toast = (text: string): void => bus.emit('ui:notify', { text, kind: 'info' });

  const refused = (): void => { toast('The side is locked in for now.'); render(); };

  /** Save a plan, or ask first when it breaks a promise. */
  const propose = (next: Lineup, saved?: string): void => {
    const breaks = newlyBroken(getState(), next);
    if (breaks.length) {
      held = { from: getState().lineup, next, breaks, ...(saved ? { saved } : {}) };
      render();
      putBack.focus({ preventScroll: true });
    } else {
      held = null;
      keep(next, saved);
    }
  };
  const keep = (next: Lineup, saved?: string): void => {
    if (!commitLineup(next)) refused();
    else if (saved) toast(saved);
  };
  const putBack = button('Put it back', () => { held = null; render(); }, { class: 'nrl-btn-outline' });
  putBack.setAttribute('data-minutes-putback', '');
  const anyway = button('Do it anyway', () => {
    const plan = held;
    held = null;
    if (plan) keep(plan.next, plan.saved);
  }, { class: 'nrl-btn-outline' });
  anyway.setAttribute('data-minutes-anyway', '');

  const presets = segmented<Rotation>(ROTATIONS.map((r) => ({ id: r, label: ROTATION_NAMES[r], title: ROTATION_BLURB[r] })), null,
    (r) => propose(setRotation(getState().lineup, r)), { class: 'nrl-minutes-presets', label: 'Rotation' });
  for (const [r, b] of presets.buttons) b.setAttribute('data-rotation', r);
  const auto = button('Do it for me', () => {
    picked = null;
    propose(doItForMe(getState()), 'Best side picked, minutes shared out.');
  }, { class: 'nrl-btn-outline' });
  auto.title = 'Pick the best side and share the minutes by rating and legs';
  auto.setAttribute('data-minutes-auto', '');
  const note = el('p', { class: 'nrl-minutes-note', attrs: { role: 'status' } });

  const setMinutes = (slot: number, seconds: number): void => {
    const lineup = held?.next ?? getState().lineup; // another finger's plan may be waiting for its answer
    const minutes = starterMinutes(lineup);
    if (minutes[slot] === seconds) return render();
    minutes[slot] = seconds;
    propose({ ...lineup, minutes });
  };

  const tap = (place: BoardPlace): void => {
    if (!picked || samePlace(picked, place)) {
      picked = picked ? null : place;
      return render();
    }
    const s = getState(), away = lineupAbsences(s);
    const next = swapOnBoard(s.lineup, resolveLineup(s.lineup, selectionSquad(s), away), picked, place, away);
    picked = null;
    if (next === s.lineup) {
      toast('One of them is only filling in today. Change the side in Lineup.');
      render();
    } else propose(next);
  };

  const rows = LINEUP_SLOTS.map((pos, slot) => {
    const man = (role: BoardPlace['role']) => {
      const name = el('span', { class: 'nrl-minutes-name' }), rating = el('span'), legs = el('span', { class: 'nrl-minutes-legs' }), owed = el('span', { class: 'nrl-minutes-owed' });
      const b = el('button', { class: 'nrl-btn nrl-minutes-man', attrs: { type: 'button', 'data-minutes-man': `${role}-${slot}` }, onClick: () => tap({ role, slot }) },
        name, el('span', { class: 'nrl-minutes-meta' }, rating, legs, owed));
      return { b, name, rating, legs, owed };
    };
    const starter = man('starter'), backup = man('backup');
    const fill = el('span', { class: 'nrl-minutes-fill' }), thumb = el('span', { class: 'nrl-minutes-thumb' });
    const ours = el('span', { class: 'nrl-minutes-num' }), theirs = el('span', { class: 'nrl-minutes-num' });
    const nums = el('span', {}, ours, theirs);
    const bar = el('div', { class: 'nrl-minutes-bar', attrs: {
      role: 'slider', tabindex: '0', 'data-minutes-bar': String(slot), 'aria-valuemin': String(MINUTES.step), 'aria-valuemax': String(matchSeconds()),
    } }, el('span', { class: 'nrl-minutes-track' }, fill), thumb, nums);

    // A drag moves the bar with the finger. A tap moves it one step toward the tap.
    let from: { id: number; x: number; seconds: number; moved: boolean } | null = null;
    bar.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || from) return;
      from = { id: e.pointerId, x: e.clientX, seconds: starterMinutes(getState().lineup)[slot]!, moved: false };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', (e) => {
      if (from?.id !== e.pointerId) return;
      const dx = e.clientX - from.x;
      if (!from.moved && Math.abs(dx) < 6) return;
      from.moved = true;
      sliding.set(slot, snapMinutes(from.seconds + dx / bar.getBoundingClientRect().width * matchSeconds()));
      render();
    });
    bar.addEventListener('pointerup', (e) => {
      if (from?.id !== e.pointerId) return;
      const box = bar.getBoundingClientRect();
      const toward = (e.clientX - box.left) / box.width * matchSeconds() > from.seconds ? 1 : -1;
      const seconds = from.moved ? sliding.get(slot) ?? from.seconds : snapMinutes(from.seconds + toward * MINUTES.step);
      from = null;
      sliding.delete(slot);
      setMinutes(slot, seconds);
    });
    // The page scrolled instead: nothing was set.
    bar.addEventListener('pointercancel', (e) => {
      if (from?.id !== e.pointerId) return;
      from = null;
      sliding.delete(slot);
      render();
    });
    bar.addEventListener('keydown', (e) => {
      const now = starterMinutes(getState().lineup)[slot]!;
      const to = { ArrowRight: now + MINUTES.step, ArrowUp: now + MINUTES.step, ArrowLeft: now - MINUTES.step, ArrowDown: now - MINUTES.step, Home: MINUTES.step, End: matchSeconds() }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      setMinutes(slot, snapMinutes(to));
    });
    return { row: el('div', { class: 'nrl-minutes-row' }, el('span', { class: 'nrl-minutes-pos', text: POSITION_SHORT[pos] }), starter.b, bar, backup.b),
      starter, backup, bar, fill, thumb, ours, theirs };
  });

  const list = el('div', { class: 'nrl-minutes-rows' }, ...rows.map((r) => r.row));
  hintScroll(list);
  const body = el('div', { class: 'nrl-minutes' }, list, el('div', { class: 'nrl-minutes-foot' }, note, putBack, anyway, auto));

  function render(): void {
    const s = getState();
    const away = lineupAbsences(s);
    if (held && held.from !== s.lineup) held = null; // the side changed under it, or another career loaded
    const lineup = held?.next ?? s.lineup;
    const today = resolveLineup(lineup, selectionSquad(s), away);
    const men = boardRows(s, today, lineup);
    const minutes = minutesToday(lineup, men.map((m) => m.backup));
    for (const [slot, seconds] of sliding) minutes[slot] = seconds;
    const preset = !lineup.minutes && !sliding.size;
    presets.set(preset ? lineup.rotation : null);
    const tactics = validTactics(lineup.tactics);
    const spent: string[] = [];
    men.forEach((men, slot) => {
      const r = rows[slot]!, mine = minutes[slot]!, rest = matchSeconds() - mine;
      for (const role of ['starter', 'backup'] as const) {
        const m = men[role], ui = r[role], seconds = role === 'starter' ? mine : rest;
        ui.name.textContent = m ? shortName(m.player.name) : NO_ONE;
        ui.b.disabled = !m;
        ui.b.setAttribute('aria-pressed', String(samePlace(picked, { role, slot })));
        ui.rating.textContent = m ? `${m.rating} · ` : 'Makes up the numbers';
        const legs = m ? likelyLegs({ start: m.legs, stamina: m.stamina, seconds, starter: role === 'starter', tactics, preset }) : null;
        const gone = legs !== null && legs < legsGone();
        ui.legs.textContent = legs === null ? '' : gone ? 'Legs gone' : `Legs ${legs}%`;
        ui.legs.setAttribute('data-tone', legs === null ? '' : gone ? 'low' : legs < MINUTES.auto.legs ? 'mid' : 'pos');
        const promised = m && promiseState(m.player)?.promised, short = !!promised && !planKeeps(Math.round(seconds / matchSeconds() * 100), promised);
        ui.owed.textContent = promised ? ` · min ${promised}%` : '';
        ui.owed.toggleAttribute('data-short', short);
        ui.b.setAttribute('aria-label', m
          ? `${m.player.name}, ${role} at ${positionLabel(LINEUP_SLOTS[slot]!)}, rated ${m.rating}, ${clockText(seconds)}, likely legs at full time ${legs}%${promised ? `, promised ${promised}% of the match${short ? ', which this plan is likely to break' : ''}` : ''}`
          : `No ${role} at ${positionLabel(LINEUP_SLOTS[slot]!)}`);
        if (m && gone) spent.push(shortName(m.player.name));
      }
      const pct = `${mine / matchSeconds() * 100}%`;
      r.fill.style.width = pct;
      r.thumb.style.left = `clamp(6px, ${pct}, calc(100% - 6px))`;
      r.ours.textContent = clockText(mine);
      r.theirs.textContent = clockText(rest);
      r.bar.toggleAttribute('inert', !men.backup); // nobody to share with
      r.bar.setAttribute('aria-valuenow', String(mine));
      r.bar.setAttribute('aria-valuetext', `Starter ${clockText(mine)}, backup ${clockText(rest)}`);
      r.bar.setAttribute('aria-label', `${positionLabel(LINEUP_SLOTS[slot]!)} minutes`);
    });
    for (const part of [list, presets.el]) part.toggleAttribute('inert', !!held);
    auto.hidden = !!held;
    putBack.hidden = anyway.hidden = !held;
    const out = leftOutText(s, lineup, today);
    note.toggleAttribute('data-warn', !!held || !picked && (spent.length > 0 || !!out));
    note.textContent = held ? breakWarning(held.breaks)
      : picked ? 'Now tap the man to swap him with.'
      : out ? `${out}${spent.length ? ` ${spent.join(' and ')} will run out of legs.` : ''}`
      : spent.length ? `${spent.join(' and ')} will run out of legs, and come off early for a breather.`
      : `Slide a bar to share a position's ${clockText(matchSeconds())}. Tap two men to swap them.`;
  }

  const screen = el('div', { class: 'nrl-screen nrl-sq nrl-minutes-screen', attrs: { 'data-minutes-screen': '' } },
    screenHead('', { lead: [matchdayTabs('minutes')], controls: [presets.el] }), body);
  render();
  const off = bus.on('state:changed', () => { if (body.isConnected) render(); });
  return openScreen(screen, off, 'minutes');
}
