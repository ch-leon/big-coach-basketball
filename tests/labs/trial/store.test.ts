import { describe, expect, it } from 'vitest';
import { FrameStore } from '../../../src/labs/art/trial/store';

type Payload = { bytes: number; name: string };
const payload = (name: string, bytes: number): Payload => ({ name, bytes });

describe('FrameStore', () => {
  it('evicts least-recently-used entries to satisfy both byte and item limits', () => {
    const store = new FrameStore<Payload>(2, 10);
    store.put(store.epoch, 'a', payload('a', 4));
    store.put(store.epoch, 'b', payload('b', 4));
    expect(store.get('a')?.name).toBe('a');
    store.put(store.epoch, 'c', payload('c', 4));
    expect(store.has('a')).toBe(true);
    expect(store.has('b')).toBe(false);
    expect(store.has('c')).toBe(true);
    store.put(store.epoch, 'd', payload('d', 7));
    expect(store.has('a')).toBe(false);
    expect(store.has('c')).toBe(false);
    expect(store.has('d')).toBe(true);
    expect(store.stats()).toMatchObject({ evictions: 3, bytes: 7, size: 1, peakBytes: 8, peakItems: 2 });
  });

  it('evicts by item count when the byte budget still has room', () => {
    const store = new FrameStore<Payload>(2, 100);
    store.put(store.epoch, 'first', payload('first', 1));
    store.put(store.epoch, 'second', payload('second', 1));
    store.put(store.epoch, 'third', payload('third', 1));
    expect(store.has('first')).toBe(false);
    expect(store.has('second')).toBe(true);
    expect(store.has('third')).toBe(true);
    expect(store.stats()).toMatchObject({ evictions: 1, bytes: 2, size: 2 });
  });

  it('replaces bytes for an existing key and preserves the old value after oversized or invalid input', () => {
    const store = new FrameStore<Payload>(3, 8);
    const original = payload('original', 3);
    const replacement = payload('replacement', 6);
    store.put(store.epoch, 'frame', original);
    expect(store.put(store.epoch, 'frame', replacement)).toBe(true);
    expect(store.get('frame')).toBe(replacement);
    expect(store.stats()).toMatchObject({ bytes: 6, size: 1, peakBytes: 6 });
    expect(store.put(store.epoch, 'frame', payload('too-big', 9))).toBe(false);
    expect(store.put(store.epoch, 'frame', payload('invalid', -1))).toBe(false);
    expect(store.get('frame')).toBe(replacement);
    expect(store.stats()).toMatchObject({ bytes: 6, size: 1, oversized: 1 });
  });

  it('records get hits and misses while has leaves recency and statistics unchanged', () => {
    const store = new FrameStore<Payload>(2, 10);
    store.put(store.epoch, 'slot-1:blue', payload('blue', 2));
    store.put(store.epoch, 'slot-2:blue', payload('other slot', 2));
    const before = store.stats();
    expect(store.has('slot-1:blue')).toBe(true);
    expect(store.has('missing')).toBe(false);
    expect(store.stats()).toEqual(before);
    store.get('slot-1:blue');
    store.get('missing');
    store.put(store.epoch, 'slot-3:blue', payload('third slot', 2));
    expect(store.has('slot-1:blue')).toBe(true);
    expect(store.has('slot-2:blue')).toBe(false);
    expect(store.has('slot-3:blue')).toBe(true);
    expect(store.stats()).toMatchObject({ hits: 1, misses: 1 });
  });

  it('rejects a delayed previous-generation reply after invalidation', () => {
    const store = new FrameStore<Payload>(2, 10);
    const replyEpoch = store.epoch;
    store.reset();
    expect(store.epoch).toBe(replyEpoch + 1);
    expect(store.put(replyEpoch, 'old-frame', payload('late', 4))).toBe(false);
    expect(store.has('old-frame')).toBe(false);
    expect(store.put(store.epoch, 'new-frame', payload('fresh', 4))).toBe(true);
    expect(store.stats()).toMatchObject({ stale: 1, bytes: 4, size: 1 });
  });

  it('retains cumulative counters across reset and releases entries on idempotent close', () => {
    const store = new FrameStore<Payload>(1, 10);
    store.put(store.epoch, 'one', payload('one', 3));
    store.put(store.epoch, 'two', payload('two', 4));
    store.get('two');
    store.get('missing');
    store.reset();
    expect(store.stats()).toMatchObject({ hits: 1, misses: 1, evictions: 1, bytes: 0, size: 0, peakBytes: 4 });
    store.put(store.epoch, 'after-reset', payload('retained', 2));
    store.close();
    store.close();
    expect(store.stats()).toMatchObject({ bytes: 0, size: 0, peakBytes: 4, peakItems: 1 });
    expect(store.put(store.epoch, 'closed', payload('closed', 1))).toBe(false);
    expect(store.has('closed')).toBe(false);
    expect(store.stats()).toMatchObject({ bytes: 0, size: 0, hits: 1, misses: 1, evictions: 1 });
  });

  it('accepts zero budgets as disabled and validates budget sizes', () => {
    expect(() => new FrameStore<Payload>(-1, 10)).toThrow(RangeError);
    expect(() => new FrameStore<Payload>(1, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    const store = new FrameStore<Payload>(0, 0);
    expect(store.put(store.epoch, 'empty', payload('zero bytes', 0))).toBe(false);
    expect(store.stats()).toMatchObject({ bytes: 0, size: 0, oversized: 1 });
  });
});
