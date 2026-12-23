// src/match/view/runOn.ts — the sides run out for a half (docs/specs/match-intros.md): out of the
// tunnel on halfway, each to where the sim has him for the kick-off. Drawn only, like the walk-off
// (walkOff.ts): the match is held on its kick-off tick meanwhile, so the sim never sees it. A pure
// function of the snapshot and how long they have been running.
import type { Snapshot } from '../core/snapshot';
import { hashString } from '../../art/match/kit';
import { TUNNEL, type BreakMan, type BreakScene } from './walkOff';

/** How long the run-out takes (real ms): the opening, the second half, and either at ×4 and ×8. */
export const RUN_OUT_MS = 3700;
export const RUN_BACK_MS = 3200;
export const RUN_FAST_MS = 1500;
/** Under reduced motion they fade in on their spots instead. */
export const RUN_STILL_MS = 500;
/** Their pace (m/s): a jog out for the cameras. A man with further to go than the time allows is already on his way when it starts. */
export const RUN_MPS = 9;
/** The last man is on his spot this share of the way through; the rest get there up to RUN_SPREAD earlier. */
const RUN_LAST = 0.94;
const RUN_SPREAD = 0.3;
/** Metres over which a man fades in out of the tunnel's mouth. */
const RUN_FADE_M = 3;
/** Real ms per frame of the run cycle (frames 6–11, as in the walk-off). */
const RUN_STEP_MS = 80;

/** The run-out on screen: `ms` gone of `total`, or not begun (`ms` null: nobody is out yet). `still`: reduced motion. */
export interface RunOn { ms: number | null; total: number; still?: boolean }

/** They are all on their spots: drawn in place of the old fade-in (`walk-on`) until the second half's kick-off is taken. */
export const RUN_DONE: RunOn = { ms: 1, total: 1 };

/** Where every man is drawn `run.ms` into the run-out. */
export function runOnScene(s: Snapshot, run: RunOn): BreakScene {
  const men = s.players.map((p): BreakMan => {
    const man: BreakMan = { side: p.side, slot: p.slot, dx: 0, dy: 0, alpha: 1, action: null, frame: 0, gait: -1, slump: false };
    if (p.binned || p.absent) return man; // in the bin's seat, or nobody at all
    if (run.ms === null) return { ...man, alpha: 0 };
    const t = Math.max(0, Math.min(run.total, run.ms));
    if (run.still) return { ...man, alpha: Math.min(1, t / Math.max(1, run.total * 0.6)) };
    const gate = { x: TUNNEL.x + (p.side === 'home' ? -TUNNEL.sideM : TUNNEL.sideM), y: TUNNEL.y };
    const ux = p.x - gate.x; const uy = p.y - gate.y; const d = Math.hypot(ux, uy);
    if (d < 0.01) return man;
    // His own arrival, so they string out rather than land as one.
    const spread = (hashString(`${p.who ?? p.slot}/${p.side}`) % 100) / 100;
    const arrive = run.total * (RUN_LAST - RUN_SPREAD * spread);
    // At ×4 and ×8 there is less time for the same ground: quicker, not from further out.
    const mps = RUN_MPS * Math.max(1, RUN_BACK_MS / run.total);
    const left = Math.max(0, (arrive - t) / 1000 * mps);
    const out = d - left;
    if (out <= 0) return { ...man, alpha: 0 };
    man.alpha = Math.min(1, out / RUN_FADE_M);
    if (left > 0) {
      man.dx = -ux / d * left; man.dy = -uy / d * left;
      man.action = 'run'; man.gait = 6 + Math.floor(t / RUN_STEP_MS + p.slot) % 6; man.frame = man.gait % 6;
      man.toward = { x: ux, y: uy };
    }
    return man;
  });
  return { kind: 'run-on', men };
}

/** How long the run-out takes at this playing speed. */
export function runOnMs(half: 1 | 2, speed: number, still: boolean): number {
  if (still) return RUN_STILL_MS;
  if (speed >= 4) return RUN_FAST_MS;
  return half === 1 ? RUN_OUT_MS : RUN_BACK_MS;
}
