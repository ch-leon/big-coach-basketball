// src/analytics/posthogClient.ts — the one module that imports the PostHog SDK (#450).
//
// Only ever loaded by index.ts's dynamic import, once the title screen is up, so the SDK
// is its own chunk and never in the first load. The slim build: the core client
// with only the official error-tracking extension (#548). Our guarded listeners
// queue early errors; SDK autocapture stays off to avoid a second capture path.
// Handled game failures (#1663) go through the same captureException, without a stack.

import posthog from 'posthog-js/dist/module.slim';
import { ErrorTrackingExtensions } from 'posthog-js/dist/extension-bundles';
import { EXCEPTION_MESSAGE } from './exceptions';
import { HANDLED_SOURCE, HANDLED_TYPE, handledValue } from './handledFailures';
import type { AnalyticsSetup } from './config';
import type { AnalyticsClient } from './index';
import { clientConfig } from './clientConfig';

export function createClient(setup: AnalyticsSetup): AnalyticsClient {
  posthog.init(setup.token, { ...clientConfig(setup), __extensionClasses: ErrorTrackingExtensions });
  return {
    captureException(error, props) {
      const safe = new Error(EXCEPTION_MESSAGE);
      safe.name = error.type;
      safe.stack = `${error.type}: ${EXCEPTION_MESSAGE}\n${error.frames.map((f) => `    at ${f.filename}:${f.lineno}:${f.colno}`).join('\n')}`;
      posthog.captureException(safe, props);
    },
    captureHandledFailure(failure, props) {
      // #1663: no stack, no message; before_send rebuilds it from the allowlist.
      const value = handledValue(failure.operation, failure.code);
      const safe = new Error(value);
      safe.name = HANDLED_TYPE;
      safe.stack = `${HANDLED_TYPE}: ${value}`;
      posthog.captureException(safe, { ...props, exception_source: HANDLED_SOURCE, failure_operation: failure.operation, failure_code: failure.code });
    },
    capture(name, props) {
      posthog.capture(name, props);
    },
  };
}
