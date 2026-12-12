// #541: fixed-workload player development measurement, with no career/store writes.
// #964 adds the club loop's drill setups: the matchday 13's growth from XP and drills.
// #1000 adds missions: the same setups for a squad of 17, with and without them.
import { PROGRESSION } from '../config';
import { AU_CAREER_PROFILE } from '../content/career/au';
import { openClubLoop, type ClubLoopState, type GameState, type PlacedFacility, type Player } from '../core/state';
import { DRILLS, drillDef } from '../data/drills';
import { FACILITY_CATALOG, weeklyProduction, type ClubCurrency, type FacilityDefId } from '../data/facility';
import { MISSIONS, type MissionId } from '../data/missions';
import { generatePlayerAround, overallRating, POSITION_GROUPS, shownStats } from '../data/player';
import { runMatch } from '../match/league/match';
import { STANDARD_POSITIONS, teamSheetFromSquad } from '../match/league/sheets';
import type { MatchResult, TeamSheet } from '../sim/events';
import { agePlayer } from '../systems/aging';
import { applyDrill, canAfford, drillBlock, drillGain, drillUnlocked, previewDrill, type DrillClub, type DrillPreview } from '../systems/drills';
import { settleMissionOffers } from '../systems/missionOffers';
import { applyMission, missionOptionBlock, type MissionPreview } from '../systems/missions';
import { createCeilings, potentialStars } from '../systems/potential';
import { foldEvents, playerOfTheMatch } from '../systems/stats';
import { applyMatchXp, facilityXpMultiplier, injuryRecoveryPerWeek, spendByFocus, trainWeek } from '../systems/training';
import { makeRng } from '../utils/rng';
import { chooseMissionPlayer, MISSION_PRIORITY } from './personas/missions';

export const DEFAULT_PROGRESSION_REPORT_SEED = 541;
const YEARS = 3;
const AGE_GROUPS = [{ label: 'young', age: 19 }, { label: 'peak', age: 25 }, { label: 'veteran', age: 31 }] as const;
const POTENTIAL_GROUPS = [{ label: 'low', fraction: 1 / 8 }, { label: 'mid', fraction: 1 / 2 }, { label: 'high', fraction: 7 / 8 }] as const;
const HEADROOM_SAMPLE = 64;
const FOCAL_NAME = 'Progression Prospect';
/** The four interchange players that make the starting nine a matchday 13 for the drill setups. */
const BENCH_POSITIONS = ['prop', 'second-row', 'lock', 'centre'] as const satisfies readonly Player['position'][];

type Setup = 'none' | 'good' | 'maxed';
type Age = typeof AGE_GROUPS[number]['label'];
type Potential = typeof POTENTIAL_GROUPS[number]['label'];
type DrillSetup = 'none' | 'paddock' | 'level 1' | 'level 3';

function place(defIds: readonly FacilityDefId[], level: PlacedFacility['level']): PlacedFacility[] {
  return defIds.map((defId, i) => ({ defId, level, id: `qa-${defId}`, x: i % 3 * 3, y: Math.floor(i / 3) * 3 }));
}

const facilitiesBySetup = () => [
  { setup: 'none', facilities: [] },
  { setup: 'good', facilities: place(['trainingPaddock', 'weightsRoom'], 2) },
  { setup: 'maxed', facilities: place(Object.values(FACILITY_CATALOG).filter(def => def.training).map(def => def.id), 3) },
] satisfies { setup: Setup; facilities: PlacedFacility[] }[];

// Every building that makes a currency. Since Stage 2 (#986) the Canteen,
// Grandstand and Sponsor Board make Snags; drills don't spend them, and the
// supporters' share of Snags is left out of this drills report (#989 covers Snags).
const PRODUCING = Object.values(FACILITY_CATALOG).filter(def => def.production).map(def => def.id);

const drillSetups = () => [
  { setup: 'none', facilities: [] },
  { setup: 'paddock', facilities: place(['trainingPaddock'], 1) },
  { setup: 'level 1', facilities: place(PRODUCING, 1) },
  { setup: 'level 3', facilities: place(PRODUCING, 3) },
] satisfies { setup: DrillSetup; facilities: PlacedFacility[] }[];

interface DrillSeason {
  season: number;
  made: Record<ClubCurrency, number>;
  sessions: number;
  /** Shown-stat points the 13 gained from XP and from drills this season. */
  xpPoints: number;
  drillPoints: number;
  /** What the sessions would give at the full +0.50 for three 25-year-olds with room. */
  fullRatePoints: number;
}

interface DrillRow {
  setup: DrillSetup;
  buildings: { defId: FacilityDefId; level: PlacedFacility['level'] }[];
  weekly: Record<ClubCurrency, number>;
  seasons: DrillSeason[];
}

interface MatchReceipt {
  slot: number;
  kind: 'trial' | 'regular';
  seed: number;
  tries: number;
  lineBreaks: number;
  playerOfMatch: boolean;
}

interface PlayedMatch {
  receipt: MatchReceipt;
  result: MatchResult;
}

interface Year {
  season: number;
  age: number;
  level: number;
  gained: number;
  xpTowardNextLevel: number;
  unspentPoints: number;
  stats: Player['stats'];
  overall: number;
  overallChange: number;
}

interface ProgressionRow {
  ageGroup: Age;
  potential: Potential;
  setup: Setup;
  playerId: string;
  initialAge: number;
  initialStats: Player['stats'];
  statCeilings: Player['ceilings'];
  initialOverall: number;
  ceilingOverall: number;
  potentialStars: number;
  weeksToFirstLevel: number | null;
  years: Year[];
  overallChange: number;
}

export interface ProgressionReport {
  schema: 3;
  seed: number;
  profile: string;
  position: Player['position'];
  weeksPerSeason: number;
  trialStartsPerSeason: number;
  regularStartsPerSeason: number;
  facilities: { setup: Setup; training: { defId: FacilityDefId; level: PlacedFacility['level'] }[]; xpMultiplier: number }[];
  workload: { season: number; matches: MatchReceipt[] }[];
  rows: ProgressionRow[];
  /** #964: the matchday 13 over the same three seasons, XP without the building bonus plus drills. */
  drills: DrillRow[];
  moonBoot: ReturnType<typeof runMoonBootSetup>;
  /** #1000: the drill setups for a squad of 17 (the 13 and four reserves), without and with missions. */
  missions: MissionRow[];
}

const ceilingOverall = (p: Player): number => shownStats(p.position).reduce((sum, stat) => sum + p.ceilings[stat]!, 0) / 4;

// Choose natural headroom tiers *within* each age's creation bands using equal
// starting stats. No synthetic ceilings and no accidental Workhorse/Young Gun
// XP multiplier; agePlayer keeps the age-linked veteran trait.
function potentialPlayers(base: Player, age: number, ids: readonly string[]) {
  const aged = agePlayer({ ...base, age: age - 1, traits: [] });
  const pool = ids.map(id => {
    const player = { ...aged, id };
    return { ...player, ceilings: createCeilings(player) };
  }).sort((a, b) => ceilingOverall(a) - ceilingOverall(b));
  return POTENTIAL_GROUPS.map(({ label, fraction }) => ({
    potential: label, player: pool[Math.floor(pool.length * fraction)]!,
  }));
}

function checkCeilings(p: Player, initial: Player): void {
  const keys = shownStats(p.position);
  for (const key of keys) {
    if (!Number.isFinite(p.stats[key]) || p.ceilings[key] !== initial.ceilings[key] || p.stats[key] > p.ceilings[key]!) {
      throw new Error(`Ceiling invariant failed for ${p.id}: ${key}`);
    }
  }
}

function commonWorkload(seed: number, base: Player): {
  home: TeamSheet; away: TeamSheet; homeSquad: Player[];
  schedule: typeof AU_CAREER_PROFILE.calendarSlots;
  seasons: Map<number, PlayedMatch>[];
  trials: number;
  regular: number;
} {
  const rng = makeRng(seed);
  const squad = (prefix: string, protagonist?: Player) => STANDARD_POSITIONS.map((position, i) =>
    protagonist?.position === position ? protagonist : {
      ...generatePlayerAround(rng, 55, { age: 25, position }),
      name: `${prefix} ${i + 1}`,
    });
  const homeSquad = squad('QA Home', base);
  const home = teamSheetFromSquad(homeSquad, 'qa-progression-home', 'QA Home', ['#285157', '#eee']);
  const away = teamSheetFromSquad(squad('QA Away'), 'qa-progression-away', 'QA Away', ['#903136', '#eee']);
  if (home.roster?.filter(p => p.id === base.id).length !== 1) throw new Error('Fixed workload player did not start');
  const profile = AU_CAREER_PROFILE;
  const division = profile.divisions.find(entry => entry.id === profile.startingDivisionId);
  if (!division) throw new Error('No starting division for the AU progression calendar');
  const trialSlots = new Set(profile.trialSlots);
  const regularSlots = new Set(division.regularSlots);
  const seasons = Array.from({ length: YEARS }, () => {
    const played = new Map<number, PlayedMatch>();
    for (const { id: slot } of profile.calendarSlots) {
      if (!trialSlots.has(slot) && !regularSlots.has(slot)) continue;
      const matchSeed = rng.int(0, 0xffffffff);
      // A controlled healthy starter load. Results are real, but replayed
      // across all cells so development doesn't rewrite match opportunities.
      const result = runMatch(home, away, { seed: matchSeed, injuryRate: 0 });
      const tally = foldEvents(result.events, home.clubId).get(base.name);
      const potm = playerOfTheMatch(result, home.clubId, away.clubId);
      played.set(slot, {
        result,
        receipt: {
          slot, seed: matchSeed, kind: trialSlots.has(slot) ? 'trial' : 'regular',
          tries: tally?.tries ?? 0, lineBreaks: tally?.lineBreaks ?? 0,
          playerOfMatch: potm?.teamId === home.clubId && potm.name === base.name,
        },
      });
    }
    return played;
  });
  return { home, away, homeSquad, schedule: profile.calendarSlots, seasons, trials: trialSlots.size, regular: regularSlots.size };
}

const shownTotal = (squad: readonly Player[]): number =>
  squad.reduce((sum, p) => sum + shownStats(p.position).reduce((a, k) => a + p.stats[k], 0), 0);

/**
 * The session a coach would pick: of the drills he can unlock and afford, the
 * one whose three best-placed players gain most (ties to catalogue order).
 * Null once no affordable drill adds anything. Uses the game's own preview.
 */
function bestSession(club: DrillClub): DrillPreview | null {
  let best: DrillPreview | null = null;
  let bestGain = 0;
  for (const drill of DRILLS) {
    if (drill.effect.kind !== 'stat' || !drillUnlocked(club.facilities, drill) || !canAfford(club, drill)) continue;
    const stat = drill.effect.stat, base = drill.effect.gain;
    const picks = club.squad.filter(p => drillBlock(club, drill, p) === null)
      .map((p, i) => ({ id: p.id, gain: drillGain(p, stat, base), i }))
      .sort((a, b) => b.gain - a.gain || a.i - b.i).slice(0, 3);
    if (!picks.length) continue;
    const result = previewDrill(club, drill.id, picks.map(p => p.id));
    if (!result.ok) throw new Error(`Drill setup refused ${drill.id}: ${result.message}`);
    const gain = result.preview.players.reduce((sum, p) => sum + p.gain, 0);
    if (gain > bestGain) { best = result.preview; bestGain = gain; }
  }
  return best;
}

/**
 * #964: the matchday 13 (all 25 at the start) over the shared tape, per drill
 * setup: the nine who started every match and four interchange players, who
 * take bench XP (the replayed results were played without them). XP as #965
 * leaves it for League careers (no building bonus), the balance paid at each
 * slot, then sessions until nothing affordable helps.
 */
function runDrillSetups(fixture: ReturnType<typeof commonWorkload>, benchSeed: number): DrillRow[] {
  const rng = makeRng(benchSeed);
  const bench = BENCH_POSITIONS.map((position, i) => ({ ...generatePlayerAround(rng, 55, { age: 25, position }), name: `QA Bench ${i + 1}` }));
  const matchday = [...fixture.homeSquad, ...bench];
  const sheet: TeamSheet = { ...fixture.home, bench: bench.map(({ id, name, position }) => ({ id, name, position })) };
  return drillSetups().map(({ setup, facilities }) => {
    const weekly = weeklyProduction(facilities);
    let career = { squad: matchday, clubLoop: openClubLoop(1) };
    const seasons = fixture.seasons.map((matches, index): DrillSeason => {
      if (index > 0) career = { ...career, squad: career.squad.map(agePlayer) };
      let xpPoints = 0, drillPoints = 0, sessions = 0;
      for (const { id: slot } of fixture.schedule) {
        const before = shownTotal(career.squad);
        let squad = career.squad.map(p => spendByFocus(trainWeek(p, [], 'balanced', true)));
        const played = matches.get(slot);
        if (played) squad = applyMatchXp(squad, sheet, played.result, fixture.home.clubId, fixture.away.clubId, [], 'balanced', true).map(p => spendByFocus(p));
        xpPoints += shownTotal(squad) - before;
        const { electrolytes, smarts, snags } = career.clubLoop;
        career = { squad, clubLoop: { ...career.clubLoop, electrolytes: electrolytes + weekly.electrolytes, smarts: smarts + weekly.smarts, snags: snags + weekly.snags } };
        for (let session = bestSession(drillClubOf(career, facilities)); session; session = bestSession(drillClubOf(career, facilities))) {
          career = applyDrill(career, session);
          drillPoints += session.players.reduce((sum, p) => sum + p.gain, 0);
          sessions++;
        }
        for (const p of career.squad) checkCeilings(p, matchday.find(q => q.id === p.id)!);
      }
      const made = { electrolytes: weekly.electrolytes * fixture.schedule.length, smarts: weekly.smarts * fixture.schedule.length, snags: weekly.snags * fixture.schedule.length };
      return { season: index + 1, made, sessions, xpPoints, drillPoints, fullRatePoints: sessions * 3 * 0.5 };
    });
    return { setup, buildings: facilities.map(({ defId, level }) => ({ defId, level })), weekly, seasons };
  });
}

function drillClubOf(career: { squad: Player[]; clubLoop: Record<ClubCurrency, number> }, facilities: readonly PlacedFacility[],
  away: ReadonlySet<string> = new Set()): DrillClub {
  const { electrolytes, smarts, snags } = career.clubLoop;
  return { squad: career.squad, facilities, balance: { electrolytes, smarts, snags }, away };
}

// ── Missions (#1000) ─────────────────────────────────────────────────────────

/** Four reserves outside the matchday 13, one per position group, who stand in for a man away. */
const RESERVE_POSITIONS = ['winger', 'halfback', 'hooker', 'second-row'] as const satisfies readonly Player['position'][];

interface MissionTrip { missionId: MissionId; week: number; playerId: string; standIn: string }

interface MissionSeason {
  season: number;
  trips: MissionTrip[];
  /** Player-weeks away. */
  awayWeeks: number;
  smartsOnBus: number;
  sessions: number;
  /** Shown-stat points the 17 gained from drills and from XP this season. */
  drillPoints: number;
  xpPoints: number;
}

interface MissionRow {
  setup: DrillSetup;
  arm: 'without' | 'with';
  seasons: MissionSeason[];
}

/**
 * The game's own offer rules, on a club that is not a whole career: the dice
 * (`settleMissionOffers`, from the schedule seed, season, week and mission), the
 * gaps, the windows and the gates (`missionOptionBlock`), and the send
 * (`applyMission`). It holds only what those read. The tape plays no injuries, so
 * the Bush Bus turns up only at random.
 */
function missionClub(season: number, week: number, elapsedIntervals: number, scheduleSeed: number,
  facilities: readonly PlacedFacility[], career: { squad: Player[]; clubLoop: ClubLoopState }): GameState {
  return {
    season, week, facilities: [...facilities], squad: career.squad, clubLoop: career.clubLoop, cardWeek: undefined,
    competitions: { leagueCareer: { phase: 'active', scheduleSeed }, calendar: { elapsedIntervals } },
  } as unknown as GameState;
}

/**
 * #1000: the same setups and tape as the drills, for a squad of 17 (the matchday 13
 * and four reserves), with and without missions. In the mission arm the coach takes
 * every offer the week it turns up, the Bush Bus first, sending the lowest-rated of
 * the best nine (the min-maxer's rule, src/qa/personas/missions.ts); the bus is paid
 * before the week's drills. The man away trains no XP, plays no match and can't be
 * drilled; a reserve of his position group stands in his place on the sheet and
 * takes the XP the tape gives that place (moments included). The recruit is not
 * signed and the Roundabout's fee buys nothing here.
 */
function runMissionArms(fixture: ReturnType<typeof commonWorkload>, benchSeed: number, reserveSeed: number, scheduleSeed: number): MissionRow[] {
  const benchRng = makeRng(benchSeed);
  const bench = BENCH_POSITIONS.map((position, i) => ({ ...generatePlayerAround(benchRng, 55, { age: 25, position }), name: `QA Bench ${i + 1}` }));
  const rng = makeRng(reserveSeed);
  const reserves = RESERVE_POSITIONS.map((position, i) => ({ ...generatePlayerAround(rng, 55, { age: 25, position }), name: `QA Reserve ${i + 1}` }));
  const squad17 = [...fixture.homeSquad, ...bench, ...reserves];
  const sheet: TeamSheet = { ...fixture.home, bench: bench.map(({ id, name, position }) => ({ id, name, position })) };
  const slots = fixture.schedule.length;
  return drillSetups().flatMap(({ setup, facilities }) => (['without', 'with'] as const).map((arm): MissionRow => {
    const weekly = weeklyProduction(facilities);
    let career = { squad: squad17, clubLoop: openClubLoop(1) };
    let away: { trip: MissionTrip; weeksToGo: number } | null = null;
    const seasons = fixture.seasons.map((matches, index): MissionSeason => {
      if (index > 0) career = { ...career, squad: career.squad.map(agePlayer) };
      const out: MissionSeason = { season: index + 1, trips: [], awayWeeks: 0, smartsOnBus: 0, sessions: 0, drillPoints: 0, xpPoints: 0 };
      for (const [at, { id: slot }] of fixture.schedule.entries()) {
        const before = shownTotal(career.squad);
        const awayIds = new Set(away ? [away.trip.playerId] : []);
        let squad = career.squad.map(p => spendByFocus(trainWeek(p, [], 'balanced', true, { skipXp: awayIds.has(p.id) })));
        const played = matches.get(slot);
        if (played) {
          // The stand-in takes the away man's place and, for the tape's moments, his name.
          const trip = away?.trip;
          const awayName = trip ? squad.find(p => p.id === trip.playerId)!.name : '';
          const swap = <T extends { id?: string }>(p: T): T => (trip && p.id === trip.playerId ? { ...p, id: trip.standIn } : p);
          const own: TeamSheet = trip ? { ...sheet, roster: sheet.roster!.map(swap), bench: sheet.bench!.map(swap) } : sheet;
          const named = squad.map(p => (trip && p.id === trip.standIn ? { ...p, name: awayName } : p));
          const names = new Map(squad.map(p => [p.id, p.name]));
          squad = applyMatchXp(named, own, played.result, fixture.home.clubId, fixture.away.clubId, [], 'balanced', true)
            .map(p => spendByFocus({ ...p, name: names.get(p.id)! }));
        }
        out.xpPoints += shownTotal(squad) - before;
        if (away) out.awayWeeks++;
        const { electrolytes, smarts, snags } = career.clubLoop;
        career = { squad, clubLoop: { ...career.clubLoop, electrolytes: electrolytes + weekly.electrolytes, smarts: smarts + weekly.smarts, snags: snags + weekly.snags } };
        if (arm === 'with') {
          // The slot settles: the man away counts a week (and is back after his last), then the offers.
          if (away && --away.weeksToGo === 0) {
            away = null;
            career = { ...career, clubLoop: { ...career.clubLoop, missions: { ...career.clubLoop.missions, out: null } } };
          } else if (away) {
            const m = career.clubLoop.missions;
            career = { ...career, clubLoop: { ...career.clubLoop, missions: { ...m, out: { ...m.out!, weeksToGo: 1 } } } };
          }
          const final = at === slots - 1;
          const elapsed = index * slots + at + 1;
          const settled = settleMissionOffers(missionClub(index + 1, slot + 1, elapsed, scheduleSeed, facilities, career), { final, longInjury: false });
          career = { ...career, clubLoop: settled.state.clubLoop };
          if (!final && !away) {
            const club = missionClub(index + 1, slot + 1, elapsed, scheduleSeed, facilities, career);
            const missionId = MISSION_PRIORITY.find(id => club.clubLoop.missions.offers.some(o => o.missionId === id) && !missionOptionBlock(club, id));
            if (missionId) {
              // The tape's nine starters are the first grade here: a reserve rated into the best nine never plays on it.
              const starters = new Set(sheet.roster!.map(p => p.id));
              const player = chooseMissionPlayer('cheapest', career.squad.filter(p => starters.has(p.id)), makeRng(0))!;
              const group = POSITION_GROUPS[player.position];
              const standIn = reserves.find(r => POSITION_GROUPS[r.position] === group) ?? reserves[0]!;
              const cost = { electrolytes: 0, smarts: 0, snags: 0, ...MISSIONS[missionId].cost };
              const preview = { missionId, playerId: player.id, playerName: player.name, ask: MISSIONS[missionId].reward.kind === 'recruit' ? group : null, cost };
              career = { ...career, clubLoop: applyMission(club, preview as unknown as MissionPreview).clubLoop };
              const trip = { missionId, week: slot + 1, playerId: player.id, standIn: standIn.id };
              away = { trip, weeksToGo: MISSIONS[missionId].weeks };
              out.trips.push(trip);
              out.smartsOnBus += cost.smarts;
            }
          }
        }
        const awayNow = new Set(away ? [away.trip.playerId] : []);
        for (let session = bestSession(drillClubOf(career, facilities, awayNow)); session; session = bestSession(drillClubOf(career, facilities, awayNow))) {
          career = applyDrill(career, session);
          out.drillPoints += session.players.reduce((sum, p) => sum + p.gain, 0);
          out.sessions++;
        }
        for (const p of career.squad) checkCeilings(p, squad17.find(q => q.id === p.id)!);
      }
      return out;
    });
    return { setup, arm, seasons };
  }));
}

/** One stat drill a week during a three-week match injury, with and without a worn-in boot. */
function runMoonBootSetup(player: Player) {
  const drill = drillDef('milkCrateMaxOut')!;
  const facilities = place([drill.building, 'trainingPaddock'], 3);
  const injuredWeeks = 3;
  const weekly = weeklyProduction(facilities);
  const recovery = injuryRecoveryPerWeek(facilities);
  const measure = (withBoot: boolean) => {
    let career = { squad: [{ ...player, injuredWeeks }], clubLoop: openClubLoop(1) };
    let sessions = 0;
    let points = 0;
    for (let week = 0; week < injuredWeeks; week++) {
      // Both arms earn enough Protein for the same drill each week.
      const club = { ...drillClubOf(career, facilities), balance: weekly,
        ...(withBoot ? { moonBootWearerId: player.id } : {}) };
      const result = previewDrill(club, drill.id, [player.id]);
      if (result.ok) {
        career = applyDrill(career, result.preview);
        sessions++;
        points += result.preview.players[0]!.gain;
      } else if (result.blocked?.[0]?.block !== 'injured') {
        throw new Error(`Moon Boot setup refused: ${result.message}`);
      }
      // Ordinary recovery. No treatment facilities in either arm.
      career.squad = career.squad.map(p => ({ ...p, injuredWeeks: Math.max(0, p.injuredWeeks - recovery) }));
    }
    return { sessions, points };
  };
  return { drill: drill.name, injuredWeeks, withoutBoot: measure(false), withBoot: measure(true) };
}

/** The default full run measures 3 age bands × 3 potential tiers × 3 XP setups. */
export function runProgressionReport(seed = DEFAULT_PROGRESSION_REPORT_SEED): ProgressionReport {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be a 32-bit unsigned integer');
  const rng = makeRng(seed);
  const base = { ...generatePlayerAround(rng, 55, { age: 25, position: 'prop' }), traits: [], name: FOCAL_NAME };
  const ids = Array.from({ length: HEADROOM_SAMPLE }, (_, i) => `qa-progression-${rng.int(0, 0xffffffff)}-${i}`);
  const fixture = commonWorkload(rng.int(0, 0xffffffff), base);
  // Drawn after every #541 draw, so the matrix above is unchanged.
  const benchSeed = rng.int(0, 0xffffffff);
  // #1000: drawn after the bench, so the drill rows are unchanged.
  const reserveSeed = rng.int(0, 0xffffffff);
  const scheduleSeed = rng.int(0, 0xffffffff);
  const setups = facilitiesBySetup();
  const initialOverall = overallRating(base);
  const rows: ProgressionRow[] = [];
  for (const age of AGE_GROUPS) for (const { potential, player: initial } of potentialPlayers(base, age.age, ids)) {
    // Match XP keys appearance on id and moments on name. Only the focal id
    // differs in this replay; the result's match names remain a perfect match.
    const ownSheet = { ...fixture.home, roster: fixture.home.roster!.map(p => p.id === base.id ? { ...p, id: initial.id } : p) };
    for (const { setup, facilities } of setups) {
      let player = initial;
      let weeks = 0;
      let weeksToFirstLevel: number | null = null;
      const years = fixture.seasons.map((matches, index): Year => {
        if (index > 0) player = agePlayer(player);
        const startingLevel = player.level ?? 1;
        const startingOverall = overallRating(player);
        for (const { id: slot } of fixture.schedule) {
          weeks++;
          // Bank then spend with the production rule regardless of any ambient
          // QA/global auto-spend setting. Weekly training precedes the match.
          player = spendByFocus(trainWeek(player, facilities, 'balanced', true));
          checkCeilings(player, initial);
          const played = matches.get(slot);
          if (played) {
            player = spendByFocus(applyMatchXp([player], ownSheet, played.result,
              ownSheet.clubId, fixture.away.clubId, facilities, 'balanced', true)[0]!);
            checkCeilings(player, initial);
          }
          if (weeksToFirstLevel === null && (player.level ?? 1) > 1) weeksToFirstLevel = weeks;
        }
        const level = player.level ?? 1;
        const overall = overallRating(player);
        return {
          season: index + 1, age: player.age, level, gained: level - startingLevel,
          xpTowardNextLevel: player.xp ?? 0, unspentPoints: player.unspentPoints ?? 0,
          stats: player.stats, overall, overallChange: overall - startingOverall,
        };
      });
      rows.push({
        ageGroup: age.label, potential, setup, playerId: initial.id, initialAge: age.age,
        initialStats: initial.stats, statCeilings: initial.ceilings, initialOverall,
        ceilingOverall: ceilingOverall(initial), potentialStars: potentialStars(initial),
        weeksToFirstLevel, years, overallChange: overallRating(player) - initialOverall,
      });
    }
  }
  return {
    schema: 3, seed, profile: AU_CAREER_PROFILE.id, position: base.position,
    weeksPerSeason: fixture.schedule.length, trialStartsPerSeason: fixture.trials, regularStartsPerSeason: fixture.regular,
    facilities: setups.map(({ setup, facilities }) => ({
      setup, training: facilities.map(({ defId, level }) => ({ defId, level })), xpMultiplier: facilityXpMultiplier(facilities),
    })),
    workload: fixture.seasons.map((matches, i) => ({ season: i + 1, matches: [...matches.values()].map(m => m.receipt) })),
    rows,
    drills: runDrillSetups(fixture, benchSeed),
    moonBoot: runMoonBootSetup(base),
    missions: runMissionArms(fixture, benchSeed, reserveSeed, scheduleSeed),
  };
}

export function progressionReportMarkdown(report: ProgressionReport): string {
  const signed = (n: number): string => `${n < -0.0005 ? '−' : '+'}${Math.abs(n).toFixed(2)}`;
  const { moonBoot } = report;
  return [
    '# Three-season XP progression',
    '',
    `Seed ${report.seed}, ${report.profile}, healthy starting ${report.position}: ${report.weeksPerSeason} training weeks, ${report.trialStartsPerSeason} trials and ${report.regularStartsPerSeason} regular starts per season. No finals or optional events.`,
    'The same match results are replayed for every cell. Potential is the starting headroom rank within this age, not an absolute star tier.',
    `Levels start at 1 (${PROGRESSION.XP_PER_LEVEL} XP per level). Each season cell is end level (+levels gained) / overall change. Overall uses the unrounded four-stat mean.`,
    '',
    `Facility XP multipliers: ${report.facilities.map(s => `${s.setup} ×${s.xpMultiplier.toFixed(2)}`).join(', ')}.`,
    '',
    '| Age | Potential | Facilities | Starting overall | Overall ceiling (stars) | Weeks to first level | Season 1 | Season 2 | Season 3 | Overall change |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...report.rows.map(r => `| ${r.ageGroup} (${r.initialAge}) | ${r.potential} | ${r.setup} | ${r.initialOverall.toFixed(2)} | ${r.ceilingOverall.toFixed(2)} (${r.potentialStars}★) | ${r.weeksToFirstLevel ?? 'not reached'} | ${r.years.map(y => `L${y.level} (+${y.gained}) / ${signed(y.overallChange)}`).join(' | ')} | ${signed(r.overallChange)} |`),
    '',
    '## Drill setups (#964)',
    '',
    'The matchday 13 of the same side (the nine starters and four interchange players on bench XP), all 25 at the start, over the same three seasons. XP has no building bonus (as #965 leaves League careers). Each slot pays its currency, then the coach runs sessions until no affordable drill adds anything, each time picking the drill whose three best-placed players gain most.',
    'Stat points are summed over each player\'s four shown stats. Full rate is sessions × three players × 0.50, the gain for 25-year-olds with eight or more points of room.',
    '',
    '| Drill setup | Weekly Protein / Electrolytes | Season | Sessions | Drill points (full rate) | XP points | Total |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...report.drills.flatMap(d => d.seasons.map(y => `| ${d.setup} | ${d.weekly.electrolytes} / ${d.weekly.smarts} | ${y.season} | ${y.sessions} | ${signed(y.drillPoints)} (${signed(y.fullRatePoints)}) | ${signed(y.xpPoints)} | ${signed(y.drillPoints + y.xpPoints)} |`)),
    '',
    '## Moon Boot (#1008)',
    '',
    `The same 25-year-old prop attempts ${moonBoot.drill} once per week of a ${moonBoot.injuredWeeks}-week injury, paid for by a Weights Room and Training Paddock, both level 3. Both setups use the same prices, ceilings and ordinary recovery.`,
    '',
    '| Gear | Sessions while injured | Stat points |',
    '| --- | ---: | ---: |',
    `| None | ${moonBoot.withoutBoot.sessions} | ${signed(moonBoot.withoutBoot.points)} |`,
    `| Worn-in Moon Boot | ${moonBoot.withBoot.sessions} | ${signed(moonBoot.withBoot.points)} |`,
    '',
    '## Missions (#1000)',
    '',
    'The same drill setups and tape for a squad of 17: the matchday 13 and four reserves, one per position group, all 25 at the start. Without missions, and with the game\'s own offers (its dice, gaps and windows; the tape has no injuries, so the Bush Bus turns up only at random, and only with the Scout Office in the level 1 and level 3 setups). With missions the coach takes each offer the week it turns up, the Bush Bus first, and sends the lowest-rated of the nine starters; the bus fare is paid before the week\'s drills.',
    'The man away trains no XP, plays no match and can\'t be drilled. A reserve of his position group stands in his place on the sheet and takes the XP the tape gives that place. The recruit is not signed. Growth is shown-stat points for all 17.',
    '',
    '| Drill setup | Season | Missions | Roundabout / Bush Bus | Weeks away | Electrolytes on the bus | Sessions | Drill points | XP points | Total | Change with missions |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...report.missions.flatMap(m => m.seasons.map((y, i) => {
      const without = report.missions.find(o => o.setup === m.setup && o.arm === 'without')!.seasons[i]!;
      const count = (id: MissionId): number => y.trips.filter(t => t.missionId === id).length;
      const change = m.arm === 'with' ? signed(y.drillPoints + y.xpPoints - without.drillPoints - without.xpPoints) : '';
      return `| ${m.setup} | ${y.season} | ${m.arm} | ${count('roundabout')} / ${count('bushBus')} | ${y.awayWeeks} | ${y.smartsOnBus} | ${y.sessions} | ${signed(y.drillPoints)} | ${signed(y.xpPoints)} | ${signed(y.drillPoints + y.xpPoints)} | ${change} |`;
    })),
    '',
    ...missionTotals(report),
    '',
  ].join('\n');
}

/** #1000: three seasons' growth with missions against without, by setup. */
export function missionGrowth(report: ProgressionReport): { setup: DrillSetup; without: number; with: number }[] {
  const total = (row: MissionRow): number => row.seasons.reduce((n, y) => n + y.drillPoints + y.xpPoints, 0);
  return drillSetups().map(({ setup }) => ({
    setup,
    without: total(report.missions.find(m => m.setup === setup && m.arm === 'without')!),
    with: total(report.missions.find(m => m.setup === setup && m.arm === 'with')!),
  }));
}

function missionTotals(report: ProgressionReport): string[] {
  const signed = (n: number): string => `${n < -0.0005 ? '−' : '+'}${Math.abs(n).toFixed(2)}`;
  return [
    'Over the three seasons:',
    '',
    '| Drill setup | Without missions | With missions | Change |',
    '| --- | ---: | ---: | ---: |',
    ...missionGrowth(report).map(g => `| ${g.setup} | ${signed(g.without)} | ${signed(g.with)} | ${signed(g.with - g.without)} |`),
  ];
}
