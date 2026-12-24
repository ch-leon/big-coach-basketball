import type { GameState, Player } from '../../core/state';
import { elapsedInterval } from '../../core/season';
import {
  MINI_MISSIONS, MINI_MISSION_HISTORY_LIMIT, miniMissionFixtureKey, miniMissionTickKey,
  type ConditioningRecord, type MiniMissionDraw, type MiniMissionRun, type MiniMissionSheet,
} from '../../data/miniMissions';
import { wornGear } from '../gear';
import { leagueSeasonView } from '../leagueSeasonView';
import { isFieldable } from '../lineup';
import { missingMiniMissionPlayer, requiredMiniMissionPeople } from './participants';
import { clubReservations, reservationCovers, scheduledClubFixtures } from '../playerAvailability';
import { injuryRecoveryPerWeek } from '../training';
import { acceptedMiniMissionMatch, commitmentMatches, forcedStarterReason, miniMissionFixtureFact, regularMiniMissionGames, type MiniMissionMatch } from './facts';
import { teachLesson, lessonOutcome } from './mentoring';
import { conversionAvailable, learnCentre, markFormerClubStart, publishConversion } from './conversion';
import { finishConditioning } from './conditioning';
import { uncoverTalent } from './discovery';
import { curfewDecision, curfewStandDown, expireCurfewChoice } from './curfew';
import { endMiniMission, MISSED_START, stepMiniMission, type MiniMissionFact } from './progress';

export function projectedMiniMissionSheets(s: GameState, match?: MiniMissionMatch): MiniMissionSheet[] {
  const sheets = s.miniMissions.sheets;
  if (!match || !acceptedMiniMissionMatch(s, match) || sheets.some(sheet =>
    sheet.fixtureId === match.sheet.fixtureId && sheet.competitionId === match.sheet.competitionId)) return sheets;
  return [...sheets.slice(-1), match.sheet];
}

export type MiniMissionDate = { week: number; fixtureId?: string; competitionId?: string; opponentId?: string; home?: boolean };
interface MissionSchedule { dates: MiniMissionDate[]; unplayed?: 'forfeit' | 'walkover' | 'noBench' | 'noCover' }

/** Project opportunities against the saved draw, using the first possible date
 * for each successive goal. A booking or unavoidable injury can move that date.
 * Between weeks the next recovery is at s.week. During settlement it is at +1. */
export function miniMissionSchedule(s: GameState, run: MiniMissionRun, fromWeek = s.week,
  standDown?: MiniMissionMatch['standDown'], reservations = clubReservations(s)): MissionSchedule {
  const schedule: MissionSchedule = {dates:[]};
  const {dates} = schedule;
  const t = run.terms;
  const calendar = s.competitions?.calendar;
  if (!calendar || calendar.status !== 'active' || s.season !== t.season || s.clubId !== t.clubId) return schedule;
  const { unit, goals, budget } = MINI_MISSIONS[t.kind];
  standDown ??= curfewStandDown(s,run);
  const recovery = injuryRecoveryPerWeek(s.facilities);
  // Bans tick once after a club fixture. Recovery still ticks on byes.
  const scheduled = scheduledClubFixtures(s, fromWeek);
  const fixtureDates = new Set(scheduled.map(f => f.slot));
  let served = 0;
  const fit = (p: Player, week: number) => {
    const before = week - fromWeek;
    if ((p.suspendedWeeks ?? 0) > served
      || reservations.some(r => r.playerId === p.id && reservationCovers(r, week))) return false;
    const ticks = before + Number(unit === 'league');
    if (p.injuredWeeks <= ticks * recovery) return true;
    const gear = wornGear(s, p.id);
    if (gear?.item.id !== 'strappingTape') return false;
    const wearingIn = !gear.wornIn && fromWeek === s.week;
    return p.injuredWeeks <= ticks * recovery + Math.max(0, ticks - Number(wearingIn));
  };
  const available = (id: string, week: number) =>
    s.squad.some(p => p.id === id && !p.junior && !p.departed && fit(p,week));
  const view = unit === 'league' ? leagueSeasonView(s) : null;
  if (unit === 'league' && (!view || view.instance.id !== s.competitions?.leagueCareer?.accepted?.quote.definitionInstanceId
    || view.instance.season !== s.season)) return schedule;
  const regular = new Set(view?.fixtures.filter(f => f.instance === view.instance && f.stageKind === 'league').map(f => f.fixture));
  const games = scheduled.filter(f => regular.has(f));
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
    const opponentId = game.homeId === s.clubId ? game.awayId : game.homeId;
    // Only this week's kickoff is certain. Our injuries tick before the game,
    // the rival's after it. A short player club can field one fit player.
    if (week === s.week && view) {
      const rival = s.league.clubs.find(c => c.id === opponentId);
      if (!s.squad.some(p => fit(p,week))) schedule.unplayed = 'forfeit';
      else if (rival?.squad && rival.squad.filter(isFieldable).length < view.instance.definition.lineup.minSquad) {
        schedule.unplayed = 'walkover';
      }
      if (schedule.unplayed) continue;
    }
    const goal = goals[Math.min(goals.length - 1, run.won + count)];
    if (goal === 'homeStart' && (game.homeId !== s.clubId || game.neutral)) continue;
    const id = t.kind === 'tvFeature' ? t.votes[run.used + count].reserveId
      : t.people[t.kind === 'stormDamage' ? run.won + count : 0]?.id;
    const omission = goal === 'out' && id && commitmentMatches(standDown, t.runKey, elapsedInterval(s) + week - s.week, id);
    if (goal !== 'leave' && !omission && id && !available(id, week)) continue;
    if ((goal === 'bench' || goal === 'out') && !omission) {
      const forced = forcedStarterReason(goal,s.squad.filter(p => !p.junior && !p.departed && fit(p,week)).length);
      if (forced) {
        if (week === s.week) schedule.unplayed = forced;
        continue;
      }
    }
    if ((goal === 'beside' || goal === 'pair') && !available(t.people[1]!.id, week)) continue;
    dates.push({ week, competitionId: game.competitionId, fixtureId: game.id,
      opponentId, home: game.homeId === s.clubId && !game.neutral });
  }
  return schedule;
}

export function miniMissionDates(...args: Parameters<typeof miniMissionSchedule>): MiniMissionDate[] {
  return miniMissionSchedule(...args).dates;
}

export function miniMissionOpportunities(s: GameState, run: MiniMissionRun, fromWeek = s.week,
  standDown?: MiniMissionMatch['standDown']): number {
  return miniMissionDates(s, run, fromWeek, standDown).length;
}

/** A job can use a bye or somebody else's week. A named partner is needed
 * only for the lesson, vote or shift that actually calls for that player. */
export function miniMissionBooking(s: GameState, playerId: string, weeks: readonly number[]) {
  const run = s.miniMissions?.active;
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

/** He was left out of a start he needed. If he also came out of that week hurt
 * or banned, and would have had the games otherwise, the absence ended it. */
function missedStartReason(s: GameState, run: MiniMissionRun): string {
  const {id} = run.terms.people[0]!;
  const fit = {...s,squad:s.squad.map(p => p.id === id ? {...p,injuredWeeks:0,suspendedWeeks:0} : p)};
  return miniMissionOpportunities(fit,run,s.week + 1) < MINI_MISSIONS[run.terms.kind].goals.length - run.won
    ? MISSED_START : ENFORCED_ABSENCE;
}
const ENFORCED_ABSENCE = 'An enforced absence left too few chances this season.';

interface IntervalFacts { conditioning?: ConditioningRecord; match?: MiniMissionMatch; tick?: MiniMissionFact; draw?: MiniMissionDraw }

/** One pure transition on the settled calendar, before payments and close.
 * The calling interval owns both evidence and persistence. */
export function settleMiniMissions(s: GameState, facts: IntervalFacts): GameState {
  if (s.competitions?.leagueCareer?.phase !== 'active' || s.miniMissions.season !== s.season) return s;
  const slot = elapsedInterval(s);
  const final = s.week === s.competitions!.calendar!.slots.length;
  const report = facts.conditioning;
  if (report && s.miniMissions.conditioning) {
    const conditioning = s.miniMissions.conditioning.map(c => c.runKey === report.runKey && !c.training ? report : c);
    s = {...s,miniMissions:{...s.miniMissions,conditioning}};
  }
  const sheets = projectedMiniMissionSheets(s, facts.match);
  const expired = expireCurfewChoice(s,true);
  if (expired !== s.miniMissions) s = {...s,miniMissions:expired};
  const m = facts.match && sheets !== s.miniMissions.sheets ? markFormerClubStart(s,facts.match.sheet) : s.miniMissions;
  const choices = final ? [] : [...m.choices];
  const pending = final || m.active || m.invitation ? undefined : facts.draw;
  const {state,draw} = pending ? publishConversion(s,pending) : {state:s,draw:undefined};
  s = state;
  const linked = draw?.invitation ?? m.invitation;
  const invitation = linked && !final && s.eventDeck.pending.some(e => e.id === linked.terms.eventId)
    && (linked.terms.kind !== 'rivalUnsettled' || conversionAvailable(s,linked.terms)) ? linked : null;
  const run = m.active;
  if (!run && !draw && sheets === m.sheets && choices.length === m.choices.length && invitation === m.invitation) return s;
  const next = { ...m, ...draw, sheets, choices, invitation };
  if (!run) return { ...s, miniMissions: next };
  const t = run.terms;
  const { unit, goals } = MINI_MISSIONS[t.kind];
  let fact: MiniMissionFact | undefined;
  if (unit === 'league') {
    if (facts.match && sheets !== m.sheets) fact = miniMissionFixtureFact(run, facts.match);
    if (t.kind === 'unhappyTalk' || t.kind === 'rivalUnsettled' || t.kind === 'missedCurfew' || t.kind === 'specialistCoach') {
      const view = leagueSeasonView(s);
      const game = view?.fixtures.find(f => f.slot === s.week
        && (f.fixture.homeId === s.clubId || f.fixture.awayId === s.clubId));
      if (fact && game) {
        const id = game.fixture.homeId === s.clubId ? game.fixture.awayId : game.fixture.homeId;
        const opponent = s.league.clubs.find(c => c.id === id)?.name;
        if (opponent) fact = { ...fact, opponent };
      } else if (!game || game.instance !== view?.instance || game.stageKind !== 'league' || game.decider === 'forfeit') {
        const reason = game?.decider === 'forfeit' ? 'Walkover or forfeit. No game played.'
          : game ? `${game.instance.definition.name} · No League game.` : 'Bye · No League game.';
        fact = { unit, slot, key:miniMissionTickKey(t.runKey,t.season,slot), proof:'pause', reason };
      }
      // A played League game with no accepted sheet still pauses the week (#1535).
      // These logs need a row for every week, keyed like the game it stands for.
      if (!fact) {
        const played = regularMiniMissionGames(s).find(f => f.slot === s.week && f.status === 'completed'
          && f.result && f.result.decider !== 'forfeit');
        if (played) {
          fact = { unit, slot, proof:'pause', reason:'No team sheet was kept for the game.',
            key:miniMissionFixtureKey(t.runKey,played.competitionId,played.id) };
        }
      }
    }
  } else if (facts.tick?.key === miniMissionTickKey(t.runKey, t.season, slot) && facts.tick.slot === slot) {
    fact = facts.tick;
  }
  let progress = fact ? stepMiniMission(run, fact) : run;
  if (fact?.proof === 'bench' && progress.curfew && facts.match?.replacement)
    progress = {...progress,curfew:{...progress.curfew,replacement:facts.match.replacement}};
  if (progress.curfew?.omitAt === slot) {
    const {omitAt,...curfew} = progress.curfew;
    progress = {...progress,curfew};
  }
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
        : fact?.proof === 'pause' ? ENFORCED_ABSENCE
        : t.kind === 'unhappyTalk' && fact?.proof === 'miss' ? missedStartReason(s, progress)
        : 'Too few eligible dates remain this season.';
      progress = endMiniMission(progress, slot, reason);
    }
  }
  if (progress.phase === 'active') return { ...s, miniMissions: { ...next, active: progress } };
  if (progress.phase === 'complete' && t.kind === 'unhappyTalk')
    progress = { ...progress, reason:`Hidden talent uncovered · ${t.people[0].name}` };
  if (progress.phase === 'complete' && t.kind === 'veteranMentor')
    progress = { ...progress, reason:lessonOutcome(t) };
  if (progress.phase === 'complete' && t.kind === 'missedCurfew')
    progress = curfewDecision(progress,final ? 'default' : 'pending');
  const results = [progress, ...m.results].slice(0, MINI_MISSION_HISTORY_LIMIT);
  // The completed run is the receipt. A pending choice never occupies the active slot.
  if (progress.phase === 'complete' && !final) {
    if (t.kind === 'missedCurfew') choices.push({ kind: 'curfew', runKey: t.runKey, playerId: t.people[0].id, expiresAt: slot + 1 });
    if (t.kind === 'councilClinics') choices.push({ kind: 'junior', runKey: t.runKey, picksLeft: 2 });
  }
  const settled = { ...s, miniMissions: { ...next, active: null, results } };
  if (t.kind === 'rivalUnsettled') return learnCentre(settled,progress);
  if (t.kind === 'specialistCoach') return finishConditioning(settled,progress);
  if (t.kind === 'veteranMentor') return teachLesson(settled,progress);
  return t.kind === 'unhappyTalk' ? uncoverTalent(settled,progress) : settled;
}
