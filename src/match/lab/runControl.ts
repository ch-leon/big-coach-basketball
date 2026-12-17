// src/match/lab/runControl.ts — the sport-neutral half of a match lab (BAK-207 §4,
// #1596): owning the Runner, play/pause/step/speed, scrub and reseed, Flag codes,
// and the seed/teams/tick part of the lab's URL hash. It knows nothing of the sport:
// it imports only from core/, so another sim's lab can drive its Runner with it.
// controller.ts adds the rugby league options on top.
import { Runner, type EngineSnapshot, type RunSpeed, type SimFactory } from '../core/engine';
import { decodeFlag, encodeFlag } from '../core/flag';

export const DEFAULT_SEED = 1;

/** The moment a lab URL or Flag code points at: seed, teams, tick and the Flag's note. */
export interface RunPoint {
  seed: number;
  home: string;
  away: string;
  /** Tick to seek to on load (from a Flag code). */
  tick: number;
  /** Note carried by a loaded Flag code. */
  note: string;
}

/** The query part of a `#name?…` hash (empty when there is none). */
export function hashQuery(hash: string): URLSearchParams {
  return new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');
}

/** `flag=nrl1:...` wins; otherwise `seed`, `home`, `away` and `tick`, each falling back to its default. */
export function parseRunPoint(sp: URLSearchParams, defaults: { home: string; away: string }): RunPoint {
  const flag = sp.get('flag') ? decodeFlag(sp.get('flag')!) : null;
  if (flag) return { seed: flag.seed, tick: flag.tick, home: flag.home, away: flag.away, note: flag.note };
  const seed = Number(sp.get('seed'));
  const tick = Number(sp.get('tick'));
  return {
    seed: Number.isInteger(seed) && seed > 0 ? seed : DEFAULT_SEED,
    home: sp.get('home') || defaults.home,
    away: sp.get('away') || defaults.away,
    tick: Number.isInteger(tick) && tick > 0 ? tick : 0,
    note: '',
  };
}

/** `seed`, `home`, `away`, then `tick` when past kick-off: the start of every lab hash; a sport's own keys follow. */
export function runPointParams(p: { seed: number; home: string; away: string; tick?: number }): URLSearchParams {
  const sp = new URLSearchParams({ seed: String(p.seed), home: p.home, away: p.away });
  if (p.tick) sp.set('tick', String(p.tick));
  return sp;
}

/** `live.receiverMargin:0,fatigue.runCost:1.2` → overrides; a pair that is not `name:number` is dropped. */
export function parseKnobs(text: string | null): Record<string, number> | undefined {
  if (!text) return undefined;
  const out: Record<string, number> = {};
  for (const pair of text.split(',')) {
    const at = pair.lastIndexOf(':');
    const name = pair.slice(0, at).trim();
    const value = Number(pair.slice(at + 1));
    if (at > 0 && name && pair.slice(at + 1).trim() !== '' && Number.isFinite(value)) out[name] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The `knobs=` value for a set of overrides (parseKnobs reads it back). */
export function knobsText(knobs: Readonly<Record<string, number>>): string {
  return Object.entries(knobs).map(([name, value]) => `${name}:${value}`).join(',');
}

/**
 * Drives one Runner for a lab, DOM-free. The sport's lab extends it and builds the
 * factory from its own options; seeking to a loaded tick is left to that subclass,
 * so its own state is ready before the first replay. Generic over the sim's snapshot,
 * like the Runner; left out, it is the engine's default (`Runner['cur']`), so the
 * rugby league lab names no type here and this file imports none (#1609).
 */
export class RunControl<S extends EngineSnapshot = Runner['cur']> {
  readonly runner: Runner<S>;
  private readonly teams: { home: string; away: string };

  constructor(factory: SimFactory<S>, seed: number, teams: { home: string; away: string }, onStep?: (runner: Runner<S>) => void) {
    this.teams = { home: teams.home, away: teams.away };
    this.runner = new Runner(factory, seed);
    // Install lab observers before the first seek. Replaying a Flag still visits each tick.
    if (onStep) this.runner.onStep = () => onStep(this.runner);
  }

  get seed(): number {
    return this.runner.seed;
  }
  get tick(): number {
    return this.runner.tick;
  }

  play(): void {
    this.runner.play();
  }
  pause(): void {
    this.runner.pause();
  }
  toggle(): void {
    this.runner.toggle();
  }
  step(): void {
    this.runner.step();
  }
  setSpeed(s: RunSpeed): void {
    this.runner.setSpeed(s);
  }
  seek(tick: number): void {
    this.runner.seek(tick);
  }
  reseed(seed: number): void {
    this.runner.reseed(seed);
  }
  update(realMs: number): void {
    this.runner.update(realMs);
  }

  /** A Flag code for the moment on screen now. */
  flag(note: string): string {
    return encodeFlag({ seed: this.runner.seed, tick: this.runner.tick, home: this.teams.home, away: this.teams.away, note });
  }
}
