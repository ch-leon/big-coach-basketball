// src/analytics/handledFailures.ts — handled game failures as fixed codes (#1663). Pure.
//
// A failure the game caught and showed the player (a save that could not be written or
// read, a start that failed) goes to PostHog's Error Tracking as a handled `$exception`:
// a fixed type, a value made only from the operation and code below, no stack frames, and
// the same build/platform/app_env context as every event. Never the error's message, a
// stack, save data, names, addresses or anything typed. index.ts queues, dedups and caps
// them; sanitizeHandledProperties is the last gate (before_send, via exceptions.ts) and
// rebuilds the event from this allowlist alone.
import { sanitize } from './events';
import { SAVE_LOAD_CODES, SAVE_WRITE_CODES } from '../core/saveFailures';

/** The exception type every handled report carries. */
export const HANDLED_TYPE = 'GameFailure';
/** Per page: each operation and code once, and at most this many in all. */
export const HANDLED_MAX = 5;
/** The `exception_source` that marks a handled report on its way to before_send. */
export const HANDLED_SOURCE = 'handled';

/**
 * Every operation and the codes it may report. `probe` is the synthetic report a person
 * asks for to check the pipeline (`?analytics-probe=handled`, docs/qa/posthog-error-reporting.md).
 */
export const HANDLED_CODES = {
  save_write: SAVE_WRITE_CODES,
  save_load: SAVE_LOAD_CODES,
  startup: ['failed'],
  probe: ['synthetic_probe'],
} as const satisfies Record<string, readonly string[]>;
export type HandledOperation = keyof typeof HANDLED_CODES;
export type HandledCode<O extends HandledOperation = HandledOperation> = (typeof HANDLED_CODES)[O][number];
export interface HandledFailure { operation: HandledOperation; code: string }

export function isHandledFailure(operation: unknown, code: unknown): operation is HandledOperation {
  return typeof operation === 'string' && Object.prototype.hasOwnProperty.call(HANDLED_CODES, operation)
    && typeof code === 'string' && (HANDLED_CODES[operation as HandledOperation] as readonly string[]).includes(code);
}

/** The exception's value, and the PostHog issue it groups under: `save_write_quota`. */
export function handledValue(operation: HandledOperation, code: string): string {
  return `${operation}_${code}`;
}

/** Last gate for a handled report: rebuilt from the allowlist, anything else dropped. */
export function sanitizeHandledProperties(props: Record<string, unknown>): Record<string, unknown> | null {
  const context = sanitize('season_finished', props);
  const operation = props.failure_operation;
  const code = props.failure_code;
  if (!context || !isHandledFailure(operation, code)) return null;
  const value = handledValue(operation, code as string);
  return {
    ...context,
    failure_operation: operation,
    failure_code: code,
    $exception_level: 'error',
    $exception_fingerprint: value,
    $exception_list: [{ type: HANDLED_TYPE, value, mechanism: { type: 'generic', handled: true } }],
    $lib: 'web',
    ...(typeof props.$lib_version === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(props.$lib_version) ? { $lib_version: props.$lib_version } : {}),
    ...(typeof props.token === 'string' && /^phc_[A-Za-z0-9_-]{16,}$/.test(props.token) ? { token: props.token } : {}),
    distinct_id: '$posthog_cookieless',
    $process_person_profile: false,
    $cookieless_mode: true,
  };
}
