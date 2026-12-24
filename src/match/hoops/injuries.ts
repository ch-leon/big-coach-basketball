// src/match/hoops/injuries.ts — men getting hurt (spec §13). A sheet gives each man his chance of
// it in a whole match; what decides it is drawn before the tip from its own stream of rolls, so
// a match in which nobody can be hurt plays the same to the last bit, and one man's luck never
// moves another's. Hurt, he limps until the whistle, which comes as soon as somebody has the ball
// under control; then he goes off and does not come back.
import { makeRng } from '../../utils/rng';
import { HOOPS } from './knobs';
import { keepsIt } from './phases/possession';
import { mustShoot } from './clock';
import { emit, holder, tag, ticks, type HoopsState, type Man } from './state';

/** Say when each man will be hurt, in ticks on the floor, if he is to be: minutes on the floor are what is dangerous. */
export function drawInjuries(men: readonly Man[], seed: number): void {
  const rng = makeRng((seed ^ 0x1f7a5c3d) >>> 0);
  const whole = HOOPS.match.quarters * HOOPS.clock.quarter;
  for (const m of men) {
    // One roll each, whoever is on the sheet.
    const roll = rng.next();
    const chance = Math.min(1, m.sheet.injury ?? 0);
    m.hurtAt = roll < chance ? ticks((roll / chance) * whole) : null;
  }
}

/** After a tick's running: has anybody on the floor just been hurt? */
export function stepInjuries(st: HoopsState): void {
  if (!st.clock.running) return;
  for (const p of st.players) {
    const m = p.man;
    if (m.hurt || m.hurtAt === null || m.played < m.hurtAt) continue;
    m.hurt = true;
    emit(st, 'injury', p.side, `${tag(p)} is hurt`, { player: p.id, quarter: st.clock.quarter });
  }
}

/** Play stops for a hurt man once the ball is held and nothing is on, and his side has somebody to send on. True when it has. */
export function stopsForHurt(st: HoopsState): boolean {
  const ph = st.phase;
  const h = holder(st);
  if (!h || !st.clock.running || st.subs.length || mustShoot(st)) return false;
  if (ph.kind !== 'bring-up' && !(ph.kind === 'half-court' && !ph.drive && !ph.post)) return false;
  const waits = st.players.some((p) => p.man.hurt && st.men.some((m) => m.side === p.side && !m.hurt && m.fouls < HOOPS.foul.out && !st.players.some((q) => q.man === m)));
  if (!waits) return false;
  keepsIt(st, h.body.pos);
  return true;
}
