// scripts/same-match/play.ts — what same-match.mjs runs in Node and in each browser: whole
// matches from their seeds, boiled down to numbers that can be compared. It is bundled once, so
// every engine runs the same file.
import { MAX_MATCH_TICKS } from '../../src/match/core/engine';
import { HoopsSim } from '../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../src/match/hoops/snapshot';
import { clubSides } from '../../src/match/hoops/words/clubs';

/** Sides that between them use every plan, every rotation and the set plays. */
const PAIRS = [
  ['red', 'blue'],
  ['mozzies72.inside.zone', 'blue.perimeter.press'],
  ['red.gun.deep', 'blue64.motion.tight'],
  ['red.plays', 'blue.plays.zone'],
  ['red40.press', 'blue88.gun.legs60'],
] as const;

export interface Played {
  seed: number;
  home: string;
  away: string;
  score: string;
  /** Hashes of every event and of the last snapshot. */
  events: string;
  final: string;
  /** One hash a tick of where everyone and the ball are, how they are moving and how tired they are, to the last bit. */
  ticks: number[];
}

const FNV = 0x811c9dc5;
const PRIME = 0x01000193;

function hashText(text: string): string {
  let h = FNV;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), PRIME);
  return (h >>> 0).toString(16).padStart(8, '0');
}

const one = new Float64Array(1);
const words = new Uint32Array(one.buffer);
function mix(h: number, v: number): number {
  one[0] = v;
  return Math.imul(Math.imul(h ^ words[0]!, PRIME) ^ words[1]!, PRIME);
}

function hashTick(s: HoopsSnapshot): number {
  let h = mix(FNV, s.tick);
  for (const p of s.players) for (const v of [p.at.x, p.at.y, p.heading.x, p.heading.y, p.man]) h = mix(h, v);
  for (const m of s.men) h = mix(mix(h, m.legs), m.gas);
  const b = s.ballAt;
  return mix(mix(h, b.x), b.y) >>> 0;
}

export function playSeed(seed: number): Played {
  const [home, away] = PAIRS[(seed - 1) % PAIRS.length]!;
  const sides = clubSides(home, away);
  const sim = new HoopsSim(sides.home, sides.away, seed);
  const ticks: number[] = [];
  const events: unknown[] = [];
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`Seed ${seed} never finished`);
    sim.step();
    const s = sim.snapshot();
    events.push(...s.events);
    ticks.push(hashTick(s));
  }
  const last = sim.snapshot();
  return { seed, home, away, score: `${last.score.home}-${last.score.away}`, events: hashText(JSON.stringify(events)), final: hashText(JSON.stringify(last)), ticks };
}

/** The functions JavaScript lets each engine round its own way: what each makes of the same 2,000 numbers. The sim must use none that differ. */
export function loose(): Record<string, string> {
  const over = (f: (x: number) => number): string => {
    let h = FNV;
    for (let i = 1; i <= 2000; i++) h = mix(h, f(i * 0.00737));
    return (h >>> 0).toString(16);
  };
  return {
    sin: over(Math.sin), cos: over(Math.cos), tan: over(Math.tan), atan: over(Math.atan), atan2: over((x) => Math.atan2(x, 1.7)),
    asin: over((x) => Math.asin(x / 15)), acos: over((x) => Math.acos(x / 15)), sinh: over(Math.sinh), cosh: over(Math.cosh), tanh: over(Math.tanh),
    exp: over(Math.exp), expm1: over(Math.expm1), log: over(Math.log), log1p: over(Math.log1p), log2: over(Math.log2), log10: over(Math.log10),
    pow: over((x) => Math.pow(x, 2.3)), cbrt: over(Math.cbrt), hypot: over((x) => Math.hypot(x, 1.7)), sqrt: over(Math.sqrt),
  };
}
