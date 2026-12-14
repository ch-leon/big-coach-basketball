// The side due to play, including recovery before kick-off. Forecasts use the
// same proof and step as settlement. They never write a sheet or a log entry.
import { elapsedInterval } from '../../core/season';
import type { GameState } from '../../core/state';
import { MINI_MISSIONS, type MiniMissionRun, type MiniMissionUnit } from '../../data/miniMissions';
import { BENCH } from '../../match/league/bench';
import { kickerAndCaptain } from '../../match/league/sheets';
import { getCurrentFixture } from '../fixtures';
import { effectiveRating, isSelectable, LINEUP_SLOTS, placeAt, resolveLineup, learningProp, statsAt, type Spot } from '../lineup';
import { clubReservations, lineupAbsences, reservationCovers } from '../playerAvailability';
import { lessonXp, recoveredSquad, trainedSquad } from '../training';
import { weeklyRecovery } from '../weeklyFatigue';
import { commitmentMatches, miniMissionFixtureFact, miniMissionTickFact } from './facts';
import { requiredMiniMissionPeople } from './participants';
import { miniMissionLastChance, stepMiniMission } from './progress';
import { miniMissionSchedule } from './settle';
import { miniMissionVariant } from './variants';

/** Quotes and the tracker must see the same departures, automatic spending
 * and injury recoveries before deciding who can fill an empty spot. */
export function projectedMissionPlayers(s: GameState, unit: MiniMissionUnit, reservations = clubReservations(s)) {
  const away = new Set(reservations.filter(r => reservationCovers(r, s.week)).map(r => r.playerId));
  const squad = unit === 'league' ? recoveredSquad(s,trainedSquad(s,away)).squad : s.squad;
  return {away,squad};
}

export function miniMissionSelectionView(s: GameState, run: MiniMissionRun) {
  const {terms: t, won, used} = run;
  const {unit, goals} = MINI_MISSIONS[t.kind];
  const bookings = miniMissionVariant(t.kind)?.commitments?.(s, run);
  const reservations = clubReservations(s);
  const {dates,unplayed} = miniMissionSchedule(s, run, s.week, bookings?.standDown, reservations);
  const today = dates[0]?.week === s.week ? dates[0] : undefined;
  const slot = elapsedInterval(s);
  const {away,squad} = projectedMissionPlayers(s,unit,reservations);
  const returning = today?.fixtureId ? squad.filter((p,i) =>
    s.squad[i].injuredWeeks > 0 && !p.junior && !p.departed && isSelectable(p,away)) : [];
  const fixture = returning.length ? getCurrentFixture(s,s.clubId) : undefined;
  const fitByKickoff = fixture && fixture.id === today?.fixtureId && fixture.competitionId === today?.competitionId
    ? returning.map(p => p.id) : [];
  const absences = lineupAbsences(s,away);
  const side = resolveLineup(s.lineup, squad, absences);
  const nine = side.starters.flatMap((p, i) => p ? [{ ...p, position: LINEUP_SLOTS[i], stats: statsAt(p, LINEUP_SLOTS[i], learningProp(s)) }] : []);
  const captain = kickerAndCaptain(nine, side).captain;
  const starters = side.starters.map(p => p?.id ?? null);
  const bench = side.bench.map(p => p.id);
  const unavailable = squad.filter(p => !isSelectable(p, away)).map(p => p.id);
  const clinic = unit === 'recovery' ? weeklyRecovery({ ...s, miniMissions: { ...s.miniMissions, active: run } }) : undefined;
  const pupil = t.kind === 'veteranMentor' ? squad.find(p => p.id === t.people[1].id) : undefined;
  const film = t.kind === 'captainFuming' && commitmentMatches(bookings?.film, t.runKey, slot, t.people[0].id);
  const current = t.kind === 'tvFeature' ? t.people.filter(p => p.id === t.votes[used].reserveId)
    : t.kind === 'councilClinics' || t.kind === 'stormDamage' ? t.people.slice(won, won + 1)
    : requiredMiniMissionPeople(t, won, used);
  const missing = current.find(p => unavailable.includes(p.id));
  const blocked = () => {
    if (unplayed === 'forfeit') return 'No fit players · Forfeit';
    if (unplayed === 'walkover') return 'Walkover · No game this week';
    if (unplayed === 'noBench') return 'No bench this week. Every available player has to start.';
    if (unplayed === 'noCover') return 'He’s the only fit player. He has to start.';
    if (missing) {
      const p = squad.find(p => p.id === missing.id);
      const reason = away.has(missing.id) ? 'away' : p?.injuredWeeks ? 'injured' : p?.suspendedWeeks ? 'suspended' : 'unavailable';
      return `${p?.name ?? missing.name} is ${reason}.`;
    }
    if (!dates.length) return 'No eligible dates left this season.';
    return goals[won] === 'homeStart' ? 'Waiting for a home game.' : 'No eligible League game this week.';
  };
  const fact = !today ? undefined
    : unit === 'training' ? miniMissionTickFact(run, slot, unit, 'lesson', '')
    : unit === 'recovery' ? miniMissionTickFact(run, slot, unit, clinic?.clinicPaused ? 'pause' : clinic?.clinicLoss ? 'clinic' : 'miss', '')
    : miniMissionFixtureFact(run, {
      ...bookings, season: s.season, clubId: s.clubId, home: !!today.home, unavailable,
      sheet: { slot, fixtureId: today.fixtureId!, competitionId: today.competitionId!, starters, bench, captain: captain ?? '' },
    });
  const next = fact ? stepMiniMission(run, fact) : run;
  const paused = next.used === used;
  const miss = !paused && next.won === won;
  const final = miniMissionLastChance(run, dates.length);
  return {
    dates, squad, absences, starters, bench, captain, film, fitByKickoff, clinicLoss: clinic?.clinicLoss ?? 0, lessonXp: pupil ? lessonXp(s, pupil) : 0,
    blocked: paused ? blocked() : null, absent: !!missing, projected: next.won, final, proof: fact?.proof,
    irreversible: miss && (next.phase === 'ended' || final),
    spendsSpare: miss && next.phase === 'active' && miniMissionLastChance(next, dates.length - 1),
  };
}

export type MiniMissionSelection = ReturnType<typeof miniMissionSelectionView>;

/** Swap edits the saved seats. Check the resulting kick-off sheet before
 * recommending one. An automatic starter needs cover for his vacancy. */
export function miniMissionBenchSwap(s: GameState, side: MiniMissionSelection, id: string) {
  const {lineup} = s;
  const {bench,starters,squad} = side;
  const saved = lineup.bench.indexOf(id);
  const seat = (index: number): Spot => ({kind:'bench',index});
  const fallback = {spot:seat(Math.max(0,saved))};
  if (side.blocked || bench.includes(id)) return fallback;
  const current = starters.indexOf(id);
  const promoted = current >= 0 && lineup.starters[current] !== id;
  const away = lineupAbsences(s);
  if (!promoted && saved < 0) {
    for (let i = 0; i < BENCH.size && i <= lineup.bench.length; i++) {
      const next = placeAt(lineup,seat(i),id,away);
      if (resolveLineup(next,squad,side.absences).bench.some(p => p.id === id)) return {spot:seat(i)};
    }
  }
  // A direct swap can create another vacancy. Fill the existing ones one
  // at a time and let the coach confirm each replacement.
  const vacancy = starters.findIndex((p,i) => p && p !== lineup.starters[i]);
  const slot = promoted ? current : vacancy >= 0 ? vacancy : current;
  if (slot < 0) return fallback;
  const rating = (p: typeof squad[number]) => effectiveRating(p,LINEUP_SLOTS[slot]);
  const cover = squad.filter(p => bench.includes(p.id) && isSelectable(p,away))
    .sort((a,b) => rating(b) - rating(a))[0];
  if (!cover) return fallback;
  return {spot:{kind:'starter' as const,slot},
    cover:{id:cover.id,name:cover.name,fitByKickoff:side.fitByKickoff.includes(cover.id)}};
}
