// src/ui/openers/beats.ts — when things happen in a match opener (docs/specs/match-intros.md), in seconds from
// the cards opening, and which opener is next. Every beat sits on a hit in the music that plays under it
// (MUSIC_CUES in src/fx/audio.ts, cut by scripts/music-cuts.sh): move a cut and move its beats with it. No DOM.

/** The three ways a match opens, in the order they come round. */
export const OPENERS = ['shed', 'night', 'clash'] as const;
export type Opener = (typeof OPENERS)[number];

/** The one after `last`, so the same opener never plays twice running. The first of all when there was none. */
export function nextOpener(last: string | null | undefined): Opener {
  return OPENERS[(OPENERS.indexOf(last as Opener) + 1) % OPENERS.length]!;
}

export interface Beats {
  /** The doors meet, the lights go, the packs hit. */
  hit: number;
  /** The home side's name, the away side's, and the v (or the score) between them. */
  home: number;
  away: number;
  v: number;
  /** The key men come up, then each one's plate; the same second as `keys` when there are none to show. */
  men: number;
  plates: readonly [number, number];
  /** The keys to the game, one line a beat, then Mick. The same second as `hush` when they are not shown. */
  keys: number;
  lines: readonly number[];
  mick: number;
  /** The music stops… */
  hush: number;
  /** …and the riff lands: the sides run out. */
  go: number;
}

/** Scrum Call from 0:11.57, the band already in: a drum fill, a beat of silence, then the riff. */
const FULL: Beats = { hit: 0.3, home: 1.04, away: 1.6, v: 2.16, men: 3.07, plates: [4.1, 4.66], keys: 6.23, lines: [6.75, 7.52, 8.08], mick: 9.01, hush: 12.15, go: 13.44 };
/** The anthem from 0:12.90: the band, four bars of single hits, then the hook. */
const FINAL: Beats = { hit: 0.34, home: 1.15, away: 1.7, v: 2.5, men: 2.92, plates: [4.15, 4.7], keys: 6.32, lines: [6.87, 7.42, 7.97], mick: 9.06, hush: 11.78, go: 13.44 };
/** The last three seconds of FULL's music: the fill, the silence, the riff. */
const SHORT: Beats = { hit: 0.3, home: 0.59, away: 0.87, v: 1.15, men: 1.71, plates: [1.71, 1.71], keys: 1.71, lines: [], mick: 1.71, hush: 1.71, go: 3 };
/** Scrum Call from 1:47.65: three slams, then the hook as they run back on.
 * The line comes a beat before the third, to leave time to read it. */
const HALF: Beats = { hit: 0.3, home: 0.87, away: 0.87, v: 0.87, men: 2.4, plates: [2.4, 2.4], keys: 2.4, lines: [1.42], mick: 2.4, hush: 2.4, go: 3.28 };

export type IntroKind = 'full' | 'short' | 'half';

export function beatsFor(kind: IntroKind, opts: { final?: boolean; keyMen?: boolean } = {}): Beats {
  if (kind === 'half') return HALF;
  if (kind === 'short') return SHORT;
  const b = opts.final ? FINAL : FULL;
  // Nobody to show: the matchup holds until the keys.
  return opts.keyMen === false ? { ...b, men: b.keys, plates: [b.keys, b.keys] } : b;
}

/** The card up at `t`: what a screen reader is told, and what the still cards show under reduced motion. */
export type IntroCard = 'matchup' | 'key-men' | 'keys' | 'half';
export function cardAt(kind: IntroKind, b: Beats, t: number): IntroCard {
  if (kind === 'half') return 'half';
  if (kind === 'short' || t < b.men) return 'matchup';
  return t < b.keys ? 'key-men' : 'keys';
}
