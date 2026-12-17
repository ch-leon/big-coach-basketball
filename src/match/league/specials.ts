// src/match/league/specials.ts — specials in the live match (docs/specs/specials.md,
// "The rules"). The catalogue is data (src/data/specials.ts); the live sim runs
// them (live/setPlays.ts). Pure: who on a sheet has one, why one can't be called
// now, and the rule that calls one for a side whose coach doesn't (rivals, a
// skipped stretch, and the player himself late in a half). No dice: a special
// steers the ball to its man with a script the sim already has.
import { SPECIALS_BY_ID, SPECIALS_CATALOGUE, type SpecialId } from '../../data/specials';
import { traitLevel, type TraitInstance } from '../../data/traits';
import { POSTS_CHARGE, POSTS_CHARGE_PLAY, playWhen, type PlayFacts } from './plays';
import { PLAYERS, PROP } from './roles';

/** The specials knobs (tuning reference, group `specials`). Overridable by name in balance experiments (tuning.ts). */
export const SPECIALS = {
  /** 1 = specials as the spec has them; 0 = today's Posts charge rule, untouched (the kill switch). */
  on: 1,
  /** Each player's special fires this many times a half (rule 2). A substitute brings his own. */
  perHalf: 1,
  /** At most this many specials on a team sheet, bench included (rule 3). */
  sheetMax: 3,
  /**
   * The last share of each half in which a special still unspent on a side whose coach
   * holds it is called by the player himself (D4). Golden point counts as late.
   */
  selfCallLast: 0.25,
  /**
   * The rule calls specials for sides whose coach doesn't hold them: rivals and a skipped
   * stretch (rule 7). 0 = no rule calls there (a plan's "without" row); the player's own
   * late call on a held side still happens.
   */
  ai: { on: 1 },
  /**
   * Flat chat (Jets, specials.md "The first four"): his tank refills at once and drains at
   * `drain` × the usual rate for the rest of the set (0.5 = double sprint time); the next
   * play prefers his edge by `edge` on each receiver's pick, as Shift's `calls.shift.sidePrefer`
   * does, with Shift's plan widening, and with `find` 1 the dummy-half's pass on that play
   * goes to him (no dart roll), as a called Grubber finds the kicker. By his Jets tier
   * (`rare` for II, `gold` for III), his first `contacts` contacts in the set (9: every one)
   * add `broken` to the bust odds on each contest's own roll. It came off on his line break, his try, or `carryM` metres on one carry of his.
   * The rule calls it (`pickAutoSpecial`) when his side has the overlap on his edge or
   * nobody is goal-side within `openM` metres of him.
   */
  flatChat: { drain: 0.5, edge: 2, carryM: 20, openM: 12, find: 1,
    // The bust lift by tier (Leon, 17 Dec 2026: split by tier): Rare (Jets II) on his first contact, Gold (Jets III) on every one.
    rare: { broken: 0.8, contacts: 1 },
    gold: { broken: 0.8, contacts: 9 },
  },
};

/** The shirts a special is run from. Posts charge is the prop's short ball (POSTS_CHARGE_PLAY's script). */
export const SPECIAL_SLOTS: Readonly<Record<SpecialId, readonly number[]>> = {
  'posts-charge': [PROP],
  // Flat chat is his wherever he stands: any shirt, as long as he is out of the ruck.
  'flat-chat': Array.from({ length: PLAYERS }, (_, slot) => slot),
};

/** A man on a sheet who holds a special (rule 1), keyed as the live sim keys its players (squad id, else name). */
export interface SheetSpecial {
  key: string;
  id: SpecialId;
  level: number;
}

/**
 * A sheet's specials (rules 1 and 3): each man whose trait opens one, at most
 * `max`, the highest level first, then catalogue order, then sheet order (the
 * nine, then the bench). Pure.
 */
export function sheetSpecials(entries: readonly { key: string; traits?: readonly TraitInstance[] | undefined }[], max = SPECIALS.sheetMax): SheetSpecial[] {
  const found: (SheetSpecial & { order: number; at: number })[] = [];
  entries.forEach((e, at) => {
    SPECIALS_CATALOGUE.forEach((def, order) => {
      const level = traitLevel(e.traits ?? [], def.trait);
      if (level >= def.minLevel) found.push({ key: e.key, id: def.id, level, order, at });
    });
  });
  return found
    .sort((a, b) => b.level - a.level || a.order - b.order || a.at - b.at)
    .slice(0, Math.max(0, Math.floor(max)))
    .map(({ key, id, level }) => ({ key, id, level }));
}

/** What the sim knows about one special now, for its refusal (rules 2, 4 and 7, and the move's own limits). */
export interface SpecialFacts {
  /** The match is in open play, a tackle or a ruck (not a break, a kick at goal, a scrum or full time). */
  live: boolean;
  /** His side has the ball. */
  attacking: boolean;
  /** He is on the field in a shirt the special runs from, not on his way off or in the bin. */
  fielded: boolean;
  /** He is up and able: not hurt, not down in a tackle. */
  fit: boolean;
  /** The half he last used it in, when he has used up this half's (perHalf); null when he has one left. */
  spentIn: number | null;
  /** His coach has called it and it is waiting for the play-the-ball. */
  called: boolean;
  /** His side has had or called its play this set (rule 4: a special takes the set's play). */
  playTaken: boolean;
  /** Where the ball will be played from (the next play-the-ball while it is carried). */
  play: PlayFacts;
  /** Metres from the middle of the posts, across the field, of the ball now. */
  fromPostsM: number;
  /** Flat chat: he is in the ruck (the man playing the ball, or the dummy-half). */
  inRuck?: boolean;
  /** Flat chat: he is in a tackle or on the ground. */
  locked?: boolean;
  /** Flat chat: he is still finishing his last job (just played the ball, just passed). */
  busy?: boolean;
}

/** Why a special can't be called now (the tray's greyed reason), or null when it can. Pure, no dice. */
export function specialRefusal(id: SpecialId, f: SpecialFacts): string | null {
  const def = SPECIALS_BY_ID[id];
  if (SPECIALS.on <= 0) return 'not on';
  if (!f.live) return 'at the breaks';
  if (def.way === 'attack' && !f.attacking) return 'not your ball';
  if (def.way === 'defence' && f.attacking) return 'not while you have the ball';
  if (!f.fielded) return 'not on the field';
  if (!f.fit) return 'he’s down';
  if (f.spentIn !== null) return f.spentIn === 1 ? '2nd half' : 'used';
  if (f.called) return 'called';
  if (f.playTaken) return 'one play a set';
  if (id === 'posts-charge') {
    const why = playWhen(POSTS_CHARGE_PLAY, f.play);
    if (why === 'last tackle' || why === 'the kick’s away') return why;
    if (f.play.tackle < 1 || f.play.tackle > 4) return 'tackles 1–4';
    if (why !== null || f.fromPostsM > POSTS_CHARGE.maxFromPostsM) return 'not near the posts';
  }
  if (id === 'flat-chat') {
    if (f.play.kickAway) return 'the kick’s away';
    if (f.play.last) return 'last tackle';
    if (f.play.tackle < 1 || f.play.tackle > 4) return 'tackles 1–4';
    if (f.inRuck) return 'he’s in the ruck';
    if (f.locked) return 'he’s down';
    if (f.busy) return 'not yet';
  }
  return null;
}

/** Is this the last `SPECIALS.selfCallLast` of the half (golden point always is)? */
export function lateInHalf(half: number, halves: number, secondsIn: number, halfSeconds: number): boolean {
  if (half > halves) return true;
  return secondsIn >= (1 - SPECIALS.selfCallLast) * halfSeconds;
}

/** One man's special as the rule sees it at a play-the-ball: null `refusal` when it would go now. */
export interface SpecialChance {
  id: SpecialId;
  slot: number;
  key: string;
  refusal: string | null;
  /** Flat chat: his side has the overlap on his edge, and how far the nearest man goal-side of him is (m; Infinity when nobody is). */
  room?: { overlap: boolean; openM: number };
}

/** Flat chat's reason to go by rule: the overlap on his edge, or open paddock ahead of him. */
export function flatChatWanted(room: { overlap: boolean; openM: number } | undefined): boolean {
  return !!room && (room.overlap || room.openM >= SPECIALS.flatChat.openM);
}

/**
 * The rule that calls a special nobody called (rule 7, D4): no dice. A side whose
 * coach holds his specials (the coach's own, in a match he is watching) waits for
 * him until the last quarter of the half, when the player calls it himself. Any
 * other side (rivals, a skipped stretch) calls it whenever it may, unless
 * `specials.ai.on` is 0. The first chance that may go, in the order given. Flat chat
 * goes by rule only with the ball and room to use it: the overlap on his edge, or open
 * paddock ahead (`flatChatWanted`).
 */
export function pickAutoSpecial(chances: readonly SpecialChance[], who: { held: boolean; late: boolean }): SpecialChance | null {
  if (SPECIALS.on <= 0) return null;
  if (who.held ? !who.late : SPECIALS.ai.on <= 0) return null;
  return chances.find((c) => c.refusal === null && (c.id !== 'flat-chat' || flatChatWanted(c.room))) ?? null;
}
