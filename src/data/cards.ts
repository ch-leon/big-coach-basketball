import { MICK_CARD, MICK_NAME } from './mickDerby';
// src/data/cards.ts — the card week deck (#846, Labs). Pure data: each card says
// what kind it is, how often it turns up and what its face promises. The rules
// that draw, resolve and take cards live in src/systems/cardWeek.ts. No Phaser,
// no store.
//
// Weights are
// relative within the cards eligible for a pick. Money is in dollars.
import type { AttackCoachSpeciality, Position, StaffRole } from '../core/state';
import { FACILITY_CATALOG, type FacilityDefId } from './facility';
import { POSITIONS, positionLabel } from './player';
import { isBasePlayId, type BasePlayId } from './plays';
import type { TraitId } from './traits';

export type CardTier = 'common' | 'rare' | 'gold';
export type CardFamily = 'Squad' | 'Club' | 'Matchday' | 'Special';

/** Picks and owing (#846). Tuning values: Leon changes these. */
export const CARD_WEEK = {
  /** Picks waiting when a card-week career starts (before round 1). */
  STARTER_PICKS: 3,
  /** The most match picks that can wait; a new grant replaces the oldest at the cap. */
  MAX_OWED: 3,
  HAND_CAP: 5,
  /** Cards shown and kept in each kind of pick. */
  PICKS: {
    starter: { show: 5, keep: 1 },
    match: { show: 5, keep: 2 },
    decree: { show: 3, keep: 1 },
  },
  /** Tries at generating a player card's man before the card sits this pick out. */
  PLAYER_TRIES: 6,
  REROLL_BASE: 1_500,
  REROLL_STEP: 1_500,
  STAFF_SUPPLY_MATCHES: 3,
  STAFF_WAGE_FACTOR: { 1: 1, 2: 0.75, 3: 0.5 },
  CASH_FACTOR: { 1: 1, 2: 1.5, 3: 2 },
  DILEMMA_MARGIN_STEP: 2,
  RECRUIT_RATING_STEP: 2,
  STRIKE_MARGIN: 24,
  STRIKE_LOSS_RUN: 3,
  STRIKE_PATIENCE_COST: 1,
  PATIENCE_FLOOR: 1,
  DECREE_MATCH: 5,
  WIDTH_ATTACK: 3,
  MIDDLE_STRENGTH: 2,
  YOUTH_MAX_AGE: 21,
  YOUTH_XP_FACTOR: 1.25,
  WAGE_SAVING_RATE: 0.05,
  FORTRESS_RATING: 2,
  BENCH_RATING: 3,
  SHEET_BONUS_CAP: 8,
  SET_PLAY_RATING_STEP: 1,
  BUFF_RATING: { 1: 2, 2: 3, 3: 4 },
} as const;

/** The first save format that recognises recovery cards on an offer or in hand. */
export const RECOVERY_CARD_SAVE_VERSION = 42;
export const STAFF_CARD_SAVE_VERSION = 43;
export const BLUEPRINT_SAVE_VERSION = 44;
export const CAP_BOOST_SAVE_VERSION = 45;
/** The first save with Training cards or Assistant Coach supply progress. */
export const TRAINING_CARD_SAVE_VERSION = 46;
/** The first save with Booster cards, staged boosts or Analyst supply progress. */
export const BOOSTER_CARD_SAVE_VERSION = 47;
export const SPONSOR_CARD_SAVE_VERSION = 48;

export const CARD_SPONSOR = {
  WEIGHT: 3,
  winningRun: { matches: 5, wins: 3, payoutMultiple: 2.5 },
  cupNight: { matches: 1, payoutMultiple: 1.5 },
  youngGuns: { matches: 4, starters: 2, maxAge: 21, payoutMultiple: 2 },
} as const;

export type SponsorDealId = 'winningRun' | 'cupNight' | 'youngGuns' | import('./rogueliteSponsors').RogueliteSponsorId;

export const CARD_BOOSTER = {
  GAIN: { 1: 10, 2: 15, 3: 20 },
  WEIGHT: 3,
} as const;

export const CARD_TRAINING = {
  GAIN: 2,
  WEIGHT: { strength: 3, speed: 3, stamina: 3, footyIQ: 3 },
} as const;

export const SHOWN_STAT_LABELS = {
  strength: 'Strength', speed: 'Speed', stamina: 'Stamina', footyIQ: 'Footy IQ',
} as const;

/** The ordinary set-play card keeps its existing upgrade chain. */
const COACHED_PLAY_PREFIX = 'staff-play:';
export function coachedPlayCardId(id: BasePlayId): string { return `${COACHED_PLAY_PREFIX}${id}`; }
export function coachedPlayFromCardId(id: string): BasePlayId | undefined {
  if (!id.startsWith(COACHED_PLAY_PREFIX)) return undefined;
  const play = id.slice(COACHED_PLAY_PREFIX.length);
  return isBasePlayId(play) ? play : undefined;
}

export const CARD_RECOVERY = {
  HAND_CAP: 2,
  ICE_BATHS_FATIGUE: 30,
  INJURY_REPAIR_WEEKS: 2,
  INJURY_REPAIR_MIN_WEEKS: 1,
  WEIGHT: { fatigueWipe: 3, iceBaths: 3, injuryRepair: 3 },
} as const;

/** Weekly fatigue in Labs careers (#854). Recovery is per calendar week. */
export const WEEKLY_FATIGUE = {
  MIN: 0,
  MAX: 100,
  LEAGUE_STARTER: 30,
  LEAGUE_BENCH: 15,
  BONUS_EVENT: 20,
  RECOVERY: 20,
  FACILITY_RECOVERY: 2,
  ENERGY_LOSS_PER_POINT: 0.004,
  INJURY_TIERS: [{ above: 80, factor: 2 }, { above: 60, factor: 1.5 }],
} as const;

export function weeklyFatigueStartingEnergy(fatigue: number): number {
  return 1 - fatigue * WEEKLY_FATIGUE.ENERGY_LOSS_PER_POINT;
}

export function weeklyFatigueInjuryTier(fatigue: number) {
  return WEEKLY_FATIGUE.INJURY_TIERS.find(t => fatigue > t.above);
}

/**
 * How far above the card floor (the club's best natural player at the position,
 * systems/cardWeek.ts cardFloor) a player card's man is generated, in overall
 * points. Each of his stats lands within ±AROUND_SPREAD (6) of that, and he must
 * still beat the floor. In Local, Gold lands about 60–63 overall, which reads
 * 3½★ on the stretched STAR_BANDS (config.ts; docs/specs/star-bands.md). Left
 * as is on purpose: Gold means clearly better than your man, not a 5★ player.
 * Tuning values: Leon changes these.
 */
export const PLAYER_CARD_MARGIN: Readonly<Record<CardTier, number>> = { common: 4, rare: 10, gold: 18 };

export const PLAYER_CARD_WEIGHT: Readonly<Record<CardTier, number>> = { common: 10, rare: 5, gold: 4 };
export const CARD_PLAYER_FEE_MULTIPLE: Readonly<Record<CardTier, number>> = { common: 1, rare: 2, gold: 3 };

export const SIGNATURE_TRAIT: Record<Position, TraitId> = {
  fullback: 'lastLine', winger: 'finisher', centre: 'finisher',
  'five-eighth': 'playmaker', halfback: 'playmaker', hooker: 'playmaker',
  prop: 'wreckingBall', 'second-row': 'wreckingBall', lock: 'wreckingBall',
};

export interface CardBase {
  id: string;
  title: string;
  family: CardFamily;
  type: string;
  tier: CardTier;
  weight: number;
}

/** A generated player who joins now with no signing fee. */
export interface PlayerCardDef extends CardBase { kind: 'player'; position: Position; margin: number }
/** A stronger player at the cost of board patience. He plays where the club is weakest. */
export interface DilemmaCardDef extends CardBase { kind: 'dilemma'; margin: number; patience: number }
/** A hire with the appointment fee waived; his wage still runs. */
export interface StaffCardDef extends CardBase { kind: 'staff'; role: Exclude<StaffRole, 'attackCoach'> | { attackCoach: AttackCoachSpeciality } }
/** A set play the club could buy today, free. Which play is settled when it is drawn. */
export interface SetPlayCardDef extends CardBase { kind: 'setPlay' }
/** A trait for a squad member the coach chooses; a second copy raises it to II, a third to III. */
export interface TraitCardDef extends CardBase { kind: 'trait'; trait: TraitId }
/** Money now. */
export interface CashCardDef extends CardBase { kind: 'cash'; amount: number }

export type RecoveryCardId = keyof typeof CARD_RECOVERY.WEIGHT;
/** Free, one-shot effects: no active copy or card level after playing. */
export interface RecoveryCardDef extends CardBase { kind: 'recovery'; id: RecoveryCardId }

export type DecreeId = 'width' | 'throughTheMiddle' | 'youthFirst' | 'tightShip' | 'fortress' | 'nextManUp'
  | import('./rogueliteDecrees').StrategyId;
export interface DecreeCardDef extends CardBase { kind: 'decree'; id: DecreeId; effect: string }

export const DECREES: readonly DecreeCardDef[] = [
  { id: 'width', kind: 'decree', family: 'Special', type: 'Decree', title: 'Width', tier: 'gold', weight: 0, effect: '+3 attack when you bring a width set play.' },
  { id: 'throughTheMiddle', kind: 'decree', family: 'Special', type: 'Decree', title: 'Through the middle', tier: 'gold', weight: 0, effect: '+2 strength for props, second-rowers, locks and hookers.' },
  { id: 'youthFirst', kind: 'decree', family: 'Special', type: 'Decree', title: 'Youth first', tier: 'gold', weight: 0, effect: 'Players aged 21 and under earn 25% more training XP.' },
  { id: 'tightShip', kind: 'decree', family: 'Special', type: 'Decree', title: 'Tight ship', tier: 'gold', weight: 0, effect: 'Save 5% of weekly wages this season.' },
  { id: 'fortress', kind: 'decree', family: 'Special', type: 'Decree', title: 'Fortress', tier: 'gold', weight: 0, effect: '+2 rating for every starter at home.' },
  { id: 'nextManUp', kind: 'decree', family: 'Special', type: 'Decree', title: 'Next man up', tier: 'gold', weight: 0, effect: '+3 rating for interchange players when they come on.' },
];

export interface BlueprintCardDef extends CardBase { kind: 'blueprint'; facility: FacilityDefId; benefit: string }

export const BLUEPRINT_CARDS: readonly BlueprintCardDef[] = ([
  { facility: 'videoRoom', tier: 'common', weight: 4, benefit: 'players gain more training XP' },
  { facility: 'physioCentre', tier: 'common', weight: 4, benefit: 'players recover fatigue faster' },
  { facility: 'coachsOffice', tier: 'common', weight: 4, benefit: 'more coach calls become available' },
  { facility: 'scoutOffice', tier: 'common', weight: 4, benefit: 'better free agents and lower signing fees' },
  { facility: 'medicalBay', tier: 'gold', weight: 2, benefit: 'injured players get back sooner' },
  { facility: 'teamGym', tier: 'gold', weight: 2, benefit: 'players gain more training XP' },
  { facility: 'academy', tier: 'gold', weight: 2, benefit: 'more juniors come through each season' },
  { facility: 'grandstand', tier: 'gold', weight: 2, benefit: 'home games bring in more gate money' },
] satisfies Pick<BlueprintCardDef, 'facility' | 'tier' | 'weight' | 'benefit'>[]).map(def => ({
  ...def, kind: 'blueprint', family: 'Club', type: 'Facility', id: `blueprint:${def.facility}`, title: `${FACILITY_CATALOG[def.facility].name} blueprint`,
}));

export interface CapBoostCardDef extends CardBase { kind: 'capBoost' }

export interface TrainingCardDef extends CardBase {
  kind: 'training';
  stat: keyof typeof CARD_TRAINING.WEIGHT;
  statLabel: string;
}

export interface BoosterCardDef extends CardBase {
  kind: 'booster';
  stat: keyof typeof SHOWN_STAT_LABELS;
  statLabel: string;
}

export interface PreparationCardDef extends CardBase {
  id: import('./roguelitePreparations').PreparationId;
  kind: 'preparation';
  effect: string;
}

export interface SponsorCardDef extends CardBase { id: SponsorDealId; kind: 'sponsor' }

export const SPONSOR_CARDS: readonly SponsorCardDef[] = ([
  { id: 'winningRun', title: 'Winning run' },
  { id: 'cupNight', title: 'Cup night' },
  { id: 'youngGuns', title: 'Young guns' },
] satisfies Pick<SponsorCardDef, 'id' | 'title'>[]).map(def => ({
  ...def, kind: 'sponsor', family: 'Club', type: 'Sponsor', tier: 'common', weight: CARD_SPONSOR.WEIGHT,
}));

export type CardDef = PlayerCardDef | DilemmaCardDef | StaffCardDef | SetPlayCardDef | TraitCardDef | CashCardDef | DecreeCardDef | RecoveryCardDef | BlueprintCardDef | CapBoostCardDef | TrainingCardDef | BoosterCardDef | SponsorCardDef
  | import('./partnerDrills').PartnerDrillCardDef | PreparationCardDef | import('./clubExpenses').ClubExpenseCardDef;
export type CardKind = CardDef['kind'];

/** Keep hand stacking, saved levels and the upgrade marks on a face consistent. */
export function holdsSeparateCopies(kind: unknown): boolean {
  return kind === 'recovery' || kind === 'capBoost' || kind === 'training' || kind === 'sponsor'
    || kind === 'partnerDrill' || kind === 'preparation' || kind === 'clubExpense';
}

export const RECOVERY_CARDS: readonly RecoveryCardDef[] = [
  { id: 'fatigueWipe', kind: 'recovery', family: 'Matchday', type: 'Fatigue relief', title: 'Fatigue wipe', tier: 'common', weight: CARD_RECOVERY.WEIGHT.fatigueWipe },
  { id: 'iceBaths', kind: 'recovery', family: 'Matchday', type: 'Fatigue relief', title: 'Ice baths', tier: 'common', weight: CARD_RECOVERY.WEIGHT.iceBaths },
  { id: 'injuryRepair', kind: 'recovery', family: 'Matchday', type: 'Injury repair', title: 'Injury repair', tier: 'common', weight: CARD_RECOVERY.WEIGHT.injuryRepair },
];

export const TRAINING_CARDS: readonly TrainingCardDef[] = (
  Object.keys(CARD_TRAINING.WEIGHT) as TrainingCardDef['stat'][]
).map(stat => ({
  id: `training:${stat}`, kind: 'training', family: 'Matchday', type: 'Training',
  title: `${SHOWN_STAT_LABELS[stat]} training`, stat, statLabel: SHOWN_STAT_LABELS[stat],
  tier: 'common', weight: CARD_TRAINING.WEIGHT[stat],
}));

export const BOOSTER_CARDS: readonly BoosterCardDef[] = (
  Object.keys(SHOWN_STAT_LABELS) as BoosterCardDef['stat'][]
).map(stat => ({
  id: `booster:${stat}`, kind: 'booster', family: 'Matchday', type: 'Booster',
  title: `${SHOWN_STAT_LABELS[stat]} booster`, stat, statLabel: SHOWN_STAT_LABELS[stat],
  tier: 'common', weight: CARD_BOOSTER.WEIGHT,
}));

export const CARDS: readonly CardDef[] = [
  ...DECREES,
  // Ordinary Common signings and the Gold star halfback.
  { id: 'fullbackSigning', kind: 'player', family: 'Squad', type: 'Player', title: 'Fullback off the market', tier: 'common', weight: PLAYER_CARD_WEIGHT.common, position: 'fullback', margin: PLAYER_CARD_MARGIN.common },
  { id: 'centreSigning', kind: 'player', family: 'Squad', type: 'Player', title: 'Centre off the market', tier: 'common', weight: PLAYER_CARD_WEIGHT.common, position: 'centre', margin: PLAYER_CARD_MARGIN.common },
  { id: 'hookerSigning', kind: 'player', family: 'Squad', type: 'Player', title: 'Hooker off the market', tier: 'common', weight: PLAYER_CARD_WEIGHT.common, position: 'hooker', margin: PLAYER_CARD_MARGIN.common },
  { id: 'propSigning', kind: 'player', family: 'Squad', type: 'Player', title: 'Prop off the market', tier: 'common', weight: PLAYER_CARD_WEIGHT.common, position: 'prop', margin: PLAYER_CARD_MARGIN.common },
  { id: 'halfbackSigning', kind: 'player', family: 'Squad', type: 'Player', title: 'Halfback off the market', tier: 'common', weight: PLAYER_CARD_WEIGHT.common, position: 'halfback', margin: PLAYER_CARD_MARGIN.common },
  { id: 'starHalfback', kind: 'player', family: 'Squad', type: 'Player', title: 'Star halfback', tier: 'gold', weight: PLAYER_CARD_WEIGHT.gold, position: 'halfback', margin: PLAYER_CARD_MARGIN.gold },
  // Staff.
  { id: 'assistantCoach', kind: 'staff', family: 'Club', type: 'Staff', title: 'Assistant Coach', tier: 'common', weight: 6, role: 'assistantCoach' },
  { id: 'analyst', kind: 'staff', family: 'Club', type: 'Staff', title: 'Analyst', tier: 'common', weight: 6, role: 'analyst' },
  { id: 'welfareManager', kind: 'staff', family: 'Club', type: 'Staff', title: 'Welfare Manager', tier: 'common', weight: 6, role: 'welfare' },
  { id: 'directAttackCoach', kind: 'staff', family: 'Club', type: 'Staff', title: 'Attack Coach (direct)', tier: 'gold', weight: 4, role: { attackCoach: 'direct' } },
  // Set play.
  { id: 'setPlay', kind: 'setPlay', family: 'Club', type: 'Set play', title: 'Set play', tier: 'common', weight: 8 },
  // Traits: good ones only, never the edge traits with a downside.
  { id: 'wreckingBall', kind: 'trait', family: 'Squad', type: 'Trait', title: 'Wrecking Ball', tier: 'common', weight: 7, trait: 'wreckingBall' },
  { id: 'playmaker', kind: 'trait', family: 'Squad', type: 'Trait', title: 'Playmaker', tier: 'common', weight: 7, trait: 'playmaker' },
  { id: 'lastLine', kind: 'trait', family: 'Squad', type: 'Trait', title: 'Last Line', tier: 'common', weight: 7, trait: 'lastLine' },
  { id: 'finisher', kind: 'trait', family: 'Squad', type: 'Trait', title: 'Finisher', tier: 'gold', weight: 4, trait: 'finisher' },
  // Cash and the dilemma.
  { id: 'cashInjection', kind: 'cash', family: 'Special', type: 'Cash', title: 'Cash injection', tier: 'common', weight: 8, amount: 15_000 },
  { id: 'marqueeGamble', kind: 'dilemma', family: 'Special', type: 'Specialty', title: 'Marquee gamble', tier: 'gold', weight: 3, margin: PLAYER_CARD_MARGIN.gold, patience: -1 },
  ...RECOVERY_CARDS,
  ...BLUEPRINT_CARDS,
  ...POSITIONS.map((position): PlayerCardDef => ({
    id: `rare-signing:${position}`, kind: 'player', family: 'Squad', type: 'Player',
    title: `${positionLabel(position)} off the market`, tier: 'rare', weight: PLAYER_CARD_WEIGHT.rare,
    position, margin: PLAYER_CARD_MARGIN.rare,
  })),
  { id: 'capBoost', kind: 'capBoost', family: 'Special', type: 'Specialty', title: 'Cap boost', tier: 'gold', weight: 2 },
  ...TRAINING_CARDS,
  ...BOOSTER_CARDS,
  ...SPONSOR_CARDS,
];

/** The history's id for a pick passed rather than taken. No card has it. */
export const CARD_PASS = 'pass';

export const LEGACY_RIVAL_SIGNING_TITLE = 'Rival signing';
export const LEGACY_RARE_SIGNING_TITLES: ReadonlySet<string> = new Set(POSITIONS.map(position => `Signing: ${position}`));

const BY_ID: ReadonlyMap<string, CardDef> = new Map(CARDS.map((c) => [c.id, c]));

/** The card with `id`, or undefined (a card dropped since the save was made). */
export function cardDefById(id: string): CardDef | undefined {
  if (id === MICK_CARD) return { id, kind: 'player', family: 'Squad', type: 'Player', title: MICK_NAME, tier: 'gold', weight: 0, position: 'halfback', margin: 0 };
  const known = BY_ID.get(id);
  if (known) return known;
  const [kind, key, ...personId] = id.split(':');
  if (kind === 'steal-player' && POSITIONS.includes(key as Position) && personId.join(':')) {
    return { id, kind: 'player', family: 'Squad', type: 'Player', title: LEGACY_RIVAL_SIGNING_TITLE, tier: 'common', weight: 0, position: key as Position, margin: 0 };
  }
  if (kind === 'steal-play' && !personId.length && isBasePlayId(key)) {
    return { id, kind: 'setPlay', family: 'Club', type: 'Set play', title: 'Rival set play', tier: 'common', weight: 0 };
  }
  if (kind === 'staff-play' && !personId.length && isBasePlayId(key)) {
    return { id, kind: 'setPlay', family: 'Club', type: 'Set play', title: 'Set play', tier: 'common', weight: 0 };
  }
  return undefined;
}
