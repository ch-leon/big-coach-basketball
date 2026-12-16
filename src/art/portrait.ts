// Head-and-shoulders portraits for the cards, using the match's face and kit.
import { PixelBuffer, shade } from './pixel';
import { hashString, kitFromColors, type Kit } from './match/kit';
import { drawPortraitHead, MOUTHS, type Mouth } from './portraitHead';
import type { HeadLook } from './prototype/head';
import type { Position } from '../core/state';
import { appearanceFor, type Appearance } from './prototype/player';
import type { PlayerAppearanceIdentity } from '../data/playerAppearance';

export const PORTRAIT_W = 48;
export const PORTRAIT_H = 52;

/** Backdrop behind the figure: a flat navy that sits under the card's UI palette. */
const BACKDROP = 0x2b3150;
/** Hard border so the portrait reads as a framed badge, not a cut-out. */
const FRAME = 0x0d0b14;

/** Neutral grey training top for free agents (not tied to any club). */
export const TRAINING_KIT: Kit = kitFromColors(['#5c6370', '#c8ccd4'], 'training');

/**
 * Cache key for a kit. Kits built from the same two colours and club pattern
 * compare equal; the shorts and shades are derived from these, so they add
 * nothing to the key.
 */
export function kitKey(kit: Kit): string {
  return `${kit.jersey.toString(16)}.${kit.trim.toString(16)}.${kit.pattern}`;
}

/** Cache key for a look + kit pair: `look|kit`. */
export function portraitKey(look: HeadLook, kit: Kit, mouth: Mouth): string {
  const facialHair = look.beard ? 'beard' : look.facialHair ?? 'clean';
  const headwear = look.headwear ? `${look.headwear.kind}.${look.headwear.color}` : '';
  const face = `${look.skin}.${look.hair}.${look.hairTie ?? ''}.${look.head}.${look.jaw ?? 'round'}.${facialHair}.${look.features ?? 'soft'}`;
  return `${face}.${mouth}.${headwear}|${kitKey(kit)}`;
}

export function mouthForPlayer(playerKey: string): Mouth {
  return MOUTHS[(hashString(`${playerKey}/portrait-mouth`) >>> 8) % MOUTHS.length]!;
}

/** Put the match head in a forward-facing pose with enough jersey to identify the club. */
export function buildPortrait(look: HeadLook, kit: Kit, mouth: Mouth): PixelBuffer {
  const buf = new PixelBuffer(PORTRAIT_W, PORTRAIT_H);
  buf.fillRect(0, 0, PORTRAIT_W, PORTRAIT_H, FRAME);
  buf.fillRect(2, 2, PORTRAIT_W - 4, PORTRAIT_H - 4, BACKDROP);
  const paint = (points: readonly (readonly [number, number])[], color: number) =>
    buf.fillPoly(points.map(([x, y]) => ({ x, y })), color);
  paint([[3, 50], [6, 43], [11, 39], [18, 35], [30, 35], [38, 39], [43, 44], [45, 50]], kit.jerseyShade);
  paint([[7, 50], [9, 44], [14, 40], [20, 36], [30, 36], [37, 41], [41, 45], [42, 50]], kit.jersey);
  buf.line(11, 42, 17, 38, kit.jerseyLight);
  buf.line(32, 37, 38, 41, kit.jerseyLight);
  switch (kit.pattern) {
    case 'v':
      paint([[12, 41], [24, 47], [36, 41], [35, 44], [24, 49], [13, 44]], kit.trim);
      break;
    case 'hoops': buf.fillRect(7, 45, 35, 3, kit.trim); break;
    case 'stripes':
      for (const x of [14, 22, 30]) buf.fillRect(x, 41, 2, 9, kit.trim);
      break;
    case 'sleeves':
      paint([[7, 42], [12, 41], [10, 46], [8, 50], [3, 50]], kit.trim);
      paint([[37, 41], [42, 43], [45, 50], [40, 50]], kit.trim);
      break;
    case 'plain': buf.fillRect(16, 43, 3, 2, kit.trim); break;
  }
  paint([[17, 37], [31, 37], [29, 42], [24, 44], [19, 42]], kit.jerseyShade);
  paint([[20, 33], [28, 33], [29, 39], [25, 42], [22, 41], [19, 39]], shade(look.skin, .82));
  buf.blit(drawPortraitHead(look, kit, mouth), 7, 3);
  return buf;
}

/** Turns a portrait buffer into an image URL. Injected so tests skip the DOM. */
export type PortraitEncoder = (buf: PixelBuffer) => string;

/** Browser encoder: paints the buffer onto an off-DOM canvas and reads a PNG data URL. */
export function encodeCanvas(buf: PixelBuffer): string {
  const canvas = document.createElement('canvas');
  canvas.width = buf.w;
  canvas.height = buf.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(buf.w, buf.h);
  img.data.set(buf.data);
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

const cache = new Map<string, string>();
const MAX_CACHED_PORTRAITS = 512;

type PortraitPlayer = PlayerAppearanceIdentity & { position?: Position };
type Renderer = (look: Appearance, kit: Kit, mouth: Mouth) => PixelBuffer;
let renderer: Renderer = buildPortrait;

/** Install a drawing for this session only. Never reuse images across renderers. */
export function setPortraitRenderer(draw: Renderer = buildPortrait): void {
  if (renderer === draw) return;
  renderer = draw;
  clearPortraitCache();
}

/**
 * Data URL for a player's portrait, drawn once per look + kit and then reused.
 * The art key comes from the same identity used on the match sheet.
 */
export function portraitDataUrl(player: string | PortraitPlayer, kit: Kit, encode: PortraitEncoder = encodeCanvas): string {
  const playerKey = typeof player === 'string' ? player : player.appearanceKey ?? player.id;
  const original = renderer === buildPortrait;
  const look = appearanceFor(playerKey, original || typeof player === 'string' ? undefined : player.position);
  const mouth = mouthForPlayer(playerKey);
  // The study also paints build-dependent cheeks and the kit's resolved shades.
  const key = original ? portraitKey(look, kit, mouth) : JSON.stringify([look, kit, mouth]);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const url = encode(renderer(look, kit, mouth));
  if (!url) return url;
  if (cache.size >= MAX_CACHED_PORTRAITS) cache.delete(cache.keys().next().value!);
  cache.set(key, url);
  return url;
}

/** Drop every cached portrait (tests, or after a palette change). */
export function clearPortraitCache(): void {
  cache.clear();
}

/** Number of portraits currently cached. */
export function portraitCacheSize(): number {
  return cache.size;
}
