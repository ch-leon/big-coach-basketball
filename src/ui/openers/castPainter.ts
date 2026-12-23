// src/ui/openers/castPainter.ts — paints the men in a match opener with the match's own player painter, in the
// kits they are about to run out in. Loaded when an intro opens (it shares the match's painter chunk). The men
// come from the stride worker one at a time, first poses first; without a worker they are painted here, one a task.
import { PixelBuffer } from '../../art/pixel';
import type { Mouth } from '../../art/playerExpression';
import { drawBust } from '../../labs/art/chibi/portrait';
import { readFrame, storeFrame, type StoredFrame } from '../../labs/art/trial/codec';
import { drawFrame, frameKey, matchCast, type Uniform } from '../../labs/art/trial/frame';
import type { GaitJob, Prepared } from '../../labs/art/trial/gait';
import type { PitchPicture } from '../../labs/art/trial/pose';
import strideWorkerUrl from '../../labs/art/trial/strideWorker.ts?worker&url';
import type { TeamSheet } from '../../sim/events';
import type { Opener } from './beats';
import type { Cast, Side } from './cast';
import { makeArt } from './stage';

/** Men a side: the key man, then the rest of the sheet in order. */
const MEN: Record<Opener, number> = { shed: 3, night: 5, clash: 6 };
const STRIDE = 6;

const stood = (who: string, i: number): PitchPicture[] => [{ who, action: i % 2 ? 'handsOnHips' : 'armsFolded', frame: 0, strideFrame: -1, facing: 'front', left: false, possession: false } as PitchPicture];
const running = (who: string): PitchPicture[] => Array.from({ length: STRIDE }, (_, frame) => ({ who, action: 'run', frame, strideFrame: frame, facing: 'side', left: false, possession: false }) as PitchPicture);

function toCanvas(buf: PixelBuffer): HTMLCanvasElement {
  const g = makeArt(buf.w, buf.h); const img = g.createImageData(buf.w, buf.h);
  img.data.set(buf.data);
  g.putImageData(img, 0, 0);
  return g.canvas;
}

export function paintCast(look: Opener, sheets: Record<Side, TeamSheet>, keyMen: Record<Side, string> | null, faces: boolean): Cast {
  const people = matchCast(sheets);
  const men: Record<Side, HTMLCanvasElement[][]> = { home: [], away: [] };
  const busts: Record<Side, Partial<Record<Mouth, HTMLCanvasElement>>> = { home: {}, away: {} };
  const where = new Map<string, { side: Side; man: number; frame: number }>();
  const first: GaitJob[] = []; const rest: GaitJob[] = [];
  const tasks: (() => void)[] = [];
  let over = false;
  for (const side of ['home', 'away'] as const) {
    const key = keyMen?.[side];
    const order = [...people[side].keys()].slice(0, 13).sort((a, b) => Number(b === key) - Number(a === key));
    order.slice(0, MEN[look]).forEach((who, man) => {
      const person: Uniform = people[side].get(who)!;
      const pictures = look === 'clash' ? running(who) : stood(who, man);
      men[side][man] = [];
      pictures.forEach((p, frame) => where.set(frameKey(person, p, 0, 88), { side, man, frame }));
      const job = { epoch: 0, person, picture: pictures[0]!, half: 0, size: 88 as const };
      first.push({ ...job, pictures: pictures.slice(0, 1) });
      if (pictures.length > 1) rest.push({ ...job, pictures: pictures.slice(1) });
    });
    const star = key === undefined ? undefined : people[side].get(key);
    if (faces && star) for (const mouth of new Set<Mouth>([star.look.restingMouth ?? 'closed', 'parted'])) tasks.push(() => { busts[side][mouth] = toCanvas(drawBust(star.look, star.kit, mouth)); });
  }
  const take = (key: string, frame: StoredFrame): void => {
    const at = where.get(key);
    if (over || !at) return;
    const buf = new PixelBuffer(frame.width, frame.height);
    readFrame(frame, buf);
    men[at.side][at.man]![at.frame] = toCanvas(buf);
  };
  const jobs = [...first, ...rest];
  let worker: Worker | null = null;
  let answered = 0;
  const here = (): void => { // no worker, or it fell over: whatever is missing, painted here
    worker?.terminate(); worker = null;
    for (const job of jobs) for (const picture of job.pictures!) {
      const key = frameKey(job.person, picture, 0, 88); const at = where.get(key)!;
      if (!men[at.side][at.man]![at.frame]) tasks.push(() => take(key, storeFrame(drawFrame(job.person, picture, 0, 88))));
    }
    next();
  };
  let timer: ReturnType<typeof setTimeout> | null = null;
  const next = (): void => {
    if (timer || over || !tasks.length) return;
    timer = setTimeout(() => { timer = null; try { tasks.shift()!(); } catch (err) { console.warn('match opener art', err); } next(); }, 0);
  };
  try {
    worker = new Worker(strideWorkerUrl, { type: 'module', name: 'match-opener' });
    worker.onerror = (e) => { e.preventDefault(); if (!over) here(); };
    worker.onmessage = ({ data }: MessageEvent<Prepared>) => {
      take(data.key, data.frame);
      if (++answered === where.size) { worker?.terminate(); worker = null; }
    };
    for (const job of jobs) worker.postMessage(job);
    next();
  } catch { here(); }
  return {
    man: (side, i, frame) => { const m = men[side][i]; return m?.[frame % STRIDE] ?? m?.[0] ?? null; },
    count: (side) => men[side].length,
    face: (side, shouting) => { const b = busts[side]; const rest = Object.keys(b).find((m) => m !== 'parted') as Mouth | undefined; return (shouting ? b.parted : rest && b[rest]) ?? b.parted ?? null; },
    close: () => { over = true; if (timer) clearTimeout(timer); worker?.terminate(); worker = null; },
  };
}
