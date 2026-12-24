// src/match/hoops/view/art/crowd.ts — the people round the court. The crowd is the rugby
// match's own (art/match/crowd.ts: the same faces, shirts, poses and fidgets, dyed in the
// two sides' colours), seated on the arena's stands and terraces. The benches are its
// benches too: subs in their side's kit with their backs to the camera, and the coach on
// his feet at the end; when their side scores the whole bench gets up.
//
// Who sits where, and what they wear, comes from fixed noise, and a pose is a function of
// the seat, the mood and the match's own clock: the same crowd every time, after a seek too.
// Pure: buffers and numbers, no Phaser.
import { PixelBuffer } from '../../../../art/pixel';
import { paintBench, drawSeatedPlayer, type BenchPainting } from '../../../../art/match/bench';
import { CAST, crowdPose, crowdShirts, flipForSeat, memberForSeat, POSE_FRAME, POSE_LIFT, shirtSide, type CrowdFrame, type CrowdMood } from '../../../../art/match/crowd';
import { buildKit, type Kit } from '../../../../art/match/kit';
import { drawLivePlayer } from '../../../../art/match/livePlayer';
import { appearanceFor, CENTRE, FOOT } from '../../../../art/prototype/player';
import type { Side } from '../../court';
import { HOOPS } from '../../knobs';
import { courtToWorld } from '../layout';
import { arenaSeats, BENCH_OUT, TABLE_OUT, type ArenaSeat } from './arena';
import type { Venue } from './hall';
import { KIT_BASE } from './look';

export type Mood = 'calm' | Side;

/** A side's colours as the rugby art wears them (a jersey in place of a singlet: warm-ups, in the stands and on the bench). */
export function warmUps(side: Side): Kit {
  return buildKit(KIT_BASE[side].jersey, KIT_BASE[side].trim, 'plain');
}

// ── The stands ───────────────────────────────────────────────────────────────

/** The shirts in the stands, for buildCrowdAtlas. */
export const standShirts = (): number[] => crowdShirts(warmUps('home'), warmUps('away'));

export interface Fan extends ArenaSeat {
  /** His place in the crowd atlas's cast, whether he is drawn mirrored, and who he is here for. */
  member: number;
  flip: boolean;
  side: Side | null;
}

/** Everyone in the stands, farthest up the screen first. */
export function crowd(venue?: Venue): Fan[] {
  return arenaSeats(venue).map((s) => {
    const member = memberForSeat(s);
    return { ...s, member, flip: flipForSeat(s), side: shirtSide(CAST[member]!.shirt) };
  });
}

/** Crowd ticks to a second of the match (the rugby crowd's own beat). */
export const CROWD_HZ = 4.5;

/** What the stands feel: the side that just scored (or stole it, or won) up and cheering, the other's heads in hands, or everyone sitting. */
export const FEEL: Readonly<Record<Mood, CrowdMood>> = {
  calm: { home: 0, away: 0 },
  home: { home: 0.9, away: 0, groan: { home: 0, away: 0.45 } },
  away: { home: 0, away: 0.9, groan: { home: 0.45, away: 0 } },
};

/** A fan's frame in the atlas and how many world px he is off his seat, on crowd tick `tick`. Writes into `out`. */
export function fanPose(fan: Pick<Fan, 'r' | 'side'>, tick: number, mood: Mood, out: { frame: CrowdFrame; lift: number }): { frame: CrowdFrame; lift: number } {
  const pose = crowdPose(fan.r, fan.side, tick, FEEL[mood]);
  out.frame = POSE_FRAME[pose];
  out.lift = POSE_LIFT[pose];
  return out;
}

// ── The benches ──────────────────────────────────────────────────────────────

/** Subs on each bench, the metres between them, and how far each bench keeps from half-way. */
const SUBS = 5;
const PLACE_M = 1.55;
const FROM_HALF_WAY = 4.6;
/** A bench's frames: seated, then two beats on their feet. */
export const BENCH_FRAMES = 3;
export const benchFrame = (side: Side, mood: Mood, beat: number): number => (mood === side ? 1 + (Math.abs(Math.floor(beat)) % 2) : 0);
/** Two of the rugby players' `celebrate` frames, arms up. */
const UP = [1, 3] as const;

/** Somebody (or a benchful) beyond the near sideline: in front of every player, too low to hide one. */
export interface Courtside {
  name: string;
  /** Whose basket gets them up; null for those nothing moves. */
  side: Side | null;
  /** `frames` cells side by side. */
  buf: PixelBuffer;
  cellW: number;
  frames: number;
  /** A cell's top-left in the world. */
  x: number;
  y: number;
}

/** Paintings side by side in one buffer. They share a size and a place: both come from the seats alone. */
function strip(name: string, side: Side | null, paintings: readonly BenchPainting[]): Courtside {
  const { buf: first, x, y } = paintings[0]!;
  const buf = new PixelBuffer(first.w * paintings.length, first.h);
  paintings.forEach((f, k) => buf.blit(f.buf, k * first.w, 0));
  return { name, side, buf, cellW: first.w, frames: paintings.length, x, y };
}

/** A side's bench beyond the near sideline, at the end it defends: the subs, then the coach at the half-way end. */
function bench(side: Side): Courtside[] {
  const { length, width } = HOOPS.court;
  const out = side === 'home' ? -1 : 1;
  const y = width + BENCH_OUT;
  const kit = warmUps(side);
  const places = Array.from({ length: SUBS }, (_, k) => courtToWorld(length / 2 + out * (FROM_HALF_WAY + k * PLACE_M), y));
  const looks = places.map((_, k) => ({ ...appearanceFor(`hoops-${side}-sub-${k}`), number: 20 + k }));
  const seated = looks.map((l) => drawSeatedPlayer(l, kit));
  const up = (beat: number): PixelBuffer[] => looks.map((l, k) => drawLivePlayer(l, kit, 'celebrate', UP[(k + beat) % 2]!, 'back', false));
  // The coach, in a dark suit, on his feet whatever happens.
  const suit = buildKit(0x2b3148, 0x8c8a96, 'plain');
  const coach = drawLivePlayer(appearanceFor(`hoops-${side}-coach`), suit, side === 'home' ? 'armsFolded' : 'handsOnHips', 0, 'back', false);
  const feet = courtToWorld(length / 2 + out * (FROM_HALF_WAY - 1.5), y - 0.2);
  return [
    strip(`bench-${side}`, side, [seated, up(0), up(1)].map((people) => paintBench(places, people, kit))),
    { name: `coach-${side}`, side: null, buf: coach, cellW: coach.w, frames: 1, x: Math.round(feet.x) - CENTRE, y: Math.round(feet.y) - FOOT },
  ];
}

/** Everyone beyond the near sideline: both benches with their coaches, and the three officials behind the scorer's table. */
export function paintCourtside(): Courtside[] {
  const { length, width } = HOOPS.court;
  const kit = buildKit(0x8c8a96, 0x2c2a33, 'plain');
  const places = [-1.6, 0, 1.6].map((o) => courtToWorld(length / 2 + o, width + TABLE_OUT + 1.5));
  const people = places.map((_, k) => drawSeatedPlayer(appearanceFor(`hoops-table-${k}`), kit));
  return [...bench('home'), strip('table', null, [paintBench(places, people, kit)]), ...bench('away')];
}
