// src/match/core/knobs.ts — the knob registry: names a sim's tuning knobs by
// dotted path ("wrestle.gripBase", "presets.defence.rush.lineSpeed") over a
// root table of groups, checks a set of overrides, applies them with a way
// back, and lists every knob with its value (balance/README.md). The tables
// and the rule for which sparse paths may be created belong to the sport;
// league/tuning.ts builds rugby league's registry from its own (#1597).
// Overrides are module state: apply, run, restore — one experiment at a time,
// never in the game.

export type Overrides = Readonly<Record<string, number>>;

export interface KnobRegistryOptions {
  /**
   * May this path create a key that isn't there yet? For fields a table lists
   * sparsely; by default none, so every path must name an existing number and
   * a typo fails.
   */
  creatable?: (parts: readonly string[]) => boolean;
  /** Where to find the knob names, added to the "no such knob" line in brackets. */
  hint?: string;
}

export interface KnobRegistry {
  /** Problems with a set of overrides, one line each (empty when it is fine). */
  check(over: Overrides): string[];
  /**
   * Apply overrides; returns a function that puts every knob back exactly as it
   * was. Throws on an unknown path or a non-number value, before changing anything.
   */
  apply(over: Overrides): () => void;
  /** Every numeric knob and its current value, by path. */
  list(): { path: string; value: number }[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

interface Change {
  obj: Obj;
  key: string;
  had: boolean;
  old: unknown;
}

/** The registry over `root`, whose keys are the knob groups (the first segment of a path). */
export function knobRegistry(root: object, opts: KnobRegistryOptions = {}): KnobRegistry {
  const creatable = opts.creatable ?? ((): boolean => false);
  const missing = opts.hint ? `no such knob (${opts.hint})` : 'no such knob';

  /** Whether a path names a knob: an existing number, or a sparse field it may create. */
  const resolves = (path: string): boolean => {
    const parts = path.split('.');
    let obj: unknown = root;
    for (let i = 0; i < parts.length; i++) {
      if (!isObj(obj)) return false;
      const k = parts[i]!;
      if (!(k in obj)) return creatable(parts);
      obj = obj[k];
    }
    return typeof obj === 'number';
  };

  const check = (over: Overrides): string[] => {
    const errors: string[] = [];
    for (const [path, value] of Object.entries(over)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) errors.push(`${path}: value must be a number`);
      else if (!resolves(path)) errors.push(`${path}: ${missing}`);
    }
    return errors;
  };

  const apply = (over: Overrides): (() => void) => {
    const errors = check(over);
    if (errors.length) throw new Error(`Bad tuning:\n  ${errors.join('\n  ')}`);
    const changes: Change[] = [];
    for (const [path, value] of Object.entries(over)) {
      const parts = path.split('.');
      let obj = root as Obj;
      for (const k of parts.slice(0, -1)) {
        if (!isObj(obj[k])) {
          changes.push({ obj, key: k, had: false, old: undefined });
          obj[k] = {};
        }
        obj = obj[k] as Obj;
      }
      const leaf = parts[parts.length - 1]!;
      changes.push({ obj, key: leaf, had: leaf in obj, old: obj[leaf] });
      obj[leaf] = value;
    }
    return (): void => {
      for (const c of changes.reverse()) {
        if (c.had) c.obj[c.key] = c.old;
        else delete c.obj[c.key];
      }
    };
  };

  const list = (): { path: string; value: number }[] => {
    const out: { path: string; value: number }[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'number') out.push({ path, value: v });
      else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    };
    walk(root, '');
    return out;
  };

  return { check, apply, list };
}
