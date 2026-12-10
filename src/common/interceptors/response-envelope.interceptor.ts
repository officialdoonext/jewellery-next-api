import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { type Observable, map } from 'rxjs';
import { REQUEST_ID_HEADER } from '../constants/headers.constants';
import { SKIP_ENVELOPE_KEY } from '../decorators/public.decorator';

export interface ApiEnvelopeMeta {
  requestId: string;
  timestamp: string;
  [key: string]: unknown;
}

export interface ApiResponseEnvelope<T> {
  success: true;
  message: string;
  data: T;
  meta: ApiEnvelopeMeta;
}

export interface EnvelopePayload<T> {
  message?: string;
  data: T;
  meta?: Record<string, unknown>;
}

function isEnvelopePayload(value: unknown): value is EnvelopePayload<unknown> {
  return typeof value === 'object' && value !== null && 'data' in value && !('success' in value);
}

/**
 * Wraps controller return values in the standardized REST API response envelope:
 * { success: true, message, data, meta }
 */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<
  T,
  ApiResponseEnvelope<T> | T
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponseEnvelope<T> | T> {
    const skipEnvelope = this.reflector.getAllAndOverride<boolean>(SKIP_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skipEnvelope || context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<Request>();
    const requestIdHeader = request.headers[REQUEST_ID_HEADER];
    const requestId =
      typeof requestIdHeader === 'string' && requestIdHeader.length > 0
        ? requestIdHeader
        : 'unknown';

    return next.handle().pipe(
      map((payload) => {
        if (
          typeof payload === 'object' &&
          payload !== null &&
          'success' in payload &&
          'meta' in payload
        ) {
          return payload as unknown as ApiResponseEnvelope<T>;
        }

        if (isEnvelopePayload(payload)) {
          return {
            success: true,
            message: payload.message ?? 'Operation successful',
            data: payload.data as T,
            meta: {
              requestId,
              timestamp: new Date().toISOString(),
              ...(payload.meta ?? {}),
            },
          };
        }

        return {
          success: true,
          message: 'Operation successful',
          data: payload,
          meta: {
            requestId,
            timestamp: new Date().toISOString(),
          },
        };
      }),
    );
  }
}
