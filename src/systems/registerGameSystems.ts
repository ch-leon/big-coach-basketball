import { registerAllStarSystem } from './allStarCommit';
import { registerTrainingSystem } from './training';
import { registerEconomySystem, registerFinanceSystem } from './economy';
import { registerFixturesSystem } from './fixtures';
import { registerPlayerMatchSystem } from './matchday';
import { registerFreeAgencySystem } from './freeagency';
import { registerMoraleSystem } from './morale';
import { registerAgingSystem } from './aging';
import { registerYouthSystem } from './youth';
import { registerStatsSystem } from './stats';
import { registerBoardSystem } from './board';
import { registerEventsSystem } from './events';
import { registerRivalsSystem } from './rivals';
import { registerUnlockSystem } from './unlocks';

/**
 * Install the week and season systems in tie-breaking order. Return the finance
 * unsubscribe so the QA entry point can reset it with the other hooks.
 */
export function registerGameSystems(): () => void {
  registerAllStarSystem();
  registerTrainingSystem();
  registerEconomySystem();
  const unregisterFinance = registerFinanceSystem();
  registerFixturesSystem();
  registerPlayerMatchSystem();
  registerFreeAgencySystem();
  registerMoraleSystem();
  registerAgingSystem();
  registerYouthSystem();
  registerStatsSystem();
  registerBoardSystem();
  registerEventsSystem();
  registerRivalsSystem();
  registerUnlockSystem();
  return unregisterFinance;
}
