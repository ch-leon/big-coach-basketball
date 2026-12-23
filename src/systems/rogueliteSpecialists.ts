import type { Player, PlayerStats } from '../core/state';
import { canonicalLeagueJson } from '../data/leagueCareer';
import { marketWage } from '../data/player';
import { profileAppearanceKey } from '../data/playerAppearance';
import { isSpecialistProfile, specialistById, type SpecialistCardDef } from '../data/rogueliteSpecialists';
import { salaryDemand } from './cap';
import { effectiveRating } from './lineup';

/** No reroll. The provisional ID is the reservation key until admitGeneratedPeople signs him. */
export function specialistPlayer(def: SpecialistCardDef): Player {
  const { id, name, age, position, stats, ceilings, traits, injuryRisk } = def.profile;
  return {
    id, catalogueId: id, appearanceKey: profileAppearanceKey(id), name, age, position, injuryRisk,
    stats: { ...stats }, ceilings: { ...ceilings }, traits: traits.map(trait => ({ ...trait })),
    xp: 0, level: 1, unspentPoints: 0, morale: 70, injuredWeeks: 0, suspendedWeeks: 0,
    // Unsigned. His receiving club sets the contract length at play time.
    wage: marketWage(def.profile), contractWeeks: 0,
  };
}

/** A waiting signing must still be his original face and quote. Once admitted
 * he can develop, age, renew or be renamed. Upgrades use the live squad. */
export function validSpecialistRecruit(cardId: string, player: Player, salary: number): boolean {
  const def = specialistById(cardId);
  if (!def) return !isSpecialistProfile(player.catalogueId);
  if (player.catalogueId !== def.profile.id || player.position !== def.position
    || player.appearanceKey !== profileAppearanceKey(def.profile.id)) return false;
  if (player.id !== def.profile.id) return player.id.startsWith('career-person:')
    && Array.isArray(player.clubHistory?.spells) && player.clubHistory.spells.some(spell => spell && !spell.end);
  return canonicalLeagueJson(player) === canonicalLeagueJson(specialistPlayer(def)) && salary === salaryDemand(def.profile);
}

const LABELS: Record<keyof PlayerStats, string> = {
  speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling', kicking: 'Kicking', footyIQ: 'Footy IQ',
};

export function specialistPreview(def: SpecialistCardDef, player: Player) {
  const stat = (key: keyof PlayerStats) => `${LABELS[key]} ${Math.round(player.stats[key])}`;
  let role = def.role;
  if (def.id === 'specialist:utility') {
    role += ` HB ${effectiveRating(player, 'halfback')} · FB ${effectiveRating(player, 'fullback')}.`;
  }
  if (def.id === 'specialist:apprentice') role += ` Footy IQ ceiling ${player.ceilings.footyIQ}.`;
  if (def.id === 'specialist:wonderkid') role += ` Speed ceiling ${player.ceilings.speed}.`;
  return {
    strengths: def.strengths.map(stat).join(' · '),
    weakness: def.weaknesses.map(stat).join(' · '),
    role,
  };
}
