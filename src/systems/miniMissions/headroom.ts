// Personal points, paid drills and automatic spending show the consequence first.
// Use the same per-stat room for the invitation, forecast and settlement.
import type { GameState, Player, PlayerStats } from '../../core/state';
import { MINI_MISSIONS } from '../../data/miniMissions';
import type { EventEffect } from '../../data/events';
import { isChampionsSeries } from '../../data/championsSeries';
import { currentCalendarFixtures } from '../competitionCalendar';
import { trainingFromChoice, trainingFromDefaults } from '../events';
import { isFieldable } from '../lineup';
import { awardAppearanceXp, spendsPointsMyself, xpBonusFacilities } from '../training';
import type { MiniMissionSelection } from './selection';
import { miniMissionVariant } from './variants';

export function availableGain(p: Pick<Player,'stats' | 'ceilings'>, stat: keyof PlayerStats, promised: number) {
  const value = p.stats[stat];
  return Math.min(promised, Math.max(0,(p.ceilings?.[stat] ?? value) - value));
}

export function missionSpendWarning(s: GameState, p: Player, stat: keyof PlayerStats, after: number) {
  const t = s.miniMissions?.active?.terms;
  if (!t || p.id !== t.people[0]?.id) return;
  const promised = miniMissionVariant(t.kind)?.statGains?.[stat];
  if (!promised) return;
  const change = gainChange(p,stat,promised,after);
  if (!change) return;
  return `${MINI_MISSIONS[t.kind].title} · ${p.name}’s ${change.label} bonus drops from ${change.amounts}.`;
}

function gainChange(p: Player, stat: keyof PlayerStats, promised: number, after: number) {
  const before = availableGain(p,stat,promised);
  const revised = availableGain({...p,stats:{...p.stats,[stat]:after}},stat,promised);
  if (revised >= before) return;
  const label = stat === 'hoopsIQ' ? 'Hoops IQ' : stat[0].toUpperCase() + stat.slice(1);
  return {label, amounts:`+${+before.toFixed(2)} → +${+revised.toFixed(2)}`};
}

// A walkover and the Series decider award no match XP.
function appearanceXpDue(s: GameState) {
  const match = currentCalendarFixtures(s).find(({fixture:f}) => f.homeId === s.clubId || f.awayId === s.clubId);
  if (!match || isChampionsSeries(match.instance) && match.fixture.round === 3) return false;
  const {homeId,awayId} = match.fixture;
  const rival = s.league.clubs.find(c => c.id === (homeId === s.clubId ? awayId : homeId));
  return !!rival?.squad && rival.squad.filter(isFieldable).length >= match.instance.definition.lineup.minSquad;
}

function bonusChanges(p: Player, after: Player, gains: Partial<PlayerStats>) {
  const changes = (Object.keys(gains) as (keyof PlayerStats)[]).flatMap(stat => {
    const change = gainChange(p,stat,gains[stat]!,after.stats[stat]);
    return change ? [`${change.label} bonus ${change.amounts}`] : [];
  });
  return changes.join(' · ');
}

function automaticGains(s: GameState) {
  const t = s.miniMissions?.active?.terms;
  const gains = t && miniMissionVariant(t.kind)?.statGains;
  if (!t || !gains || spendsPointsMyself(s)) return;
  const p = s.squad.find(player => player.id === t.people[0]?.id);
  return p && {p,gains};
}

export function choiceSpendWarning(s: GameState, effects: readonly EventEffect[]) {
  if (!effects.some(e => e.kind === 'trainingXp')) return;
  const active = automaticGains(s);
  if (!active) return;
  const {p,gains} = active;
  const changes = bonusChanges(p,trainingFromChoice(s,p,effects),gains);
  if (!changes) return;
  return `Auto-spend · ${p.name}’s ${changes}.`;
}

// Use the same post-training squad as the line-up projection, including
// on byes. Match XP also applies on dates when the lesson itself is paused.
export function automaticSpendWarning(s: GameState, selection: MiniMissionSelection) {
  const active = automaticGains(s);
  if (!active) return;
  const {p,gains} = active;
  const trained = selection.squad.find(player => player.id === p.id)!;
  const starter = selection.starters.includes(p.id);
  const after = (starter || selection.bench.includes(p.id)) && appearanceXpDue(s)
    ? awardAppearanceXp(trained,starter,xpBonusFacilities(s),s.training.focus,false) : trained;
  const withDefaults = trainingFromDefaults(s,after);
  const changes = bonusChanges(p,withDefaults,gains);
  if (!changes) return;
  const defaultCosts = withDefaults !== after && changes !== bonusChanges(p,after,gains);
  return {changes,label:defaultCosts ? 'Auto-spend with default' : 'Auto-spend'};
}
