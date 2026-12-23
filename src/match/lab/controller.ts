// src/match/lab/controller.ts — the rugby league lab's state, DOM-free (BAK-207 §4):
// traits, tactics, legs, bench, weather, coach calls and specials, the duel timeline
// and the preview clock, and the `#lab` URL hash that reproduces all of it. The
// Runner, scrubbing, Flag codes and the seed/tick part of the hash are runControl.ts,
// which knows no sport. Tested in node; panel.ts is the thin DOM on top.
import type { ScuffleRecord } from '../league/scuffle';
import type { MatchSim, Runner } from '../core/engine';
import { RunControl, hashQuery, knobsText, parseKnobs, parseRunPoint, runPointParams, type RunPoint } from './runControl';
import { isTraitMode, type TraitMode } from './sheets';
import { isAttackPreset, isDefencePreset, type TeamTactics } from '../league/presets';
import { isLegs, type Legs } from '../league/fatigue';
import { DEFAULT_ROTATION, isRotation, type Rotation } from '../league/bench';
import type { WeatherKind } from '../../sim/events';
import { MORALE } from '../../config';
import type { CallInput, CoachCall } from '../league/calls';
import { SPECIALS_BY_ID, type SpecialId } from '../../data/specials';
import { MATCH_PREVIEW, PreviewWatchClock } from '../preview';
import { DuelTimeline } from '../view/duels';

/** Per-side preset overrides for the lab; a missing field keeps the club's own style. */
export interface LabTactics {
  home: Partial<TeamTactics>;
  away: Partial<TeamTactics>;
}

/** Per-side morale for the lab (`hmor=30`, `amor=70`), every man the same; a missing side is neutral. */
export interface LabMorale { home?: number; away?: number }
export const isLabMorale = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 100;
const NO_TACTICS: LabTactics = { home: {}, away: {} };

export interface LabParams extends RunPoint {
  /** Trait sandbox (BAK-208 §3): as rolled, none, or everyone a superstar. */
  traits: TraitMode;
  /** Tactics picker (BAK-208 §5): preset overrides per side. */
  tactics: LabTactics;
  /** Morale: how each side's heads are (data/morale.ts). */
  morale?: LabMorale;
  /** Legs (BAK-208 §8): start fresh, as in the last ten minutes, or cooked. */
  legs: Legs;
  /** Bench (BAK-207 2b): how hard both coaches rotate; standard when absent. */
  bench?: Rotation;
  /** Weather (BAK-207 2f): clear when absent. */
  weather?: WeatherKind;
  /** Coach-call chips for both sides (#73, `calls=1`). */
  calls?: boolean;
  /**
   * Knob overrides by name (`knobs=live.receiverMargin:0,fatigue.runCost:1.2`), as the balance
   * harness takes them, so a mechanic can be watched on and off on the same seed.
   */
  knobs?: Record<string, number>;
  /** Both coaches make their own calls (N9.6, `ai=1`). */
  ai?: boolean;
  /** Played as a final (N9.4, `final=1`): golden point if level at full time. */
  final?: boolean;
  /** Set plays (#326, `plays=1`): each side takes the first three plays of its style's family, so a play can be watched before any club screen exists. */
  plays?: boolean;
  scrum?: 'corner';
}

export type LabSimFactory = (home: string, away: string, seed: number, traits: TraitMode, tactics: LabTactics, legs: Legs, bench: Rotation, weather: WeatherKind, calls: CallInput[]) => MatchSim;

const WEATHERS: readonly WeatherKind[] = ['clear', 'rain', 'wind'];
export function isWeather(v: unknown): v is WeatherKind {
  return WEATHERS.includes(v as WeatherKind);
}

export const LAB_HASH = '#lab';

/** `#lab`, `#lab?seed=7&home=x&away=y&tick=120` or `#lab?flag=nrl1:...` → params. */
export function parseLabHash(hash: string, defaults: { home: string; away: string }): LabParams {
  const sp = hashQuery(hash);
  const point = parseRunPoint(sp, defaults);
  const traits: TraitMode = isTraitMode(sp.get('traits')) ? (sp.get('traits') as TraitMode) : 'gen';
  const tactics = parseTactics(sp);
  const morale = parseMorale(sp);
  const legs: Legs = isLegs(sp.get('legs')) ? (sp.get('legs') as Legs) : 'fresh';
  const bench: Rotation = isRotation(sp.get('bench')) ? (sp.get('bench') as Rotation) : DEFAULT_ROTATION;
  const wx = sp.get('wx');
  const weather: WeatherKind = isWeather(wx) ? wx : 'clear';
  const calls = sp.get('calls') === '1';
  const ai = sp.get('ai') === '1';
  const final = sp.get('final') === '1';
  const plays = sp.get('plays') === '1';
  const scrum = sp.get('scrum') === 'corner' ? { scrum: 'corner' as const } : {};
  const knobs = parseKnobs(sp.get('knobs'));
  return {
    ...scrum,
    ...point,
    traits,
    tactics,
    legs,
    bench,
    weather,
    ...(morale ? { morale } : {}),
    ...(calls ? { calls } : {}),
    ...(ai ? { ai } : {}),
    ...(final ? { final } : {}),
    ...(plays ? { plays } : {}),
    ...(knobs ? { knobs } : {}),
  };
}

/** `hatk=grind&hdef=rush&aatk=…&adef=…` → per-side overrides (unknown values ignored). */
function parseTactics(sp: URLSearchParams): LabTactics {
  const side = (a: string, d: string): Partial<TeamTactics> => {
    const out: Partial<TeamTactics> = {};
    const atk = sp.get(a);
    const def = sp.get(d);
    if (isAttackPreset(atk)) out.attack = atk;
    if (isDefencePreset(def)) out.defence = def;
    return out;
  };
  return { home: side('hatk', 'hdef'), away: side('aatk', 'adef') };
}

function parseMorale(sp: URLSearchParams): LabMorale | undefined {
  const home = Number(sp.get('hmor'));
  const away = Number(sp.get('amor'));
  if (!isLabMorale(home) && !isLabMorale(away)) return undefined;
  return { ...(isLabMorale(home) ? { home } : {}), ...(isLabMorale(away) ? { away } : {}) };
}

export function labHash(p: Pick<LabParams, 'seed' | 'home' | 'away'> & { tick?: number; traits?: TraitMode; tactics?: LabTactics; morale?: LabMorale | undefined; legs?: Legs; bench?: Rotation | undefined; weather?: WeatherKind | undefined; calls?: boolean | undefined; ai?: boolean | undefined; final?: boolean | undefined; plays?: boolean | undefined; scrum?: 'corner' | undefined; knobs?: Record<string, number> | undefined }): string {
  const sp = runPointParams(p);
  if (p.traits && p.traits !== 'gen') sp.set('traits', p.traits);
  const t = p.tactics ?? NO_TACTICS;
  if (t.home.attack) sp.set('hatk', t.home.attack);
  if (t.home.defence) sp.set('hdef', t.home.defence);
  if (t.away.attack) sp.set('aatk', t.away.attack);
  if (t.away.defence) sp.set('adef', t.away.defence);
  if (p.morale?.home && p.morale.home !== MORALE.NEUTRAL) sp.set('hmor', String(p.morale.home));
  if (p.morale?.away && p.morale.away !== MORALE.NEUTRAL) sp.set('amor', String(p.morale.away));
  if (p.legs && p.legs !== 'fresh') sp.set('legs', p.legs);
  if (p.bench && p.bench !== DEFAULT_ROTATION) sp.set('bench', p.bench);
  if (p.weather && p.weather !== 'clear') sp.set('wx', p.weather);
  if (p.calls) sp.set('calls', '1');
  if (p.ai) sp.set('ai', '1');
  if (p.final) sp.set('final', '1');
  if (p.plays) sp.set('plays', '1');
  if (p.scrum) sp.set('scrum', p.scrum);
  if (p.knobs && Object.keys(p.knobs).length) sp.set('knobs', knobsText(p.knobs));
  return `${LAB_HASH}?${sp.toString()}`;
}

export function isLabHash(hash: string): boolean {
  return hash === LAB_HASH || hash.startsWith(`${LAB_HASH}?`);
}

/**
 * With coach calls on (`calls=1`), both sides' specials wait for a call (specials.md), as the
 * coach's own do in a match he watches: a chip calls one, and a man not called calls his own in
 * the last quarter of the half. Without calls, the rule times them, as for rivals.
 */
function holdSpecials(calls: CallInput[], on: boolean | undefined): void {
  if (!on) return;
  for (const side of ['home', 'away'] as const) calls.push({ tick: 1, side, call: 'specials-held' });
}

export class LabController extends RunControl {
  readonly watchClock = MATCH_PREVIEW ? new PreviewWatchClock() : null;
  readonly duels = new DuelTimeline();
  readonly params: LabParams;
  /** Coach calls made in the lab, by tick: replayed when the match is rebuilt to seek (#73). */
  readonly calls: CallInput[];

  constructor(factory: LabSimFactory, params: LabParams, onStep?: (runner: Runner) => void, readonly scuffles?:ScuffleRecord) {
    // The factory hands every rebuilt sim this list, held specials and all, from the Runner's first sim on.
    const calls: CallInput[] = [];
    holdSpecials(calls, params.calls);
    super((seed) => factory(params.home, params.away, seed, params.traits, params.tactics, params.legs, params.bench ?? DEFAULT_ROTATION, params.weather ?? 'clear', calls), params.seed, params, onStep);
    this.calls = calls;
    this.params = { ...params };
    if (params.scrum) this.runner.setSpeed(2);
    if (params.tick > 0) { this.runner.seek(params.tick); this.watchClock?.invalidate(); }
  }

  /** Why `side` can't make `call` now, or null (#73). */
  callRefusal(side: 'home' | 'away', call: CoachCall): string | null {
    const sim = this.runner.current as unknown as { callRefusal?: (s: 'home' | 'away', c: CoachCall) => string | null };
    return sim.callRefusal ? sim.callRefusal(side, call) : 'no calls in this sim';
  }

  /** The coach makes a call: it takes effect on the next tick, and replays if the match is rebuilt. */
  call(side: 'home' | 'away', call: CoachCall): string | null {
    const why = this.callRefusal(side, call);
    if (why) return why;
    this.dropFuture();
    this.calls.push({ tick: this.runner.tick + 1, side, call });
    return null;
  }

  /** Calls after this tick belong to a future the lab has stepped back from: drop them (never the specials markers). */
  private dropFuture(): void {
    if (this.scuffles?.decision && this.scuffles.decision.tick > this.runner.tick) delete this.scuffles.decision;
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i]!;
      if (c.tick > this.runner.tick && c.call !== 'specials-held') this.calls.splice(i, 1);
    }
  }

  /** Why `side` can't call its special now (the first man holding one), or null. */
  specialRefusal(side: 'home' | 'away'): string | null {
    const sim = this.runner.current as unknown as { specialRefusalFor?: (s: 'home' | 'away', id?: undefined) => string | null };
    return sim.specialRefusalFor ? sim.specialRefusalFor(side, undefined) : 'no specials in this sim';
  }

  /** The special `side`'s chip stands for: the first that can go, else the first on the field ("Special" when there is none). */
  specialOf(side: 'home' | 'away'): { id: SpecialId | null; name: string } {
    const sim = this.runner.current as unknown as { specialsOf?: (s: 'home' | 'away') => { id: SpecialId; why: string | null }[] };
    const tiles = sim.specialsOf?.(side) ?? [];
    const t = tiles.find((x) => x.why === null) ?? tiles[0];
    return t ? { id: t.id, name: SPECIALS_BY_ID[t.id].name } : { id: null, name: 'Special' };
  }

  specialName(side: 'home' | 'away'): string {
    return this.specialOf(side).name;
  }

  /** `side`'s coach calls its special (the first man who can go): it waits for the play-the-ball, and replays if the match is rebuilt. */
  callSpecial(side: 'home' | 'away'): string | null {
    const why = this.specialRefusal(side);
    if (why) return why;
    const sim = this.runner.current as unknown as { specialsOf?: (s: 'home' | 'away') => { id: SpecialId; slot: number; why: string | null }[] };
    const man = sim.specialsOf?.(side).find((t) => t.why === null);
    if (!man) return 'nobody has it';
    this.dropFuture();
    this.calls.push({ tick: this.runner.tick + 1, side, call: 'special', special: man.id, slot: man.slot });
    return null;
  }

  // Step, seek and reseed also keep the preview's watch clock honest.
  override step(): void {
    this.watchClock?.invalidate();
    super.step();
  }
  /** Jump ahead to the next half-time or full time. */
  skipToWhistle(): void {
    this.watchClock?.invalidate();
    this.runner.skipUntil((s) => s.events.some((e) => e.kind === 'half-time' || e.kind === 'full-time'));
  }
  override seek(tick: number): void {
    if (tick === 0) this.watchClock?.reset();
    else this.watchClock?.invalidate();
    super.seek(tick);
  }
  override reseed(seed: number): void {
    this.watchClock?.reset();
    // Seeking replays the same decision. Restarting creates a fresh fixture.
    if (this.scuffles) delete this.scuffles.decision;
    this.params.seed = seed;
    super.reseed(seed);
  }
  /** A pristine comparison on the same seed, without previously queued coach calls. */
  restart(): void {
    this.calls.length = 0;
    holdSpecials(this.calls, this.params.calls);
    this.reseed(this.seed);
  }

  /** The URL hash that reopens the lab on these teams and seed (and this tick). */
  hash(withTick = false): string {
    return labHash({ ...this.params, seed: this.runner.seed, tick: withTick ? this.runner.tick : 0 });
  }
}
