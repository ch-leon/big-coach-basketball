// Seed clips recorded before specials (#1580 to #1582) moved them: Line him up (Hitman,
// to the end of the half) changes rival defences in ordinary matches, so these clips play
// with specials off, as they were recorded. Specials have their own tests.
import { afterAll, beforeAll } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';

let restore: (() => void) | undefined;
beforeAll(() => {
  restore = applyTuning({ 'specials.on': 0 });
});
afterAll(() => {
  restore?.();
});
