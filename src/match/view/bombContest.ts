import { momentLift } from '../../art/match/moments';
import { BOMB_PLANT_TICKS, BOMB_RECOVERY_TICKS, type ContactPlayer, type HighCatchSnap, type PlantedPlayer, type Snapshot } from '../core/snapshot';

const ABORT_LAND_TICKS = 3;

interface ReachPose { action: 'highReach' | 'airCatch'; frame: number; lift: number }
export type HighCatchLift = (action: ReachPose['action'], frame: number, contested: boolean) => number;

export const defaultHighCatchLift: HighCatchLift = (action, frame, contested) => contested ? momentLift(action, frame) : 0;

export interface HighCatchPicture extends ReachPose {
  tick: number;
  primary: ContactPlayer;
  contenders: readonly PlantedPlayer[];
  at: HighCatchSnap['at'];
  plantTick: number;
  arrivesTick: number;
  releasedTick?: number;
}

function reachPose(cue: HighCatchSnap, tick: number, lift: HighCatchLift): ReachPose | undefined {
  const age = tick - cue.arrivesTick;
  if (tick < cue.plantTick || age > BOMB_RECOVERY_TICKS) return undefined;
  const contested = cue.players.length === 2;
  const released = cue.releasedTick;
  if (released !== undefined && tick >= released) {
    const since = tick - released + 1;
    const previousFrame = Math.max(0, Math.min(3, released - 1 - cue.arrivesTick + BOMB_PLANT_TICKS));
    const lastLift = released - 1 > cue.plantTick ? lift('highReach', previousFrame, contested) : 0;
    return { action: 'airCatch', frame: Math.min(5, 1 + since), lift: Math.round(lastLift * Math.max(0, 1 - since / ABORT_LAND_TICKS)) };
  }
  const action = age < 0 ? 'highReach' : 'airCatch';
  const frame = age < 0 ? tick === cue.plantTick ? 0 : Math.max(0, age + BOMB_PLANT_TICKS) : age;
  return { action, frame, lift: lift(action, frame, contested) };
}

/** Named at the plant; ownership can only come from a later real catch or spill. */
export function highCatch(s: Snapshot, lift = defaultHighCatchLift): HighCatchPicture | undefined {
  const cue = s.highCatch ?? s.bombContest;
  if (!cue || (s.phase && s.phase.kind !== 'play')) return undefined;
  const pose = reachPose(cue, s.tick, lift);
  if (!pose) return undefined;
  const f = s.ball.flight;
  if (s.tick < cue.arrivesTick && (!f || s.ball.holder || f.via !== 'kick' || f.grubber || f.arrivesTick !== cue.arrivesTick)) return undefined;
  if (s.tick >= cue.arrivesTick && f && (f.via !== 'bounce' || f.startedTick !== cue.arrivesTick)) return undefined;
  const winner = s.ball.holder && s.players.find(p => p.side === s.ball.holder!.side && p.slot === s.ball.holder!.slot
    && p.aerialCatchTick === cue.arrivesTick && p.caughtTick === cue.arrivesTick);
  const primary = winner?.who ? { side: winner.side, slot: winner.slot, who: winner.who }
    : f?.spill?.player ?? cue.primary ?? cue.players[1] ?? cue.players[0];
  return { ...pose, tick: s.tick, primary, contenders: cue.players, at: cue.at, plantTick: cue.plantTick, arrivesTick: cue.arrivesTick,
    ...(cue.releasedTick === undefined ? {} : { releasedTick: cue.releasedTick }) };
}
