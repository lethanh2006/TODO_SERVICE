import { Injectable } from '@nestjs/common';

import { appLogger } from './logger';

type Details = Record<string, unknown>;

/** Ghi log có cấu trúc: tên sự kiện nằm ở `event.name`, phần còn lại là chi tiết. */
@Injectable()
export class StructuredLoggerService {
  info(event: string, details: Details = {}): void {
    appLogger.info({ ...details, 'event.name': event }, event);
  }

  warn(event: string, details: Details = {}): void {
    appLogger.warn({ ...details, 'event.name': event }, event);
  }

  error(event: string, details: Details = {}, stack?: string): void {
    appLogger.error(
      {
        ...details,
        'event.name': event,
        ...(stack ? { 'exception.stacktrace': stack } : {}),
      },
      event,
    );
  }
}
