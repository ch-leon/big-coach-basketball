// Coordinate a career for as long as it is open, so the save, its parked
// match and the recovery copy can still be written synchronously on pagehide.
type Failure = 'busy' | 'unavailable' | 'unsupported';
type SessionResult = 'acquired' | 'cancelled' | Failure;
type Lease = { name: string; release(): void; inUse?: boolean };

const leases = new Map<string, Lease>();
let active: Lease | undefined;
let pending: { name: string; result: Promise<SessionResult> } | undefined;
let generation = 0;

function manager(): LockManager | undefined {
  try { return globalThis.navigator?.locks; }
  catch { return undefined; }
}

export function slotWriterLocksSupported(): boolean {
  return !!manager();
}

export function slotWriterLockName(slot: number, namespace: string | null): string {
  if (!Number.isInteger(slot) || slot < 1 || slot > 3) throw new RangeError('slot must be 1..3');
  return `hoops-sim:save-writer:${encodeURIComponent(namespace ?? 'normal')}:${slot}`;
}

// The callback's promise holds the browser lock. The caller needs a separate
// signal at grant time, before that promise settles. Never queue behind a game.
function requestLease(name: string): Promise<Lease | Failure> {
  const locks = manager();
  if (!locks) return Promise.resolve('unsupported');
  const started = generation;
  return new Promise(resolve => {
    let grant: Lease | undefined;
    const failed = () => {
      grant?.release();
      resolve('unavailable');
    };
    try {
      void locks.request(name, { mode: 'exclusive', ifAvailable: true }, lock => {
        if (!lock) { resolve('busy'); return; }
        if (started !== generation) { resolve('unavailable'); return; }
        return new Promise<void>(release => {
          const lease = { name, release() {
            if (leases.get(name) !== lease) return;
            leases.delete(name);
            if (active === lease) active = undefined;
            release();
          } };
          leases.set(name, lease);
          grant = lease;
          resolve(lease);
        });
      }).catch(failed);
    } catch { failed(); }
  });
}

/** Claim the slot before loading or creating its career. */
export async function acquireSlotWriterSession(slot: number, namespace: string | null): Promise<SessionResult> {
  const name = slotWriterLockName(slot, namespace);
  if (active?.name === name) return 'acquired';
  if (pending) return pending.name === name ? pending.result : 'busy';
  const started = generation;
  const result = requestLease(name).then((lease): SessionResult => {
    if (started !== generation) {
      if (typeof lease !== 'string') lease.release();
      return 'cancelled';
    }
    if (typeof lease === 'string') return lease;
    if (leases.get(name) !== lease) return 'unavailable';
    active?.release();
    active = lease;
    return 'acquired';
  });
  pending = { name, result };
  try { return await result; }
  finally { if (pending?.result === result) pending = undefined; }
}

export function releaseSlotWriterSession(): void {
  generation++;
  pending = undefined;
  active?.release();
}

/** A real pagehide invalidates pending grants and all short title operations. */
export function releaseAllSlotWriterLeases(): void {
  releaseSlotWriterSession();
  for (const lease of leases.values()) lease.release();
}

export function canWriteSlot(slot: number, namespace: string | null): boolean {
  return !slotWriterLocksSupported() || leases.has(slotWriterLockName(slot, namespace));
}

type OperationResult<T> =
  | { status: 'acquired' | 'unsupported'; value: T }
  | { status: 'busy' | 'unavailable' };

/** Borrow the slot for one action, including any native confirmation. Only
 * the active career can lend its lease. Transient actions never share one. */
export async function withSlotWriter<T>(slot: number, namespace: string | null,
  action: (owns: () => boolean) => T | Promise<T>): Promise<OperationResult<T>> {
  const name = slotWriterLockName(slot, namespace);
  const session = active?.name === name ? active : undefined;
  if (session?.inUse) return { status: 'busy' };
  const lease = session ?? await requestLease(name);
  if (lease === 'unsupported') return { status: lease, value: await action(() => true) };
  if (typeof lease === 'string') return { status: lease };
  const owns = () => leases.get(name) === lease;
  if (!owns()) return { status: 'unavailable' };
  lease.inUse = true;
  try { return { status: 'acquired', value: await action(owns) }; }
  finally {
    lease.inUse = false;
    if (!session) lease.release();
  }
}
