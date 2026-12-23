// src/match/view/introKeys.ts — the keys on the pre-match card (docs/specs/match-intros.md): the two
// plans read off the approved counter matrix, and the weather or their danger man. Words only.
import type { WeatherKind } from '../../core/state';
import { COUNTER_MATRIX } from '../league/counterMatrix';
import { PRESET_LABEL, type AttackPreset, type DefencePreset } from '../league/presets';

interface Plan { attack: AttackPreset; defence: DefencePreset }

/** The two plans against each other, from the approved counter matrix: what each side's ball looks like, never who wins. */
export function introKeys(us: Plan, them: Plan, weather: WeatherKind, danger: string | null): string[] {
  const ours = COUNTER_MATRIX[us.attack][them.defence]; const theirs = COUNTER_MATRIX[them.attack][us.defence];
  const [a, d, ta, td] = [PRESET_LABEL[us.attack], PRESET_LABEL[us.defence], PRESET_LABEL[them.attack], PRESET_LABEL[them.defence]];
  const keys = [
    ours > 0 ? `With the ball: your ${a} has room against their ${td}.`
      : ours < 0 ? `With the ball: their ${td} is set up for your ${a}.`
      : `With the ball: your ${a} against their ${td}. Nothing in it.`,
    theirs > 0 ? `Without it: their ${ta} suits them against your ${d}.`
      : theirs < 0 ? `Without it: your ${d} has the answer to their ${ta}.`
      : `Without it: their ${ta} against your ${d}. Nothing in it.`,
  ];
  if (weather === 'rain') keys.push('It’s wet. Hang on to the ball.');
  else if (weather === 'wind') keys.push('It’s blowing. Watch the kicks.');
  else if (danger) keys.push(`Don’t give ${danger} any room.`);
  return keys;
}
