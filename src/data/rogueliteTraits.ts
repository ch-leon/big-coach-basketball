import type { CardTier, TraitCardDef } from './cards';
import { TRAITS, type TraitId } from './traits';

function traitCard(trait: TraitId, tier: CardTier = 'common'): TraitCardDef {
  return { id: trait, kind: 'trait', family: 'Squad', type: 'Trait', title: TRAITS[trait].name,
    tier, weight: tier === 'common' ? 7 : 5, trait };
}

/** Ordinary match traits. Their underlying bonuses and natural rolls stay shared. */
export const TRAITS_ONE: readonly TraitCardDef[] = [
  traitCard('offloadKing', 'rare'), traitCard('jets', 'rare'), traitCard('brickWall'),
  traitCard('workhorse'), traitCard('pickpocket'), traitCard('poacher'),
];

export const TRAITS_TWO: readonly TraitCardDef[] = [
  traitCard('dancingFeet'), traitCard('dontArgue'), traitCard('bigBoot', 'rare'), traitCard('hitman'),
];
