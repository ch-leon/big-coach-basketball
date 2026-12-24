import { awaitingCampReplay } from './parkedLeagueFixture';
// Staff appointments are one-off cash investments; salaries never drain cash.
import { bus } from '../core/events';
import { getState, setState, type GameState, type StaffMember, type StaffRole } from '../core/state';
import { randomName } from '../data/names';
import { makeRng } from '../utils/rng';
import { difficultyMultipliers } from '../config';
import { STAFF_APPOINTMENT_PRICES } from '../data/financeRules';
import { weekHeld } from '../core/time';
export { STAFF_APPOINTMENT_PRICES } from '../data/financeRules';

export interface StaffDef {
  title: string;
  /** Unused as a League career charge, kept because staff rows show it. */
  wage: number;
  blurb: string;
}

export const STAFF: Record<StaffRole, StaffDef> = {
  assistantCoach: {
    title: 'Assistant Coach', wage: 800,
    blurb: 'Doubles the XP your players earn for what they do in a match: points, rebounds, assists and player of the match.',
  },
  analyst: {
    title: 'Analyst', wage: 600,
    blurb: 'On the next-match card and the rival’s squad page, reads the matchup: who to watch, who shoots, and which side is bigger or quicker.',
  },
  welfare: {
    title: 'Welfare Manager', wage: 700,
    blurb: 'Halves the odds of a player’s grievance card, halves the chance a risky night out or trip goes wrong, and reduces new salary demands by up to 3%.',
  },
};

/** The roles in the order the panel lists them (and the soak's manager hires them). */
export const STAFF_ROLES: readonly StaffRole[] = ['assistantCoach', 'analyst', 'welfare'];

/** Grievance cards the Welfare Manager makes half as likely (WEEKLY_CARDS ids): the unhappy man, the star
 *  who wants his own way and the one worried about home. */
export const WELFARE_CARDS: ReadonlySet<string> = new Set(['hoopsFirstToLeave', 'hoopsLoudShoes', 'hoopsNanInHospital']);
/** What the Welfare Manager takes off a renewal ask. Assumed (needs Leon). */
export const WELFARE_RENEWAL_CUT = 0.1;

export function hasStaff(state: Partial<Pick<GameState, 'staff'>>, role: StaffRole): boolean {
  return (state.staff ?? []).some((m) => m.role === role);
}

/** A role's difficulty-scaled wage figure for display and storage. */
export function staffWage(state: Pick<GameState, 'settings'>, role: StaffRole): number {
  return Math.round(STAFF[role].wage * difficultyMultipliers(state.settings.difficulty).wages);
}

/** The job's title on a card. */
export function staffTitle(member: Pick<StaffMember, 'role'>): string {
  return STAFF[member.role].title;
}

/** Total staff wage figures for overhead estimates. */
export function staffWages(state: Pick<GameState, 'staff'>): number {
  return state.staff.reduce((t, m) => t + m.wage, 0);
}

/** The member a hire appoints, at today's wage (pure). The name is the caller's roll. */
export function newStaffMember(state: Pick<GameState, 'settings' | 'season'>, role: StaffRole, name: string): StaffMember {
  return { role, name, wage: staffWage(state, role), hiredSeason: state.season };
}

/** Hire `role` for its upfront fee. Refuses duplicate or unaffordable appointments. */
export function hireStaff(role: StaffRole): StaffMember | null {
  const s = getState();
  if (awaitingCampReplay(s) || weekHeld() || hasStaff(s, role) || !(role in STAFF) || s.money < STAFF_APPOINTMENT_PRICES[role]) return null;
  const rng = makeRng(s.rngSeed);
  const member = newStaffMember(s, role, randomName(rng));
  const fee = STAFF_APPOINTMENT_PRICES[role];
  const balance = s.money - fee;
  setState({ staff: [...s.staff, member], rngSeed: rng.state(), money: balance });
  bus.emit('money:changed', { delta: -fee, reason: `staff:${role}`, balance });
  bus.emit('ui:notify', { text: `${member.name} joins as ${STAFF[role].title}.`, kind: 'success' });
  return member;
}

/** Let `role` go (no payout). False if nobody holds it. */
export function releaseStaff(role: StaffRole): boolean {
  const s = getState();
  const member = s.staff.find((m) => m.role === role);
  if (awaitingCampReplay(s) || weekHeld() || !member) return false;
  setState({ staff: s.staff.filter((m) => m !== member) });
  bus.emit('ui:notify', { text: `${member.name} has left the ${staffTitle(member)} job.`, kind: 'info' });
  return true;
}
