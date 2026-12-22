// Specials 5/6 (#1584): what the Lineup lists under the nine. The specials the coach's
// match sheet carries (lent gear included, the sheet kick-off builds) and, when the next
// opponent's squad is on record, the rival's own, each with its man and its tier. Pure
// view-models, no DOM: the screen draws them, the tests read them.
import type { CardTier } from '../data/cards';
import type { GameState, RivalClub } from '../core/state';
import { SPECIALS_BY_ID, rankSheetSpecials, type SpecialId } from '../data/specials';
import { ROMAN, TRAITS, traitTier, traitTierLabel, type TraitLevel } from '../data/traits';
import type { TeamSheet } from '../sim/events';
import { PLAYER_ID } from '../systems/fixtures';
import { nextFixture } from '../systems/league';
import { leagueSeasonView, nextSeasonFixture } from '../systems/leagueSeasonView';
import { kickoffSheet, playerRivalContext, rivalSheet } from '../systems/rivalRound';

/** One special on a sheet: who holds it, the move, the trait that opens it and its tier. */
export interface LineupSpecialRow {
  /** The man's name as the sheet carries it. */
  name: string;
  id: SpecialId;
  /** "Flat chat". */
  special: string;
  /** "Jets III". */
  trait: string;
  tier: CardTier;
  /** "Common", "Rare" or "Gold". */
  tierLabel: string;
}

/** A sheet's specials in the order the sim ranks them (rankSheetSpecials: the nine, then the bench). */
export function sheetSpecialRows(sheet: Pick<TeamSheet, 'roster' | 'bench'>): LineupSpecialRow[] {
  const men = [...(sheet.roster ?? []), ...(sheet.bench ?? [])];
  const byKey = new Map(men.map((m) => [m.id ?? m.name, m] as const));
  return rankSheetSpecials(men.map((m) => ({ key: m.id ?? m.name, traits: m.traits }))).map(({ key, id, level }) => {
    const def = SPECIALS_BY_ID[id];
    const held = Math.min(3, Math.max(1, level)) as TraitLevel;
    return {
      name: byKey.get(key)?.name ?? key,
      id,
      special: def.name,
      trait: `${TRAITS[def.trait].name} ${ROMAN[held]}`,
      tier: traitTier(held),
      tierLabel: traitTierLabel(held),
    };
  });
}

/** The club the coach plays next, as the Game plan screen names it; undefined with no fixture. */
export function nextOpponent(state: GameState): RivalClub | undefined {
  const me = state.clubId ?? PLAYER_ID;
  const next = leagueSeasonView(state) ? nextSeasonFixture(state, me) : nextFixture(state.league.fixtures, state.week, me);
  if (!next) return undefined;
  const id = next.homeId === me ? next.awayId : next.homeId;
  return state.league.clubs.find((c) => c.id === id);
}

export interface LineupSpecials {
  own: LineupSpecialRow[];
  /** The next opponent's, when their squad is on record; null otherwise. */
  rival: { name: string; rows: LineupSpecialRow[] } | null;
}

/** Both sides' specials for the coming match, read off the sheets kick-off will build. */
export function lineupSpecials(state: GameState): LineupSpecials {
  const ours = kickoffSheet(state);
  const opp = nextOpponent(state);
  const theirs = opp && (opp.squad?.length ?? 0) > 0 ? rivalSheet(opp, playerRivalContext(state, ours?.roster ?? [])) : null;
  return {
    own: ours ? sheetSpecialRows(ours) : [],
    rival: opp && theirs ? { name: opp.name, rows: sheetSpecialRows(theirs) } : null,
  };
}
