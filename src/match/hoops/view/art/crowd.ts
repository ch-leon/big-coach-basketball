// src/match/hoops/view/art/crowd.ts — the people round the court. The crowd is the rugby
// match's own (art/match/crowd.ts: the same faces, shirts, poses and fidgets, dyed in the
// two sides' colours), seated on the arena's stands and terraces. The benches are its
// benches too, empty: the men on them are the match's own (bench.ts). The coach is on his
// feet at the end.
//
// Who sits where, and what they wear, comes from fixed noise, and a pose is a function of
// the seat, the mood and the match's own clock: the same crowd every time, after a seek too.
// Pure: buffers and numbers, no Phaser.
import type { PixelBuffer } from '../../../../art/pixel';
import { paintBench, drawSeatedPlayer } from '../../../../art/match/bench';
import { CAST, crowdPose, crowdShirts, flipForSeat, memberForSeat, POSE_FRAME, POSE_LIFT, shirtSide, type CrowdFrame, type CrowdMood } from '../../../../art/match/crowd';
import { buildKit, type Kit } from '../../../../art/match/kit';
import { drawLivePlayer } from '../../../../art/match/livePlayer';
import { appearanceFor, CENTRE, FOOT } from '../../../../art/prototype/player';
import type { Side } from '../../court';
import { HOOPS } from '../../knobs';
import { BENCH, seatAt } from '../bench';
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

// ── Beyond the near sideline ─────────────────────────────────────────────────

/** Something (or somebody) beyond the near sideline: in front of every player, too low to hide one. */
export interface Courtside {
  name: string;
  buf: PixelBuffer;
  /** Its top-left in the world. */
  x: number;
  y: number;
}

/** A side's bench beyond the near sideline, at the end it defends, empty (bench.ts seats the men behind it), then the coach at the half-way end. */
function bench(side: Side): Courtside[] {
  const { length, width } = HOOPS.court;
  const places = Array.from({ length: BENCH.seats }, (_, k) => {
    const s = seatAt(side, k);
    return courtToWorld(s.x, s.y);
  });
  // The coach, in a dark suit, on his feet whatever happens.
  const suit = buildKit(0x2b3148, 0x8c8a96, 'plain');
  const coach = drawLivePlayer(appearanceFor(`hoops-${side}-coach`), suit, side === 'home' ? 'armsFolded' : 'handsOnHips', 0, 'back', false);
  const feet = courtToWorld(length / 2 + (side === 'home' ? -1 : 1) * (BENCH.from - 1.5), width + BENCH_OUT - 0.2);
  return [
    { name: `bench-${side}`, ...paintBench(places, places.map(() => null), warmUps(side)) },
    { name: `coach-${side}`, buf: coach, x: Math.round(feet.x) - CENTRE, y: Math.round(feet.y) - FOOT },
  ];
}

/** Both benches with their coaches, and the three officials behind the scorer's table. */
export function paintCourtside(): Courtside[] {
  const { length, width } = HOOPS.court;
  const kit = buildKit(0x8c8a96, 0x2c2a33, 'plain');
  const places = [-1.6, 0, 1.6].map((o) => courtToWorld(length / 2 + o, width + TABLE_OUT + 1.5));
  const people = places.map((_, k) => drawSeatedPlayer(appearanceFor(`hoops-table-${k}`), kit));
  return [...bench('home'), { name: 'table', ...paintBench(places, people, kit) }, ...bench('away')];
}
