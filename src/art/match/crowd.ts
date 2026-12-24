// src/art/match/crowd.ts — the spectators in the stands (#641, #1617).
//
// Each spectator is a waist-up supporter in the players' own style (fans.ts), drawn at
// FAN_PX texels to a world pixel: a 16×26 world-pixel figure with the waist on the
// bottom row (the row in front hides the rest). A fixture seats CAST: each shirt (both
// teams' jersey and trim plus four neutrals) on its own few faces, seen from the front
// (the stands facing the camera) or from behind (the near terraces), one atlas a view.
// Frames: seated, both arms up, one arm up, hands on head (the groan), looking up (a
// bomb in the air) and clapping; a pose is a frame plus a lift, so a jump or standing up
// costs no frame. A few oversized flags in the home colours, furled or waving, are in
// the front atlas (the hill holds them).
//
// Pure + deterministic: shirt, face and phase come from the seat's stable hash, and
// crowdPose() is a pure function of (seat, tick, mood).
import { mix, noise2, shade } from '../pixel';
import { PixelBuffer } from '../../labs/art/chibi/ink';
import { FAN_H, FAN_PX, FAN_W, FANS, drawFan, type Heads } from './fans';
import { OUTLINE, type Kit } from './kit';

export type CrowdBay = 'home' | 'away' | 'mixed';

export interface CrowdSeat {
  gx: number;
  gy: number;
  z: number;
  layer: 'back' | 'front';
  /** 'front' = facing the camera (we see faces), 'back' = we see their backs. */
  view: 'front' | 'back';
  bay: CrowdBay;
  /** Stable per-seat hash in [0,1) for colour/animation phase. */
  r: number;
  /** Where the seat is on the way round the stands facing the camera (the hill, then the grandstand), 0..1: a Mexican wave's path. Absent on the near terraces. */
  along?: number;
  /** This fan holds one of the home end's big flags. */
  flag?: true;
}

/** A spectator in world pixels. */
export const CROWD_FW = FAN_W / FAN_PX;
export const CROWD_FH = FAN_H / FAN_PX;
/** Waist row inside a frame: the sprite stands on its seat at this row. */
export const CROWD_BASE = 25;

export type CrowdView = 'front' | 'back';
export const CROWD_VIEWS: readonly CrowdView[] = ['front', 'back'];

/** Frames per look: seated, arms up, one arm up, hands on head, looking up, clapping. */
export type CrowdFrame = 0 | 1 | 2 | 3 | 4 | 5;
export const CROWD_FRAMES: readonly CrowdFrame[] = [0, 1, 2, 3, 4, 5];

/**
 * What a spectator does on a tick: 0 seated, 1 seated shuffle, 2 arms up, 3 arms-up
 * jump, 4 one-arm wave, 5 groan (hands on head, slumped), 6 heads up, 7 standing
 * clap, 8 standing.
 */
export type CrowdPose = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
/** The frame each pose shows. */
export const POSE_FRAME: Record<CrowdPose, CrowdFrame> = { 0: 0, 1: 0, 2: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 0 };
/** Pixels a pose lifts the whole figure off its seat (negative: slumped into it). */
export const POSE_LIFT: Record<CrowdPose, number> = { 0: 0, 1: 1, 2: 3, 3: 6, 4: 3, 5: -1, 6: 0, 7: 4, 8: 4 };

/** How far a pose lifts a fan off his seat, in the atlas's texels (FAN_PX to a world pixel). */
export const poseLift = (pose: CrowdPose): number => POSE_LIFT[pose] * FAN_PX;

const NEUTRALS = [0xf2f0ea, 0x8c8a96, 0x3d5d9c, 0x2c2a33] as const;

/** Shirt palette for a fixture: [homeJ, homeT, awayJ, awayT, ...neutrals]. */
export function crowdShirts(home: Kit, away: Kit): number[] {
  return [home.jersey, home.trim, away.jersey, away.trim, ...NEUTRALS];
}

/** Which team a shirt index supports (neutrals cheer for nobody in particular). */
export function shirtSide(shirt: number): 'home' | 'away' | null {
  if (shirt <= 1) return 'home';
  if (shirt <= 3) return 'away';
  return null;
}

/**
 * Who sits in the stands: for each shirt, the faces (fans.ts) that wear it. The two
 * jerseys fill most seats, so they get the most faces; the whole cast is 26, which keeps
 * a view's atlas near one 512² upload.
 */
const FACES: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 8], // home jersey
  [7, 9, 10, 11], // home trim
  [0, 2, 3, 7, 9, 10], // away jersey
  [1, 4, 8], // away trim
  [6, 7], // white
  [9], // grey
  [4], // denim
  [3], // black
];
export const CAST: readonly { shirt: number; who: number }[] = FACES.flatMap((faces, shirt) => faces.map((who) => ({ shirt, who })));

/** Shirts are toned down so a bay of them does not compete with the jerseys on the field. */
const FABRIC = 0x686273;

/** The colour of a shirt's trim, scarf and hat: the other colour of its side, a navy for neutrals. */
function gearFor(shirts: readonly number[], si: number): number {
  if (si < 4) return shirts[si ^ 1]!;
  return 0x23263a;
}

/**
 * One spectator frame, FAN_W × FAN_H texels: `shirt` is his shirt, `who` his face,
 * `gear` the colour of his trim, scarf and hat.
 */
export function drawSpectator(shirt: number, who: number, view: CrowdView, frame: CrowdFrame, gear = 0x2c2a33, heads?: Heads): PixelBuffer {
  return drawFan(mix(shirt, FABRIC, 0.19), who % FANS.length, view, frame, mix(gear, FABRIC, 0.2), heads);
}

// ── Flags ───────────────────────────────────────────────────────────────────

/** A home flag frame, in world pixels: furled on its pole (0) or flying in one of three waves (1–3). */
export const FLAG_W = 38;
export const FLAG_H = 50;
/** The pole's foot (where the fan's hand holds it) inside a flag frame. */
const FLAG_HAND_X = 3;
const FLAG_HAND_Y = 48;

/** Where the top left of a fan's frame goes, in texels, for a seat at world (x, y): his waist on the seat. */
export function fanSpot(seat: { x: number; y: number }): { x: number; y: number } {
  return { x: Math.round(seat.x - CROWD_FW / 2) * FAN_PX, y: Math.round(seat.y - CROWD_BASE) * FAN_PX };
}

/** Where the flag of a fan at `spot` goes, in texels: its pole in his hand. */
export function flagSpot(spot: { x: number; y: number }): { x: number; y: number } {
  return { x: spot.x + (CROWD_FW - 4 - FLAG_HAND_X) * FAN_PX, y: spot.y + (CROWD_BASE - 10 - FLAG_HAND_Y) * FAN_PX };
}
/** The cloth flying: twice a fan's width. */
const CLOTH_W = 32;
const CLOTH_H = 19;
export const FLAG_FRAMES = [0, 1, 2, 3] as const;

/** A flag, drawn as finely as the fans. */
export function drawFlag(jersey: number, trim: number, frame: number): PixelBuffer {
  const k = FAN_PX;
  const b = new PixelBuffer(FLAG_W * k, FLAG_H * k);
  const pole = 0x8d929c;
  const px = FLAG_HAND_X * k;
  b.fillRect(px, k, k, FLAG_HAND_Y * k, pole);
  b.fillRect(px, 0, k, k, 0xf2f0ea);
  if (frame === 0) {
    // Furled: the cloth hangs down the pole, tapering.
    for (let y = 2 * k; y < 22 * k; y++) {
      const w = Math.round((3.4 - y / (9 * k)) * k);
      for (let x = 0; x < w; x++) {
        const c = Math.floor((y + x) / k) % 5 < 3 ? jersey : trim;
        b.set(px + k + x, y, x < k ? c : shade(c, 0.76));
      }
    }
  } else {
    // Flying: a big cloth, jersey with a trim band, rippling along its length.
    const phase = (frame - 1) * ((2 * Math.PI) / 3);
    for (let x = 0; x < CLOTH_W * k; x++) {
      const along = x / k;
      const dy = Math.round(Math.sin(along / 4.5 - phase) * 2.2 * k * (along / CLOTH_W + 0.15));
      const light = Math.cos(along / 4.5 - phase);
      for (let y = 0; y < CLOTH_H * k; y++) {
        const band = y >= 7 * k && y < 12 * k;
        const c = band ? trim : jersey;
        b.set(px + k + x, 2 * k + y + dy, light > 0.35 ? mix(c, 0xffffff, 0.18) : light < -0.6 || y >= (CLOTH_H - 2) * k ? shade(c, 0.82) : c);
      }
    }
  }
  b.outline(OUTLINE);
  return b;
}

/** A cast member's frame, in the atlas of the view he is seen from. */
export function crowdFrameName(member: number, frame: CrowdFrame): string {
  return `c${member}-${frame}`;
}
export function flagFrameName(frame: number): string {
  return `flag-${frame}`;
}

export interface CrowdAtlasFrame {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Frames to a row of an atlas: 512 texels. */
const ATLAS_COLS = 16;

/**
 * One view of the whole cast, a frame after another, then (facing the camera) a row of
 * the home flag's frames. 512×520 texels, 512×620 with the flags. The stands facing the
 * camera and the near terraces are separate layers, so each needs only its own atlas and
 * each uploads in its own slice.
 */
export function buildCrowdAtlas(shirts: readonly number[], view: CrowdView): { buf: PixelBuffer; frames: CrowdAtlasFrame[] } {
  const rows = Math.ceil((CAST.length * CROWD_FRAMES.length) / ATLAS_COLS);
  const flags = view === 'front';
  const buf = new PixelBuffer(ATLAS_COLS * FAN_W, rows * FAN_H + (flags ? FLAG_H * FAN_PX : 0));
  const frames: CrowdAtlasFrame[] = [];
  const heads: Heads = new Map();
  CAST.forEach(({ shirt, who }, member) => {
    for (const frame of CROWD_FRAMES) {
      const i = frames.length;
      const x = (i % ATLAS_COLS) * FAN_W;
      const y = Math.floor(i / ATLAS_COLS) * FAN_H;
      buf.blit(drawSpectator(shirts[shirt]!, who, view, frame, gearFor(shirts, shirt), heads), x, y);
      frames.push({ name: crowdFrameName(member, frame), x, y, w: FAN_W, h: FAN_H });
    }
  });
  if (flags) {
    const w = FLAG_W * FAN_PX;
    for (const f of FLAG_FRAMES) {
      buf.blit(drawFlag(shirts[0] ?? 0xffffff, shirts[1] ?? 0x000000, f), f * w, rows * FAN_H);
      frames.push({ name: flagFrameName(f), x: f * w, y: rows * FAN_H, w, h: FLAG_H * FAN_PX });
    }
  }
  return { buf, frames };
}

/** Deterministic shirt index for a seat, weighted by its bay. */
export function shirtForSeat(seat: Pick<CrowdSeat, 'r' | 'bay'>): number {
  const weights: Record<CrowdBay, readonly number[]> = {
    // homeJ, homeT, awayJ, awayT, white, grey, denim, black
    home: [0.56, 0.2, 0.04, 0.02, 0.06, 0.04, 0.05, 0.03],
    away: [0.08, 0.03, 0.5, 0.2, 0.06, 0.04, 0.05, 0.04],
    mixed: [0.34, 0.12, 0.22, 0.08, 0.07, 0.06, 0.06, 0.05],
  };
  const w = weights[seat.bay];
  let acc = 0;
  for (let i = 0; i < w.length; i++) {
    acc += w[i]!;
    if (seat.r < acc) return i;
  }
  return 0;
}

/** Deterministic cast member for a seat: its shirt, on one of the faces that wear it. */
export function memberForSeat(seat: Pick<CrowdSeat, 'r' | 'bay'>): number {
  const shirt = shirtForSeat(seat);
  const faces = FACES[shirt]!.length;
  const first = CAST.findIndex((m) => m.shirt === shirt);
  return first + Math.floor(noise2(Math.floor(seat.r * 1e6), 5, 17) * faces);
}

/** Whether a seat's spectator is drawn mirrored (twice the faces for no frames). */
export function flipForSeat(seat: Pick<CrowdSeat, 'r'>): boolean {
  return noise2(Math.floor(seat.r * 1e6), 9, 23) < 0.5;
}

/**
 * The crowd's mood, 0 calm … 1 full: each side's excitement (a score, a break), each
 * side's dismay (a try against them, a missed kick at goal), heads up for a ball high
 * in the air, the whole ground on its feet (kick-off, full time), and a Mexican wave's
 * front, 0 → 1 round the stands (absent when there is none).
 */
export interface CrowdMood {
  home: number;
  away: number;
  groan?: { home: number; away: number };
  up?: number;
  rise?: number;
  wave?: number;
}

/**
 * Share of a side's fans on their feet at excitement `hype` (0..1). Front-loaded
 * so even a big hit (hype ≈ 0.3) visibly stands half the bay; a try stands all.
 */
export function cheerShare(hype: number): number {
  return hype <= 0 ? 0 : Math.min(1, 0.15 + hype * 1.15);
}

/** Idle share of fans shifting in their seat (bob) on any tick. */
export const IDLE_BOB = 0.1;
/** Idle share of fans giving a one-arm wave on any tick. */
export const IDLE_WAVE = 0.012;
/** Half-width of a Mexican wave's band, as a share of the way round. */
export const WAVE_BAND = 0.045;

/**
 * Pose for one spectator on animation tick `tick`. `along` is where his seat is on the
 * way round the stands (0..1), for a Mexican wave. In order: the wave passing him;
 * cheering when his side is hyped (jump → arms up → wave, phase-staggered so the stand
 * ripples); hands on head when his side has just been hurt; heads up while the ball is
 * high; on his feet clapping when the ground rises; else the idle shuffle and the odd
 * wave. WHO reacts is mostly stable per seat (a little jitter over several ticks), so a bay fills
 * as the mood rises and empties as it decays rather than flickering at random.
 */
export function crowdPose(seatR: number, side: 'home' | 'away' | null, tick: number, mood: CrowdMood, along = 0): CrowdPose {
  const id = Math.floor(seatR * 1e6);
  if (mood.wave !== undefined) {
    const d = Math.abs(along - mood.wave);
    if (d < WAVE_BAND) return 3;
    if (d < WAVE_BAND * 2) return 8;
  }
  const hype = side === 'home' ? mood.home : side === 'away' ? mood.away : Math.max(mood.home, mood.away) * 0.4;
  const roll = noise2(id, 3, 3) * 0.9 + noise2(id, Math.floor((tick + id % 5) / 4), 3) * 0.1;
  if (hype > 0 && roll < cheerShare(hype)) {
    // Each fan holds a gesture for a beat, with different gaps between hops.
    const period = 5 + Math.floor(noise2(id, 4, 3) * 4);
    const beat = (tick + Math.floor(noise2(id, 7, 3) * period)) % period;
    if (hype >= 0.5 && beat === 0) return 3;
    if (beat <= 2) return 2;
    return 4;
  }
  const g = mood.groan;
  const groan = !g ? 0 : side === 'home' ? g.home : side === 'away' ? g.away : Math.max(g.home, g.away) * 0.3;
  if (groan > 0 && noise2(id, 5, 7) < Math.min(1, groan * 1.1)) return 5;
  if ((mood.up ?? 0) > 0 && noise2(id, 6, 7) < (mood.up ?? 0) * 0.9) return 6;
  if ((mood.rise ?? 0) > 0 && noise2(id, 8, 7) < (mood.rise ?? 0)) {
    const period = 3 + Math.floor(noise2(id, 8, 11) * 3);
    return (tick + id % 11) % period === 0 ? 7 : 8;
  }
  const idle = noise2(id, (tick + id % 7) >> 1, 11);
  if (idle < IDLE_WAVE) return 4;
  return idle < IDLE_WAVE + IDLE_BOB ? 1 : 0;
}
