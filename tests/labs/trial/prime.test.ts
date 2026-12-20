import { afterEach, describe, expect, it, vi } from 'vitest';
import { remainingStride, type GaitJob, type Prepared } from '../../../src/labs/art/trial/gait';
import { Primer } from '../../../src/labs/art/trial/prime';
import { FrameStore } from '../../../src/labs/art/trial/store';

const picture = (overrides: Partial<GaitJob['picture']> = {}): GaitJob['picture'] => ({
  who: 'player', action: 'run', frame: 0, facing: 'side', left: false, possession: false,
  strideFrame: 2, ...overrides,
});
const job = (overrides: Partial<GaitJob> = {}): GaitJob => ({
  epoch: 0,
  person: { id: 'person-1', tag: '#p1', kit: {} as GaitJob['person']['kit'], look: {} as GaitJob['person']['look'] },
  picture: picture(), half: 0, size: 44, ...overrides,
});

class FakeWorker {
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessage: ((event: MessageEvent<Prepared>) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  reply(data: Prepared) { this.onmessage?.({ data } as MessageEvent<Prepared>); }
}
let worker: FakeWorker;
function installWorker() {
  const construct = vi.fn();
  vi.stubGlobal('Worker', class extends FakeWorker { constructor() { super(); construct(); worker = this; } });
  return construct;
}
const reply = (key: string, epoch = 0): Prepared => ({ epoch, key, frame: { format: 'rgba', width: 1, height: 1, bytes: 4, pixels: new Uint8Array(4) } });
afterEach(() => vi.unstubAllGlobals());

describe('remainingStride', () => {
  it('returns the eleven unique beats after the current beat and preserves jog stride frames', () => {
    const steps = remainingStride(job({ picture: picture({ strideFrame: 8 }), half: 1 }));
    const beats = steps.map(({ picture: p, half }) => (p.strideFrame! % 6) * 2 + half);
    expect(steps).toHaveLength(11);
    expect(new Set(beats).size).toBe(11);
    expect(beats).not.toContain((8 % 6) * 2 + 1);
    expect(steps.every(({ picture: p }) => p.strideFrame! >= 6 && p.strideFrame! <= 11)).toBe(true);
  });

  it('excludes handlers, planted players, and movement poses', () => {
    for (const action of ['pass', 'catch', 'receive'] as const) {
      expect(remainingStride(job({ picture: picture({ action }) }))).toEqual([]);
    }
    expect(remainingStride({ ...job({ picture: picture({ strideFrame: -1 }) }) })).toEqual([]);
    expect(remainingStride({ ...job({ picture: picture({ movement: 'drive' }) }) })).toEqual([]);
  });
});

describe('Primer', () => {
  it('starts at most one request per person and ignores handler and planted pictures', () => {
    const construct = installWorker();
    const primer = new Primer(new FrameStore<Prepared['frame']>(20, 100));
    for (const action of ['pass', 'catch', 'receive'] as const) primer.request(job({ picture: picture({ action }) }));
    primer.request(job({ picture: picture({ strideFrame: -1 }) }));
    expect(construct).not.toHaveBeenCalled();
    primer.request(job());
    primer.request(job());
    primer.request(job({ person: { ...job().person, id: 'person-2' } }));
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    expect(primer.report()).toMatchObject({ requests: 2, stopped: false });
    primer.close();
  });

  it('rejects delayed replies from an earlier store epoch after reset', () => {
    installWorker();
    const store = new FrameStore<Prepared['frame']>(20, 100);
    const primer = new Primer(store);
    primer.request(job());
    store.reset();
    worker.reply(reply('old'));
    expect(store.has('old')).toBe(false);
    expect(store.stats().stale).toBe(1);
    expect(primer.report()).toMatchObject({ replies: 1, stored: 0, discarded: 1 });
    primer.close();
  });

  it('cannot store replies arriving after close', () => {
    installWorker();
    const store = new FrameStore<Prepared['frame']>(20, 100);
    const primer = new Primer(store);
    primer.request(job());
    primer.close();
    worker.reply(reply('late'));
    expect(store.has('late')).toBe(false);
    expect(primer.report()).toMatchObject({ replies: 1, stored: 0, discarded: 1, stopped: true });
  });

  it('discards duplicate replies for a frame already in the cache', () => {
    installWorker();
    const store = new FrameStore<Prepared['frame']>(20, 100);
    const primer = new Primer(store);
    primer.request(job());
    worker.reply(reply('same'));
    worker.reply(reply('same'));
    expect(store.has('same')).toBe(true);
    expect(primer.report()).toMatchObject({ replies: 2, stored: 1, discarded: 1 });
    primer.close();
  });

  it('falls back when workers are unsupported', () => {
    vi.stubGlobal('Worker', undefined);
    const primer = new Primer(new FrameStore<Prepared['frame']>(20, 100));
    expect(() => primer.request(job())).not.toThrow();
    expect(primer.report()).toMatchObject({ requests: 0, stopped: true });
  });
});
