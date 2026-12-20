import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import type { ApiSuccess } from '@collegeos/shared-types';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<ApiSuccess> {
    return next.handle().pipe(
      map((payload): ApiSuccess => {
        // Services can return { message, data, meta } or just data.
        if (payload && typeof payload === 'object' && 'data' in payload) {
          return {
            success: true as const,
            message: payload.message ?? 'OK',
            data: payload.data,
            meta: payload.meta,
          };
        }
        return { success: true as const, message: 'OK', data: payload ?? null };
      }),
    );
  }
}