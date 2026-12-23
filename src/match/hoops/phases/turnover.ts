// src/match/hoops/phases/turnover.ts — the ways to lose the ball without a shot (spec §4):
// a steal goes straight the other way; a ball thrown away, a ball-handling error, a
// charge and the shot clock are a whistle and an inbound from the side. Each is a
// `turnover` event for the man who lost it; a steal is a second event for the man who won it.
import type { Vec } from '../../core/vec';
import { otherSide, type Side } from '../court';
import { emit, giveBall, tag, type HoopsPlayer, type HoopsState } from '../state';
import type { TurnoverKind } from '../snapshot';
import { callFoul, callOut } from './foul';
import { liveChange, whistle } from './possession';

const LOST_WORDS: Readonly<Record<TurnoverKind, string>> = {
  stripped: 'is stripped',
  'bad-pass': 'has his pass picked off',
  handling: 'loses his dribble',
  'shot-clock': 'runs out the shot clock',
  charge: 'is called for a charge',
};

function lost(st: HoopsState, p: HoopsPlayer, kind: TurnoverKind, words = LOST_WORDS[kind]): void {
  emit(st, 'turnover', p.side, `${tag(p)} ${words}`, { player: p.id, detail: kind });
}

/** `thief` has it off `victim`, and his side goes the other way. */
export function stolen(st: HoopsState, thief: HoopsPlayer, victim: HoopsPlayer, kind: 'stripped' | 'bad-pass'): void {
  lost(st, victim, kind);
  emit(st, 'steal', thief.side, `${tag(thief)} steals it`, { player: thief.id });
  giveBall(st, thief);
  liveChange(st, thief.side, 'steal');
}

/** Thrown out of bounds at `at`. */
export function thrownAway(st: HoopsState, passer: HoopsPlayer, to: Side, at: Vec): void {
  lost(st, passer, 'bad-pass', 'throws it away');
  whistle(st, to, at);
}

/** He runs into `d`, who was there first: an offensive foul, a turnover and never free throws (§5.8). */
export function charge(st: HoopsState, p: HoopsPlayer, d: HoopsPlayer): void {
  callFoul(st, p, d, 'charge', 0);
  lost(st, p, 'charge');
  callOut(st, p);
  whistle(st, d.side, p.body.pos);
}

/** A dead-ball turnover by the man who has it (or last had it): the other side's ball from the side. */
export function violation(st: HoopsState, p: HoopsPlayer, kind: 'handling' | 'shot-clock', at: Vec): void {
  lost(st, p, kind);
  whistle(st, otherSide(p.side), at);
}
