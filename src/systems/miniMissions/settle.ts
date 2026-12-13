import type { GameState } from '../../core/state';
import { elapsedInterval } from '../../core/season';
import {
  MINI_MISSIONS, MINI_MISSION_HISTORY_LIMIT, miniMissionTickKey,
  type MiniMissionDraw, type MiniMissionRun, type MiniMissionSheet,
} from '../../data/miniMissions';
import { wornGear } from '../gear';
import { leagueSeasonView } from '../leagueSeasonView';
import { missingMiniMissionPlayer, requiredMiniMissionPeople } from './participants';
import { clubReservations, reservationCovers, scheduledClubFixtures } from '../playerAvailability';
import { injuryRecoveryPerWeek } from '../training';
import { acceptedMiniMissionMatch, commitmentMatches, miniMissionFixtureFact, type MiniMissionMatch } from './facts';
import { endMiniMission, stepMiniMission, type MiniMissionFact } from './progress';

export function projectedMiniMissionSheets(s: GameState, match?: MiniMissionMatch): MiniMissionSheet[] {
  const sheets = s.miniMissions.sheets;
  if (!match || !acceptedMiniMissionMatch(s, match) || sheets.some(sheet =>
    sheet.fixtureId === match.sheet.fixtureId && sheet.competitionId === match.sheet.competitionId)) return sheets;
  return [...sheets.slice(-1), match.sheet];
}

export type MiniMissionDate = { week: number; fixtureId?: string; competitionId?: string; opponentId?: string; home?: boolean };

/** Project opportunities against the saved draw, using the first possible date
 * for each successive goal. A booking or unavoidable injury can move that date.
 * Between weeks the next recovery is at s.week. During settlement it is at +1. */
export function miniMissionDates(s: GameState, run: MiniMissionRun, fromWeek = s.week,
  standDown?: MiniMissionMatch['standDown'], reservations = clubReservations(s)): MiniMissionDate[] {
  const t = run.terms;
  const calendar = s.competitions?.calendar;
  if (!calendar || calendar.status !== 'active' || s.season !== t.season || s.clubId !== t.clubId) return [];
  const { unit, goals, budget } = MINI_MISSIONS[t.kind];
  const recovery = injuryRecoveryPerWeek(s.facilities);
  // Bans tick once after a club fixture. Recovery still ticks on byes.
  const scheduled = scheduledClubFixtures(s, fromWeek);
  const fixtureDates = new Set(scheduled.map(f => f.slot));
  let served = 0;
  const available = (id: string, week: number) => {
    const p = s.squad.find(p => p.id === id);
    const before = week - fromWeek;
    if (!p || p.junior || p.departed || (p.suspendedWeeks ?? 0) > served
      || reservations.some(r => r.playerId === id && reservationCovers(r, week))) return false;
    const ticks = before + Number(unit === 'league');
    if (p.injuredWeeks <= ticks * recovery) return true;
    const gear = wornGear(s, id);
    if (gear?.item.id !== 'strappingTape') return false;
    const wearingIn = !gear.wornIn && fromWeek === s.week;
    return p.injuredWeeks <= ticks * recovery + Math.max(0, ticks - Number(wearingIn));
  };
  const view = unit === 'league' ? leagueSeasonView(s) : null;
  if (unit === 'league' && (!view || view.instance.id !== s.competitions?.leagueCareer?.accepted?.quote.definitionInstanceId
    || view.instance.season !== s.season)) return [];
  const regular = new Set(view?.fixtures.filter(f => f.instance === view.instance && f.stageKind === 'league').map(f => f.fixture));
  const games = scheduled.filter(f => regular.has(f));
  const dates: MiniMissionDate[] = [];
  for (let week = fromWeek; week <= calendar.slots.length && dates.length < budget - run.used; week++) {
    const count = dates.length;
    if (fixtureDates.has(week - 1)) served++;
    if (unit === 'training') {
      if (t.people.every(p => available(p.id, week))) dates.push({ week });
      continue;
    }
    if (unit === 'recovery') { dates.push({ week }); continue; }
    const game = games.find(f => f.slot === week);
    if (!game) continue;
    const goal = goals[Math.min(goals.length - 1, run.won + count)];
    if (goal === 'homeStart' && (game.homeId !== s.clubId || game.neutral)) continue;
    const id = t.kind === 'tvFeature' ? t.votes[run.used + count].reserveId
      : t.people[t.kind === 'stormDamage' ? run.won + count : 0]?.id;
    const omission = goal === 'out' && id && commitmentMatches(standDown, t.runKey, elapsedInterval(s) + week - s.week, id);
    if (goal !== 'leave' && !omission && id && !available(id, week)) continue;
    if ((goal === 'beside' || goal === 'pair') && !available(t.people[1]!.id, week)) continue;
    dates.push({ week, competitionId: game.competitionId, fixtureId: game.id,
      opponentId: game.homeId === s.clubId ? game.awayId : game.homeId, home: game.homeId === s.clubId && !game.neutral });
  }
  return dates;
}

export function miniMissionOpportunities(s: GameState, run: MiniMissionRun, fromWeek = s.week,
  standDown?: MiniMissionMatch['standDown']): number {
  return miniMissionDates(s, run, fromWeek, standDown).length;
}

/** A job can use a bye or somebody else's week. A named partner is needed
 * only for the lesson, vote or shift that actually calls for that player. */
export function miniMissionBooking(s: GameState, playerId: string, weeks: readonly number[]) {
  const run = s.miniMissions.active;
  if (!run || !requiredMiniMissionPeople(run.terms, run.won, run.used).some(p => p.id === playerId)) return;
  const date = miniMissionBookedDate(run, miniMissionDates(s, run), playerId, week => weeks.includes(week));
  return date ? { title: MINI_MISSIONS[run.terms.kind].title, week: date.week } : undefined;
}

export function miniMissionBookedDate(run: MiniMissionRun, dates: readonly MiniMissionDate[], playerId: string,
  away: (week: number) => boolean) {
  const t = run.terms;
  return dates.find(({ week }, i) => {
    if (!away(week)) return false;
    if (t.kind === 'tvFeature') return t.votes[run.used + i].reserveId === playerId;
    if (t.kind === 'stormDamage' || t.kind === 'councilClinics') return t.people[run.won + i]?.id === playerId;
    return requiredMiniMissionPeople(t, run.won + i, run.used + i).some(p => p.id === playerId);
  });
}

interface IntervalFacts { match?: MiniMissionMatch; tick?: MiniMissionFact; draw?: MiniMissionDraw }

/** One pure transition on the settled calendar, before payments and close.
 * The calling interval owns both evidence and persistence. */
export function settleMiniMissions(s: GameState, facts: IntervalFacts): GameState {
  const m = s.miniMissions;
  if (s.competitions?.leagueCareer?.phase !== 'active' || m.season !== s.season) return s;
  const slot = elapsedInterval(s);
  const final = s.week === s.competitions!.calendar!.slots.length;
  const sheets = projectedMiniMissionSheets(s, facts.match);
  const choices = m.choices.filter(c => !final && (c.kind !== 'curfew' || c.expiresAt > slot && s.squad.some(p => p.id === c.playerId)));
  const draw = final || m.active || m.invitation ? undefined : facts.draw;
  const linked = draw?.invitation ?? m.invitation;
  const invitation = linked && !final && s.eventDeck.pending.some(e => e.id === linked.terms.eventId) ? linked : null;
  const run = m.active;
  if (!run && !draw && sheets === m.sheets && choices.length === m.choices.length && invitation === m.invitation) return s;
  const next = { ...m, ...draw, sheets, choices, invitation };
  if (!run) return { ...s, miniMissions: next };
  const t = run.terms;
  const { unit, goals } = MINI_MISSIONS[t.kind];
  let fact: MiniMissionFact | undefined;
  if (unit === 'league') {
    if (facts.match && sheets !== m.sheets) fact = miniMissionFixtureFact(run, facts.match);
  } else if (facts.tick?.key === miniMissionTickKey(t.runKey, t.season, slot) && facts.tick.slot === slot) {
    fact = facts.tick;
  }
  let progress = fact ? stepMiniMission(run, fact) : run;
  // A clinic booking lasts one tick. Only credited volunteers carry over.
  if (progress !== run && t.kind === 'councilClinics' && progress.won === run.won && t.people.length > run.won) {
    progress = { ...progress, terms: { ...t, people: run.won ? [t.people[0]!] : [] } };
  }
  if (progress.phase === 'active') {
    const gone = missingMiniMissionPlayer(s, progress);
    if (gone) progress = endMiniMission(progress, slot, `${gone.name} left the club.`);
    else if (final) progress = endMiniMission(progress, slot, 'The season ended before the last step.');
    else if (miniMissionOpportunities(s, progress, s.week + 1) < goals.length - progress.won) {
      const reason = t.kind === 'homesick' ? 'No eligible home start remains after leave.'
        : fact?.proof === 'pause' ? 'An enforced absence left too few chances this season.'
        : 'Too few eligible dates remain this season.';
      progress = endMiniMission(progress, slot, reason);
    }
  }
  if (progress.phase === 'active') return { ...s, miniMissions: { ...next, active: progress } };
  const results = [progress, ...m.results].slice(0, MINI_MISSION_HISTORY_LIMIT);
  // The completed run is the receipt. A pending choice never occupies the active slot.
  if (progress.phase === 'complete' && !final) {
    if (t.kind === 'missedCurfew') choices.push({ kind: 'curfew', runKey: t.runKey, playerId: t.people[0].id, expiresAt: slot + 1 });
    if (t.kind === 'councilClinics') choices.push({ kind: 'junior', runKey: t.runKey, picksLeft: 2 });
  }
  return { ...s, miniMissions: { ...next, active: null, results } };
}
