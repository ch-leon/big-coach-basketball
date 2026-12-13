// Calls for the watched match. Only use the picture and decisions the crowd has seen.
import type { Side, SimEvent, Snapshot } from '../core/snapshot';
import { NINES } from '../league/rules';
import { PENALTY } from '../league/penalties';
import { variantIndex } from './commentary';
import { saveKind } from './impact';
import { surnameOf } from './popups';

const lastMinute = (clock: NonNullable<Snapshot['clock']>): boolean =>
  clock.half === 2 && clock.seconds >= (NINES.halfMinutes - 1) * 60;

/** The side on the ball chip stays the kicking side while the ball is in flight. */
export function finishCall(picture: Pick<Snapshot, 'clock' | 'score' | 'phase' | 'conversion'>, side: Side): string {
  const { clock, score, phase } = picture;
  if (!clock || !score || !phase || clock.finished || clock.half < 2 || phase.kind === 'half-time' || phase.kind === 'full-time') return '';
  const shot = phase.kind === 'conversion';
  if (clock.half > 2) {
    if (score.home !== score.away) return '';
    return shot ? 'Kick to win' : 'Next score wins';
  }
  if (!lastMinute(clock)) return '';
  const behind = side === 'home' ? score.away - score.home : score.home - score.away;
  if (shot) {
    const points = picture.conversion ? NINES.conversionPoints : PENALTY.goalPoints;
    if (behind === points) return 'Kick to level';
    if (behind >= 0 && behind < points) return clock.siren ? 'Kick to win' : 'Kick for the lead';
    return '';
  }
  if (phase.kind !== 'play' && phase.kind !== 'ruck' && phase.kind !== 'tackle' && phase.kind !== 'scrum') return '';
  if (clock.siren) return 'Siren · play on';
  if (behind < 0) return '';
  if (behind < NINES.fieldGoalPoints) return 'Field goal for the lead';
  if (behind === NINES.fieldGoalPoints) return 'Field goal to level';
  if (behind < NINES.tryPoints) return 'Try for the lead';
  if (behind === NINES.tryPoints) return 'Try to level';
  const six = NINES.tryPoints + NINES.conversionPoints;
  if (behind < six) return 'Try + kick for the lead';
  if (behind === six) return 'Try + kick to level';
  if (behind === NINES.bonusTryPoints + NINES.conversionPoints) return 'Bonus try + kick to level';
  return '';
}

const REPLAY_LABEL = {
  try: 'Replay try',
  'try-saver': 'Replay try-saver',
  'ankle-tap': 'Replay ankle tap',
  'held-up': 'Replay · Held up',
  '40-20': 'Replay 40/20',
  'field-goal': 'Replay field goal',
} as const;
type Highlight = keyof typeof REPLAY_LABEL;

export interface ReplayCall {
  label: string;
  line: string;
}

function highlight(e: SimEvent): Highlight | undefined {
  if (e.kind === 'try' || e.kind === '40-20') return e.kind;
  if (e.kind === 'field-goal' && e.detail === 'good') return e.kind;
  return saveKind(e);
}

const HILL: Record<Highlight, readonly string[]> = {
  try: ['Mum’s sent it to the group chat.', 'He’ll say it was from halfway.', 'Tell the sheds it was a solo effort.'],
  'try-saver': ['Someone buy him a pie.', 'That’s a week off tackle bags.', 'That’s the captain’s shout.'],
  'ankle-tap': ['Should’ve worn shorter socks.', 'One bootlace was enough.', 'Still got the sock, mate?'],
  'held-up': ['The grass will have to wait.', 'Ball’s still looking for grass.', 'Even the turf reckons no try.'],
  '40-20': ['Get that boot its own contract.', 'Could land it in an Esky.', 'That boot’s up for a pay rise.'],
  'field-goal': ['One point. Plenty of cheek.', 'Leave the posts where they are.'],
};

/**
 * One aside per half, never over a tight finish. Rebuild the same memory on
 * resume, even though only watched moments put a replay button on the field.
 */
export class HighlightCalls {
  private lastHalf = 0;
  private lastLine = '';
  /** A try pays off the player's save once. His next save still counts as a repeat. */
  private readonly saves = new Map<string, 'saved' | 'scored'>();

  constructor(private readonly seed: number) {}

  note(e: SimEvent, snap: Snapshot, memory?: string): ReplayCall | null {
    const kind = highlight(e);
    if (!kind) return null;
    const label = REPLAY_LABEL[kind];
    const player = snap.players.find(p => p.side === e.side && p.slot === e.slot);
    const key = player?.who && `${player.side}:${player.who}`;
    const stopped = kind === 'try-saver' || kind === 'ankle-tap' || kind === 'held-up';
    const previous = key && this.saves.get(key);
    if (key && stopped) this.saves.set(key, 'saved');
    const { clock } = snap;
    if (clock && clock.half > 2 && (kind === 'try' || kind === 'field-goal')) return { label, line: 'Golden point winner!' };
    const who = surnameOf(e.player) || 'He';
    if (kind === 'held-up' && snap.events.some(event => event.kind === 'handover')) return { label, line: 'On the last! Handover.' };
    if (kind === 'held-up' && clock?.siren) return { label, line: 'Right on the siren!' };
    if (kind === 'field-goal' && clock && lastMinute(clock) && snap.score && e.side) {
      const them = e.side === 'home' ? 'away' : 'home';
      const margin = snap.score[e.side] - snap.score[them];
      if (margin === 0) return { label, line: `${snap.score.home} all!` };
      if (margin === NINES.fieldGoalPoints) return { label, line: clock.siren ? 'Wins it at the siren!' : 'One point in front!' };
    }
    if (previous && stopped) return { label, line: `${who} saves another!` };
    if (key && kind === 'try' && previous === 'saved') {
      this.saves.set(key, 'scored');
      return { label, line: `${who} saved one. Now he’s scored one!` };
    }
    if (memory && kind === 'try') return { label, line: memory };
    if (clock && clock.half !== this.lastHalf && clock.half <= 2 && !clock.siren && !lastMinute(clock)) {
      const lines = HILL[kind];
      const pick = variantIndex(lines.length, this.seed, kind, e.tick, 0);
      this.lastLine = lines[pick] === this.lastLine ? lines[(pick + 1) % lines.length]! : lines[pick]!;
      this.lastHalf = clock.half;
      return { label, line: this.lastLine };
    }
    return { label, line: '' };
  }
}
