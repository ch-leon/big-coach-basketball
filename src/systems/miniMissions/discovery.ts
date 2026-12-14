// Give me three games (#1358). A saved career seed fixes the rare flag for
// this person. Neither a new year nor a move between clubs rerolls it.
import type { GameState, Player, Position } from '../../core/state';
import type { MiniMissionResult, MiniMissionTerms } from '../../data/miniMissions';
import { POSITION_GROUPS } from '../../data/player';
import { makeRng } from '../../utils/rng';
import { effectiveRating, isFieldable, LINEUP_SLOTS } from '../lineup';
import { discoveryUpgrade } from '../potential';
import { hashString } from '../rivals';
import { regularMiniMissionGames } from './facts';
import { miniMissionBars } from './participants';
import type { MiniMissionVariant } from './variants';

export function miniMissionDiscoveryRoll(s: GameState, playerId: string): number {
  return makeRng(hashString(`discovery:${s.competitions!.leagueCareer!.scheduleSeed}:${playerId}`)).next();
}

export function discovered(s: GameState, id: string): boolean {
  const { sheets, discoveries } = s.miniMissions;
  return sheets.length === 2 && sheets.every(sheet => sheet.bench.includes(id))
    && !discoveries?.some(d => d.playerId === id) && miniMissionDiscoveryRoll(s,id) < 0.1;
}

export function miniMissionDiscoveryCandidate(s: GameState, player: Player, starter: Player, position: Position, gap: number): boolean {
  return discovered(s, player.id) && effectiveRating(starter, position) - effectiveRating(player, position) >= gap;
}

const person = ({id,name}: Player) => ({id,name});
const clues = {
  forwards: 'He spots a gap before the halves do.',
  halves: 'He can land a kick on a ten-cent piece.',
  'outside-backs': 'Nobody catches him over the first twenty.',
  hooker: 'Even the wet ball sticks in his hands.',
};

function qualified(s: GameState, player: Player, incumbent: Player, slot: number) {
  const position = LINEUP_SLOTS[slot];
  return player.age <= 21 && isFieldable(player) && isFieldable(incumbent)
    && POSITION_GROUPS[player.position] === POSITION_GROUPS[position]
    && s.miniMissions.sheets[1]?.starters[slot] === incumbent.id && s.miniMissions.sheets[0].starters.includes(incumbent.id)
    && miniMissionDiscoveryCandidate(s,player,incumbent,position,5) && !!discoveryUpgrade(player);
}

export const discovery: MiniMissionVariant = {
  options(s,base) {
    const {sheets} = s.miniMissions;
    const season = s.competitions?.leagueCareer?.accepted;
    if (!season || sheets.length !== 2 || s.cardWeek) return [];
    // The draw sees the accepted match before the interval cursor moves on.
    const recent = regularMiniMissionGames(s).filter(f => f.status === 'completed' && f.result && f.result.decider !== 'forfeit')
      .sort((a,b) => a.slot! - b.slot!).slice(-2);
    if (!sheets.every((sheet,i) => recent[i]?.id === sheet.fixtureId && recent[i].competitionId === sheet.competitionId
      && season.startInterval + recent[i].slot! === sheet.slot)) return [];
    const options: MiniMissionTerms[] = [];
    for (const player of s.squad) {
      if (!discovered(s,player.id)) continue;
      // Prefer the smallest real sacrifice and leave the captain in on ties.
      const rivals = sheets[1].starters.flatMap((id,slot) => {
        const starter = s.squad.find(p => p.id === id);
        if (!starter || !qualified(s,player,starter,slot)) return [];
        const position = LINEUP_SLOTS[slot];
        return [{ starter, slot, gap:effectiveRating(starter,position) - effectiveRating(player,position) }];
      });
      const best = rivals.sort((a,b) => a.gap - b.gap
        || Number(a.starter.id === sheets[1].captain) - Number(b.starter.id === sheets[1].captain))[0];
      if (best) options.push({ ...base, kind:'unhappyTalk', profile:POSITION_GROUPS[player.position],
        slot:best.slot, cost:0, people:[person(player),person(best.starter)] });
    }
    return options;
  },
  problem(s,t) {
    if (t.kind !== 'unhappyTalk' || s.cardWeek) return 'This selection is no longer available.';
    const [kid,starter] = t.people.map(who => s.squad.find(p => p.id === who.id));
    return kid && starter && qualified(s,kid,starter,t.slot) ? null : 'The bench run, starter or rating gap has changed.';
  },
  reward(_s,t) {
    return t.kind === 'unhappyTalk' ? `A permanent ability and potential boost is guaranteed. ${clues[t.profile]}` : '';
  },
};

/** Only the settlement that first closes the run can publish the upgrade.
 * Keep its source with the person independently of the twelve recent results. */
export function uncoverTalent(s: GameState, result: MiniMissionResult): GameState {
  const {terms:t} = result;
  if (result.phase !== 'complete' || t.kind !== 'unhappyTalk') return s;
  const player = s.squad.find(p => p.id === t.people[0].id);
  const discoveries = s.miniMissions.discoveries ?? [];
  if (!player || discoveries.some(d => d.playerId === player.id || d.runKey === t.runKey)) return s;
  const upgrade = discoveryUpgrade(player);
  if (!upgrade) return s;
  const before = miniMissionBars(player);
  const proof = { playerId:player.id, runKey:t.runKey, season:s.season, week:s.week, slot:t.slot, before };
  return { ...s, squad:s.squad.map(p => p === player ? {...p,...upgrade} : p),
    miniMissions:{ ...s.miniMissions, discoveries:[...discoveries, proof] } };
}
