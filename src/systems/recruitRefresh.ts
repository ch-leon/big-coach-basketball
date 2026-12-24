// src/systems/recruitRefresh.ts — sending the scouts out for a new Recruit list
// mid-season (#993, docs/specs/club-loop-stage-3a.md, Send the scouts). Pure: the
// new faces come from a stream of their own (career, season, refreshes so far), never
// the shared dice, so no match changes. Preview and confirm share previewRefresh,
// so a confirmed refresh admits exactly the players previewed.
// recruitRefreshCommit.ts saves a refresh through the active slot.
// Playtest defaults: #547 owns the numbers.
import type { GameState, Player } from '../core/state';
import type { CatalogueAdmissions } from '../data/playerCareer';
import { makeRng } from '../utils/rng';
import { clubLoopOn } from './clubLoop';
import { poolTarget } from './freeagency';
import { admitRecruitIntake, sampleMarketIntake, shortlistWithNewFaces } from './playerCareer';

/** Electrolytes per refresh: the first in a season costs this, and each one after costs this much more. */
export const REFRESH_PRICE_STEP = 40;
/** New faces per refresh by Scout Office level (1–3). */
export const REFRESH_NEW_FACES: readonly number[] = [4, 6, 8];

export interface RefreshPreview {
  season: number;
  /** Refreshes already used this season, before this one. */
  used: number;
  price: number;
  smartsAfter: number;
  /** The new faces, ids given, ready to join the open pool. */
  players: readonly Player[];
  /** The shortlist after the refresh: the new faces first. */
  shortlistIds: readonly string[];
  nextPlayerOrdinal: number;
  catalogue?: CatalogueAdmissions;
}

export type RefreshRefusalReason = 'off' | 'locked' | 'funds' | 'full';
export interface RefreshRefusal { ok: false; reason: RefreshRefusalReason; message: string }

/** The best placed Scout Office's level, 0 without one. */
export function scoutOfficeLevel(state: Pick<GameState, 'facilities'>): number {
  return state.facilities.reduce((m, f) => (f.defId === 'scoutOffice' ? Math.max(m, f.level) : m), 0);
}

/** New faces a refresh brings at this Scout Office level (0 without one). */
export function refreshNewFaces(level: number): number {
  return level < 1 ? 0 : REFRESH_NEW_FACES[Math.min(level, REFRESH_NEW_FACES.length) - 1]!;
}

/** Refreshes used in the career's season. A count from an earlier season is none. */
export function refreshesUsed(state: Pick<GameState, 'season' | 'clubLoop'>): number {
  const r = state.clubLoop.recruitRefresh;
  return r.season === state.season ? r.used : 0;
}

/** The next refresh's price: 40 Electrolytes × (refreshes used this season + 1). */
export function refreshPrice(state: Pick<GameState, 'season' | 'clubLoop'>): number {
  return REFRESH_PRICE_STEP * (refreshesUsed(state) + 1);
}

/**
 * The scouts' own stream: the career's schedule seed (set once when the League
 * career starts, saved, and the same every season), the season and the refreshes
 * so far. `clubId` is 'player' in every career, so it can't tell careers apart.
 */
export function refreshSeed(state: Pick<GameState, 'competitions' | 'season'>, used: number): number {
  let hash = 2166136261;
  for (const char of `scouts:${state.competitions?.leagueCareer?.scheduleSeed ?? 0}:${state.season}:${used}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

const refuse = (reason: RefreshRefusalReason, message: string): RefreshRefusal => ({ ok: false, reason, message });

/**
 * The one calculation behind preview and confirm: the price, the Electrolytes left, the
 * new faces at the yearly quality (`poolTarget`, as the club stands today) and the
 * rebuilt shortlist. Refuses outside the club loop, without a Scout Office or with
 * too little Electrolytes, and changes nothing.
 */
export function previewRefresh(state: GameState): { ok: true; preview: RefreshPreview } | RefreshRefusal {
  if (!clubLoopOn(state)) return refuse('off', 'The scouts work in League careers.');
  const faces = refreshNewFaces(scoutOfficeLevel(state));
  if (faces < 1) return refuse('locked', 'Build a Scout Office to send the scouts.');
  const used = refreshesUsed(state);
  const price = refreshPrice(state);
  if (state.clubLoop.smarts < price) return refuse('funds', `Sending the scouts costs ${price} Electrolytes.`);
  const rng = makeRng(refreshSeed(state, used));
  const target = poolTarget(state);
  const samples = Array.from({ length: faces }, () => sampleMarketIntake(rng, target));
  const admitted = admitRecruitIntake(state, samples);
  if (!admitted) return refuse('full', 'The scouts found nobody new.');
  const shortlistIds = shortlistWithNewFaces(state, admitted.players.map(p => p.id), rng);
  return {
    ok: true,
    preview: {
      season: state.season, used, price, smartsAfter: state.clubLoop.smarts - price,
      players: admitted.players, shortlistIds, nextPlayerOrdinal: admitted.playerPopulation.nextPlayerOrdinal,
      ...(admitted.playerPopulation.catalogue ? { catalogue: admitted.playerPopulation.catalogue } : {}),
    },
  };
}

/** Two previews promise the same refresh: same price, balance, players and list. */
export function sameRefreshPreview(a: RefreshPreview, b: RefreshPreview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Apply a preview taken from this same career: the debit, the count, the new
 * faces in the open pool and the rebuilt shortlist together.
 */
export function applyRefresh(state: GameState, preview: RefreshPreview): GameState {
  return {
    ...state,
    freeAgents: [...state.freeAgents, ...preview.players],
    playerPopulation: { ...state.playerPopulation, shortlistIds: [...preview.shortlistIds], nextPlayerOrdinal: preview.nextPlayerOrdinal,
      ...(preview.catalogue ? { catalogue: preview.catalogue } : {}) },
    clubLoop: { ...state.clubLoop, smarts: preview.smartsAfter, recruitRefresh: { season: preview.season, used: preview.used + 1 } },
  };
}
