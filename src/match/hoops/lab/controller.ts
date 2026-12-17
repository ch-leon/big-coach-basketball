// src/match/hoops/lab/controller.ts — the basketball lab's state, DOM-free: the shared
// RunControl (play, pause, step, speed, seek, reseed, Flag codes) on a HoopsSim, and
// the `#hooplab` URL hash in the same shape as the rugby league lab's
// (`#hooplab?seed=7&home=red&away=blue&tick=120`, or `#hooplab?flag=nrl1:…`).
// A team id may carry its rating (`blue72`), so a Flag code rebuilds both sides.
import type { Runner } from '../../core/engine';
import { RunControl, hashQuery, knobsText, parseKnobs, parseRunPoint, runPointParams, type RunPoint } from '../../lab/runControl';
import { hoopsFactory } from '../sim';
import { labSides } from '../sheets';
import type { HoopsSnapshot } from '../snapshot';

export const HOOPLAB_HASH = '#hooplab';
export const DEFAULT_HOME = 'red';
export const DEFAULT_AWAY = 'blue';

export interface HoopLabParams extends RunPoint {
  /** Knob overrides by name (`knobs=shot.three:40,rebound.offence:30`), as the tuning reference names them. */
  knobs?: Record<string, number>;
}

export function isHoopLabHash(hash: string): boolean {
  return hash === HOOPLAB_HASH || hash.startsWith(`${HOOPLAB_HASH}?`);
}

/** `#hooplab`, `#hooplab?seed=7&home=red&away=blue72&tick=120` or `#hooplab?flag=nrl1:…` → params. */
export function parseHoopLabHash(hash: string): HoopLabParams {
  const sp = hashQuery(hash);
  const point = parseRunPoint(sp, { home: DEFAULT_HOME, away: DEFAULT_AWAY });
  const knobs = parseKnobs(sp.get('knobs'));
  return { ...point, ...(knobs ? { knobs } : {}) };
}

export function hoopLabHash(p: { seed: number; home: string; away: string; tick?: number; knobs?: Record<string, number> | undefined }): string {
  const sp = runPointParams(p);
  if (p.knobs && Object.keys(p.knobs).length) sp.set('knobs', knobsText(p.knobs));
  return `${HOOPLAB_HASH}?${sp.toString()}`;
}

export class HoopLabController extends RunControl<HoopsSnapshot> {
  readonly params: HoopLabParams;

  constructor(params: HoopLabParams, onStep?: (runner: Runner<HoopsSnapshot>) => void) {
    const sides = labSides(params.home, params.away);
    super(hoopsFactory(sides.home, sides.away), params.seed, params, onStep);
    this.params = { ...params };
    if (params.tick > 0) this.runner.seek(params.tick);
  }

  override reseed(seed: number): void {
    this.params.seed = seed;
    super.reseed(seed);
  }

  /**
   * The address the lab writes when it opens: the loaded seed, teams, knobs and tick, as the
   * rugby league lab does (boot.ts writes `labHash(params)` once, tick and all). A Flag
   * code becomes its seed, teams and tick. Copied while paused there, it reopens there.
   */
  address(): string {
    return hoopLabHash(this.params);
  }

  /** The URL hash that reopens the lab on these teams and seed (and this tick). */
  hash(withTick = false): string {
    return hoopLabHash({ ...this.params, seed: this.runner.seed, tick: withTick ? this.runner.tick : 0 });
  }

  /** The last `n` things that happened, newest first, in words, with the side that did each. */
  feed(n: number): { text: string; side: 'home' | 'away' }[] {
    return this.runner.history
      .filter((e) => e.kind !== 'possession')
      .slice(-n)
      .reverse()
      .map((e) => ({ text: e.text, side: e.side }));
  }
}
