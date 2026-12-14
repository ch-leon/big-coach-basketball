/** A bounded LRU for CPU-side renderer payloads, measured by their declared byte size. */
export class FrameStore<T extends { bytes: number }> {
  private readonly items = new Map<string, T>();
  private readonly maxItems: number;
  private readonly maxBytes: number;
  private currentBytes = 0;
  private currentEpoch = 0;
  private closed = false;
  private hitCount = 0;
  private missCount = 0;
  private evictionCount = 0;
  private peakByteCount = 0;
  private peakItemCount = 0;
  private staleCount = 0;
  private oversizedCount = 0;

  constructor(maxItems: number, maxBytes: number) {
    if (!Number.isSafeInteger(maxItems) || maxItems < 0) {
      throw new RangeError('maxItems must be a non-negative safe integer');
    }
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
      throw new RangeError('maxBytes must be a non-negative safe integer');
    }
    this.maxItems = maxItems;
    this.maxBytes = maxBytes;
  }

  /** Current generation. Reset advances it so delayed replies from old work are rejected. */
  get epoch(): number {
    return this.currentEpoch;
  }

  get(key: string): T | undefined {
    const value = this.items.get(key);
    if (value === undefined) {
      this.missCount += 1;
      return undefined;
    }
    this.hitCount += 1;
    this.items.delete(key);
    this.items.set(key, value);
    return value;
  }

  has(key: string): boolean {
    return this.items.has(key);
  }

  put(epoch: number, key: string, value: T): boolean {
    if (this.closed) return false;
    if (epoch !== this.currentEpoch) {
      this.staleCount += 1;
      return false;
    }

    const valueBytes = value?.bytes;
    if (!Number.isSafeInteger(valueBytes) || valueBytes < 0) return false;

    // A zero limit disables storage, including zero-byte values.
    if (this.maxItems === 0 || this.maxBytes === 0 || valueBytes > this.maxBytes) {
      this.oversizedCount += 1;
      return false;
    }

    const oldValue = this.items.get(key);
    if (oldValue !== undefined) {
      this.items.delete(key);
      this.currentBytes -= oldValue.bytes;
    }

    while (this.items.size + 1 > this.maxItems || this.currentBytes + valueBytes > this.maxBytes) {
      const oldestKey = this.items.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      const oldest = this.items.get(oldestKey);
      this.items.delete(oldestKey);
      if (oldest !== undefined) this.currentBytes -= oldest.bytes;
      this.evictionCount += 1;
    }

    this.items.set(key, value);
    this.currentBytes += valueBytes;
    this.peakByteCount = Math.max(this.peakByteCount, this.currentBytes);
    this.peakItemCount = Math.max(this.peakItemCount, this.items.size);
    return true;
  }

  reset(): void {
    // Each reset starts a new generation; outstanding renderer replies cannot repopulate it.
    this.currentEpoch += 1;
    this.items.clear();
    this.currentBytes = 0;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.items.clear();
    this.currentBytes = 0;
  }

  stats(): {
    hits: number;
    misses: number;
    evictions: number;
    bytes: number;
    peakBytes: number;
    size: number;
    peakItems: number;
    stale: number;
    oversized: number;
  } {
    return {
      hits: this.hitCount,
      misses: this.missCount,
      evictions: this.evictionCount,
      bytes: this.currentBytes,
      peakBytes: this.peakByteCount,
      size: this.items.size,
      peakItems: this.peakItemCount,
      stale: this.staleCount,
      oversized: this.oversizedCount,
    };
  }
}
