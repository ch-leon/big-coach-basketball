import type { GameState } from '../core/state';
import { gearDef, GEAR_SOURCE_TEXT, type GearDef, type GearId } from '../data/gear';
import { SPECIALS_CATALOGUE } from '../data/specials';
import type { CardTier } from '../data/cards';
import { ROMAN, TRAITS, traitTier, type TraitInstance } from '../data/traits';
import { clubLoopOn } from '../systems/clubLoop';
import { lendTraitLevel, type GearPreview } from '../systems/gear';

// Every source hands its item out: the sponsors since #1014, Show and Tell since #1013.
export function gearSourceText(item: GearDef): string {
  return GEAR_SOURCE_TEXT[item.source];
}

/**
 * A gear card's tier (specials.md, Tiers): the level of the trait it lends, so Kev's Last Pair
 * (Big Boot II) is Rare and The Go-Fasters (Jets III) Gold. Gear that lends nothing is Common.
 */
export function gearTier(item: GearDef): CardTier {
  return item.lend ? traitTier(item.lend.level) : 'common';
}

export function gearPrizeText(state: GameState, id: GearId, condition: string): string | null {
  if (!clubLoopOn(state) || state.clubLoop.gear.owned.some(item => item.gearId === id)) return null;
  const item = gearDef(id);
  return `${condition} to earn ${item.name}. ${item.effect}`;
}

/**
 * What putting `item` on this man does to his next match, for the change-gear preview: the level he
 * will actually hold (the sheet's own rule, `lendTraitLevel`), the special that opens, or plainly that
 * the boots add nothing. Null for gear that lends nothing.
 */
export function gearLendReviewLine(item: GearDef, wearer: { name: string; traits?: readonly TraitInstance[] }): string | null {
  const lend = item.lend;
  if (!lend) return null;
  const own = wearer.traits?.find(t => t.id === lend.trait)?.level ?? 0;
  const held = lendTraitLevel(own, lend.level);
  const name = TRAITS[lend.trait].name;
  if (own && held === own) return `${wearer.name} already has ${name} ${ROMAN[own]}. ${item.name} add nothing.`;
  const special = SPECIALS_CATALOGUE.find(s => s.trait === lend.trait && s.minLevel > own && s.minLevel <= held);
  return `${wearer.name} will play with ${name} ${ROMAN[held]}${own ? `, up from ${ROMAN[own]}` : ''}`
    + `${special ? `. That opens ${special.name}` : ''}. From his first match after it wears in.`;
}

export function gearReviewCopy(preview: GearPreview): { current: string | null; moves: string[]; lend?: string } {
  const { player, wearer } = preview;
  const name = (id: string | undefined): string => {
    if (player && player.id === id) return player.name;
    if (wearer && wearer.id === id) return wearer.name;
    return 'Kit bag';
  };
  const lending = player && preview.moves.find(move => move.item.id === preview.item.id && move.to?.playerId === player.id);
  const lendLine = lending ? gearLendReviewLine(preview.item, player!) : null;
  return {
    ...(lendLine ? { lend: lendLine } : {}),
    current: player ? `${player.name} wears ${preview.current?.item.name ?? 'no gear'} now.` : null,
    moves: preview.moves.map(move =>
      `${move.item.name} · ${name(move.from?.playerId)} → ${name(move.to?.playerId)}. ${move.worksAfter ? 'Works from next week.' : 'Off straight away.'}`),
  };
}
