// The real fixture list decides when Mick sees the old club again. Nothing here
// creates a tie, moves a club between divisions, or refers to a former player.
import { bus } from '../core/events';
import { getState, type Fixture, type GameState } from '../core/state';
import { calendarFixtureContext } from '../systems/competitionCalendar';
import { getCurrentFixture } from '../systems/fixtures';

export interface Reunion {
  id: string;
  contest: string;
  fixture: string;
  line: string;
  /** They won it together before they left. */
  champion: boolean;
}

export function firstReunion(s: GameState, f: Fixture | undefined): Reunion | undefined {
  const story = s.prologue;
  if (!story || story.reunion || !f || f.result) return;
  const opponent = f.homeId === s.clubId ? f.awayId : f.awayId === s.clubId ? f.homeId : undefined;
  if (opponent !== story.formerClubId) return;
  const ref = calendarFixtureContext(s, f);
  if (!ref || ref.instance.definition.format.kind === 'exhibition') return;
  const name = s.league.clubs.find(c => c.id === opponent)?.name;
  if (!name) return;
  return {
    id: JSON.stringify([s.season, f.competitionId, f.id]),
    contest: ref.instance.definition.name,
    fixture: f.homeId === s.clubId ? `${s.clubName} vs ${name}` : `${name} vs ${s.clubName}`,
    champion: story.ending === 'champion',
    line: story.ending === 'champion'
      ? 'Well, Coach. Look who we’ve got. You won them a premiership and walked away. Now let’s give them a game.'
      : 'Well, Coach. Look who we’ve got. Reckon the board that sacked you will be watching this one.',
  };
}

/** News lives in memory. Rebuild the current week's one row on load and
 * publish it when the draw arrives, including during a multi-week run. */
export function followReunionNews(): () => void {
  let shown: string | undefined;
  const check = () => {
    const s = getState();
    if (!s.prologue || s.prologue.reunion) return;
    const reunion = firstReunion(s, getCurrentFixture(s, s.clubId));
    if (!reunion || shown === reunion.id) return;
    shown = reunion.id;
    bus.emit('ui:notify', {
      text: `${reunion.contest} · ${reunion.fixture}. ${reunion.line}`, from: 'coach', kind: 'info', quiet: true,
      ...(reunion.champion ? { mood: 'pleased' as const } : {}),
    });
  };
  check();
  return bus.on('week:advanced', check);
}
