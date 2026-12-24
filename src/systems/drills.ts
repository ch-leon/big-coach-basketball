// src/systems/drills.ts — the club loop's drill rules (#964,
// docs/specs/club-loop-stage-1.md). Pure: no store, no dice, no XP or level
// points, and nothing the match engine reads. Preview and confirm share
// previewDrill, so a confirmed session applies exactly what was previewed.
// drillCommit.ts saves a session through the active slot.
import type { GameState, Player, PlayerStats } from '../core/state';
import { aFacility, CLUB_CURRENCIES, CURRENCY_LABEL, type ClubCurrency, type FacilityDefId } from '../data/facility';
import { DRILL_FULL_ROOM, DRILL_PLACES, DRILL_MIN_GAIN, drillDef, type DrillDef, type DrillId } from '../data/drills';
import { DRILL_PRICE_MULTIPLIER } from '../data/economySinks';
import type { FinanceTier } from '../data/financeRules';
import { matchIncomeTier } from './matchIncome';
import { shownStats } from '../data/player';
import { awayPlayerIds } from './playerAvailability';
import { wornGear } from './gear';
import { sponsorDrillPrices } from './sponsors';
import { ageMod, focusLabel } from './training';

/** What a drill reads from the career: the squad, the buildings, the balances and who is away. */
export interface DrillClub {
  tier?: FinanceTier;
  squad: readonly Player[];
  facilities: readonly { defId: FacilityDefId; level?: number }[];
  balance: Readonly<Record<ClubCurrency, number>>;
  away: ReadonlySet<string>;
  moonBootWearerId?: string;
  /** The Protein a drill costs while a signed sponsor's perk sets its price (Stage 3b, #1021). */
  perkPrice?: Readonly<Partial<Record<DrillId, number>>>;
}

/**
 * Drills price by the division the club plays in. That stays true through the next-season
 * choice, where the saved division still exists, so the same session does not cost more
 * between seasons and less again once the league is accepted. Before the first choice there
 * is no division yet, so the cap tier stands in.
 */
function drillTier(state: GameState): FinanceTier {
  const phase = state.competitions?.leagueCareer?.phase;
  if (phase !== 'active' && phase !== 'next-season-choice') return state.capAccount.tier;
  try { return matchIncomeTier(state); } catch { return state.capAccount.tier; }
}

export function drillClub(state: GameState): DrillClub {
  const { electrolytes, smarts, snags } = state.clubLoop;
  const wearer = state.clubLoop.gear.worn.moonBoot;
  const boot = wearer && wornGear(state, wearer.playerId);
  const perkPrice = sponsorDrillPrices(state);
  return {
    tier: drillTier(state),
    squad: state.squad, facilities: state.facilities, balance: { electrolytes, smarts, snags }, away: awayPlayerIds(state),
    ...(Object.keys(perkPrice).length ? { perkPrice } : {}),
    ...(boot?.wornIn && boot.item.id === 'moonBoot' ? { moonBootWearerId: boot.assignment.playerId } : {}),
  };
}

/** Why a player can't be picked for a drill. A match suspension never stops training. */
export type DrillBlock = 'away' | 'injured' | 'not-shown' | 'at-ceiling' | 'not-injured';

export interface DrillPlayerPreview {
  playerId: string;
  name: string;
  /** The stat trained; null for Ice baths, where before and after are injury weeks. */
  stat: keyof PlayerStats | null;
  before: number;
  after: number;
  /** Stat points added, or injury weeks taken off. */
  gain: number;
  moonBoot?: true;
}

export interface DrillPreview {
  drillId: DrillId;
  players: readonly DrillPlayerPreview[];
  cost: Readonly<Record<ClubCurrency, number>>;
  /** The usual price, when a sponsor's perk changed it; absent otherwise. */
  usualCost?: Readonly<Record<ClubCurrency, number>>;
  balanceAfter: Readonly<Record<ClubCurrency, number>>;
}

export type DrillRefusalReason = 'unknown' | 'locked' | 'selection' | 'ineligible' | 'funds';
export interface DrillRefusal {
  ok: false;
  reason: DrillRefusalReason;
  message: string;
  /** For `ineligible`: each chosen player who can't train, and why. */
  blocked?: readonly { playerId: string; block: DrillBlock }[];
}

/** A drill unlocks while any copy of its building is placed, at any level. Every club has a home court. */
export function drillUnlocked(facilities: DrillClub['facilities'], drill: DrillDef): boolean {
  return drill.building === 'grandstand' || facilities.some(f => f.defId === drill.building);
}

/** How many players a session takes, by the best copy of its building; 0 while it is locked. */
export function drillPlaces(facilities: DrillClub['facilities'], drill: DrillDef): number {
  if (!drillUnlocked(facilities, drill)) return 0;
  const level = facilities.reduce((m, f) => (f.defId === drill.building ? Math.max(m, f.level ?? 1) : m), 0);
  return DRILL_PLACES[Math.min(level, 3)]!;
}

/** "Pick one to four": the places in words. */
export const placesWord = (places: number): string => ['none', 'one', 'two', 'three', 'four', 'five'][places] ?? String(places);

/** What prices a drill beyond its catalogue: the league and a sponsor's perk. */
type DrillPricing = Pick<DrillClub, 'tier' | 'perkPrice'>;

/**
 * The session price in every currency (zero where the drill takes none). With
 * `club`, a signed sponsor's perk sets the Protein: the one price the tile,
 * the preview, the confirm and the debit all read.
 */
export function drillCost(drill: DrillDef, club?: DrillPricing): Record<ClubCurrency, number> {
  const multiplier = DRILL_PRICE_MULTIPLIER[club?.tier ?? 'local'];
  const perk = club?.perkPrice?.[drill.id];
  return Object.fromEntries(CLUB_CURRENCIES.map(c => {
    const base = c === 'electrolytes' && perk !== undefined ? perk : drill.cost[c] ?? 0;
    return [c, Math.ceil(base * multiplier)];
  })) as Record<ClubCurrency, number>;
}

/** The price with the usual one beside it, for the screens that strike the old one through: `was` is null with no perk. */
export function drillPriceView(drill: DrillDef, club?: DrillPricing): { cost: Record<ClubCurrency, number>; was: Record<ClubCurrency, number> | null } {
  const cost = drillCost(drill, club);
  const usual = drillCost(drill, { tier: club?.tier ?? 'local' });
  return { cost, was: CLUB_CURRENCIES.some(c => cost[c] !== usual[c]) ? usual : null };
}

export function canAfford(club: Pick<DrillClub, 'balance'> & DrillPricing, drill: DrillDef): boolean {
  const cost = drillCost(drill, club);
  return CLUB_CURRENCIES.every(c => club.balance[c] >= cost[c]);
}

const room = (p: Pick<Player, 'stats' | 'ceilings'>, stat: keyof PlayerStats): number =>
  Math.max(0, (p.ceilings[stat] ?? p.stats[stat]) - p.stats[stat]);

/**
 * A stat drill's gain: base × ageMod × the smaller of 1 and room ÷ 8, rounded to
 * hundredths, at least 0.01 while there is room, and never past the ceiling.
 * Zero at the ceiling.
 */
export function drillGain(p: Pick<Player, 'age' | 'stats' | 'ceilings'>, stat: keyof PlayerStats, base: number): number {
  const left = room(p, stat);
  if (left <= 0) return 0;
  const raw = base * ageMod(p.age) * Math.min(1, left / DRILL_FULL_ROOM);
  return Math.min(left, Math.max(DRILL_MIN_GAIN, Math.round(raw * 100) / 100));
}

/** Why `p` can't take `drill`, or null when he can. */
export function drillBlock(club: Pick<DrillClub, 'away' | 'moonBootWearerId'>, drill: DrillDef, p: Player): DrillBlock | null {
  if (club.away.has(p.id)) return 'away';
  if (drill.effect.kind === 'recovery') return p.injuredWeeks > 0 ? null : 'not-injured';
  if (p.injuredWeeks > 0 && p.id !== club.moonBootWearerId) return 'injured';
  if (!shownStats(p.position).includes(drill.effect.stat)) return 'not-shown';
  return room(p, drill.effect.stat) > 0 ? null : 'at-ceiling';
}

/** Every squad player, in squad order, with the reason he can't be picked (null when he can). */
export function drillCandidates(club: DrillClub, drillId: DrillId): { player: Player; block: DrillBlock | null }[] {
  const drill = drillDef(drillId);
  return drill ? club.squad.map(player => ({ player, block: drillBlock(club, drill, player) })) : [];
}

export function drillBlockText(block: DrillBlock, drill: DrillDef): string {
  const stat = drill.effect.kind === 'stat' ? focusLabel(drill.effect.stat) : '';
  switch (block) {
    case 'away': return 'Away from the club';
    case 'injured': return 'Injured';
    case 'not-shown': return `${stat} isn't one of his four stats`;
    case 'at-ceiling': return `At his ${stat} ceiling`;
    case 'not-injured': return 'Not injured';
  }
}

const refuse = (reason: DrillRefusalReason, message: string, blocked?: DrillRefusal['blocked']): DrillRefusal =>
  blocked ? { ok: false, reason, message, blocked } : { ok: false, reason, message };

/**
 * The one calculation behind preview and confirm: one drill, one to five
 * different squad players by the building's level, one price. Refuses a locked drill, a bad selection,
 * an ineligible player or too little currency, and changes nothing.
 */
export function previewDrill(club: DrillClub, drillId: DrillId, playerIds: readonly string[]): { ok: true; preview: DrillPreview } | DrillRefusal {
  const drill = drillDef(drillId);
  if (!drill) return refuse('unknown', 'There is no such drill.');
  if (!drillUnlocked(club.facilities, drill)) return refuse('locked', `Build ${aFacility(drill.building)} to unlock ${drill.name}.`);
  const places = drillPlaces(club.facilities, drill);
  if (playerIds.length < 1 || playerIds.length > places || new Set(playerIds).size !== playerIds.length)
    return refuse('selection', `Pick one to ${placesWord(places)} different players.`);
  const chosen = playerIds.map(id => club.squad.find(p => p.id === id));
  if (chosen.some(p => !p)) return refuse('selection', 'A chosen player is no longer in the squad.');
  const players = chosen as Player[];
  const blocked = players.flatMap(p => { const block = drillBlock(club, drill, p); return block ? [{ playerId: p.id, block }] : []; });
  if (blocked.length) return refuse('ineligible', players.filter(p => blocked.some(b => b.playerId === p.id))
    .map(p => `${p.name}: ${drillBlockText(blocked.find(b => b.playerId === p.id)!.block, drill)}.`).join(' '), blocked);
  const { cost, was } = drillPriceView(drill, club);
  if (!canAfford(club, drill)) return refuse('funds', `${drill.name} costs ${costText(cost)}.`);
  return {
    ok: true,
    preview: {
      drillId,
      players: players.map(p => {
        const preview = drillPlayerPreview(drill, p);
        return preview.stat && p.injuredWeeks > 0 && p.id === club.moonBootWearerId
          ? { ...preview, moonBoot: true } : preview;
      }),
      cost,
      ...(was ? { usualCost: was } : {}),
      balanceAfter: Object.fromEntries(CLUB_CURRENCIES.map(c => [c, club.balance[c] - cost[c]])) as Record<ClubCurrency, number>,
    },
  };
}

/** One player's change from a drill: his stat (or injury weeks) before and after. The Drills screen shows it per player. */
export function drillPlayerPreview(drill: DrillDef, p: Player): DrillPlayerPreview {
  const effect = drill.effect;
  if (effect.kind === 'recovery') {
    const after = Math.max(0, p.injuredWeeks - effect.weeks);
    return { playerId: p.id, name: p.name, stat: null, before: p.injuredWeeks, after, gain: p.injuredWeeks - after };
  }
  const before = p.stats[effect.stat];
  const gain = drillGain(p, effect.stat, effect.gain);
  return { playerId: p.id, name: p.name, stat: effect.stat, before, after: Math.min(p.ceilings[effect.stat]!, before + gain), gain };
}

export function costText(cost: Readonly<Record<ClubCurrency, number>>): string {
  return CLUB_CURRENCIES.filter(c => cost[c] > 0).map(c => `${cost[c]} ${CURRENCY_LABEL[c]}`).join(' and ');
}

/** Two previews promise the same session: same drill, players, amounts and balances. */
export function samePreview(a: DrillPreview, b: DrillPreview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Apply a preview taken from this same career: the debit and every player's
 * change together. Stats and injury weeks are set to the previewed `after`.
 */
export function applyDrill<S extends Pick<GameState, 'squad' | 'clubLoop'>>(state: S, preview: DrillPreview): S {
  const byId = new Map(preview.players.map(p => [p.playerId, p]));
  return {
    ...state,
    clubLoop: { ...state.clubLoop, ...preview.balanceAfter },
    squad: state.squad.map(p => {
      const change = byId.get(p.id);
      if (!change) return p;
      return change.stat ? { ...p, stats: { ...p.stats, [change.stat]: change.after } } : { ...p, injuredWeeks: change.after };
    }),
  };
}
