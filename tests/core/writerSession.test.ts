import { describe, expect, it, vi } from 'vitest';
import {
  acquireSlotWriterSession, canWriteSlot,
  releaseAllSlotWriterLeases, releaseSlotWriterSession, slotWriterLockName, withSlotWriter,
} from '../../src/core/storage/writerSession';
import { installLocks } from '../helpers/writerLocks';

class DeferredLocks {
  grant!: () => void;
  request(_name: string, _options: { mode: 'exclusive'; ifAvailable?: boolean }, callback: (lock: { name: string } | null) => unknown): Promise<unknown> {
    return new Promise(resolve => {
      this.grant = () => { resolve(callback({ name: 'deferred' })); };
    });
  }
}

describe('slot writer sessions', () => {
  it('names a slot inside its exact career namespace', () => {
    expect(slotWriterLockName(1, null)).toBe('hoops-sim:save-writer:normal:1');
    expect(slotWriterLockName(1, 'hoops-sim-devtest:')).toBe('hoops-sim:save-writer:hoops-sim-devtest%3A:1');
    expect(slotWriterLockName(1, null)).not.toBe(slotWriterLockName(1, 'hoops-sim-devtest:'));
  });

  it('reuses an active session for its own operation and releases it on request', async () => {
    installLocks();
    expect(await acquireSlotWriterSession(2, null)).toBe('acquired');
    expect(canWriteSlot(2, null)).toBe(true);
    let wrote = false;
    expect(await withSlotWriter(2, null, () => { wrote = true; })).toEqual({ status: 'acquired' });
    expect(wrote).toBe(true);
    expect(await withSlotWriter(3, null, () => { wrote = false; })).toEqual({ status: 'acquired', value: undefined });
    expect(canWriteSlot(3, null)).toBe(false);
    releaseSlotWriterSession();
    expect(canWriteSlot(2, null)).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(await withSlotWriter(2, null, () => { wrote = false; })).toEqual({ status: 'acquired', value: undefined });
    expect(wrote).toBe(false);
  });

  it('does not run a title mutation when its slot is held by another page', async () => {
    const locks = installLocks();
    locks.held.add(slotWriterLockName(1, null)); // another page owns the browser lock
    let ran = false;
    expect(await withSlotWriter(1, null, () => { ran = true; })).toEqual({ status: 'busy' });
    expect(ran).toBe(false);
  });

  it('coalesces concurrent activation requests in the same page', async () => {
    const locks = installLocks();
    const a = acquireSlotWriterSession(1, null);
    const b = acquireSlotWriterSession(1, null);
    expect(await Promise.all([a, b])).toEqual(['acquired', 'acquired']);
    expect(locks.request).toHaveBeenCalledTimes(1);
    releaseSlotWriterSession();
  });

  it('cancels a pending activation if pagehide releases before the browser grants it', async () => {
    const locks = new DeferredLocks();
    vi.stubGlobal('navigator', { locks });
    const attempt = acquireSlotWriterSession(1, null);
    releaseAllSlotWriterLeases();
    locks.grant();
    expect(await attempt).toBe('cancelled');
    expect(canWriteSlot(1, null)).toBe(false);
  });

  it('does not run a transient operation when a late grant arrives after pagehide', async () => {
    const locks = new DeferredLocks();
    vi.stubGlobal('navigator', { locks });
    let ran = false;
    const attempt = withSlotWriter(1, null, () => { ran = true; });
    locks.grant();
    releaseAllSlotWriterLeases();
    expect(await attempt).toEqual({ status: 'unavailable' });
    expect(ran).toBe(false);
  });

  it('serializes independent one-shot operations instead of sharing a transient lease', async () => {
    installLocks();
    let finish!: () => void;
    const first = withSlotWriter(2, null, () => new Promise<void>(resolve => { finish = resolve; }));
    await Promise.resolve();
    let secondRan = false;
    expect(await withSlotWriter(2, null, () => { secondRan = true; })).toEqual({ status: 'busy' });
    expect(secondRan).toBe(false);
    finish();
    expect(await first).toEqual({ status: 'acquired', value: undefined });
  });

  it('fails closed on overlapping one-shots inside a session and preserves action failures', async () => {
    installLocks();
    expect(await acquireSlotWriterSession(2, null)).toBe('acquired');
    let finish!: () => void;
    const first = withSlotWriter(2, null, () => new Promise<void>(resolve => { finish = resolve; }));
    await Promise.resolve();
    expect(await withSlotWriter(2, null, () => 'must not run')).toEqual({ status: 'busy' });
    finish();
    expect(await first).toEqual({ status: 'acquired', value: undefined });
    await expect(withSlotWriter(2, null, () => { throw new Error('operation failed'); })).rejects.toThrow('operation failed');
  });

  it('invalidates every lease on pagehide cleanup', async () => {
    installLocks();
    await acquireSlotWriterSession(1, null);
    releaseAllSlotWriterLeases();
    expect(canWriteSlot(1, null)).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
  });

  it('does not run a write if the browser rejects the lock request', async () => {
    const { request } = installLocks();
    request.mockRejectedValue(new Error('storage disabled'));
    expect(await acquireSlotWriterSession(1, null)).toBe('unavailable');
    const run = vi.fn();
    expect(await withSlotWriter(1, null, run)).toEqual({ status: 'unavailable' });
    expect(run).not.toHaveBeenCalled();
    expect(canWriteSlot(1, null)).toBe(false);
  });

  it('keeps the current storage protections when Web Locks are unavailable', async () => {
    vi.stubGlobal('navigator', {});
    expect(await acquireSlotWriterSession(1, null)).toBe('unsupported');
    expect(canWriteSlot(1, null)).toBe(true);
    expect(await withSlotWriter(1, null, () => 'existing protections')).toEqual({ status: 'unsupported', value: 'existing protections' });
  });
});
