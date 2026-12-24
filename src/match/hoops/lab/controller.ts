// src/match/hoops/lab/controller.ts — the basketball lab's state, DOM-free: the shared
// RunControl (play, pause, step, speed, seek, reseed, Flag codes) on a HoopsSim, and
// the `#hooplab` URL hash in the same shape as the rugby league lab's
// (`#hooplab?seed=7&home=red&away=blue&tick=120`, or `#hooplab?flag=hoops1:…`).
// A team id may carry its rating (`blue72`), so a Flag code rebuilds both sides. Knob
// overrides change the match too, and the shared code has no field for them, so a Flag
// taken in a knob run carries them at the head of its note and loading it takes them off.
import type { Runner } from '../../core/engine';
import { decodeFlag } from '../../core/flag';
import { RunControl, hashQuery, knobsText, parseKnobs, parseRunPoint, runPointParams, type RunPoint } from '../../lab/runControl';
import type { PlayId } from '../plays/book';
import { parseTeamId, withPlays } from '../sheets';
import { recordMatch, type MatchRecord } from '../highlights/record';
import { hoopsFactory } from '../sim';
import { clubSides as labSides } from '../words/clubs';
import type { HoopsSnapshot } from '../snapshot';
import { reelFactory, reelItems } from '../view/show/reel';

export const HOOPLAB_HASH = '#hooplab';
export const DEFAULT_HOME = 'red';
export const DEFAULT_AWAY = 'blue';

export interface HoopLabParams extends RunPoint {
  /** Knob overrides by name (`knobs=shot.three:40,rebound.offence:30`), as the tuning reference names them. */
  knobs?: Record<string, number>;
  /** Not a match but the dunk reel: `all`, `oop` or one dunk's name (view/show/reel.ts). */
  reel?: string;
}

/** One play is watched every time the ball comes up, and the other side never gets used to it. */
const WATCH_KNOBS = { 'play.call': 300, 'play.dead': 300, 'play.known': 0, 'play.knownDrive': 0 } as const;

/** These params with set plays: `plays` puts three in both books, one play is for the home side to run again and again, and nothing takes them out. */
export function playParams(p: HoopLabParams, what: PlayId | 'plays' | ''): HoopLabParams {
  const { knobs, reel: _, ...rest } = p;
  const kept = Object.fromEntries(Object.entries(knobs ?? {}).filter(([k]) => !(k in WATCH_KNOBS)));
  const all = { ...kept, ...(what && what !== 'plays' ? WATCH_KNOBS : {}) };
  return { ...rest, home: withPlays(p.home, what ? [what] : []), away: withPlays(p.away, what === 'plays' ? [what] : []), ...(Object.keys(all).length ? { knobs: all } : {}), tick: 0, note: '' };
}

/** Which of those the params are. */
export function playShown(p: HoopLabParams): PlayId | 'plays' | '' {
  const { plays } = parseTeamId(p.home);
  return !plays ? '' : plays.length === 1 ? plays[0]! : 'plays';
}

/** A note that opens with this carries knobs: `knobs=shot.three:40;what I saw`. */
const KNOBS_NOTE = 'knobs=';

/** The Flag's note, with the knob overrides (if any) in front of it. */
export function packNote(note: string, knobs?: Readonly<Record<string, number>>): string {
  const text = knobs ? knobsText(knobs) : '';
  // A note that happens to start like a packed one is packed, with no knobs, so it reads back whole.
  return text || note.startsWith(KNOBS_NOTE) ? `${KNOBS_NOTE}${text};${note}` : note;
}

/** A Flag's note as written, and the knobs it was taken under. */
export function unpackNote(packed: string): { note: string; knobs?: Record<string, number> } {
  const end = packed.indexOf(';');
  if (!packed.startsWith(KNOBS_NOTE) || end < 0) return { note: packed };
  const knobs = parseKnobs(packed.slice(KNOBS_NOTE.length, end));
  return { note: packed.slice(end + 1), ...(knobs ? { knobs } : {}) };
}

/** The lab params a Flag code points at (its own knobs, not this session's); null when it isn't one. */
export function flagParams(code: string): HoopLabParams | null {
  const f = decodeFlag(code);
  return f && { seed: f.seed, home: f.home, away: f.away, tick: f.tick, ...unpackNote(f.note) };
}

export function isHoopLabHash(hash: string): boolean {
  return hash === HOOPLAB_HASH || hash.startsWith(`${HOOPLAB_HASH}?`);
}

/** `#hooplab`, `#hooplab?seed=7&home=red&away=blue72&tick=120` or `#hooplab?flag=hoops1:…` → params. */
export function parseHoopLabHash(hash: string): HoopLabParams {
  const sp = hashQuery(hash);
  const flagged = sp.get('flag') ? flagParams(sp.get('flag')!) : null;
  if (flagged) return flagged;
  const point = parseRunPoint(sp, { home: DEFAULT_HOME, away: DEFAULT_AWAY });
  const knobs = parseKnobs(sp.get('knobs'));
  const reel = sp.get('reel');
  return { ...point, ...(knobs ? { knobs } : {}), ...(reel && reelItems(reel) ? { reel } : {}) };
}

export function hoopLabHash(p: { seed: number; home: string; away: string; tick?: number; knobs?: Record<string, number> | undefined; reel?: string | undefined }): string {
  const sp = runPointParams(p);
  if (p.knobs && Object.keys(p.knobs).length) sp.set('knobs', knobsText(p.knobs));
  if (p.reel) sp.set('reel', p.reel);
  return `${HOOPLAB_HASH}?${sp.toString()}`;
}

export class HoopLabController extends RunControl<HoopsSnapshot> {
  readonly params: HoopLabParams;

  constructor(params: HoopLabParams, onStep?: (runner: Runner<HoopsSnapshot>) => void) {
    const sides = labSides(params.home, params.away);
    const reel = reelItems(params.reel);
    super(reel ? reelFactory(sides.home, sides.away, reel) : hoopsFactory(sides.home, sides.away), params.seed, params, onStep);
    this.params = { ...params };
    if (params.tick > 0) this.runner.seek(params.tick);
    // The reel is there to be watched. A match waits for its scout card, and a tick in the address is a moment to look at.
    else if (reel) this.play();
  }

  override reseed(seed: number): void {
    this.params.seed = seed;
    super.reseed(seed);
  }

  /**
   * The address the lab writes when it opens: the loaded seed, teams, knobs and tick, as the
   * rugby league lab does (boot.ts writes `labHash(params)` once, tick and all). A Flag
   * code becomes its seed, teams and tick. Copied while paused there, it reopens there.
   */
  address(): string {
    return hoopLabHash(this.params);
  }

  /** The URL hash that reopens the lab on these teams and seed (and this tick). */
  hash(withTick = false): string {
    return hoopLabHash({ ...this.params, seed: this.runner.seed, tick: withTick ? this.runner.tick : 0 });
  }

  /** This match played to the end out of sight, for its highlights. The one on screen stays where it is. */
  record(): MatchRecord {
    const sides = labSides(this.params.home, this.params.away);
    return recordMatch(hoopsFactory(sides.home, sides.away), this.seed);
  }

  /** A Flag code for the moment on screen, knobs and all. */
  override flag(note: string): string {
    return super.flag(packNote(note, this.params.knobs));
  }

  /** The last `n` things that happened, newest first, in words, with the side that did each. */
  feed(n: number): { text: string; side: 'home' | 'away' }[] {
    return this.runner.history
      .filter((e) => e.kind !== 'possession')
      .slice(-n)
      .reverse()
      .map((e) => ({ text: e.text, side: e.side }));
  }
}
