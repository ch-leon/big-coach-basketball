import type { PersonaConfig } from './types';
import minMaxer from './configs/min-maxer';

// Spending strategies for the pilot (#562): the Min-maxer's coaching with only the use of cash changed, so a gap
// between two of them on the same seeds is down to spending. Kept out of `configs`, so `--personas all` and the
// Classic baseline do not grow; run them with `--personas strategies`.

/** Left in the bank for the coach's first choice, for a side short of 13, and for everything else. */
const FIRST = 5_000;
const COVER = 5_000;
const SPARE = 60_000;
const CAUTIOUS = 100_000;

type Reserves = { signings: number; buildings: number; staff: number; cap: NonNullable<PersonaConfig['capUpgrade']> };
const strategy = (id: string, label: string, goal: string, r: Reserves): PersonaConfig => ({
  ...minMaxer, id, label, goals: [goal],
  // Drills are what most buildings are for, so without them a building-first coach pays for nothing. The Sponsor
  // Board brings in the sponsors' cash, so a club that courts them is in the check for runaway balances.
  drills: true,
  facilities: { ...minMaxer.facilities, builds: [...minMaxer.facilities.builds, 'sponsorBoard'], reserve: r.buildings },
  recruits: { ...minMaxer.recruits, reserve: r.signings, coverReserve: COVER },
  staff: { ...minMaxer.staff, reserve: r.staff },
  capUpgrade: r.cap,
});

export const STRATEGIES: readonly PersonaConfig[] = [
  strategy('recruitment-first', 'Recruitment first', 'Spend on players, then on what is left',
    { signings: FIRST, buildings: SPARE, staff: 15_000, cap: { policy: 'spare', reserve: SPARE } }),
  strategy('development-first', 'Development first', 'Spend on buildings, then on what is left',
    { signings: SPARE, buildings: FIRST, staff: 15_000, cap: { policy: 'spare', reserve: SPARE } }),
  strategy('cap-first', 'Cap upgrade first', 'Raise the salary cap as soon as it is on sale',
    { signings: 10_000, buildings: 15_000, staff: 15_000, cap: { policy: 'first', reserve: FIRST } }),
  // The control: no first choice and no large balance, so it shows whether waiting helps or only the even mix.
  strategy('balanced', 'Balanced', 'Spend on whatever comes up, straight away',
    { signings: 10_000, buildings: 15_000, staff: 15_000, cap: { policy: 'spare', reserve: SPARE } }),
  strategy('conservative', 'Conservative', 'Keep a large balance before any purchase',
    { signings: CAUTIOUS, buildings: CAUTIOUS, staff: CAUTIOUS, cap: { policy: 'spare', reserve: CAUTIOUS } }),
];
