// A standalone Worker URL is emitted into the ordinary offline cache before
// Rollup drops the disabled lab. Keep the worker inside the optional chunk.
import StrideWorker from './strideWorker.ts?worker&inline';
import type { StoredFrame } from './codec';
import type { GaitJob, Prepared } from './gait';
import type { FrameStore } from './store';

/** An optional one-shot warm-up. No worker is needed for a miss or for correctness. */
export class Primer {
  private readonly started = new Set<string>();
  private worker: Worker | null = null;
  private discarded = 0;
  private stored = 0;
  private replies = 0;
  private stopped = false;

  constructor(private readonly frames: FrameStore<StoredFrame>) {}

  request(job: GaitJob) {
    const p = job.picture;
    if (this.stopped || p.movement || (p.action !== 'run' && p.action !== 'carry') ||
      (p.strideFrame ?? -1) < 0 || this.started.has(job.person.id)) return;
    try {
      if (!this.worker) {
        const w = new StrideWorker({ name: 'chibi-stride' });
        w.onerror = e => { e.preventDefault(); this.close(); };
        w.onmessage = ({ data }: MessageEvent<Prepared>) => this.take(data);
        this.worker = w;
      }
      this.worker.postMessage(job);
      this.started.add(job.person.id);
    } catch {
      this.close();
    }
  }

  private take({ epoch, key, frame }: Prepared) {
    this.replies++;
    if (this.stopped || this.frames.has(key) || !this.frames.put(epoch, key, frame)) this.discarded++;
    else this.stored++;
  }

  report() {
    return { requests: this.started.size, replies: this.replies, stored: this.stored, discarded: this.discarded,
      stopped: this.stopped };
  }

  close() {
    this.worker?.terminate();
    this.worker = null;
    this.started.clear();
    this.stopped = true;
  }
}
