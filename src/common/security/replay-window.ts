const SWEEP_INTERVAL_MS = 1_000;

export class ReplayWindowFull extends Error {}

/** Nhớ các chữ ký đã dùng đến khi hết hạn để chặn phát lại; không bao giờ loại chữ ký còn hạn. */
export class ReplayWindow {
  /** Chữ ký -> thời điểm hết hạn. */
  private readonly seen = new Map<string, number>();
  private nextSweepAt = 0;

  constructor(private readonly maxEntries = 100_000) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1)
      throw new Error('Invalid replay window capacity');
  }

  /** false nếu chữ ký này đã được dùng và vẫn còn hạn. */
  remember(key: string, expiresAt: number, now: number): boolean {
    if (now >= this.nextSweepAt) this.sweep(now);

    const previous = this.seen.get(key);
    if (previous !== undefined && previous >= now) return false;

    if (previous === undefined && this.seen.size >= this.maxEntries) {
      this.sweep(now);
      if (this.seen.size >= this.maxEntries) throw new ReplayWindowFull();
    }
    this.seen.set(key, expiresAt);
    return true;
  }

  // Quét theo chu kỳ thay vì mỗi lần gọi để chi phí O(n) không rơi vào từng request.
  private sweep(now: number): void {
    for (const [key, expiresAt] of this.seen) {
      if (expiresAt < now) this.seen.delete(key);
    }
    this.nextSweepAt = now + SWEEP_INTERVAL_MS;
  }
}
