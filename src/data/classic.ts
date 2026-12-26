// src/data/classic.ts — the Concrete Classic, the 3x3 before the season (docs/specs/basketball-3x3.md):
// its numbers, what is saved of each one, and the check a save goes through. Pure.

export const CLASSIC = {
  name: 'Concrete Classic',
  week: 2,
  men: 4,
  clubs: 8,
  rounds: 3,
  baseXp: 30,
  winXp: 10,
  /** What the four start the club's next match short by, of 100. */
  legs: 10,
  /** 60 supporters. */
  titleReputation: 2,
  /** What each starter counts towards the side, and the sub. */
  starter: 0.3,
  sub: 0.1,
  /** × how much better the four are at the style than at the other two. */
  fit: 0.35,
  /** Inside, a man counts 1 more for each `cmPerPoint` over `tall`. */
  tall: 195,
  cmPerPoint: 2,
  /** Points of margin for a point of strength, and the spread on top. */
  margin: 0.35,
  spread: 5,
  maxMargin: 15,
  /** The first to this wins, and the chance the clock ends it before then. */
  target: 21,
  clockEnds: 0.3,
  /** The best of a rival's men who stay home. */
  rivalRest: 5,
} as const;

export const CLASSIC_STYLES = ['inside', 'outside', 'fast'] as const;
export type ClassicStyle = (typeof CLASSIC_STYLES)[number];

export interface ClassicGame { rivalId: string; rivalName: string; us: number; them: number }
/** `xp` is what he gained after age and traits; `hurt` the weeks he is out, 0 for none. */
export interface ClassicMan { id: string; name: string; xp: number; hurt: number }
export type ClassicRecord =
  | { season: number; choice: 'home' }
  | { season: number; choice: 'entered'; style: ClassicStyle; men: ClassicMan[]; games: ClassicGame[]; place: number };
export type ClassicRun = Extract<ClassicRecord, { choice: 'entered' }>;

export const wonGame = (g: Pick<ClassicGame, 'us' | 'them'>): boolean => g.us > g.them;

/** 1 to 8. Win and you play for a higher half of the places that are left; lose and it is the lower. */
export const classicPlace = (won: readonly boolean[]): number =>
  won.reduce((place, w, i) => place + (w ? 0 : CLASSIC.clubs / 2 ** (i + 1)), 1);

type Season = { season: number; week: number; classics?: readonly ClassicRecord[] };

export const classicOf = (state: Season): ClassicRecord | undefined => state.classics?.find(r => r.season === state.season);

/** The four who are at the Classic this week, and so miss training. */
export function classicMen(state: Season): ReadonlySet<string> {
  const r = state.week === CLASSIC.week ? classicOf(state) : undefined;
  return new Set(r?.choice === 'entered' ? r.men.map(m => m.id) : []);
}

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, want: readonly string[]): boolean =>
  Object.keys(v).length === want.length && want.every(k => k in v);
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** The most a man can gain: three wins, a young man (× 1.5) with both XP traits at their best (× 1.44, × 1.3). */
const MAX_XP = (CLASSIC.baseXp + CLASSIC.rounds * CLASSIC.winXp) * 1.5 * 1.44 * 1.3 + 1e-6;

function validRun(r: Record<string, unknown>, clubs: ReadonlySet<string>): boolean {
  if (!keys(r, ['season', 'choice', 'style', 'men', 'games', 'place']) || !CLASSIC_STYLES.some(s => s === r.style)) return false;
  const { men, games } = r;
  if (!Array.isArray(men) || men.length !== CLASSIC.men || !Array.isArray(games) || games.length !== CLASSIC.rounds) return false;
  const manOk = (m: unknown): boolean => object(m) && keys(m, ['id', 'name', 'xp', 'hurt']) && text(m.id) && text(m.name)
    && typeof m.xp === 'number' && m.xp > 0 && m.xp <= MAX_XP && whole(m.hurt, 0, 8);
  const gameOk = (g: unknown): boolean => object(g) && keys(g, ['rivalId', 'rivalName', 'us', 'them']) && text(g.rivalId) && g.rivalId !== 'player'
    && clubs.has(g.rivalId) && text(g.rivalName) && whole(g.us, 0, CLASSIC.target) && whole(g.them, 0, CLASSIC.target) && g.us !== g.them;
  if (!men.every(manOk) || !games.every(gameOk)) return false;
  return new Set((men as ClassicMan[]).map(m => m.id)).size === CLASSIC.men
    && new Set((games as ClassicGame[]).map(g => g.rivalId)).size === CLASSIC.rounds
    && r.place === classicPlace((games as ClassicGame[]).map(wonGame));
}

/** One record a season at most, oldest first, none from before its week. */
export function validClassics(v: unknown, clubs: ReadonlySet<string>, season: number, week: number): boolean {
  if (!Array.isArray(v)) return false;
  let last = 0;
  for (const r of v as unknown[]) {
    if (!object(r) || !whole(r.season, last + 1, season) || (r.season === season && week < CLASSIC.week)) return false;
    last = r.season;
    if (r.choice === 'home' ? !keys(r, ['season', 'choice']) : r.choice !== 'entered' || !validRun(r, clubs)) return false;
  }
  return true;
}
