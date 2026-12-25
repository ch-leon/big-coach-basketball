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
import { PLAY_IDS, type PlayId } from '../plays/book';
import { parseTeamId, withPlays, type HoopsTeamSheet, type PlanChange } from '../sheets';
import { callsText, COACH, parseCalls, type CallInput } from '../calls';
import type { Side } from '../court';
import { recordMatch, type MatchRecord } from '../highlights/record';
import { hoopsFactory, type HoopsSim } from '../sim';
import { clubSides as labSides } from '../words/clubs';
import type { HoopsSnapshot } from '../snapshot';
import { reelFactory, reelItems } from '../view/show/reel';

export const HOOPLAB_HASH = '#hooplab';
export const DEFAULT_HOME = 'red';
export const DEFAULT_AWAY = 'blue';

export interface HoopLabParams extends RunPoint {
  /** Knob overrides by name (`knobs=shot.three:40,rebound.offence:30`), as the tuning reference names them. */
  knobs?: Record<string, number>;
  /** The coach's timeouts and live calls, on their ticks (`calls=1200h.pace`, calls.ts). */
  calls?: readonly CallInput[];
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

/** And this, after any knobs, carries the coach's calls. */
const CALLS_NOTE = 'calls=';

/** The Flag's note, with the knob overrides and the coach's calls (if any) in front of it. */
export function packNote(words: string, knobs?: Readonly<Record<string, number>>, calls: readonly CallInput[] = []): string {
  const text = knobs ? knobsText(knobs) : '';
  const note = calls.length || words.startsWith(CALLS_NOTE) ? `${CALLS_NOTE}${callsText(calls)};${words}` : words;
  // A note that happens to start like a packed one is packed, with no knobs, so it reads back whole.
  return text || note.startsWith(KNOBS_NOTE) ? `${KNOBS_NOTE}${text};${note}` : note;
}

/** A Flag's note as written, and the knobs and the calls it was taken under. */
export function unpackNote(packed: string): { note: string; knobs?: Record<string, number>; calls?: CallInput[] } {
  const take = (text: string, head: string): [string | null, string] => {
    const end = text.indexOf(';');
    return text.startsWith(head) && end >= 0 ? [text.slice(head.length, end), text.slice(end + 1)] : [null, text];
  };
  const [k, rest] = take(packed, KNOBS_NOTE);
  const [c, note] = take(rest, CALLS_NOTE);
  const knobs = parseKnobs(k), calls = parseCalls(c);
  return { note, ...(knobs ? { knobs } : {}), ...(calls.length ? { calls } : {}) };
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
  const calls = parseCalls(sp.get('calls'));
  return { ...point, ...(knobs ? { knobs } : {}), ...(calls.length ? { calls } : {}), ...(reel && reelItems(reel) ? { reel } : {}) };
}

export function hoopLabHash(p: { seed: number; home: string; away: string; tick?: number; knobs?: Record<string, number> | undefined; calls?: readonly CallInput[] | undefined; reel?: string | undefined }): string {
  const sp = runPointParams(p);
  if (p.knobs && Object.keys(p.knobs).length) sp.set('knobs', knobsText(p.knobs));
  if (p.calls?.length) sp.set('calls', callsText(p.calls));
  if (p.reel) sp.set('reel', p.reel);
  return `${HOOPLAB_HASH}?${sp.toString()}`;
}

/** The two sides as the lab plays them: you coach the home one, so its calls are yours to make unless its id makes them for it. */
export function labMatch(home: string, away: string): { home: HoopsTeamSheet; away: HoopsTeamSheet } {
  const sides = labSides(home, away);
  return { ...sides, home: { calls: COACH, ...sides.home } };
}

export class HoopLabController extends RunControl<HoopsSnapshot> {
  readonly params: HoopLabParams;
  /** The coach's calls, in tick order. The sim reads this list as it goes. */
  private readonly calls: CallInput[];

  constructor(params: HoopLabParams, onStep?: (runner: Runner<HoopsSnapshot>) => void) {
    const sides = labMatch(params.home, params.away);
    const calls = [...(params.calls ?? [])];
    const reel = reelItems(params.reel);
    super(reel ? reelFactory(sides.home, sides.away, reel) : hoopsFactory(sides.home, sides.away, calls), params.seed, params, onStep);
    this.calls = calls;
    this.params = { ...params };
    if (params.tick > 0) this.runner.seek(params.tick);
    // The reel is there to be watched. A match waits for its scout card, and a tick in the address is a moment to look at.
    else if (reel) this.play();
  }

  override reseed(seed: number): void {
    this.params.seed = seed;
    // Another match: nothing has been called in it.
    this.calls.length = 0;
    delete this.params.calls;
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
    return hoopLabHash({ ...this.params, seed: this.runner.seed, calls: this.calls, tick: withTick ? this.runner.tick : 0 });
  }

  /** This match played to the end out of sight, for its highlights. The one on screen stays where it is. */
  record(): MatchRecord {
    const sides = labMatch(this.params.home, this.params.away);
    return recordMatch(hoopsFactory(sides.home, sides.away, this.calls), this.seed);
  }

  /** The side the lab's coach has, or null when its calls are made for it. */
  get side(): Side | undefined {
    return this.runner.cur.calls.home?.allow.auto ? undefined : 'home';
  }

  /** His plan now, and the calls he has made on this tick. */
  plan(): Required<Pick<PlanChange, 'offence' | 'defence'>> {
    return (this.runner.current as HoopsSim).state.plan.home;
  }
  /** What he can call from a timeout: the side's own book, or in a side without one, any of them. */
  plays(): readonly PlayId[] {
    return (this.runner.current as HoopsSim).state.teams.home.plays ?? PLAY_IDS;
  }
  team(): HoopsTeamSheet {
    return (this.runner.current as HoopsSim).state.teams.home;
  }
  made(): CallInput[] {
    return this.calls.filter((c) => c.tick === this.tick);
  }

  /** He calls it now. What was called later, before the match was wound back to here, never happened. */
  make(call: Omit<CallInput, 'tick' | 'side'>): void {
    const { tick } = this;
    this.calls.splice(0, this.calls.length, ...this.calls.filter((c) => c.tick <= tick), { ...call, tick, side: 'home' });
  }

  /** A Flag code for the moment on screen, knobs and all. */
  override flag(note: string): string {
    return super.flag(packNote(note, this.params.knobs, this.calls));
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
