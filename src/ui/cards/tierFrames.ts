// The card design's tier frames (ui-cards.md), in a module of their own so a screen that
// only needs the frame (a trait chip, the match's special card) does not pull in the
// card styles, the kit bag's art or the gear catalogue (specials.md, Code boundaries).
import type { CardTier } from '../../data/cards';

export const CARD_TIER_FRAMES = {
  common: '#2c3a5c',
  rare: 'linear-gradient(135deg, #f4f8ff, #a9c4ea 30%, #5a77a3 55%, #f4f8ff 78%, #a9c4ea)',
  gold: 'linear-gradient(135deg, #fff1b8, #f2c14e 28%, #a8731c 52%, #fff1b8 76%, #f2c14e)',
  holo: 'conic-gradient(from 210deg, #fff1b8, #ffc2e2, #bfe6ff, #d4ffc2, #fff1b8, #f2c14e, #fff1b8)',
} as const satisfies Record<CardTier | 'holo', string>;

/** A tier's frame as a CSS image (the Common frame is a flat colour), for a `border-box` background. */
export function tierFrameImage(tier: CardTier): string {
  const frame = CARD_TIER_FRAMES[tier];
  return frame.startsWith('#') ? `linear-gradient(${frame}, ${frame})` : frame;
}
