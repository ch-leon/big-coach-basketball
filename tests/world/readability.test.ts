import { describe, it, expect } from 'vitest';
import {
  NAME_TAG_MS,
  TICKER_MAX_CHARS,
  ZOOM_CLOSE,
  ZOOM_DEFAULT,
  ZOOM_WIDE,
  carrierMarkerTarget,
  easeZoom,
  stepZoom,
  ZOOM_STEP_MS,
  nameTagFor,
  surname,
  truncateTicker,
  zoomForEvent,
} from '../../src/world/readability';
import type { MatchEvent } from '../../src/sim/events';
