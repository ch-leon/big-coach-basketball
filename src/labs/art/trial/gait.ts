import type { Size, Uniform } from './frame';
import type { StoredFrame } from './codec';
import type { PitchPicture } from './pose';

export interface GaitJob {
  epoch: number;
  person: Uniform;
  picture: PitchPicture;
  half: number;
  size: Size;
  /** Paint exactly these instead, on the job's half beat (the match openers, src/ui/openers/castPainter.ts). */
  pictures?: readonly PitchPicture[];
}
export interface Prepared {
  epoch: number;
  key: string;
  frame: StoredFrame;
}

/** Complete one ordinary observed stride, without advancing the simulation or anticipating a pass. */
export function remainingStride({ picture: p, half, pictures }: GaitJob) {
  if (pictures) return pictures.map((picture) => ({ picture, half }));
  const gait = p.strideFrame;
  if (gait === undefined || gait < 0 || p.movement || (p.action !== 'run' && p.action !== 'carry')) return [];
  const steps = [];
  for (let i = 1; i < 12; i++) {
    const beat = (2 * (gait % 6) + half + i) % 12;
    const frame = Math.floor(beat / 2);
    // Never apply today's ground offset to the next planted step.
    const picture = { ...p, frame, strideFrame: frame + (gait >= 6 ? 6 : 0) };
    delete picture.sole;
    steps.push({ picture, half: beat % 2 });
  }
  return steps;
}
