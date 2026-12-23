// Observe Card Week calls from launch through the receiver's first carry.
// Only the match recorder and presentation consume these facts.
import type { BallState } from '../../core/ball';
import type { Side } from '../../core/snapshot';
import { hasWingFinish, traitLevel } from '../../../data/traits';
import { cardWeekPlayLine, type CardWeekPlay, type PlayParticipant } from '../cardWeekPlay';
import { FULLBACK, PROP } from '../roles';
import { LiveCalls } from './calls';
import type { Player } from './types';

type Stage =
  | { kind: 'waiting' }
  | { kind: 'flight'; ball: BallState }
  | { kind: 'loose' }
  | { kind: 'carry'; startX: number; lastX: number };

interface Attempt {
  playerId: string | undefined;
  side: Side;
  dir: number;
  play: CardWeekPlay;
  stage: Stage;
}
const participant = ({ key, name, slot }: Player): PlayParticipant => ({ key, name, slot });

export abstract class LivePairingRecords extends LiveCalls {
  private readonly attempts: Attempt[] = [];

  protected recordCutOutLaunch(id: string, passer: Player, wing: Player, edge: 'left' | 'right'): void {
    if (!this.cardWeekPairings[passer.side] || id.split(':')[0] !== 'cut-out-winger') return;
    this.attempts.push({ playerId: passer.id, side: passer.side, dir: this.dir, stage: { kind: 'waiting' },
      play: { play: 'cut-out-winger', passer: participant(passer), target: participant(wing), edge,
        matched: traitLevel(passer.traits, 'playmaker') > 0 && hasWingFinish(wing.traits),
        outcome: 'no-release', turnover: false } });
  }

  /** A botched script is distinct from a good read that cannot be released. */
  protected recordCutOutStop(passer: Player, reason: 'breakdown' | 'out-of-range' | 'unavailable'): void {
    const a = this.attempts.find(a => a.play.play === 'cut-out-winger' && a.stage.kind === 'waiting'
      && a.side === passer.side && a.play.passer.key === passer.key);
    if (!a) return;
    if (reason === 'breakdown') a.play.outcome = 'breakdown';
    else a.play.noReleaseReason = reason;
  }

  protected recordPropCarry(p: Player): void {
    if (p.slot !== PROP || !this.cardWeekPairings[p.side] || this.playCall() !== 'offload') return;
    if (this.attempts.some(a => a.play.play === 'offload' && a.stage.kind === 'waiting' && a.play.passer.key === p.key && a.side === p.side)) return;
    const fullback = this.at(p.side, FULLBACK);
    const support = traitLevel(p.traits, 'offloadKing') && traitLevel(fullback.traits, 'jets')
      ? participant(fullback) : undefined;
    this.attempts.push({ playerId: p.id, side: p.side, dir: this.dir, stage: { kind: 'waiting' },
      play: { play: 'offload', passer: participant(p), ...(support ? { support } : {}), matched: false, outcome: 'no-release', turnover: false } });
  }

  protected recordOffloadRelease(passer: Player, target: Player, preferred: boolean): void {
    this.recordPairRelease('offload', passer, target, preferred);
  }

  protected recordWingRelease(passer: Player, target: Player): void {
    this.recordPairRelease('cut-out-winger', passer, target,
      traitLevel(passer.traits, 'playmaker') > 0 && hasWingFinish(target.traits));
  }

  private recordPairRelease(play: CardWeekPlay['play'], passer: Player, target: Player, matched: boolean): void {
    const a = this.attempts.find(a => a.play.play === play && a.stage.kind === 'waiting' && a.side === passer.side && a.play.passer.key === passer.key);
    if (!a) return;
    a.play.target = participant(target);
    a.play.matched = matched;
    if (play === 'offload' && matched) a.play.support = a.play.target;
    a.stage = { kind: 'flight', ball: this.ball };
  }

  protected recordPairCatch(ball: BallState, receiver: Player): void {
    const a = this.attempts.find(a => a.stage.kind === 'flight' && a.stage.ball === ball);
    if (!a) return;
    a.play.receiver = participant(receiver);
    if (receiver.side !== a.side) {
      this.finishPair(a, 'intercept', true);
    } else {
      a.play.matched &&= receiver.key === a.play.target?.key;
      a.stage = { kind: 'carry', startX: receiver.body.pos.x, lastX: receiver.body.pos.x };
    }
  }

  protected recordPairSpill(ball: BallState, receiver: Player): void {
    const a = this.attempts.find(a => a.stage.kind === 'flight' && a.stage.ball === ball);
    if (!a) return;
    a.play.spilledBy = participant(receiver);
    this.finishPair(a, 'spill', true); // The engine has awarded the knock-on to the defence.
  }

  private finishPair(a: Attempt, outcome: CardWeekPlay['outcome'], turnover: boolean): void {
    this.attempts.splice(this.attempts.indexOf(a), 1);
    const play = { ...a.play, outcome, turnover };
    this.events.push({ tick: this.tick, kind: 'card-week-play', side: a.side, slot: play.passer.slot,
      player: play.passer.name, ...(a.playerId ? { playerId: a.playerId } : {}), text: cardWeekPlayLine(play), cardWeekPlay: play });
  }

  protected resolvePairings(): void {
    if (!this.attempts.length) return;
    const holder = this.holder();
    const carrying = this.phase.kind === 'play' || this.phase.kind === 'tackle';
    for (const a of [...this.attempts]) {
      const changedSides = this.attacking !== a.side;
      // A handover, the next half or a kick may also change the attacking side.
      const turnover = changedSides && this.events.some(e =>
        e.kind === 'error' || e.kind === 'strip' || e.kind === 'intercept'
        || (e.kind === 'touch' && e.detail !== 'kick' && e.detail !== 'penalty') || e.kind === 'dead-ball');
      const stage = a.stage;
      if (this.events.some(e => e.recalled)) {
        this.finishPair(a, 'recalled', false);
        continue;
      }
      switch (stage.kind) {
        case 'waiting': {
          const eligible = a.play.play === 'cut-out-winger' ? this.scripted?.id.startsWith('cut-out-winger')
            : holder?.key === a.play.passer.key && this.playCall() === 'offload';
          if (!eligible || changedSides || this.finished || (a.play.play === 'offload' && !carrying)) {
            if (a.play.play === 'cut-out-winger' && a.play.outcome === 'no-release' && !a.play.noReleaseReason) {
              const tackled = this.phase.kind === 'tackle' && this.players[this.phase.carrier]?.key === a.play.passer.key;
              a.play.noReleaseReason = tackled ? 'tackled' : 'interrupted';
            }
            this.finishPair(a, a.play.outcome, turnover);
          }
          break;
        }
        case 'flight':
          if (this.ball === stage.ball && !this.finished) break;
          a.stage = { kind: 'loose' };
          break;
        case 'loose':
          break;
        case 'carry': {
          const receiver = this.at(a.side, a.play.receiver!.slot);
          if (holder === receiver && receiver.key === a.play.receiver!.key && carrying && !changedSides && !this.finished) {
            stage.lastX = receiver.body.pos.x;
            break;
          }
          a.play.metres = Math.round((stage.lastX - stage.startX) * a.dir) || 0;
          this.finishPair(a, 'carry', turnover);
          break;
        }
      }
      // A missed pass may bounce for several ticks before someone claims it.
      if (a.stage.kind === 'loose' && (holder || changedSides || this.phase.kind !== 'play' || this.finished)) {
        const opponentRecovered = this.phase.kind === 'play' && !!holder && holder.side !== a.side;
        this.finishPair(a, 'incomplete', turnover || opponentRecovered);
      }
    }
  }
}
