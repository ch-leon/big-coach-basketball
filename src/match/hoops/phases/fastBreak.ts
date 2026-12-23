// src/match/hoops/phases/fastBreak.ts — the fast break (spec §5.9). A steal or a long
// rebound sends the ball straight the other way. Each man who just lost it may be caught
// flat; whoever is still ahead of the ball is back. With more runners than men back
// they go: the ball down the middle, a runner either side. The finish is a shot at the
// rim against whoever got there, or a pass to the open runner; no numbers, no break.
import { TICK_S } from '../../core/engine';
import { dist, type Vec } from '../../core/vec';
import { mustShoot } from '../clock';
import { attackDir, distToHoop } from '../court';
import { holds } from '../endgame';
import { HOOPS } from '../knobs';
import { guardSpot, send, spotOf, toward } from '../positions';
import { attack, cover } from '../tactics';
import { attackHoop, catchFlat, defenceOf, emit, holder, nearest, offenceOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { startBringUp } from './bringUp';
import { launchPass, stepPass, throwsLob } from './pass';
import { atRim, startShot } from './shot';

/** Is there a break on for the man with the ball? Starts it if so. */
export function tryFastBreak(st: HoopsState): boolean {
  const f = HOOPS.fastBreak;
  const h = holder(st);
  if (!h || holds(st)) return false;
  const hoop = attackHoop(st);
  const eta = (p: HoopsPlayer): number => dist(p.body.pos, hoop) / p.body.maxSpeed;
  const ball = eta(h) / f.pace;
  const back: number[] = [];
  for (const d of defenceOf(st)) {
    const flat = st.rng.next() * 100 < f.caught + cover(st).flat - f.perSpeed * (d.sheet.stats.speed - HOOPS.stat.baseline);
    if (flat) catchFlat(st, d, f.caughtFor);
    if (eta(d) + Math.max(0, d.flatUntil - st.tick) * TICK_S < ball) back.push(d.id);
  }
  const runners = offenceOf(st)
    .filter((p) => p.id === h.id || eta(p) <= ball + f.trail)
    .sort((a, b) => (a.id === h.id ? -1 : b.id === h.id ? 1 : eta(a) - eta(b)))
    .slice(0, Math.max(1, Math.round(f.runners)));
  const go = st.rng.next() * 100 < f.push + attack(st).push;
  if (!go || runners.length <= back.length) return false;
  st.fast = true;
  back.sort((a, b) => eta(st.players[a]!) - eta(st.players[b]!));
  st.phase = { kind: 'fast-break', start: st.tick, runners: runners.map((p) => p.id), back, dumped: false };
  emit(st, 'fast-break', h.side, `${tag(h)} leads the break, ${runners.length} on ${back.length}`, { player: h.id, detail: `${runners.length} on ${back.length}` });
  return true;
}

/** Nothing came of it: set up instead. */
function pullOut(st: HoopsState): void {
  st.fast = false;
  startBringUp(st);
}

/** Where everyone but the ball goes: runners down their lanes and in to the rim, the rest up the floor; the defence back. */
function runLanes(st: HoopsState, ph: { runners: number[]; back: number[] }, ball: HoopsPlayer | null, ballAt: Vec): void {
  const f = HOOPS.fastBreak;
  const m = HOOPS.move;
  const hoop = attackHoop(st);
  const dir = attackDir(st.offence);
  const mid = HOOPS.court.width / 2;
  const wings = ph.runners.map((id) => st.players[id]!).filter((p) => p !== ball).sort((a, b) => a.body.pos.y - b.body.pos.y);
  for (const p of offenceOf(st)) {
    if (p === ball) continue;
    const w = wings.indexOf(p);
    if (w < 0) {
      send(p, spotOf(p.side, p.slot), m.run, 'run');
      continue;
    }
    const wide = wings.length === 2 ? (w === 0 ? -1 : 1) : p.body.pos.y < mid ? -1 : 1;
    const close = distToHoop(p.body.pos, dir) < 2 * f.laneM;
    send(p, close ? { x: hoop.x - dir * HOOPS.drive.layupAt, y: hoop.y + wide * HOOPS.zones.rim * 0.7 } : { x: hoop.x - dir * f.laneM, y: mid + wide * f.laneM }, f.pace, 'run');
  }
  for (const d of defenceOf(st)) send(d, guardSpot(st, d, ballAt), f.chase, 'get-back');
  // The first man back stops the ball; a second takes the nearest runner.
  const [first, second] = ph.back.map((id) => st.players[id]!);
  if (first) send(first, toward(hoop, ballAt, Math.min(HOOPS.drive.helpAt, dist(hoop, ballAt))), f.chase, 'help');
  const mate = second && nearest(wings, second.body.pos);
  if (second && mate) send(second, toward(mate.p.body.pos, hoop, Math.min(HOOPS.defence.onBall, dist(mate.p.body.pos, hoop))), f.chase, 'help');
}

export function stepFastBreak(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'fast-break') return;
  const f = HOOPS.fastBreak;
  if (st.ball.kind === 'pass') {
    runLanes(st, ph, st.players[st.ball.receiver]!, ballAt);
    const lob = st.ball.lob === true;
    const caught = stepPass(st);
    if (caught) st.passes++;
    if (caught && lob && atRim(st, caught)) startShot(st, caught, 'catch', true);
    return;
  }
  const h = holder(st);
  if (!h) return;
  const dir = attackDir(st.offence);
  const hoop = attackHoop(st);
  runLanes(st, ph, h, ballAt);
  send(h, toward(hoop, h.body.pos, HOOPS.drive.layupAt), f.pace, 'drive');
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  const d = distToHoop(h.body.pos, dir);
  if (mustShoot(st)) return startShot(st, h, 'set');
  const near = nearest(defenceOf(st).filter((p) => st.tick >= p.flatUntil), h.body.pos);
  const stopped = near !== null && near.d < HOOPS.defence.onBall && dist(near.p.body.pos, hoop) < d;
  if (d > HOOPS.drive.finishAt && !(stopped && d < HOOPS.zones.short)) {
    if (st.tick - ph.start >= ticks(f.giveUp)) pullOut(st);
    return;
  }
  // At the rim, or met on the way in: a runner in the open gets it, once.
  if (!ph.dumped && near && near.d < HOOPS.shot.near) {
    const open = ph.runners
      .map((id) => st.players[id]!)
      .filter((p) => p !== h && distToHoop(p.body.pos, dir) < HOOPS.zones.short && nearest(defenceOf(st), p.body.pos)!.d > HOOPS.shot.tight);
    if (open.length && st.rng.next() * 100 < f.dump) {
      st.phase = { ...ph, dumped: true };
      const to = nearest(open, hoop)!.p;
      return launchPass(st, h, to, 'pass', to.body.pos, throwsLob(st, h, to, to.body.pos));
    }
  }
  startShot(st, h, 'set');
}
