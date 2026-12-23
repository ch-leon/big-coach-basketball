// src/match/hoops/view/art/players.ts — chibi basketball players, painted in code.
//
// The match players' method (art/match/players.ts): every frame is a small skeleton
// pose — a hand-authored head, singlet and shorts grid, palette-swapped per look and
// kit, with 2px limbs drawn joint to joint — and then one ink outline around the lot.
// Poses face right; a left-facing frame is the same frame mirrored, with its number
// painted backwards first so it reads the right way round. There are two views: `front`
// (a three-quarter view toward the camera: the face and the chest number) and `back`
// (walking away up the screen: the hair and the back number), so a player turns as he
// runs. The jump itself is not in the frame: the scene lifts the sprite off its shadow.
//
// One atlas per player (his look, his side's kit, his number): every animation frame of
// both views, facing both ways, in a grid of FRAME_W × FRAME_H cells. Pure and deterministic, so it is
// tested in node; the scene uploads it once.
import { PixelBuffer } from '../../../../art/pixel';
import { CHALK, HAIRS, INK, SKINS, type HairStyle, type HoopsKit, type HoopsLook, type Ramp } from './look';

export const FRAME_W = 26;
export const FRAME_H = 40;
/** The frame's ground contact: the column the body is centred on and the row under the soles. */
export const ORIGIN_X = 13;
export const ORIGIN_Y = 37;

export type HoopsAnim = 'idle' | 'defend' | 'run' | 'dribble' | 'hold' | 'pass' | 'jumpShot' | 'layup' | 'dunk' | 'rebound' | 'contest' | 'steal' | 'celebrate';
export type View = 'front' | 'back';
export const VIEWS: readonly View[] = ['front', 'back'];

type XY = readonly [number, number];

/**
 * A pose, in art px from the standing body (y up is negative). Hands are relative to
 * their shoulder, feet to where they stand at rest. `b` is the far (left) limb, `f` the
 * near (right, leading) one. `bob` drops everything above the feet; `lean` shifts the
 * torso, head and arms forward.
 */
interface Pose {
  bob: number;
  lean: number;
  bH: XY;
  fH: XY;
  bF: XY;
  fF: XY;
  /** Elbows and the near knee, when bent (relative to shoulder / hip). */
  bE?: XY;
  fE?: XY;
  fK?: XY;
  bK?: XY;
  mouth?: 'open';
}

const pose = (bob: number, lean: number, bH: XY, fH: XY, bF: XY = [0, 0], fF: XY = [0, 0], extra: Partial<Pose> = {}): Pose => ({ bob, lean, bH, fH, bF, fF, ...extra });

// Hands hang a little out from the hips at rest.
const DOWN_B: XY = [-1, 6];
const DOWN_F: XY = [1, 6];

/** Every animation's frames, in order. Loops (idle, run, dribble…) cycle; actions play through. */
export const POSES: Readonly<Record<HoopsAnim, readonly Pose[]>> = {
  idle: [pose(0, 0, DOWN_B, DOWN_F), pose(1, 0, [-1, 5], [1, 5])],
  // Defensive stance: low, wide, hands active.
  defend: [
    pose(2, 0, [-5, 2], [5, 1], [-2, 0], [2, 0], { bE: [-4, 3], fE: [4, 3] }),
    pose(2, 0, [-5, 0], [5, 3], [-2, 0], [2, 0], { bE: [-4, 2], fE: [4, 4] }),
  ],
  // Contact, passing, contact, passing: arms against legs.
  run: [
    pose(1, 1, [2, 5], [-2, 5], [-3, -1], [3, 0], { bE: [1, 3], fE: [-1, 3] }),
    pose(0, 1, [0, 6], [0, 6], [-1, 0], [1, -2], { fK: [2, 3] }),
    pose(1, 1, [-2, 5], [2, 5], [3, 0], [-3, -1], { bE: [-1, 3], fE: [1, 3] }),
    pose(0, 1, [0, 6], [0, 6], [1, -2], [-1, 0], { bK: [2, 3] }),
  ],
  // The near hand rides the ball: top (in the hand), following it down, low push, coming back.
  dribble: [
    pose(1, 1, [4, 2], [3, 6], [-3, -1], [3, 0], { bE: [1, 3] }),
    pose(0, 1, [4, 2], [3, 8], [-1, 0], [1, -2], { bE: [1, 3], fK: [2, 3] }),
    pose(1, 1, [4, 2], [4, 9], [3, 0], [-3, -1], { bE: [1, 3] }),
    pose(0, 1, [4, 2], [3, 7], [1, -2], [-1, 0], { bE: [1, 3], bK: [2, 3] }),
  ],
  // Triple threat: the ball at the chest in both hands.
  hold: [pose(1, 0, [5, 3], [-3, 3], [-1, 0], [1, 0], { bE: [1, 4], fE: [1, 4] }), pose(2, 0, [5, 3], [-3, 3], [-1, 0], [1, 0], { bE: [1, 4], fE: [1, 4] })],
  // Wind (the ball pulled in), release (arms through, a step).
  pass: [pose(2, -1, [5, 4], [-3, 4], [-1, 0], [0, 0], { bE: [1, 5], fE: [0, 5] }), pose(0, 2, [9, 2], [5, 1], [-2, 0], [3, 0])],
  // Gather (ball over the head, knees bent, the face still seen), release at the top, follow-through.
  jumpShot: [
    pose(3, 0, [6, -12], [-2, -12], [-1, 0], [1, 0], { bE: [-1, -6], fE: [2, -6] }),
    pose(0, 0, [5, -10], [-2, -13], [0, 0], [1, 0], { bE: [1, -5], fE: [1, -6] }),
    pose(0, 0, [3, -8], [1, -12], [-1, -2], [0, -1], { fE: [0, -7] }),
  ],
  // The gather step, the leap off one leg (near knee up, ball high), the finish.
  layup: [
    pose(2, 1, [6, 2], [-2, 2], [-2, 0], [3, 0], { bE: [2, 4], fE: [0, 4] }),
    pose(0, 1, [-3, 2], [1, -13], [-2, 0], [1, -5], { fK: [3, 1], bE: [-3, 0] }),
    pose(0, 2, [2, -10], [3, -12], [-3, -1], [0, -3], { fK: [2, 2] }),
  ],
  // Cocked behind the head, then through the rim.
  dunk: [
    pose(0, 0, [5, -12], [-4, -13], [-1, -3], [1, -4], { bK: [1, 2], fK: [2, 2], bE: [-3, -6], fE: [3, -6] }),
    pose(0, 3, [10, -6], [5, -6], [-3, -2], [-1, -1]),
  ],
  // Both arms straight up off the floor; then the ball secured over the head.
  rebound: [
    pose(0, 0, [2, -13], [-2, -13], [-1, -2], [1, -3], { bK: [0, 2], fK: [1, 2] }),
    pose(1, 0, [6, -11], [-3, -11], [-2, 0], [2, 0], { bE: [-3, -6], fE: [3, -6] }),
  ],
  // A hand up at the shooter; then both.
  contest: [pose(0, 0, [-2, 3], [-1, -13], [0, 0], [1, 0], { bE: [-3, 1] }), pose(0, 0, [2, -13], [-2, -13], [0, -1], [0, -1])],
  // The lunge low at the ball, the swipe through it.
  steal: [pose(3, 3, [-3, 4], [4, 6], [-3, 0], [4, 0], { fE: [3, 2] }), pose(2, 2, [-2, 5], [5, 1], [-2, 0], [3, 0])],
  // Arms up in a V with a hop; a fist pump.
  celebrate: [
    pose(0, 0, [-3, -12], [3, -12], [0, -1], [0, -1], { mouth: 'open', bE: [-3, -6], fE: [3, -6] }),
    pose(1, 0, [4, 3], [0, -13], [-1, 0], [1, 0], { mouth: 'open', bE: [0, 4], fE: [2, -6] }),
  ],
};

export const ANIM_ORDER: readonly HoopsAnim[] = ['idle', 'defend', 'run', 'dribble', 'hold', 'pass', 'jumpShot', 'layup', 'dunk', 'rebound', 'contest', 'steal', 'celebrate'];

/** Frames in each animation. */
export const ANIM_FRAMES: Readonly<Record<HoopsAnim, number>> = Object.fromEntries(ANIM_ORDER.map((a) => [a, POSES[a].length])) as Record<HoopsAnim, number>;

const ANIM_START: Readonly<Record<HoopsAnim, number>> = (() => {
  const out = {} as Record<HoopsAnim, number>;
  let n = 0;
  for (const a of ANIM_ORDER) {
    out[a] = n;
    n += POSES[a].length;
  }
  return out;
})();

/** Frames in one view; the atlas holds every view. */
export const FRAMES_PER_VIEW = ANIM_ORDER.reduce((n, a) => n + POSES[a].length, 0);
export const ATLAS_COLS = 8;
/** Two views, each facing right and left. */
export const ATLAS_FRAMES = FRAMES_PER_VIEW * VIEWS.length * 2;
export const ATLAS_ROWS = Math.ceil(ATLAS_FRAMES / ATLAS_COLS);

/** The atlas cell of an animation frame in a view, facing left or right (the frame wraps, so a loop's index may run on). */
export function frameIndex(anim: HoopsAnim, frame: number, view: View, left = false): number {
  const n = POSES[anim].length;
  const f = ((Math.floor(frame) % n) + n) % n;
  return ((view === 'back' ? 1 : 0) + (left ? 2 : 0)) * FRAMES_PER_VIEW + ANIM_START[anim] + f;
}

/** A cell's rectangle in the atlas. */
export function cellOf(index: number): { x: number; y: number; w: number; h: number } {
  return { x: (index % ATLAS_COLS) * FRAME_W, y: Math.floor(index / ATLAS_COLS) * FRAME_H, w: FRAME_W, h: FRAME_H };
}

// ── Grids ────────────────────────────────────────────────────────────────────
// Skull, 10 × 9. S skin, s shade, l light, d deep, E eye, M mouth.
const SKULL_FRONT = ['..SSSSSS..', '.SSSSSSSS.', 'SSSSSSSSSS', 'SlSSSSSSSs', 'SlSSESSESs', 'sSlSESSESs', 'sSSSSSSSSs', '.sSSSMMSs.', '..ssssss..'];
const SKULL_BACK = ['..SSSSSS..', '.SSSSSSSS.', 'SSSSSSSSSS', 'SSSSSSSSSs', 'SSSSSSSSSs', 'sSSSSSSSSs', 'sSSSSSSSSs', '.sSSSSSSs.', '..ssssss..'];

/** Hair over the skull: rows from `dy` (above the skull's top when negative), columns from `dx`. H base, h shade, L light, l skin light. */
interface HairGrid {
  dx: number;
  dy: number;
  rows: readonly string[];
  /** Rows of the skull the back view covers in hair (the nape below stays skin). */
  backTo: number;
}

const HAIR: Readonly<Record<HairStyle, HairGrid>> = {
  buzz: { dx: 0, dy: 0, rows: ['..hHhHhh..', '.hHhHhHhh.', 'h.h....h.h'], backTo: 5 },
  short: { dx: 0, dy: 0, rows: ['..hHHHHh..', '.hHLLHHHHh', 'hHLHHHHHHh', 'hH.HH.HHHh', 'h........h'], backTo: 6 },
  afro: {
    dx: -2,
    dy: -3,
    rows: ['....hHHHHh....', '..hHHLLHHHHh..', '.hHHLHHHHHHHh.', 'hHHLHHHHHHHHHh', 'hHHHHHHHHHHHHh', 'hHHHhHHHHhHHHh', 'hHh........hHh', '.hh........hh.'],
    backTo: 7,
  },
  flattop: { dx: 0, dy: -3, rows: ['.hHHHHHHh.', '.hHLLHHHh.', '.hHHHHHHh.', '.hHHHHHHh.', 'hHHHHHHHHh', 'hH......Hh'], backTo: 5 },
  bun: { dx: 0, dy: -3, rows: ['...hHHh...', '...hLHh...', '..hhhhhh..', '..hHHHHh..', '.hHLLHHHh.', 'hHLHHHHHHh', 'h........h'], backTo: 6 },
  bald: { dx: 0, dy: 0, rows: ['..........', '..ll......', '.l........'], backTo: -1 },
  twists: { dx: 0, dy: -2, rows: ['.H.H.H.H..', 'hHhHhHhHh.', 'hHHHHHHHHh', 'hHLHhHHhHh', 'hHHhHHhHHh', 'hH.....hHh', 'h........h'], backTo: 7 },
};

// Singlet, 10 × 8 (the last row is under the waistband). K skin, k skin shade, T trim, J jersey, j shade, l light.
const TORSO_FRONT = ['.KTkkkkTK.', 'KTlJJJJjTK', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.jjjjjjjj.'];
const TORSO_BACK = ['.KTJJJJTK.', 'KTlJJJJjTK', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.lJJJJJJj.', '.jjjjjjjj.'];
// Shorts, 10 × 5: a trim waistband and side stripes. P shorts, p shade, l light.
const SHORTS = ['.TTTTTTTT.', 'TlPPPPPPpT', 'TlPPPPPPpT', 'TlPPPpPPpT', 'TPPp..pPPT'];

/** 3 × 5 digits. */
const DIGITS: readonly (readonly string[])[] = [
  ['###', '#.#', '#.#', '#.#', '###'],
  ['.#.', '##.', '.#.', '.#.', '###'],
  ['###', '..#', '###', '#..', '###'],
  ['###', '..#', '.##', '..#', '###'],
  ['#.#', '#.#', '###', '..#', '..#'],
  ['###', '#..', '###', '..#', '###'],
  ['###', '#..', '###', '#.#', '###'],
  ['###', '..#', '.#.', '.#.', '.#.'],
  ['###', '#.#', '###', '#.#', '###'],
  ['###', '#.#', '###', '..#', '###'],
];

/** Paint a grid with its top-left at (x, y); `skip` lists characters left as they are. */
function grid(b: PixelBuffer, rows: readonly string[], x: number, y: number, pal: Readonly<Record<string, number>>): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const col = pal[row[c]!];
      if (col !== undefined) b.set(x + c, y + r, col);
    }
  }
}

/** A number in the 3 × 5 font, centred on column `cx`, top row `y`; `backwards` paints it mirrored. */
export function paintNumber(b: PixelBuffer, num: number, cx: number, y: number, colour: number, backwards = false): void {
  const text = String(Math.max(0, Math.floor(num)) % 100);
  const w = text.length * 4 - 1;
  const x0 = Math.round(cx - w / 2);
  for (let i = 0; i < text.length; i++) {
    const g = DIGITS[text.charCodeAt(i) - 48]!;
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 3; c++) {
        if (g[r]![c] !== '#') continue;
        const x = x0 + i * 4 + c;
        b.set(backwards ? x0 + w - 1 - (x - x0) : x, y + r, colour);
      }
  }
}

/** Mirror a frame about its ground contact (column ORIGIN_X sits on the centre line). */
export function mirror(b: PixelBuffer): void {
  const { w, h, data } = b;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w >> 1; x++) {
      const a = (y * w + x) * 4;
      const z = (y * w + (w - 1 - x)) * 4;
      for (let k = 0; k < 4; k++) {
        const t = data[a + k]!;
        data[a + k] = data[z + k]!;
        data[z + k] = t;
      }
    }
  }
}

/** A 2px limb from a to b (through `via` when bent). */
function limb(b: PixelBuffer, a: XY, to: XY, colour: number, via?: XY): void {
  const seg = (p: XY, q: XY): void => {
    const steep = Math.abs(q[1] - p[1]) >= Math.abs(q[0] - p[0]);
    b.line(p[0], p[1], q[0], q[1], colour);
    b.line(p[0] + (steep ? 1 : 0), p[1] + (steep ? 0 : 1), q[0] + (steep ? 1 : 0), q[1] + (steep ? 0 : 1), colour);
  };
  if (via) {
    seg(a, via);
    seg(via, to);
  } else seg(a, to);
}

/** The 1px ink edge around every opaque pixel, read from the alpha channel directly (no per-pixel objects). */
export function outlineFast(b: PixelBuffer, colour: number = INK): void {
  const { w, h, data } = b;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = data[i * 4 + 3]! > 0 ? 1 : 0;
  const r = (colour >> 16) & 0xff;
  const g = (colour >> 8) & 0xff;
  const bl = colour & 0xff;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w])) {
        data[i * 4] = r;
        data[i * 4 + 1] = g;
        data[i * 4 + 2] = bl;
        data[i * 4 + 3] = 255;
      }
    }
  }
}

export interface PlayerArt {
  look: HoopsLook;
  kit: HoopsKit;
  num: number;
}

/** Paint one frame into `b` (cleared first) with the ground contact at (ORIGIN_X, ORIGIN_Y). */
export function paintFrame(b: PixelBuffer, art: PlayerArt, anim: HoopsAnim, frame: number, view: View, left = false): void {
  b.data.fill(0);
  const p = POSES[anim][((frame % POSES[anim].length) + POSES[anim].length) % POSES[anim].length]!;
  const { look, kit, num } = art;
  const skin: Ramp = SKINS[look.skin] ?? SKINS[0]!;
  const hair: Ramp = HAIRS[look.hair] ?? HAIRS[0]!;
  const t = look.tall;
  const ox = ORIGIN_X;
  const oy = ORIGIN_Y;
  const back = view === 'back';
  // Landmarks, absolute in the frame.
  const hipY = oy - 8 - t + p.bob;
  const upY = -t + p.bob; // everything above the hips moves with this
  const lean = p.lean;
  const shorts = { x: ox - 5 + Math.round(lean / 2), y: oy - 12 + upY };
  const torso = { x: ox - 5 + lean, y: oy - 19 + upY };
  const head = { x: ox - 5 + lean, y: oy - 28 + upY };
  const shoulderB: XY = [ox - 6 + lean, oy - 18 + upY];
  const shoulderF: XY = [ox + 4 + lean, oy - 18 + upY];
  const hipB: XY = [ox - 3 + Math.round(lean / 2), hipY];
  const hipF: XY = [ox + 1 + Math.round(lean / 2), hipY];
  const restB: XY = [ox - 3, oy - 3];
  const restF: XY = [ox + 1, oy - 3];
  const add = (a: XY, d: XY): XY => [a[0] + d[0], a[1] + d[1]];

  // Legs: skin to the knee, then the sock (with a trim hoop) down to the ankle; the sneaker under it.
  const shoe = kit.shoes[look.shoe] ?? kit.shoes[0]!;
  const leg = (hip: XY, ankle: XY, knee: XY | undefined, shadeIt: boolean): void => {
    const k = knee ? add(hip, knee) : undefined;
    limb(b, hip, ankle, shadeIt ? skin[1] : skin[2], k);
    // The sock: the last three rows above the ankle, along the shin.
    const from = k ?? hip;
    const len = Math.max(1, Math.hypot(ankle[0] - from[0], ankle[1] - from[1]));
    const s = Math.min(1, 2.5 / len);
    const sockTop: XY = [Math.round(ankle[0] + (from[0] - ankle[0]) * s), Math.round(ankle[1] + (from[1] - ankle[1]) * s)];
    limb(b, sockTop, ankle, shadeIt ? kit.sock[1] : kit.sock[2]);
    b.set(sockTop[0], sockTop[1], kit.trim[2]);
    b.set(sockTop[0] + 1, sockTop[1], kit.trim[2]);
    // Sneaker: upper, then a sole that runs a pixel past the toe.
    for (let x = -1; x <= 2; x++) b.set(ankle[0] + x, ankle[1] + 1, shadeIt ? mixRamp(shoe, 0.8) : shoe);
    for (let x = -1; x <= 3; x++) b.set(ankle[0] + x, ankle[1] + 2, shoe === 0xf2f0f6 ? 0xc9c4d6 : 0xf2f0f6);
  };
  leg(hipB, add(restB, p.bF), p.bK, true);
  leg(hipF, add(restF, p.fF), p.fK, false);

  // Arms are painted apart and inked on their own, so an arm across the face or the chest keeps its edge.
  const arms = armScratch();
  const arm = (shoulder: XY, hand: XY, elbow: XY | undefined, shadeIt: boolean): void => {
    arms.data.fill(0);
    const h = add(shoulder, hand);
    limb(arms, shoulder, h, shadeIt ? skin[1] : skin[2], elbow ? add(shoulder, elbow) : undefined);
    // A hand a shade lighter, two px square.
    arms.fillRect(h[0], h[1], 2, 2, shadeIt ? skin[2] : skin[3]);
    outlineFast(arms);
    // The shoulder end has no edge: it grows out of the body.
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 2; x++) clearInk(arms, shoulder[0] + x, shoulder[1] + y);
    over(b, arms);
  };
  const jerseyPal = { K: skin[2], k: skin[1], T: kit.trim[2], J: kit.jersey[2], j: kit.jersey[1], l: kit.jersey[3] };
  // Back view: arms reaching forward go behind the body, so they come first.
  if (back) {
    arm(shoulderB, p.bH, p.bE, true);
    arm(shoulderF, p.fH, p.fE, true);
  }
  grid(b, back ? TORSO_BACK : TORSO_FRONT, torso.x, torso.y, jerseyPal);
  paintNumber(b, num, torso.x + 5, torso.y + 2, kit.number, left);
  grid(b, SHORTS, shorts.x, shorts.y, { T: kit.trim[2], P: kit.shorts[2], p: kit.shorts[1], l: kit.shorts[3] });
  paintHead(b, head.x, head.y, look, skin, hair, kit, back, p.mouth === 'open');
  if (!back) {
    arm(shoulderB, p.bH, p.bE, true);
    arm(shoulderF, p.fH, p.fE, false);
  }
  outlineFast(b);
  if (left) mirror(b);
}

let armBuf: PixelBuffer | null = null;
const armScratch = (): PixelBuffer => (armBuf ??= new PixelBuffer(FRAME_W, FRAME_H));

/** Drop an ink pixel (leave a painted one). */
function clearInk(b: PixelBuffer, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= b.w || y >= b.h) return;
  const i = (y * b.w + x) * 4;
  if (b.data[i] === ((INK >> 16) & 0xff) && b.data[i + 1] === ((INK >> 8) & 0xff) && b.data[i + 2] === (INK & 0xff)) b.data[i + 3] = 0;
}

/** Copy every opaque pixel of `src` over `dst` (same size). */
function over(dst: PixelBuffer, src: PixelBuffer): void {
  const d = dst.data;
  const s = src.data;
  for (let i = 0; i < s.length; i += 4) {
    if (s[i + 3]! === 0) continue;
    d[i] = s[i]!;
    d[i + 1] = s[i + 1]!;
    d[i + 2] = s[i + 2]!;
    d[i + 3] = 255;
  }
}

const mixRamp = (c: number, f: number): number => {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((c >> 16) & 0xff) << 16) | (ch((c >> 8) & 0xff) << 8) | ch(c & 0xff);
};

function paintHead(b: PixelBuffer, x: number, y: number, look: HoopsLook, skin: Ramp, hair: Ramp, kit: HoopsKit, back: boolean, open: boolean): void {
  grid(b, back ? SKULL_BACK : SKULL_FRONT, x, y, { S: skin[2], s: skin[1], l: skin[3], d: skin[0], E: INK, M: skin[0] });
  if (!back && open) {
    b.fillRect(x + 5, y + 7, 2, 2, 0x5d1f35);
    b.set(x + 5, y + 7, 0xffffff);
  }
  const h = HAIR[look.style];
  const pal = { H: hair[2], h: hair[1], L: hair[3], l: skin[4] };
  grid(b, h.rows, x + h.dx, y + h.dy, pal);
  if (back && h.backTo >= 0) {
    // The back of the head is hair down to `backTo`, over every skull pixel, with a darker edge.
    for (let r = 0; r <= h.backTo; r++) {
      const row = SKULL_BACK[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '.') continue;
        const edge = c === 0 || c === row.length - 1 || row[c - 1] === '.' || row[c + 1] === '.';
        b.set(x + c, y + r, edge || r === h.backTo ? hair[1] : (r + c) % 5 === 0 ? hair[3] : hair[2]);
      }
    }
    // Hair past the skull (an afro, a bun) stays as the grid painted it.
    for (let r = 0; r < h.rows.length; r++) {
      const sr = r + h.dy;
      if (sr >= 0 && sr <= h.backTo) continue;
      const row = h.rows[r]!;
      for (let c = 0; c < row.length; c++) {
        const col = pal[row[c] as keyof typeof pal];
        if (col !== undefined) b.set(x + h.dx + c, y + h.dy + r, col);
      }
    }
  }
  if (look.band && look.style !== 'afro' && look.style !== 'bun') {
    for (let c = 0; c < 10; c++) b.set(x + c, y + 2, c === 0 || c === 9 ? kit.trim[1] : kit.trim[2]);
  }
}

/** Every frame of both views, facing both ways, for one player, in one buffer (frameIndex/cellOf say where). */
export function paintAtlas(art: PlayerArt): PixelBuffer {
  const atlas = new PixelBuffer(ATLAS_COLS * FRAME_W, ATLAS_ROWS * FRAME_H);
  const scratch = new PixelBuffer(FRAME_W, FRAME_H);
  for (let i = 0; i < ATLAS_FRAMES; i++) {
    const left = i >= 2 * FRAMES_PER_VIEW;
    const view: View = Math.floor(i / FRAMES_PER_VIEW) % 2 === 1 ? 'back' : 'front';
    const { anim, frame } = animAt(i % FRAMES_PER_VIEW);
    paintFrame(scratch, art, anim, frame, view, left);
    const cell = cellOf(i);
    for (let y = 0; y < FRAME_H; y++) {
      const from = y * FRAME_W * 4;
      atlas.data.set(scratch.data.subarray(from, from + FRAME_W * 4), ((cell.y + y) * atlas.w + cell.x) * 4);
    }
  }
  return atlas;
}

/** The animation and frame at a position within one view. */
function animAt(k: number): { anim: HoopsAnim; frame: number } {
  for (const anim of ANIM_ORDER) {
    if (k < POSES[anim].length) return { anim, frame: k };
    k -= POSES[anim].length;
  }
  return { anim: 'idle', frame: 0 };
}

/** Where the dribbling hand is in a dribble frame, art px from the ground contact (y up negative). */
export function dribbleHand(frame: number, tall: number): { x: number; y: number } {
  const p = POSES.dribble[((frame % 4) + 4) % 4]!;
  return { x: 4 + p.lean + p.fH[0] + 1, y: -18 - tall + p.bob + p.fH[1] + 1 };
}

/** The chest, where a held ball sits, art px from the ground contact. */
export function chestOf(tall: number, bob = 1): { x: number; y: number } {
  return { x: 2, y: -15 - tall + bob };
}

export { CHALK };
