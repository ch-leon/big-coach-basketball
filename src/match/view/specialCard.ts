// src/match/view/specialCard.ts — the player's card when a special fires
// (docs/specs/specials.md, On screen). Every special shows it, whoever called it:
// the coach, or the player himself late in the half, or a rival. It comes in
// from a screen edge away from the ball and never covers it, shows his face,
// name, trait and one line from Mick, holds about 1.4 s while the playback
// eases to ×1 (LivePlayback's keyCap), and fades instead of sliding under
// reduced motion. The coach's own side's card sits on the left, a rival's on
// the right in his club's colours, each moving to the other edge when the ball
// is under it. The DOM part is thin; the choices are pure and tested.
import { SPECIALS_BY_ID, specialLine, type SpecialId } from '../../data/specials';
import { TRAITS, traitTier, traitTierLabel, type TraitLevel } from '../../data/traits';
import type { CardTier } from '../../data/cards';
import { mount } from '../../ui/dom';
import { tierFrameImage } from '../../ui/cards/tierFrames';
import { reducedMotion } from './impact';
import { surnameOf } from './popups';
import { portraitDataUrl } from '../../art/portrait';
import { kitFromColors } from '../../art/match/kit';
import type { RosterEntry, TeamSheet } from '../../sim/events';

/** How long the card holds on screen, and how long the playback stays eased to ×1 for it. */
export const SPECIAL_CARD_MS = 1400;
/** Its slide in and out (reduced motion: the same time, as a fade). */
export const SPECIAL_CARD_IN_MS = 220;
export const SPECIAL_CARD_OUT_MS = 260;
/** The widest the card gets, as a share of the screen (its CSS max-width): the band the ball must stay out of. */
export const SPECIAL_CARD_SHARE = 0.36;

export type CardEdge = 'left' | 'right';

/** What fired, who it was, and whose side he is on. */
export interface SpecialCardFacts {
  id: SpecialId;
  /** The coach's own side (else a rival's; the lab treats the home side as its own). */
  mine: boolean;
  /** The coach called it; else the player called it himself. */
  byCoach: boolean;
  /** The player's name as the sheet has it ("Sione Taufa"). */
  name: string;
  /** His trait level (II = Rare, III = Gold). */
  level: number;
  /** His club's colours, for the card's frame. */
  colors: readonly [string, string];
  /** Chooses Mick's line from the pool (presentation only: the tick, say). */
  pick: number;
}

export interface SpecialCardView {
  edge: CardEdge;
  /** The top line: "Coach's call", or "Taufa calls it himself". */
  kicker: string;
  /** His surname, as the card shows it. */
  name: string;
  /** "Posts charge · Wrecking Ball II · Rare". */
  move: string;
  /** His trait's tier (specials.md, Tiers): the frame round his face. */
  tier: CardTier;
  /** One of Mick's card lines. */
  line: string;
  colors: readonly [string, string];
}

const ROMAN = ['', 'I', 'II', 'III'];

/**
 * The edge the card comes in from: the coach's own side's on the left and a rival's
 * on the opposite edge, unless the ball (`ballX`, 0 at the screen's left to 1 at its
 * right) is inside the band the card would take there; then the other edge. So the
 * card never covers the ball.
 */
export function specialCardEdge(mine: boolean, ballX: number): CardEdge {
  const home: CardEdge = mine ? 'left' : 'right';
  const band = SPECIAL_CARD_SHARE + 0.04;
  const under = home === 'left' ? ballX < band : ballX > 1 - band;
  return under ? (home === 'left' ? 'right' : 'left') : home;
}

/** What the card says and where it goes. Pure. */
export function specialCardView(f: SpecialCardFacts, ballX: number): SpecialCardView {
  const def = SPECIALS_BY_ID[f.id];
  const surname = surnameOf(f.name);
  const level = Math.min(3, Math.max(1, Math.round(f.level))) as TraitLevel;
  return {
    edge: specialCardEdge(f.mine, ballX),
    kicker: f.byCoach ? 'Coach’s call' : `${surname} calls it himself`,
    name: surname,
    move: `${def.name} · ${TRAITS[def.trait].name} ${ROMAN[level]} · ${traitTierLabel(level)}`,
    tier: traitTier(level),
    line: specialLine(def.lines.card, surname, f.pick),
    colors: f.colors,
  };
}

/** A man on a sheet (the nine or the bench) by the sim's key for him (squad id, else name), or by name. */
export function sheetEntry(sheet: TeamSheet, key: string | undefined, name?: string): RosterEntry | undefined {
  const all = [...(sheet.roster ?? []), ...(sheet.bench ?? [])];
  return all.find((e) => key !== undefined && (e.id ?? e.name) === key) ?? (name ? all.find((e) => e.name === name) : undefined);
}

/** His face in his club's kit, as the screens draw it; '' when the art can't be drawn here (no canvas). */
export function sheetPortrait(sheet: TeamSheet, key: string | undefined, name?: string): string {
  const e = sheetEntry(sheet, key, name);
  try {
    return portraitDataUrl(e ? e.appearanceKey ?? e.id ?? e.name : key ?? name ?? '', kitFromColors(sheet.colors, sheet.clubId));
  } catch {
    return '';
  }
}

/** The card's facts for a special that fired, from the player's sheet. */
export function cardFactsFor(sheet: TeamSheet, ev: { id: SpecialId; byCoach: boolean; name: string; who?: string; tick: number }, mine: boolean): SpecialCardFacts {
  const def = SPECIALS_BY_ID[ev.id];
  const level = sheetEntry(sheet, ev.who, ev.name)?.traits?.find((t) => t.id === def.trait)?.level ?? def.minLevel;
  return { id: ev.id, mine, byCoach: ev.byCoach, name: ev.name, level, colors: sheet.colors, pick: ev.tick };
}

/**
 * The special a sim event fired, or null: Posts charge's launch (`signature-play`) or a
 * special with no script of its own (`special`, Flat chat). The card shows for either.
 */
export function specialFired(e: { kind: string; detail?: string | undefined }): { id: SpecialId; byCoach: boolean } | null {
  return e.kind === 'signature-play' || e.kind === 'special' ? specialOfEvent(e.detail) : null;
}

/** A special event's detail (`posts-charge` or `posts-charge:coach`, live/setPlays.ts): which special, and whether the coach called it. */
export function specialOfEvent(detail: string | undefined): { id: SpecialId; byCoach: boolean } | null {
  if (!detail) return null;
  const [id, by] = detail.split(':');
  return id && id in SPECIALS_BY_ID ? { id: id as SpecialId, byCoach: by === 'coach' } : null;
}

const STYLE_ID = 'nrl-special-card-css';
const CSS = `
.nrl-special-card {
  position: fixed; top: calc(var(--nrl-mo-board, 60px) + 16px + var(--nrl-safe-t, 0px)); z-index: 21; pointer-events: none;
  display: flex; align-items: center; gap: 10px; box-sizing: border-box;
  width: max-content; max-width: min(280px, ${SPECIAL_CARD_SHARE * 100}vw); padding: 8px 12px 8px 8px;
  background: var(--nrl-navy, #14213d); color: var(--nrl-text, #fff); border-radius: 12px;
  border: 3px solid var(--sc-a); box-shadow: var(--nrl-shadow-chip, 0 4px 12px rgba(0,0,0,.4)), inset 0 -4px 0 var(--sc-b);
  font-family: var(--nrl-f-body, sans-serif);
  animation: nrl-sc-in ${SPECIAL_CARD_IN_MS}ms var(--nrl-ease-out, ease-out) both, nrl-sc-out ${SPECIAL_CARD_OUT_MS}ms ease-in ${SPECIAL_CARD_IN_MS + SPECIAL_CARD_MS}ms forwards;
}
.nrl-special-card[data-edge="left"] { left: calc(12px + var(--nrl-safe-l, 0px)); --sc-from: -120%; }
.nrl-special-card[data-edge="right"] { right: calc(12px + var(--nrl-safe-r, 0px)); --sc-from: 120%; flex-direction: row-reverse; text-align: right; padding: 8px 8px 8px 12px; }
.nrl-special-face { flex: 0 0 auto; width: 48px; height: 52px; image-rendering: pixelated; border-radius: 8px; background: var(--sc-a); }
/* His tier's frame round his face (specials.md, Tiers): the card design's Rare and Gold. */
.nrl-special-card[data-tier] .nrl-special-face { box-sizing: content-box; border: 2px solid transparent;
  background: linear-gradient(var(--sc-a), var(--sc-a)) padding-box, var(--sc-tier) border-box; }
${(['common', 'rare', 'gold'] as const).map((t) => `.nrl-special-card[data-tier="${t}"] { --sc-tier: ${tierFrameImage(t)}; }`).join('\n')}
.nrl-special-card[data-tier="gold"] .nrl-special-move { color: #f2c14e; }
.nrl-special-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.nrl-special-kicker { font-family: var(--nrl-f-label, sans-serif); font-size: 0.625rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-accent, #ffd23f); }
.nrl-special-name { font-family: var(--nrl-f-label, sans-serif); font-size: 1.125rem; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1.1; }
.nrl-special-move { font-size: 0.6875rem; color: var(--nrl-text-2, #cfd6e4); }
.nrl-special-line { font-size: 0.75rem; font-style: italic; line-height: 1.25; color: var(--nrl-text, #fff); quotes: '“' '”'; }
@keyframes nrl-sc-in { from { transform: translateX(var(--sc-from)); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes nrl-sc-out { from { transform: none; opacity: 1; } to { transform: translateX(var(--sc-from)); opacity: 0; } }
@keyframes nrl-sc-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes nrl-sc-fade-out { from { opacity: 1; } to { opacity: 0; } }
.nrl-special-card[data-still] { animation-name: nrl-sc-fade-in, nrl-sc-fade-out; }
@media (prefers-reduced-motion: reduce) { .nrl-special-card { animation-name: nrl-sc-fade-in, nrl-sc-fade-out; } }
`;

function injectStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** The card as an element (not mounted). `portrait` is the face's data URL ('' for none). */
export function specialCardEl(v: SpecialCardView, portrait: string): HTMLElement {
  const card = document.createElement('div');
  card.className = 'nrl-special-card';
  card.dataset.edge = v.edge;
  card.dataset.tier = v.tier;
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.style.setProperty('--sc-a', v.colors[0]);
  card.style.setProperty('--sc-b', v.colors[1]);
  if (reducedMotion()) card.toggleAttribute('data-still', true);
  const text = document.createElement('div');
  text.className = 'nrl-special-text';
  const line = (tag: string, cls: string, s: string) => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = s;
    return e;
  };
  text.append(line('span', 'nrl-special-kicker', v.kicker), line('b', 'nrl-special-name', v.name), line('span', 'nrl-special-move', v.move), line('q', 'nrl-special-line', v.line));
  if (portrait) {
    const face = document.createElement('img');
    face.className = 'nrl-special-face';
    face.src = portrait;
    face.alt = '';
    card.append(face);
  }
  card.append(text);
  return card;
}

/** One card at a time: a new special replaces the one up. */
export class SpecialCards {
  private el: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  show(v: SpecialCardView, portrait: string): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    injectStyles();
    this.clear();
    const card = specialCardEl(v, portrait);
    mount(card);
    this.el = card;
    this.timer = setTimeout(() => this.clear(), SPECIAL_CARD_IN_MS + SPECIAL_CARD_MS + SPECIAL_CARD_OUT_MS + 40);
    return card;
  }

  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.el?.remove();
    this.el = null;
  }
}
