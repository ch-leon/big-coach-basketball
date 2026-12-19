// Seed clips recorded before rival Gold stars (Specials 5/6, #1584): a strong rival's best
// man now holds one trait at III (specials.md, Tiers; D3), which changes how a match against
// that club plays out. These clips play with no Gold star, as they were recorded. Gold stars
// have their own tests (rivalGoldStar, rivalSpecials). Import this FIRST in the test file,
// before anything that loads src/data/traits.ts.
import { vi } from 'vitest';

vi.mock('../../src/data/traits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/data/traits')>()),
  GOLD_STAR_STRENGTH: Number.POSITIVE_INFINITY,
}));
