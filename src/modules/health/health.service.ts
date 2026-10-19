import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, ConnectionStates } from 'mongoose';

export interface Health {
  status: 'ok' | 'error';
  service: 'todo';
  dependencies?: Record<string, 'up' | 'down'>;
}

@Injectable()
export class HealthService {
  constructor(@InjectConnection() private readonly mongo: Connection) {}

  getLiveness(): Health {
    return { status: 'ok', service: 'todo' };
  }

  getReadiness(): Health {
    const dependencies: Record<string, 'up' | 'down'> = {
      mongodb:
        this.mongo.readyState === ConnectionStates.connected ? 'up' : 'down',
    };
    const ready = Object.values(dependencies).every((state) => state === 'up');
    const result: Health = {
      status: ready ? 'ok' : 'error',
      service: 'todo',
      dependencies,
    };
    if (!ready) throw new ServiceUnavailableException(result);
    return result;
  }
}
