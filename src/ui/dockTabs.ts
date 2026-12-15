// src/ui/dockTabs.ts — the segments at the top of each dock tab's sheet (#1377,
// docs/specs/club-dock.md). SQUAD's Players / Recruit is squadTabs (screens/squad.ts);
// these are the other three: TRAINING (Drills · Kit bag), MATCHDAY (Lineup · Game plan ·
// Plays) and SEASON (Events · Fixtures · Ladder · History). Each segment is a screen key
// the dock registers (main.ts), so a tap opens it through nav.open ('ui:openScreen') and
// this module needs no screen modules. The look is Squad / Recruit's: the main switch.

import { bus } from '../core/events';
import { getState } from '../core/state';
import { clubLoopOn } from '../systems/clubLoop';
import { segmented, type SegItem } from './dom';

export type TrainingSeg = 'training' | 'kitbag';
export type MatchdaySeg = 'lineup' | 'plan' | 'plays';
export type SeasonSeg = 'events' | 'fixtures' | 'ladder' | 'history';

/**
 * TRAINING's segments. Kit bag only with the club loop on: outside it the bag opens nothing,
 * and with no drills either the one segment says Training.
 */
export function trainingSegs(loop: boolean): readonly SegItem<TrainingSeg>[] {
  return [
    loop ? { id: 'training', label: 'Drills', title: 'The weekly focus and the drills' } : { id: 'training', label: 'Training', title: 'The weekly focus' },
    ...(loop ? [{ id: 'kitbag' as const, label: 'Kit bag', title: 'Gear your players can wear' }] : []),
  ];
}

export const MATCHDAY_SEGS: readonly SegItem<MatchdaySeg>[] = [
  { id: 'lineup', label: 'Lineup', title: 'The nine and the bench' },
  { id: 'plan', label: 'Game plan', title: 'Attack, defence and the bench rotation' },
  { id: 'plays', label: 'Plays', title: 'The set plays you take into the match' },
];

export const SEASON_SEGS: readonly SegItem<SeasonSeg>[] = [
  { id: 'events', label: 'Events', title: 'Camps, contests, the Open Cup and missions' },
  { id: 'fixtures', label: 'Fixtures', title: 'Who you play and when' },
  { id: 'ladder', label: 'Ladder', title: 'Where everyone sits' },
  { id: 'history', label: 'History', title: 'Past seasons and records' },
];

function dockSegs<T extends string>(items: readonly SegItem<T>[], selected: T, label: string, cls: string): HTMLElement {
  const seg = segmented(items, selected, (id) => bus.emit('ui:openScreen', { id }), { class: `nrl-dock-segs ${cls}`, label, main: true });
  for (const [id, b] of seg.buttons) b.setAttribute('data-dock-seg', id);
  return seg.el;
}

/** DRILLS / KIT BAG at the left of TRAINING's header. */
export function trainingTabs(selected: TrainingSeg): HTMLElement {
  return dockSegs(trainingSegs(clubLoopOn(getState())), selected, 'Training', 'nrl-training-tabs');
}

/** LINEUP / GAME PLAN / PLAYS at the left of MATCHDAY's header. */
export function matchdayTabs(selected: MatchdaySeg): HTMLElement {
  return dockSegs(MATCHDAY_SEGS, selected, 'Matchday', 'nrl-matchday-tabs');
}

/** EVENTS / FIXTURES / LADDER / HISTORY at the left of SEASON's header. */
export function seasonTabs(selected: SeasonSeg): HTMLElement {
  return dockSegs(SEASON_SEGS, selected, 'Season', 'nrl-season-tabs');
}
