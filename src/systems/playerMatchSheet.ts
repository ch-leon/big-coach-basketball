import { campApplies, withCampStats } from './campWeek';
import { DEFAULT_PLAYER_COLORS, STAT_MAX } from '../config';
import type { Fixture, GameState, Player } from '../core/state';
import { CARD_BOOSTER, cardDefById } from '../data/cards';
import { teamSheetFromSquad, withMatchStatBoost, withWeeklyFatigue } from '../match/league/sheets';
import { isPreparation } from '../data/roguelitePreparations';
import { preparationRows } from './roguelitePreparations';
import { deckVersion } from '../data/rogueliteDeck';
import type { TeamSheet } from '../sim/events';
import { cardSheetBonuses, withCardAttackBonus, withCardPlayerBonuses } from './cardBonuses';
import { withLentGear } from './gear';
import { withMatchMorale } from '../data/morale';
import { learningProp, type LineupAvailability, type Resolved } from './lineup';
import { validPlays } from './playbook';
import { weeklyFatigueOf } from './weeklyFatigue';

/** The player's resolved nine and bench before opponent scouting and single-match boosters. */
export function playerMatchSheet(state: GameState, picked: Resolved, away: LineupAvailability, fixture?: Fixture): TeamSheet {
  const entry = state.league.clubs.find(c => c.id === state.clubId);
  // The set plays he takes in (#326): only ones the club owns, at most three, in his order.
  const plays = validPlays(picked.lineup.plays, state.playbook?.owned);
  const bonus = state.cardWeek ? cardSheetBonuses(state, fixture, { ...picked, plays }) : undefined;
  const selection = plays.length > 0 ? { ...picked, plays: bonus?.plays ?? plays } : picked;
  const cardStats = bonus && (bonus.ratingByPlayer.size || bonus.strengthByPlayer.size || bonus.changesByPlayer?.size)
    ? (p: Player) => withCardPlayerBonuses(p.stats, p.id, bonus) : undefined;
  const adjustStats = campApplies(state, fixture)
    ? (p: Player) => withCampStats(cardStats?.(p) ?? p.stats) : cardStats;
  const sheet = teamSheetFromSquad(
    state.squad,
    state.clubId,
    state.clubName,
    entry?.colors ?? DEFAULT_PLAYER_COLORS,
    selection, away, adjustStats, learningProp(state),
  );
  if (bonus?.attack) {
    sheet.attack = Math.min(STAT_MAX, sheet.attack + bonus.attack);
    // The live sim reads roster stats. Bake the attack bonus into the three
    // stats that make up the attack aggregate for starters and interchange.
    for (const entry of [...(sheet.roster ?? []), ...(sheet.bench ?? [])]) {
      if (entry.stats) entry.stats = withCardAttackBonus(entry.stats, bonus.attack);
    }
  }
  if (state.cardWeek) {
    sheet.cardWeekPairings = true;
    const decree = state.cardWeek.decree;
    if (decree && bonus?.changesByPlayer?.size) {
      sheet.rogueliteCards = { version: deckVersion(state), decreeId: decree.id,
        ...(decree.playerId ? { nomineeId: decree.playerId } : {}) };
    }
    for (const entries of [sheet.roster, sheet.bench]) {
      if (!entries) continue;
      for (const [i, entry] of entries.entries()) entries[i] = withWeeklyFatigue(entry, weeklyFatigueOf(state, entry.id!));
    }
  }
  // Gear lends its trait here, in club code, so the sheet carries it (Specials, #1583).
  return withMatchMorale(state, withLentGear(state, sheet));
}

/** Applied after the rival reads the pre-booster squad, on an already detached sheet. */
export function applySheetBoosters(sheet: TeamSheet, state: GameState, fixture?: Fixture, picked?: Resolved): string | void {
  if (sheet.rogueliteCards?.preparation) return;
  const boosts = state.cardWeek?.matchBoosters;
  if (boosts?.length) {
    for (const entries of [sheet.roster, sheet.bench]) {
      if (!entries) continue;
      for (const [i, entry] of entries.entries()) {
        const boost = boosts.find(b => b.playerId === entry.id);
        if (!boost) continue;
        const def = cardDefById(boost.cardId);
        if (def?.kind === 'booster') entries[i] = withMatchStatBoost(entry, def.stat, CARD_BOOSTER.GAIN[boost.level]);
      }
    }
  }
  const pending = state.cardWeek?.preparation;
  if (!pending || !fixture || fixture.result || fixture.unplayed || pending.season !== state.season || !isPreparation(pending)
    || ![fixture.homeId, fixture.awayId].includes(state.clubId)) return;
  const rows = preparationRows(state, sheet, pending.cardId, cardSheetBonuses(state, fixture, picked), pending.playerIds);
  if (typeof rows === 'string') return rows;
  for (const entry of [...(sheet.roster ?? []), ...(sheet.bench ?? [])]) {
    const change = rows.find(row => row.playerId === entry.id);
    if (change) entry.stats = change.stats;
  }
  sheet.rogueliteCards = { version: deckVersion(state), ...sheet.rogueliteCards,
    preparation: { ...pending, playerIds: [...pending.playerIds] } };
}

export function coachsOfficeLevel(state: { facilities: readonly { defId: string; level: number }[] }): number {
  return state.facilities.reduce((m, f) => (f.defId === 'coachsOffice' ? Math.max(m, f.level) : m), 0);
}
