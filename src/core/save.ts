import { awaitingCampReplay, CHALLENGE_REPLAY_PROBLEM, inconsistentChallengeReplay, parkedLeagueFixture } from '../systems/parkedLeagueFixture';
import { leagueCareerStateProblem } from '../systems/leagueEntryValidation';
import { repairClosedSeasonTrip } from '../systems/leagueTripRepair';
import { migrateObservedProtection } from '../systems/cap';
import { initialPlayerPopulation, installPlayerHistory } from '../systems/playerCareer';
import { createOpenCupOffer } from '../systems/openCupEntry';
import { prepareOpenCup } from '../systems/openCupCareer';
import { prepareDivisionFinals } from '../systems/divisionCareer';
import { hasExecutableCupRewards, reconcileMatchEffects, reconcileMatchIncome } from '../systems/matchIncome';
import { currentRound } from './season';
import { careerNamespace } from './storage/local';
import { DEV_TEST_PREFIX } from './storageKeys';
import { currentCalendarFixtures, fixtureBridge, hasStructuralCalendar, recoverUnfinishableCompetitions, sameFixtureIdentity, structuralPolicyProblem } from '../systems/competitionCalendar';
// src/core/save.ts — persistence, migration, slots + title flow
// (BAK-174, WU-4; migration/export/import/slots: GitHub #34; storage seam: #360).
//
// Serialises the whole GameState (plain JSON per ARCHITECTURE §1.2) to one of
// three save slots, loads & migrates & validates on boot, falls back to
// null when absent, and degrades gracefully on corrupt saves or storage errors.
// Also provides the autosave subscriber (on 'week:advanced') and a minimal DOM
// title flow.
//
// No Phaser. Pure TS + optional DOM. Storage is reached only through the save
// store (src/core/storage/, docs/specs/commercial-saves.md): LocalSaveStore over
// localStorage, or over a Map-backed fake a Node-env unit test injects. Every key
// comes from src/core/storageKeys.ts, frozen whatever the game is called.

import { fillCardOffers, identifyCardOffers } from '../systems/cardWeek';
import { BOOSTER_CARD_SAVE_VERSION, CARD_PASS, CARD_WEEK, SPONSOR_CARD_SAVE_VERSION, TRAINING_CARD_SAVE_VERSION, cardDefById } from '../data/cards';
import type { ActiveCard, CardHistoryEntry, CardOffer, CardWeekState, Fixture, GameState } from './state';
import { reconcileRogueliteProfile } from './rogueliteProfile';
import { divisionForClub } from '../data/competitionDivisions';
import { LEGACY_CHALLENGE_RULE_VERSION } from '../data/individualChallengeRules';
import { isCountedAcademyFixture } from '../data/roguelite';
import { milestonesPassed } from '../data/supporters';
import { savedSupporterCount } from '../systems/supporters';
import { backfillCareerCompletion } from '../systems/careerScore';
import { ACADEMY_CLUB_SAVE_VERSION, BOOT_DEAL_SAVE_VERSION, CAREER_SCORE_SAVE_VERSION, CLUB_LOOP_SAVE_VERSION, ECONOMY_SINKS_SAVE_VERSION, COMPETITION_CAP_REWARD_SAVE_VERSION, FIXED_GROUNDS_SAVE_VERSION, GEAR_SAVE_VERSION, HEAD_TO_HEAD_CHALLENGE_SAVE_VERSION, LEAGUE_TITLE_PRIZE_SAVE_VERSION, MICK_DERBY_SAVE_VERSION, MINI_MISSIONS_SAVE_VERSION, MISSIONS_SAVE_VERSION, ROGUELITE_OPENING_SAVE_VERSION, SPONSORS_SAVE_VERSION, SUPPORTERS_SAVE_VERSION } from './saveVersions';
import { hasBootDealFields, hasCompetitionCapRewardFields, hasEconomySinkFields, hasGearFields, hasLeagueTitlePrizeFields, hasMissionFields, hasSponsorFields, hasSupporterFields, hasV33Fields, isCardWeek, isCardWeekV36, LEGACY_CARD_OFFER_SIZE, validDeckForWrite, validateInput, validateCurrent, WEEKLY_IMPORT_NOTICE, type SaveRepair } from './saveValidation';
import { emptyFinance, getState, openClubLoop, openGear, openMiniMissions, openMissions, openOutreach, openSponsors, openSupporters, SAVE_VERSION, setState, stateInstallation } from './state';
import { fromLegacy, isTraitId, traitLevel, type TraitInstance } from '../data/traits';
import { withRivalSquads } from '../systems/rivals';
import { autoPick } from '../systems/lineup';
import { DEFAULT_TACTICS } from '../match/league/presets';
import { bus } from './events';
import { registerTickHook, TICK_ORDER, unregisterTickHook, weekHeld, activePaidCupCheckpoint, leagueIntervalSaveHeld, failedIntervalProblem, failedIntervalCheckpoint, type IntervalCheckpoint } from './time';
import { clearLiveMatch, isLiveMatchRecord, savedCardsBelong, parseLiveMatch, LIVE_MATCH_EXPORT_FIELD, peelLiveMatchExport, readLiveMatch, writeLiveMatch } from '../systems/liveMatchRecord';
import { CLASSIC_RETIRED_TEXT, isClassicSave } from './classicSave';
import { CORRUPT_SAVE_KEY, LEGACY_SAVE_KEY, coachMilestonesKey, liveMatchKey, retiredNoticeKey, retiredSaveKey, saveMetaKey, slotKey } from './storageKeys';
import { BRAND } from '../brand';
import { cleanName } from '../data/names';
import { RENAME_UNSAVED_TEXT, keepGrandfathered } from '../commercial/demo';
import { allPlayers, renameClubsPatch, renamePlayersPatch, validClubColors, type ClubEdit } from '../systems/rename';
import { browserStorage, inCareerNamespace, LocalSaveStore, SaveWriteConflictError, type StorageLike } from './storage/local';
import { checksumOf, nextMeta, parseMeta } from './storage/meta';
import { placeSavedGrounds } from './groundsMigration';
import { deliverFile } from './storage/native';
import { confirmNativeClassicArchive, nativeCheckpointRequired } from './storage/nativeCheckpoint';
import { canWriteSlot, releaseAllSlotWriterLeases, withSlotWriter } from './storage/writerSession';
import type { SaveMeta, SlotListing } from './storage/types';
import { noteSaveFailure, writeFailureCode } from './saveFailures';

export { slotKey } from './storageKeys';
export type { StorageLike } from './storage/local';

/** Legacy single-save key (pre-slots). Kept until its data is safely in slot 1. */
export const SAVE_KEY = LEGACY_SAVE_KEY;
export const CORRUPT_KEY = CORRUPT_SAVE_KEY;
export const SLOT_COUNT = 3;

// ── Storage ─────────────────────────────────────────────────────────────────
//
// Tests inject a fake StorageLike via __setStorage; production resolves the real
// `localStorage` when present (guarded for privacy mode / SSR / Node where it is
// undefined). Either way save.ts talks to it through one LocalSaveStore.

let injectedStorage: StorageLike | null = null;
let activeStore: LocalSaveStore | null = null;
const replacedCareers = new Map<string | null, Map<number, number>>();
// Boundary approvals are scoped to the actual namespaced store and exact bytes.
// Autosave never validates nested input during a tick. An externally changed
// occupied slot must be reopened through load/import before it can be written.
type SlotApproval = { raw: string; preserve: boolean; classic: boolean };
let approvedOriginals = new WeakMap<LocalSaveStore, Map<number, SlotApproval | null>>();
// An absent entry allows the first save in an empty slot. A local deletion
// records null so a late lifecycle save cannot bring the deleted career back.
function setApproval(store: LocalSaveStore, slot: number, approval: SlotApproval | null): void {
  let slots = approvedOriginals.get(store);
  if (!slots) approvedOriginals.set(store, slots = new Map());
  slots.set(slot, approval);
}

/** Test hook: inject a fake storage (pass null to clear and fall back to real). */
export function __setStorage(s: StorageLike | null): void {
  injectedStorage = s;
  approvedOriginals = new WeakMap();
  pendingLeagueSave = undefined;
  replacedCareers.clear();
}

/**
 * The store over the active storage: injected fake first, else the real
 * `localStorage` if the environment provides it, else null (in-memory-only, no
 * persistence). One store per storage, so its queued meta and device id persist.
 */
function getStore(): LocalSaveStore | null {
  // A playtest career (#519) reads and writes only under its own prefix.
  const storage = inCareerNamespace(injectedStorage ?? browserStorage());
  if (!storage) return null;
  if (activeStore?.storage !== storage) activeStore = new LocalSaveStore(storage, SLOT_COUNT);
  return activeStore;
}

// ── Migration ────────────────────────────────────────────────────────────────
//
// v24 exception (Leon, 10 Nov 2026): new careers only. v28 (Leon, 15 Nov 2026)
// is the finance boundary: saves at LAST_PRE_FINANCE_VERSION and earlier are
// rejected before any of these historical steps can run. There is no converter
// for old cash, wages or contracts. A later SAVE_VERSION bump migrates v28
// careers with a normal step; it does not refuse them.
//
// HOW TO ADD A STATE CHANGE (e.g. new GameState fields):
//   1. Bump SAVE_VERSION in state.ts (N → N+1) and update GameState + createNewGame.
//   2. Append ONE step to MIGRATIONS below: `{ from: N, to: N+1, run }` where `run`
//      takes the old-shape object and returns a NEW object with the new fields
//      filled with defaults (never mutate the input; never delete user data).
//   3. Add a test: a vN save loads through migrateState with the defaults filled.
// Steps are applied in order from the save's version up to SAVE_VERSION, so a
// v1 save passes through every step. Each step must be pure and only know about
// its own version pair. Saves newer than SAVE_VERSION are refused, not touched.

/** Saves at this version or earlier are pre-finance. The cutoff does not move when SAVE_VERSION does. */
export const LAST_PRE_FINANCE_VERSION = 27;

type RawState = Record<string, unknown>;

interface MigrationStep {
  from: number;
  to: number;
  run(old: RawState): RawState;
}

type CardWeekV36 = Pick<CardWeekState, 'rng' | 'owed' | 'history' | 'cardPlayers' | 'cardTraits' | 'lastMatch'>
  & { offer: Omit<CardOffer, 'kind' | 'grant' | 'seen' | 'keptCardIds'> | null };

function migrateCardWeek(old: RawState): RawState {
  if (old.cardWeek === undefined) return old;
  if (!isCardWeekV36(old.cardWeek)) throw new Error('Invalid v36 card week.');
  const legacy = old.cardWeek as CardWeekV36;
  const state = old as unknown as GameState;
  const { offer, ...kept } = legacy;
  const history = legacy.history.map((h): CardHistoryEntry => ({ ...h, action: h.cardId === CARD_PASS ? 'pass' : 'take' }));
  // Preserve a resolved pick even if the old counter did not count it.
  const waiting = Math.max(legacy.owed, offer ? 1 : 0);
  const starterLeft = Math.min(waiting, Math.max(0, CARD_WEEK.STARTER_PICKS - history.length));
  // v36 records the staff card ID and date, but no identity for the person
  // hired. A paid hire can fill the same role later in the same season.
  const cardTraits = legacy.cardTraits.map((entry) => {
    const player = state.squad.find((p) => p.id === entry.playerId);
    const level = player && traitLevel(player.traits, entry.trait);
    return level ? { ...entry, level } : entry;
  });
  const grants = history.length + waiting;
  return { ...old, cardWeek: fillCardOffers({ ...state, cardWeek: {
    ...kept, starterLeft, owed: waiting - starterLeft, weeklyFatigue: {},
    offers: offer ? [{ ...offer, kind: starterLeft > 0 ? 'starter' : 'match', keptCardIds: [] }] : [],
    grants, seenGrant: 0, history, cardTraits, hand: [], active: [], decree: null,
    rerolls: { season: state.season, week: state.week, count: 0 },
    strikes: { season: state.season, count: 0, lossRun: 0, log: [] },
  } }, LEGACY_CARD_OFFER_SIZE).cardWeek };
}

function migrateCardLevels(old: RawState): RawState {
  if (!isCardWeek(old.cardWeek, 37)) return old;
  const state = old as unknown as GameState;
  const cw = state.cardWeek!;
  const levels = new Map<string, ActiveCard>();
  const played = cw.history.filter(h => h.action === 'play');
  let recruit = Math.max(0, cw.cardPlayers.length - played.filter(entry => {
    const kind = cardDefById(entry.cardId)?.kind;
    return kind === 'player' || kind === 'dilemma';
  }).length);
  const plays = played.filter(h => h.cardId === 'setPlay');
  // v37 recorded recruits in application order, but recorded no set-play identity.
  // Attribute a play only when its history accounts for every owned play.
  for (const entry of played) {
    const def = cardDefById(entry.cardId);
    let card: ActiveCard | undefined;
    if (def?.kind === 'player' || def?.kind === 'dilemma') {
      const playerId = cw.cardPlayers[recruit++];
      if (playerId && state.squad.some(p => p.id === playerId)) {
        card = { kind: def.kind, cardId: def.id, playerId, level: 1 };
      }
    }
    if (def?.kind === 'cash') card = { kind: 'cash', cardId: def.id, level: 1 };
    if (card) levels.set(card.cardId, card);
  }
  if (plays.length && plays.length === state.playbook.owned.length) {
    levels.set('setPlay', { kind: 'setPlay', cardId: 'setPlay', playId: state.playbook.owned[plays.length - 1]!, level: 1 });
  }
  for (const entry of cw.cardTraits) {
    const player = state.squad.find(p => p.id === entry.playerId);
    const card = cardDefById(entry.trait);
    const level = player && traitLevel(player.traits, entry.trait);
    if (card?.kind === 'trait' && level) levels.set(card.id, { kind: 'trait', cardId: card.id, playerId: entry.playerId, level });
  }
  const added = [...levels.values()].filter(c => !cw.active.some(saved => saved.cardId === c.cardId));
  // An older save can resume a parked match from this squad and playbook.
  return { ...old, cardWeek: { ...cw, active: [...cw.active, ...added] } };
}

function migrateCardHires(old: RawState): RawState {
  if (!Array.isArray(old.staff) || !old.cardWeek || typeof old.cardWeek !== 'object') return old;
  const state = old as unknown as GameState;
  const cw = state.cardWeek!;
  if (!Array.isArray(cw.cardPlayers) || !isCardWeek({ ...cw, cardPlayers: [...new Set(cw.cardPlayers)] }, 38)) return old;
  const staff = [...state.staff];
  const active = cw.active.map((card): ActiveCard => {
    if (card.kind !== 'staff') return card;
    const { member } = card;
    const wage = Math.round(member.wage * CARD_WEEK.STAFF_WAGE_FACTOR[card.level]);
    // Level I waived the fee only. For higher levels the saved discount
    // distinguishes the card hire from a full-wage paid replacement.
    const matches = staff.flatMap((m, index) => m.role === member.role && m.speciality === member.speciality
      && m.name === member.name && m.hiredSeason === member.hiredSeason
      && (card.level === 1 || (wage < member.wage && m.wage === wage)) ? [index] : []);
    if (matches.length !== 1) return card;
    const index = matches[0]!;
    const cardHireId = `legacy-card-hire:${card.cardId}`;
    staff[index] = { ...staff[index]!, cardHireId };
    return { ...card, member: { ...member, cardHireId } };
  });
  return { ...old, staff, cardWeek: { ...cw, active } };
}

function migrateCardPicks(old: RawState): RawState {
  if (old.cardWeek === undefined) return old;
  const cw = old.cardWeek as CardWeekState;
  if (!Array.isArray(cw?.offers) || cw.offers.some(o => !Array.isArray(o?.cards) || o.cards.length > LEGACY_CARD_OFFER_SIZE)) {
    throw new Error('Invalid saved card offers.');
  }
  // Older picks were spent in one action, so no waiting pick has used a keep.
  return { ...old, cardWeek: { ...cw, offers: cw.offers.map(offer => ({ ...offer, keptCardIds: [] })) } };
}

export const MIGRATIONS: readonly MigrationStep[] = [
  // v1 → v2: storage moved to save slots; the state shape itself is unchanged.
  { from: 1, to: 2, run: (old) => ({ ...old }) },
  // v2 → v3: settings.difficulty (GitHub #48). Existing saves play as Normal.
  {
    from: 2,
    to: 3,
    run: (old) => ({
      ...old,
      settings: { ...((old.settings as RawState | undefined) ?? {}), difficulty: 'normal' },
    }),
  },
  // v3 → v4: player career tallies, join season and extended history (GitHub #46).
  {
    from: 3,
    to: 4,
    run: (old) => {
      const season = typeof old.season === 'number' ? old.season : 1;
      const fillPlayers = (list: unknown): unknown =>
        Array.isArray(list)
          ? list.map((p: RawState) => ({
              ...p,
              career: p.career ?? { games: 0, tries: 0, tackles: 0, lineBreaks: 0 },
              joinedSeason: p.joinedSeason ?? season,
            }))
          : list;
      return {
        ...old,
        squad: fillPlayers(old.squad),
        freeAgents: fillPlayers(old.freeAgents),
        history: Array.isArray(old.history)
          ? old.history.map((h: RawState) => ({
              wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0, ...h,
            }))
          : old.history,
      };
    },
  },
  // v4 → v5: board patience + objectives for the current season (GitHub #47).
  // Old saves get sensible defaults; the board sets fresh goals next season.
  {
    from: 4,
    to: 5,
    run: (old) => {
      const season = typeof old.season === 'number' ? old.season : 1;
      return {
        ...old,
        boardPatience: old.boardPatience ?? 5,
        objectives: old.objectives ?? [
          { id: `s${season}-finals`, kind: 'finals', text: 'Finish in the top 8', target: 8, status: 'pending' },
          { id: `s${season}-solvent`, kind: 'solvent', text: 'Finish the season with cash in the bank', target: 0, status: 'pending' },
        ],
      };
    },
  },
  // v5 → v6: traits become levelled instances { id, level } (BAK-208 §3). Old
  // names map to level I; hardMan was renamed hitman; unknown names are dropped.
  {
    from: 5,
    to: 6,
    run: (old) => {
      const fillPlayers = (list: unknown): unknown =>
        Array.isArray(list)
          ? list.map((p: RawState) => ({ ...p, traits: migrateTraits(p.traits) }))
          : list;
      return { ...old, squad: fillPlayers(old.squad), freeAgents: fillPlayers(old.freeAgents) };
    },
  },
  // v6 → v7: the random events deck (GitHub #75). Old saves start with an empty
  // deck whose stream is derived from the save's rngSeed.
  {
    from: 6,
    to: 7,
    run: (old) => ({
      ...old,
      eventDeck: old.eventDeck ?? {
        rng: ((typeof old.rngSeed === 'number' ? old.rngSeed : 1) ^ 0x9e3779b9) >>> 0,
        pending: [], cooldowns: {}, lastDrawn: 0, modifiers: [],
      },
    }),
  },
  // v7 → v8: rival clubs get real squads (GitHub #74), generated to match each
  // club's current strength and seeded per club from the save's rngSeed.
  // (Uses the live generator: a later Player change must keep its own step.)
  {
    from: 7,
    to: 8,
    run: (old) => {
      const league = old.league as RawState | undefined;
      if (!league || !Array.isArray(league.clubs)) return { ...old };
      const seed = typeof old.rngSeed === 'number' ? old.rngSeed : 1;
      return { ...old, league: { ...league, clubs: withRivalSquads(league.clubs as GameState['league']['clubs'], seed) } };
    },
  },
  // v8 → v9: optional GameState.kit (GitHub #79). Old saves have no design, which
  // keeps the look derived from their club colours, so nothing is filled in.
  { from: 8, to: 9, run: (old) => ({ ...old }) },
  // v9 → v10: GameState.finance, the club's books by season (N6, #172). An old
  // save starts with nothing booked for the season it is in.
  { from: 9, to: 10, run: (old) => ({ ...old, finance: [emptyFinance(typeof old.season === 'number' ? old.season : 1)] }) },
  // v10 → v11: GameState.lineup, the coach's nine and bench (GitHub #69). An old
  // save gets today's auto pick: the side teamSheetFromSquad was already fielding.
  { from: 10, to: 11, run: (old) => ({ ...old, lineup: old.lineup ?? autoPick(Array.isArray(old.squad) ? (old.squad as GameState['squad']) : []) }) },
  // v11 → v12: the season review (N7, #190): SeasonRecord.review and the
  // player-of-the-match tally, GameState.potmTally. Both optional, so an old
  // save's past seasons simply have no review to reopen and the tally starts
  // with the next award; nothing is filled in.
  { from: 11, to: 12, run: (old) => ({ ...old }) },
  // v12 → v13: settings.liveRivals, rival-v-rival matches on the live sim (N9.2).
  // Optional and off when absent, so an old save keeps the cheap rival sim.
  { from: 12, to: 13, run: (old) => ({ ...old }) },
  // v13 → v14: Lineup.tactics, the coach's attack and defence presets (N11). An old
  // save plays Balanced / Slide, as it always has.
  {
    from: 13,
    to: 14,
    run: (old) => {
      const lineup = old.lineup as Partial<GameState['lineup']> | undefined;
      return lineup ? { ...old, lineup: { ...lineup, tactics: lineup.tactics ?? { ...DEFAULT_TACTICS } } } : { ...old };
    },
  },
  // v14 → v15 (N11): the coach picks a goal-kicker and a captain. An older save
  // leaves both to the default: the best-kicking half and the smartest starter.
  {
    from: 14,
    to: 15,
    run: (old) => {
      const lineup = old.lineup as Partial<GameState['lineup']> | undefined;
      return lineup ? { ...old, lineup: { ...lineup, kicker: lineup.kicker ?? null, captain: lineup.captain ?? null } } : { ...old };
    },
  },
  // v15 → v16 (N11): a squad training focus. An older save trains Balanced, as it always has.
  { from: 15, to: 16, run: (old) => ({ ...old, training: { focus: 'balanced' } }) },
  // v16 → v17: the books' thirteenth line, `overhead`, the club's running costs
  // (N12.3). Every season an old save has booked paid none: it gets 0.
  {
    from: 16,
    to: 17,
    run: (old) => (Array.isArray(old.finance)
      ? { ...old, finance: (old.finance as RawState[]).map((e) => ({ ...e, overhead: typeof e.overhead === 'number' ? e.overhead : 0 })) }
      : { ...old }),
  },
  // v17 → v18 (N14.3): the board loan. An older save owes the board nothing.
  { from: 17, to: 18, run: (old) => ({ ...old, boardLoan: { owed: 0 } }) },
  // v18 → v19 (N14.5): staff. An older save has hired nobody.
  { from: 18, to: 19, run: (old) => ({ ...old, staff: [] }) },
  // v19 → v20: the legacy playbackSpeed setting is optional.
  { from: 19, to: 20, run: (old) => ({ ...old }) },
  // v20 → v21: bans and event-chain flags (#324, #325). An old save has nobody
  // suspended and no follow-up waiting. suspendedWeeks stays optional in play
  // (absent means 0); filling 0 keeps a migrated squad explicit.
  {
    from: 20,
    to: 21,
    run: (old) => {
      const fill = (list: unknown): unknown =>
        Array.isArray(list)
          ? list.map((p: RawState) => ({ ...p, suspendedWeeks: typeof p.suspendedWeeks === 'number' ? p.suspendedWeeks : 0 }))
          : list;
      const league = old.league as RawState | undefined;
      const deck = (old.eventDeck as RawState | undefined) ?? {};
      return {
        ...old,
        squad: fill(old.squad),
        freeAgents: fill(old.freeAgents),
        ...(league
          ? {
              league: {
                ...league,
                clubs: Array.isArray(league.clubs)
                  ? league.clubs.map((c: RawState) => ({
                      ...c,
                      ...(Array.isArray(c.squad) ? { squad: fill(c.squad) } : {}),
                    }))
                  : league.clubs,
              },
            }
          : {}),
        eventDeck: { ...deck, flags: Array.isArray(deck.flags) ? deck.flags : [] },
      };
    },
  },
  // v21 → v22: rivals learn only from league plans actually played (#469).
  { from: 21, to: 22, run: (old) => ({ ...old, recentPlans: [] }) },
  // v22 → v23 (#326): set plays. An older save has bought none and takes none into a match.
  {
    from: 22,
    to: 23,
    run: (old) => {
      const lineup = old.lineup as RawState | undefined;
      return { ...old, playbook: { owned: [] }, ...(lineup && typeof lineup === 'object' ? { lineup: { ...lineup, plays: [] } } : {}) };
    },
  },
  // v24 → v25 (#570): optional competition metadata. Existing careers retain
  // their league, people, RNG and absent metadata; no pyramid is constructed.
  { from: 24, to: 25, run: (old) => ({ ...old }) },
  // v26 adds explicit developer-only calendar activation; supported careers stay dormant.
  { from: 25, to: 26, run: (old) => ({ ...old }) },
  // v27 records optional regional world membership; existing careers retain it absent.
  { from: 26, to: 27, run: (old) => ({ ...old }) },
  // v30 preserves all people and observes current owners; no historical clubs are invented.
  { from: 29, to: 30, run: old => {
    const state = old as unknown as GameState;
    const squad = state.squad.map(p => installPlayerHistory(p, state.clubId, state, 'observed'));
    const freeAgents = state.freeAgents.map(p => installPlayerHistory(p, 'unsigned', state, 'observed'));
    const league = { ...state.league, clubs: state.league.clubs.map(c => c.squad
      ? { ...c, squad: c.squad.map(p => installPlayerHistory(p, c.id, state, 'observed')) } : c) };
    return { ...old, squad, freeAgents, league, playerPopulation: initialPlayerPopulation({ ...state, squad, freeAgents, league }) };
  } },
  // v29 starts receipt-backed income without retroactive claims on v28 results.
  { from: 28, to: 29, run: old => ({ ...old, matchIncome: [] }) },
  // v31 adds optional progression; no historical titles or entry are inferred.
  { from: 30, to: 31, run: old => ({ ...old }) },
  { from: 32, to: 33, run: old => ({...old, competitionRewards: []}) },
  // Absence of assignment records means the club has never booked a place.
  { from: 33, to: 34, run: old => old },
  { from: 34, to: 35, run: old => old },
  // v36 adds the optional card week (#846): absent keeps a career as it was.
  { from: 35, to: 36, run: old => old },
  { from: 36, to: 37, run: migrateCardWeek },
  { from: 37, to: 38, run: migrateCardLevels },
  { from: 38, to: 39, run: migrateCardHires },
  { from: 39, to: 40, run: migrateCardPicks },
  { from: 40, to: 41, run: old => isCardWeek(old.cardWeek, 40)
    ? { ...old, cardWeek: { ...old.cardWeek as CardWeekState, weeklyFatigue: {} } }
    : old },
  // v42 adds recovery faces to the existing saved offer and hand. Old cards are kept verbatim.
  { from: 41, to: 42, run: old => old },
  // Existing hires begin counting from their next League match; historical hires have no recorded match date.
  { from: 42, to: 43, run: old => old },
  // Card Week now uses its saved facility ledger for blueprints. An absent ledger already meant all open.
  { from: 43, to: 44, run: old => {
    const state = old as unknown as GameState;
    const unlocks = state.unlocks;
    if (!state.cardWeek || !Array.isArray(unlocks?.facilities) || !Array.isArray(state.facilities)) return old;
    const built = new Set(state.facilities.flatMap(f => f?.defId ? [f.defId] : []));
    const missing = [...built].filter(id => !unlocks.facilities.includes(id));
    return missing.length ? { ...old, unlocks: { ...unlocks, facilities: [...unlocks.facilities, ...missing] } } : old;
  } },
  // v45 adds Cap boost to saved picks and hands. Existing cards and cap accounts carry over.
  { from: 44, to: 45, run: old => old },
  // v32 snapshots the agreement observed under v31 ID-only protection.
  // Already recorded exact terms keep their provenance, including queued terms.
  { from: 31, to: 32, run: old => {
    const state = old as unknown as GameState;
    return { ...old, capAccount: migrateObservedProtection(state.squad, state.capAccount, state.season),
      league: { ...state.league, clubs: state.league.clubs.map(c => c.squad && c.capAccount
        ? { ...c, capAccount: migrateObservedProtection(c.squad, c.capAccount, state.season) } : c) } };
  } },
  // Existing cards keep their saved faces. Assistant Coaches start counting at the next League match.
  { from: 45, to: 46, run: old => old },
  // Existing careers have no staged boosts. Analysts start counting at the next League match.
  { from: 46, to: 47, run: old => old },
  // Existing picks and hands carry over. Older careers have no running sponsor deal.
  { from: 47, to: 48, run: old => old },
  // Older careers carry over their existing reward receipts as written.
  { from: COMPETITION_CAP_REWARD_SAVE_VERSION - 1, to: COMPETITION_CAP_REWARD_SAVE_VERSION, run: old => old },
  { from: LEAGUE_TITLE_PRIZE_SAVE_VERSION - 1, to: LEAGUE_TITLE_PRIZE_SAVE_VERSION, run(old) {
    const c = old.competitions;
    if (!c || typeof c !== 'object' || Array.isArray(c) || !('leagueCareer' in c) || typeof old.season !== 'number') return old;
    const progress = c.leagueCareer;
    if (!progress || typeof progress !== 'object' || Array.isArray(progress) || !('phase' in progress)) return old;
    // An already closed year keeps its sporting history and the original prize
    // total. An active or initial year uses the rule when the final interval closes.
    const titlePrizeStartSeason = old.season + (progress.phase === 'next-season-choice' ? 1 : 0);
    return titlePrizeStartSeason === 1 ? old : { ...old, competitions: { ...c, leagueCareer: { ...progress, titlePrizeStartSeason } } };
  } },
  { from: ROGUELITE_OPENING_SAVE_VERSION - 1, to: ROGUELITE_OPENING_SAVE_VERSION, run: old => old },
  // Nothing banked, and the slot the career is on counts as paid, so the first
  // payout is the next slot to settle. From v51: 52 was never used.
  { from: ROGUELITE_OPENING_SAVE_VERSION, to: CLUB_LOOP_SAVE_VERSION, run(old) {
    const c = old.competitions;
    const calendar = c && typeof c === 'object' && !Array.isArray(c) && 'calendar' in c ? c.calendar : undefined;
    const elapsed = calendar && typeof calendar === 'object' && 'elapsedIntervals' in calendar ? calendar.elapsedIntervals : 0;
    return { ...old, clubLoop: openClubLoop(old.season as number, elapsed as number) };
  } },
  { from: CLUB_LOOP_SAVE_VERSION, to: MICK_DERBY_SAVE_VERSION, run: old => old },
  { from: MICK_DERBY_SAVE_VERSION, to: ACADEMY_CLUB_SAVE_VERSION, run(old) {
    if (!old.roguelite) return old;
    const state = old as unknown as GameState;
    const competitions = state.competitions;
    const membership = competitions?.world && divisionForClub(competitions.world, competitions.instances, state.clubId);
    const playedLocal = membership && membership.division.id === competitions?.world?.profile.startingDivisionId
      && membership.instance.fixtures.some(fixture => isCountedAcademyFixture(membership.instance, fixture, state.clubId));
    const missedEvidence = competitions?.leagueCareer?.phase === 'next-season-choice' || !!playedLocal;
    return { ...old, roguelite: { ...state.roguelite, startingClub: 'local', academyStarts: [],
      academyStartsFromSeason: state.season + Number(missedEvidence) } };
  } },
  // No offers, nothing out, an empty log and no refreshes used this season. Nobody
  // is sent anywhere and nothing is offered until the next slot settles.
  { from: ACADEMY_CLUB_SAVE_VERSION, to: MISSIONS_SAVE_VERSION, run(old) {
    const loop = old.clubLoop;
    if (!loop || typeof loop !== 'object' || Array.isArray(loop)) return old;
    return { ...old, clubLoop: { ...loop, missions: openMissions(), recruitRefresh: { season: old.season, used: 0 } } };
  } },
  // An empty kit bag. Wins and injuries from before gear existed hand out nothing.
  { from: MISSIONS_SAVE_VERSION, to: GEAR_SAVE_VERSION, run(old) {
    const loop = old.clubLoop;
    if (!loop || typeof loop !== 'object' || Array.isArray(loop)) return old;
    return { ...old, clubLoop: { ...loop, gear: openGear(old.season as number) } };
  } },
  // Nothing signed, no bar started, every quest at 0. A Physio Centre already placed
  // completes its quest at the next settled slot; earlier outreach days are not counted.
  { from: GEAR_SAVE_VERSION, to: SPONSORS_SAVE_VERSION, run(old) {
    const loop = old.clubLoop;
    if (!loop || typeof loop !== 'object' || Array.isArray(loop)) return old;
    return { ...old, clubLoop: { ...loop, sponsors: openSponsors() } };
  } },
  // Every milestone the count already passes is marked reached, with no gift paid;
  // the season started at the count now; no outreach has run. Snags stay as saved.
  { from: SPONSORS_SAVE_VERSION, to: SUPPORTERS_SAVE_VERSION, run(old) {
    const loop = old.clubLoop;
    if (!loop || typeof loop !== 'object' || Array.isArray(loop)) return old;
    const count = savedSupporterCount(typeof old.reputation === 'number' ? old.reputation : 30);
    return { ...old, clubLoop: { ...loop, supporters: { ...openSupporters(count), reached: milestonesPassed(count) }, outreach: openOutreach() } };
  } },
  // Old match receipts stay as paid. Only a newly settled fixture can earn a boot deal.
  { from: SUPPORTERS_SAVE_VERSION, to: BOOT_DEAL_SAVE_VERSION, run: old => old },
  // Move and credit existing facilities only after the source career has passed validation.
  { from: BOOT_DEAL_SAVE_VERSION, to: FIXED_GROUNDS_SAVE_VERSION, run: old => old },
  { from: FIXED_GROUNDS_SAVE_VERSION, to: HEAD_TO_HEAD_CHALLENGE_SAVE_VERSION, run: old => old },
  // Once the old League save passes validation, backfill its first saved Series win.
  { from: HEAD_TO_HEAD_CHALLENGE_SAVE_VERSION, to: CAREER_SCORE_SAVE_VERSION, run: old => old },
  // No old decision, season total or roster can prove an invitation or a start.
  { from: CAREER_SCORE_SAVE_VERSION, to: MINI_MISSIONS_SAVE_VERSION,
    run: old => ({ ...old, miniMissions: openMiniMissions(old.season as number) }) },
  { from: MINI_MISSIONS_SAVE_VERSION, to: ECONOMY_SINKS_SAVE_VERSION, run(old) {
    const loop = (old as unknown as GameState).clubLoop;
    if (!Array.isArray(loop?.sponsors?.signed)) return old;
    const renewed = Object.fromEntries(loop.sponsors.signed.map(id => [id, old.season]));
    return { ...old, clubLoop: { ...loop, sponsors: { ...loop.sponsors, renewed },
      camp: { season: old.season, used: 0, startedAt: null } } };
  } },
];

/** Old string traits → instances; instances already in the new shape pass through. */
function migrateTraits(traits: unknown): TraitInstance[] {
  if (!Array.isArray(traits)) return [];
  const legacy = traits.filter((t): t is string => typeof t === 'string');
  const kept = traits.filter((t): t is TraitInstance => !!t && typeof t === 'object' && isTraitId(String((t as TraitInstance).id)));
  return [...kept.map((t) => ({ id: t.id, level: ([1, 2, 3] as const).includes(t.level) ? t.level : 1 })), ...fromLegacy(legacy)];
}

export type MigrateResult =
  | { ok: true; outcome: 'valid' | 'repaired'; state: GameState; repairs: SaveRepair[] }
  | { ok: false; outcome: 'unrecoverable' | 'unsupported'; reason: 'corrupt' | 'future'; message: string };

/**
 * Upgrade a parsed save to the current version, one step at a time, then
 * validate its structure. Pure: never mutates `raw`, never touches storage.
 * Future-version saves are refused with a clear message (reason 'future').
 */
export function migrateState(raw: unknown): MigrateResult {
  try {
    const result = migrateChecked(raw);
    if (!result.ok) return result;
    const layout = placeSavedGrounds(result.state);
    if (layout.state === result.state) return result;
    return {
      ok: true, outcome: 'repaired', state: layout.state,
      repairs: [...result.repairs, {
        field: 'facilities', problem: 'Previous grounds layout', repair: 'Assigned fixed plots',
        rationale: 'Kept facility levels and returned the recorded investment in duplicate buildings.',
        notification: 'Your facilities have moved to fixed plots. The original save has been kept in recovery.',
      }],
    };
  }
  catch { return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save could not be migrated.' }; }
}

function migrateChecked(raw: unknown): MigrateResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Not a valid save file.' };
  }
  let cur = raw as RawState;
  const declared = cur.version;
  if (typeof declared !== 'number' || !Number.isInteger(declared) || declared < 1) {
    return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save has no valid version.' };
  }
  let version: number = declared;
  if (version > SAVE_VERSION) {
    return {
      ok: false,
      outcome: 'unsupported', reason: 'future',
      message: `This save is from a newer version of ${BRAND.name} (save v${version}, this game supports v${SAVE_VERSION}). Update the game to load it.`,
    };
  }
  // Pre-finance careers are kept and are not converted. v28 and later migrate.
  if ('individualChallenges' in cur || (version < 35 && cur.competitions && typeof cur.competitions === 'object' && 'individualChallenges' in cur.competitions))
    return {ok:false,outcome:'unrecoverable',reason:'corrupt',message:'Invalid individual challenge data for this save format.'};
  if (version < CAREER_SCORE_SAVE_VERSION && 'careerCompletion' in cur)
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains a career score from a later format.'};
  if (version < MICK_DERBY_SAVE_VERSION && cur.roguelite && typeof cur.roguelite === 'object' && 'mick' in cur.roguelite)
    return {ok:false,outcome:'unrecoverable',reason:'corrupt',message:'Invalid derby camp data for this save format.'};
  if (version < ROGUELITE_OPENING_SAVE_VERSION && 'roguelite' in cur)
    return {ok:false,outcome:'unrecoverable',reason:'corrupt',message:'Invalid roguelite data for this save format.'};
  if (version < 36 && 'cardWeek' in cur)
    return {ok:false,outcome:'unrecoverable',reason:'corrupt',message:'Invalid card week data for this save format.'};
  if (version <= LAST_PRE_FINANCE_VERSION) {
    return { ok: false, outcome: 'unrecoverable', reason: 'corrupt',
      message: `This save is from an older version of ${BRAND.name} (save v${version}). Please start a new career. Your original save has been kept.` };
  }
  if (version <= 32 && hasV33Fields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains Open Cup data from a later format.'};
  if (version < COMPETITION_CAP_REWARD_SAVE_VERSION && hasCompetitionCapRewardFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains competition cap rewards from a later format.'};
  if (version < LEAGUE_TITLE_PRIZE_SAVE_VERSION && hasLeagueTitlePrizeFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains a League title prize from a later format.'};
  if (version < CLUB_LOOP_SAVE_VERSION && 'clubLoop' in cur)
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains club loop balances from a later format.'};
  if (version < MISSIONS_SAVE_VERSION && hasMissionFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains missions or the scouts\' count from a later format.'};
  if (version < GEAR_SAVE_VERSION && hasGearFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains a kit bag from a later format.'};
  if (version < SPONSORS_SAVE_VERSION && hasSponsorFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains named sponsors from a later format.'};
  if (version < SUPPORTERS_SAVE_VERSION && hasSupporterFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains supporter milestones or outreach days from a later format.'};
  if (version < BOOT_DEAL_SAVE_VERSION && hasBootDealFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains a boot deal from a later format.'};
  if (version < MINI_MISSIONS_SAVE_VERSION && 'miniMissions' in cur)
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains mini missions from a later format.'};
  if (version < ECONOMY_SINKS_SAVE_VERSION && hasEconomySinkFields(cur))
    return {ok:false, outcome:'unrecoverable', reason:'corrupt', message:'The save contains sponsor renewals or camp data from a later format.'};
  const competitions = cur.competitions;
  if (version <= 33 && ('assignments' in cur || competitions && typeof competitions === 'object' && 'assignments' in competitions))
    return {ok:false,outcome:'unrecoverable',reason:'corrupt',message:'The save contains assignment data from a later format.'};
  if (competitions && typeof competitions === 'object' && 'leagueCareer' in competitions) {
    let state = cur as unknown as GameState;
    const challenges = state.competitions?.individualChallenges;
    if (version < HEAD_TO_HEAD_CHALLENGE_SAVE_VERSION && Array.isArray(challenges) && challenges.some(record =>
      record?.contest && record.contest.engineVersion !== LEGACY_CHALLENGE_RULE_VERSION))
      return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'This save format predates head-to-head contest rules.' };
    if (version === 32) state = createOpenCupOffer({...structuredClone(state),version:SAVE_VERSION,competitionRewards:[]});
    if (version === 33 || version === 34 || version === 35) state = {...state,version:SAVE_VERSION};
    for (const step of MIGRATIONS.filter(m => m.from >= Math.max(36, version))) {
      state = { ...step.run(state as unknown as RawState), version: step.to } as unknown as GameState;
    }
    const repairs: SaveRepair[] = [];
    const cards = state.cardWeek;
    if (version === 38 && cards && Array.isArray(cards.cardPlayers)) {
      // Earlier v38 builds could record the same recruit twice when he returned via a steal.
      const cardPlayers = [...new Set(cards.cardPlayers)];
      if (cardPlayers.length < cards.cardPlayers.length) {
        state = { ...state, cardWeek: { ...cards, cardPlayers } };
        repairs.push({
          field: 'cardWeek.cardPlayers', problem: 'Repeated recruit ID', repair: 'Kept one marker per recruit',
          rationale: 'A returning recruit retains the same player ID.',
          notification: 'Card recruits repaired. The original save has been kept in recovery.',
        });
      }
    }
    const problem = leagueCareerStateProblem(state);
    // #837: a trip answered at the league choice. Kept only if the repaired career passes every check.
    const trip = problem ? repairClosedSeasonTrip(state) : null;
    const finishLoading = (loaded: GameState): GameState => {
      if (loaded.cardWeek) return { ...loaded, cardWeek: identifyCardOffers(loaded.cardWeek) };
      return version < CAREER_SCORE_SAVE_VERSION ? backfillCareerCompletion(loaded) : loaded;
    };
    const repairedTrip = trip && !leagueCareerStateProblem(trip.state) ? trip : null;
    // Check the declared format before allowing the fields introduced by these migrations.
    // The trip repair can make a previous save valid in its original format.
    if ([TRAINING_CARD_SAVE_VERSION - 1, BOOSTER_CARD_SAVE_VERSION - 1, SPONSOR_CARD_SAVE_VERSION - 1].includes(version)
      && (!problem || repairedTrip)) {
      const candidate = repairedTrip?.state ?? state;
      // The raw-source guard above already rejected a cutoff declared in an old
      // format. Keep migration-generated fields out of the source recheck.
      const { titlePrizeStartSeason: _cutoff, ...legacyProgress } = candidate.competitions!.leagueCareer!;
      const { clubLoop: _clubLoop, miniMissions: _miniMissions, ...legacy } = candidate;
      const previous = { ...legacy, version, competitions: { ...candidate.competitions!, leagueCareer: legacyProgress } };
      const invalid = validateInput(previous, version);
      if (invalid) return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: invalid };
    }
    if (repairedTrip) return { ok: true, outcome: 'repaired', state: finishLoading(repairedTrip.state), repairs: [...repairs, repairedTrip.repair] };
    return problem ? { ok: false, outcome: problem.reason === 'unsupported' ? 'unsupported' : 'unrecoverable',
      reason: 'corrupt', message: problem.message }
      : { ok: true, outcome: repairs.length ? 'repaired' : 'valid', state: finishLoading(state), repairs };
  }
  const inputProblem = validateInput(cur, version);
  if (inputProblem) return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: inputProblem };
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === version);
    if (!step) {
      return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: `No migration from save v${version}.` };
    }
    cur = { ...step.run(cur), version: step.to };
    version = step.to;
  }
  const checked = validateCurrent(cur);
  return checked.ok
    ? { ...checked, outcome: checked.repairs.length ? 'repaired' : 'valid' }
    : { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: checked.message };
}

interface DecodedSave { source: unknown; result: MigrateResult }

/** Decode once so one title paint can share source facts with validation and metadata. */
function decodeSave(text: string): DecodedSave {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { source: null, result: { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'File is not valid JSON.' } };
  }
  try { return { source: parsed, result: migrateState(parsed) }; }
  catch { return { source: parsed, result: { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save could not be migrated.' } }; }
}

/** Parse + migrate JSON text (shared by load and import). Never throws. */
function parseSave(text: string): MigrateResult { return decodeSave(text).result; }

// ── Slots ────────────────────────────────────────────────────────────────────

let activeSlot = 1;

/** An outgoing installation cannot save or start a new match writer for a slot an import owns. */
export function careerReplacedInSlot(slot = activeSlot, namespace = careerNamespace()): boolean {
  return replacedCareers.get(namespace)?.get(slot) === stateInstallation();
}

function recordCareerReplacement(slot: number, namespace: string | null, installation: number): void {
  let slots = replacedCareers.get(namespace);
  if (!slots) replacedCareers.set(namespace, slots = new Map());
  slots.set(slot, installation);
}

export function getActiveSlot(): number {
  return activeSlot;
}

/** Choose the slot that save()/load()/clearSave() operate on (1..SLOT_COUNT). */
export function setActiveSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
    throw new RangeError(`slot must be 1..${SLOT_COUNT}`);
  }
  activeSlot = slot;
}

export type SlotStatus = 'empty' | 'ok' | 'future' | 'corrupt';

export interface SlotSummary {
  careerScore?: number;
  slot: number;
  prologueId?: string;
  status: SlotStatus;
  clubName?: string;
  season?: number;
  week?: number;
  /** The club's place on the ladder (1 = top), when the caller asked for it; left out before a round is in. */
  ladder?: number;
  /** A title label only. Continue resolves the mode from the freshly loaded bytes. */
  roguelite?: true;
  /** The optional pack required by this playable slot. */
  pack?: 'uk';
  /** A retired Classic career that shares its slot with League data (#819): occupied, never continued. */
  classic?: true;
  /** Human-readable reason for 'future' / 'corrupt'. */
  message?: string;
}

/** Slot data and metadata decoded once for one title paint; it grants no write authority. */
export interface SlotInspection {
  readonly summaries: readonly SlotSummary[];
  readonly listings: readonly SlotListing[];
  readonly deleteTargets: ReadonlyMap<number, DeleteSlotTarget | null>;
  /** The careers a slot can continue, as read for its card. For the picture behind the title only. */
  readonly careers: ReadonlyMap<number, GameState>;
}

/**
 * Describe slots without replacing their source; repaired originals are retained. `place`
 * reads a season's ladder place (the title passes the HUD's standing; it lives in the game
 * systems, which this module doesn't import): 0, a throw or no `place` leaves it off.
 */
export function getSlotSummaries(place?: (state: GameState) => number): SlotSummary[] {
  return summarise(place, true);
}

/**
 * `player`: as the player sees the slots (#819). A Classic career alone in its slot is an
 * empty slot; one sharing it with League data is shown occupied, `classic`, never continued.
 * Otherwise exactly main's summaries (the commercial first-run record uses those).
 */
type InspectedSource = { result: LoadResult; raw: string | null; source?: unknown };

function readInspectionSources(player: boolean, targets?: Map<number, DeleteSlotTarget | null>): InspectedSource[] {
  const store = getStore();
  const out: InspectedSource[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    // Capture *all* keys before classification. A Classic card can hide a second
    // career, and its occupancy also depends on the parked match and metadata.
    const snapshot = targets && captureDeleteSnapshot(slot);
    const entry = player ? capturePlayerSource(slot, snapshot?.original) : captureSlotDetailed(slot);
    out.push(entry);
    if (slot === 1 && entry.result.status === 'ok' && (!targets || snapshot?.target.current())) {
      const migrated = canWriteSlot(1, careerNamespace())
        && store?.migrateLegacy(raw => raw !== entry.raw || isClassicSave(entry.source));
      if (migrated) snapshot?.promoted();
    }
    if (targets && entry.result.status !== 'empty') {
      targets.set(slot, snapshot?.target.current() ? snapshot.target : null);
    }
  }
  return out;
}

function summariesFromSources(sources: readonly InspectedSource[], place?: (state: GameState) => number, player = true): SlotSummary[] {
  const out: SlotSummary[] = [];
  for (const [index, { result, raw, source }] of sources.entries()) {
    const slot = index + 1;
    if (result.status === 'empty') {
      out.push({ slot, status: 'empty' });
      continue;
    }
    if (result.status !== 'ok') {
      out.push({ slot, status: result.status, message: result.message });
      continue;
    }
    const classic = player && raw !== null && isClassicSave(source);
    out.push({
      slot, status: 'ok',
      clubName: String(result.state.clubName), season: result.state.season, week: result.state.week,
      ...(result.state.careerCompletion ? { careerScore: result.state.careerCompletion.score } : {}),
      ...(result.state.prologue ? { prologueId: result.state.prologue.runId } : {}),
      ...(classic ? {} : slotPlace(result.state, place)),
      ...(!classic && result.state.roguelite ? { roguelite: true as const } : {}),
      ...(!classic && result.state.pack === 'uk' ? { pack: 'uk' as const } : {}),
      ...(classic ? { classic: true, message: CLASSIC_RETIRED_TEXT }
        : result.repairs.length ? { message: result.repairs[0]!.notification } : {}),
    });
  }
  return out;
}

/** Use the same source bytes for each card, its metadata and its delete confirmation.
 * The title reads a fresh slot on Continue, import and replacement. */
export function inspectSlots(place?: (state: GameState) => number): SlotInspection {
  const deleteTargets = new Map<number, DeleteSlotTarget | null>();
  const sources = readInspectionSources(true, deleteTargets);
  const store = getStore();
  let listings: SlotListing[] = [];
  if (store) {
    try {
      listings = sources.map(({ raw, source }, index) => store.listing(index + 1, raw, source));
    } catch { /* Retain the cards if metadata is unavailable. */ }
  }
  const summaries = summariesFromSources(sources, place);
  const careers = new Map<number, GameState>();
  for (const [index, { result }] of sources.entries()) {
    if (result.status === 'ok' && !summaries[index]?.classic) careers.set(index + 1, result.state);
  }
  return { summaries, listings, deleteTargets, careers };
}

function summarise(place: ((state: GameState) => number) | undefined, player: boolean): SlotSummary[] {
  return summariesFromSources(readInspectionSources(player), place, player);
}

function slotPlace(state: GameState, place?: (state: GameState) => number): { ladder?: number } {
  try {
    const rank = place?.(state) ?? 0;
    return rank > 0 ? { ladder: rank } : {};
  } catch {
    return {}; // the card is only a summary: a ladder it can't read leaves the place off
  }
}

// ── save / load / clear ──────────────────────────────────────────────────────

/** A replacement career must never inherit the previous coach's local counters. */
function forgetCoachMilestones(store: LocalSaveStore | null, slot: number): void {
  try {
    const key = coachMilestonesKey(slot);
    if (store && store.storage.getItem(key) !== null) store.storage.removeItem(key);
  } catch { /* Optional local counters. */ }
}

/** Write `state` to `slot`. Returns false (after warning + ui:notify) on failure. */
export function writeSlot(slot: number, state: GameState, expectedOriginal?: string | null, verifyPayload = false, classicArchive?: ClassicArchivePermission): boolean {
  const store = getStore();
  const written = persistSlot(store, slot, state, expectedOriginal, {verifyPayload, replace: expectedOriginal !== undefined, classicArchive});
  if (written) forgetCoachMilestones(store, slot);
  return written;
}

const PENDING_PROFILE_REWARD = 'The roguelite reward could not be saved. Free up storage and try again before replacing this career.';

function preserveRogueliteRewards(store: LocalSaveStore, raw: string | null): boolean {
  if (!raw || !/"roguelite"\s*:/.test(raw)) return true;
  const loaded = importSave(raw);
  return !loaded.ok || reconcileRogueliteProfile(loaded.state, store.storage);
}

function needsOriginalPreservation(raw: string): boolean {
  const parsed = parseSave(raw);
  if (!parsed.ok) return false;
  const original = JSON.parse(raw) as { version?: number };
  return parsed.repairs.length > 0 || original.version !== SAVE_VERSION;
}

function persistSlot(store: LocalSaveStore | null, slot: number, state: GameState, expectedOriginal: string | null | undefined,
  options: {payload?: string; skipIdentical?: boolean; parkedMatch?: string | null; verifyPayload?: boolean; current?: () => boolean; replace?: boolean; classicArchive?: ClassicArchivePermission | undefined}): boolean {
  if (savesLocked) return false;
  if (!canWriteSlot(slot, careerNamespace())) {
    bus.emit('ui:notify', { text: `Slot ${slot} is open in another tab. Close the other tab, then retry.`, kind: 'danger' });
    return false;
  }
  if (!store) {
    console.warn('nrl-sim: no storage available, save skipped');
    bus.emit('ui:notify', { text: 'Save failed: storage unavailable', kind: 'danger' });
    noteSaveFailure({ operation: 'save_write', code: 'unavailable' });
    return false;
  }
  try {
    if (!validDeckForWrite(state)) {
      bus.emit('ui:notify', { text: 'The card deck changed. Reopen the career before saving.', kind: 'danger' });
      return false;
    }
    const original = store.read(slot);
    if (options.current && !options.current()) return false;
    if (expectedOriginal !== undefined && expectedOriginal !== original) return false;
    // Autosave also supplies expected bytes to detect concurrent writes. Only an
    // explicit create or import is allowed to replace another career.
    const replacing = options.replace && expectedOriginal !== undefined;
    if (replacing && !preserveRogueliteRewards(store, original)) {
      bus.emit('ui:notify', { text: PENDING_PROFILE_REWARD, kind: 'danger' });
      return false;
    }
    const approved = approvedOriginals.get(store)?.get(slot);
    const matching = approved?.raw === original ? approved : undefined;
    const firstWrite = approved === undefined && original === null;
    if (!replacing && !firstWrite && !matching) {
      bus.emit('ui:notify', { text: 'Save refused: the slot changed. Reopen the career before saving.', kind: 'danger' });
      return false;
    }
    if (original !== null) {
      // An upgraded/repaired state must never replace its only original bytes.
      if (matching?.preserve ?? (replacing && needsOriginalPreservation(original)))
        store.keepCorrupt(original, slot);
    }
    const payload = options.payload ?? JSON.stringify(state);
    if (options.skipIdentical && !matching?.preserve && original === payload) {
      // The career can be durable even if the separate reward write previously failed.
      if (state.roguelite) reconcileRogueliteProfile(state, store.storage);
      return true;
    }
    if (original !== null && (matching?.classic ?? isClassicSave(original)) && original !== payload) {
      if (nativeClassicProtectionRequired() && !archivePermissionMatches(options.classicArchive, store, slot))
        throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
      if (replacing) retireClassicSlot(store.storage, slot);
    }
    const facts = { saveVersion: state.version, club: String(state.clubName), season: state.season, week: state.week };
    const meta = nextMeta(store.storedMeta(slot), payload, facts, store.deviceId(), Date.now());
    if (options.current && !options.current()) return false;
    store.write(slot, payload, meta, options.parkedMatch, options.verifyPayload, options.current, original);
    setApproval(store, slot, {raw: payload, preserve: false, classic: isClassicSave(state)});
    if (state.roguelite && store.read(slot) === payload) reconcileRogueliteProfile(state, store.storage);
  } catch (err) {
    console.warn('nrl-sim: save failed', err);
    if (err instanceof SaveWriteConflictError) {
      if (err.recovery !== 'changed') savesLocked = true;
      bus.emit('ui:notify', { text: err.message, kind: 'danger' });
      return false;
    }
    // #1663: what actually failed, as a code; a refusal the player can retry is not a failure.
    if (!expectedWriteRefusal(err)) noteSaveFailure({ operation: 'save_write', code: writeFailureCode(err) });
    bus.emit('ui:notify', { text: 'Save failed: storage full', kind: 'danger' });
    return false;
  }
  return true;
}

/** Thrown on purpose when the destination moved or an archive was not confirmed: not a storage failure. */
const EXPECTED_WRITE_REFUSALS = new Set(['The destination changed before saving', 'The saved career changed during verification']);
function expectedWriteRefusal(err: unknown): boolean {
  try {
    if (!(err instanceof Error) || err.name !== 'Error') return false;
    return err.message === CLASSIC_ARCHIVE_UNCONFIRMED || EXPECTED_WRITE_REFUSALS.has(err.message);
  } catch { return false; }
}

/**
 * Every slot with its meta (#360): what a cloud sync compares through
 * resolveSaveConflict. A save from before meta describes itself with its time
 * unknown. Never throws; empty with no storage.
 */
export function listSlotMeta(): SlotListing[] {
  const store = getStore();
  if (!store) return [];
  try {
    if (canWriteSlot(1, careerNamespace()) && loadSlot(1).status === 'ok') store.migrateLegacy(isClassicSave);
    return store.list();
  } catch (err) {
    console.warn('nrl-sim: could not list saves', err);
    return [];
  }
}

/** One slot's meta (null when empty). See listSlotMeta. */
export function getSlotMeta(slot: number): SaveMeta | null {
  return listSlotMeta().find((l) => l.slot === slot)?.meta ?? null;
}

/**
 * Write any queued save meta (and a new device id) now instead of after the current
 * task. Developer settings' career switch (#519) does this before it copies or
 * clears a career's keys, so no write queued before it lands after.
 */
export function flushSaveMeta(): void {
  getStore()?.flush();
}

/** Test hook: the same as flushSaveMeta. */
export function __flushSaveMeta(): void {
  flushSaveMeta();
}

/** The state save() last wrote to the active slot: any later one holds a change not saved yet. */
let lastSaved: GameState | null = null;

/**
 * Set while the page switches careers (Developer settings, #519): save() writes
 * nothing more on this page, so the reload's pagehide can't write one career's
 * state into the other's keys. A new page starts unlocked.
 */
let savesLocked = false;

/** Stop save() for the rest of this page (Developer settings' career switch, #519). */
export function lockSaves(): void {
  savesLocked = true;
}

/** Test hook: let save() write again. */
export function __unlockSaves(): void {
  savesLocked = false;
}

const PENDING_LEAGUE_SAVE = 'The completed week could not be saved. Retry saving or reload the last saved match.';
interface PendingLeagueSave extends IntervalCheckpoint {
  state: GameState;
  installation: number;
  saving: boolean;
  retireMatch: () => void;
}
let pendingLeagueSave: PendingLeagueSave | undefined;

function currentPendingSave(): PendingLeagueSave | undefined {
  if (pendingLeagueSave && pendingLeagueSave.installation !== stateInstallation()) pendingLeagueSave = undefined;
  return pendingLeagueSave;
}

function sameDestination(pending: IntervalCheckpoint): boolean {
  return activeSlot === pending.slot && careerNamespace() === pending.namespace;
}

export function pendingLeagueSaveProblem(): string | null {
  return currentPendingSave() ? PENDING_LEAGUE_SAVE : null;
}

/** The sidecar belongs to the saved kick-off until the exact settled snapshot
 * is durable. Retry that snapshot before advancing or saving a later edit. */
export function saveSettledLeagueMatch(state: GameState, checkpoint: IntervalCheckpoint, retireMatch: () => void): boolean {
  pendingLeagueSave = {state, source: checkpoint.source, slot: checkpoint.slot, namespace: checkpoint.namespace,
    installation: stateInstallation(), saving: false, retireMatch};
  return saveIfChanged(state);
}

export function retryPendingLeagueSave(): string | null {
  const pending = currentPendingSave();
  if (!pending) return null;
  return saveIfChanged(pending.state) && stateInstallation() === pending.installation ? null : PENDING_LEAGUE_SAVE;
}

/** An Advance tap that saves the first Series win must stop at the celebration. */
export function retryPendingAdvanceSave(): { kind: 'stopped' | 'career-complete'; text: string } | null {
  const pending = currentPendingSave();
  if (!pending) return null;
  const completesCareer = !pending.source.careerCompletion && !!pending.state.careerCompletion;
  const problem = retryPendingLeagueSave();
  if (problem) return { kind: 'stopped', text: problem };
  return completesCareer ? { kind: 'career-complete', text: 'Champions Series won.' } : null;
}

function activeSaveProblem(): string | null {
  if (weekHeld() || leagueIntervalSaveHeld()) return 'Finish the current week, then try again.';
  const failed = failedIntervalProblem();
  if (failed) return failed;
  if (careerReplacedInSlot()) return 'Saving is paused while the imported career opens.';
  if (savesLocked) return 'Saving is locked for this career.';
  if (stateInstallation() && awaitingCampReplay(getState())) return 'Resume the saved match before saving.';
  return null;
}

/**
 * Save the game being played unless the active slot already holds exactly these
 * bytes, so a career with nothing new to save is not written at all (#519: going
 * to the playtest career leaves an unchanged career's keys untouched). False when
 * a save was needed and did not land.
 */
export function saveIfChanged(state: GameState, verifyPayload = true): boolean {
  if (activeSaveProblem()) return false;
  const pending = currentPendingSave();
  if (pending) {
    if (pending.saving || !sameDestination(pending)) return false;
    pending.saving = true;
    try {
      if (!persistIfChanged(pending.state, true) || currentPendingSave() !== pending || !sameDestination(pending)) return false;
      lastSaved = pending.state;
      pendingLeagueSave = undefined;
      pending.retireMatch();
      if (pending.state === state) return true;
    } finally { pending.saving = false; }
  }
  return persistIfChanged(state, verifyPayload);
}

type QuitSaveResult =
  | { kind: 'saved' }
  | { kind: 'blocked'; message: string }
  | { kind: 'reopen'; canReopen: () => boolean };

/** Checkpoint the open career, or offer recovery if its week has been quarantined. */
export function saveForQuit(): QuitSaveResult {
  const slot = activeSlot;
  const namespace = careerNamespace();
  const installation = stateInstallation();
  if (!canWriteSlot(slot, namespace))
    return { kind: 'blocked', message: 'Close the other tab using this career, then try again.' };
  const current = (): boolean => activeSlot === slot && careerNamespace() === namespace &&
    stateInstallation() === installation && !careerReplacedInSlot(slot, namespace) && !savesLocked && canWriteSlot(slot, namespace);
  const failure = { kind: 'blocked', message: 'Your changes are still open. Check your storage, then try again.' } as const;
  const blocked = activeSaveProblem();
  try {
    if (blocked) {
      const checkpoint = failedIntervalCheckpoint();
      if (checkpoint) {
        const store = getStore();
        const approved = store && approvedOriginals.get(store)?.get(slot);
        const canReopen = (): boolean => {
          if (!store || !approved || !current() || weekHeld() || leagueIntervalSaveHeld() || currentPendingSave() ||
            failedIntervalCheckpoint() !== checkpoint || !sameDestination(checkpoint) || getStore() !== store) return false;
          try { return store.read(slot) === approved.raw && current(); }
          catch { return false; }
        };
        if (canReopen()) return { kind: 'reopen', canReopen };
      }
      return { kind: 'blocked', message: blocked };
    }
    // Settle the parked match first. Its completion handlers can change what needs saving.
    if (retryPendingLeagueSave() || !current()) return failure;
    return saveIfChanged(getState()) && current() ? { kind: 'saved' } : failure;
  } catch (error) {
    console.warn('nrl-sim: quit checkpoint failed', error);
    return failure;
  }
}

function persistIfChanged(state: GameState, verifyPayload: boolean): boolean {
  const store = getStore();
  if (!store) return false;
  try {
    const slot = activeSlot;
    const namespace = careerNamespace();
    const installation = stateInstallation();
    const source = installation ? getState() : undefined;
    const current = (): boolean => (!source || getState() === source) && activeSlot === slot && careerNamespace() === namespace
      && stateInstallation() === installation && getStore() === store;
    const original = store.read(slot);
    if (!current()) return false;
    // Compare and write the same bytes without encoding a changed career twice.
    const payload = JSON.stringify(state);
    if (original === payload) reconcileRogueliteProfile(state, store.storage);
    else if (!persistSlot(store, slot, state, original, {payload, verifyPayload, current})) return false;
    if (!current()) return false;
    lastSaved = state;
    return true;
  } catch { return false; } // An unreadable or replaced slot cannot safely be used.
}

/**
 * Persist state to the active slot. Never throws: on QuotaExceededError or any
 * storage failure it emits a `ui:notify` danger and console.warns, leaving the
 * game playable in-memory. If no storage exists at all, it likewise warns.
 * Writes nothing while a week is held (QA finding 22): that state is half-ticked,
 * and the screens that save straight after a change (the Lineup, the squad's
 * focus, the fixture settings) are live while the rival round finishes. The
 * week's end saves their change with the rest. Nor after an import has replaced
 * the active slot: the page is on its way to the title screen to load it.
 */
export function save(state: GameState): void {
  saveActiveSlot(state, false);
}

function saveActiveSlot(state: GameState, skipIdentical: boolean): void {
  if (activeSaveProblem()) return;
  if (currentPendingSave()) { saveIfChanged(state); return; }
  // A write that says it succeeded without changing the slot must not advance our approval.
  if (persistSlot(getStore(), activeSlot, state, undefined, { skipIdentical, verifyPayload: true })) lastSaved = state;
}

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; outcome: 'valid' | 'repaired'; state: GameState; repairs: SaveRepair[] }
  | { status: 'corrupt' | 'future'; outcome: 'unrecoverable' | 'unsupported'; message: string };

/** Retry only from the durable active slot. */
export function retryRogueliteProfile(): boolean {
  const loaded = loadSlot();
  return loaded.status === 'ok' && reconcileRogueliteProfile(loaded.state, getStore()?.storage ?? null);
}

/** Read without changing the source, including legacy and future-version bytes. */
export function loadSlot(slot = activeSlot): LoadResult {
  return captureSlot(slot).result;
}

/**
 * A live-match record's fixture is this Classic career's own: no structural fixture identity
 * (Classic predates it), its week, its club playing, both clubs in its league.
 */
function classicOwnsMatch(raw: string, record: { season: number; week: number; homeId: string; awayId: string; competitionId?: string; fixtureId?: string }, decoded?: unknown): boolean {
  if (record.competitionId !== undefined || record.fixtureId !== undefined) return false;
  try {
    const career = (decoded ?? JSON.parse(raw)) as { season?: unknown; week?: unknown; clubId?: unknown; league?: { clubs?: unknown } };
    const clubs = Array.isArray(career.league?.clubs) ? career.league!.clubs as unknown[] : [];
    const ids = new Set(clubs.map((c) => (c as { id?: unknown } | null)?.id));
    return record.season === career.season && record.week === career.week
      && (record.homeId === career.clubId || record.awayId === career.clubId)
      && ids.has(record.homeId) && ids.has(record.awayId);
  } catch { return false; }
}

/**
 * Does anything belonging to `slot` hold League (non-Classic) data (#819)? Its keys are
 * the slot key, slot 1's legacy key, its meta and its live-match checkpoint. The slot key
 * and legacy key count when they hold a non-Classic payload; the meta when it does not
 * describe one of the Classic payloads (by checksum); the checkpoint when it is not a
 * Classic career's own fixture. Anything unreadable counts as League data. Read only.
 */
export function slotHasLeagueData(slot: number, known?: { raw: string; source: unknown }): boolean {
  const store = getStore();
  if (!store) return true;
  try {
    const storage = store.storage;
    const careers = [storage.getItem(slotKey(slot)), ...(slot === 1 ? [storage.getItem(LEGACY_SAVE_KEY)] : [])]
      .filter((raw): raw is string => raw !== null);
    const isClassic = (raw: string): boolean => raw === known?.raw ? isClassicSave(known.source) : isClassicSave(raw);
    if (careers.some((raw) => !isClassic(raw))) return true;
    const metaRaw = storage.getItem(saveMetaKey(slot));
    if (metaRaw !== null) {
      const meta = parseMeta(metaRaw);
      if (!meta || !careers.some((raw) => checksumOf(raw) === meta.checksum)) return true;
    }
    // The checkpoint lives where liveMatchRecord keeps it, which is the slot's storage outside tests.
    const matchStores = new Set([storage, inCareerNamespace(browserStorage())]);
    for (const where of matchStores) {
      const matchRaw = where?.getItem(liveMatchKey(slot)) ?? null;
      if (matchRaw === null) continue;
      const record = parseLiveMatch(matchRaw);
      if (!record || !careers.some((raw) => raw === known?.raw
        ? classicOwnsMatch(raw, record, known.source)
        : classicOwnsMatch(raw, record))) return true;
    }
    return false;
  } catch { return true; }
}

/**
 * A slot as the player sees it (#819): `captureSlot`, but a slot whose every key holds
 * nothing or only Classic data reads as empty. `raw` holds the original bytes so a
 * new League career can only replace the save the player saw, after archiving it. A
 * Classic career sharing its slot with League data stays occupied, so Start asks Start
 * over and Import passes it by, as main does for an occupied slot. Never throws.
 */
export function capturePlayerSlot(slot: number): { result: LoadResult; raw: string | null } {
  const { result, raw } = capturePlayerSource(slot);
  return { result, raw };
}

function capturePlayerSource(slot: number, original?: string | null): InspectedSource {
  const captured = captureSlotDetailed(slot, original);
  return captured.result.status === 'ok' && captured.raw !== null && isClassicSave(captured.source)
    && !slotHasLeagueData(slot, { raw: captured.raw, source: captured.source })
    ? { ...captured, result: { status: 'empty' } }
    : captured;
}

/** Continue's loader: a Classic career is never installed (#819), so its slot reads as empty. */
export function loadCareer(slot = activeSlot): LoadResult {
  const {result, raw} = captureSlot(slot);
  if (result.status !== 'ok' || raw === null) return result;
  const store = getStore();
  // Title inspection remains read-only. Promote a legacy slot only once the
  // player has opened it under its writer session, after classification and any
  // required source-preservation step succeeded.
  const original = JSON.parse(raw) as { version?: number };
  const classic = isClassicSave(original);
  if (store && !classic) {
    if (slot === 1 && canWriteSlot(1, careerNamespace())) store.migrateLegacy(legacy => legacy !== raw);
    const preserve = result.repairs.length > 0 || original.version !== SAVE_VERSION;
    setApproval(store, slot, { raw, preserve, classic });
  }
  reconcileRogueliteProfile(result.state, store?.storage ?? null);
  return classic ? { status: 'empty' } : result;
}

/** The status shown when replacing a club and the bytes authorized by that choice
 * come from one read. The writer compares them again after asynchronous setup. */
export function captureSlot(slot: number): { result: LoadResult; raw: string | null } {
  const captured = captureSlotDetailed(slot);
  return { raw: captured.raw, result: captured.result };
}

function captureSlotDetailed(slot: number, original?: string | null): InspectedSource {
  const store = getStore();
  try {
    if (!store) throw new Error('Storage unavailable');
    const raw = original === undefined ? store.read(slot) : original;
    if (raw === null) return { raw, result: { status: 'empty' } };
    const decoded = decodeSave(raw);
    const result = classifySlot(store, slot, raw, decoded);
    // #1663: a save that is there but cannot be used. Empty and repaired-and-loaded are not failures.
    if (result.status === 'corrupt' || result.status === 'future')
      noteSaveFailure({ operation: 'save_load', code: result.status === 'future' ? 'unsupported' : 'corrupt' });
    return { raw, source: decoded.source, result };
  } catch {
    noteSaveFailure({ operation: 'save_load', code: 'unreadable' });
    return { raw: null, result: { status: 'corrupt', outcome: 'unrecoverable', message: 'Storage could not be read. Your career has been kept.' } };
  }
}

function recoveryCandidate(state: GameState, loading: boolean): GameState {
  if (state.competitions?.leagueCareer) return state;
  const paid = hasExecutableCupRewards(state) || state.competitionRewards.length > 0;
  if (paid && (!hasStructuralCalendar(state) || careerNamespace() !== DEV_TEST_PREFIX))
    throw Error('Executable competition rewards require an activated League cup or the isolated developer calendar.');
  const recovered = recoverUnfinishableCompetitions(state);
  if (paid) return reconcileMatchEffects(recovered);
  return loading ? reconcileMatchIncome(recovered) : recovered;
}

function classifySlot(store: LocalSaveStore, slot: number, raw: string, decoded: DecodedSave): LoadResult {
  const res = decoded.result;
  if (!res.ok) return { status: res.reason, outcome: res.outcome, message: res.message };
  if (res.state.competitions?.individualChallenges?.length) {
    const live = parseLiveMatch(store.storage.getItem(liveMatchKey(slot)));
    // Another import can have staged a different club's match in this slot.
    // Only the current fixture can conflict with this career's pending decision.
    if (inconsistentChallengeReplay(res.state, live) && parkedLeagueFixture(res.state, live))
      return {status:'corrupt',outcome:'unrecoverable',message:CHALLENGE_REPLAY_PROBLEM};
  }
  if (!res.state.competitions?.leagueCareer && hasStructuralCalendar(res.state) && (careerNamespace() !== DEV_TEST_PREFIX || structuralPolicyProblem(res.state)))
    return { status: 'corrupt', outcome: 'unrecoverable', message: structuralPolicyProblem(res.state) ?? 'Competition prototypes require the isolated developer career.' };
  // An offered, qualified or entered competition can never finish on this calendar.
  // Close it here so a save that would freeze the week loads ready to advance.
  let state: GameState;
  try { state = recoveryCandidate(res.state,true); }
  catch (error) { return {status:'corrupt',outcome:'unrecoverable',message:error instanceof Error ? error.message : 'Invalid competition rewards.'}; }
  // A repaired state must not reach trusted memory until its exact source is
  // retained and verified by #522's preservation path. Persisting comes later.
  if (res.repairs.length) {
    // Title inspection does not install the state. Continue re-reads under the
    // slot lock and preserves this source before it reaches the game.
    if (canWriteSlot(slot, careerNamespace())) {
      try { store.keepCorrupt(raw, slot); }
      catch { return { status: 'corrupt', outcome: 'unrecoverable', message: 'Could not preserve the original. The repaired career was not loaded.' }; }
    }
  }
  return { status: 'ok', outcome: res.outcome, state, repairs: res.repairs };
}

/** Compatibility wrapper. Rejected careers stay in place and cannot be autosaved over. */
export function load(): GameState | null {
  const result = loadSlot();
  if (result.status === 'ok') {
    if (result.repairs.length) bus.emit('ui:notify', { text: result.repairs[0]!.notification, kind: 'info' });
    return result.state;
  }
  if (result.status !== 'empty') {
    console.warn('nrl-sim: corrupt save, ignoring');
    bus.emit('ui:notify', { text: result.message, kind: 'danger' });
    if (result.status === 'corrupt') {
      try {
        const store = getStore();
        const raw = store?.read(activeSlot);
        if (store && raw !== null && raw !== undefined) store.keepCorrupt(raw, activeSlot);
      } catch { /* source remains untouched, including when backup fails */ }
    }
  }
  return null;
}

/** Raw recovery bypasses parsing, migration and validation entirely. */
export function exportOriginalSave(slot: number): string | null {
  return getStore()?.read(slot) ?? null;
}

/** Earlier originals retained when an older save was upgraded. Never migrates. */
export function exportRecoverySaves(slot: number): string[] {
  const store = getStore();
  if (!store) return [];
  const originals = store.recovery(slot);
  if (slot === 1) {
    // Older builds kept one shared forensic copy. Also expose a different legacy
    // career shadowed by slot 1, without moving or rewriting either source.
    const legacy = store.storage.getItem(LEGACY_SAVE_KEY);
    const own = store.storage.getItem(slotKey(1));
    for (const raw of [store.storage.getItem(CORRUPT_SAVE_KEY), own !== null && own !== legacy ? legacy : null]) {
      if (raw !== null && !originals.includes(raw)) originals.push(raw);
    }
  }
  return originals;
}

export function downloadOriginalSave(slot: number, recoveryIndex?: number): void {
  try {
    const raw = recoveryIndex === undefined ? exportOriginalSave(slot) : exportRecoverySaves(slot)[recoveryIndex] ?? null;
    if (raw === null || typeof document === 'undefined') return;
    deliverFile(`career-slot-${slot}-${recoveryIndex === undefined ? 'original' : `recovery-${recoveryIndex + 1}`}.json`, raw, { onShareFailed: shareFailed });
  } catch {
    bus.emit('ui:notify', { text: 'Could not read the original save. It has been kept; try again when storage is available.', kind: 'danger' });
  }
}

/**
 * The slots exactly as main summarised them, for the commercial first-run record only
 * (#362): a loadable Classic career is listed, an unreadable one (a released v26 save,
 * say) is not, as on main. Read only.
 */
export function firstRunSlotSummaries(): SlotSummary[] {
  return summarise(undefined, false);
}

/** The slots whose visible save is a Classic career, for the title's notice. Read only. Never throws. */
export function classicSlots(): number[] {
  const store = getStore();
  if (!store) return [];
  const out: number[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    try {
      const raw = store.read(slot);
      if (raw !== null && isClassicSave(raw)) out.push(slot);
    } catch { /* unreadable is not Classic */ }
  }
  return out;
}

function careerKeysForSlot(slot: number): string[] {
  return slot === 1 ? [slotKey(slot), LEGACY_SAVE_KEY] : [slotKey(slot)];
}

function retiredPayloads(storage: StorageLike, slot: number): string[] {
  const raw = storage.getItem(retiredSaveKey(slot));
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed.every((entry) => typeof entry === 'string')) return parsed;
  // Also read the earlier layout where the key contained one unwrapped save.
  if (isRecord(parsed)) return [raw];
  throw new Error('Unreadable retired saves');
}

function writeRetiredPayloads(storage: StorageLike, slot: number, payloads: string[]): void {
  const key = retiredSaveKey(slot);
  const bytes = payloads.length ? JSON.stringify(payloads) : null;
  if (bytes === null) storage.removeItem(key);
  else storage.setItem(key, bytes);
  if (storage.getItem(key) !== bytes) throw new Error('Retired save write did not land');
}

/** Copy before replacing anything. Leave the playable slot intact until the normal write succeeds. */
function retireClassicSlot(storage: StorageLike, slot: number): boolean {
  const sources = careerKeysForSlot(slot).map((key) => storage.getItem(key))
    .filter((raw): raw is string => raw !== null && isClassicSave(raw));
  if (!sources.length) return false;
  const archived = retiredPayloads(storage, slot);
  const additions = [...new Set(sources)].filter((raw) => !archived.includes(raw));
  if (additions.length) {
    storage.removeItem(retiredNoticeKey(slot));
    writeRetiredPayloads(storage, slot, [...archived, ...additions]);
  }
  return true;
}

export const CLASSIC_ARCHIVE_UNCONFIRMED = 'Could not confirm the Classic archive on this iPhone. The original save was kept. Try again to replace it.';

const classicArchivePermission = Symbol('confirmed native Classic archive');
interface ClassicArchivePermission {
  readonly [classicArchivePermission]: true;
  readonly store: LocalSaveStore;
  readonly slot: number;
  readonly current: () => boolean;
}

function nativeClassicProtectionRequired(): boolean {
  return careerNamespace() === null && nativeCheckpointRequired();
}

function archivePermissionMatches(permission: ClassicArchivePermission | undefined, store: LocalSaveStore, slot: number): boolean {
  return permission?.[classicArchivePermission] === true && permission.store === store && permission.slot === slot && permission.current();
}

/** Wait only on the archive key, never on the whole mirror. The authorization
 *  becomes invalid if either source, the archive, the caller or the boot changes. */
async function prepareNativeClassicArchive(store: LocalSaveStore, slot: number, owns: () => boolean): Promise<ClassicArchivePermission | null> {
  try {
    const { storage } = store;
    const sources = careerKeysForSlot(slot).map(key => ({ key, raw: storage.getItem(key) }));
    const current = () => nativeClassicProtectionRequired() && getStore() === store && owns()
      && sources.every(({ key, raw }) => storage.getItem(key) === raw);
    if (!current() || !retireClassicSlot(storage, slot)) return null;
    const archiveKey = retiredSaveKey(slot), archive = storage.getItem(archiveKey);
    if (archive === null) return null;
    const confirmation = confirmNativeClassicArchive(storage, archiveKey, archive, current);
    if (await confirmation.result !== 'confirmed' || !confirmation.current()) return null;
    return { [classicArchivePermission]: true, store, slot, current: confirmation.current };
  } catch {
    return null;
  }
}

/** For intentional slots replaced by a newly prepared League career only. */
export function prepareClassicReplacement(slot: number, expectedOriginal: string | null, owns: () => boolean):
Promise<ClassicArchivePermission | null> | undefined {
  if (!nativeClassicProtectionRequired() || expectedOriginal === null || !isClassicSave(expectedOriginal)) return;
  const store = getStore();
  return store ? prepareNativeClassicArchive(store, slot, () => owns() && store.read(slot) === expectedOriginal) : Promise.resolve(null);
}

/** Run on entering the title, after the native mirror has restored its saves. */
function retireClassicNoticeForSlot(storage: StorageLike, slot: number): boolean {
  try {
    if (!retireClassicSlot(storage, slot) || storage.getItem(retiredNoticeKey(slot)) !== null) return false;
    storage.setItem(retiredNoticeKey(slot), '1');
    return true;
  } catch (err) {
    console.warn('nrl-sim: Classic save could not be archived, original kept', err);
    return classicSlots().includes(slot);
  }
}

export function retireClassicSaves(): boolean {
  const storage = getStore()?.storage;
  if (!storage) return false;
  let notice = false;
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    const retired = retireClassicNoticeForSlot(storage, slot);
    notice = notice || retired;
  }
  return notice;
}

/** Title-only variant that never edits a slot without its immediate writer lock. */
export async function retireClassicSavesForPlayer(current: () => boolean = () => true): Promise<boolean> {
  let notice = false;
  const storage = getStore()?.storage;
  if (!storage) return false;
  // A legacy Classic can be hidden behind a numbered League career. Scan
  // every source, then re-read any candidates under their slot lock.
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    try {
      if (!careerKeysForSlot(slot).some(key => isClassicSave(storage.getItem(key)))) continue;
    } catch { continue; }
    const result = await withSlotWriter(slot, careerNamespace(), () =>
      current() && storage === getStore()?.storage && retireClassicNoticeForSlot(storage, slot));
    const retired = 'value' in result && result.value;
    notice = notice || retired;
  }
  return notice;
}

export interface RetiredClassicSave {
  slot: number;
  raw: string;
  clubName: string;
  season: number;
  week: number;
}

export function listRetiredClassicSaves(): RetiredClassicSave[] {
  const storage = getStore()?.storage;
  if (!storage) return [];
  const saves: RetiredClassicSave[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    for (const raw of retiredPayloads(storage, slot)) {
      const { clubName, season, week } = JSON.parse(raw) as Partial<GameState>;
      saves.push({ slot, raw, clubName: clubName ?? 'Classic career', season: season ?? 0, week: week ?? 0 });
    }
  }
  return saves;
}

export function downloadRetiredClassicSave(archive: RetiredClassicSave): void {
  const storage = getStore()?.storage;
  if (!storage || typeof document === 'undefined') return;
  try {
    if (!retiredPayloads(storage, archive.slot).includes(archive.raw)) return;
    const filename = exportFilename(archive).replace(/\.json$/, `-classic-slot-${archive.slot}.json`);
    deliverFile(filename, archive.raw, { onShareFailed: shareFailed });
  } catch {
    bus.emit('ui:notify', { text: 'Could not read the retired save.', kind: 'danger' });
  }
}

/** Remove the selected archive and any identical source still in its original slot. */
export function deleteRetiredClassicSave({ slot, raw }: RetiredClassicSave): boolean {
  if (!canWriteSlot(slot, careerNamespace())) return false;
  const store = getStore();
  if (!store) return false;
  const { storage } = store;
  try {
    const payloads = retiredPayloads(storage, slot);
    if (!payloads.includes(raw)) return true;
    const sources = careerKeysForSlot(slot).filter((key) => storage.getItem(key) === raw);
    if (sources.length) {
      store.flush();
      const meta = parseMeta(storage.getItem(saveMetaKey(slot)));
      if (meta?.checksum === checksumOf(raw)) storage.removeItem(saveMetaKey(slot));
      const match = parseLiveMatch(storage.getItem(liveMatchKey(slot)));
      if (match && classicOwnsMatch(raw, match)) storage.removeItem(liveMatchKey(slot));
    }
    for (const key of sources) {
      storage.removeItem(key);
      if (storage.getItem(key) !== null) return false;
    }
    storage.removeItem(retiredNoticeKey(slot));
    if (storage.getItem(retiredNoticeKey(slot)) !== null) return false;
    writeRetiredPayloads(storage, slot, payloads.filter((payload) => payload !== raw));
    return true;
  } catch {
    return false;
  }
}

/** Delete a slot (leaves CORRUPT_KEY intact) and the live-match record beside it. */
export function deleteSlot(slot: number, classicArchive?: ClassicArchivePermission, current?: () => boolean): void {
  if (!canWriteSlot(slot, careerNamespace())) throw new Error(`Slot ${slot} is open in another tab. Close the other tab, then retry.`);
  const store = getStore();
  if (store) {
    if (!preserveRogueliteRewards(store, store.read(slot))) throw new Error(PENDING_PROFILE_REWARD);
    if (retireClassicSlot(store.storage, slot) && nativeClassicProtectionRequired()
      && !archivePermissionMatches(classicArchive, store, slot)) throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
    // Profile retries and Classic retirement can touch storage after confirmation.
    if (current && !current()) throw new Error('The slot changed. Review it and try deleting again.');
    store.remove(slot);
    setApproval(store, slot, null);
    forgetCoachMilestones(store, slot);
    // The record lives in localStorage next to the slot. Drop it there, and on the
    // injected store too when a test is not using the real localStorage.
    store.removeLiveMatch(slot);
  }
  clearLiveMatch(slot);
}

/** Exact storage state authorized by the player's delete confirmation. */
export interface DeleteSlotTarget {
  readonly slot: number;
  /** True only while the captured career, namespace, metadata and parked record are unchanged. */
  readonly current: () => boolean;
}

/** Capture the bytes currently represented by a rendered slot card, without parsing or repairing them. */
export function captureDeleteSlotTarget(slot: number): DeleteSlotTarget | null {
  return captureDeleteSnapshot(slot)?.target ?? null;
}

function captureDeleteSnapshot(slot: number) {
  const store = getStore();
  if (!store) return null;
  const namespace = careerNamespace();
  const keys = [...careerKeysForSlot(slot), saveMetaKey(slot), liveMatchKey(slot)];
  try {
    // Settle any pending save metadata so its own flush cannot invalidate this target.
    if (canWriteSlot(slot, namespace)) store.flush();
    const values = new Map(keys.map(key => [key, store.storage.getItem(key)] as const));
    const original = values.get(slotKey(slot)) ?? values.get(LEGACY_SAVE_KEY) ?? null;
    const current = (): boolean => {
      if (getStore() !== store || careerNamespace() !== namespace) return false;
      try { return keys.every(key => store.storage.getItem(key) === values.get(key)); }
      catch { return false; }
    };
    // The title itself can promote the classified legacy bytes. Update only
    // those two expected keys, never adopt other pending changes on the slot.
    const promoted = () => {
      values.set(slotKey(1), original);
      values.set(LEGACY_SAVE_KEY, null);
    };
    return { target: { slot, current }, original, promoted };
  } catch {
    return null;
  }
}

/** General slot deletion preserves Classic archives, unlike intentional Delete in the archive list. */
export function deleteSlotForPlayer(slot: number, target = captureDeleteSlotTarget(slot), owns: () => boolean = () => true): void | Promise<void> {
  const current = () => target?.slot === slot && owns() && target.current();
  if (!current())
    throw new Error('The slot changed. Review it and try deleting again.');
  const store = getStore();
  const hasClassic = store && nativeClassicProtectionRequired() && careerKeysForSlot(slot).some(key => {
    const raw = store.storage.getItem(key);
    return raw !== null && isClassicSave(raw);
  });
  if (!hasClassic || !store) return deleteSlot(slot, undefined, current);
  return prepareNativeClassicArchive(store, slot, current).then(archive => {
    if (!archive) throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
    if (!archive.current() || !current()) throw new Error('The slot changed. Review it and try deleting again.');
    deleteSlot(slot, archive, current);
  });
}

/** Remove the active slot's save. */
export function clearSave(): void {
  deleteSlot(activeSlot);
}

/** Presence check for the active slot (or `slot`). A corrupt save still reads as
 *  present here; load() is where corruption is handled. */
export function hasSave(slot: number = activeSlot): boolean {
  const store = getStore();
  if (!store) return false;
  try {
    if (canWriteSlot(1, careerNamespace()) && loadSlot(1).status === 'ok') store.migrateLegacy(isClassicSave);
    return store.read(slot) !== null;
  } catch { return true; } // unreadable is occupied, never a fresh developer career
}

// ── Export / import ──────────────────────────────────────────────────────────

/**
 * The snapshot Export may write while a week is held: the state save() last
 * landed, when it is this week. Null when nothing has landed, or the last
 * landing was another week (the week-start write failed, so the object still
 * in memory is not this kick-off).
 */
function heldWeekSnapshot(): GameState | null {
  if (!weekHeld() || !lastSaved) return null;
  const now = getState();
  if (lastSaved.season !== now.season || lastSaved.week !== now.week || currentRound(lastSaved) !== currentRound(now)) return null;
  if (hasStructuralCalendar(now)) {
    if (!hasStructuralCalendar(lastSaved)) return null;
    // The player's game can be complete while the grouped rival hold is pending.
    // Compare slot identity independently of played status, never half-ticked state.
    const identities = (s: GameState): Fixture[] => s.competitions!.instances.filter(i => i.season === s.season)
      .flatMap(instance => instance.fixtures.filter(f => f.slot === s.week && (f.homeId === s.clubId || f.awayId === s.clubId))
        .map(fixture => fixtureBridge({ instance, fixture })));
    const before = identities(lastSaved);
    const current = identities(now);
    if (before.length !== current.length || before.some((f, index) => !sameFixtureIdentity(f, current[index]!))) return null;
  }
  return lastSaved;
}

/**
 * Serialise a state to the export file format (plain state JSON).
 * A held week is half-ticked in memory (training, wages and the match seed
 * already applied) and must not be the file: the file is the week-start save,
 * plus the live-match record so an import resumes that match instead of
 * replaying the week on top of itself. With no snapshot for this week the
 * caller (downloadSave) refuses; this falls back to `state` only then.
 */
export function exportSave(state: GameState): string {
  return saveExport(state).text;
}

interface SaveExport { text: string; state: GameState; notice?: string }

function saveExport(state: GameState): SaveExport {
  const checkpoint = currentPendingSave() ?? failedIntervalCheckpoint() ?? activePaidCupCheckpoint();
  if (checkpoint) return recoveryExport(checkpoint);
  if (awaitingCampReplay(state)) return recoveryExport({source:state,slot:getActiveSlot(),namespace:careerNamespace()});
  const snap = heldWeekSnapshot();
  const live = snap ? readLiveMatch() : null;
  const payload = live ? { ...snap, [LIVE_MATCH_EXPORT_FIELD]: live } : (snap ?? state);
  return {text: JSON.stringify(payload, null, 2), state: snap ?? state, ...(snap ? {notice: EXPORT_HELD_TEXT} : {})};
}

/** Export only a checkpoint belonging to this interval and its saved match.
 * The actual replay rechecks its computed seed and engine compatibility. */
function recoveryExport(checkpoint: IntervalCheckpoint): SaveExport {
  if (!sameDestination(checkpoint)) throw new Error('The recovery slot changed.');
  const store = getStore();
  const original = store?.read(checkpoint.slot);
  if (!store || original == null) throw new Error('The saved interval is unavailable.');
  const saved: GameState = JSON.parse(original);
  if (JSON.stringify(saved) !== JSON.stringify(checkpoint.source)) throw new Error('The saved interval changed.');
  const rawMatch = store.storage.getItem(liveMatchKey(checkpoint.slot));
  if (rawMatch === null) return {text: original, state: saved, notice: 'Exported the saved checkpoint from the start of the week.'};
  const live: unknown = JSON.parse(rawMatch);
  // The kickoff hook may have drawn a due round from the checkpoint's previous
  // scores. Recreate its fixture identities without changing the exported bytes.
  const kickoff = checkpoint.namespace === DEV_TEST_PREFIX && !saved.competitions?.leagueCareer && hasExecutableCupRewards(saved)
    ? prepareOpenCup(prepareDivisionFinals(saved)) : saved;
  if (!isLiveMatchRecord(live) || live.season !== saved.season || live.week !== saved.week ||
    !currentCalendarFixtures(kickoff).some(({instance, fixture}) =>
      live.competitionId === instance.id && live.fixtureId === fixture.id && live.slot === fixture.slot &&
      live.round === fixture.round && live.homeId === fixture.homeId && live.awayId === fixture.awayId &&
      (fixture.homeId === saved.clubId || fixture.awayId === saved.clubId)))
    throw new Error('The saved match does not belong to this checkpoint.');
  return {text: JSON.stringify({...saved, [LIVE_MATCH_EXPORT_FIELD]: live}, null, 2), state: saved,
    notice: 'Exported the saved checkpoint from the start of the week with its parked match.'};
}

export type ImportResult = MigrateResult | { ok: false; message: string };

/** Validate + migrate imported text. Never throws, never touches storage. */
export function importSave(text: string): MigrateResult {
  return parseSave(text);
}

// ── Names file (#398) ───────────────────────────────────────────────────────
// Every player's and club's name in a career, as a small JSON file the player
// keeps and applies to another save of the same career (ids match). Local only:
// the game never ships one. It is not a save: nothing else in the state is in it.

/** The names file: player id → name, club id → name and kit colours. */
export interface NamesFile {
  players: Record<string, string>;
  clubs: Record<string, { name: string; colors: [string, string] }>;
}

/** Every name in the career as a names file. Pure. */
export function namesFile(state: GameState): NamesFile {
  const players: Record<string, string> = {};
  for (const p of allPlayers(state)) players[p.id] = p.name;
  const clubs: NamesFile['clubs'] = {};
  for (const c of state.league.clubs) {
    clubs[c.id] = { name: c.id === state.clubId ? state.clubName : c.name, colors: [c.colors[0], c.colors[1]] };
  }
  return { players, clubs };
}

/** Serialise the career's names to the names file's text. */
export function exportNames(state: GameState): string {
  return JSON.stringify(namesFile(state), null, 2);
}

export type NamesImportResult =
  | { ok: true; patch: Partial<GameState> | null; players: number; clubs: number }
  | { ok: false; message: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Read a names file against `state`: the patch that applies it, and how many
 * players and clubs it renames. All or nothing: a file that isn't a names file,
 * a name that breaks the rename rule or colours that don't read apart refuse the
 * whole file. Ids from another career are skipped unread; a file with none of this
 * career's ids is refused. A name already in the save passes as it is (a club
 * named before the rule, up to 32 characters). Your own club's colours stay.
 * Pure: never throws, never touches state or storage.
 */
export function importNames(state: GameState, text: string): NamesImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, message: 'this is not a names file.' }; }
  if (!isRecord(raw) || !isRecord(raw.players) || !isRecord(raw.clubs)) return { ok: false, message: 'this is not a names file.' };

  const current = new Map(allPlayers(state).map((p) => [p.id, p.name]));
  const players = new Map<string, string>();
  for (const [id, value] of Object.entries(raw.players)) {
    if (typeof value !== 'string') return { ok: false, message: `player ${id} has no name.` };
    if (!current.has(id) || value === current.get(id)) continue;
    const check = cleanName(value);
    if (!check.ok) return { ok: false, message: `"${value.slice(0, 32)}": ${check.why.toLowerCase()}.` };
    players.set(id, check.name);
  }

  const known = new Map(state.league.clubs.map((c) => [c.id, c]));
  const clubs = new Map<string, ClubEdit>();
  let matched = Object.keys(raw.players).filter((id) => current.has(id)).length;
  for (const [id, value] of Object.entries(raw.clubs)) {
    if (!isRecord(value) || typeof value.name !== 'string') return { ok: false, message: `club ${id} has no name.` };
    const club = known.get(id);
    if (!club) continue; // another career's club: skipped, whatever it holds
    if (value.colors !== undefined && !validClubColors(value.colors)) return { ok: false, message: `${value.name.slice(0, 32)}'s colours don't read apart.` };
    matched++;
    const own = id === state.clubId;
    const name = value.name === (own ? state.clubName : club.name) ? null : cleanName(value.name);
    if (name && !name.ok) return { ok: false, message: `"${value.name.slice(0, 32)}": ${name.why.toLowerCase()}.` };
    const colors = !own && value.colors !== undefined ? value.colors as [string, string] : null;
    const recolour = colors !== null && (colors[0] !== club.colors[0] || colors[1] !== club.colors[1]);
    if (!name && !recolour) continue;
    clubs.set(id, { name: name ? name.name : club.name, ...(colors ? { colors } : {}) });
  }
  if (matched === 0) return { ok: false, message: 'none of these names belong to this career.' };

  const playerPatch = renamePlayersPatch(state, players);
  const clubPatch = renameClubsPatch(playerPatch ? { ...state, ...playerPatch } : state, clubs);
  const patch = playerPatch || clubPatch ? { ...playerPatch, ...clubPatch } : null;
  return { ok: true, patch, players: players.size, clubs: clubs.size };
}

/** The names file's suggested filename. */
export function exportNamesFilename(state: GameState): string {
  return exportFilename(state).replace(/\.json$/, '-names.json');
}

/**
 * Suggested filename for an exported save, led by the brand's slug (#363). Import
 * reads the file's content, never its name, so a file from before a rename still loads.
 */
export function exportFilename(state: Pick<GameState, 'clubName' | 'season' | 'week'>): string {
  const club = String(state.clubName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${BRAND.exportSlug}-${club || 'save'}-s${state.season}w${state.week}.json`;
}

/** What Export says when the week is held and no week-start save landed. */
export const EXPORT_HELD_FAILED_TEXT = "Couldn't export: this week is mid-match and its save didn't land.";

/** What Export says when the file is the kick-off save plus the parked match. */
export const EXPORT_HELD_TEXT = 'Exported the save from the start of this week, with the match to resume. A change made since kick-off is kept if you finish the match.';

/** What an export says when the iOS share sheet would not open (storage/native.ts). */
export const SHARE_FAILED_TEXT = "Couldn't open the share sheet to export. Your save is unchanged; try again.";
const shareFailed = (): void => bus.emit('ui:notify', { text: SHARE_FAILED_TEXT, kind: 'danger' });

/** Browser: download the state as a JSON file (the iOS app: the share sheet). No-op outside a browser. */
export function downloadSave(state: GameState): void {
  if (weekHeld() && !activePaidCupCheckpoint() && !heldWeekSnapshot()) {
    bus.emit('ui:notify', { text: EXPORT_HELD_FAILED_TEXT, kind: 'danger' });
    return;
  }
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  let file: SaveExport;
  try { file = saveExport(state); }
  catch (error) {
    if (!failedIntervalProblem() && !pendingLeagueSaveProblem() && !activePaidCupCheckpoint()) throw error;
    bus.emit('ui:notify', {text: 'Could not verify the saved week and its match for export. The recovery data has been kept.', kind: 'danger'});
    return;
  }
  const notice = file.notice;
  deliverFile(exportFilename(file.state), file.text, {
    onShareFailed: shareFailed,
    ...(notice ? { onDelivered: () => bus.emit('ui:notify', { text: notice, kind: 'info' }) } : {}),
  });
}

/** Browser: open a file picker and resolve with the chosen file's text (null if
 *  cancelled or unreadable). */
export function pickSaveFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) { resolve(null); return; }
      file.text().then(resolve, () => resolve(null));
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Browser: download the career's names file (#398). No-op outside a browser. */
export function downloadNames(state: GameState): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  deliverFile(exportNamesFilename(state), exportNames(state), {
    onShareFailed: shareFailed,
    onDelivered: () => bus.emit('ui:notify', { text: 'Names exported.', kind: 'success' }),
  });
}

/**
 * Apply a names file's text to the game being played and save it. Notifies
 * either way (the news keeps it), and returns what it said so an open dialog
 * can say it too; a refused file changes nothing.
 */
export function applyNamesFile(text: string): { ok: boolean; text: string } {
  if (awaitingCampReplay(getState())) return {ok:false,text:'Resume the saved match before changing names.'};
  const res = importNames(getState(), text);
  const say = (ok: boolean, msg: string, kind: 'success' | 'info' | 'danger'): { ok: boolean; text: string } => {
    bus.emit('ui:notify', { text: msg, kind });
    return { ok, text: msg };
  };
  if (!res.ok) return say(false, `Names not imported: ${res.message}`, 'danger');
  if (!res.patch) return say(true, 'Every name already matches this file.', 'info');
  if (res.patch.clubName !== undefined && !keepGrandfathered(getState(), res.patch.clubName)) return say(false, RENAME_UNSAVED_TEXT, 'danger');
  setState(res.patch);
  save(getState());
  const n = (v: number, one: string): string => `${v} ${one}${v === 1 ? '' : 's'}`;
  return say(true, `Names imported: ${n(res.players, 'player')}, ${n(res.clubs, 'club')}.`, 'success');
}

/**
 * Validate imported text, write it to `slot`, and replace that slot's live-match
 * record with the one in the file (or clear a stale one). No toast. An empty
 * message means the write itself failed and already notified.
 */
type PreparedSaveImport = {
  confirm: () => Promise<ClassicArchivePermission | null> | undefined;
  install: (classicArchive?: ClassicArchivePermission) => ImportResult;
};

function prepareSaveImport(text: string, slot: number, leaseValid: () => boolean = () => true): ImportResult | PreparedSaveImport {
  // Record shape is validated here; absent/malformed engine identities remain
  // eligible for matchday's week-start restart after the career is installed.
  const peeled = peelLiveMatchExport(text);
  if (peeled.bad) return { ok: false, message: 'the match in this file could not be read.' };
  const res = importSave(peeled.text);
  if (!res.ok) return res;
  if (isClassicSave(peeled.text)) return { ok: false, message: CLASSIC_RETIRED_TEXT };
  if (peeled.live && !savedCardsBelong(peeled.live, res.state)) return { ok: false, message: 'This match uses cards from a different career.' };
  if (inconsistentChallengeReplay(res.state,peeled.live)) return {ok:false,message:CHALLENGE_REPLAY_PROBLEM};
  if (!res.state.competitions?.leagueCareer && hasStructuralCalendar(res.state) && careerNamespace() !== DEV_TEST_PREFIX) return { ok: false, message: 'Competition prototypes can only be imported into the isolated developer career.' };
  if (hasStructuralCalendar(res.state)) {
    const policy = structuralPolicyProblem(res.state);
    if (policy) return { ok: false, message: policy };
  }
  let recovered: GameState;
  try { recovered = recoveryCandidate(res.state,false); }
  catch (error) { return {ok:false,message:error instanceof Error ? error.message : 'Invalid competition rewards.'}; }
  const installed = recovered === res.state ? res : { ...res, state: recovered };
  const store = getStore(), installation = stateInstallation(), namespace = careerNamespace(), sourceSlot = activeSlot;
  const source = installation ? getState() : undefined;
  const current = () => leaseValid() && getStore() === store && stateInstallation() === installation && careerNamespace() === namespace
    && activeSlot === sourceSlot && (!source || getState() === source);
  const {result: destinationStatus, raw: expectedOriginal} = captureSlot(slot);
  if (destinationStatus.status !== 'empty' && destinationStatus.status !== 'ok') return { ok: false, message: 'Destination needs recovery before replacement.' };
  if (!current()) return { ok: false, message: 'The career changed during import.' };
  const stillOwns = () => current() && (store?.read(slot) ?? null) === expectedOriginal;
  return {
    confirm: () => prepareClassicReplacement(slot, expectedOriginal, stillOwns),
    install: classicArchive => {
      try { if (!stillOwns()) return { ok: false, message: 'The career changed during import.' }; }
      catch { return { ok: false, message: 'Destination needs recovery before replacement.' }; }
      // Repaired/historical imports retain both the exact incoming file (including
      // its match envelope) and the occupied destination before any installation.
      if (res.repairs.length || JSON.parse(peeled.text).version !== SAVE_VERSION) {
        try {
          const store = getStore();
          if (!store || savesLocked) throw new Error('Storage unavailable');
          const destination = store.read(slot);
          if (destination !== null && !parseSave(destination).ok) return { ok: false, message: 'Destination needs recovery before replacement.' };
          store.keepCorrupt(text, slot);
          if (destination !== null) store.keepCorrupt(destination, slot);
        } catch { return { ok: false, message: 'Could not preserve originals. Import was not installed.' }; }
      }
      const verify = !!installed.state.competitions?.leagueCareer || hasExecutableCupRewards(installed.state) || installed.state.competitionRewards.length > 0;
      if (verify) {
        const options = {verifyPayload: true, current, replace: true, classicArchive, parkedMatch: peeled.live ? JSON.stringify(peeled.live) : null};
        if (!persistSlot(store,slot,installed.state,expectedOriginal,options))
          return {ok: false, message: 'Could not save the career and its match. Check storage and retry the import.'};
        recordCareerReplacement(slot, namespace, installation);
        forgetCoachMilestones(store, slot);
        return installed;
      }
      if (!writeSlot(slot, installed.state, expectedOriginal, false, classicArchive)) return { ok: false, message: '' };
      if (peeled.live) {
        if (!writeLiveMatch(peeled.live, slot)) clearLiveMatch(slot);
      } else {
        clearLiveMatch(slot);
      }
      recordCareerReplacement(slot, namespace, installation);
      return installed;
    },
  };
}

/** Synchronous import for non-app callers. Native Classic replacement fails closed here. */
export function installImportedSave(text: string, slot: number): ImportResult {
  const prepared = prepareSaveImport(text, slot);
  return 'install' in prepared ? prepared.install() : prepared;
}

/** Same validation and installation, with a native archive barrier only when needed. */
export function installImportedSaveForPlayer(text: string, slot: number, leaseValid: () => boolean = () => true): ImportResult | Promise<ImportResult> {
  const prepared = prepareSaveImport(text, slot, leaseValid);
  if (!('install' in prepared)) return prepared;
  const pending = prepared.confirm();
  return pending ? pending.then(archive => archive ? prepared.install(archive) : { ok: false, message: CLASSIC_ARCHIVE_UNCONFIRMED }) : prepared.install();
}

/**
 * Validate imported text and write it to `slot`. Notifies the player either way.
 * Returns the imported state on success, else null (storage left unchanged when
 * the file itself is refused).
 */
export function importIntoSlot(text: string, slot: number): GameState | null {
  return reportImportedSave(installImportedSave(text, slot), slot);
}

export function importIntoSlotForPlayer(text: string, slot: number, showWeeklyNotice?: (message: string) => void): GameState | null | Promise<GameState | null> {
  const finish = (result: ImportResult) => {
    // The Settings sheet covers the ordinary notification lane. Keep the
    // directions for reopening a weekly file in the sheet that chose it.
    if (!result.ok && result.message === WEEKLY_IMPORT_NOTICE && showWeeklyNotice) {
      showWeeklyNotice(result.message);
      return null;
    }
    return reportImportedSave(result, slot);
  };
  const res = installImportedSaveForPlayer(text, slot);
  return res instanceof Promise ? res.then(finish) : finish(res);
}

function reportImportedSave(res: ImportResult, slot: number): GameState | null {
  if (!res.ok) {
    if (res.message) bus.emit('ui:notify', { text: res.message === CLASSIC_RETIRED_TEXT ? CLASSIC_RETIRED_TEXT : `Import failed: ${res.message}`, kind: 'danger' });
    return null;
  }
  bus.emit('ui:notify', { text: res.repairs.length ? res.repairs[0]!.notification : `Save imported into slot ${slot}`, kind: 'success' });
  return res.state;
}

// ── Autosave ────────────────────────────────────────────────────────────────

/** The page events enableAutosave listens on; tests pass stand-ins (Node has neither). */
type PageTransition = { isTrusted?: boolean; persisted?: boolean };
interface PageEvents {
  doc?: { visibilityState?: string; addEventListener(type: string, fn: () => void): void; removeEventListener(type: string, fn: () => void): void };
  win?: {
    addEventListener(type: string, fn: (event?: PageTransition) => void): void;
    removeEventListener(type: string, fn: (event?: PageTransition) => void): void;
    location?: { reload(): void };
  };
}

const WEEK_START_HOOK = 'autosave-week-start';

/**
 * Subscribe to 'week:advanced' and persist the settled post-tick state (the §5
 * pipeline emits this at step 8, after the step-7 autosave hook, so the state is
 * fully settled). Also persist when the page is hidden or unloaded (QA finding 21):
 * a change made between weeks (a hire, a build, a signing, the kit) was kept only
 * until the next week's save, so a phone that dropped the tab lost it. Never while
 * a week is held, nor after an import has replaced the active slot (save() writes
 * nothing then; a held week's next load replays it from its start), so a change
 * not yet saved is also saved as each week starts. Returns the unsubscribe
 * closure for teardown/tests.
 */
export function enableAutosave(page: PageEvents = {
  ...(typeof document !== 'undefined' ? { doc: document } : {}),
  ...(typeof window !== 'undefined' ? { win: window } : {}),
}): () => void {
  // A protected settlement may already have saved the week. Phones can also send
  // both hidden and pagehide. Check ownership before skipping identical bytes.
  const saveIfDifferent = (): void => saveActiveSlot(getState(), true);
  const offWeek = bus.on('week:advanced', saveIfDifferent);
  // A held week (the live match, the rival round) is never written, so a change made since the
  // last save is saved as the next week starts, before its first hook: a tab that dies mid-match
  // comes back at the week's start with the change, and the live-match record still matches it.
  registerTickHook(WEEK_START_HOOK, TICK_ORDER.weekStart, () => { if (getState() !== lastSaved) save(getState()); }, { trials: true });
  let releasedForPagehide = false;
  // Browsers differ in the order of window listeners at pagehide. Checkpoint
  // the match and career in one callback while this page still owns the slot.
  const checkpoint = (): void => {
    if (releasedForPagehide) return;
    try { bus.emit('match:save-progress', undefined); }
    catch (error) { console.warn('nrl-sim: could not save match progress', error); }
    saveIfDifferent();
  };
  const onVisibility = (): void => { if (page.doc?.visibilityState === 'hidden') checkpoint(); };
  const onPagehide = (event?: PageTransition): void => {
    try { checkpoint(); }
    finally {
      flushSaveMeta();
      if (event?.isTrusted) {
        releaseAllSlotWriterLeases();
        releasedForPagehide = true;
      }
    }
  };
  const onPageshow = (event?: PageTransition): void => {
    if (event?.persisted && releasedForPagehide) page.win?.location?.reload();
  };
  page.doc?.addEventListener('visibilitychange', onVisibility);
  page.win?.addEventListener('pagehide', onPagehide);
  page.win?.addEventListener('pageshow', onPageshow);
  return () => {
    offWeek();
    unregisterTickHook(WEEK_START_HOOK);
    page.doc?.removeEventListener('visibilitychange', onVisibility);
    page.win?.removeEventListener('pagehide', onPagehide);
    page.win?.removeEventListener('pageshow', onPageshow);
  };
}
