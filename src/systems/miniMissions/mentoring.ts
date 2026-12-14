// Pass it on (#1359). A veteran can teach a skill he uses out of position.
// The youngster must be a natural fit for it.
import type { GameState, Player } from '../../core/state';
import {
  LESSON_MAX_PUPIL_AGE, LESSON_MIN_TEACHER_AGE, TEACHABLE_TRAITS, type LessonTerms, type MiniMissionResult,
} from '../../data/miniMissions';
import { hasTrait, traitLevel, withTrait, TRAITS, type TraitId } from '../../data/traits';
import { isFieldable } from '../lineup';
import type { MiniMissionVariant } from './variants';

export const LESSON_FEE = 3000;
const person = ({id,name}: Player) => ({id,name});

export function lessonPair(s: GameState, t: LessonTerms) {
  const [teacher,pupil] = t.people.map(who => s.squad.find(p => p.id === who.id));
  return !s.cardWeek && t.cost === LESSON_FEE && !!teacher && teacher.age >= LESSON_MIN_TEACHER_AGE && !!t.teacherLevel
    && traitLevel(teacher.traits,t.skill) >= t.teacherLevel && !!pupil && pupil.age <= LESSON_MAX_PUPIL_AGE
    && !!TRAITS[t.skill].fit?.includes(pupil.position) && !hasTrait(pupil.traits,t.skill);
}

export const mentoring: MiniMissionVariant = {
  options(s,base) {
    if (s.cardWeek) return [];
    const options: LessonTerms[] = [];
    const available = s.squad.filter(p => !p.departed && !p.junior && isFieldable(p));
    for (const teacher of available) {
      if (teacher.age < LESSON_MIN_TEACHER_AGE) continue;
      for (const skill of TEACHABLE_TRAITS) {
        const teacherLevel = traitLevel(teacher.traits,skill);
        if (!teacherLevel) continue;
        for (const pupil of available) {
          if (pupil.age > LESSON_MAX_PUPIL_AGE) continue;
          const terms: LessonTerms = {...base,kind:'veteranMentor',cost:LESSON_FEE,people:[person(teacher),person(pupil)],skill,teacherLevel};
          if (lessonPair(s,terms)) options.push(terms);
        }
      }
    }
    return options;
  },
  problem(s,t) {
    return t.kind === 'veteranMentor' && lessonPair(s,t) ? null : 'The players or skill have changed. Check the lesson again.';
  },
  reward(_s,t) {
    return t.kind === 'veteranMentor' ? `Learns ${TRAITS[t.skill].name} I · ${TRAITS[t.skill].blurb}` : '';
  },
};

export function lessonConflict(s: GameState, playerId: string | undefined, skill: TraitId) {
  const t = s.miniMissions?.active?.terms;
  if (t?.kind !== 'veteranMentor' || t.people[1].id !== playerId || t.skill !== skill) return;
  return `Already learning ${TRAITS[skill].name}. End the lesson in Missions first. The fee stays spent.`;
}

export function lessonOutcome(t: LessonTerms) {
  return `${t.people[1].name} learned ${TRAITS[t.skill].name} I from ${t.people[0].name}.`;
}

/** Settlement owns the only grant. Use the two actual training awards, even if
 * a Workhorse upgrade or a spell out changed the second week's forecast. */
export function teachLesson(s: GameState, result: MiniMissionResult): GameState {
  const {terms:t} = result;
  if (result.phase !== 'complete' || t.kind !== 'veteranMentor' || !lessonPair(s,t)) return s;
  const lessons = s.miniMissions.lessons ?? [];
  const [teacher,pupil] = t.people;
  const paid = result.log.filter(row => row.proof === 'lesson' && row.xp && row.xp > 0);
  if (paid.length !== 2 || lessons.some(l => l.runKey === t.runKey || l.pupil.id === pupil.id && l.skill === t.skill)) return s;
  const lesson = {runKey:t.runKey,season:s.season,week:s.week,teacher,pupil,skill:t.skill,xp:paid[0].xp! + paid[1].xp!};
  return {...s, squad:s.squad.map(p => p.id === pupil.id ? {...p,traits:withTrait(p.traits,t.skill,1)} : p),
    miniMissions:{...s.miniMissions,lessons:[...lessons,lesson]}};
}
