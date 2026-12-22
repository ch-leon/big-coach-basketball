import { overallRating } from '../data/player';
import { kitFromColors } from '../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../config';
import { portraitDataUrl } from '../art/portrait';
import { bus } from '../core/events';
import { getState, stateInstallation, type GameState } from '../core/state';
import { CURRENCY_LABEL, type ClubCurrency } from '../data/facility';
import { surname } from '../world/readability';
import { activeGroundsScene } from '../world/placement';
import { animateCardUi, cardMotionAvailable, cardMotionLayer, placeCardMotionPiece } from './cardMotion';
import { ensureCardPartStyles, miniCard } from './cards';
import { currencyIcon, LOOP_CURRENCIES, type Resource } from './clubLoop';
import { el, mount, onScreenChange, trackChromeInset } from './dom';
import { fmtMoney } from '../utils/money';
import type { ResourceStrip } from './resourceStrip';
import { openPlayerPage } from './screens/player';
import { CARD_MOTION, WEEK_START_MOTION as timing } from './tokens';
import type { WeekStart } from './weekSummary';
import { miniMissionWeekLine } from './miniMissionReceipt';

function joined(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
type Point = { x: number; y: number };
const centre = (box: DOMRect): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const boxAt = ({ x, y }: Point, width: number, height: number): DOMRect => new DOMRect(x - width / 2, y - height / 2, width, height);
const travel = (a: Point, b: Point, scale = 1): string => `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${scale})`;

function signed(n: number): string {
  return n < 0 ? `−${fmtMoney(-n)}` : `${n ? '+' : ''}${fmtMoney(n)}`;
}

function totals(week: WeekStart) {
  const buildings = new Map<string, { id: string; currency: ClubCurrency; amount: number }>();
  const other = { electrolytes: 0, smarts: 0, snags: 0 };
  const resources = { cash: week.net, ...other };
  for (const payment of week.payments) {
    for (const f of payment.facilities) {
      const prior = buildings.get(f.id);
      buildings.set(f.id, { ...f, amount: (prior?.amount ?? 0) + f.amount });
    }
    for (const key of LOOP_CURRENCIES) {
      other[key] += payment.other[key];
      resources[key] += payment.total[key];
    }
  }
  return { buildings: [...buildings.values()], other, resources };
}

/** The receipt can be skipped without consuming the tap that opened it or the screen beneath it. */
export function createWeekStart(
  strip: ResourceStrip,
  onFinished: () => void,
  holdClubNotices: (hold: boolean) => void,
): (week: WeekStart) => void {
  let stopPrevious: (() => void) | undefined;

  return week => {
    stopPrevious?.();
    document.body.classList.add('nrl-week-start-focus');
    holdClubNotices(true);
    const state = getState();
    const installation = stateInstallation();
    const { buildings, other, resources } = totals(week);
    const supportsMotion = cardMotionAvailable();
    const reduced = !supportsMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const layer = reduced ? undefined : cardMotionLayer('nrl-week-effects');
    const timers: ReturnType<typeof setTimeout>[] = [];
    const animations: Animation[] = [];
    const stops: (() => void)[] = [];
    let dismissTimer: ReturnType<typeof setTimeout>;
    let receipt: HTMLElement | undefined;
    let chip: HTMLElement | undefined;
    let offScreen: () => void;
    let offState: () => void;
    let untrackReceipt: (() => void) | undefined;
    let playing = !reduced;
    let closed = false;
    const startWidth = innerWidth;
    const startHeight = innerHeight;
    const startLandscape = startWidth > startHeight;

    const later = (ms: number, action: () => void): void => { timers.push(setTimeout(action, ms)); };
    const animate = (node: HTMLElement, name: string, frames: Keyframe[], ms: number,
      options?: Parameters<typeof animateCardUi>[4]): void => {
      animations.push(animateCardUi(node, name, frames, ms, options));
    };
    const finish = (): void => {
      if (!playing) return;
      playing = false;
      timers.forEach(clearTimeout);
      animations.forEach(a => a.cancel());
      stops.forEach(stop => stop());
      layer?.remove();
      strip.slots.cash.classList.remove('nrl-flash-up', 'nrl-flash-down');
      strip.finish(getState());
      onFinished();
    };
    const close = (): void => {
      if (closed) return;
      closed = true;
      finish();
      clearTimeout(dismissTimer);
      receipt?.remove();
      chip?.remove();
      untrackReceipt?.();
      offScreen();
      offState();
      document.removeEventListener('click', onTap, true);
      window.removeEventListener('resize', onResize);
      document.body.classList.remove('nrl-week-start-focus');
      holdClubNotices(false);
      if (stopPrevious === close) stopPrevious = undefined;
    };
    const onTap = (event: MouseEvent): void => {
      if (playing) showReceipt();
      else if (!receipt?.contains(event.target as Node)) close();
    };
    const onResize = (): void => {
      if (!playing) return;
      // Ignore Safari toolbar changes; a larger resize moves the fixed flight targets.
      const changedOrientation = (innerWidth > innerHeight) !== startLandscape;
      const movedLayout = Math.abs(innerWidth - startWidth) >= 32 || Math.abs(innerHeight - startHeight) >= 80;
      if (changedOrientation || movedLayout) showReceipt();
    };
    const showReceipt = (): void => {
      if (chip) mount(chip);
      finish();
      const parts = LOOP_CURRENCIES.filter(key => resources[key] > 0).map(key => `${resources[key]} ${CURRENCY_LABEL[key]}`);
      const names = week.levelUps.map(p => surname(p.name));
      const points = week.levelUps.reduce((n, p) => n + (p.unspentPoints), 0);
      const first = week.levelUps.find(p => p.unspentPoints)?.id;
      const gained = names.length > 2 ? `${names.length} players` : joined(names);
      const label = points ? `${gained} levelled up: ${points} point${points === 1 ? '' : 's'} to spend ▸` : `${gained} levelled up.`;
      const message = el('div', { attrs: { role: 'status' } },
        el('p', { class: 'nrl-week-title', text: week.title }),
        el('p', { class: 'nrl-week-net' },
          el('strong', { text: signed(week.net), attrs: { 'data-net': week.net < 0 ? 'loss' : week.net > 0 ? 'gain' : 'even' } }), ' net'),
        ...(parts.length ? [el('p', { text: `The club made ${joined(parts)}.` })] : []));
      const action = first ? el('button', {
        class: 'nrl-week-spend', text: label,
        attrs: { type: 'button', 'data-week-spend': first },
        onClick: () => {
          close();
          const player = getState().squad.find(p => p.id === first && p.unspentPoints);
          if (player) openPlayerPage(player, { kind: 'squad' }, { spend: true });
        },
      }) : names.length ? el('p', { text: label }) : undefined;
      receipt = mount(el('div', { class: 'nrl-week-receipt',
        attrs: { 'data-week-start': '', ...(week.finals ? { 'data-finals-payout': '' } : {}) }, onClick: close },
        message, ...(action ? [action] : []), ...miniMissionWeekLine(week.miniMission)));
      untrackReceipt = trackChromeInset(receipt, '--nrl-week-receipt-h');
      if (supportsMotion) {
        animateCardUi(receipt, 'week-receipt', [{ opacity: 0, transform: 'translate(-50%, 12px)' },
          { opacity: 1, transform: 'translate(-50%, 0)' }], timing.receiptFade);
      }
      const dismiss = (): void => {
        if (receipt?.contains(document.activeElement)) {
          receipt.addEventListener('focusout', () => { dismissTimer = setTimeout(dismiss, timing.receiptHold); }, { once: true });
          return;
        }
        if (!supportsMotion || !receipt) { close(); return; }
        const fade = [{ opacity: 1 }, { opacity: 0 }];
        void animateCardUi(receipt, 'week-receipt-out', fade, timing.receiptFade, { fade, fill: 'forwards' }).finished.then(close, close);
      };
      dismissTimer = setTimeout(dismiss, timing.receiptHold);
    };

    offScreen = onScreenChange(close);
    offState = bus.on('state:changed', () => { if (installation !== stateInstallation()) close(); });
    stopPrevious = close;
    document.addEventListener('click', onTap, true);
    window.addEventListener('resize', onResize);
    if (!layer) {
      strip.finish(state);
      onFinished();
      showReceipt();
      return;
    }

    strip.stage(state, resources);
    // Stage the counters before taking one geometry snapshot. Adding pieces or
    // starting their animations between reads can force a layout for each flight.
    const grounds = activeGroundsScene();
    const fallback: Point = { x: startWidth / 2, y: startHeight / 2 };
    const cashBottom = strip.slots.cash.getBoundingClientRect().bottom;
    const fromBuilding = (id?: string): Point => {
      const p = id ? grounds?.payoutPoint?.(id) : undefined;
      return p ? { x: Math.max(24, Math.min(startWidth - 24, p.x)),
        y: Math.max(cashBottom + 42, Math.min(startHeight - 96, p.y)) } : fallback;
    };
    const facility = (type: GameState['facilities'][number]['defId']): string | undefined =>
      state.facilities.find(f => f.defId === type)?.id;
    const buildingPoints = buildings.map(f => fromBuilding(f.id));
    const sponsorBoard = week.net ? facility('sponsorBoard') : undefined;
    const cashPoint = fromBuilding(sponsorBoard);
    const paddock = fromBuilding(week.levelUps.length ? facility('trainingPaddock') : undefined);
    const destinations = new Map<Resource, Point>();
    const landingSlots = new Set<Resource>(buildings.map(f => f.currency));
    for (const key of LOOP_CURRENCIES) if (other[key]) landingSlots.add(key);
    if (week.net) landingSlots.add('cash');
    for (const key of landingSlots) {
      destinations.set(key, centre(strip.slots[key].querySelector('.nrl-loop-icon')!.getBoundingClientRect()));
    }
    const tab = week.levelUps.length ? document.querySelector<HTMLElement>('.nrl-dock [data-screen="squad"]') : null;
    const tabBox = tab?.getBoundingClientRect();
    const target = tabBox ? centre(tabBox) : fallback;
    const badge = tab?.querySelector<HTMLElement>('[data-squad-points]');

    chip = el('span', { class: 'nrl-week-chip', text: week.title, attrs: { 'aria-hidden': 'true' } });
    layer.append(chip);
    animate(chip, 'week-chip', [{ opacity: 0, transform: 'translate(-50%, -10px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], timing.chip);

    function labelAt(point: Point, label: string, delay: number): void {
      const piece = placeCardMotionPiece(layer!, el('span', { class: 'nrl-week-plus', text: label }), boxAt({ x: point.x, y: point.y - 16 }, 96, 22));
      animate(piece, 'week-income-label', [{ opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, offset: .2 }, { opacity: 1, transform: 'translateY(-10px)', offset: .8 },
        { opacity: 0, transform: 'translateY(-14px)' }], timing.launch + timing.flight, { delay, fill: 'both' });
    }

    function fly(key: Resource, from: Point, to: Point, delay: number, index: number): void {
      const piece = placeCardMotionPiece(layer!, currencyIcon(key), boxAt(from, 16, 20));
      const lift = { x: from.x + (index - 1) * 10, y: from.y - 22 };
      animate(piece, 'week-income-pop', [{ opacity: 0, transform: 'scale(.6)' },
        { opacity: 1, transform: travel(from, lift, 1.45) }], timing.pop, { delay, fill: 'backwards' });
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      // The sprite pops in place before being handed off to the curved path.
      piece.style.offsetRotate = '0deg';
      piece.style.offsetAnchor = 'top left';
      const path = `path("M ${lift.x - from.x} -22 Q ${dx * .35} ${Math.min(dy, -22) - 38} ${dx} ${dy}")`;
      animate(piece, 'week-income-hover', [{ transform: travel(from, lift, 1.45) }, { transform: travel(from, lift, 1.35) }],
        timing.launch - timing.pop, { delay: delay + timing.pop });
      animate(piece, 'week-income-flight', [
        { offsetPath: path, offsetDistance: '0%', transform: 'scale(1.35)', opacity: 1 },
        { offsetPath: path, offsetDistance: '100%', transform: 'scale(1)', opacity: .25 },
      ], timing.flight, { delay: delay + timing.launch, easing: CARD_MOTION.takeCurve, fill: 'forwards' });
      later(delay + timing.launch + timing.flight, () => piece.remove());
    }

    function land(key: Resource, amount: number, when: number): void {
      later(when, () => {
        strip.add(key, amount);
        const slot = strip.slots[key];
        const colour = amount < 0 ? 'var(--nrl-neg)' : 'var(--nrl-pos)';
        animate(slot, 'week-slot-glow', [{ backgroundColor: 'transparent' },
          { backgroundColor: `color-mix(in srgb, ${colour} 24%, transparent)`, offset: .25 },
          { backgroundColor: 'transparent' }], timing.glow);
        if (key === 'cash') {
          const flash = amount < 0 ? 'nrl-flash-down' : 'nrl-flash-up';
          slot.classList.add(flash);
          later(timing.count, () => slot.classList.remove(flash));
        }
      });
    }

    function payout(key: Resource, value: number, position: Point, at: number, id?: string): number {
      const end = at + timing.launch + timing.flight + timing.coinGap * 2;
      const to = destinations.get(key)!;
      if (id) later(at, () => { const stop = grounds?.bumpPayout?.(id, timing.pop * 2); if (stop) stops.push(stop); });
      labelAt(value < 0 ? to : position, key === 'cash' ? signed(value) : `+${value}`, at);
      for (let index = 0; index < 3; index++) fly(key, value < 0 ? to : position, value < 0 ? position : to,
        at + timing.coinGap * index, index);
      // Follow the leading icon into the slot while the rest are still in flight.
      land(key, value, at + (value < 0 ? timing.launch : timing.countAt));
      return end;
    }

    let lastLand: number = timing.productionAt;
    for (const [index, f] of buildings.entries()) {
      lastLand = payout(f.currency, f.amount, buildingPoints[index]!, timing.productionAt + timing.gap * index, f.id);
    }
    const otherAt = Math.max(timing.productionAt, lastLand);
    for (const key of LOOP_CURRENCIES) {
      if (!other[key]) continue;
      const to = destinations.get(key)!;
      labelAt({ x: to.x, y: to.y + 20 }, `+${other[key]}`, otherAt);
      land(key, other[key], otherAt);
    }
    if (week.net) {
      const hasResourceIncome = buildings.length > 0 || LOOP_CURRENCIES.some(key => other[key] > 0);
      const cashAt = hasResourceIncome ? lastLand + timing.count + timing.cashGap : timing.productionAt;
      lastLand = payout('cash', week.net, cashPoint, cashAt, sponsorBoard);
    }

    const levelAt = Math.max(timing.levelAt, lastLand + timing.count);
    if (tabBox && badge && week.levelUps.some(p => p.unspentPoints)) {
      const arrival = levelAt + timing.squadAt + timing.squadFlight;
      animate(badge, 'week-squad-points-wait', [{ opacity: 0 }, { opacity: 0 }], arrival);
      const ring = placeCardMotionPiece(layer, el('span', { class: 'nrl-card-motion-ring' }), tabBox);
      ring.style.setProperty('--card-motion-colour', 'var(--nrl-accent)');
      animate(ring, 'week-squad-ring', [{ opacity: 0, transform: 'scale(.9)' }, { opacity: .85, offset: .2 },
        { opacity: 0, transform: 'scale(1.2)' }], CARD_MOTION.slotRing, { delay: arrival, fill: 'backwards' });
      animate(badge, 'week-squad-points', [{ transform: 'scale(.75)' }, { transform: 'scale(1.23)' },
        { transform: 'scale(1)' }], timing.glow * .75, { delay: arrival });
    }

    const paintLevelCards: (() => void)[] = [];
    const kit = kitFromColors(state.league.clubs.find(c => c.id === state.clubId)?.colors ?? DEFAULT_PLAYER_COLORS, state.clubId);
    for (const [index, player] of week.levelUps.entries()) {
      const at = levelAt + index * timing.gap;
      const row = Math.floor(index / 5);
      const cardX = paddock.x + (index % 5 - (Math.min(5, week.levelUps.length) - 1) / 2) * 56;
      const cardPosition = { x: Math.max(36, Math.min(startWidth - 36, cardX)), y: Math.max(96, paddock.y - 42 - row * 28) };
      const live = state.squad.find(p => p.id === player.id);
      if (!live) continue;
      const stamp = el('span', { class: 'nrl-week-stamp', text: `LV ${player.level}` });
      const piece = placeCardMotionPiece(layer, stamp, boxAt(cardPosition, 53, 73));
      paintLevelCards.push(() => piece.prepend(miniCard({ family: 'Squad', type: 'Player', title: surname(player.name),
        player: { overall: overallRating(live), portraitSrc: portraitDataUrl(live, kit) } })));
      animate(piece, 'week-level-rise', [{ opacity: 0, transform: travel(cardPosition, paddock, .6) },
        { opacity: 1, transform: 'none' }], timing.rise, { delay: at, fill: 'backwards' });
      animate(stamp, 'week-level-stamp', [{ opacity: 0, transform: 'rotate(-8deg) scale(1.75)' },
        { opacity: 1, transform: 'rotate(-8deg) scale(1)' }], timing.stamp,
      { delay: at + timing.stampAt, easing: CARD_MOTION.overshoot, fill: 'both' });
      animate(piece, 'week-level-flight', [{ opacity: 1, transform: 'none' },
        { opacity: 1, transform: travel(cardPosition, target, .4), offset: .94 },
        { opacity: 0, transform: travel(cardPosition, target, .4) }], timing.squadFlight,
      { delay: at + timing.squadAt, easing: CARD_MOTION.takeCurve, fill: 'forwards' });
    }
    // Paint during the payout lead-in, one card per task. The existing timer
    // cleanup also cancels unfinished cards if the coach skips the animation.
    const paintNextCard = (): void => {
      const paint = paintLevelCards.shift();
      if (!paint) return;
      ensureCardPartStyles();
      paint();
      if (paintLevelCards.length) later(0, paintNextCard);
    };
    if (paintLevelCards.length) later(0, paintNextCard);
    const lastCard = week.levelUps.length ? levelAt + timing.squadAt + timing.squadFlight + (week.levelUps.length - 1) * timing.gap : 0;
    later(Math.max(timing.receiptAt, lastLand + timing.count, lastCard + timing.gap), showReceipt);
  };
}
