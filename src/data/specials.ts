// src/data/specials.ts — the specials catalogue (docs/specs/specials.md). Data
// only: the rules are src/match/league/specials.ts and the live sim runs them
// (live/setPlays.ts). A special is one player's own move: he has it while he
// holds the trait at `minLevel` or above, the coach calls it from the COACH
// tray once a half, and Mick says something on the card when it fires.
//
// Mick's lines follow docs/hub/tone.md: dry, short, never explained. `{player}`
// is the player's surname.
import type { TraitId } from './traits';

export type SpecialId = 'posts-charge' | 'flat-chat';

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
    /** The match report's "What cost it": a rival's special that came off against the coach. At least three. */
    cost: readonly string[];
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
      cost: [
        '{player} went through us like we were a screen door.',
        'Short ball, big man, straight line. We watched it happen.',
        'That’s the one that cost us. Ask the bloke holding the ball over the line.',
      ],
    },
  },
  {
    id: 'flat-chat',
    name: 'Flat chat',
    trait: 'jets',
    minLevel: 2,
    way: 'attack',
    scope: 'set',
    tile: 'full tank, his edge',
    lines: {
      card: [
        'Find {player}. Then find a seat.',
        'Fill his tank and point him at the corner.',
        '{player}’s had a sleep and a lolly. Look out.',
      ],
      cameOff: [
        'Nobody laid a hand on him. Nobody got close enough to try.',
        'He’s still going. Someone ring his mum.',
        'Their winger’s seen the number on his back. Plenty of it.',
      ],
      didnt: [
        'He ran out of paddock before he ran out of puff.',
        'All gas, no gap.',
        'Quickest bloke on the park, stood still in traffic.',
      ],
      cost: [
        '{player} had a sleep and a lolly, then ran us ragged.',
        'We never laid a hand on him. We barely saw him.',
        'Somebody tell {player} it’s only a footy game. He’s not listening.',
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

/**
 * Mick on a trait that kept working all match (the report's "What won it", the passive row).
 * Two lines for each trait a player can roll, and the off-field ones have none: they fire nothing.
 * `{player}` is the surname.
 */
export const TRAIT_LINES: Readonly<Partial<Record<TraitId, readonly string[]>>> = {
  dancingFeet: ['{player} left a trail of defenders staring at their own boots.', 'Nobody told {player}’s feet there was a tackle on.'],
  wreckingBall: ['{player} ran at people all day. The people lost.', 'Every carry from {player} came with a free chiropractor visit.'],
  dontArgue: ['{player}’s hand-off came with its own signed waiver.', 'Hold onto {player}? Mate, you’d have more luck holding a bar of soap.'],
  offloadKing: ['{player} gets the ball away from the bottom of a pile. Don’t ask how.', 'The ball kept popping out the back of the tackle. {player} had it timed.'],
  finisher: ['Inside the twenty, {player} smells the try like a sausage sizzle.', '{player} doesn’t miss a chance near the line. He’s allergic to a knock-on.'],
  jets: ['{player} ran like he’d spotted the pub closing.', 'Dust, then {player}. The chasers never saw the second part.'],
  playmaker: ['{player} saw the gap before it was a gap.', 'The ball went where {player} said it would. Mostly.'],
  bigBoot: ['{player} put the boot through it and the whole paddock moved up.', 'Every kick from {player} bought us twenty metres and a breather.'],
  hitman: ['{player} hit them like they owed him money.', 'Square on, front foot. {player}’s hits had a sound.'],
  lastLine: ['Nothing got past {player} without a conversation.', '{player} was the last man and he never looked worried.'],
  pickpocket: ['{player} has the lightest fingers in the league. Check your wallets.', 'The ball vanished from their arms. {player} just smiled.'],
  brickWall: ['{player} and the boys stood there and the carrier stopped. Simple.', 'You don’t go through {player}. You go back where you came from.'],
  poacher: ['{player} read the pass like it was written on the back of his hand.', 'Intercept after intercept. {player} was running a bakery in that lane.'],
  hothead: ['{player} kept the temper in the box. Mostly.', 'Hot all day, {player}. Hot in the head, hot in the hands.'],
  razzleDazzle: ['{player} flicked it out the back and the crowd lost its mind.', 'Half of them stuck. {player} still reckons it was all tactics.'],
  gambler: ['{player} took the punt and the punt paid. Don’t tell the board.', '{player} smelled an intercept from the other side of the field.'],
  workhorse: ['{player} just kept working. Nobody noticed. Nobody ever does.', 'The quiet one, {player}. Third tackle, still going.'],
};
