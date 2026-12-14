import { STAT_MAX } from '../config';
import { getActiveSlot, saveIfChanged } from '../core/save';
import { getState, loadState, type CalendarSlot, type Fixture, type GameState, type PlayerStats } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { CAMP_WEEK } from '../data/economySinks';
import { drillHeldProblem } from './drillCommit';
import { matchIncomeTier } from './matchIncome';
import { ownLeague } from './sponsorFixture';

/** Fixture slots restart at one. The calendar counts settled slots across seasons. */
export function campMatchesLeft(state: GameState): number {
  const start = state.clubLoop?.camp?.startedAt;
  if (!start || start.season < state.season - 1) return 0;
  const current = ownLeague(state)?.id;
  const previous = state.history.find(h => h.season === start.season)?.league;
  const offset = state.competitions?.leagueCareer?.accepted?.startInterval ?? 0;
  let played = 0;
  for (const r of state.matchIncome) {
    const f = r.fixture;
    if (r.season < start.season || r.kind !== 'played' || !r.receipt?.home.base || !f.slot
      || (f.homeId !== state.clubId && f.awayId !== state.clubId)) continue;
    const same = r.season === state.season;
    if (!f.competitionId || f.competitionId !== (same ? current : previous?.instanceId)) continue;
    if ((same ? offset : previous!.startInterval) + f.slot > start.elapsedIntervals) played++;
  }
  return Math.max(0, CAMP_WEEK.MATCHES - played);
}

export function campApplies(state: GameState, fixture?: Fixture): boolean {
  return campMatchesLeft(state) > 0 && (!fixture || (fixture.competitionId === ownLeague(state)?.id
    && (fixture.homeId === state.clubId || fixture.awayId === state.clubId)));
}

export function withCampStats(stats: PlayerStats): PlayerStats {
  const boosted = { ...stats };
  for (const stat of CAMP_WEEK.STATS) boosted[stat] = Math.min(STAT_MAX, stats[stat] + CAMP_WEEK.GAIN);
  return boosted;
}

interface CampPreview { at: CalendarSlot; used: number; price: number; proteinAfter: number }
type Refusal = { ok: false; message: string };

export function previewCamp(state: GameState): { ok: true; preview: CampPreview } | Refusal {
  const c = state.competitions;
  if (!c?.calendar || c.leagueCareer?.phase !== 'active') return { ok: false, message: 'Choose your league before starting camp.' };
  if (campMatchesLeft(state)) return { ok: false, message: 'A camp is already active.' };
  const { camp, electrolytes } = state.clubLoop;
  const used = camp.season === state.season ? camp.used : 0;
  if (used >= CAMP_WEEK.PER_SEASON) return { ok: false, message: 'No camps left this season.' };
  const price = CAMP_WEEK.PROTEIN[matchIncomeTier(state)];
  const proteinAfter = electrolytes - price;
  if (proteinAfter < 0) return { ok: false, message: `Need ${-proteinAfter} more Protein.` };
  const at = { season: state.season, elapsedIntervals: c.calendar.elapsedIntervals };
  return { ok: true, preview: { at, used, price, proteinAfter } };
}

const owners = new WeakMap<CampPreview, { slot: number; namespace: string | null }>();

export function captureCampPreview() {
  const result = previewCamp(getState());
  if (result.ok) owners.set(result.preview, { slot: getActiveSlot(), namespace: careerNamespace() });
  return result;
}

export function confirmCamp(preview: CampPreview): { ok: true } | Refusal {
  const state = getState();
  const held = drillHeldProblem(state);
  if (held) return { ok: false, message: held.reason === 'held' ? 'Finish the match and week before starting camp.' : held.message };
  const fresh = previewCamp(state);
  if (!fresh.ok) return fresh;
  const owner = owners.get(preview);
  if (!owner || owner.slot !== getActiveSlot() || owner.namespace !== careerNamespace() || JSON.stringify(preview) !== JSON.stringify(fresh.preview))
    return { ok: false, message: 'The week or Protein balance changed. Check camp again.' };
  const { at, used, proteinAfter } = fresh.preview;
  const candidate = { ...state, clubLoop: { ...state.clubLoop, electrolytes: proteinAfter,
    camp: { season: at.season, used: used + 1, startedAt: at } } };
  if (!saveIfChanged(candidate, true)) return { ok: false, message: 'Could not save camp. No Protein spent.' };
  owners.delete(preview);
  loadState(candidate);
  return { ok: true };
}
