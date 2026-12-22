import type { AttackCoachSpeciality } from '../core/state';
import type { StaffCardDef } from './cards';

function coach(speciality: Exclude<AttackCoachSpeciality, 'direct'>, name: string): StaffCardDef {
  return {
    id: speciality + 'AttackCoach', title: 'Attack Coach (' + name + ')', type: 'Staff', kind: 'staff',
    tier: 'gold', family: 'Club', weight: 4, role: { attackCoach: speciality },
  };
}

export const OPENING_COACHES = [coach('width', 'Width'), coach('kicking', 'Kicking')];
export const LATE_COACHES = [coach('razzle', 'Razzle')];
