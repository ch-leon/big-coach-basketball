// src/match/hoops/view/art/crowd.ts — the people round the court, painted in code: the
// courtside crowd in the stand beyond the far sideline, and the two benches (seated
// subs in their side's warm-ups, the coach on his feet at the end) beyond the near one.
//
// Each is one strip of the arena with a frame per mood: calm (two beats of fidgeting),
// and the home or the away end on its feet (two beats of jumping) after a basket or a
// big play of theirs. Everyone is drawn upright, whichever way the court lies, and inked
// on his own so a row in front keeps its edge against the row behind. Who sits where,
// and what they wear, comes from fixed noise: the same crowd every time. Pure.
import { PixelBuffer, noise2 } from '../../../../art/pixel';
import type { Side } from '../../court';
import { HOOPS } from '../../knobs';
import { APRON_M, MARGIN_M, type HoopsLayout } from '../layout';
import { arenaMap, BENCH_FROM, courtToTexel, STAND_FROM, type ArenaMap } from './arena';
import { HAIRS, KIT_BASE, SKINS, ramp } from './look';
import { outlineFast } from './players';

export type Mood = 'calm' | Side;
export const MOODS: readonly Mood[] = ['calm', 'home', 'away'];
/** Frames per strip: two beats of each mood. */
export const CROWD_FRAMES = MOODS.length * 2;

/** The strip's frame for a mood and a beat. */
export const crowdFrame = (mood: Mood, beat: number): number => MOODS.indexOf(mood) * 2 + (Math.abs(Math.floor(beat)) % 2);

export interface Strip {
  buf: PixelBuffer;
  /** One frame's size; frames sit side by side along x. */
  cellW: number;
  cellH: number;
  /** The frame's top-left in the arena texture, art px. */
  i0: number;
  j0: number;
}

interface Person {
  /** Bottom centre in the strip, art px. */
  x: number;
  y: number;
  side: Side | null;
  skin: number;
  hair: number;
  shirt: number;
  kind: 'fan' | 'sub' | 'coach';
}

const NEUTRAL = [0x8f97a8, 0x3c8d5a, 0x2b2838, 0x6b4fa0, 0xe0dccf] as const;
const HOME_SHIRTS = [KIT_BASE.home.jersey, KIT_BASE.home.trim, KIT_BASE.home.jersey] as const;
const AWAY_SHIRTS = [KIT_BASE.away.jersey, KIT_BASE.away.trim, KIT_BASE.away.jersey] as const;

/** A person's grid: h hair, S skin, T shirt, t shirt shade, P legs, A arm (skin). Bottom row at the person's feet. */
function grid(p: Person, up: boolean, hop: boolean): string[] {
  if (p.kind === 'coach')
    return up
      ? ['A......', 'A.hhh..', 'A.SSS..', '.ATTTT.', '..TTTt.', '..TTTt.', '..PPP..', '..P.P..']
      : ['..hhh..', '..SSS..', '..SSS..', '.TTTTt.', '.TATAt.', '.TTTTt.', '..PPP..', '..P.P..'];
  if (p.kind === 'sub')
    return up ? ['A....A', 'A.hh.A', '.ASSA.', '.TTTT.', '.TTTt.', '.PPPP.', '.P..P.'] : ['..hh..', '.hSSh.', '.SSSS.', 'TTTTTt', 'TTTTTt', 'PPPP..'];
  const body = up ? ['A....A', 'A.hh.A', '.ASSA.', '.TTTT.', 'TTTTTt', 'TTTTTt'] : ['..hh..', '.hSSh.', '.SSSS.', 'TTTTTt', 'TTTTTt', 'tttttt'];
  return hop ? [...body, '......'] : body;
}

function paintPerson(strip: PixelBuffer, scratch: PixelBuffer, p: Person, ox: number, up: boolean, hop: boolean): void {
  const rows = grid(p, up, hop);
  const skin = SKINS[p.skin] ?? SKINS[0]!;
  const hair = HAIRS[p.hair] ?? HAIRS[0]!;
  const shirt = ramp(p.shirt);
  const pal: Record<string, number> = { h: hair[2], S: skin[2], A: skin[2], T: shirt[2], t: shirt[1], P: p.kind === 'coach' ? 0x2b2838 : shirt[1] };
  scratch.data.fill(0);
  const w = rows[0]!.length;
  const bx = Math.round(p.x - w / 2);
  const by = Math.round(p.y - rows.length);
  const sx = 2;
  const sy = 2;
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < w; c++) {
    const col = pal[rows[r]![c]!];
    if (col !== undefined) scratch.set(sx + c, sy + r, col);
  }
  outlineFast(scratch);
  for (let y = 0; y < scratch.h; y++) for (let x = 0; x < scratch.w; x++) {
    const i = (y * scratch.w + x) * 4;
    if (scratch.data[i + 3] === 0) continue;
    const tx = ox + bx + x - sx;
    const ty = by + y - sy;
    if (tx < ox || ty < 0 || ty >= strip.h || tx >= strip.w) continue;
    const o = (ty * strip.w + tx) * 4;
    for (let k = 0; k < 4; k++) strip.data[o + k] = scratch.data[i + k]!;
  }
}

/** A strip of the arena covering court rectangle x ∈ [x0, x1], y ∈ [y0, y1] (metres). */
function region(a: ArenaMap, x0: number, x1: number, y0: number, y1: number): { i0: number; j0: number; w: number; h: number } {
  const p = courtToTexel(a, x0, y0);
  const q = courtToTexel(a, x1, y1);
  const i0 = Math.max(0, Math.floor(Math.min(p.i, q.i)));
  const j0 = Math.max(0, Math.floor(Math.min(p.j, q.j)));
  const i1 = Math.min(a.w, Math.ceil(Math.max(p.i, q.i)));
  const j1 = Math.min(a.h, Math.ceil(Math.max(p.j, q.j)));
  return { i0, j0, w: Math.max(1, i1 - i0), h: Math.max(1, j1 - j0) };
}

function paintStrip(r: { i0: number; j0: number; w: number; h: number }, people: Person[]): Strip {
  const buf = new PixelBuffer(r.w * CROWD_FRAMES, r.h);
  const scratch = new PixelBuffer(12, 14);
  // Back to front (up the screen first), so the nearer person overlaps the one behind.
  const order = [...people].sort((p, q) => p.y - q.y || p.x - q.x);
  for (const mood of MOODS) {
    for (let beat = 0; beat < 2; beat++) {
      const ox = crowdFrame(mood, beat) * r.w;
      order.forEach((p, n) => {
        const cheering = mood !== 'calm' && p.side === mood;
        // Calm: a third of the crowd shifts on the off beat. On their feet: half jump each beat.
        const hop = cheering ? (n + beat) % 2 === 0 : mood === 'calm' && beat === 1 && n % 3 === 0;
        paintPerson(buf, scratch, { ...p, y: p.y - (hop && cheering ? 1 : 0) }, ox, cheering, hop && !cheering);
      });
    }
  }
  return { buf, cellW: r.w, cellH: r.h, i0: r.i0, j0: r.j0 };
}

/** The crowd in the stand beyond the far sideline (y < 0): two rows. */
export function paintStand(l: HoopsLayout): Strip {
  const a = arenaMap(l);
  const c = HOOPS.court;
  const r = region(a, -MARGIN_M, c.length + MARGIN_M + a.far, -APRON_M, -STAND_FROM);
  const people: Person[] = [];
  const spacing = Math.max(0.46, (7 * l.artPx) / l.scale);
  let n = 0;
  for (const [row, depth] of [[0, STAND_FROM + 0.68], [1, STAND_FROM + 0.24]] as const) {
    for (let x = -MARGIN_M + 0.3 + row * spacing * 0.5; x < c.length + MARGIN_M + a.far - 0.2; x += spacing) {
      const k = n++;
      const jitter = (noise2(k, row, 3) - 0.5) * spacing * 0.3;
      const t = courtToTexel(a, x + jitter, -depth);
      const roll = noise2(k, 11, 19);
      // More home fans at the home end; some neutrals everywhere.
      const homeShare = x < c.length / 2 ? 0.62 : 0.4;
      const side: Side | null = roll < 0.16 ? null : roll < 0.16 + 0.84 * homeShare ? 'home' : 'away';
      const shirts = side === 'home' ? HOME_SHIRTS : side === 'away' ? AWAY_SHIRTS : NEUTRAL;
      people.push({
        x: t.i - r.i0,
        y: t.j - r.j0,
        side,
        skin: Math.floor(noise2(k, 23, 29) * SKINS.length),
        hair: Math.floor(noise2(k, 31, 37) * HAIRS.length),
        shirt: shirts[Math.floor(noise2(k, 41, 43) * shirts.length)]!,
        kind: 'fan',
      });
    }
  }
  return paintStrip(r, people);
}

/** The two benches beyond the near sideline (y > width): seated subs, the coach standing at the end. */
export function paintBenches(l: HoopsLayout): Strip {
  const a = arenaMap(l);
  const c = HOOPS.court;
  const r = region(a, -MARGIN_M, c.length + MARGIN_M, c.width + BENCH_FROM - 0.75, c.width + APRON_M);
  const people: Person[] = [];
  const seat = c.width + BENCH_FROM + 0.5;
  const spacing = Math.max(0.7, (8 * l.artPx) / l.scale);
  let n = 0;
  for (const side of ['home', 'away'] as const) {
    const lo = side === 'home' ? 3.3 : c.length - 10.3;
    const hi = side === 'home' ? 10.3 : c.length - 3.3;
    for (let x = lo; x < hi; x += spacing) {
      const k = n++;
      const t = courtToTexel(a, x, seat);
      people.push({ x: t.i - r.i0, y: t.j - r.j0, side, skin: Math.floor(noise2(k, 5, 7) * SKINS.length), hair: Math.floor(noise2(k, 9, 13) * HAIRS.length), shirt: KIT_BASE[side].jersey, kind: 'sub' });
    }
    const cx = side === 'home' ? hi + 0.6 : lo - 0.6;
    const t = courtToTexel(a, cx, seat - 0.1);
    people.push({ x: t.i - r.i0, y: t.j - r.j0, side, skin: Math.floor(noise2(n++, 17, 19) * SKINS.length), hair: 0, shirt: 0x2b3148, kind: 'coach' });
  }
  return paintStrip(r, people);
}
