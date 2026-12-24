import type { GameState, LadderRow } from '../../core/state';
import { clubNickname } from '../../match/hoops/words/clubName';
import { CONVENTIONAL_FINALS_SIZE, PLAYER_ID, sortLadder } from '../../systems/fixtures';
import { leagueSeasonView } from '../../systems/leagueSeasonView';
import { animateCardUi, cardMotionAvailable } from '../cardMotion';
import { el } from '../dom';
import { infoPill } from '../parts';
import { CARD_MOTION } from '../tokens';
import './fullTimeLadder.css';

export interface FullTimeLadderRow {
  clubId: string;
  position: number;
  played: number;
  points: number;
}

export function snapshotLadder(ladder: readonly LadderRow[], leagueOrder: boolean): FullTimeLadderRow[] {
  // Keep the calendar's tie policy and the legacy opening order as published.
  const publishedOrder = leagueOrder || ladder.every(row => row.played === 0);
  return (publishedOrder ? ladder : sortLadder(ladder)).map(({ clubId, played, points }, index) => ({
    clubId, played, points, position: index + 1,
  }));
}

export function readFullTimeLadder(state: GameState, weekStartLadder: readonly LadderRow[] = state.league.ladder) {
  const view = leagueSeasonView(state);
  const rows = snapshotLadder(view?.ladder ?? weekStartLadder, !!view);
  return {
    rows,
    place: rows.find(row => row.clubId === PLAYER_ID)?.position ?? 0,
    cut: Math.min(view?.finalsSize ?? CONVENTIONAL_FINALS_SIZE, rows.length),
  };
}

const WINDOW_SIZE = 6;

export function ladderWindow(before: FullTimeLadderRow[], after: FullTimeLadderRow[], cut: number) {
  const oldPlace = before.find(row => row.clubId === PLAYER_ID)?.position ?? 1;
  const newPlace = after.find(row => row.clubId === PLAYER_ID)?.position ?? 1;
  const high = Math.min(oldPlace, newPlace);
  const low = Math.max(oldPlace, newPlace);
  // Keep one window when both ranks fit. A longer move follows the club to
  // another window, with the old and new ranks at opposite ends.
  const slice = (rows: FullTimeLadderRow[], first: number) => {
    const start = Math.max(0, Math.min(first - 1, rows.length - WINDOW_SIZE));
    return rows.slice(start, start + WINDOW_SIZE);
  };
  if (low - high >= WINDOW_SIZE) {
    return {
      before: slice(before, oldPlace > newPlace ? oldPlace - WINDOW_SIZE + 1 : oldPlace),
      after: slice(after, newPlace > oldPlace ? newPlace - WINDOW_SIZE + 1 : newPlace),
    };
  }
  let first = Math.max(low - WINDOW_SIZE + 1, high - 2);
  if (cut > 0 && cut < first && low - cut < WINDOW_SIZE) first = cut;
  if (cut >= first + WINDOW_SIZE && cut - high < WINDOW_SIZE) first = cut - WINDOW_SIZE + 1;
  return { before: slice(before, first), after: slice(after, first) };
}

const motion = CARD_MOTION.fullTimeLadder;
const pop = (node: HTMLElement, name: string, delay = 0): Animation =>
  animateCardUi(node, name, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }],
    motion.pop, { delay, easing: CARD_MOTION.overshoot, fill: 'backwards' });

type LadderPlayback = { dispose(): void };

export function showFullTimeLadder(
  wrap: HTMLElement, before: FullTimeLadderRow[], after: FullTimeLadderRow[], cut: number,
  round: number, names: Record<string, string>, addChip: () => HTMLElement,
): LadderPlayback | undefined {
  const windowed = ladderWindow(before, after, cut);
  const oldFirst = windowed.before[0]!.position;
  const newFirst = windowed.after[0]!.position;
  const oldById = new Map(before.map(row => [row.clubId, row]));
  const oldPlace = oldById.get(PLAYER_ID)!.position;
  const newPlace = after.find(row => row.clubId === PLAYER_ID)!.position;
  const held = oldPlace === newPlace;
  const crossing = cut > 0 && (oldPlace <= cut) !== (newPlace <= cut);
  const intoFinals = newPlace <= cut;
  const tone = intoFinals ? 'pos' : 'neg';
  const heading = el('h2', { class: 'nrl-ft-ladder-heading' });
  const columns = el('div', { class: 'nrl-ft-ladder-grid nrl-ft-ladder-columns', attrs: { role: 'row' } },
    el('span', { attrs: { role: 'columnheader', 'aria-label': 'Position' } }),
    el('span', { text: 'Club', attrs: { role: 'columnheader' } }),
    el('span', { text: 'P', attrs: { role: 'columnheader', 'aria-label': 'Played' } }),
    el('span', { text: 'Pts', attrs: { role: 'columnheader', 'aria-label': 'Points' } }),
    el('span', { attrs: { role: 'columnheader', 'aria-label': 'Movement' } }));
  const rows = el('div', { class: 'nrl-ft-ladder-rows', attrs: { role: 'rowgroup' } });
  rows.style.setProperty('--nrl-ft-ladder-count', String(windowed.after.length));
  const line = el('div', { class: 'nrl-ft-ladder-line', attrs: { 'aria-hidden': 'true', 'data-tone': tone } });
  const status = crossing ? infoPill(tone, `${intoFinals ? 'In' : 'Out of'} the top ${cut}`) : null;
  const panel = el('section', { class: 'nrl-ft-ladder', attrs: { 'aria-label': 'Ladder' } },
    el('div', { class: 'nrl-ft-ladder-top' }, heading,
      ...(cut ? [el('span', { class: 'nrl-ft-ladder-note', text: `Top ${cut} play finals` })] : [])),
    el('div', { attrs: { role: 'table', 'aria-label': 'Ladder standings' } }, columns, rows),
    ...(status ? [el('div', { class: 'nrl-ft-ladder-status' }, status)] : []));
  wrap.append(panel);

  if (getComputedStyle(panel).display === 'none') {
    panel.remove();
    addChip();
    return;
  }

  const setHeading = (r: number) => { heading.textContent = r > 0 ? `Ladder · after R${r}` : 'Ladder'; };
  function placeLine(first: number, count: number, glowAtEdge = false): void {
    const slot = cut - first + 1;
    // On an exceptionally large crossing the cut may leave the six-row
    // viewport. Mark the edge in the direction of the cut during the glow.
    line.hidden = cut <= 0 || cut >= after.length || (!glowAtEdge && (slot < 0 || slot > count));
    line.style.gridRow = String(Math.max(1, Math.min(slot, count)));
    line.style.alignSelf = slot < 1 ? 'start' : 'end';
  }

  const cell = (text = '', className = '') => el('span', { text, class: className, attrs: { role: 'cell' } });
  function makeRow(row: FullTimeLadderRow, slot: number) {
    const mine = row.clubId === PLAYER_ID;
    const name = names[row.clubId] ?? row.clubId;
    const pos = cell();
    const played = cell();
    const points = cell('', 'nrl-ft-ladder-points');
    const tag = cell('', 'nrl-ft-ladder-tag');
    const club = cell('', 'nrl-ft-ladder-club');
    club.append(el('bdi', { text: `${mine ? '★ ' : ''}${clubNickname(name)}`, attrs: { title: name } }));
    const node = el('div', { class: 'nrl-ft-ladder-grid nrl-ft-ladder-row', attrs: {
      role: 'row', 'data-club': row.clubId, ...(mine ? { 'data-player': 'true' } : {}),
    } }, pos, club, played, points, tag);
    node.style.gridRow = String(slot + 1);
    const update = (data: FullTimeLadderRow) => {
      pos.textContent = String(data.position);
      played.textContent = String(data.played);
      points.textContent = String(data.points);
    };
    update(row);
    return { node, update, tag };
  }

  function setTag(tag: HTMLElement, row: FullTimeLadderRow): boolean {
    const old = oldById.get(row.clubId);
    const moved = old ? old.position - row.position : 0;
    if (!moved) return false;
    tag.textContent = `${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}`;
    tag.dataset.tone = moved > 0 ? 'pos' : 'neg';
    tag.setAttribute('aria-label', `${moved > 0 ? 'Up' : 'Down'} ${Math.abs(moved)}`);
    return true;
  }

  const canAnimate = cardMotionAvailable();
  const reduced = canAnimate && matchMedia('(prefers-reduced-motion: reduce)').matches;
  rows.append(line);
  if (!canAnimate || reduced) {
    setHeading(round);
    placeLine(newFirst, windowed.after.length);
    for (const row of windowed.after) {
      const view = makeRow(row, row.position - newFirst);
      setTag(view.tag, row);
      rows.append(view.node);
    }
    const chip = addChip();
    if (reduced) {
      const animations = [
        animateCardUi(panel, 'ladder-panel', [], motion.panel),
        pop(chip, 'ladder-chip'),
      ];
      return { dispose: () => { for (const animation of animations) animation.cancel(); } };
    }
    return;
  }

  const animations: Animation[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const at = (delay: number, run: () => void) => {
    timers.push(setTimeout(() => { if (wrap.isConnected) run(); }, delay));
  };
  function play(node: HTMLElement, name: string, frames: Keyframe[], duration: number, delay = 0): void {
    animations.push(animateCardUi(node, name, frames, duration, { delay, fill: 'backwards', easing: motion.curve }));
  }

  setHeading(round - 1);
  placeLine(oldFirst, windowed.before.length);
  play(panel, 'ladder-panel', [{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], motion.panel);
  const newIds = new Set(windowed.after.map(row => row.clubId));
  const outgoing: HTMLElement[] = [];
  const openingNodes = new Map<string, HTMLElement>();
  for (const row of windowed.before) {
    if (newIds.has(row.clubId)) continue;
    const node = makeRow(row, row.position - oldFirst).node;
    outgoing.push(node);
    openingNodes.set(row.clubId, node);
    rows.append(node);
  }

  const updating: (() => void)[] = [];
  const settledNodes: HTMLElement[] = [];
  const tags: { node: HTMLElement; row: FullTimeLadderRow }[] = [];
  const oldVisible = new Set(windowed.before.map(row => row.clubId));
  for (const row of windowed.after) {
    const old = oldById.get(row.clubId);
    const inWindow = old && oldVisible.has(row.clubId);
    const view = makeRow(inWindow ? old : row, row.position - newFirst);
    rows.append(view.node);
    settledNodes.push(view.node);
    tags.push({ node: view.tag, row });
    if (!inWindow) {
      view.node.setAttribute('aria-hidden', 'true');
      updating.push(() => view.node.removeAttribute('aria-hidden'));
      play(view.node, 'ladder-row-in', [{ opacity: 0 }, { opacity: 1 }], CARD_MOTION.fade, motion.numbersAt);
    } else {
      openingNodes.set(row.clubId, view.node);
      updating.push(() => view.update(row));
      const distance = (old.position - oldFirst) - (row.position - newFirst);
      const from = `translateY(${distance * 100}%)`;
      if (row.clubId === PLAYER_ID && held) {
        play(view.node, 'ladder-hold', [
          { boxShadow: 'none' }, { boxShadow: 'inset 0 0 0 1px var(--nrl-accent)' }, { boxShadow: 'none' },
        ], motion.slide, motion.liftAt);
      } else if (row.clubId === PLAYER_ID) {
        const duration = motion.lift + motion.slide + motion.lift;
        const shadow = 'inset 0 0 0 1px var(--nrl-accent), 0 8px 18px rgba(0,0,0,.5)';
        animations.push(animateCardUi(view.node, 'ladder-player', [
          { transform: `${from} scale(1)`, boxShadow: 'none', easing: motion.curve },
          { transform: `${from} scale(1.03)`, boxShadow: shadow, offset: motion.lift / duration, easing: motion.curve },
          { transform: 'translateY(0) scale(1.03)', boxShadow: shadow, offset: (motion.lift + motion.slide) / duration, easing: motion.curve },
          { transform: 'translateY(0) scale(1)', boxShadow: 'none' },
        ], duration, { delay: motion.liftAt, fill: 'backwards', easing: 'linear' }));
      } else if (distance && !held) {
        play(view.node, 'ladder-rival', [{ transform: from }, { transform: 'none' }], motion.slide,
          motion.liftAt + motion.lift + motion.shuffleLag);
      } else if (distance) {
        play(view.node, 'ladder-held-rival', [{ transform: from }, { transform: 'none' }], 0, motion.numbersAt);
      }
    }
  }
  // Grid positions animate independently of table reading order.
  rows.append(...windowed.before.map(row => openingNodes.get(row.clubId)!));

  for (const node of outgoing) {
    animations.push(animateCardUi(node, 'ladder-row-out', [{ opacity: 1 }, { opacity: 0 }], CARD_MOTION.fade,
      { delay: motion.numbersAt, fill: 'forwards' }));
  }
  at(motion.numbersAt, () => {
    setHeading(round);
    for (const update of updating) update();
    for (const node of outgoing) node.setAttribute('aria-hidden', 'true');
    rows.append(...settledNodes);
    placeLine(newFirst, windowed.after.length);
  });
  at(motion.numbersAt + CARD_MOTION.fade, () => {
    for (const node of outgoing) node.remove();
  });
  if (status) {
    at(motion.glowAt, () => {
      placeLine(newFirst, windowed.after.length, true);
      const glow = intoFinals ? 'var(--nrl-pos)' : 'var(--nrl-neg)';
      play(line, 'ladder-finals-line', [
        { borderColor: 'var(--nrl-muted)', boxShadow: 'none' },
        { offset: .28, borderColor: glow, boxShadow: `0 0 12px ${glow}` },
        { borderColor: 'var(--nrl-muted)', boxShadow: 'none' },
      ], motion.glow);
      at(motion.glow, () => placeLine(newFirst, windowed.after.length));
    });
    status.setAttribute('aria-hidden', 'true');
    at(motion.finalsPillAt, () => status.removeAttribute('aria-hidden'));
    animations.push(pop(status, 'ladder-finals-pill', motion.finalsPillAt));
  }
  at(motion.tagsAt, () => {
    for (const { node, row } of tags) {
      if (setTag(node, row)) animations.push(pop(node, 'ladder-tag'));
    }
  });
  at(motion.chipAt, () => { animations.push(pop(addChip(), 'ladder-chip')); });

  return {
    dispose() {
      for (const timer of timers) clearTimeout(timer);
      for (const animation of animations) animation.cancel();
    },
  };
}
