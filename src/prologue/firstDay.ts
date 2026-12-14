// The two free decisions belong to a real Local career. Both use the normal
// price, cap, player history and plot rules. Publish only a verified slot.
import { clubReady, demoBlocked } from '../commercial/demo';
import { GRID_H, GRID_W } from '../config';
import { bus } from '../core/events';
import { captureSlot, getActiveSlot, saveIfChanged } from '../core/save';
import { careerActionClock } from '../core/season';
import { getState, loadState, type GameState, type Player } from '../core/state';
import { prepareFacility } from '../data/club';
import { FACILITY_CATALOG, STARTING_FACILITIES } from '../data/facility';
import { overallRating } from '../data/player';
import { buildPrice } from '../systems/buildPrice';
import { prepareSigning } from '../systems/freeagency';
import { bookPlayerMovement, discoveredFreeAgents } from '../systems/playerCareer';
import { isFacilityOpen } from '../systems/unlocks';
import { suggestSpot, validatePlotPlacement } from '../world/placement';

export type FirstBuild = { kind: 'build'; id: typeof STARTING_FACILITIES[number]; cost: number; x: number; y: number };
export type FirstSigning = { kind: 'sign'; id: string; cost: number; player: Player };
export type FirstChoice = FirstBuild | FirstSigning;

/** A cheap option, then different positions, then the best remaining player.
 * All four starter facilities leave roster capacity and signing prices alone. */
export function firstChoices(s: GameState): { builds: FirstBuild[]; signings: FirstSigning[] } {
  const story = s.prologue;
  if (!story) return { builds: [], signings: [] };
  const builds: FirstBuild[] = [];
  if (!story.firstFacility) for (const id of STARTING_FACILITIES) {
    if (!isFacilityOpen(s, id)) continue;
    const spot = suggestSpot(s, id, { x: GRID_W / 2, y: GRID_H / 2 });
    if (!spot || !validatePlotPlacement(s, id, spot.x, spot.y).ok) continue;
    builds.push({ kind: 'build', id, cost: buildPrice(s, FACILITY_CATALOG[id]), ...spot });
  }
  const minimum = story.firstFacility || !builds.length ? 0 : Math.min(...builds.map(b => b.cost));
  const eligible: FirstSigning[] = [];
  if (!story.firstSigning) for (const player of discoveredFreeAgents(s)) {
    const preparation = prepareSigning(s, player.id);
    if (preparation.ok && preparation.fee + minimum <= s.money) {
      eligible.push({ kind: 'sign', player, id: player.id, cost: preparation.fee });
    }
  }
  eligible.sort((a, b) => a.cost - b.cost);
  const signings = eligible.slice(0, 1);
  eligible.sort((a, b) => overallRating(b.player) - overallRating(a.player));
  for (const varied of [true, false]) for (const choice of eligible) {
    if (signings.length === 4) break;
    if (!signings.includes(choice) && (!varied || !signings.some(c => c.player.position === choice.player.position))) {
      signings.push(choice);
    }
  }
  const fee = story.firstSigning ? 0 : signings[0]?.cost ?? Infinity;
  return { builds: builds.filter(b => b.cost + fee <= s.money), signings };
}

export type FirstDayResult = { ok: true } | { ok: false; message: string };
const stale = { ok: false, message: 'The club has changed. Reopen your save to see the latest choices.' } as const;

export function commitFirstChoice(quote: FirstChoice): FirstDayResult {
  const source = getState();
  const story = source.prologue;
  if (!story || !demoBlocked(source)) return stale;
  // A different tab might already have finished one or both steps.
  const { result } = captureSlot(getActiveSlot());
  const saved = result.status === 'ok' ? result.state.prologue : undefined;
  if (saved?.runId !== story.runId || saved.firstSigning !== story.firstSigning
      || saved.firstFacility !== story.firstFacility) return stale;

  const { builds, signings } = firstChoices(source);
  const clock = careerActionClock(source);
  let candidate: GameState;
  let announce: () => void;
  if (quote.kind === 'build') {
    const b = builds.find(b => b.id === quote.id && b.cost === quote.cost && b.x === quote.x && b.y === quote.y);
    if (!b) return stale;
    const built = prepareFacility(source, b.id, b.x, b.y, 1, b.cost);
    if (!built) return stale;
    const { facility, rngSeed } = built;
    candidate = bookPlayerMovement({
      ...source, rngSeed, facilities: [...source.facilities, facility],
      prologue: { ...story, firstFacility: facility.id },
    }, -b.cost, 'facilities', clock);
    announce = () => {
      bus.emit('facility:placed', facility);
      bus.emit('facility:built', undefined);
    };
  } else {
    if (!signings.some(p => p.id === quote.id && p.cost === quote.cost)) return stale;
    const deal = prepareSigning(source, quote.id, true);
    if (!deal.ok) return stale;
    candidate = { ...deal.next, prologue: { ...story, firstSigning: deal.signed.id } };
    announce = () => bus.emit('player:signed', deal.signed);
  }
  if (getState() !== source || !saveIfChanged(candidate, true)) {
    return { ok: false, message: 'Couldn’t save that choice. Nothing spent. Free some space and try again.' };
  }
  loadState(candidate);
  bus.emit('money:changed', {
    delta: -quote.cost, reason: `${quote.kind}:${quote.id}`, balance: candidate.money, booked: true,
    stamp: { season: clock.season, week: clock.week },
  });
  announce();
  if (clubReady(candidate)) bus.emit('commercial:clubReady', undefined);
  return { ok: true };
}
