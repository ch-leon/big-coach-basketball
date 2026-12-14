// Import the story first, as the production entry can do through the booking
// checks. Story registration must wait for module initialization to finish.
import { expect, it } from 'vitest';
import { discovery } from '../../src/systems/miniMissions/discovery';
import { miniMissionVariant } from '../../src/systems/miniMissions/variants';

it('resolves the discovery story when its module loads before the registry', () => {
  expect(miniMissionVariant('unhappyTalk')).toBe(discovery);
});
