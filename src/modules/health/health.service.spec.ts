import { ServiceUnavailableException } from '@nestjs/common';
import type { Connection } from 'mongoose';

import { HealthService } from './health.service';

describe('HealthService', () => {
  const withMongo = (readyState: number) =>
    new HealthService({ readyState } as unknown as Connection);

  it('liveness luôn ok', () => {
    expect(withMongo(0).getLiveness()).toEqual({
      status: 'ok',
      service: 'todo',
    });
  });

  it('ready khi MongoDB đã kết nối', () => {
    expect(withMongo(1).getReadiness()).toEqual({
      status: 'ok',
      service: 'todo',
      dependencies: { mongodb: 'up' },
    });
  });

  it('trả 503 khi MongoDB chưa kết nối', () => {
    expect(() => withMongo(0).getReadiness()).toThrow(
      ServiceUnavailableException,
    );
  });
});
