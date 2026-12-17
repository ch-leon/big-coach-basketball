// src/match/balance/sweep.ts — a balance plan's variants and cells, for any
// sport (balance/README.md): hand-written variants (knob overrides by name)
// crossed with a sweep of values, each run on every scenario. Pure, and
// generic over the scenario: the sport's plan (plan.ts for rugby league)
// says who plays whom and checks the knob names.
import type { Overrides } from '../core/knobs';

export interface VariantSpec {
  name: string;
  tuning?: Overrides;
}

/** What every sport's plan has; its scenarios are the sport's own. */
export interface SweepPlan<S extends { name: string }> {
  name: string;
  description?: string;
  /** Matches per cell. */
  seeds: number;
  /** Leave out for whole matches. A number plays one stretch of that many minutes instead. */
  minutes?: number;
  /** Overrides under every variant (the experiment's fixed ground). */
  base?: Overrides;
  scenarios: S[];
  /** Hand-written variants; a "baseline" with no overrides is added first unless one is listed. */
  variants?: VariantSpec[];
  /** Every combination of these values becomes a variant (crossed with `variants`). */
  sweep?: Record<string, number[]>;
}

/** One unit of work: a variant on a scenario. */
export interface Cell<S> {
  variant: VariantSpec;
  scenario: S;
}

export const cellKey = (c: { variant: { name: string }; scenario: { name: string } }): string => `${c.variant.name} | ${c.scenario.name}`;

const fmt = (v: number): string => String(+v.toPrecision(6));

/** The plan's variants in run order: baseline first, then the hand-written ones crossed with the sweep. */
export function expandVariants(p: { base?: Overrides; variants?: VariantSpec[]; sweep?: Record<string, number[]> }): VariantSpec[] {
  const hand = p.variants?.length ? p.variants : [];
  const axes = Object.entries(p.sweep ?? {});
  let combos: Overrides[] = [{}];
  for (const [k, vals] of axes) combos = combos.flatMap((c) => vals.map((v) => ({ ...c, [k]: v })));
  const label = (o: Overrides): string => Object.entries(o).map(([k, v]) => `${k}=${fmt(v)}`).join(', ');
  const out: VariantSpec[] = [];
  const add = (name: string, tuning: Overrides): void => {
    out.push({ name, tuning: { ...(p.base ?? {}), ...tuning } });
  };
  if (!hand.some((v) => !v.tuning || Object.keys(v.tuning).length === 0)) add('baseline', {});
  const sources = hand.length ? hand : [{ name: '', tuning: {} }];
  for (const h of sources) {
    for (const c of combos) {
      const name = [h.name, label(c)].filter(Boolean).join(' · ') || 'baseline';
      if (name === 'baseline' && out.some((v) => v.name === 'baseline')) continue;
      add(name, { ...(h.tuning ?? {}), ...c });
    }
  }
  return out;
}

/** Every cell, variant-major (all scenarios of a variant run together). */
export function cellsOf<S extends { name: string }>(p: SweepPlan<S>): Cell<S>[] {
  return expandVariants(p).flatMap((variant) => p.scenarios.map((scenario) => ({ variant, scenario })));
}
