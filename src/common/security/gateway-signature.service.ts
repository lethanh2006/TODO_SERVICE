import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ReplayWindow, ReplayWindowFull } from './replay-window';

const FORBIDDEN_SECRETS = new Set([
  'replace_with_at_least_32_random_characters',
  'your-super-secret-key-chatapp',
  'your_jwt_secret_here',
]);
const DEFAULT_MAX_AGE_MS = 300_000;
const CLOCK_SKEW_MS = 30_000;

interface SignedGatewayHeaders {
  context: string;
  payload: string;
  requestId?: string;
  signature?: string;
  timestamp?: string;
}

/** Xác minh danh tính do Gateway ký: còn hạn, đúng chữ ký, chưa dùng lần nào. */
@Injectable()
export class GatewaySignatureService {
  private readonly secret: string;
  private readonly maxAgeMs: number;
  private readonly usedSignatures = new ReplayWindow();

  constructor(configService: ConfigService) {
    const secret = configService.get<string>('TODO_INTERNAL_SECRET')?.trim();
    if (
      !secret ||
      Buffer.byteLength(secret) < 32 ||
      FORBIDDEN_SECRETS.has(secret.toLowerCase())
    ) {
      throw new Error('TODO_INTERNAL_SECRET phải có ít nhất 32 byte');
    }
    this.secret = secret;

    const maxAge = Number(
      configService.get<string>('TODO_SIGNATURE_MAX_AGE_MS') ??
        DEFAULT_MAX_AGE_MS,
    );
    this.maxAgeMs =
      Number.isSafeInteger(maxAge) && maxAge > 0 ? maxAge : DEFAULT_MAX_AGE_MS;
  }

  assertTrusted(headers: SignedGatewayHeaders): void {
    const { requestId, signature, timestamp } = headers;
    if (!requestId || !signature || !timestamp) {
      throw new UnauthorizedException('Thông tin Gateway không hợp lệ');
    }

    const now = Date.now();
    const issuedAt = Number(timestamp);
    if (
      !Number.isSafeInteger(issuedAt) ||
      issuedAt > now + CLOCK_SKEW_MS ||
      now - issuedAt > this.maxAgeMs
    ) {
      throw new UnauthorizedException('Thông tin Gateway đã hết hạn');
    }

    this.assertSignature(headers, requestId, signature, timestamp);
    this.assertNotReplayed(signature, issuedAt + this.maxAgeMs, now);
  }

  private assertSignature(
    { context, payload }: SignedGatewayHeaders,
    requestId: string,
    signature: string,
    timestamp: string,
  ): void {
    const expected = createHmac('sha256', this.secret)
      .update(`${timestamp}.${requestId}.${payload}.${context}`)
      .digest('hex');
    const supplied = Buffer.from(signature, 'utf8');
    const wanted = Buffer.from(expected, 'utf8');
    if (
      supplied.length !== wanted.length ||
      !timingSafeEqual(supplied, wanted)
    ) {
      throw new UnauthorizedException('Chữ ký Gateway không hợp lệ');
    }
  }

  private assertNotReplayed(
    signature: string,
    expiresAt: number,
    now: number,
  ): void {
    let fresh: boolean;
    try {
      fresh = this.usedSignatures.remember(signature, expiresAt, now);
    } catch (error: unknown) {
      if (error instanceof ReplayWindowFull) {
        throw new ServiceUnavailableException(
          'Bộ kiểm tra Gateway đang quá tải',
        );
      }
      throw error;
    }
    if (!fresh)
      throw new UnauthorizedException('Yêu cầu Gateway đã được sử dụng');
  }
}
