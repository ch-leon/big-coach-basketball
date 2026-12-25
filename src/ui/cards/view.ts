import type { CardFamily, CardTier } from '../../data/cards';
import type { GearId } from '../../data/gear';
import type { CardPicture } from './picture';
import type { CardCurrencyAmount, CardPrice } from './price';

/** Facts can wrap in a row. Use a new row for wages, currency output or wearer. */
export type CardFact = string
  | { kind: 'pill'; text: string; tone?: 'plain' | 'positive' | 'caution' }
  | (CardCurrencyAmount & { suffix?: string });

export type CardAvailability =
  | { kind: 'refused' | 'locked'; reason: string }
  | { kind: 'kept' | 'uncollected' };

export interface CardView {
  family: CardFamily;
  type: string;
  title: string;
  bandWord?: string;
  badTrait?: boolean;
  ribbon?: string;
  /** The caller can supply a 24×24 stroke path. The family glyph is the default. */
  iconPath?: string;
  /** For a Kit bag item, use its pixel art and the matching locked outline. */
  gearId?: GearId;
  /** Finished art in place of the icon. The level and tag then sit below it. */
  picture?: CardPicture;
  artTag?: string;
  chip?: { text: string; tone?: 'plain' | 'new' | 'upgrade' };
  /** `takesSlot`: the duplicate still goes to the hand, so keep the card's own promise instead of "No hand slot". */
  level?: { current: 0 | 1 | 2 | 3; upgrading?: boolean; takesSlot?: boolean };
  facts?: readonly (readonly CardFact[])[];
  /** Give the flat effect and the percentage where relevant, in at most 12 words. */
  effect?: string;
  hint?: string;
  promise?: string;
  price?: CardPrice;
  availability?: CardAvailability;
  /** Extra copy for the screen next to the card can be supplied as an accessible description. */
  description?: string;
  tier?: CardTier;
  player?: {
    overall: number;
    /** Visible title remains the player's name. Use this for a named Card Week draw. */
    cardName?: string;
    position?: string;
    age?: number;
    heightCm?: number;
    /** In place of `heightCm` for a junior still growing: "188 cm, could reach 188–198". */
    heightText?: string;
    portraitSrc?: string;
  };
}

export interface CardOptions {
  selected?: boolean;
  /** Select the card. A purchase or other action belongs in the screen's bottom bar. */
  onSelect?: () => void;
}
