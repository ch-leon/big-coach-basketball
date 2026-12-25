// src/match/hoops/shots.ts — every shot of a match and where it was taken from, read off its event log
// for the shot chart (view/shotChart.ts), and how they went by zone. Pure.
import { attackDir, depthFrom, type Side, type Zone } from './court';
import { HOOPS } from './knobs';
import type { HoopsEvent } from './snapshot';

/** A shot from the floor, seen from behind the half-way line with the hoop at the top. */
export interface ShotMark {
  /** Which of the twenty took it. */
  man: number;
  side: Side;
  /** Metres out from the baseline, and across from the middle of the court, right positive. */
  out: number;
  across: number;
  zone: Zone;
  made: boolean;
}

/**
 * Every field goal attempted, in order, counted as `teamTotals` counts them: a shot he was fouled
 * on is one only if it went in, and free throws are not.
 */
export function shotMarks(events: readonly HoopsEvent[]): ShotMark[] {
  const out: ShotMark[] = [];
  const mark = (e: HoopsEvent, made: boolean): ShotMark => {
    const dir = attackDir(e.side);
    return { man: e.man!, side: e.side, out: depthFrom(e.at!, dir), across: (e.at!.y - HOOPS.court.width / 2) * dir, zone: e.zone!, made };
  };
  for (const e of events) {
    if (e.kind === 'shot' && !e.fouled) out.push(mark(e, false));
    else if (e.kind === 'make' && !e.free) {
      if (e.fouled) out.push(mark(e, true));
      else out[out.length - 1]!.made = true;
    }
  }
  return out;
}

/** The zones from the hoop out, by the names people use. */
export const ZONE_WORDS: readonly (readonly [Zone, string])[] = [
  ['rim', 'At the rim'], ['short', 'Close in'], ['mid', 'Mid-range'], ['corner', 'Corner threes'], ['three', 'Other threes'], ['heave', 'Long heaves'],
];

export interface ZoneLine { label: string; made: number; taken: number }

/** Made and taken in each zone anyone shot from, then all of them. */
export function zoneLines(marks: readonly ShotMark[]): ZoneLine[] {
  const line = (label: string, of: readonly ShotMark[]): ZoneLine => ({ label, made: of.filter((m) => m.made).length, taken: of.length });
  return [...ZONE_WORDS.map(([zone, label]) => line(label, marks.filter((m) => m.zone === zone))).filter((l) => l.taken > 0), line('All shots', marks)];
}

/** "45%", or a dash with nothing taken. */
export const percent = ({ made, taken }: Pick<ZoneLine, 'made' | 'taken'>): string => (taken ? `${Math.round((100 * made) / taken)}%` : '–');
