import { WEEKLY_FATIGUE } from '../data/cards';
import { ROMAN } from '../data/traits';
import { cardBack } from './cards';
import { el } from './dom';
import { CARD_MOTION as motion } from './tokens';
import './cardMotion.css';

type Playback = { active(): boolean; skip(): void };
type Snapshot = { node: HTMLElement; box: DOMRect };
const fadeIn = [{ opacity: 0 }, { opacity: 1 }];
const fadeOut = [{ opacity: 1 }, { opacity: 0 }];

export function cardMotionAvailable(): boolean {
  return typeof document !== 'undefined' && typeof document.documentElement.animate === 'function'
    && typeof matchMedia === 'function';
}

export function animateCardUi(
  node: HTMLElement, name: string, frames: Keyframe[], duration: number,
  { delay = 0, easing = motion.easeOut, fill = 'none', fade = fadeIn }:
    { delay?: number; easing?: string; fill?: FillMode; fade?: Keyframe[] } = {},
): Animation {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animation = node.animate(reduced ? fade : frames, {
    duration: reduced ? Math.min(duration, motion.fade) : duration, delay, easing, fill,
  });
  animation.id = name;
  return animation;
}

export function cardSnapshot(node: HTMLElement | null | undefined): Snapshot | undefined {
  if (!node || !cardMotionAvailable()) return;
  const box = node.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const copy = node.cloneNode(true) as HTMLElement;
  for (const element of [copy, ...copy.querySelectorAll('*')]) {
    for (const attr of element.getAttributeNames()) {
      if (/^(id$|data-(card-|opening-|hand-|player-open$|weekly-fatigue$|selected$|spot$))/.test(attr)) {
        element.removeAttribute(attr);
      }
    }
  }
  return { node: copy, box };
}

export function cardMotionLayer(className = ''): HTMLElement {
  const layer = el('div', { class: `nrl-card-motion-layer ${className}`, attrs: { inert: '', 'aria-hidden': 'true' } });
  (document.getElementById('ui-root') ?? document.body).append(layer);
  return layer;
}

export function placeCardMotionPiece(layer: HTMLElement, node: HTMLElement, box: DOMRect): HTMLElement {
  const holder = el('div', { class: 'nrl-card-motion-piece' }, node);
  Object.assign(holder.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  layer.append(holder);
  return holder;
}

function playOverlay(layer: HTMLElement, animations: Animation[], signal?: AbortSignal, onStop?: () => void): Playback {
  let stopped = false;
  const skip = (): void => {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener('abort', skip);
    onStop?.();
    for (const animation of animations) animation.cancel();
    layer.remove();
  };
  signal?.addEventListener('abort', skip, { once: true });
  void Promise.allSettled(animations.map(animation => animation.finished)).then(skip);
  return { active: () => layer.isConnected, skip };
}

function flash(layer: HTMLElement, box: DOMRect, name: string, delay: number, duration: number): Animation {
  const white = placeCardMotionPiece(layer, el('div', { class: 'nrl-card-motion-flash' }), box);
  return animateCardUi(white, name, [{ opacity: 0 }, { opacity: .85, offset: .2 }, { opacity: 0 }], duration,
    { delay, fade: [{ opacity: 0 }, { opacity: .28 }, { opacity: 0 }] });
}

function deckOffset(box: DOMRect): string {
  // Allow half the scrollbar width at the deck edge, keeping the 12px inset on phones.
  const pad = Math.max(12, (innerWidth - document.documentElement.clientWidth) / 2);
  return `translate(${Math.max(0, innerWidth - pad - box.right)}px, ${-box.top}px) rotate(14deg)`;
}

export function revealCards(
  cards: { face: HTMLElement; gold?: boolean; staff?: boolean }[], viewport: HTMLElement,
  mode: 'deal' | 'turn' | 'backs' = 'deal',
): Playback | undefined {
  if (!cardMotionAvailable()) return;
  const layer = cardMotionLayer('nrl-card-motion-reveal');
  const view = viewport.getBoundingClientRect();
  layer.style.setProperty('--card-motion-top', `${Math.max(0, view.top)}px`);
  layer.style.setProperty('--card-motion-bottom', `${Math.max(0, innerHeight - view.bottom)}px`);
  const animations: Animation[] = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [index, { face, gold, staff }] of cards.entries()) {
    const snapshot = cardSnapshot(face);
    if (!snapshot) continue;
    const { box, node } = snapshot;
    if (box.bottom <= view.top || box.top >= view.bottom || box.right <= view.left || box.left >= view.right) continue;
    const back = placeCardMotionPiece(layer, mode === 'backs' ? node : cardBack(face.classList.contains('nrl-cardpart-mini') ? 'mini' : 'face'), box);
    const delay = mode === 'turn' ? 0 : index * motion.dealGap;
    const dealt = delay + (mode === 'turn' ? 0 : motion.deal);
    const turn = dealt + (gold && !reduced ? motion.goldWait : 0);
    const replacement = staff ? motion.staffTag + motion.staffDrop : 0;
    const arrival = turn + replacement;
    const turnDuration = reduced ? motion.fade : motion.flip;
    const duration = mode === 'backs' ? dealt : arrival + (staff ? motion.staffArrival : turnDuration);
    // Only the artwork moves. The real face stays in place and receives taps and focus.
    const visibility = face.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: .999 }, { opacity: 1 }],
      { duration, fill: 'backwards' });
    visibility.id = 'card-reveal-visibility';
    animations.push(visibility);
    if (mode !== 'turn') {
      animations.push(animateCardUi(back, 'card-deal', [{ transform: deckOffset(box), opacity: 0 }, { transform: 'none', opacity: 1 }],
        motion.deal, { delay, fill: 'backwards' }));
    }
    if (mode === 'backs') continue;

    const front = placeCardMotionPiece(layer, node, box);
    if (staff) {
      const ribbon = node.querySelector<HTMLElement>('.nrl-cardpart-ribbon');
      if (ribbon) {
        const banner = placeCardMotionPiece(layer, el('span', { class: 'nrl-card-motion-stamp', text: ribbon.textContent ?? '' }),
          new DOMRect(box.left, box.top, box.width, box.height));
        animations.push(animateCardUi(banner, 'card-staff-tag', [{ opacity: 0, transform: 'translateX(-100%)' }, { opacity: 1, transform: 'none' }],
          motion.staffTag, { delay: turn, fill: 'backwards' }),
        animateCardUi(banner, 'card-staff-tag-out', fadeOut, motion.staffArrival, { delay: arrival, fill: 'forwards', fade: fadeOut }));
        banner.style.visibility = 'hidden';
        animations.push(banner.animate([{ visibility: 'visible' }, { visibility: 'visible' }],
          { delay: turn, duration: replacement + motion.staffArrival }));
      }
      animations.push(animateCardUi(back, 'card-staff-drop', [{ transform: 'none', opacity: 1 }, { transform: 'translateY(46px)', opacity: 0 }],
        motion.staffDrop, { delay: turn + motion.staffTag, fill: 'forwards', fade: fadeOut }));
      animations.push(animateCardUi(front, 'card-staff-arrival', [{ transform: 'translateY(-80px) scale(.7)', opacity: 0 },
        { transform: 'none', opacity: 1 }], motion.staffArrival, { delay: arrival, fill: 'backwards' }));
    } else {
      const half = reduced ? motion.fade : motion.flip / 2;
      const perspective = 'perspective(650px)';
      animations.push(
        animateCardUi(back, 'card-turn-back', [{ transform: `${perspective} rotateY(0deg)` }, { transform: `${perspective} rotateY(-90deg)`, opacity: 0 }],
          half, { delay: turn, fill: 'forwards', fade: fadeOut }),
        animateCardUi(front, 'card-turn-face', [{ transform: `${perspective} rotateY(90deg)`, opacity: 0 }, { transform: `${perspective} rotateY(0deg)`, opacity: 1 }],
          half, { delay: turn + (reduced ? 0 : half), fill: 'backwards' }),
      );
    }
    if (gold && !reduced) {
      const at = staff ? arrival + motion.staffArrival : turn + motion.flip / 2;
      animations.push(flash(layer, box, 'card-gold-flash', at, motion.goldFlash));
      const rays = placeCardMotionPiece(layer, el('div', { class: 'nrl-card-motion-rays' }), box);
      const foil = placeCardMotionPiece(layer, el('div', { class: 'nrl-card-motion-foil' }), box);
      animations.push(
        animateCardUi(rays, 'card-gold-rays', [{ opacity: 0, transform: 'scale(.7) rotate(0)' },
          { opacity: .8, offset: .25 }, { opacity: 0, transform: 'scale(1.6) rotate(35deg)' }], motion.flip, { delay: at }),
        animateCardUi(foil, 'card-gold-foil', [{ opacity: 1, backgroundPosition: '160% 0' }, { opacity: 1, backgroundPosition: '-60% 0' }],
          motion.flip, { delay: at }),
      );
    }
  }
  // Initial scripted focus can also match :focus-visible. Only follow navigation during this reveal.
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const playback = playOverlay(layer, animations, undefined, () => listeners.abort());
  let tabbing = false;
  document.addEventListener('keydown', event => { tabbing = event.key === 'Tab'; }, options);
  document.addEventListener('keyup', () => { tabbing = false; }, options);
  document.addEventListener('focus', event => {
    if (tabbing && cards.some(({ face }) => face === event.target)) playback.skip();
  }, options);
  return playback;
}

function travel(from: DOMRect, to: DOMRect, scale: number, lift = 0): string {
  const x = to.left + (to.width - from.width) / 2 - from.left;
  const y = to.top + (to.height - from.height) / 2 - from.top + lift;
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

function ring(layer: HTMLElement, box: DOMRect, colour: string, delay: number, duration: number, name: string): Animation {
  const pulse = placeCardMotionPiece(layer, el('div', { class: 'nrl-card-motion-ring', attrs: { style: `--card-motion-colour:${colour}` } }), box);
  return animateCardUi(pulse, name, [{ transform: 'scale(.9)', opacity: 0 },
    { opacity: 1, offset: .18 }, { transform: 'scale(1.35)', opacity: 0 }], duration,
  { delay, fade: [{ opacity: 0 }, { opacity: .7 }, { opacity: 0 }] });
}

/**
 * The card lifts (lift), then arcs and shrinks into `slot` (take), which rings once (slotRing).
 * `wait` holds the card where it was first; `stamp` lands a word on it then (stamp, overshoot),
 * as a signing stamps SIGNED (docs/specs/recruit-redesign.md §6). `minScale` lets a small dock
 * tab take the card down to its size. A signal cancels this take. `layerClass` goes on its layer
 * (`nrl-card-motion-under-toasts` keeps it under the toast lane). Returns when the take ends,
 * in ms from now, or undefined.
 */
export function takeCardMotion(source: Snapshot | undefined, slot: HTMLElement | null | undefined, colour: string,
  { wait = 0, stamp, minScale = .6, signal, layerClass = '' }:
    { wait?: number; stamp?: { text: string; at: number }; minScale?: number; signal?: AbortSignal; layerClass?: string } = {}): number | undefined {
  if (!source || signal?.aborted) return;
  const destination = slot?.getBoundingClientRect();
  const realSlot = destination?.width && destination.height;
  const box = realSlot ? destination : new DOMRect(innerWidth / 2 - 21, innerHeight - 125, 42, 58);
  const layer = cardMotionLayer(layerClass);
  const illustrated = !realSlot
    ? placeCardMotionPiece(layer, el('div', { class: 'nrl-card-motion-slot' }), box) : undefined;
  const ghost = placeCardMotionPiece(layer, source.node, source.box);
  const scale = Math.max(minScale, Math.min(box.width / source.box.width, box.height / source.box.height));
  const finish = wait + motion.lift + motion.take;
  const animations = [
    animateCardUi(ghost, 'card-lift', [{ transform: 'none' }, { transform: 'translateY(-10px)' }], motion.lift,
      { delay: wait, fill: 'forwards' }),
    animateCardUi(ghost, 'card-into-hand', [{ transform: 'translateY(-10px)', opacity: 1 },
      { transform: travel(source.box, box, (1 + scale) / 2, -44), offset: .5 },
      { transform: travel(source.box, box, scale), opacity: 0 }], motion.take,
    { delay: wait + motion.lift, easing: motion.takeCurve, fill: 'forwards', fade: fadeOut }),
    ring(layer, box, colour, finish, motion.slotRing, 'card-hand-ring'),
  ];
  if (stamp) {
    const word = el('span', { class: 'nrl-card-motion-stamp nrl-card-motion-signed', text: stamp.text, attrs: { style: `--card-motion-colour:${colour}` } });
    ghost.append(word);
    animations.push(animateCardUi(word, 'card-stamp', [{ transform: 'rotate(-8deg) scale(1.6)', opacity: 0 },
      { transform: 'rotate(-8deg) scale(1)', opacity: 1 }], motion.stamp, { delay: stamp.at, easing: motion.overshoot, fill: 'both' }));
  }
  if (illustrated) animations.push(animateCardUi(illustrated, 'card-hand-slot', fadeOut, motion.slotRing,
    { delay: finish, fade: fadeOut }));
  playOverlay(layer, animations, signal);
  return wait + motion.lift + motion.take;
}

export function playCardMotion(source: Snapshot | undefined, target: Snapshot | undefined, colour: string, text: string): void {
  if (!source || !target) return;
  const layer = cardMotionLayer();
  const ghost = placeCardMotionPiece(layer, source.node, source.box);
  const player = placeCardMotionPiece(layer, target.node, target.box);
  const tag = el('span', { class: 'nrl-card-motion-stamp', text, attrs: { style: `--card-motion-colour:${colour}` } });
  const label = placeCardMotionPiece(layer, tag, target.box);
  playOverlay(layer, [
    animateCardUi(ghost, 'card-onto-player', [{ transform: 'none', opacity: 1 },
      { transform: travel(source.box, target.box, .6), opacity: 0 }], motion.play, { fill: 'forwards', fade: fadeOut }),
    animateCardUi(player, 'card-player-after', [{ opacity: 1, offset: 0 }, { opacity: 1, offset: .78 }, { opacity: 0 }],
      motion.play + motion.effect, { fade: fadeOut }),
    ring(layer, target.box, colour, motion.play, motion.burst, 'card-player-burst'),
    animateCardUi(label, 'card-effect-tag', [{ transform: 'translateY(10px)', opacity: 0 },
      { transform: 'none', opacity: 1, offset: .65 }, { opacity: 0 }], motion.effect, { delay: motion.play, fill: 'backwards',
      fade: [{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }] }),
  ]);
}

export function duplicateCardMotion(source: Snapshot | undefined, twin: Snapshot | undefined, level: 2 | 3): void {
  if (!source || !twin) return;
  const layer = cardMotionLayer();
  const { box } = twin;
  // An active twin may be off-screen. The pick becomes the stage for that upgrade.
  const from = source.box === box ? new DOMRect(box.x, box.y - 56, box.width, box.height) : source.box;
  const ghost = placeCardMotionPiece(layer, source.node, from);
  const base = placeCardMotionPiece(layer, twin.node, box);
  const scale = Math.max(.6, box.width / from.width);
  const pip = (twin.node.querySelector('[data-pip="next"]') ??
    twin.node.querySelector(`.nrl-cardpart-pips > :nth-child(${level})`)) as HTMLElement | null;
  const stamp = placeCardMotionPiece(layer, el('span', { class: 'nrl-card-motion-stamp', text: `Level ${ROMAN[level]}` }), box);
  const reveal = motion.duplicate + motion.levelFlash;
  const animations = [
    animateCardUi(base, 'card-twin', [{ opacity: 1, offset: 0 }, { opacity: 1, offset: .9 }, { opacity: 0 }],
      reveal + motion.stamp, { fade: fadeOut }),
    animateCardUi(ghost, 'card-duplicate', [{ transform: 'none', opacity: 1 },
      { transform: travel(from, box, scale), opacity: .9, offset: .9 },
      { transform: travel(from, box, scale), opacity: 0 }],
    motion.duplicate, { fill: 'forwards', fade: fadeOut }),
    flash(layer, box, 'card-level-flash', motion.duplicate, motion.levelFlash),
    animateCardUi(stamp, 'card-level-stamp', [{ transform: 'rotate(-8deg) scale(1.5)', opacity: 0 },
      { transform: 'rotate(-8deg) scale(1)', opacity: 1 }], motion.stamp,
    { delay: reveal, easing: motion.overshoot, fill: 'both' }),
  ];
  if (pip) animations.push(animateCardUi(pip, 'card-level-pip', [{ backgroundColor: 'transparent' }, { backgroundColor: 'white' }],
    motion.stamp, { delay: reveal, fill: 'forwards' }));
  playOverlay(layer, animations);
}

export function fatigueBarMotion(fill: HTMLElement, before: number, after: number, delay = 0, duration: number = motion.recovery): Animation {
  const widths = [
    { width: `${100 * before / WEEKLY_FATIGUE.MAX}%` },
    { width: `${100 * after / WEEKLY_FATIGUE.MAX}%` },
  ];
  return animateCardUi(fill, 'card-fatigue-bar', widths, duration, { delay, fill: 'backwards' });
}

interface FatigueChange { name: string; before: number; after: number }

/** Draw the real recovery values even when the coach plays the card away from Squad. */
export function fatigueSquadMotion(lanes: readonly (readonly FatigueChange[])[], ice: boolean): void {
  if (!cardMotionAvailable() || lanes.every(lane => !lane.length)) return;
  const layer = cardMotionLayer();
  const panel = el('div', { class: 'nrl-card-motion-fatigue' },
    el('strong', { text: ice ? 'Ice baths' : 'Weekly recovery' }));
  const grid = el('div', { class: 'nrl-card-motion-fatigue-grid' });
  const animations: Animation[] = [];
  panel.append(grid);
  layer.append(panel);
  for (const [index, players] of lanes.entries()) {
    if (!players.length) continue;
    const lane = el('div', { class: 'nrl-card-motion-fatigue-lane' });
    grid.append(lane);
    const delay = ice ? index * motion.laneGap : 0;
    const duration = ice ? motion.wash : motion.recovery;
    // The overlay is inert and fades quickly, so keep each lane readable without scrolling.
    const shown = [...players].sort((a, b) => b.before - a.before).slice(0, 3);
    for (const player of shown) {
      const fill = el('span', { attrs: { style: `width:${100 * player.after / WEEKLY_FATIGUE.MAX}%` } });
      lane.append(el('div', { class: 'nrl-card-motion-fatigue-player' },
        el('span', { text: player.name }), el('span', { text: String(player.after) }),
        el('span', { class: 'nrl-card-motion-fatigue-track' }, fill)));
      animations.push(fatigueBarMotion(fill, player.before, player.after, delay, duration));
    }
    if (players.length > shown.length) lane.append(el('span', { text: `+${players.length - shown.length} more` }));
    if (ice) {
      const wash = el('div', { class: 'nrl-card-motion-wash' });
      lane.append(wash);
      animations.push(animateCardUi(wash, 'card-ice-wash', [
        { transform: 'translateX(-100%)', opacity: 0 }, { opacity: .7, offset: .35 },
        { transform: 'translateX(100%)', opacity: 0 },
      ], motion.wash, { delay, fade: [{ opacity: 0 }, { opacity: .4 }, { opacity: 0 }] }));
    }
  }
  const end = ice ? motion.wash + (lanes.length - 1) * motion.laneGap : motion.recovery;
  animations.push(animateCardUi(panel, 'card-fatigue-receipt', fadeOut, motion.fade, { delay: end, fade: fadeOut }));
  playOverlay(layer, animations);
}
