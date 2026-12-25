// src/match/hoops/plays/book.ts — the set plays (spec §7) as data: who is in each, where they
// line up and the steps they run. plays/run.ts plays them, with the contests the match already
// has. Spots are metres in from the attacked baseline and across from the middle; `across` is
// written for a play run to the + side and turned over when it is called to the other.
export const PLAY_IDS = ['highscreen', 'pop', 'clearout', 'feed', 'stagger', 'backdoor'] as const;
export type PlayId = (typeof PLAY_IDS)[number];
export type PlayFamily = 'pick and roll' | 'isolation' | 'post-up' | 'off the ball';

/** `star` is who it is for; `ball` brings it up (unless he is the star); `big` screens. */
export type Role = 'ball' | 'star' | 'big' | 'wing' | 'spare';
export const ROLES: readonly Role[] = ['ball', 'star', 'big', 'wing', 'spare'];

export interface Spot {
  depth: number;
  across: number;
}

/** What has to happen for a step to end. */
export type Act =
  /** They are where they line up. */
  | { kind: 'set' }
  /** The man with the ball gives it to `to` (nothing to do if he is the one who has it). */
  | { kind: 'pass'; to: Role }
  /** `by` screens for the man with the ball, then rolls to the rim or pops out for the shot. */
  | { kind: 'ball-screen'; by: Role; then: 'roll' | 'pop' }
  /** The handler's man has gone under it: he shoots if he is left alone, or goes at the space. */
  | { kind: 'read' }
  /** `runner` comes off `by`'s screen: is his man left behind on it? */
  | { kind: 'off-screen'; runner: Role; by: Role }
  /** `to` gets it on the run where he is headed, if he is free. */
  | { kind: 'hit'; to: Role }
  /** It is thrown up at the rim for `to`, if he is free. */
  | { kind: 'lob'; to: Role }
  /** The man with it goes at his man, backs him in, or shoots. */
  | { kind: 'drive' }
  | { kind: 'post' }
  | { kind: 'shoot' }
  /** `who` fights for his place in front of his man. */
  | { kind: 'seal'; who: Role };

export interface Step {
  /** In words, for the lab and the feed. */
  name: string;
  /** Who moves, and where to. Everyone else stays where the last step left him. */
  to?: Partial<Record<Role, Spot>>;
  act: Act;
}

export interface Play {
  id: PlayId;
  name: string;
  family: PlayFamily;
  /** One line on what it is for. */
  line: string;
  /** Who it is for: the places it may go to (0 is the point guard) and what he is picked on. */
  star: { from: readonly number[]; by: 'drive' | 'shooting' | 'post' | 'finish' | 'roll' };
  /** Whose stats say how well it suits a side, when that is not the man it is for. */
  suits?: Play['star'];
  spots: Readonly<Record<Role, Spot>>;
  steps: readonly Step[];
}

export const PLAYS: Readonly<Record<PlayId, Play>> = {
  highscreen: {
    id: 'highscreen',
    name: 'Up High',
    family: 'pick and roll',
    line: 'A big man screens up top and rolls to the rim, with a shooter in each corner.',
    star: { from: [3, 4], by: 'roll' },
    // Most of the time it is the man with the ball who gets the shot.
    suits: { from: [0], by: 'drive' },
    spots: { ball: { depth: 8.8, across: 0 }, star: { depth: 6.4, across: 2 }, big: { depth: 6.4, across: -5.6 }, wing: { depth: 0.9, across: 6.9 }, spare: { depth: 0.9, across: -6.9 } },
    steps: [
      { name: 'Spread the floor', act: { kind: 'set' } },
      { name: 'Screen up top', act: { kind: 'ball-screen', by: 'star', then: 'roll' } },
      { name: 'Roll', to: { star: { depth: 2.6, across: 1.6 } }, act: { kind: 'read' } },
    ],
  },
  pop: {
    id: 'pop',
    name: 'Pop Shop',
    family: 'pick and roll',
    line: 'The big man who can shoot screens, then steps out behind the line instead of rolling.',
    star: { from: [3, 4], by: 'shooting' },
    spots: { ball: { depth: 8.8, across: 0 }, star: { depth: 6.4, across: 2 }, big: { depth: 2.4, across: -2.8 }, wing: { depth: 0.9, across: 6.9 }, spare: { depth: 5.4, across: -6.2 } },
    steps: [
      { name: 'Spread the floor', act: { kind: 'set' } },
      { name: 'Screen up top', act: { kind: 'ball-screen', by: 'star', then: 'pop' } },
      { name: 'Pop', to: { star: { depth: 7.8, across: 4 } }, act: { kind: 'hit', to: 'star' } },
      { name: 'Let it go', act: { kind: 'shoot' } },
    ],
  },
  clearout: {
    id: 'clearout',
    name: 'Elbow Room',
    family: 'isolation',
    line: 'Everyone else clears to the far side and the best driver goes at his man alone.',
    star: { from: [0, 1, 2], by: 'drive' },
    spots: { star: { depth: 6.6, across: 3.4 }, ball: { depth: 8.4, across: -2.6 }, big: { depth: 1.6, across: -4.2 }, wing: { depth: 0.9, across: -6.9 }, spare: { depth: 5, across: -6.4 } },
    steps: [
      { name: 'Clear the side', act: { kind: 'set' } },
      { name: 'Give it to him', act: { kind: 'pass', to: 'star' } },
      { name: 'One on one', act: { kind: 'drive' } },
    ],
  },
  feed: {
    id: 'feed',
    name: 'Feed the Big Fella',
    family: 'post-up',
    line: 'Into the wing, then into the strongest big man on the block. If two come to him, he finds the free man.',
    star: { from: [3, 4], by: 'post' },
    spots: { ball: { depth: 8.6, across: -1.5 }, wing: { depth: 5.8, across: 6 }, star: { depth: 2.6, across: 2.1 }, big: { depth: 5.8, across: -5.2 }, spare: { depth: 0.9, across: -6.9 } },
    steps: [
      { name: 'Post him up', act: { kind: 'set' } },
      { name: 'Swing it', act: { kind: 'pass', to: 'wing' } },
      { name: 'Seal his man', act: { kind: 'seal', who: 'star' } },
      { name: 'Entry pass', act: { kind: 'hit', to: 'star' } },
      { name: 'Go to work', act: { kind: 'post' } },
    ],
  },
  stagger: {
    id: 'stagger',
    name: 'Traffic Jam',
    family: 'off the ball',
    line: 'The best shooter runs off two screens to the far corner for a three.',
    star: { from: [1, 2, 3], by: 'shooting' },
    spots: { ball: { depth: 8.4, across: 1.5 }, star: { depth: 4.6, across: -5.6 }, big: { depth: 2.8, across: -1.2 }, spare: { depth: 2.4, across: 2.9 }, wing: { depth: 7, across: -4.4 } },
    steps: [
      { name: 'Line them up', act: { kind: 'set' } },
      { name: 'First screen', to: { star: { depth: 1.7, across: -0.8 } }, act: { kind: 'off-screen', runner: 'star', by: 'big' } },
      { name: 'Second screen', to: { star: { depth: 1.2, across: 3.6 }, ball: { depth: 7.6, across: 4.2 } }, act: { kind: 'off-screen', runner: 'star', by: 'spare' } },
      { name: 'The corner', to: { star: { depth: 0.9, across: 6.95 } }, act: { kind: 'hit', to: 'star' } },
      { name: 'Let it go', act: { kind: 'shoot' } },
    ],
  },
  backdoor: {
    id: 'backdoor',
    name: 'Special Delivery',
    family: 'off the ball',
    line: 'A back screen sends the best leaper to the rim, and the ball is thrown up to meet him.',
    star: { from: [1, 2, 3], by: 'finish' },
    spots: { ball: { depth: 8.2, across: 1.8 }, star: { depth: 6.4, across: -5 }, big: { depth: 6.6, across: -2.6 }, wing: { depth: 0.9, across: 6.9 }, spare: { depth: 6.2, across: 6 } },
    steps: [
      { name: 'Look innocent', act: { kind: 'set' } },
      { name: 'Back screen', to: { star: { depth: 4.6, across: -2 } }, act: { kind: 'off-screen', runner: 'star', by: 'big' } },
      { name: 'Throw it up', to: { star: { depth: 2.3, across: -0.6 } }, act: { kind: 'lob', to: 'star' } },
    ],
  },
};

/** `n` at most go into a match (§7). */
export const MOST_PLAYS = 3;
/** One of each kind, for a lab side that asks for `plays`. */
export const STARTER_PLAYS: readonly PlayId[] = ['highscreen', 'feed', 'backdoor'];
