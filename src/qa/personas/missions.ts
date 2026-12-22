// QA only (#1000). How a persona coach takes mission offers and sends the scouts in
// a League career with the club loop on (docs/specs/club-loop-stage-3a.md). Every
// action goes through the screens' own preview and confirm (`captureMissionPreview`
// → `confirmMission`, `captureRefreshPreview` → `confirmRefresh`); nothing here
// writes the career. The persona's choices use a private stream, never `rngSeed`.
//
// The policy, for every persona:
// - Each week, before the lineup is picked, take an open offer if anyone can go:
//   the Bush Bus first (it is rarer and brings a recruit), else the Roundabout.
//   One is out at a time, so the other offer waits while it is open.
// - Who goes, by the persona's style (its `events` policy): `value` sends the
//   lowest-rated first-grader who can go (the cheapest absence), `first` the first
//   one the list shows, `random` any of them.
// - The Bush Bus's ask: the position group the squad is thinnest in (ties in the
//   screen's order); `random` asks for any group.
// - Send the scouts when the Electrolytes cover the price and still leave the bus fare
//   while a Bush Bus could turn up this season (Week 22 is the last it can leave).
//   Once a week at most.
// - The Long Lunch (#1002) is never taken: no persona sits down with a sponsor, so
//   no bar gets half full and none turns up.
// - Show and Tell (#1001) is never taken either: it turns up after an outreach day,
//   is counted, and lapses, so the season table above stays the #1000 one.
// - Never call anyone home.
import { getState, type GameState, type Player } from '../../core/state';
import { MISSION_LAST_AWAY_WEEK, MISSIONS, type MissionId } from '../../data/missions';
import { overallRating, POSITION_GROUPS, type PositionGroup } from '../../data/player';
import { clubLoopOn } from '../../systems/clubLoop';
import { captureMissionPreview, confirmMission } from '../../systems/missionCommit';
import { MISSION_ASKS, missionCandidates, missionOptions } from '../../systems/missions';
import { refreshPrice, scoutOfficeLevel } from '../../systems/recruitRefresh';
import { captureRefreshPreview, confirmRefresh } from '../../systems/recruitRefreshCommit';
import { makeRng } from '../../utils/rng';
import type { PersonaConfig } from './types';
import { fmtMoney } from '../../utils/money';

export type MissionStyle = 'cheapest' | 'first' | 'random';

/** A persona's style, from how it already picks: `value` weighs, `first` takes the top button, `random` doesn't look. */
export function missionStyle(config: Pick<PersonaConfig, 'events'>): MissionStyle {
  return config.events === 'value' ? 'cheapest' : config.events === 'first' ? 'first' : 'random';
}

/** The order the coach looks at open offers: the Bush Bus, then the Roundabout. */
export const MISSION_PRIORITY: readonly MissionId[] = ['bushBus', 'roundabout'];

interface Picker { int(min: number, max: number): number }

/** Who goes, of the players who can (in the list's order). Null when nobody can. */
export function chooseMissionPlayer(style: MissionStyle, eligible: readonly Player[], rng: Picker): Player | null {
  if (!eligible.length) return null;
  if (style === 'first') return eligible[0]!;
  if (style === 'random') return eligible[rng.int(0, eligible.length - 1)]!;
  return [...eligible].sort((a, b) => overallRating(a) - overallRating(b) || a.id.localeCompare(b.id))[0]!;
}

/** The position group with the fewest squad players; ties go to the screen's order (`MISSION_ASKS`). */
export function thinnestGroup(squad: readonly Pick<Player, 'position'>[]): PositionGroup {
  const counts = new Map(MISSION_ASKS.map(g => [g, 0]));
  for (const p of squad) counts.set(POSITION_GROUPS[p.position], (counts.get(POSITION_GROUPS[p.position]) ?? 0) + 1);
  return MISSION_ASKS.reduce((best, g) => (counts.get(g)! < counts.get(best)! ? g : best), MISSION_ASKS[0]!);
}

/** The last week the Bush Bus can leave and be back before the finals. */
const BUS_LAST_LEAVE = MISSION_LAST_AWAY_WEEK - MISSIONS.bushBus.weeks + 1;
const BUS_FARE = MISSIONS.bushBus.cost.smarts ?? 0;

/** Electrolytes the coach keeps back for a Bush Bus that could still turn up this season. */
export function busReserve(state: Pick<GameState, 'week' | 'facilities'>): number {
  return scoutOfficeLevel(state) > 0 && state.week <= BUS_LAST_LEAVE ? BUS_FARE : 0;
}

/** One season of a coach's missions and scouts, as the League persona soak reports it. */
export interface MissionSeasonStats {
  /** Offers that turned up, by mission and why (`lunch`: a sponsor asked for a Long Lunch, #1002; `afterOutreach`: Show and Tell, #1001). */
  offered: Record<MissionId, { random: number; longInjury: number; lunch: number; afterOutreach: number }>;
  taken: Record<MissionId, number>;
  /** Offers that lapsed untaken. */
  lapsed: Record<MissionId, number>;
  roundaboutCash: number;
  /** Bush Bus recruits who came back, and how many of them the club signed this season. */
  recruits: number;
  recruitsSigned: number;
  smartsOnBus: number;
  scoutsSent: number;
  smartsOnScouts: number;
  /** Electrolytes at the season's start and end, and what the buildings made in between. */
  smartsStart: number;
  smartsEnd: number;
  smartsMade: number;
  /** Whether anyone was still away when the season ended (never, by the rules). */
  outAtEnd: boolean;
  /** Confirms that failed for any reason other than a moved preview. */
  failures: string[];
}

const perMission = <T>(make: () => T): Record<MissionId, T> => ({ roundabout: make(), bushBus: make(), longLunch: make(), showAndTell: make(), kevSession: make() });

export function emptyMissionStats(smarts = 0): MissionSeasonStats {
  return {
    offered: perMission(() => ({ random: 0, longInjury: 0, lunch: 0, afterOutreach: 0 })), taken: perMission(() => 0), lapsed: perMission(() => 0),
    roundaboutCash: 0, recruits: 0, recruitsSigned: 0, smartsOnBus: 0, scoutsSent: 0, smartsOnScouts: 0,
    smartsStart: smarts, smartsEnd: smarts, smartsMade: 0, outAtEnd: false, failures: [],
  };
}

/** The coach's mission and scouts policy for one career. Inert unless the club loop is on. */
export function createMissionPolicy(config: Pick<PersonaConfig, 'events'>, seed: number) {
  const style = missionStyle(config);
  const rng = makeRng((seed ^ 0x3a1000) >>> 0);
  let stats = emptyMissionStats();
  /** Offers seen open (`mission:offeredAt`), so each is counted once, and whether it was taken. */
  let seen = new Map<string, { missionId: MissionId; taken: boolean }>();
  const key = (o: { missionId: MissionId; offeredAt: number }): string => `${o.missionId}:${o.offeredAt}`;

  /** Confirm a preview, taking a moved preview once more. Returns the result's ok. */
  function sendOne(missionId: MissionId): boolean {
    const s = getState();
    const eligible = missionCandidates(s, missionId).filter(c => c.block === null).map(c => c.player);
    const player = chooseMissionPlayer(style, eligible, rng);
    if (!player) return false;
    const ask = MISSIONS[missionId].reward.kind === 'recruit'
      ? (style === 'random' ? MISSION_ASKS[rng.int(0, MISSION_ASKS.length - 1)]! : thinnestGroup(s.squad)) : null;
    const offer = s.clubLoop.missions.offers.find(o => o.missionId === missionId)!;
    const taken = captureMissionPreview(missionId, player.id, ask);
    if (!taken.ok) { stats.failures.push(`${missionId} preview: ${taken.message}`); return false; }
    let result = confirmMission(taken.preview);
    if (!result.ok && result.reason === 'changed') result = confirmMission(result.preview);
    if (!result.ok) { stats.failures.push(`${missionId} confirm: ${result.message}`); return false; }
    stats.taken[missionId]++;
    stats.smartsOnBus += result.preview.cost.smarts;
    const record = seen.get(key(offer));
    if (record) record.taken = true;
    return true;
  }

  function sendScouts(): void {
    const s = getState();
    if (scoutOfficeLevel(s) < 1 || s.clubLoop.smarts - refreshPrice(s) < busReserve(s)) return;
    const taken = captureRefreshPreview();
    if (!taken.ok) return;
    let result = confirmRefresh(taken.preview);
    if (!result.ok && result.reason === 'changed') result = confirmRefresh(result.preview);
    if (!result.ok) { stats.failures.push(`scouts: ${result.message}`); return; }
    stats.scoutsSent++;
    stats.smartsOnScouts += result.preview.price;
  }

  return {
    style,
    /** Start a season's tally from the career as it enters the season. */
    newSeason(state: GameState = getState()): void {
      stats = emptyMissionStats(state.clubLoop.smarts);
      seen = new Map();
      this.observe(state);
    },
    /** Count offers that turned up or lapsed since the last look (call after every advance). */
    observe(state: GameState = getState()): void {
      if (!clubLoopOn(state)) return;
      const open = new Set(state.clubLoop.missions.offers.map(key));
      for (const offer of state.clubLoop.missions.offers) {
        if (seen.has(key(offer))) continue;
        seen.set(key(offer), { missionId: offer.missionId, taken: false });
        stats.offered[offer.missionId][offer.why === 'random' || offer.why === 'longInjury' || offer.why === 'afterOutreach' ? offer.why : 'lunch']++;
      }
      for (const [k, record] of seen) {
        if (open.has(k) || record.taken) continue;
        stats.lapsed[record.missionId]++;
        record.taken = true; // counted once
      }
    },
    /** This week's decisions, before the lineup is picked. */
    weekly(): void {
      if (!clubLoopOn(getState())) return;
      this.observe();
      for (const missionId of MISSION_PRIORITY) {
        const option = missionOptions(getState()).find(o => o.offer.missionId === missionId);
        if (option && option.block === null && sendOne(missionId)) break;
      }
      sendScouts();
    },
    /** The season's figures, read off the career as the season ends. */
    finish(state: GameState = getState()): MissionSeasonStats {
      this.observe(state);
      const receipts = state.clubLoop.missions.log.filter(r => r.season === state.season && !r.calledHome);
      stats.roundaboutCash = receipts.reduce((n, r) => n + (r.reward?.kind === 'cash' ? r.reward.amount : 0), 0);
      const found = receipts.flatMap(r => (r.reward?.kind === 'recruit' ? [r.reward.playerId] : []));
      stats.recruits = found.length;
      stats.recruitsSigned = found.filter(id => state.squad.some(p => p.id === id)).length;
      stats.smartsEnd = state.clubLoop.smarts;
      stats.smartsMade = stats.smartsEnd - stats.smartsStart + stats.smartsOnBus + stats.smartsOnScouts;
      stats.outAtEnd = state.clubLoop.missions.out !== null;
      return structuredClone(stats);
    },
  };
}

/** One club setup's seasons, averaged (#1000): the spec's season table, measured. */
export interface MissionSeasonRow {
  setup: string;
  seasons: number;
  smartsMade: number;
  roundabout: { offered: number; taken: number; lapsed: number; cash: number };
  bushBus: { offered: number; afterInjury: number; taken: number; lapsed: number; smarts: number };
  scouts: { sent: number; smarts: number };
  smartsLeft: number;
}

/** Average a setup's seasons. Every figure is a mean per season. */
export function missionSeasonRow(setup: string, seasons: readonly MissionSeasonStats[]): MissionSeasonRow {
  const mean = (f: (m: MissionSeasonStats) => number): number => seasons.reduce((n, m) => n + f(m), 0) / Math.max(1, seasons.length);
  return {
    setup, seasons: seasons.length, smartsMade: mean(m => m.smartsMade),
    roundabout: { offered: mean(m => m.offered.roundabout.random + m.offered.roundabout.longInjury), taken: mean(m => m.taken.roundabout),
      lapsed: mean(m => m.lapsed.roundabout), cash: mean(m => m.roundaboutCash) },
    bushBus: { offered: mean(m => m.offered.bushBus.random + m.offered.bushBus.longInjury), afterInjury: mean(m => m.offered.bushBus.longInjury),
      taken: mean(m => m.taken.bushBus), lapsed: mean(m => m.lapsed.bushBus), smarts: mean(m => m.smartsOnBus) },
    scouts: { sent: mean(m => m.scoutsSent), smarts: mean(m => m.smartsOnScouts) },
    smartsLeft: mean(m => m.smartsEnd),
  };
}

export function missionSeasonMarkdown(rows: readonly MissionSeasonRow[]): string {
  const f1 = (n: number): string => n.toFixed(1);
  return [
    '| Club | Seasons | Electrolytes made | Roundabout turns up / taken | Roundabout cash | Bush Bus turns up (after an injury) / taken | Electrolytes on the bus | Scouts sent | Electrolytes on the scouts | Electrolytes left |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map(r => `| ${r.setup} | ${r.seasons} | ${f1(r.smartsMade)} | ${f1(r.roundabout.offered)} / ${f1(r.roundabout.taken)} | ${fmtMoney(r.roundabout.cash)} | ${f1(r.bushBus.offered)} (${f1(r.bushBus.afterInjury)}) / ${f1(r.bushBus.taken)} | ${f1(r.bushBus.smarts)} | ${f1(r.scouts.sent)} | ${f1(r.scouts.smarts)} | ${f1(r.smartsLeft)} |`),
  ].join('\n');
}
