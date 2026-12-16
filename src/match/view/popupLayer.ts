// src/match/view/popupLayer.ts — draws pop-ups (popups.ts) over players on a
// Phaser scene: pooled texts that follow the player, drift up and fade.
import Phaser from 'phaser';
import type { Side } from '../core/snapshot';
import { popupSpace } from './popupSpace';
import { reducedMotion } from './impact';
import { POPUP_LINE_H, TONE_COLOR, TRAIT_COLOR, placePopup, popupPop, popupSafeView, type Popup, type PopupBox, type PopupView } from './popups';

interface Live {
  text: Phaser.GameObjects.Text;
  side: Side;
  slot: number;
  born: number;
  ms: number;
  /** Stagger so two pop-ups on one player don't overlap. */
  lift: number;
  /** Extra lift (screen px) found on its first frame so it clears pop-ups already up over nearby players; null until placed. */
  clear: number | null;
  /** Lines of text (for its height when clearing). */
  lines: number;
  /** A set play's launch (#825): snap and overshoot, unless reduced motion is on. */
  punch: boolean;
  /** A breakdown (#825): the word stays, dimmer. */
  muted: boolean;
  save?: boolean;
  /** Try shouts also clear the scorer when the edge of the view hasn't clamped them. */
  tryGrounding?: boolean;
  /** A trait line moves with the pop-up it belongs to. */
  parent?: Live;
  /** Displacement from the clamped anchor, retained while that gap is clear. */
  offset?: { x: number; y: number };
}

const POOL = 6;
/** World px above the player's feet (just over the name tag). */
const BASE_LIFT = 40;
/** How far a pop-up drifts up over its life, world px. */
const DRIFT = 12;
/** Two pop-ups closer than this across (screen px) count as on top of each other; a line of text is about this tall. */
const CLEAR_W = 110;
const LINE_H = POPUP_LINE_H;
/** The trait line's size (screen px), under a big shout and a small one: readable on a phone (#348 M9). */
export const TRAIT_FONT_PX = { big: 16, small: 13 } as const;
/** Through a pop-up's life (0..1) the shout fades from here, and its trait line from later. */
const FADE_FROM = 0.66;
const TRAIT_FADE_FROM = 0.82;

export class PopupLayer {
  private readonly pool: Phaser.GameObjects.Text[] = [];
  private readonly live: Live[] = [];
  private now = 0;

  constructor(scene: Phaser.Scene, depth: number) {
    for (let i = 0; i < POOL; i++) {
      const t = scene.add
        .text(0, 0, '', {
          fontFamily: '"Oswald", "Arial Narrow", sans-serif',
          fontStyle: 'bold',
          fontSize: '16px',
          color: '#ffffff',
          stroke: '#10101c',
          strokeThickness: 4,
          align: 'center',
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(depth)
        .setVisible(false);
      this.pool.push(t);
    }
  }

  get active(): boolean { return this.live.length > 0; }

  show(p: Popup, side: Side, slot: number): void {
    const text = this.pool.find((t) => !t.visible) ?? this.recycleOldest();
    if (!text) return;
    const stacked = this.live.filter((l) => l.side === side && l.slot === slot).length;
    const lines = [p.word, ...(p.sub ? [p.sub] : []), ...(p.trait ? [p.trait] : [])];
    text.setText(lines);
    text.setFontSize(p.muted ? 14 : p.big ? 22 : 16);
    text.setColor(TONE_COLOR[p.tone]);
    text.setAlpha(p.muted ? 0.72 : 1).setVisible(true);
    const main: Live = {
      text, side, slot, born: this.now, ms: p.ms, lift: BASE_LIFT + stacked * 18, clear: null, lines: lines.length,
      punch: !!p.punch && !reducedMotion(), muted: !!p.muted, save: !!p.save,
      tryGrounding: p.word === 'TRY!' || p.word === 'BONUS TRY!',
    };
    this.live.push(main);
    // The trait line is a second text so it can carry its own colour.
    let traitText: Phaser.GameObjects.Text | null = null;
    if (p.trait) {
      traitText = this.pool.find((t) => !t.visible) ?? null;
      if (traitText) {
        text.setText(lines.slice(0, -1));
        const size = p.big ? TRAIT_FONT_PX.big : TRAIT_FONT_PX.small;
        traitText.setText(p.trait).setFontSize(size).setColor(TRAIT_COLOR).setAlpha(1).setVisible(true);
        // Tucked directly under the word and name (both texts hang from their bottom edge).
        this.live.push({ text: traitText, side, slot, born: this.now, ms: p.ms, lift: BASE_LIFT + stacked * 18 - (size + 3), clear: 0, lines: 0, punch: false, muted: false, parent: main });
      }
    }
  }

  /**
   * Call every frame with the real delta and where each player's feet are.
   * `view` is the camera's visible rectangle in world px: the anchor is clamped
   * inside it (finding 4, clipped at the top at ×8).
   */
  update(
    deltaMs: number,
    zoom: number,
    feet: (side: Side, slot: number) => { x: number; y: number } | null,
    view?: PopupView,
    clearPlayers = false,
    obstacles?: readonly PopupView[],
  ): void {
    this.now += deltaMs;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]!;
      if ((this.now - l.born) / l.ms >= 1) {
        l.text.setVisible(false);
        this.live.splice(i, 1);
      }
    }
    // Oldest first, so a shout already up keeps its place and a new one moves aside.
    const safe = view && popupSafeView(view, zoom);
    const placed: PopupBox[] = [];
    const occupied = obstacles && [...obstacles];
    for (const l of this.live) {
      if (l.parent) continue;
      const trait = this.live.find(other => other.parent === l);
      const u = (this.now - l.born) / l.ms;
      const at = feet(l.side, l.slot);
      if (!at) {
        l.text.setAlpha(0);
        trait?.text.setAlpha(0);
        continue;
      }
      const pop = popupPop(u, l.punch);
      const alpha = (u > FADE_FROM ? 1 - (u - FADE_FROM) / (1 - FADE_FROM) : 1) * (l.muted ? 0.72 : 1);
      const traitAlpha = u > TRAIT_FADE_FROM ? 1 - (u - TRAIT_FADE_FROM) / (1 - TRAIT_FADE_FROM) : 1;
      if (safe && occupied && zoom > 0) {
        // Reserve the largest frame of the pop so a word does not jump to
        // another gap as it grows. Measure both texts, including the stroke.
        const width = Math.max(l.text.width, trait?.text.width ?? 0);
        const extra = trait ? trait.text.height + 1 : 0;
        const height = l.text.height + extra;
        const peak = l.punch ? 1.2 : 1;
        const anchor = { x: at.x, y: at.y - l.lift - DRIFT * u };
        const box = popupSpace(anchor, width, height, peak, safe, zoom, occupied, l.offset);
        if (!box) {
          // Retry on the next frame if even the screen edges are occupied.
          l.text.setAlpha(0);
          trait?.text.setAlpha(0);
          continue;
        }
        occupied.push(box);
        const x = box.left + box.width / 2, y = box.top + box.height;
        l.offset = box.offset;
        const size = box.scale * pop;
        l.text.setPosition(x, y - extra * size).setScale(size).setAlpha(alpha);
        trait?.text.setPosition(x, y).setScale(size).setAlpha(traitAlpha);
        continue;
      }
      if (l.clear === null) l.clear = this.clearance(l, at, zoom);
      const raw = { x: at.x, y: at.y - l.lift - l.clear / zoom - DRIFT * u };
      // The text's own height, plus the stroke, so the top of the word stays inside the view.
      const localH = (l.text.height > 0 ? l.text.height : Math.max(1, l.lines) * LINE_H) + 4;
      const textH = localH / Math.max(zoom, 1e-3);
      const largeTry = clearPlayers && l.tryGrounding === true;
      const pos = safe ? placePopup(raw, textH, placed, safe, zoom, l.save || clearPlayers ? at : undefined, largeTry) : raw;
      l.text.setPosition(pos.x, pos.y).setScale(pop / zoom).setAlpha(alpha);
      if (trait) {
        trait.text.setPosition(pos.x, pos.y + (trait.text.height + 1) * pop / zoom).setScale(pop / zoom).setAlpha(traitAlpha);
      }
      if (view) placed.push({ x: pos.x, y: pos.y, h: textH });
    }
  }

  /**
   * How much higher (screen px) a new pop-up must sit to clear the pop-ups
   * already showing over players near it — two things at one ruck (SIX AGAIN!
   * and QUICK PTB!) stack instead of printing over each other.
   */
  private clearance(l: Live, at: { x: number; y: number }, zoom: number): number {
    // Texts hang from their bottom edge: one spans [bottom − height, bottom] on screen.
    const base = (at.y - l.lift) * zoom;
    const h = Math.max(1, l.lines) * LINE_H;
    let extra = 0;
    for (let tries = 0; tries < 6; tries++) {
      const bottom = base - extra;
      const over = this.live.find((o) => {
        if (o === l || o.clear === null || !o.text.visible || o.lines === 0) return false;
        const oBottom = o.text.y * zoom;
        const oTop = oBottom - o.lines * LINE_H;
        return Math.abs(o.text.x - at.x) * zoom < CLEAR_W && bottom > oTop && bottom - h < oBottom;
      });
      if (!over) break;
      // Sit just above it.
      extra = base - (over.text.y * zoom - over.lines * LINE_H - 2);
    }
    return Math.max(0, extra);
  }

  private recycleOldest(): Phaser.GameObjects.Text | null {
    const oldest = this.live.shift();
    if (!oldest) return null;
    oldest.text.setVisible(false);
    // Its trait line goes with it: left live it would ride the parent's text, now another pop-up's.
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]!;
      if (l.parent !== oldest) continue;
      l.text.setVisible(false);
      this.live.splice(i, 1);
    }
    return oldest.text;
  }

  /** Drop every shout. A replay must not keep the live match's words on the rewound picture. */
  clear(): void {
    for (const l of this.live) l.text.setVisible(false);
    for (const t of this.pool) t.setVisible(false);
    this.live.length = 0;
  }

  destroy(): void {
    for (const t of this.pool) t.destroy();
    this.pool.length = 0;
    this.live.length = 0;
  }
}
