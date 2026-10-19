import { ReadCache } from './read-cache';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('ReadCache', () => {
  afterEach(() => jest.restoreAllMocks());

  it('các lượt đọc đồng thời cùng key dùng chung một lần tải', async () => {
    const cache = new ReadCache<string>(5_000);
    const gate = deferred<string>();
    const load = jest.fn(() => gate.promise);

    const reads = [
      cache.read('k', cache.generation, load),
      cache.read('k', cache.generation, load),
    ];
    gate.resolve('giá trị');

    await expect(Promise.all(reads)).resolves.toEqual(['giá trị', 'giá trị']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('giữ kết quả đã tải trong ttlMs rồi tải lại', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const cache = new ReadCache<string>(5_000);
    const load = jest.fn().mockResolvedValue('giá trị');

    await cache.read('k', cache.generation, load);
    now.mockReturnValue(5_999);
    await cache.read('k', cache.generation, load);
    expect(load).toHaveBeenCalledTimes(1);

    now.mockReturnValue(6_001);
    await cache.read('k', cache.generation, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('invalidate xoá kết quả đã cache', async () => {
    const cache = new ReadCache<string>(5_000);
    const load = jest.fn().mockResolvedValue('giá trị');

    await cache.read('k', cache.generation, load);
    cache.invalidate();
    await cache.read('k', cache.generation, load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('không cache lượt đọc bắt đầu trước khi invalidate', async () => {
    const cache = new ReadCache<string>(5_000);
    const gate = deferred<string>();
    const load = jest
      .fn<Promise<string>, []>()
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValue('mới');

    const staleRead = cache.read('k', cache.generation, load);
    cache.invalidate();
    gate.resolve('cũ');
    await expect(staleRead).resolves.toBe('cũ');

    await expect(cache.read('k', cache.generation, load)).resolves.toBe('mới');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('không cache lượt đọc lỗi', async () => {
    const cache = new ReadCache<string>(5_000);
    const load = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValue('giá trị');

    await expect(cache.read('k', cache.generation, load)).rejects.toThrow(
      'db down',
    );
    await expect(cache.read('k', cache.generation, load)).resolves.toBe(
      'giá trị',
    );
  });

  it('chỉ giữ tối đa 256 kết quả, loại cái cũ nhất trước', async () => {
    const cache = new ReadCache<string>(5_000);
    const load = jest.fn().mockResolvedValue('giá trị');

    for (let index = 0; index < 257; index += 1) {
      await cache.read(`k${index}`, cache.generation, load);
    }
    await cache.read('k256', cache.generation, load);
    expect(load).toHaveBeenCalledTimes(257);
    await cache.read('k0', cache.generation, load);
    expect(load).toHaveBeenCalledTimes(258);
  });
});
