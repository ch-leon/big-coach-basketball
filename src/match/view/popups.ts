// src/match/view/popups.ts — what to shout about (BAK-208 §6). Pure: maps a
// sim event to the pop-up word over the player's head, its tone and whether it
// is a big moment (impact.ts gives it a tier). popupLayer.ts draws them.
import { CALL_LABEL, isCoachCall } from '../league/calls';
import { POSTS_CHARGE_PLAY, playOfDetail } from '../league/plays';
import type { SimEvent } from '../core/snapshot';
import { saveKind } from './impact';

export type PopupTone = 'attack' | 'defence' | 'neutral' | 'bad';

export interface Popup {
  word: string;
  /** Second line: the player's surname (a bonus try's says where it was scored from). */
  sub: string;
  tone: PopupTone;
  /** A big moment: larger text, and an impact tier (impact.ts). */
  big: boolean;
  /** How long it stays up, real ms. */
  ms: number;
  /** Third line: the special skill that fired ("DANCING FEET II"), in the trait colour. */
  trait?: string;
  /** A set play just called (#825): the word snaps in. The layer drops the snap under reduced motion. */
  punch?: boolean;
  /** A play that broke down (#825): the same word, drawn quieter. */
  muted?: boolean;
  /** Keep the ball and the tackle visible when the scoreboard forces the call down. */
  save?: boolean;
}

/** Trait line colour: the one colour no tone uses, so a firing trait always reads. */
export const TRAIT_COLOR = '#d9a5ff';

export const POPUP_MS = 1200;
export const POPUP_BIG_MS = 1700;
// What a big moment does to the clock and camera is impact.ts (#631).

const WORDS: Readonly<Record<string, { word: string; tone: PopupTone; big?: boolean }>> = {
  'break-tackle': { word: 'BUST!', tone: 'attack', big: true },
  fend: { word: 'FEND!', tone: 'attack' },
  offload: { word: 'OFFLOAD!', tone: 'attack' },
  dart: { word: 'DART!', tone: 'attack' },
  step: { word: 'STEP!', tone: 'attack' },
  'big-hit': { word: 'BIG HIT!', tone: 'defence', big: true },
  strip: { word: 'STRIP!', tone: 'defence', big: true },
  intercept: { word: 'INTERCEPT!', tone: 'defence', big: true },
  'cut-out': { word: 'CUT-OUT!', tone: 'attack' },
  gamble: { word: 'GAMBLED!', tone: 'bad' },
  error: { word: 'KNOCK-ON!', tone: 'bad' },
  'error:forward-pass': { word: 'FORWARD PASS!', tone: 'bad' },
  scrum: { word: 'SCRUM', tone: 'neutral' },
  'scrum-win:steal': { word: 'AGAINST THE FEED!', tone: 'defence', big: true },
  handover: { word: 'HANDOVER', tone: 'neutral' },
  kick: { word: 'KICK!', tone: 'neutral' },
  regather: { word: 'REGATHER!', tone: 'attack', big: true },
  drop: { word: 'DROPPED!', tone: 'bad' },
  // Kick contests (#99): a loose ball both sides are near, over the man nearest it.
  'loose-ball': { word: 'LOOSE BALL!', tone: 'neutral' },
  // A clean break only (#638); popupFor drops a half break.
  'line-break': { word: 'LINE BREAK!', tone: 'attack', big: true },
  try: { word: 'TRY!', tone: 'attack', big: true },
  // Legs and the wrestle (§8): a quick play-the-ball off a short wrestle, a player whose legs are gone (COOKED!, not to be confused with running out of gas).
  'quick-ptb': { word: 'QUICK PTB!', tone: 'attack' },
  gassed: { word: 'COOKED!', tone: 'bad' },
  // Sprint and gas (§8.2): caught from behind after a break.
  'run-down': { word: 'RUN DOWN!', tone: 'defence', big: true },
  // Held up over the line (#652): over the first man in the tackle.
  'held-up': { word: 'HELD UP!', tone: 'defence', big: true },
  'tackle:ankle-tap': { word: 'ANKLE TAP!', tone: 'defence', big: true },
  'tackle:try-saver': { word: 'TRY-SAVER!', tone: 'defence', big: true },
  'cover-miss': { word: 'MISSED!', tone: 'bad' },
  // Ball-watching (#1203): over the defender, once the runner is past him in his channel; the start shows nothing.
  'lapse:caught': { word: 'BALL WATCHING!', tone: 'bad' },
  // Interchanges (BAK-207 2b): over the man coming on.
  interchange: { word: 'ON!', tone: 'neutral' },
  'fresh-impact': { word: 'FRESH LEGS', tone: 'neutral' },
  // Goal kicking (2c): the result over the kicker; a charge-down over the man who blocked it.
  conversion: { word: 'GOAL!', tone: 'attack' },
  'field-goal': { word: 'FIELD GOAL!', tone: 'attack', big: true },
  'charge-down': { word: 'CHARGED DOWN!', tone: 'defence', big: true },
  // Touch and dead ball (2d).
  touch: { word: 'TOUCH', tone: 'neutral' },
  '40-20': { word: '40/20!', tone: 'attack', big: true },
  'on-full': { word: 'ON THE FULL!', tone: 'bad' },
  'quick-tap': { word: 'QUICK TAP!', tone: 'attack' },
  'dead-ball': { word: 'DEAD BALL', tone: 'neutral' },
  'drop-out': { word: 'DROP-OUT', tone: 'neutral' },
  // Penalties (2e): over the man penalised; the captain's call over the taker; six again over the tackler.
  advantage: { word: 'ADVANTAGE', tone: 'neutral' },
  'advantage-over': { word: 'PLAY ON', tone: 'neutral' },
  'advantage-over:tackle-zero': { word: 'TACKLE ZERO', tone: 'neutral' },
  penalty: { word: 'PENALTY!', tone: 'bad', big: true },
  'six-again': { word: 'SIX AGAIN!', tone: 'attack' },
  'penalty-choice': { word: 'TAP AND GO', tone: 'neutral' },
  'penalty-goal': { word: 'GOAL!', tone: 'attack' },
  // Injuries (2f): over the man hurt in the tackle.
  injury: { word: 'HURT!', tone: 'bad' },
  // Coach calls (#73): the call, over the man it goes through.
  'coach-call': { word: 'CALL!', tone: 'neutral' },
  // Sin bins (#71): over the man marched, and over him again when he is back.
  'sin-bin': { word: 'SIN BIN!', tone: 'bad', big: true },
  'sin-bin-return': { word: 'BACK ON', tone: 'neutral' },
  // Set plays (#326): the play's short name over the man who calls it ("BLOCK PLAY!"), and a play
  // that breaks down over the man who tucks it. Neither is a big moment: a play's line break or try is.
  'set-play': { word: 'PLAY!', tone: 'attack' },
  'signature-play': { word: `${POSTS_CHARGE_PLAY.short.toUpperCase()}!`, tone: 'attack' },
  // Flat chat (specials.md): over the man as his tank fills, whoever called it.
  'special:flat-chat': { word: 'FLAT CHAT!', tone: 'attack' },
  'special:flat-chat:coach': { word: 'FLAT CHAT!', tone: 'attack' },
  // The big one and Line him up (specials.md): over the man as it fires.
  'special:big-one': { word: 'THE BIG ONE!', tone: 'attack' },
  'special:big-one:coach': { word: 'THE BIG ONE!', tone: 'attack' },
  'special:line-him-up': { word: 'LINE HIM UP!', tone: 'defence' },
  'special:line-him-up:coach': { word: 'LINE HIM UP!', tone: 'defence' },
  'play-breaks-down': { word: 'BROKE DOWN', tone: 'neutral' },
  // Chasing late (#651): over the half of the side that has to chase it.
  chase: { word: 'CHASING!', tone: 'attack' },
};

/** The captain's call on a penalty (2e). */
const CALL_WORDS: Readonly<Record<string, string>> = { goal: 'GOING FOR GOAL', tap: 'TAP AND GO', touch: 'FOR TOUCH' };

/** A bust out of a wrestle (the defenders' grip went first) reads differently from one at contact. */
const LATE_BUST = 'BROKE FREE!';

/** A bonus try's second line, in place of the scorer's name (the ticker names him). */
export const BONUS_SUB = 'FROM THE ZONE';

/** A kick's pop-up names its type (BAK-208 §4.4). */
const KICK_WORDS: Readonly<Record<string, string>> = {
  bomb: 'BOMB!',
  grubber: 'GRUBBER!',
  chip: 'CHIP!',
  'cross-field': 'CROSS-FIELD!',
};

/**
 * A coach's call that paid off (#639), over the man who made it count: the call's own result
 * ("SHIFT LEFT +18M") under COACH'S CALL!. It stays up as long as a big moment but takes no
 * impact tier (it is shown directly, not through impactTier): the moment it settles on has had its own.
 */
export function callPaidPopup(result: string): Popup {
  return { word: "COACH'S CALL!", sub: result.toUpperCase(), tone: 'attack', big: false, ms: POPUP_BIG_MS };
}

export function surnameOf(name: string | undefined): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? '';
}

/**
 * The pop-up for an event, or null for routine events (tackles, set starts).
 * A tackle that a trait shaped (a Wrecking Ball driving through it) does get
 * one, so every firing trait is seen.
 */
export function popupFor(e: SimEvent, sameTick?: readonly SimEvent[]): Popup | null {
  // On the last the replay offer and commentary already give the handover.
  if (e.kind === 'handover' && sameTick?.some(a => a.kind === 'held-up' && a.tick === e.tick)) return null;
  if (e.kind === 'line-break' && e.detail === 'half') return null;
  if (e.kind === 'goal-line-stand') return { word: 'REPEAT SET', sub: 'ON THE LINE', tone: 'attack', big: true, ms: 2400 };
  if (e.kind === 'dead-ball' && (e.detail === 'drop-out' || e.detail === 'held')) return { word: 'DROP-OUT!', sub: 'FORCED IN-GOAL', tone: 'attack', big: true, ms: POPUP_BIG_MS };
  const w = WORDS[`${e.kind}:${e.detail}`] ?? WORDS[e.kind] ?? (e.trait && e.kind === 'tackle' ? { word: 'DRIVE!', tone: 'attack' as const } : undefined);
  if (!w) return null;
  // A kick at goal that misses reads as a miss, whichever kind it was.
  if ((e.kind === 'conversion' || e.kind === 'field-goal' || e.kind === 'penalty-goal') && e.detail === 'missed') {
    return { word: 'MISSED!', sub: surnameOf(e.player).toUpperCase(), tone: 'bad', big: false, ms: POPUP_MS };
  }
  const big = w.big ?? false;
  const word = e.recalled ? 'BACK FOR PENALTY'
    : e.kind === 'kick' && e.detail && KICK_WORDS[e.detail]
      ? KICK_WORDS[e.detail]!
      : e.kind === 'break-tackle' && e.detail === 'wrestle'
        ? LATE_BUST
        : e.kind === 'try' && e.detail === 'bonus'
          ? 'BONUS TRY!'
          : e.kind === 'touch' && e.detail === 'bundled'
            ? 'INTO TOUCH!'
            : e.kind === 'set-play' && playOfDetail(e.detail)
              ? `${playOfDetail(e.detail)!.short.toUpperCase()}!`
            : e.kind === 'coach-call' && e.detail && isCoachCall(e.detail)
              ? `${CALL_LABEL[e.detail].toUpperCase()}!`
              : e.kind === 'error' && e.detail === 'contact'
              ? 'SPILLED!'
              : e.kind === 'regather' && e.detail === 'contest'
              ? 'TAPS IT BACK!'
              : e.kind === 'drop' && e.detail === 'knock-on'
              ? 'KNOCK-ON!'
              : e.kind === 'penalty-choice'
              ? (CALL_WORDS[e.detail ?? 'tap'] ?? w.word)
              : w.word;
  // A bonus try points at the zone it was grounded in (#77; zoneLayer.ts lights it).
  const sub = e.kind === 'try' && e.detail === 'bonus' ? BONUS_SUB
    : e.kind === 'dart' && e.detail === 'tired-marker' ? 'TIRED MARKER'
    : e.kind === 'advantage' || e.kind === 'advantage-over' ? ''
    : (e.kind === 'signature-play' ? e.player ?? '' : surnameOf(e.player)).toUpperCase();
  const p: Popup = { word, sub, tone: w.tone, big, ms: big || e.kind === 'fresh-impact' ? POPUP_BIG_MS : POPUP_MS };
  if (saveKind(e)) p.save = true;
  if (e.trait) p.trait = e.trait.toUpperCase();
  // The launch snaps; a breakdown stays the small neutral word, drawn quieter (#825).
  if (e.kind === 'set-play') p.punch = true;
  if (e.kind === 'play-breaks-down') p.muted = true;
  return p;
}

/**
 * How big a shout is through its life (0..1), before the camera's zoom.
 * A punched one (#825) starts small, overshoots, and settles; the ordinary one eases up once.
 */
export function popupPop(u: number, punch: boolean): number {
  if (punch) {
    if (u < 0.08) return 0.4 + (u / 0.08) * 0.8;
    if (u < 0.16) return 1.2 - ((u - 0.08) / 0.08) * 0.2;
    return 1;
  }
  return u < 0.12 ? 0.6 + (u / 0.12) * 0.4 : 1;
}

/** Text colour per tone (team colour is applied by the layer for attack/defence when known). */
export const TONE_COLOR: Readonly<Record<PopupTone, string>> = {
  attack: '#ffe14a',
  defence: '#ff6b4a',
  neutral: '#f4ecd8',
  bad: '#ff4a4a',
};

/** Screen px kept clear of the camera's edge (N15.6). A line of a pop-up is about this tall. */
export const POPUP_EDGE = 8;
export const POPUP_LINE_H = 22;
/** Half the widest word, screen px, so the sides of the word stay on screen. */
export const POPUP_HALF_W = 64;
/** Screen px between two shouts the clamp has pulled onto the same edge. */
export const POPUP_GAP = 2;

/** The camera's visible rectangle, in world px. */
export interface PopupView {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Allow for the score bar plus the tackle and finish chips on short phones.
// At Larger text they reach 98 CSS px. The usual edge margin keeps the gap.
export function popupSafeView(view: PopupView, zoom: number): PopupView {
  if (zoom <= 0 || view.height * zoom > 450) return view;
  const inset = Math.min(100 / zoom, view.height / 3);
  return { ...view, top: view.top + inset, height: view.height - inset };
}

/** World px a pop-up's text occupies at this zoom (it is drawn at 1/zoom so it stays screen-sized). */
export function popupTextHeight(lines: number, zoom: number): number {
  return (Math.max(1, lines) * POPUP_LINE_H) / Math.max(zoom, 1e-3);
}

/**
 * Keep a pop-up's anchor inside the camera (N15.6, finding 4). The text hangs
 * upward from `anchor` (origin at its bottom edge) and is `textH` world px tall.
 * At ×8 a 40 px lift over a man near the top of the view walks off the screen;
 * this pulls the anchor back in, on every edge.
 */
export function clampPopupAnchor(
  anchor: { x: number; y: number },
  textH: number,
  view: PopupView,
  zoom: number,
): { x: number; y: number } {
  const z = Math.max(zoom, 1e-3);
  if (!(view.width > 0) || !(view.height > 0)) return { x: anchor.x, y: anchor.y };
  const mx = Math.min(POPUP_HALF_W / z, view.width / 2);
  const my = Math.min(POPUP_EDGE / z, view.height / 2);
  const left = view.left + mx;
  const right = view.left + view.width - mx;
  const top = view.top + my;
  const bottom = view.top + view.height - my;
  const x = left <= right ? Math.min(right, Math.max(left, anchor.x)) : view.left + view.width / 2;
  const room = Math.max(0, bottom - top);
  const h = Math.min(Math.max(0, textH), room);
  const minY = top + h;
  const maxY = bottom;
  const y = minY <= maxY ? Math.min(maxY, Math.max(minY, anchor.y)) : top + h;
  return { x, y };
}

/** A shout already on screen: anchor at the bottom edge, height in world px. */
export interface PopupBox {
  x: number;
  y: number;
  h: number;
}

function boxesOverlap(a: PopupBox, b: PopupBox, half: number): boolean {
  if (Math.abs(a.x - b.x) >= half * 2) return false;
  // Each text hangs upward from its anchor, so it occupies (y − h, y).
  return a.y > b.y - b.h && a.y - a.h < b.y;
}

/**
 * Clamp, then keep this shout off the ones already placed. The clamp pulls two
 * shouts near the top onto the same edge and undoes the midfield stack; this
 * drops the later one below, and steps it sideways if the view has no room.
 */
export function placePopup(
  anchor: { x: number; y: number },
  textH: number,
  taken: readonly PopupBox[],
  view: PopupView,
  zoom: number,
  feet?: { x: number; y: number },
  avoidActor = false,
): { x: number; y: number } {
  const z = Math.max(zoom, 1e-3);
  const half = POPUP_HALF_W / z;
  const gap = POPUP_GAP / z;
  let pos = clampPopupAnchor(anchor, textH, view, zoom);
  for (const hit of taken) {
    if (!boxesOverlap({ x: pos.x, y: pos.y, h: textH }, hit, half)) continue;
    let next = clampPopupAnchor({ x: pos.x, y: hit.y + textH + gap }, textH, view, zoom);
    if (boxesOverlap({ x: next.x, y: next.y, h: textH }, hit, half)) {
      const dir = pos.x >= hit.x ? 1 : -1;
      const stepped = clampPopupAnchor({ x: hit.x + dir * (half * 2 + gap), y: next.y }, textH, view, zoom);
      next = boxesOverlap({ x: stepped.x, y: stepped.y, h: textH }, hit, half)
        ? clampPopupAnchor({ x: hit.x - dir * (half * 2 + gap), y: next.y }, textH, view, zoom)
        : stepped;
    }
    pos = next;
  }
  // On a short pitch view the top clamp can put the call straight over the tackle.
  // Prefer the right of the contact. The replay offer lives on the left.
  if (feet && pos.y > anchor.y && pos.y - textH < feet.y + gap && Math.abs(pos.x - feet.x) < 2 * half) {
    const offset = 2 * half + gap;
    const right = feet.x + offset;
    const x = right + half <= view.left + view.width ? right : feet.x - offset;
    const beside = clampPopupAnchor({ x, y: pos.y }, textH, view, z);
    if (!taken.some(box => boxesOverlap({ ...beside, h: textH }, box, half))) return beside;
  }
  // The large-player try word and its name line can extend into the scorer's taller art.
  // Only that opt-in case asks for this extra clearance; saves and ordinary popups keep
  // their established placement above the player.
  if (feet && avoidActor) {
    const actorHalf = 28 / z;
    const actorTop = feet.y - 64 / z;
    const actorBottom = feet.y + 4 / z;
    const overlapsActor = (candidate: { x: number; y: number }): boolean => {
      const horizontal = Math.abs(candidate.x - feet.x) < half + actorHalf;
      const vertical = candidate.y > actorTop && candidate.y - textH < actorBottom;
      return horizontal && vertical;
    };
    if (overlapsActor(pos)) {
      const offset = half + actorHalf + gap;
      const directions = pos.x >= feet.x ? [1, -1] : [-1, 1];
      for (const direction of directions) {
        const beside = clampPopupAnchor({ x: feet.x + direction * offset, y: pos.y }, textH, view, z);
        if (overlapsActor(beside)) continue;
        if (taken.some(box => boxesOverlap({ ...beside, h: textH }, box, half))) continue;
        return beside;
      }
    }
  }
  return pos;
}
