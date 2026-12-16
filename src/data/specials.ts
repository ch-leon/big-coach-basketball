// src/data/specials.ts — the specials catalogue (docs/specs/specials.md). Data
// only: the rules are src/match/league/specials.ts and the live sim runs them
// (live/setPlays.ts). A special is one player's own move: he has it while he
// holds the trait at `minLevel` or above, the coach calls it from the COACH
// tray once a half, and Mick says something on the card when it fires.
//
// Mick's lines follow docs/hub/tone.md: dry, short, never explained. `{player}`
// is the player's surname.
import type { TraitId } from './traits';

export type SpecialId = 'posts-charge';

export interface SpecialDef {
  id: SpecialId;
  /** On the tray tile, the card and the COACH tag ("Posts charge: held up"). */
  name: string;
  /** The trait that opens it, and the level it opens at (II = Rare). */
  trait: TraitId;
  minLevel: 2 | 3;
  /** Called with the ball (attack) or without it (defence). */
  way: 'attack' | 'defence';
  /** How long it lasts once it fires: the next play, or the set. */
  scope: 'play' | 'set';
  /** The tile's second line, under the move's name. */
  tile: string;
  /** Mick: on the card, when it came off, and when it didn't. At least three each. */
  lines: {
    card: readonly string[];
    cameOff: readonly string[];
    didnt: readonly string[];
  };
}

/** In catalogue order: the order a sheet takes specials in when more qualify than it may carry. */
export const SPECIALS_CATALOGUE: readonly SpecialDef[] = [
  {
    id: 'posts-charge',
    name: 'Posts charge',
    trait: 'wreckingBall',
    minLevel: 2,
    way: 'attack',
    scope: 'play',
    tile: 'short ball at the posts',
    lines: {
      card: [
        'Give it to the big fella and get out of the road.',
        'Short ball, big man, straight line. That’s the whole plan.',
        '{player} wants it. Nobody’s arguing with him.',
      ],
      cameOff: [
        'He took three of them over with him. One’s still holding on.',
        'Straight through the middle. They’ll be finding stud marks till Tuesday.',
        'That’s not a carry. That’s a relocation.',
      ],
      didnt: [
        'Held up. He’s blaming the pass. The pass is blaming him.',
        'Ran into a wall. The wall brought a mate.',
        'Big effort. Wrong postcode.',
      ],
    },
  },
];

export const SPECIALS_BY_ID: Readonly<Record<SpecialId, SpecialDef>> = Object.fromEntries(
  SPECIALS_CATALOGUE.map((s) => [s.id, s]),
) as Record<SpecialId, SpecialDef>;

export function isSpecialId(v: unknown): v is SpecialId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SPECIALS_BY_ID, v);
}

/** One of `pool`'s lines with `{player}` filled in. `pick` chooses (any integer; presentation only, never a dice roll). */
export function specialLine(pool: readonly string[], player: string, pick: number): string {
  const line = pool[((pick % pool.length) + pool.length) % pool.length] ?? '';
  return line.replace(/\{player\}/g, player);
}
