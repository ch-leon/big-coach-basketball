import type { BallFlightSnap, PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import { callingPass, flightPlayer } from '../../../match/view/handling';
import { strideFor, tiredLevel, type PlayerPicture } from '../../../match/view/playerPicture';
import { screenHeading, screenPlayerFacing } from '../../../match/view/screenFacing';
import { hand, type Uniform } from './frame';
import { travelView } from './plant';
import { substep, type PitchPicture } from './pose';

/** The same release sample LiveView asks for, from the recorded launch rather than today's runner. */
function launch(person: Uniform, f: BallFlightSnap, dir: number) {
  const start = f.source!;
  const player: PlayerSnap = { ...start.player, ...f.from, pose: 'run', speed: start.speed, headX: start.headX,
    headY: start.headY, odometer: start.odometer, legs: start.legs, blown: start.blown };
  const tired = tiredLevel(player);
  const carry: PlayerPicture = {
    who: start.player.who, action: 'carry', frame: 0, possession: true,
    ...screenPlayerFacing(start, start, dir), strideFrame: strideFor(player, player, f.startedTick),
    ...(tired ? { tired } : {}),
  };
  return hand(person, travelView(carry, player), substep(player, carry));
}

/** A pass must already exist. Arrival can use the last real flight, even on a cold seek. */
export function aim(p: PlayerPicture, person: Uniform, prev: Snapshot, cur: Snapshot, dir: number): PitchPicture {
  // The dummy picture faces its target. Flip the actor back to its travel
  // side and turn only the upper body for the actual show of the ball.
  if (p.action === 'dummyPass' && p.frame >= 3) {
    return { ...p, left: !p.left, ...(p.frame === 4 ? { turn: true } : {}) };
  }
  // The take picture already faces the return. The last beat has tucked
  // the ball into that side, after reaching across it on the first two.
  if (p.action === 'intercept' && (p.frame === 3 || p.frame === 4)) return { ...p, turn: true };
  // Face the actual dummy half while asking for the ball. The turn
  // mirrors the upper body only, just as it does during the incoming pass.
  if (p.action === 'call') {
    const call = callingPass(cur);
    if (!call || call.player.who !== p.who) return p;
    const target = flightPlayer(cur, call.player);
    const from = flightPlayer(cur, cur.passCall?.from);
    if (!from || !target) return p;
    const dx = screenHeading(from.x - target.x, from.y - target.y, dir).x;
    return dx && p.left !== (dx < 0) ? { ...p, turn: true } : p;
  }
  if (p.action !== 'receive' && p.action !== 'pass' && p.action !== 'catch') return p;
  const f = cur.ball.flight ?? (prev.tick + 1 === cur.tick && prev.ball.flight?.arrivesTick === cur.tick
    ? prev.ball.flight : undefined);
  if (f?.via !== 'pass') return p;
  const passing = p.action === 'pass';
  if ((passing ? f.source?.player : f.receiver)?.who !== p.who) return p;
  const dx = screenHeading(f.to.x - f.from.x, f.to.y - f.from.y, dir).x;
  if (!dx) return p;
  const turn = p.left !== (passing ? dx < 0 : dx > 0);
  return {
    ...p, ...(turn ? { turn: true } : {}),
    ...(passing && f.startedTick === cur.tick ? { release: launch(person, f, dir) } : {}),
  };
}
