// src/match/hoops/totals.ts — what a match adds up to, from its event log alone: each
// side's totals (spec §13's list, as far as the match goes) and a line for each player. The
// full-time summary, the balance measures and the tests all read this, so they agree.
import { zonePoints, type Side, type Zone } from './court';
import type { FoulKind, HoopsEvent, TurnoverKind } from './snapshot';

export interface TeamTotals {
  points: number;
  possessions: number;
  /** Shots and makes by zone. A heave counts as a three. */
  shots: Record<Zone, number>;
  makes: Record<Zone, number>;
  /** Shots with nobody contesting, and shots late in the clock. */
  open: number;
  late: number;
  passes: number;
  assists: number;
  /** Passes thrown up at the rim, and the baskets that came of them (alley-oops). */
  lobs: number;
  oops: number;
  offReb: number;
  defReb: number;
  steals: number;
  blocks: number;
  turnovers: number;
  lost: Record<TurnoverKind, number>;
  /** Personal fouls (a charge included), which contest each came from, and the free throws they gave the other side. */
  fouls: number;
  fouledOut: number;
  subs: number;
  foulsBy: Record<FoulKind, number>;
  freeMade: number;
  freeTaken: number;
  /** Baskets made while fouled. */
  andOnes: number;
  drives: number;
  screens: number;
  posts: number;
  breaks: number;
  breakPoints: number;
}

export interface PlayerLine {
  id: number;
  side: Side;
  points: number;
  /** Shots from the floor (one he was fouled on counts only if it went in), the threes among them, and free throws. */
  shotsMade: number;
  shotsTaken: number;
  threesMade: number;
  threesTaken: number;
  freeMade: number;
  freeTaken: number;
  rebounds: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
  fouls: number;
}

const ZONES: readonly Zone[] = ['rim', 'short', 'mid', 'three', 'corner', 'heave'];
const perZone = (): Record<Zone, number> => ({ rim: 0, short: 0, mid: 0, three: 0, corner: 0, heave: 0 });
const empty = (): TeamTotals => ({
  points: 0,
  possessions: 0,
  shots: perZone(),
  makes: perZone(),
  open: 0,
  late: 0,
  passes: 0,
  assists: 0,
  lobs: 0,
  oops: 0,
  offReb: 0,
  defReb: 0,
  steals: 0,
  blocks: 0,
  turnovers: 0,
  lost: { stripped: 0, 'bad-pass': 0, handling: 0, 'shot-clock': 0, charge: 0 },
  fouls: 0,
  fouledOut: 0,
  subs: 0,
  foulsBy: { shooting: 0, drive: 0, reach: 0, rebound: 0, charge: 0, late: 0, post: 0 },
  freeMade: 0,
  freeTaken: 0,
  andOnes: 0,
  drives: 0,
  screens: 0,
  posts: 0,
  breaks: 0,
  breakPoints: 0,
});

export function teamTotals(events: readonly HoopsEvent[]): Record<Side, TeamTotals> {
  const out = { home: empty(), away: empty() };
  for (const e of events) {
    const t = out[e.side];
    switch (e.kind) {
      case 'possession':
        t.possessions++;
        break;
      case 'shot':
        // One he was fouled on is a shot taken only if it goes in; that is counted with the make.
        if (e.fouled) break;
        t.shots[e.zone!]++;
        if (e.contest === 'open') t.open++;
        if (e.late) t.late++;
        break;
      case 'foul':
        t.fouls++;
        t.foulsBy[e.detail as FoulKind]++;
        break;
      case 'foul-out':
        t.fouledOut++;
        break;
      case 'substitution':
        t.subs++;
        break;
      case 'miss':
        if (e.free) t.freeTaken++;
        break;
      case 'make':
        t.points += e.points!;
        if (e.free) {
          t.freeTaken++;
          t.freeMade++;
        } else t.makes[e.zone!]++;
        if (e.fouled) {
          t.shots[e.zone!]++;
          t.andOnes++;
        }
        if (e.assist !== undefined) t.assists++;
        if (e.oop) t.oops++;
        if (e.fast) t.breakPoints += e.points!;
        break;
      case 'rebound':
        if (e.offensive) t.offReb++;
        else t.defReb++;
        break;
      case 'steal':
        t.steals++;
        break;
      case 'block':
        t.blocks++;
        break;
      case 'turnover':
        t.turnovers++;
        t.lost[e.detail as TurnoverKind]++;
        break;
      case 'pass':
        t.passes++;
        if (e.lob) t.lobs++;
        break;
      case 'drive':
        t.drives++;
        break;
      case 'screen':
        t.screens++;
        break;
      case 'post':
        t.posts++;
        break;
      case 'fast-break':
        t.breaks++;
        break;
    }
  }
  return out;
}

/** Makes and attempts over some zones: all of them, or the threes. */
export function shooting(t: TeamTotals, zones: readonly Zone[] = ZONES): { made: number; taken: number } {
  const sum = (r: Record<Zone, number>): number => zones.reduce((a, z) => a + r[z], 0);
  return { made: sum(t.makes), taken: sum(t.shots) };
}
export const THREES: readonly Zone[] = ZONES.filter((z) => zonePoints(z) === 3);

/** One line for each of the twenty, by id. */
export function playerLines(events: readonly HoopsEvent[], players: readonly { id: number; side: Side }[]): PlayerLine[] {
  const lines = players.map((p) => ({ id: p.id, side: p.side, points: 0, shotsMade: 0, shotsTaken: 0, threesMade: 0, threesTaken: 0, freeMade: 0, freeTaken: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 }));
  for (const e of events) {
    const l = e.man === undefined ? undefined : lines[e.man];
    if (!l) continue;
    // Counted as teamTotals counts them (attempts from the shot, not the miss), so a side's lines add up to its totals.
    const three = e.zone !== undefined && THREES.includes(e.zone);
    if (e.free && (e.kind === 'make' || e.kind === 'miss')) l.freeTaken++;
    if ((e.kind === 'shot' && !e.fouled) || (e.kind === 'make' && e.fouled)) {
      l.shotsTaken++;
      if (three) l.threesTaken++;
    }
    if (e.kind === 'make') {
      l.points += e.points!;
      if (e.free) l.freeMade++;
      else {
        l.shotsMade++;
        if (three) l.threesMade++;
      }
      if (e.assist !== undefined) lines[e.assistMan!]!.assists++;
    } else if (e.kind === 'rebound') l.rebounds++;
    else if (e.kind === 'steal') l.steals++;
    else if (e.kind === 'block') l.blocks++;
    else if (e.kind === 'turnover') l.turnovers++;
    else if (e.kind === 'foul') l.fouls++;
  }
  return lines;
}

/** What a man's match was worth, in one number (spec §13). */
export const gameScore = (l: PlayerLine): number => l.points + l.rebounds + l.assists + 2 * l.steals + 2 * l.blocks - l.turnovers;

/**
 * The player of the match: the best game score on the winning side, or of both sides in a
 * draw. Level on that, the one with more points; then the one who missed fewer shots from
 * the floor; then the one listed first (home before away, starters before the bench).
 */
export function playerOfMatch(lines: readonly PlayerLine[], score: Readonly<Record<Side, number>>): PlayerLine {
  const { home, away } = score;
  const winner: Side | null = home === away ? null : home > away ? 'home' : 'away';
  const missed = (l: PlayerLine): number => l.shotsTaken - l.shotsMade;
  const better = (a: PlayerLine, b: PlayerLine): number => gameScore(b) - gameScore(a) || b.points - a.points || missed(a) - missed(b) || a.id - b.id;
  return lines.filter((l) => !winner || l.side === winner).sort(better)[0]!;
}
