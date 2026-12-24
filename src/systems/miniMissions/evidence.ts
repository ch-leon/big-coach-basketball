// A first use belongs to the exact person and contest. No name, position or
// aggregate stat can establish it. A player can wait several seasons for one.
import type { Fixture, GameState } from '../../core/state';
import { competitionFixtureId, competitionInstanceId } from '../../data/competition';
import { divisionTrialDefinitionId } from '../../data/divisions';
import type { CurfewExchange, MiniMissionLesson } from '../../data/miniMissions';
import { TRAITS, hasTrait, traitLabel } from '../../data/traits';
import { MAX_MATCH_TICKS, TICK_S } from '../../match/core/engine';
import { clubMatchRules } from '../../match/club/rules';
import { clubsAt } from './participants';
import type { MatchEvent, MissionEvidence, MissionFixture, TeamSheet } from '../../sim/events';

export type UsedLesson = MiniMissionLesson & { firstUse: NonNullable<MiniMissionLesson['firstUse']> };
type UsedWall = CurfewExchange & {firstUse:NonNullable<CurfewExchange['firstUse']>};
export type MissionUse = UsedLesson | UsedWall;

export function lessonFixture(s: GameState, fixture: Fixture, sheet: TeamSheet, coverId?: string | null): MissionFixture | undefined {
  if (!s.miniMissions || !fixture.id || !fixture.competitionId
    || fixture.slot !== s.week || sheet.clubId !== s.clubId || s.competitions?.leagueCareer?.phase !== 'active') return;
  const players = [...(sheet.roster ?? []), ...(sheet.bench ?? [])];
  const lessons = (s.miniMissions.lessons ?? []).flatMap(l => {
    if (l.firstUse || l.season > s.season || l.season === s.season && l.week >= s.week) return [];
    const actor = players.find(p => p.id === l.pupil.id);
    return actor && hasTrait(actor.traits,l.skill)
      ? [{actorId:l.pupil.id,pupil:l.pupil.name,teacher:l.teacher.name,skill:l.skill}] : [];
  });
  const walls = (s.miniMissions.exchanges ?? []).flatMap(x => {
    if (x.to !== 'brickWall' || x.firstUse || x.season > s.season || x.season === s.season && x.week >= s.week) return [];
    const actor = players.find(p => p.id === x.player.id);
    return actor && hasTrait(actor.traits,x.to)
      ? [{actorId:x.player.id,name:actor.name,label:traitLabel({id:x.to,level:x.level})}] : [];
  });
  if (!lessons.length && !coverId && !walls.length) return;
  return {teamId:s.clubId,competitionId:fixture.competitionId,fixtureId:fixture.id,season:s.season,week:s.week,lessons,
    ...(coverId ? {coverId} : {}),...(walls.length ? {walls} : {})};
}

const id = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const integer = (value: number,min=1) => Number.isSafeInteger(value) && value >= min;

const fields = ['actorId','teamId','fixtureId','competitionId','season','week','quarter','t','skill','kind'];
/** What a man's first use of each skill looks like in the match. */
const SHOWS: Readonly<Record<MissionEvidence['skill'],readonly MatchEvent['kind'][]>> = {
  playmaker:['basket'], jets:['basket'], brickWall:['steal','block'],
};

// The full draw rolls off after two seasons. Trial, Cup, League, finals and
// Series fixtures all use the same stable season and ordinal identities.
function archivedDefinitionId({competitionId,fixtureId,season}: MissionEvidence): string | undefined {
  const parts = /^(.+):s[0-9]+:i([0-9]+)$/.exec(competitionId);
  if (!parts || !id(parts[1])) return;
  const instance = Number(parts[2]);
  const fixture = Number(fixtureId.slice(competitionId.length + 2));
  if (!integer(instance,0) || !integer(fixture,0)
    || competitionId !== competitionInstanceId(parts[1],season,instance)
    || fixtureId !== competitionFixtureId(competitionId,fixture)) return;
  return parts[1];
}

/** Worker replies and saved plays have the same exact shape. A bad reply must
 * lose only that credit, never make an otherwise valid match impossible to save. */
export function validLessonPlay(s: GameState, lesson: MiniMissionLesson | CurfewExchange, play: MissionEvidence): boolean {
  if (!play || typeof play !== 'object' || Array.isArray(play) || play.teamId !== s.clubId
    || ('pupil' in lesson ? play.actorId !== lesson.pupil.id || play.skill !== lesson.skill
      : play.actorId !== lesson.player.id || play.skill !== 'brickWall' || lesson.to !== 'brickWall')
    || !id(play.competitionId) || !id(play.fixtureId) || !integer(play.season) || !integer(play.week)
    || play.season > s.season || play.season < lesson.season || play.season === lesson.season && play.week <= lesson.week
    || !integer(play.quarter) || !integer(play.t,0)) return false;
  if (play.t > MAX_MATCH_TICKS * TICK_S || !SHOWS[play.skill].includes(play.kind)) return false;
  if (Object.keys(play).length !== fields.length || !fields.every(key => Object.prototype.hasOwnProperty.call(play,key))) return false;

  // Only two calendars survive annual entry. Older uses still need the right
  // players at the right clubs on the recorded date.
  const {season,week} = play;
  const instance = s.competitions?.instances.find(i => i.id === play.competitionId && i.season === season);
  const game = instance?.fixtures.find(f => f.id === play.fixtureId);
  if (!instance && season < s.season - 1) {
    const definition = archivedDefinitionId(play);
    if (!definition) return false;
    // Each trial is its own one-game exhibition, even after the draw is gone.
    const profile = s.competitions?.world?.profile;
    const trial = profile && definition === divisionTrialDefinitionId(profile.id);
    if (trial && play.fixtureId !== competitionFixtureId(play.competitionId,0)) return false;
  } else {
    if (!game || game.slot !== week || game.status !== 'completed' || !game.result
      || game.result.decider === 'forfeit' || game.homeId !== s.clubId && game.awayId !== s.clubId) return false;
  }
  const sheet = s.miniMissions.sheets.find(f => f.competitionId === play.competitionId && f.fixtureId === play.fixtureId);
  const selected = (id: string) => !sheet || sheet.starters.includes(id) || sheet.bench.includes(id);
  if (!selected(play.actorId)) return false;
  return clubsAt(s,play.actorId,season,week).includes(s.clubId);
}

/** The first play in the match that showed the skill, from the match's own log. */
function firstPlay(events: readonly MatchEvent[], teamId: string, actorId: string, skill: MissionEvidence['skill']): MatchEvent | undefined {
  return events.find(e => e.teamId === teamId && SHOWS[skill].includes(e.kind) && (skill === 'playmaker' ? e.assist?.playerId === actorId
    : e.playerId === actorId && (skill !== 'jets' || e.detail === 'fast-break')));
}

/** Matchday calls this only after accepting the original fixture. */
export function firstLessonUses(s: GameState, fixture: Fixture, own: TeamSheet, other: TeamSheet,
  events: readonly MatchEvent[]): MissionUse[] {
  const context = own.mission;
  if (!context || !id(other.name)
    || own.clubId !== s.clubId || other.clubId !== (fixture.homeId === s.clubId ? fixture.awayId : fixture.homeId)
    || context.competitionId !== fixture.competitionId || context.fixtureId !== fixture.id
    || context.week !== s.week || context.season !== s.season || context.teamId !== s.clubId) return [];
  const game = s.competitions?.instances.find(i => i.id === fixture.competitionId && i.season === s.season)
    ?.fixtures.find(f => f.id === fixture.id && f.slot === s.week && f.homeId === fixture.homeId && f.awayId === fixture.awayId);
  if (game?.status !== 'completed' || !game.result || game.result.decider === 'forfeit') return [];
  const onSheet = (sheet: TeamSheet, playerId: string) =>
    sheet.roster?.some(p => p.id === playerId) || sheet.bench?.some(p => p.id === playerId);
  const use = (lesson: MiniMissionLesson | CurfewExchange, actorId: string, skill: MissionEvidence['skill']) => {
    const event = firstPlay(events,s.clubId,actorId,skill);
    if (!event) return;
    const play: MissionEvidence = {actorId,teamId:s.clubId,skill,kind:event.kind,competitionId:context.competitionId,
      fixtureId:context.fixtureId,season:s.season,week:s.week,quarter:event.quarter,t:event.t};
    return validLessonPlay(s,lesson,play) ? {...play,opponent:other.name} : undefined;
  };
  const uses: MissionUse[] = [];
  for (const l of s.miniMissions.lessons ?? []) {
    if (l.firstUse || !onSheet(own,l.pupil.id) || !context.lessons.some(p => p.actorId === l.pupil.id && p.skill === l.skill)) continue;
    const firstUse = use(l,l.pupil.id,l.skill);
    if (firstUse) uses.push({...l,firstUse});
  }
  for (const x of s.miniMissions.exchanges ?? []) {
    if (x.firstUse || !onSheet(own,x.player.id) || !context.walls?.some(p => p.actorId === x.player.id)) continue;
    const firstUse = use(x,x.player.id,'brickWall');
    if (firstUse) uses.push({...x,firstUse});
  }
  return uses;
}

/** This survives ordinary story pruning, even in a season with no active story. */
export function withLessonUses(s: GameState, uses?: MissionUse[]): GameState {
  if (!uses?.length) return s;
  const m = {...s.miniMissions};
  if (m.lessons) m.lessons = m.lessons.map(l => l.firstUse ? l : uses.find((u):u is UsedLesson => 'pupil' in u && u.runKey === l.runKey) ?? l);
  if (m.exchanges) m.exchanges = m.exchanges.map(x => x.firstUse ? x : uses.find((u):u is UsedWall => 'player' in u && u.runKey === x.runKey) ?? x);
  return {...s,miniMissions:m};
}

export function firstUseText(play: UsedLesson['firstUse']): string {
  const move = play.skill === 'playmaker' ? 'set up a basket' : play.skill === 'jets' ? 'fast-break basket' : play.kind === 'block' ? 'blocked a shot' : 'steal';
  return `First use · S${play.season} W${play.week} v ${play.opponent} · ${play.quarter <= clubMatchRules().quarters ? `Q${play.quarter}` : 'Overtime'} · ${move}`;
}

export function lessonReport(l: MissionUse): string {
  if ('player' in l) return `${l.player.name} · ${traitLabel({id:l.to,level:l.level})} · ${firstUseText(l.firstUse)}`;
  return `${l.pupil.name} · ${TRAITS[l.skill].name} I · Taught by ${l.teacher.name} · ${firstUseText(l.firstUse)}`;
}
