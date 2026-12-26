// src/core/state.ts — the single serialisable GameState, its §4 types, and the
// module-singleton store. See ARCHITECTURE §4 and BAK-172. No Phaser, no class
// instances in state (must JSON round-trip).

import { awaitingCampReplay } from '../systems/parkedLeagueFixture';
import type { PlayerCareerHistory, PlayerPopulation } from '../data/playerCareer';
import { initialPlayerPopulation, installPlayerHistory } from '../systems/playerCareer';
import type { TeamTactics } from '../match/club/plans';
import type { CompetitionCareerState } from '../data/competition';
import type { CompetitionRewardRecord } from '../data/competitionRewards';
import type { ClassicRecord } from '../data/classic';
import type { CareerCompletion } from '../systems/careerScore';
import { bus } from './events';
import { getState, hasCareer, peekState, putState } from './stateStore';
import type { MiniMissionsState } from '../data/miniMissions';
import type { MissionId, MissionOfferReason } from '../data/missions';
import type { GearId, GearSource } from '../data/gear';
import type { SupporterMilestoneId } from '../data/supporters';
import type { OutreachDayId } from '../data/outreach';
import { SPONSOR_QUEST_IDS, type SponsorId, type SponsorQuestId } from '../data/sponsors';
import { activePack } from '../content';
import { makeRng } from '../utils/rng';
import { emptyTally, generateFreeAgent, generatePlayer, generatePlayerAround, POSITIONS, type PositionGroup } from '../data/player';
import { STARTING_FACILITIES, type ClubCurrency, type FacilityDefId } from '../data/facility';
import { BOARD, LEAGUE, DEFAULT_DIFFICULTY, difficultyMultipliers, type Difficulty } from '../config';
import { FINANCE_STARTING_CASH } from '../data/financeRules';
import { admitOpeningSquad, freshCapAccount, SINGLE_LEAGUE_TIER, tierCap, type CapAccount, type SignedDeal } from '../systems/cap';
import { autoPick } from '../systems/lineup';

/** The UI's text size (#371): Normal, Large (115%) and Larger (130%); see ui/textSize.ts. */
export type TextSize = 'normal' | 'large' | 'larger';

// ── §4 domain types (canonical definitions live here) ──────────────────────

export type Position = 'PG' | 'SG' | 'SF' | 'PF' | 'C';

/** Traits are levelled special skills (BAK-208 §3); the catalogue lives in data/traits.ts. */
export type { TraitId, TraitInstance, TraitLevel } from '../data/traits';
/** @deprecated alias kept for older call sites: a trait's id. */
export type Trait = import('../data/traits').TraitId;

export interface PlayerStats {
  speed: number; strength: number; stamina: number;
  handling: number; shooting: number; hoopsIQ: number; // 1-100
}

/** Event-derived individual tallies (GitHub #46). */
export interface StatTally { games: number; points: number; rebounds: number; assists: number; steals: number; blocks: number; threes: number }

/**
 * What a season page needs that a `StatTally` lacks (#111): his games counted here, how many of them
 * off the bench, seconds on the floor, then shots, threes and free throws, each made and taken. A
 * list, not an object: nearly 300 players carry one in every save.
 */
export type FloorTally = [games: number, bench: number, seconds: number, shotsMade: number, shotsTaken: number, threesMade: number, threesTaken: number, freeMade: number, freeTaken: number];
/** What a man's season is measured from for most improved: last season, or his first games of this one. */
export type SeasonBase = [season: number, games: number, points: number];
/** One season's record. `floor` and `base` are absent on seasons played before they were kept. */
export interface SeasonStats extends StatTally { season: number; floor?: FloorTally; base?: SeasonBase }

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
  /** In socks, cm. Fixed when he is made, unless `growth` says there is more to come. */
  heightCm: number;
  /** Takes one of a club's import spots (data/imports.ts). */
  import?: true;
  /** A junior until he is 21 (systems/growth.ts): his height on arrival, the height he stops at, and the season he next grows, if he does. */
  growth?: { fromCm: number; finalCm: number; nextSeason?: number };
  learnedCentre?: import('../data/miniMissions').LearnedCentre;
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
  /** The week he last played most of a match (systems/legs.ts). Absent: fresh. */
  bigGame?: { season: number; week: number };
  /** He went to the Concrete Classic and the club has not played since (systems/legs.ts). */
  classicLegs?: true;
  /** His share, %, of his last league matches he was available for, newest last (systems/promises.ts). */
  recentMinutes?: number[];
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
  /** The All-Star contests he has won (systems/allStar.ts), oldest first. Absent: none. */
  allStarWins?: import('../data/allStar').AllStarWin[];
  seasonStats?: SeasonStats; // current season only; stale when season differs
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
  /** How many times the Bright White Shoes have paid in `season`. A count from an earlier season reads as none. */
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

/** An empty kit bag: nothing owned, nothing worn and the Bright White Shoes unpaid this season. */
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

/** Basketball saves start at 1 (24 December 2026). A change to the saved shape bumps this and adds a step to MIGRATIONS in save.ts. */
export const SAVE_VERSION = 1;

/** The hires the facilities don't cover (N14.5). */
export type StaffRole = 'assistantCoach' | 'analyst' | 'welfare';
export type StaffCardSource = StaffRole;
export interface StaffMember {
  role: StaffRole;
  name: string;
  wage: number;
  hiredSeason: number;
}

/** A squad training focus (N11): one stat trained harder, the rest a little less, or Balanced. */
export type TrainingFocus = keyof PlayerStats | 'balanced';

/**
 * The coach's team selection (systems/lineup.ts): five starters by position (LINEUP_SLOTS
 * order; null = nobody picked), the bench (up to BENCH.size squad ids, in order) and how much
 * it plays. Matchday resolves it against the squad on the day: an injured starter is covered
 * for the match, a man who has left the club is replaced.
 */
export interface Lineup {
  starters: (string | null)[];
  bench: string[];
  rotation: import('../match/club/plans').Rotation;
  /** What the side runs: Balanced and Man unless the coach picks. */
  tactics: TeamTactics;
  /** The set plays in his book, up to three. Absent = the ones a club starts with. */
  plays?: import('../match/club/plans').PlayId[];
  /** The captain the coach picked (a player id); null, or a man not starting, = the default (club/sheets.ts). */
  captain: string | null;
  /** Each starter's minutes, s of match clock, in LINEUP_SLOTS order; his backup plays the rest. Absent = the rotation preset. */
  minutes?: number[];
  /** Who the coach has covering each position (bench ids, LINEUP_SLOTS order); null or absent = the best fit on the bench. */
  backups?: (string | null)[];
  /** Who guards whom, by position, and whom two men take, for one match only (`match`, systems/lineup.ts matchKey). Absent = every man his own. */
  matchUps?: import('../match/club/plans').MatchUps & { match: string };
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
  topScorer?: { name: string; points: number };
  /** The season review (v12+, #190). */
  review?: SeasonReview;
  league?: import('../data/leagueCareer').LeagueHistoryFacts;
  /** Awards night (#111): the winners in the club's league and the numbers they won with. Absent on seasons from before it. */
  awards?: import('../systems/awards').SeasonAwards;
}

/** Our record against each club we have played, over every season, and the one that hurts most (#90). */
export interface ClubRivalry {
  /** Club id → [we won, they won]. */
  score: Record<string, [number, number]>;
  /** The main rival and the loss that made it one; `final` names the finals round it was in. */
  main?: { clubId: string; season: number; ours: number; theirs: number; final?: string };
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

/** Set once the board sacks the player; the save is kept so it can be reviewed. */
export interface SackedInfo { season: number; reason: string }

export interface GameState {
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
  /**
   * liveRivals: rival-v-rival matches on the live sim (N9.2); on unless false.
   * playbackSpeed: a legacy setting used to resume a match saved before its progress record stored speed.
   * watch: how a club match is watched, as last chosen on its panel; highlights when absent (#100).
   * weekSummary: the weekly summary card after each advance (#368); on when absent.
   * hintsSeen: the screens whose first-visit hint has shown (#370). Absent: no hints (a save
   * from before the three-tap onboarding); `[]`: armed by the onboarding, none seen yet.
   * textSize: the UI's text size (#371: ui/textSize.ts); absent reads as 'normal'.
   * haptics: the buzz under a tap (ui/haptics.ts); on when absent.
   * (An old save's liveMatch flag is ignored: every match is live since BAK-207 Phase 4.)
   */
  settings: { muted: boolean; volume: number; tutorialDone: boolean; difficulty: Difficulty; liveRivals?: boolean; playbackSpeed?: 1 | 2 | 4 | 8; watch?: 'full' | 'highlights' | 'result'; weekSummary?: boolean; hintsSeen?: string[]; textSize?: TextSize; haptics?: boolean;
    /** SuperCOOKED §7 #1: level points bank on the player page for the coach to spend; off (unset), the training focus spends them as they are earned. */
    spendPointsMyself?: boolean };
  history: SeasonRecord[];
  careerCompletion?: CareerCompletion;
  boardPatience: number; // 0..BOARD.MAX_PATIENCE; zero = sacked (#47)
  objectives: Objective[]; // this season's board objectives (#47)
  sacked?: SackedInfo;
  eventDeck: EventDeckState;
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
  /** The coach's five, bench and rotation (#69). */
  lineup: Lineup;
  /** What the squad trains hardest (N11): one stat, or Balanced (every stat as it always trained). */
  training: { focus: TrainingFocus };
  /** What the club owes the board (N14.3). New careers do not borrow. */
  boardLoan: { owed: number };
  /** Annual salary cap. `money` is cash in the bank and is not this account. */
  capAccount: CapAccount;
  /** The club's hires (N14.5): at most one of each role, none at the start. */
  staff: StaffMember[];
  /** Player-of-the-match awards this season (#190), kept by the full-time card; absent until the first. */
  potmTally?: PotmTally;
  /** The score between us and each club, and the main rival (#90, systems/rivalry.ts); absent until our first league result. */
  rivalry?: ClubRivalry;
  /** The coach's answer to each season's Concrete Classic, oldest first (data/classic.ts); absent until the first. */
  classics?: ClassicRecord[];
  /** Our men at the latest All-Star weekend (systems/allStar.ts); absent until the first. */
  allStar?: import('../data/allStar').AllStarWeekend;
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
  putState(next);
  bus.emit('state:changed', next);
  if (startingSeason && peekState() === next && next.clubLoop.sponsors.signed.some(id => next.clubLoop.sponsors.renewed[id] !== next.season))
    bus.emit('ui:notify', { text: 'Sponsor deals are up for renewal.', kind: 'info' });
}

export interface NewGameOptions {
  difficulty?: Difficulty | undefined;
  coachName?: string | undefined;
  openAll?: boolean | undefined;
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
  options: NewGameOptions = {},
): GameState {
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

  // The starting ten: a hero, a first-grader per position around START_FIRST_GRADE (plus the
  // difficulty's startRating) and a depth player per position START_DEPTH_GAP below. The hero is
  // an eleventh. Shuffled through rng, so the order says nothing about quality.
  const firstGrade = LEAGUE.START_FIRST_GRADE + difficultyMultipliers(difficulty).startRating;
  const depth = firstGrade - LEAGUE.START_DEPTH_GAP;
  const plan: { target?: number; position?: Position }[] = [
    ...Array.from({ length: LEAGUE.START_STARS }, () => ({})),
    ...POSITIONS.map((position) => ({ target: firstGrade, position })),
    ...POSITIONS.map((position) => ({ target: depth, position })),
  ];
  const generated: Player[] = rng.shuffle(plan).map((slot) => ({
    ...(slot.target === undefined
      ? generatePlayer(rng, { quality: 'star' })
      : generatePlayerAround(rng, slot.target, slot.position ? { position: slot.position } : {})),
    career: emptyTally(),
    joinedSeason: 1,
  }));
  const capAccount = freshCapAccount(SINGLE_LEAGUE_TIER);
  const squad = admitOpeningSquad(generated.map(p => installPlayerHistory(p, 'player', { season: 1, week: 1 })), tierCap(SINGLE_LEAGUE_TIER), 1);
  if (!squad) throw new Error('Opening squad does not fit the salary cap');

  // The opening pool sits around the league (N12): a new club has nothing built
  // and the baseline reputation, so freeagency.poolTarget is MEAN − POOL_BELOW.
  const freeAgents: Player[] = Array.from({ length: 12 }, () => ({
    ...generateFreeAgent(rng, LEAGUE.MEAN - LEAGUE.POOL_BELOW),
    career: emptyTally(),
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
    // The opening side: today's best five by slot and the next five (#69). No dice: the squad is unchanged.
    lineup: autoPick(squad),
    training: { focus: 'balanced' },
    boardLoan: { owed: 0 },
    capAccount,
    staff: [],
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
export function setMatchSettings(patch: Partial<Pick<GameState['settings'], 'liveRivals'>>): void {
  setState({ settings: { ...getState().settings, ...patch } });
}
