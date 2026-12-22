// src/core/state.ts — the single serialisable GameState, its §4 types, and the
// module-singleton store. See ARCHITECTURE §4 and BAK-172. No Phaser, no class
// instances in state (must JSON round-trip).

import { awaitingCampReplay } from '../systems/parkedLeagueFixture';
import type { PlayerCareerHistory, PlayerPopulation } from '../data/playerCareer';
import { initialPlayerPopulation, installPlayerHistory } from '../systems/playerCareer';
import type { TeamTactics } from '../match/league/presets';
import type { CompetitionCareerState } from '../data/competition';
import type { CompetitionRewardRecord } from '../data/competitionRewards';
import type { CareerCompletion } from '../systems/careerScore';
import { bus } from './events';
import { getState, hasCareer, peekState, putState } from './stateStore';
import { ECONOMY_SINKS_SAVE_VERSION } from './saveVersions';
import type { MiniMissionsState } from '../data/miniMissions';
import type { MissionId, MissionOfferReason } from '../data/missions';
import type { GearId, GearSource } from '../data/gear';
import type { SupporterMilestoneId } from '../data/supporters';
import type { OutreachDayId } from '../data/outreach';
import { SPONSOR_QUEST_IDS, type SponsorId, type SponsorQuestId } from '../data/sponsors';
import { activePack, selectPack } from '../content';
import { makeRng } from '../utils/rng';
import { generateFreeAgent, generatePlayer, generatePlayerAround, POSITIONS, type PositionGroup } from '../data/player';
import { STARTING_FACILITIES, type ClubCurrency, type FacilityDefId } from '../data/facility';
import { BOARD, LEAGUE, DEFAULT_DIFFICULTY, difficultyMultipliers, type Difficulty } from '../config';
import { FINANCE_STARTING_CASH } from '../data/financeRules';
import { admitOpeningSquad, freshCapAccount, SINGLE_LEAGUE_TIER, tierCap, type CapAccount, type SignedDeal } from '../systems/cap';
import { CARD_WEEK } from '../data/cards';
import { autoPick } from '../systems/lineup';

/** The UI's text size (#371): Normal, Large (115%) and Larger (130%); see ui/textSize.ts. */
export type TextSize = 'normal' | 'large' | 'larger';

// ── §4 domain types (canonical definitions live here) ──────────────────────

export type Position =
  | 'fullback' | 'winger' | 'centre' | 'five-eighth' | 'halfback'
  | 'hooker' | 'prop' | 'second-row' | 'lock';

/** Traits are levelled special skills (BAK-208 §3); the catalogue lives in data/traits.ts. */
export type { TraitId, TraitInstance, TraitLevel } from '../data/traits';
/** @deprecated alias kept for older call sites: a trait's id. */
export type Trait = import('../data/traits').TraitId;

export interface PlayerStats {
  speed: number; strength: number; stamina: number;
  handling: number; kicking: number; footyIQ: number; // 1-100
}

/** Event-derived individual tallies (GitHub #46). */
export interface StatTally { games: number; tries: number; tackles: number; lineBreaks: number; sinBins?: number }

/** Only the four shown stats have ceilings. Fixed at creation/load except for hidden talent (#1358). */
export type PlayerCeilings = Readonly<Partial<PlayerStats>>;

export interface Player {
  clubHistory?: PlayerCareerHistory; // required once installed in a canonical roster
  id: string; // seeded deterministic id (no crypto)
  catalogueId?: string; // fixed identity carried through transfers, release and retirement
  appearanceKey?: string; // permanent art key, absent for players drawn by career ID
  name: string;
  age: number; // 17-36
  position: Position;
  learnedProp?: import('../data/miniMissions').LearnedProp;
  stats: PlayerStats;
  readonly ceilings: PlayerCeilings;
  /** XP towards the next level. Absent only on pre-progression format-24 players. */
  xp?: number;
  level?: number;
  unspentPoints?: number;
  morale: number; // 1-100
  injuryRisk: number; // 1-100
  injuredWeeks: number; // 0 = fit
  /** Weeks left of a ban (#324). 0 or absent = available. The lineup treats it like an injury; the medics do not shorten it. */
  suspendedWeeks?: number;
  traits: import('../data/traits').TraitInstance[];
  wage: number; // per week, legacy display. The signed commitment is `deal`.
  contractWeeks: number; // remaining
  /** Annual salary for an inclusive run of seasons. Absent while unsigned. */
  deal?: SignedDeal;
  /** Minimum-roster scholarship; cannot produce sale/release proceeds during this term. */
  emergencyDealEndSeason?: number;
  /** Actual expiry/retirement vacancy this scholarship filled. */
  emergencyForPlayerId?: string;
  junior?: boolean; // Academy prospect awaiting signing (default false) — #42
  departed?: boolean; // left the club (contract expired / released): survives free-agent re-rolls — #40
  career?: StatTally; // folded from match events — #46
  seasonStats?: StatTally & { season: number }; // current season only; stale when season differs
  joinedSeason?: number; // first season at the club (drives clubLegend)
}

export interface PlacedFacility {
  id: string; // instance id
  constructionSpend?: number;
  defId: FacilityDefId; // catalog key, e.g. 'weightsRoom'
  level: 1 | 2 | 3;
  x: number; y: number; // grid origin (top-left of footprint)
}

/** A League slot: the season and the calendar's elapsedIntervals at that slot. */
export interface CalendarSlot { season: number; elapsedIntervals: number }

/** A mission on offer now (#992): it turned up at `offeredAt` and lapses after
 *  `lapsesAfter`, both this season's calendar counts. */
export interface MissionOffer { missionId: MissionId; offeredAt: number; lapsesAfter: number; why: MissionOfferReason }

/** The mission away now: who went, when, the weeks still to go, what was asked
 *  for (a position group, or nothing) and the Electrolytes paid. */
export interface MissionOut {
  missionId: MissionId; playerId: string; playerName: string; season: number;
  leftAt: number; weeksToGo: 1 | 2; ask: PositionGroup | null; smartsPaid: number;
  /** Bush Bus terms accepted when the job was sent. Older trips have no saved terms. */
  recruitTerms?: { target: number; maxAge: number | null };
}

/** What a returned mission brought. The Long Lunch (#1002) brings steps of a sponsor's
 *  bar: the steps it filled, which can be fewer than it promised. Show and Tell (#1001)
 *  brings supporters: those it added, fewer than promised only at the 3,300 top. Kev's
 *  Specialist Session (#1583) brings a kit-bag item, named here. */
export type MissionReward = { kind: 'cash'; amount: number } | { kind: 'recruit'; playerId: string; playerName: string }
  | { kind: 'sponsorProgress'; sponsorId: SponsorId; steps: number } | { kind: 'supporters'; amount: number }
  | { kind: 'gear'; gearId: GearId };

/** A receipt for a mission that has ended. A mission called home brings nothing (`reward: null`). */
export interface MissionReceipt {
  missionId: MissionId; playerId: string; playerName: string; season: number;
  leftAt: number; backAt: number; calledHome: boolean; reward: MissionReward | null;
}

/** Stage 3a's missions (docs/specs/club-loop-stage-3a.md, Save section). */
export interface MissionsState {
  offers: MissionOffer[];
  /** For each mission that has ever turned up: the slot it last turned up in. */
  lastOffered: Partial<Record<MissionId, CalendarSlot>>;
  out: MissionOut | null;
  log: MissionReceipt[];
}

/** An item the club owns (#1006): which one, the slot it arrived in and what handed it out. */
export interface OwnedGear { gearId: GearId; season: number; elapsedIntervals: number; source: GearSource }

/** Who wears an item, and the slot he put it on in (for wearing in, #1007). */
export interface WornGear { playerId: string; season: number; elapsedIntervals: number }

/** Stage 4's kit bag (docs/specs/club-loop-stage-4.md, Save section). Nothing is
 *  saved on the player: his gear is read from here. Only `grantGear` adds to `owned`. */
export interface GearState {
  /** In the order the items arrived. One of each at most. */
  owned: OwnedGear[];
  /** Each worn item and its wearer. Every key is owned; no player wears two. */
  worn: Partial<Record<GearId, WornGear>>;
  /** How many times White Boots has paid in `season`. A count from an earlier season reads as none. */
  season: { season: number; whiteBootsPaid: number };
}

/** Stage 3b's named sponsors (docs/specs/club-loop-stage-3b-sponsors.md, Save section). */
export interface SponsorsState {
  /** Signed sponsors, in the order they signed. The order decides who holds a sign space. */
  signed: SponsorId[];
  /** Last season covered by signing or renewal. A missing or older season means lapsed. */
  renewed: Partial<Record<SponsorId, number>>;
  /** For each sponsor being courted: the steps of its bar filled, 1 to one short of its total. */
  steps: Partial<Record<SponsorId, number>>;
  /** The slot the last sit-down ran in. Absent until one has run. */
  lastSitDown?: CalendarSlot;
  /** For each quest: its count so far, 0 to `sponsorQuestFull` (the quest's target). */
  quests: Record<SponsorQuestId, number>;
  /** Sponsors whose Long Lunch has been taken, in the order taken (#1002). While a Long Lunch is out, the last is the sponsor at lunch. */
  lunched: SponsorId[];
}

/** Nothing signed, no bar started, every quest at 0. */
export function openSponsors(): SponsorsState {
  return { signed: [], renewed: {}, steps: {}, quests: Object.fromEntries(SPONSOR_QUEST_IDS.map(q => [q, 0])) as Record<SponsorQuestId, number>, lunched: [] };
}

/** Stage 2's supporters (docs/specs/club-loop-stage-2.md, Save section). */
export interface SupportersState {
  /** The milestones reached, in ladder order. One stays reached if the count later falls. */
  reached: SupporterMilestoneId[];
  /** The head count when this season started, for "up 180 this season". */
  seasonStart: number;
}

/** Stage 2's outreach days (docs/specs/club-loop-stage-2.md, Save section). */
export interface OutreachState {
  /** For each outreach day that has run: the calendar count (`elapsedIntervals`) of the
   *  slot it last ran in. The count carries on across seasons, as `lastPaidSlot`'s does. */
  lastRun: Partial<Record<OutreachDayId, number>>;
}

/** A new club's supporters: nothing reached, and the season started at 1,200. */
export function openSupporters(seasonStart = 1200): SupportersState {
  return { reached: [], seasonStart };
}

/** No outreach day has run. */
export function openOutreach(): OutreachState {
  return { lastRun: {} };
}

/**
 * The club loop (#963, docs/specs/club-loop-stage-1.md): the whole-number
 * currencies the buildings make each League slot, owned by the career. Stage 1
 * keeps the balances; Stage 3a (#992) adds missions and the scouts' count,
 * Stage 4 (#1006) the kit bag, Stage 3b (#1017) the sponsors and Stage 2 (#984)
 * the supporter milestones and outreach markers.
 */
export type ClubLoopState = Record<ClubCurrency, number> & {
  /** The last League slot already paid. A new or migrated career marks its current one. */
  lastPaidSlot: CalendarSlot;
  missions: MissionsState;
  /** How many times the scouts have gone out in `season`. */
  recruitRefresh: { season: number; used: number };
  gear: GearState;
  sponsors: SponsorsState;
  camp: { season: number; used: number; startedAt: CalendarSlot | null };
  supporters: SupportersState;
  outreach: OutreachState;
};

/** No decision has been offered, no starts inferred from the current lineup. */
export function openMiniMissions(season: number): MiniMissionsState {
  return { season, offered: [], lastOfferedAt: null, eligibleDrawsPassed: 0, sheets: [],
    invitation: null, active: null, results: [], choices: [] };
}

/** No offers, nothing out and an empty log. */
export function openMissions(): MissionsState {
  return { offers: [], lastOffered: {}, out: null, log: [] };
}

/** An empty kit bag: nothing owned, nothing worn and White Boots unpaid this season. */
export function openGear(season: number): GearState {
  return { owned: [], worn: {}, season: { season, whiteBootsPaid: 0 } };
}

/** Nothing banked, the slot the career is on marked as paid so it is never paid
 *  twice, no missions, no refreshes used this season, an empty kit bag, no sponsors,
 *  no milestones reached with the season started at 1,200, and no outreach run. */
export function openClubLoop(season: number, elapsedIntervals = 0): ClubLoopState {
  return { electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season, elapsedIntervals },
    missions: openMissions(), recruitRefresh: { season, used: 0 }, gear: openGear(season), sponsors: openSponsors(), camp: { season, used: 0, startedAt: null },
    supporters: openSupporters(), outreach: openOutreach() };
}

export interface LadderRow {
  clubId: string; played: number; wins: number; draws: number; losses: number;
  pointsFor: number; pointsAgainst: number; points: number; // 2 win / 1 draw
}

export interface Fixture {
  /** Present only on the structural competition bridge; legacy fixtures stay byte-compatible. */
  id?: string;
  competitionId?: string;
  stageId?: string;
  slot?: number;
  round: number; // 1..SEASON_ROUNDS (+ finals rounds)
  homeId: string; awayId: string;
  unplayed?: boolean;
  result?: { homeScore: number; awayScore: number };
}

export interface RivalClub {
  id: string; name: string; colors: [string, string]; // hex kit colours
  /** 1-100. For rivals with a squad it is derived from it (systems/rivals.ts squadStrength). */
  strength: number;
  /** The rival's own players (#74); absent on the player's club entry and in RIVAL_CLUBS. */
  squad?: Player[];
  /** Coordinates stored by older saves. */
  home?: { town: string; country?: string; lat: number; lon: number };
  /** Transfer wallet. The player's cash is GameState.money, not this copy. */
  cash?: number;
  /** Materialized when this rival receives a competition reputation award. */
  reputation?: number;
  /** The rival's salary-cap account. The player's account is GameState.capAccount. */
  capAccount?: CapAccount;
}

export interface LeagueState {
  clubs: RivalClub[]; // 15 rivals + player club entry (populated WU-7)
  fixtures: Fixture[];
  ladder: LadderRow[];
}

// WeatherKind is canonically owned by src/sim/weather.ts (WU-6, not yet built).
// GameState.weather references it; define it here so state.ts compiles
// standalone. WU-6 will import from here or re-export to keep a single source.
// TODO(WU-6): reconcile WeatherKind ownership with src/sim/weather.ts
export type WeatherKind = 'clear' | 'rain' | 'wind';

/** v30 adds player histories, v31 optional league progression, and v32 exact
 * protected agreements. v33 adds Open Cup entry and v34 optional Skills Camp records. v35 adds individual challenge checkpoints. v36 adds the optional card week (#846). v53 adds the club loop's balances (#963), v54 the personal derby camp (#941) and v55 starting club presets with tracked junior starts (#943), v56 the club loop's missions and the scouts' count (#992), v57 the club loop's kit bag (#1006), v58 the club loop's named sponsors (#1017) v59 the supporter milestones and outreach markers (#984), v60 the boot deal in match income receipts (#1009), v61 fixed grounds coordinates, v62 head-to-head challenge rules, v63 the Champions Series score and v64 club mini missions (#1353), and v65 sponsor renewals and Protein camps (#1308). Finance state migrates from v28; v27 requires a new career. */
export const SAVE_VERSION = ECONOMY_SINKS_SAVE_VERSION;

/** The hires the facilities don't cover (N14.5), and the attack coach who opens set plays to buy (#326). */
export type StaffRole = 'assistantCoach' | 'analyst' | 'welfare' | 'attackCoach';
export type StaffCardSource = Extract<StaffRole, 'welfare' | 'attackCoach' | 'assistantCoach' | 'analyst'>;
/** The attack coach's speciality: the family of set plays he opens to buy (#326, plan §2.2). */
export type AttackCoachSpeciality = import('../data/plays').PlayFamily;
export interface StaffMember {
  /** Identifies a specific fee-waived appointment. */
  cardHireId?: string;
  role: StaffRole;
  name: string;
  wage: number;
  hiredSeason: number;
  /** Card Week League matches watched since hire or the last supplied card. */
  cardSupplyMatches?: number;
  /** The attack coach's speciality (#326); absent on every other role. */
  speciality?: AttackCoachSpeciality;
}

/** A squad training focus (N11): one stat trained harder, the rest a little less, or Balanced. */
export type TrainingFocus = keyof PlayerStats | 'balanced';

/**
 * The coach's team selection (GitHub #69, systems/lineup.ts): nine starters by
 * formation slot (LINEUP_SLOTS order; null = nobody picked), the interchange
 * bench (up to BENCH.size squad ids, in order) and how hard it is rotated
 * (BAK-207 2b). Matchday resolves it against the squad on the day: an injured
 * starter is covered for the match, a man who has left the club is replaced.
 */
export interface Lineup {
  starters: (string | null)[];
  bench: string[];
  rotation: import('../match/league/bench').Rotation;
  /** The side's attack and defence presets (N11, BAK-208 §5): Balanced / Slide unless the coach picks. */
  tactics: import('../match/league/presets').TeamTactics;
  /** The goal-kicker and the captain the coach picked (N11, player ids); null, or a man not in the nine, = the default (sheets.ts). */
  kicker: string | null;
  captain: string | null;
  /** The set plays taken into the match (#326), in order, at most PLAYS.takeMax: the half calls them himself. Only plays the club owns are run (systems/playbook.ts validPlays). */
  plays: import('../data/plays').PlayId[];
}

/**
 * The lines of the club's books (N6, #172): where the money comes from and
 * where it goes. Every ledger reason maps to one (systems/economy.ts
 * classifyReason); anything new lands in `other` so it shows rather than vanishes.
 * `overhead` is the club's running costs (N12.3, save v17).
 */
export const FINANCE_LINES = [
  'wages', 'upkeep', 'overhead', 'sponsor', 'grant', 'gate', 'prize', 'boardGrant', 'events', 'transfers', 'contracts', 'facilities', 'other',
] as const;
export type FinanceLine = (typeof FINANCE_LINES)[number];

/** One season's money by line: Σ money:changed deltas, negative = spent (#172). */
export type SeasonFinance = { season: number } & Record<FinanceLine, number>;

/** A season's books with nothing booked yet. */
export function emptyFinance(season: number): SeasonFinance {
  return { season, ...(Object.fromEntries(FINANCE_LINES.map((l) => [l, 0])) as Record<FinanceLine, number>) };
}

/**
 * What the season review shows (N7, #190): stamped on the SeasonRecord at the
 * rollover by the review's season hook (ui/screens/seasonReview.ts) from what
 * the other hooks left behind, so History can reopen it. Every part is optional:
 * records from before v12 have none, and a part is left out when there was
 * nothing to say.
 */
export interface SeasonReview {
  academy?: import('../data/roguelite').AcademyReview;
  /** Player-of-the-match awards to the club this season, and who took most. */
  potm?: { total: number; best?: { name: string; count: number } };
  /** The board's verdict as it stood before the new season's objectives were set. */
  board?: { met: number; missed: number; patience: number; sacked: boolean; objectives: { text: string; met: boolean }[] };
  /** The season's books: everything that came in and everything that went out. */
  money?: { in: number; out: number };
  /** The club's retirements at this rollover, at the age they went. */
  retired?: { name: string; age: number }[];
  /** Academy prospects put in the pool for the new season. */
  juniors?: number;
  /** The rivals whose strength moved most at the rollover. */
  movers?: { name: string; from: number; to: number }[];
  reputation?: { from: number; to: number };
  /**
   * The club's last finals tie: its round (25 Qualifying, 26 Semi, 27 Grand Final)
   * and whether it won (#351 E2). Left out when the club missed the finals or its
   * run was not finished when the season ended; reviews from before it have none.
   */
  finals?: { round: number; won: boolean };
}

/** One completed season. The extended fields are optional for pre-v4 entries. */
export interface SeasonRecord {
  season: number; ladderPosition: number; premiership: boolean;
  wins?: number; losses?: number; draws?: number;
  pointsFor?: number; pointsAgainst?: number;
  topScorer?: { name: string; tries: number };
  /** The season review (v12+, #190). */
  review?: SeasonReview;
  league?: import('../data/leagueCareer').LeagueHistoryFacts;
}

/** Player-of-the-match awards to the club's players this season (#190). */
export interface PotmTally {
  season: number;
  /** Legacy awards recorded before player IDs were available. */
  counts: Record<string, number>;
  byPlayer?: Record<string, { name: string; count: number }>;
}

/** A season goal set by the board (GitHub #47). `target`'s meaning depends on `kind`. */
export type ObjectiveKind = 'finals' | 'solvent' | 'beatRival' | 'build';
export interface Objective {
  id: string;
  kind: ObjectiveKind;
  text: string;
  /** finals: ladder position to reach; solvent: minimum cash; build: facility count; beatRival: unused (0). */
  target: number;
  rivalId?: string;
  /** A legitimate target above the catalogue size relied on older duplicate buildings at issue. */
  buildCapacity?: number;
  status: 'pending' | 'met' | 'missed';
}

/** A drawn event card awaiting the player's choice (GitHub #75). */
export interface PendingEvent {
  id: string; // unique instance id, e.g. 'fanDay-s1w5'
  cardId: string; // key into EVENT_CARDS (data/events.ts)
  season: number; week: number; // when it was drawn
  /** Absolute week (see systems/events.ts absWeek) at which the default choice is taken. */
  expiresAt: number;
  subjectId?: string; // squad player the card is about
  subjectName?: string; // kept so text still reads if the player leaves
  /** Rival club the subject plays for, for rival-player cards (#74). */
  rivalId?: string;
  /** Signing fee quoted when the card was drawn (rival-player cards). */
  fee?: number;
  /** Saved story details, such as rival terms, a fixture ID or a sponsor incident. */
  vars?: Record<string, string>;
}

/** A temporary effect left behind by a choice (GitHub #75). */
export interface ActiveModifier {
  id: string;
  cardId: string;
  label: string;
  trigger: import('../data/events').ModifierTrigger;
  weeksLeft: number;
  effects: import('../data/events').ImmediateEffect[];
  subjectId?: string;
  subjectName?: string;
}

/** Random events deck state (GitHub #75). */
export interface EventDeckState {
  rng: number; // private seeded stream, so events never reshuffle rngSeed
  pending: PendingEvent[];
  cooldowns: Record<string, number>; // cardId → absolute week it may be drawn again
  lastDrawn: number; // absolute week of the latest card (0 = never)
  /** cardId → the season it was last drawn (#1646); absent: not drawn since this was kept. */
  drawnSeason?: Record<string, number>;
  modifiers: ActiveModifier[];
  /** Date-bound ground closures and legacy incident markers. */
  flags: string[];
}

/**
 * One card on show in a card-week pick (#846), resolved when it was drawn so a
 * save and reload shows the same offer. `cardId` keys into data/cards.ts.
 * A recruit card carries the quoted player, salary and any required release.
 * Generated recruits get a durable ID on signing. A saved steal refers to the
 * real rival player. Staff and set-play card payloads name the hire and the play.
 */
export type OfferedCard = { fromClubId?: string; staffSource?: StaffCardSource } & (
  | { cardId: string; kind: 'player' | 'dilemma'; player: Player; salary: number; replacesId?: string; replacesName?: string }
  | { cardId: string; kind: 'staff'; name: string }
  | { cardId: string; kind: 'setPlay'; playId: import('../data/plays').PlayId }
  | { cardId: string; kind: 'trait' | 'cash' | 'decree' | 'blueprint' | 'capBoost' | 'training' | 'booster' | 'sponsor' | 'partnerDrill' | 'preparation' | 'clubExpense' }
  | { cardId: string; kind: 'recovery' });

/** The remaining cards in a pick and when they were drawn. */
export interface CardOffer {
  season: number;
  week: number;
  cards: OfferedCard[];
  /** Cards already kept from this grant, including cards played straight away. */
  keptCardIds: string[];
  kind: 'starter' | 'match' | 'decree';
  /** Source of a steal in an older saved match pick. */
  fromClubId?: string;
  /** Missing only in v37 saves written before picks could be opened individually. */
  grant?: number;
  seen?: true;
}

type CardLevel = import('../data/traits').TraitLevel;
export interface HandCard {
  cardId: string;
  level: CardLevel;
  offered: OfferedCard;
  gotSeason: number;
  gotWeek: number;
}

export type ActiveCard =
  | { cardId: string; kind: 'staff'; level: CardLevel; member: StaffMember }
  | { cardId: string; kind: 'setPlay'; level: CardLevel; playId: import('../data/plays').PlayId }
  | { cardId: string; kind: 'player' | 'dilemma' | 'trait'; level: CardLevel; playerId: string; fromClubId?: string }
  | { cardId: string; kind: 'cash'; level: CardLevel }
  | { cardId: string; kind: 'buff'; level: CardLevel; season: number; week: number; playerId?: string }
  | { cardId: string; kind: 'decree'; level: 1; season: number; week: number };

export interface CardHistoryEntry {
  expense?: import('../data/clubExpenses').ExpenseReceipt;
  cardId: string;
  season: number;
  week: number;
  action?: 'take' | 'pass' | 'expire' | 'discard' | 'play' | 'reroll';
}

/** One line of the last match's impact (#846): what a player who played did. */
export interface LastMatchRow { playerId: string; name: string; tries: number; tackles: number; lineBreaks: number }
export interface LastMatchImpact { season: number; week: number; opponentName: string; rows: LastMatchRow[] }

export interface CardStrike { week: number; reason: 'margin' | 'run'; margin?: number; absorbed?: true }

export interface MatchBooster {
  cardId: string;
  level: CardLevel;
  playerId: string;
}

export interface SponsorDeal {
  cardId: import('../data/cards').SponsorDealId;
  season: number;
  matchesLeft: number;
  window?: import('../data/rogueliteSponsors').SponsorWindow;
  wins: number;
  payout: number;
}

export interface SponsorResult {
  cardId: SponsorDeal['cardId'];
  season: number;
  week: number;
  /** Zero when a deal ended unpaid. */
  payout: number;
}

/**
 * A card-week career (#846, Labs): a pick of one card from three, owed before
 * round 1 and after each League match. Present only on a League career that
 * chose it; absent, the career plays exactly as before.
 */
export interface CardWeekState {
  sponsorDeal?: SponsorDeal;
  sponsorResult?: SponsorResult;
  /** Played cards waiting for the club's next match, including reserves. */
  matchBoosters?: MatchBooster[];
  preparation?: import('../data/roguelitePreparations').Preparation;
  /** Fatigue carried to the next week. Squad players absent from this map start at zero. */
  weeklyFatigue: Record<string, number>;
  /** Its own seeded stream: drawing cards never moves rngSeed or the events deck. */
  rng: number;
  starterLeft: number;
  /** Match picks waiting, 0..CARD_WEEK.MAX_OWED. The starter picks are first in the queue. */
  owed: number;
  offers: CardOffer[];
  grants: number;
  /** The highest grant actually shown. Waiting offers track their own acknowledgement. */
  seenGrant: number;
  hand: HandCard[];
  active: ActiveCard[];
  rerolls: { season: number; week: number; count: number };
  strikes: { season: number; count: number; lossRun: number; log: CardStrike[] };
  /** Last interval whose card effects were settled. */
  lastSettled?: { season: number; week: number };
  decree: { season: number; id: string; playerId?: string } | null;
  /** Only the substitutes who got on in the last completed, played League fixture. */
  lastLeagueBench?: { season: number; competitionId: string; fixtureId: string; playerIds: string[] };
  history: CardHistoryEntry[];
  /** Ids of the players who joined from a card. */
  cardPlayers: string[];
  /** The traits trait cards gave, by player: the pick screen marks them. */
  cardTraits: { playerId: string; trait: import('../data/traits').TraitId; level?: CardLevel }[];
  lastMatch?: LastMatchImpact;
}

/** Set once the board sacks the player; the save is kept so it can be reviewed. */
export interface SackedInfo { season: number; reason: string }

export interface GameState {
  /** The only things a new Local club inherits from Grand Final Week. */
  prologue?: {
    runId: string;
    formerClubId: 'rival-reapers';
    ending: 'sacked' | 'champion';
    /** Durable receipts. The player or building can leave later. */
    firstFacility?: string;
    firstSigning?: string;
    /** Stable identity of the first competitive meeting, including a cup tie. */
    reunion?: string;
  };
  /** Content id; absent in old saves means AU, regardless of home or build default. */
  pack?: string;
  version: typeof SAVE_VERSION;
  clubId: 'player';
  clubName: string;
  coachName?: string;
  home?: { town: string; region?: string; country?: string; lat?: number; lon?: number };
  groundName?: string;
  money: number;
  reputation: number; // 1-100, drives attendance & sponsors
  /** Absent: legacy 27-week seasons forever. 1/2: trials; 0: regular season. */
  preseason?: 0 | 1 | 2;
  week: number; // competitive round, 1..WEEKS_PER_SEASON
  season: number; // starts at 1
  squad: Player[];
  facilities: PlacedFacility[];
  /** Absent means facilities and Office tiles are all open. */
  unlocks?: { facilities: FacilityDefId[]; screens?: string[] | undefined } | undefined;
  freeAgents: Player[];
  playerPopulation: PlayerPopulation;
  league: LeagueState;
  /** Dormant, opt-in competition metadata (#570); absent keeps the legacy path. */
  competitions?: CompetitionCareerState;
  weather?: WeatherKind; // set for current round by fixtures system
  /**
   * coachCalls: the call chips during your matches (#73); on when absent.
   * liveRivals: rival-v-rival matches on the live sim (N9.2); off when absent.
   * playbackSpeed: a legacy setting used to resume a match saved before its progress record stored speed.
   * keyMoments: slow the match for line breaks, tries and the last two minutes (#366); on when absent.
   * weekSummary: the weekly summary card after each advance (#368); on when absent.
   * hintsSeen: the screens whose first-visit hint has shown (#370). Absent: no hints (a save
   * from before the three-tap onboarding); `[]`: armed by the onboarding, none seen yet.
   * textSize: the UI's text size (#371: ui/textSize.ts); absent reads as 'normal'.
   * teamLetters: each side's letter over its players on the pitch (#371); off when absent.
   * haptics: the buzz under a tap (ui/haptics.ts); on when absent.
   * (An old save's liveMatch flag is ignored: every match is live since BAK-207 Phase 4.)
   */
  settings: { muted: boolean; volume: number; tutorialDone: boolean; difficulty: Difficulty; coachCalls?: boolean; liveRivals?: boolean; playbackSpeed?: 1 | 2 | 4 | 8; keyMoments?: boolean; weekSummary?: boolean; hintsSeen?: string[]; textSize?: TextSize; teamLetters?: boolean; haptics?: boolean;
    /** SuperCOOKED §7 #1: level points bank on the player page for the coach to spend; off (unset), the training focus spends them as they are earned. */
    spendPointsMyself?: boolean };
  history: SeasonRecord[];
  careerCompletion?: CareerCompletion;
  boardPatience: number; // 0..BOARD.MAX_PATIENCE; zero = sacked (#47)
  objectives: Objective[]; // this season's board objectives (#47)
  sacked?: SackedInfo;
  eventDeck: EventDeckState; // random events (#75)
  /** Card week (#846): present only on a League career started with it. */
  cardWeek?: CardWeekState;
  roguelite?: import('../data/roguelite').RogueliteCareer;
  /** The club loop's balances (#963). */
  clubLoop: ClubLoopState;
  /** Decision mini missions (#1353), independent of the club loop's away job. */
  miniMissions: MiniMissionsState;
  /** The player's kit design (#79). Absent = the look derived from the club colours. */
  kit?: import('../art/match/kit').KitDesign;
  /**
   * The club's books by season (#172), oldest first, kept by
   * systems/economy.ts registerFinanceSystem: a season's entry opens on its first
   * money movement, and the rollover's prize money and board grant close the season
   * just played.
   */
  matchIncome: import('../systems/matchIncome').MatchIncomeRecord[];
  /** Frozen competition reward promises and their settlement evidence. */
  competitionRewards: CompetitionRewardRecord[];
  finance: SeasonFinance[];
  /** The coach's nine, bench and rotation (#69); old saves get today's auto pick. */
  lineup: Lineup;
  /** Kick-off plans from played league matches, newest first, at most three. */
  recentPlans: TeamTactics[];
  /** What the squad trains hardest (N11): one stat, or Balanced (every stat as it always trained). */
  training: { focus: TrainingFocus };
  /** What the club owes the board (N14.3). New careers do not borrow. */
  boardLoan: { owed: number };
  /** Annual salary cap. `money` is cash in the bank and is not this account. */
  capAccount: CapAccount;
  /** The club's hires (N14.5): at most one of each role, none at the start. */
  staff: StaffMember[];
  /** The set plays bought (#326, systems/playbook.ts): kept when the attack coach who opened them leaves. */
  playbook: { owned: import('../data/plays').PlayId[] };
  /** Player-of-the-match awards this season (#190), kept by the full-time card; absent until the first. */
  potmTally?: PotmTally;
  rngSeed: number; // advanced state of the seeded RNG
}

// ── Store (module-singleton around one GameState) ──────────────────────────

// The GameState itself lives in stateStore.ts; this module is its only writer.
export { getState, hasCareer };
let installation = 0;
/** In-memory installation identity; async work never crosses a career replacement. */
export const stateInstallation = (): number => installation;

/**
 * Shallow-merge `patch` into state and emit 'state:changed'. Nested objects
 * (league, settings) are replaced wholesale by callers, NOT deep-merged.
 */
export function setState(patch: Partial<GameState>): void {
  const current = getState();
  if (awaitingCampReplay(current)) return;
  if ('pack' in patch) selectPack(patch.pack);
  const next = { ...current, ...patch };
  putState(next);
  bus.emit('state:changed', next);
}

/** Replace the whole state (used by save.ts / tests). Emits 'state:changed'. */
export function loadState(next: GameState): void {
  const state = peekState();
  const startingSeason = state?.competitions?.leagueCareer?.phase === 'next-season-choice'
    && next.season === state.season + 1 && next.competitions?.leagueCareer?.phase === 'active'
    && next.competitions.leagueCareer.close?.id === state.competitions.leagueCareer.close?.id;
  installation++;
  selectPack(next.pack);
  putState(next);
  bus.emit('state:changed', next);
  if (startingSeason && peekState() === next && !next.cardWeek && next.clubLoop.sponsors.signed.some(id => next.clubLoop.sponsors.renewed[id] !== next.season))
    bus.emit('ui:notify', { text: 'Sponsor deals are up for renewal.', kind: 'info' });
}

export interface NewGameOptions {
  difficulty?: Difficulty | undefined;
  coachName?: string | undefined;
  openAll?: boolean | undefined;
  /** Card week (#846, Labs). Only a League career reads it (leagueCareerSetup.ts). */
  cardWeek?: boolean | undefined;
  roguelite?: boolean | undefined;
  startingClub?: import('../data/roguelite').StartingClubId | undefined;
  mickPreset?: import('../data/mickDerby').MickPreset | undefined;
  /** Historical save fixtures can retain the original home metadata. */
  home?: GameState['home'];
  groundName?: string | undefined;
}

/**
 * Deterministically create a brand-new game. Squad = 20 players shaped like a
 * rival's at the league mean (#140: one star, one first-grader and one depth
 * player per position, a spare depth player), 12 free agents around the
 * league (N12), empty facilities/league. Persists via loadState and returns
 * the new state.
 */
export function createNewGame(
  clubName: string,
  seed: number = Date.now() >>> 0,
  options: NewGameOptions & { pack?: 'au' | 'uk' } = {},
): GameState {
  selectPack(options.pack ?? 'au');
  const state = buildNewGameState(clubName, seed, options);
  loadState(state);
  return state;
}

/** Build from the caller's prepared, selected regional content without installing a career. */
export function buildNewGameState(
  clubName: string,
  seed: number = Date.now() >>> 0,
  options: NewGameOptions = {},
): GameState {
  const pack = activePack().id;
  const difficulty = options.difficulty ?? DEFAULT_DIFFICULTY;
  const rng = makeRng(seed);

  // The 20 starting players (#140): LEAGUE.START_STARS stars for a hero, a
  // first-grader per position around LEAGUE.START_FIRST_GRADE (plus the
  // difficulty's startRating), a depth player per position START_DEPTH_GAP
  // below, and depth spares to fill the squad. So the best nine lands a couple of
  // points above the rival mean. Shuffled through rng so the order is
  // deterministic per seed but not sorted by quality.
  const firstGrade = LEAGUE.START_FIRST_GRADE + difficultyMultipliers(difficulty).startRating;
  const depth = firstGrade - LEAGUE.START_DEPTH_GAP;
  const plan: { target?: number; position?: Position }[] = [
    ...Array.from({ length: LEAGUE.START_STARS }, () => ({})),
    ...POSITIONS.map((position) => ({ target: firstGrade, position })),
    ...POSITIONS.map((position) => ({ target: depth, position })),
  ];
  while (plan.length < 20) plan.push({ target: depth });
  const generated: Player[] = rng.shuffle(plan.slice(0, 20)).map((slot) => ({
    ...(slot.target === undefined
      ? generatePlayer(rng, { quality: 'star' })
      : generatePlayerAround(rng, slot.target, slot.position ? { position: slot.position } : {})),
    career: { games: 0, tries: 0, tackles: 0, lineBreaks: 0 },
    joinedSeason: 1,
  }));
  const capAccount = freshCapAccount(SINGLE_LEAGUE_TIER);
  const squad = admitOpeningSquad(generated.map(p => installPlayerHistory(p, 'player', { season: 1, week: 1 })), tierCap(SINGLE_LEAGUE_TIER), 1);
  if (!squad) throw new Error('Opening squad does not fit the salary cap');

  // The opening pool sits around the league (N12): a new club has nothing built
  // and the baseline reputation, so freeagency.poolTarget is MEAN − POOL_BELOW.
  const freeAgents: Player[] = Array.from({ length: 12 }, () => ({
    ...generateFreeAgent(rng, LEAGUE.MEAN - LEAGUE.POOL_BELOW),
    career: { games: 0, tries: 0, tackles: 0, lineBreaks: 0 },
    joinedSeason: 1,
  }));

  for (let i = 0; i < freeAgents.length; i++) freeAgents[i] = installPlayerHistory(freeAgents[i]!, 'unsigned', { season: 1, week: 1 });

  const league: LeagueState = { clubs: [], fixtures: [], ladder: [] };

  const result: GameState = {
    version: SAVE_VERSION,
    pack,
    clubId: 'player',
    clubName,
    ...(options.coachName?.trim() ? { coachName: options.coachName } : {}),
    ...(options.home ? { home: { ...options.home } } : {}),
    ...(options.groundName ? { groundName: options.groundName } : {}),
    money: FINANCE_STARTING_CASH[difficulty],
    reputation: 30,
    week: 1,
    preseason: 1,
    season: 1,
    squad,
    facilities: [],
    ...(options.openAll ? {} : { unlocks: { facilities: [...STARTING_FACILITIES], screens: [] } }),
    freeAgents,
    playerPopulation: initialPlayerPopulation({ season: 1, squad, freeAgents, league }),
    league,
    settings: { muted: false, volume: 0.8, tutorialDone: false, difficulty },
    history: [],
    boardPatience: BOARD.START_PATIENCE,
    objectives: [],
    eventDeck: newEventDeck(seed),
    matchIncome: [],
    competitionRewards: [],
    finance: [emptyFinance(1)],
    // The opening side: today's best nine by slot and the next four (#69). No dice: the squad is unchanged.
    lineup: autoPick(squad),
    recentPlans: [],
    training: { focus: 'balanced' },
    boardLoan: { owed: 0 },
    capAccount,
    staff: [],
    playbook: { owned: [] },
    clubLoop: openClubLoop(1),
    miniMissions: openMiniMissions(1),
    rngSeed: rng.state(),
  };

  return result;
}

/** An empty events deck. Its stream is derived from the game seed without
 *  drawing from the main RNG, so adding it changed no existing squad or league. */
export function newEventDeck(seed: number): EventDeckState {
  return { rng: (seed ^ 0x9e3779b9) >>> 0, pending: [], cooldowns: {}, lastDrawn: 0, modifiers: [], flags: [] };
}

/** A new card week's state (#846): three picks owed and nothing drawn yet. Its
 *  stream is derived from the game seed like the events deck's, with its own
 *  constant, so it never shares a roll with the deck or the main RNG. */
export function newCardWeek(seed: number): CardWeekState {
  return {
    rng: (seed ^ 0x85ebca6b) >>> 0, starterLeft: CARD_WEEK.STARTER_PICKS, owed: 0,
    offers: [], grants: CARD_WEEK.STARTER_PICKS, seenGrant: 0, hand: [], active: [],
    rerolls: { season: 1, week: 1, count: 0 }, strikes: { season: 1, count: 0, lossRun: 0, log: [] },
    decree: null, history: [], cardPlayers: [], cardTraits: [], weeklyFatigue: {},
  };
}

/**
 * Bump season/week counters for a new season. Actual per-system rollover
 * (ageing, contracts, fixtures) is driven by the season:ended hook registry in
 * time.ts (BAK-176), not here. This only advances counters and persists.
 */
export function resetForNewSeason(): void {
  const current = getState();
  const season = current.season + 1;
  setState({ season, miniMissions: openMiniMissions(season), week: 1,
    ...(current.preseason === undefined ? {} : { preseason: 1 as const }) });
}

/** Match choices exposed by Settings; keep other preferences and the existing immediate-save caller. */
export function setMatchSettings(patch: Partial<Pick<GameState['settings'], 'coachCalls' | 'liveRivals'>>): void {
  setState({ settings: { ...getState().settings, ...patch } });
}
