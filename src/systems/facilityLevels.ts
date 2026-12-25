// src/systems/facilityLevels.ts — what each facility level changes, in one plain sentence
// (docs/specs/basketball-grounds.md §2). Build cards, the building's own card and the Guide read it. A level
// with nothing to say should not be for sale: tests/systems/facilityLevels.test.ts fails on one.
import { ECON } from '../config';
import { DRILL_PLACES } from '../data/drills';
import { SPECIAL_MAGNITUDE, type FacilityDefId } from '../data/facility';
import { SIGN_SPACES } from '../data/sponsors';
import { POOL_POINTS_PER_BIAS, SCOUT_FEE_DISCOUNT_PER_LEVEL } from './freeagency';
import { importListSize } from '../data/imports';
import { GROWTH_RANGE } from './growth';
import { HEAVY_LEGS, physioLegs } from './legs';
import { refreshNewFaces } from './recruitRefresh';
import { officeCallsLine } from '../match/club/plans';

type Level = 1 | 2 | 3;

const legsLine = (level: Level): string => physioLegs(level) >= HEAVY_LEGS.short
  ? 'Nobody carries heavy legs into the next match'
  : `Players start with ${physioLegs(level)} more legs the week after a big game`;

/** The scout report, by Film Room level. */
export const SCOUT_REPORT_LINES: Readonly<Record<Level, string>> = {
  1: 'The scout report names their main scorer',
  2: 'The scout report shows how they play',
  3: 'The scout report shows what they do when behind',
};

/** What the building does at `level` that it did not do one level down. */
export function levelLine(id: FacilityDefId, level: Level): string {
  const places = DRILL_PLACES[level];
  switch (id) {
    case 'trainingPaddock': case 'weightsRoom': case 'teamGym': return `Drills here take up to ${places} players`;
    case 'videoRoom': return SCOUT_REPORT_LINES[level];
    case 'physioCentre': return legsLine(level);
    case 'medicalBay': return `Injured players heal ${level} week${level === 1 ? '' : 's'} faster`;
    case 'coachsOffice': return `The squad gains ${SPECIAL_MAGNITUDE.morale * level} morale a week, and you get ${officeCallsLine(level)} in a match`;
    case 'canteen': return `The squad gains ${SPECIAL_MAGNITUDE.morale * level} morale a week`;
    case 'academy': return `Free agents are ${Math.round(SPECIAL_MAGNITUDE.recruitQuality * level * POOL_POINTS_PER_BIAS * 10) / 10} better overall, and a junior's height range is ${GROWTH_RANGE[level]} cm`;
    case 'scoutOffice': return `Scouts bring ${refreshNewFaces(level)} new faces and list ${importListSize(level)} imports, and signing fees drop ${Math.round(SCOUT_FEE_DISCOUNT_PER_LEVEL * level * 100)}%`;
    case 'sponsorBoard': return `Holds ${SIGN_SPACES[level]} sponsors' signs, up courtside at home games`;
    case 'grandstand': return `Seats ${ECON.CAPACITY[level]!.toLocaleString('en-US')}, and its drill takes up to ${places} players`;
  }
}

/** "Level 2: Drills here take up to 4 players." for the next level to buy; null once there is none. `level` is 0 before it is built. */
export function nextLevelLine(id: FacilityDefId, level: number): string | null {
  return level >= 3 ? null : `Level ${level + 1}: ${levelLine(id, (level + 1) as Level)}.`;
}

