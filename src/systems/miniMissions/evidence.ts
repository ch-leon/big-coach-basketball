// A first use belongs to the exact person and contest. No name, position or
// aggregate stat can establish it. A player can wait several seasons for one.
import type { Fixture, GameState } from '../../core/state';
import { competitionFixtureId, competitionInstanceId } from '../../data/competition';
import { divisionTrialDefinitionId } from '../../data/divisions';
import type { CurfewExchange, MiniMissionLesson } from '../../data/miniMissions';
import { TRAITS, hasTrait, traitLabel } from '../../data/traits';
import { MAX_MATCH_TICKS, TICK_S } from '../../match/core/engine';
import { LIVE } from '../../match/league/live/knobs';
import { NINES } from '../../match/league/rules';
import { clubsAt } from './participants';
import type { MissionEvidence, MissionFixture, TeamSheet } from '../../sim/events';

export type UsedLesson = MiniMissionLesson & { firstUse: NonNullable<MiniMissionLesson['firstUse']> };
type UsedWall = CurfewExchange & {firstUse:NonNullable<CurfewExchange['firstUse']>};
export type MissionUse = UsedLesson | UsedWall;

export function lessonFixture(s: GameState, fixture: Fixture, sheet: TeamSheet, coverId?: string | null): MissionFixture | undefined {
  if (!s.miniMissions || s.cardWeek || !fixture.id || !fixture.competitionId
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

const fields = ['actorId','teamId','fixtureId','competitionId','season','week','tick','minute','second','skill','kind'];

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
    || !integer(play.tick) || !integer(play.minute,0) || !integer(play.second,0) || play.second >= 60) return false;
  // The first kick-off cannot itself be a credited play. The clock can
  // still read 0:00 for actions in the first live second.
  if (play.tick <= LIVE.restartTicks + LIVE.kickContactTicks || play.tick > MAX_MATCH_TICKS) return false;
  const keys = play.skill === 'brickWall' ? [...fields,'teammateId','teammate']
    : play.skill === 'offloadKing' ? [...fields,'receiverId'] : play.skill === 'finisher' ? [...fields,'defenderId'] : fields;
  if (Object.keys(play).length !== keys.length || !keys.every(key => Object.prototype.hasOwnProperty.call(play,key))) return false;

  // Only two calendars survive annual entry. Older uses still need the right
  // players at the right clubs on the recorded date.
  const {season,week} = play;
  const instance = s.competitions?.instances.find(i => i.id === play.competitionId && i.season === season);
  const game = instance?.fixtures.find(f => f.id === play.fixtureId);
  let extra: boolean;
  if (!instance && season < s.season - 1) {
    const definition = archivedDefinitionId(play);
    if (!definition) return false;
    // Each trial is its own one-game exhibition, even after the draw is gone.
    const profile = s.competitions?.world?.profile;
    const trial = profile && definition === divisionTrialDefinitionId(profile.id);
    if (trial && play.fixtureId !== competitionFixtureId(play.competitionId,0)) return false;
    extra = !trial;
  } else {
    if (!game || game.slot !== week || game.status !== 'completed' || !game.result
      || game.result.decider === 'forfeit' || game.homeId !== s.clubId && game.awayId !== s.clubId) return false;
    const stage = instance?.definition.stages.find(st => st.id === game.stageId)?.kind;
    extra = stage === 'league' || stage === 'knockout' || stage === 'series';
  }
  const sheet = s.miniMissions.sheets.find(f => f.competitionId === play.competitionId && f.fixtureId === play.fixtureId);
  const selected = (id: string) => !sheet || sheet.starters.includes(id) || sheet.bench.includes(id);
  if (!selected(play.actorId)) return false;
  const elapsed = play.minute * 60 + play.second;
  // Dead time stops the clock. It can trail the tick, but can never lead it.
  if (elapsed > play.tick * TICK_S || elapsed > (2 * NINES.halfMinutes + (extra ? NINES.goldenPointMinutes : 0)) * 60
    || !clubsAt(s,play.actorId,season,week).includes(s.clubId)) return false;
  switch (play.skill) {
    case 'brickWall':
      return play.kind === 'team-tackle' && id(play.teammateId) && id(play.teammate) && play.teammateId !== play.actorId
        && selected(play.teammateId) && clubsAt(s,play.teammateId,season,week).includes(s.clubId);
    case 'offloadKing':
      return play.kind === 'offload' && id(play.receiverId) && play.receiverId !== play.actorId
        && selected(play.receiverId) && clubsAt(s,play.receiverId,season,week).includes(s.clubId);
    case 'finisher': {
      if (!['step','fend','break-tackle'].includes(play.kind) || !id(play.defenderId) || play.defenderId === play.actorId) return false;
      const clubs = clubsAt(s,play.defenderId,season,week);
      return game ? clubs.includes(game.homeId === s.clubId ? game.awayId : game.homeId) : clubs.some(id => id !== s.clubId);
    }
    case 'bigBoot': return play.kind === 'kick';
  }
}

/** Matchday calls this only after accepting the original fixture. A worker
 * reply must still agree with that date and the two frozen team sheets. */
export function firstLessonUses(s: GameState, fixture: Fixture, own: TeamSheet, other: TeamSheet,
  evidence?: MissionEvidence[]): MissionUse[] {
  const context = own.mission;
  if (!context || !Array.isArray(evidence) || !evidence.length || !id(other.name)
    || own.clubId !== s.clubId || other.clubId !== (fixture.homeId === s.clubId ? fixture.awayId : fixture.homeId)
    || context.competitionId !== fixture.competitionId || context.fixtureId !== fixture.id
    || context.week !== s.week || context.season !== s.season || context.teamId !== s.clubId) return [];
  const game = s.competitions?.instances.find(i => i.id === fixture.competitionId && i.season === s.season)
    ?.fixtures.find(f => f.id === fixture.id && f.slot === s.week && f.homeId === fixture.homeId && f.awayId === fixture.awayId);
  if (game?.status !== 'completed' || !game.result || game.result.decider === 'forfeit') return [];
  const onSheet = (sheet: TeamSheet, playerId: string) =>
    sheet.roster?.some(p => p.id === playerId) || sheet.bench?.some(p => p.id === playerId);
  const uses: MissionUse[] = [];
  for (const l of s.miniMissions.lessons ?? []) {
    if (l.firstUse || !onSheet(own,l.pupil.id) || !context.lessons.some(p => p.actorId === l.pupil.id && p.skill === l.skill)) continue;
    const play = evidence.find(e => validLessonPlay(s,l,e) && e.fixtureId === fixture.id && e.competitionId === fixture.competitionId
      && e.week === s.week && e.season === s.season && (e.skill !== 'offloadKing' || onSheet(own,e.receiverId))
      && (e.skill !== 'finisher' || onSheet(other,e.defenderId)));
    if (play) uses.push({...l,firstUse:{...play,opponent:other.name}});
  }
  for (const x of s.miniMissions.exchanges ?? []) {
    if (x.firstUse || !onSheet(own,x.player.id) || !context.walls?.some(p => p.actorId === x.player.id)) continue;
    const play = evidence.find(e => validLessonPlay(s,x,e) && e.fixtureId === fixture.id && e.competitionId === fixture.competitionId
      && e.week === s.week && e.season === s.season && e.skill === 'brickWall'
      && [...(own.roster ?? []),...(own.bench ?? [])].some(p => p.id === e.teammateId && p.name === e.teammate));
    if (play?.skill === 'brickWall') uses.push({...x,firstUse:{...play,opponent:other.name}});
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

const plays = {offload:'offload to support',kick:'long kick',step:'sidestep',fend:'fend','break-tackle':'tackle break'};
export function firstUseText(play: UsedLesson['firstUse']): string {
  const move = play.skill === 'brickWall' ? `team tackle with ${play.teammate}` : plays[play.kind];
  return `First use · S${play.season} W${play.week} v ${play.opponent} · ${play.minute}:${String(play.second).padStart(2,'0')} · ${move}`;
}

export function lessonReport(l: MissionUse): string {
  if ('player' in l) return `${l.player.name} · ${traitLabel({id:l.to,level:l.level})} · ${firstUseText(l.firstUse)}`;
  return `${l.pupil.name} · ${TRAITS[l.skill].name} I · Taught by ${l.teacher.name} · ${firstUseText(l.firstUse)}`;
}
