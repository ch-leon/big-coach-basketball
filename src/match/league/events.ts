// src/match/league/events.ts — live SimEvents → the engine-contract MatchEvent
// (ARCHITECTURE §6) that the overlay, crowd, particle FX and camera already
// react to. Phase 1.5 (#95) uses it to light up the stadium from the lab;
// runMatch (match.ts) builds the MatchResult event log from the same mapping.
import { TICK_S } from '../core/engine';
import { toFieldPt } from '../core/field';
import type { ClockSnap, Side, SimEvent } from '../core/snapshot';
import type { Vec } from '../core/vec';
import type { KickKind, MatchEvent, MatchEventKind, MissionEvidence, MissionFixture } from '../../sim/events';

/** The post-tick position and clock fields used to turn sim events into match events. */
export interface MatchEventFrame {
  ball: Vec;
  clock?: Pick<ClockSnap, 'minute'>;
}

/** Only a player in the signed kick-off list can earn a first use. The match
 * contract drops some of these events, so collect before converting them. */
export function recordMissionPlay(out: MissionEvidence[], fixture: MissionFixture, teamId: string, e: SimEvent, matchSeconds: number) {
  const play = e.missionPlay;
  if (!play || e.recalled || teamId !== fixture.teamId || out.length >= fixture.lessons.length + (fixture.walls?.length ?? 0)) return;
  const matches = (row: {actorId: string; skill:string}) => row.actorId === play.actorId && row.skill === play.skill;
  const eligible = play.skill === 'brickWall'
    ? play.teammateId !== play.actorId && fixture.walls?.some(row => row.actorId === play.actorId)
    : fixture.lessons.some(matches);
  if (!eligible || out.some(matches)) return;
  const {competitionId,fixtureId,season,week} = fixture;
  out.push({...play,competitionId,fixtureId,season,week,teamId,tick:e.tick,
    minute:Math.floor(matchSeconds / 60),second:Math.floor(matchSeconds % 60)});
}

/** Sim event kinds that have a contract counterpart; the rest stay lab-only for now. */
const KIND: Readonly<Record<string, MatchEventKind>> = {
  'card-week-play': 'card-week-play',
  kickoff: 'kickoff',
  'set-start': 'set-start',
  tackle: 'tackle',
  'big-hit': 'big-hit',
  'scuffle':'scuffle', 'scuffle-win':'scuffle-win', 'scuffle-draw':'scuffle-draw',
  'break-tackle': 'break-tackle',
  fend: 'fend',
  kick: 'kick',
  try: 'try',
  error: 'error',
  drop: 'error',
  dart: 'run',
  // A line break (Phase 3): the contract's `break`, counted in season stats and Player of the Match.
  'line-break': 'break',
  regather: 'run',
  'half-time': 'half-time',
  'full-time': 'full-time',
  // A match level at full time going to golden point (N9.4): a break in play with the whistle, like half-time.
  'golden-point': 'half-time',
  conversion: 'conversion',
  'field-goal': 'field-goal',
  'penalty-goal': 'penalty-goal',
  // A 40/20 is a kick event to the contract (KickKind '40-20').
  '40-20': 'kick',
  // Sin bins (#71): the man sent off and his return, named for him.
  'sin-bin': 'sin-bin',
  'sin-bin-return': 'sin-bin-return',
};

/** Whistle kinds that belong to no side; the contract files them under the home team. */
const WHISTLES: ReadonlySet<string> = new Set(['half-time', 'full-time', 'golden-point']);

/** Sim kick detail → contract KickKind (a cross-field kick is a bomb to the contract). */
const KICK_DETAIL: Readonly<Record<string, KickKind>> = {
  long: 'find-touch',
  bomb: 'bomb',
  grubber: 'grubber',
  chip: 'chip',
  'cross-field': 'bomb',
};

/** Match minute for a tick, for a sim without a clock (sim seconds / 60). */
export function minuteOf(tick: number): number {
  return Math.floor((tick * TICK_S) / 60);
}

/**
 * The MatchEvent for a sim event, positioned at the ball, or null for kinds the
 * contract doesn't know (offload, handover). `teamId` follows the contract:
 * the side the sim named, which for a tackle is the defender who made it.
 */
export function toMatchEvent(e: SimEvent, snap: MatchEventFrame, ids: Record<Side, string>): MatchEvent | null {
  const kind = KIND[e.kind];
  const side = e.side ?? (WHISTLES.has(e.kind) ? 'home' : undefined);
  if (!kind || !side) return null;
  const f = toFieldPt({ x: snap.ball.x, y: snap.ball.y });
  // The match clock's minute when the sim keeps one (Nines minutes, 0–14).
  const t = snap.clock ? snap.clock.minute : minuteOf(e.tick);
  const ev: MatchEvent = { t, kind, teamId: ids[side], x: Math.round(f.fx), y: Math.round(f.fy) };
  if (e.player) ev.player = e.player;
  if (e.kind === 'scuffle' && e.detail) ev.detail = e.detail;
  if (e.playerId) ev.playerId = e.playerId;
  if (e.cardWeekPlay) ev.cardWeekPlay = e.cardWeekPlay;
  if (e.kind === 'kick') ev.detail = KICK_DETAIL[e.detail ?? 'long'] ?? 'find-touch';
  if (e.kind === '40-20') ev.detail = '40-20';
  // Kicks at goal carry their result; the overlay scores only the good ones.
  if (e.kind === 'conversion' || e.kind === 'field-goal' || e.kind === 'penalty-goal') ev.detail = e.detail === 'good' ? 'good' : 'missed';
  // A scramble won (#99): the match report counts them.
  if ((e.kind === 'set-start' || e.kind === 'regather') && e.detail === 'scramble') ev.detail = 'scramble';
  // A try in the bonus zone (Nines) is worth five; the overlay reads the mark.
  if (e.kind === 'try' && e.detail === 'bonus') ev.detail = 'bonus';
  // Won in golden point (N9.4): the full-time whistle says so.
  if (e.kind === 'full-time' && e.detail === 'golden-point') ev.detail = 'golden-point';
  return ev;
}
