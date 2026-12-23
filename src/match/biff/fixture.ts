import { resolveKits } from '../../art/match/kitClash';
import { appearanceFor } from '../../art/prototype/player';
import { chibiLook } from '../../labs/art/chibi/identity';
import type { ClubCast } from '../../labs/art/trial/frame';
import type { TeamSheet } from '../../sim/events';
import type { Side } from '../core/snapshot';
import type { Scuffle, ScuffleWinner } from '../league/scuffle';
import { createFight, profile, type Result } from './fight';

export interface Fixture {
  home: TeamSheet;
  away: TeamSheet;
  side: Side;
  prompt: Scuffle;
  club?: ClubCast;
}

// Match the live view's natural build and appearance, including interchange players.
// Lab sheets can contain only aggregate ratings, with no squad IDs.
export function bout(opts: Fixture) {
  const {home, away, side, prompt, club} = opts;
  const kits = resolveKits(home, away);
  const rival = side === 'home' ? 'away' : 'home';
  function player(team: Side) {
    const {key, name} = prompt[team];
    const sheet = opts[team];
    const squad = club?.clubId === sheet.clubId ? club.squad : [];
    const entry = squad.find(p => p.id === key)
      ?? [...sheet.roster ?? [], ...sheet.bench ?? []].find(p => (p.id ?? p.name) === key);
    return profile(name, entry ? chibiLook(entry) : appearanceFor(key));
  }
  const winner = (result: Result): ScuffleWinner => result === 'draw' ? 'draw' : result === 'win' ? side : rival;
  const result = (team: ScuffleWinner): Result => team === 'draw' ? 'draw' : team === side ? 'win' : 'loss';
  return {fight:createFight(player(side), player(rival)), kits:[kits[side], kits[rival]], winner, result};
}

/** What set it off, for the intro. Short, with no names, so it fits between the two cards. */
export function spark({cause, offender}: Scuffle, side: Side): string {
  const mine = offender === side;
  if (cause === 'ruck') return (mine ? 'You' : 'They') + ' started it at the ruck';
  return (mine ? 'Your ' : 'Their ') + (cause === 'high' ? 'high shot' : 'big hit') + ' set it off';
}
