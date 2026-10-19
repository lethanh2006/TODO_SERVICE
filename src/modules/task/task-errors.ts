import { HttpException, HttpStatus } from '@nestjs/common';

import { toError } from '../../common/utils/error.util';

/** Gói mọi lỗi (kể cả HttpException) thành 500 kèm thông báo gốc. */
export function fail(error: unknown, message: string): never {
  throw new HttpException(
    { message, error: toError(error).message },
    HttpStatus.INTERNAL_SERVER_ERROR,
  );
}

/** Giữ nguyên lỗi HTTP, còn lại thành 500. */
export function rethrowOrFail(error: unknown, message: string): never {
  if (error instanceof HttpException) throw error;
  fail(error, message);
}
