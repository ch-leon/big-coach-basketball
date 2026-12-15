import type { Fixture, GameState } from '../../core/state';
import { elapsedInterval } from '../../core/season';
import type { CompetitionFixture } from '../../data/competition';
import {
  MINI_MISSIONS, miniMissionFixtureKey, miniMissionTickKey, type MiniMissionProof, type MiniMissionRun, type MiniMissionSheet,
} from '../../data/miniMissions';
import { POSITION_GROUPS } from '../../data/player';
import type { TeamSheet } from '../../sim/events';
import { isSelectable, LINEUP_SLOTS, type Resolved } from '../lineup';
import { curfewStandDown } from './curfew';
import type { MiniMissionFact } from './progress';

/** A booking is evidence only for its own run, player and calendar round.
 * The story owners provide these from confirmed bookings or drill attendance. */
interface Commitment { runKey: string; playerId: string; slot: number }

export function commitmentMatches(record: Commitment | undefined, runKey: string, slot: number, playerId: string): boolean {
  return record?.runKey === runKey && record.slot === slot && record.playerId === playerId;
}

export interface MiniMissionMatch {
  replacement?: NonNullable<MiniMissionRun['curfew']>['replacement'];
  season: number; clubId: string; home: boolean; sheet: MiniMissionSheet; unavailable: string[];
  leave?: Commitment; crew?: Commitment; standDown?: Commitment; film?: Commitment;
}

/** The coach cannot sit the last fit man out, or keep a substitute when
 * auto-fill needs every available player in the nine. */
export function forcedStarterReason(goal: MiniMissionProof, players: number) {
  if (goal === 'out' && players === 1) return 'noCover';
  if (goal === 'bench' && players <= LINEUP_SLOTS.length) return 'noBench';
  return;
}

export function regularMiniMissionGames(s: GameState): CompetitionFixture[] {
  const accepted = s.competitions?.leagueCareer?.accepted;
  if (!accepted || accepted.season !== s.season) return [];
  const instance = s.competitions!.instances.find(i => i.id === accepted.quote.definitionInstanceId && i.season === s.season);
  if (instance?.definition.format.kind !== 'league') return [];
  return instance.fixtures.filter(f => f.competitionId === instance.id && f.slot !== undefined
    && (f.homeId === s.clubId || f.awayId === s.clubId)
    && instance.definition.stages.some(stage => stage.id === f.stageId && stage.kind === 'league'));
}

// Draws can see today's accepted game before the calendar advances.
export function hasRecentMiniMissionSheets(s: GameState) {
  const {sheets} = s.miniMissions;
  const season = s.competitions?.leagueCareer?.accepted;
  if (!season || sheets.length !== 2) return false;
  const recent = regularMiniMissionGames(s).filter(f => f.status === 'completed' && f.result && f.result.decider !== 'forfeit')
    .sort((a,b) => a.slot! - b.slot!).slice(-2);
  return sheets.every((sheet,i) => recent[i]?.id === sheet.fixtureId && recent[i].competitionId === sheet.competitionId
    && season.startInterval + recent[i].slot! === sheet.slot);
}

/** Freeze the actual kick-off sheet. Short rosters are packed, so retain the
 * resolved slot to distinguish the two wings when one of them is empty. */
export function miniMissionKickoff(s: GameState, fixture: Fixture, own: TeamSheet, picked: Resolved,
  away: ReadonlySet<string>): MiniMissionMatch | undefined {
  if (s.competitions?.leagueCareer?.phase !== 'active' || fixture.slot !== s.week || own.clubId !== s.clubId) return;
  const game = regularMiniMissionGames(s).find(f => f.id === fixture.id && f.competitionId === fixture.competitionId
    && f.status === 'scheduled' && !f.result && f.slot === fixture.slot && f.stageId === fixture.stageId
    && f.round === fixture.round && f.homeId === fixture.homeId && f.awayId === fixture.awayId);
  if (!game || !own.roster || !own.captain || own.bench?.some(p => !p.id)
    || (own.shortHanded ?? 0) !== LINEUP_SLOTS.length - own.roster.length) return;
  const starters: (string | null)[] = LINEUP_SLOTS.map(() => null);
  const loneWing = own.roster.filter(p => p.position === 'winger').length === 1;
  for (const player of own.roster) {
    if (!player.id) return;
    // The saved sheet wins on a restore. Consult the resolved selection only
    // to locate a single winger when one of the two identical roles is empty.
    const resolved = player.position === 'winger' && loneWing ? picked.starters.findIndex(p => p?.id === player.id) : -1;
    const slot = resolved >= 0 && LINEUP_SLOTS[resolved] === player.position ? resolved
      : LINEUP_SLOTS.findIndex((position, i) => position === player.position && !starters[i]);
    if (slot < 0) return;
    starters[slot] = player.id;
  }
  const bench = (own.bench ?? []).map(p => p.id!);
  const ids = [...starters.filter(id => id !== null), ...bench];
  if (!starters.includes(own.captain) || new Set(ids).size !== ids.length || !ids.every(id => s.squad.some(p => p.id === id))) return;
  const run = s.miniMissions.active;
  const standDown = run && curfewStandDown(s,run);
  return { season: s.season, clubId: s.clubId, home: game.homeId === s.clubId && !game.neutral,
    ...(standDown ? {standDown} : {}),
    sheet: { slot: elapsedInterval(s), competitionId: game.competitionId, fixtureId: game.id, starters, bench, captain: own.captain },
    unavailable: s.squad.filter(p => !isSelectable(p, away)).map(p => p.id) };
}

/** The fixture also has to land. An abandoned simulation, walkover or forfeit never qualifies. */
export function acceptedMiniMissionMatch(s: GameState, match: MiniMissionMatch): boolean {
  const { sheet } = match;
  return match.season === s.season && match.clubId === s.clubId && sheet.slot === elapsedInterval(s)
    && regularMiniMissionGames(s).some(f => f.competitionId === sheet.competitionId && f.id === sheet.fixtureId
      && f.slot === s.week && f.status === 'completed' && f.result && f.result.decider !== 'forfeit');
}

export function miniMissionTickFact(run: MiniMissionRun, slot: number, unit: 'training' | 'recovery',
  proof: 'pause' | 'lesson' | 'clinic' | 'miss', reason: string): MiniMissionFact {
  return { unit, slot, key: miniMissionTickKey(run.terms.runKey, run.terms.season, slot), proof, reason };
}

export function miniMissionFixtureFact(run: MiniMissionRun, match: MiniMissionMatch): MiniMissionFact | undefined {
  const t = run.terms;
  const { unit, goals } = MINI_MISSIONS[t.kind];
  if (unit !== 'league' || t.season !== match.season || t.clubId !== match.clubId) return;
  const { sheet } = match;
  const { starters, bench, slot } = sheet;
  const goal = goals[run.won];
  const fact = (proof: MiniMissionProof, reason: string): MiniMissionFact => ({
    key: miniMissionFixtureKey(t.runKey, sheet.competitionId, sheet.fixtureId), unit, slot, proof, reason,
  });
  const vote = t.kind === 'tvFeature' ? t.votes[run.used] : undefined;
  const player = vote ? t.people.find(p => p.id === vote.reserveId) : t.people[t.kind === 'stormDamage' ? run.won : 0];
  if (!player) return fact('miss', 'Nobody was assigned to the working bee.');
  const { id, name } = player;
  const signed = (record?: Commitment) => commitmentMatches(record, t.runKey, slot, id);
  const absent = !starters.includes(id) && !bench.includes(id);
  if (goal === 'homeStart' && !match.home) return fact('pause', 'Waiting for the first home game.');
  const authorised = goal === 'out' && signed(match.standDown) || goal === 'leave' && signed(match.leave);
  const partner = goal === 'pair' || goal === 'beside' ? t.people[1] : undefined;
  const unavailable = partner && match.unavailable.includes(partner.id) ? partner
    : !authorised && match.unavailable.includes(id) ? player : undefined;
  if (unavailable) return fact('pause', `${unavailable.name} was unavailable at kick-off.`);
  const position = LINEUP_SLOTS[starters.indexOf(id)];
  if (position && (goal === 'bench' || goal === 'out')) {
    const forced = forcedStarterReason(goal,starters.filter(Boolean).length + bench.length);
    if (forced === 'noCover') return fact('pause',`${name} was the only fit player.`);
    if (forced === 'noBench') return fact('pause', 'No bench. Every available player had to start.');
  }
  const partnerPosition = partner && LINEUP_SLOTS[starters.indexOf(partner.id)];
  const missed = () => fact('miss', position ? `${name} started at ${position} without meeting the commitment.`
    : bench.includes(id) ? `${name} was on the bench.` : `${name} was left out.`);
  switch (goal) {
    case 'start': {
      if (position && (t.kind !== 'unhappyTalk' || POSITION_GROUPS[position] === t.profile))
        return fact(goal, `${name} started at ${position}.`);
      const miss = missed();
      if (t.kind !== 'unhappyTalk') return miss;
      const roles = [...new Set(LINEUP_SLOTS.filter(role => POSITION_GROUPS[role] === t.profile))];
      return { ...miss, reason:`${miss.reason} He needed a start at ${roles.join(' or ')}.` };
    }
    case 'beside':
      return position === 'second-row' && partnerPosition === 'prop'
        ? fact(goal, `${name} learned beside ${partner!.name} at prop.`)
        : fact('miss', `${missed().reason} He needed second row with ${partner!.name} at prop first.`);
    case 'prop': return position === 'prop' ? fact(goal, `${name} started at prop.`)
      : fact('miss', `${missed().reason} He needed a start at prop.`);
    case 'out': return absent ? fact(goal, authorised ? `${name} served the curfew ban.` : `The coach left ${name} out of the squad.`) : missed();
    case 'bench': return bench.includes(id) ? fact(goal, `${name} was named on the bench.`) : missed();
    case 'pair':
      return t.kind === 'preseasonCamp' && t.slots.every((index, i) => starters[index] === t.people[i].id)
        ? fact(goal, `${name} and ${partner!.name} started together.`) : missed();
    case 'vote': return vote && starters[vote.slot] === id ? fact(goal, `${name} started at ${position} as voted.`) : missed();
    case 'leave': return authorised && absent ? fact(goal, `${name} was on approved leave.`) : missed();
    case 'homeStart': return position ? fact(goal, `${name} returned to start at home.`) : missed();
    case 'crew': return signed(match.crew) && absent ? fact(goal, `${name} missed the game for the working bee.`) : missed();
    case 'filmAndCaptain': return position && sheet.captain === id && signed(match.film)
      ? fact(goal, `${name} attended the session and captained the side.`) : missed();
    default: return;
  }
}
