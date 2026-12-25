import type { Player } from '../core/state';
import { DRILLS } from '../data/drills';
import { canAfford, drillBlock, drillGain, drillPlaces, drillUnlocked, previewDrill, type DrillClub, type DrillPreview } from '../systems/drills';

/**
 * The session a coach would pick: of the drills he can unlock and afford, the
 * one whose best-placed players gain most (ties to catalogue order). He picks from
 * `pool`, and takes `most` players at most. Null once no affordable drill adds
 * anything. Uses the game's own preview.
 */
export function bestSession(club: DrillClub, most: number, pool: readonly Player[] = club.squad): DrillPreview | null {
  let best: DrillPreview | null = null;
  let bestGain = 0;
  for (const drill of DRILLS) {
    if (drill.effect.kind !== 'stat' || !drillUnlocked(club.facilities, drill) || !canAfford(club, drill)) continue;
    const stat = drill.effect.stat, base = drill.effect.gain;
    const picks = pool.filter(p => drillBlock(club, drill, p) === null)
      .map((p, i) => ({ id: p.id, gain: drillGain(p, stat, base), i }))
      .sort((a, b) => b.gain - a.gain || a.i - b.i).slice(0, Math.min(most, drillPlaces(club.facilities, drill)));
    if (!picks.length) continue;
    const result = previewDrill(club, drill.id, picks.map(p => p.id));
    if (!result.ok) throw new Error(`Drill setup refused ${drill.id}: ${result.message}`);
    const gain = result.preview.players.reduce((sum, p) => sum + p.gain, 0);
    if (gain > bestGain) { best = result.preview; bestGain = gain; }
  }
  return best;
}
