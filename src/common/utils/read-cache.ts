const MAX_PENDING_READS = 128;
const MAX_CACHED_READS = 256;

/**
 * Cache ngắn hạn trong tiến trình cho các lượt đọc lặp lại: các lượt đọc giống nhau
 * chạy đồng thời dùng chung một lần truy vấn, kết quả giữ `ttlMs` mili giây.
 *
 * Mỗi lần ghi gọi `invalidate()` để tăng `generation`. Lượt đọc bắt đầu trước lần
 * ghi sẽ kết thúc với generation cũ nên không bao giờ được cache. Lượt đọc lỗi
 * không được cache.
 */
export class ReadCache<T> {
  private readonly pending = new Map<string, Promise<T>>();
  private readonly completed = new Map<
    string,
    { expiresAt: number; value: T }
  >();
  private currentGeneration = 0;

  constructor(private readonly ttlMs: number) {}

  get generation(): number {
    return this.currentGeneration;
  }

  invalidate(): void {
    // Chỉ đúng khi chạy một replica: ghi ở đây xoá cache ngay, replica khác thì không biết.
    this.currentGeneration += 1;
    this.completed.clear();
  }

  async read(
    key: string,
    generation: number,
    load: () => Promise<T>,
  ): Promise<T> {
    const cached = this.completed.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (cached) this.completed.delete(key);

    const pending = this.pending.get(key);
    if (pending) return pending;
    if (this.pending.size >= MAX_PENDING_READS) return load();

    const read = load();
    this.pending.set(key, read);
    try {
      const value = await read;
      if (generation === this.currentGeneration) this.remember(key, value);
      return value;
    } finally {
      if (this.pending.get(key) === read) this.pending.delete(key);
    }
  }

  private remember(key: string, value: T): void {
    if (this.completed.size >= MAX_CACHED_READS) {
      const oldest = this.completed.keys().next();
      if (!oldest.done) this.completed.delete(oldest.value);
    }
    this.completed.set(key, { expiresAt: Date.now() + this.ttlMs, value });
  }
}
