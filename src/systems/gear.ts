// The club loop's kit bag (Stage 4, docs/specs/club-loop-stage-4.md).
import { HOOPS } from '../match/hoops/knobs';
import type { Events } from '../core/events';
import type { CalendarSlot, GameState, Player, WornGear } from '../core/state';
import { BIG_SCORE, gearDef, GOLD_LACES_SNAGS, NANS_SCARF_SNAGS, WHITE_BOOTS_PAYS_A_SEASON, WHITE_BOOTS_POINTS, type GearDef, type GearId, type GearLend, type GearSource } from '../data/gear';
import { REP_MAX } from '../data/reputation';
import type { TraitInstance, TraitLevel } from '../data/traits';
import type { PlayerBox, TeamSheet } from '../sim/events';
import { clubLoopOn, slotAfter } from './clubLoopRules';
import { foldBox } from './matchEventStats';
import { awayPlayerIds, type ClubRoster } from './playerAvailability';
import { supporterChangeText } from './supporters';

/** What `grantGear` needs from a career: its season, its calendar and its kit bag. */
export type GearCareer = Pick<GameState, 'season' | 'competitions' | 'clubLoop'>;

export type GrantGearResult<S extends GearCareer> =
  | { state: S; alreadyOwned: false }
  | { state: S; alreadyOwned: true };

/**
 * Put `gearId` in the kit bag, at the slot the career is on, recording `source`.
 * A club owns one of each: if it already owns the item, the career comes back
 * unchanged with `alreadyOwned`, so settling the same result twice hands out
 * nothing twice. Run it inside the change that settles its source, so the item and
 * the result it came from are saved together. The item starts unworn.
 */
export function grantGear<S extends GearCareer>(state: S, gearId: GearId, source: GearSource): GrantGearResult<S> {
  const gear = state.clubLoop.gear;
  if (gear.owned.some(o => o.gearId === gearId)) return { state, alreadyOwned: true };
  const elapsedIntervals = state.competitions?.calendar?.elapsedIntervals ?? 0;
  const owned = [...gear.owned, { gearId, season: state.season, elapsedIntervals, source }];
  return { state: { ...state, clubLoop: { ...state.clubLoop, gear: { ...gear, owned } } }, alreadyOwned: false };
}

/** Club-loop rewards use the catalogue source and leave Card Week careers alone. */
export function grantClubGear(state: GameState, gearId: GearId): GameState {
  return clubLoopOn(state) ? grantGear(state, gearId, gearDef(gearId).source).state : state;
}

/** Announce only items added by this settlement. News listens to the same event. */
export function gearRewardNotices(before: GameState, after: GameState): Events['ui:notify'][] {
  const owned = before.clubLoop.gear.owned;
  return after.clubLoop.gear.owned.filter(item => !owned.some(old => old.gearId === item.gearId)).map(({ gearId }) => {
    const item = gearDef(gearId);
    return { text: `Mick put ${item.name} in the kit bag. ${item.effect}`, kind: 'success' };
  });
}

/**
 * The level a lend gives (Specials, #1583): the gear's, or one above his own if that is
 * higher, never above III. A man with no trait of his own (`own` 0) gets the gear's level.
 */
export function lendTraitLevel(own: 0 | TraitLevel, gear: TraitLevel): TraitLevel {
  return Math.min(3, Math.max(gear, own + 1)) as TraitLevel;
}

/** `traits` with `lend` applied: the trait added, or raised in place by `lendTraitLevel`. A new list. */
export function lentTraits(traits: readonly TraitInstance[], lend: GearLend): TraitInstance[] {
  const own = traits.find(t => t.id === lend.trait)?.level ?? 0;
  const level = lendTraitLevel(own, lend.level);
  return own
    ? traits.map(t => t.id === lend.trait ? { ...t, level } : { ...t })
    : [...traits.map(t => ({ ...t })), { id: lend.trait, level }];
}

export interface WornGearView {
  item: GearDef;
  assignment: WornGear;
  wornIn: boolean;
}

/** What `wornGear` reads: whether the club loop is on, the squad and the kit bag. */
export type GearReadState = Pick<GameState, 'competitions' | 'squad' | 'clubLoop'>;

/** The saved assignment and whether a League slot has settled since it went on. */
export function wornGear(state: GearReadState, playerId: string): WornGearView | null {
  if (!clubLoopOn(state) || !state.squad.some(p => p.id === playerId && !p.junior && !p.departed)) return null;
  const { owned, worn } = state.clubLoop.gear;
  const item = owned.find(o => worn[o.gearId]?.playerId === playerId);
  if (!item) return null;
  const assignment = worn[item.gearId]!;
  return { item: { ...gearDef(item.gearId) }, assignment: { ...assignment }, wornIn: slotAfter(state.clubLoop.lastPaidSlot, assignment) };
}

/**
 * Nan's Scarf's line in the week's club income (#1013): its Snags while a worn-in
 * wearer is fit (no injury weeks; a ban doesn't count) and at the club (not away at
 * a camp, contest or mission). Unworn, it pays nothing. Read as the week pays.
 */
export function scarfSnags(state: GearReadState & ClubRoster): number {
  return weeklyGearSnags(state, 'nansScarf', NANS_SCARF_SNAGS);
}

export function goldLacesSnags(state: GearReadState & ClubRoster): number {
  return weeklyGearSnags(state, 'goldLaces', GOLD_LACES_SNAGS);
}

function weeklyGearSnags(state: GearReadState & ClubRoster, id: GearId, amount: number): number {
  const playerId = clubLoopOn(state) ? state.clubLoop.gear.worn[id]?.playerId : undefined;
  const gear = playerId ? wornGear(state, playerId) : null;
  if (!playerId || !gear?.wornIn || gear.item.id !== id) return 0;
  const wearer = state.squad.find(p => p.id === playerId);
  return !wearer || wearer.injuredWeeks > 0 || awayPlayerIds(state).has(playerId) ? 0 : amount;
}

/** The names from the played sheet, checked before this slot wears anything in. */
export function readLeagueMatchGear(state: GameState, sheet: TeamSheet, players: readonly PlayerBox[], home: boolean): {
  bootDeal?: string; whiteBoots?: string;
} {
  if (!clubLoopOn(state)) return {};
  const activeWearer = (id: GearId): string | undefined => {
    const playerId = state.clubLoop.gear.worn[id]?.playerId;
    const gear = playerId && wornGear(state, playerId);
    return gear && gear.wornIn && gear.item.id === id ? playerId : undefined;
  };
  const starters = sheet.roster ?? [];
  const bootDealId = activeWearer('sportsStoreSpecials');
  const bootDeal = bootDealId ? starters.find(p => p.id === bootDealId)?.name : undefined;
  const whiteBootsId = home ? activeWearer('whiteBoots') : undefined;
  const wearer = whiteBootsId ? [...starters, ...(sheet.bench ?? [])].find(p => p.id === whiteBootsId) : undefined;
  const whiteBoots = wearer?.id && (foldBox(players, sheet).get(wearer.id)?.points ?? 0) >= WHITE_BOOTS_POINTS ? wearer.name : undefined;
  return { ...(bootDeal ? { bootDeal } : {}), ...(whiteBoots ? { whiteBoots } : {}) };
}

/** What a played League match puts in the kit bag: a foul-out and a big score each bring their item. */
export function grantMatchGear(state: GameState, own: readonly PlayerBox[]): GameState {
  const next = own.some(p => p.fouls >= HOOPS.foul.out) ? grantClubGear(state, 'quietMouthguard') : state;
  return own.some(p => p.points >= BIG_SCORE) ? grantClubGear(next, 'whiteBoots') : next;
}

/** One payout for a scoring match, up to two per season. The old count expires when the season changes. */
export function payWhiteBoots(state: GameState, wearer: string | undefined): { state: GameState; notice?: string } {
  if (!wearer || state.reputation >= REP_MAX) return { state };
  const gear = state.clubLoop.gear;
  const paid = gear.season.season === state.season ? gear.season.whiteBootsPaid : 0;
  if (paid >= WHITE_BOOTS_PAYS_A_SEASON) return { state };
  const reputation = Math.min(REP_MAX, state.reputation + 1);
  return {
    state: { ...state, reputation, clubLoop: { ...state.clubLoop, gear: {
      ...gear, season: { season: state.season, whiteBootsPaid: paid + 1 },
    } } },
    notice: `${wearer} put on a show in the Bright White Shoes. ${supporterChangeText(reputation - state.reputation)}.`,
  };
}

interface GearMove {
  item: GearDef;
  from: WornGear | null;
  to: WornGear | null;
  /** The slot whose settlement wears this item in. */
  worksAfter: CalendarSlot | null;
}

type Wearer = Pick<Player, 'id' | 'name'> & { traits?: readonly TraitInstance[] };

export interface GearPreview {
  item: GearDef;
  playerId: string | null;
  player: Wearer | null;
  wearer: Wearer | null;
  current: WornGearView | null;
  moves: GearMove[];
}

export type GearPreviewResult =
  | { ok: true; preview: GearPreview }
  | { ok: false; reason: 'closed' | 'not-owned' | 'player' | 'away'; message: string };

/** A move between two wearers exchanges their items. An unworn item replaces
 * the recipient's old one, which goes back in the bag. Neither move costs anything. */
export function previewGear(state: GameState, gearId: GearId, playerId: string | null): GearPreviewResult {
  const calendar = state.competitions?.calendar;
  if (!clubLoopOn(state) || !calendar) return { ok: false, reason: 'closed', message: 'The kit bag is closed in this career.' };
  const { owned, worn } = state.clubLoop.gear;
  if (!owned.some(o => o.gearId === gearId)) return { ok: false, reason: 'not-owned', message: 'The club does not own that gear.' };
  const player = state.squad.find(p => p.id === playerId && !p.junior && !p.departed);
  if (playerId !== null && !player) return { ok: false, reason: 'player', message: 'Only signed squad players can wear gear.' };
  const assignment = worn[gearId];
  const from = assignment ? { ...assignment } : null;
  const wearer = state.squad.find(p => p.id === from?.playerId);
  const away = awayPlayerIds(state);
  const absent = [wearer, player].find(p => p && away.has(p.id));
  if (absent) return { ok: false, reason: 'away', message: `${absent.name} is away from the club.` };

  const item = { ...gearDef(gearId) };
  const current = player ? wornGear(state, player.id) : null;
  const moves: GearMove[] = [];
  if ((from?.playerId ?? null) !== playerId) {
    const slot = { season: state.season, elapsedIntervals: calendar.elapsedIntervals };
    const worksAfter = {
      season: state.competitions!.leagueCareer!.phase === 'next-season-choice' ? slot.season + 1 : slot.season,
      elapsedIntervals: slot.elapsedIntervals + 1,
    };
    moves.push({ item, from, to: player ? { ...slot, playerId: player.id } : null, worksAfter: player ? worksAfter : null });
    if (current) moves.push({ item: current.item, from: current.assignment,
      to: wearer ? { ...slot, playerId: wearer.id } : null, worksAfter: wearer ? worksAfter : null });
  }
  return { ok: true, preview: { item, playerId,
    player: player ? { id: player.id, name: player.name, traits: (player.traits ?? []).map(t => ({ ...t })) } : null,
    wearer: wearer ? { id: wearer.id, name: wearer.name } : null, current, moves } };
}

/** Install the moves from the preview just recomputed against this state. */
export function applyGear(state: GameState, preview: GearPreview): GameState {
  const gear = state.clubLoop.gear;
  const worn = { ...gear.worn };
  for (const move of preview.moves) {
    if (move.to) worn[move.item.id] = { ...move.to };
    else delete worn[move.item.id];
  }
  return { ...state, clubLoop: { ...state.clubLoop, gear: { ...gear, worn } } };
}

/** Clear departing squad players' assignments while leaving the club's ownership intact. */
export function returnDepartingGear(state: GameState, leaving: readonly Player[]): { state: GameState; notices: Events['ui:notify'][] } {
  const gear = state.clubLoop.gear;
  if (!leaving.length || !gear.owned.length) return { state, notices: [] };
  const worn = { ...gear.worn };
  const notices: Events['ui:notify'][] = [];
  for (const { gearId } of gear.owned) {
    const player = leaving.find(p => p.id === worn[gearId]?.playerId);
    if (!player) continue;
    delete worn[gearId];
    notices.push({ text: `${gearDef(gearId).name} is back in the kit bag. ${player.name} left it on the peg.`, kind: 'info', quiet: true });
  }
  return { state: notices.length ? { ...state, clubLoop: { ...state.clubLoop, gear: { ...gear, worn } } } : state, notices };
}

/** The lend a player's worn-in gear gives, or null: no item worn, still wearing in, or an item that lends nothing. */
export function activeLend(state: GearReadState, playerId: string): { item: GearDef; lend: GearLend } | null {
  const gear = wornGear(state, playerId);
  return gear?.wornIn && gear.item.lend ? { item: gear.item, lend: gear.item.lend } : null;
}

/**
 * A player's traits as the next match will hold them, each marked with the item that
 * lends it (Specials, #1583): the player page and the Lineup screen read this to show a
 * borrowed trait with the gear icon. A trait he owns that gear raises counts as lent.
 */
export function traitsWithGear(state: GearReadState, player: Pick<Player, 'id' | 'traits'>): { trait: TraitInstance; lentBy: GearId | null }[] {
  const active = activeLend(state, player.id);
  const own = player.traits ?? [];
  if (!active) return own.map(trait => ({ trait: { ...trait }, lentBy: null }));
  const lent = lentTraits(own, active.lend);
  return lent.map(trait => ({ trait, lentBy: trait.id === active.lend.trait ? active.item.id : null }));
}

/**
 * Lend the coach's players their worn-in gear's trait on a sheet just built for the
 * coach's own side (Specials, #1583). Club code only: the match reads the trait on the
 * sheet, never the gear. A sheet with no lending gear worn comes back as it is.
 */
export function withLentGear(state: GearReadState, sheet: TeamSheet): TeamSheet {
  const lend = (entries: TeamSheet['roster']): TeamSheet['roster'] => entries?.map(entry => {
    const active = entry.id ? activeLend(state, entry.id) : null;
    return active ? { ...entry, traits: lentTraits(entry.traits ?? [], active.lend) } : entry;
  });
  const roster = lend(sheet.roster);
  const bench = lend(sheet.bench);
  const changed = (a: TeamSheet['roster'], b: TeamSheet['roster']) => a?.some((e, i) => e !== b![i]);
  return changed(sheet.roster, roster) || changed(sheet.bench, bench)
    ? { ...sheet, ...(roster ? { roster } : {}), ...(bench ? { bench } : {}) } : sheet;
}
