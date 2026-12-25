// Recovery compatibility, independent of SAVE_VERSION and the build SHA.
import { activePack } from '../content';
import { ON_FIELD } from '../config';
import { HOOPS } from '../match/hoops/knobs';
import { cyrb53 } from '../utils/hash';

/**
 * Bump for ANY change that can alter reconstruction: simulation code, RNG draws
 * or their order, rule interpretation, sheet/input derivation,
 * AI, or result recording. Visual-only changes do not bump this revision.
 * No historical engines: only an exact identity match may replay old inputs.
 */
export const MATCH_ENGINE_REVISION = 5;

/** Canonical data order keeps object insertion order out of compatibility. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const bag = value as Record<string, unknown>;
    return `{${Object.keys(bag).sort().map(k => `${JSON.stringify(k)}:${canonical(bag[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The selected pack, how many play, and every number the match reads (hoops/knobs.ts), so retuning it changes the identity by itself. */
export function matchEngineIdentity(): string {
  return `hoops-live-${MATCH_ENGINE_REVISION}-${cyrb53(canonical({ pack: activePack().id, onField: ON_FIELD, rules: HOOPS }))}`;
}

export function isMatchEngineIdentity(value: unknown): value is string {
  return typeof value === 'string' && /^hoops-live-[1-9]\d{0,8}-[0-9a-f]{14}$/.test(value);
}
