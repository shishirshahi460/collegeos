import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiError, ErrorCode } from '@collegeos/shared-types';

const codeByStatus: Record<number, ErrorCode> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'BUSINESS_RULE_VIOLATION',
  429: 'RATE_LIMITED',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Something went wrong';
    let details: unknown;
    let explicitCode: ErrorCode | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const b = body as { message?: string | string[]; errorCode?: ErrorCode };
        if (b.errorCode) explicitCode = b.errorCode;
        if (Array.isArray(b.message)) {
          message = 'Validation failed';
          details = b.message;
        } else {
          message = b.message ?? exception.message;
        }
      }
    } else {
      // Real error server log ma matra; client lai internal kura dekhaudaina.
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    const payload: ApiError = {
      success: false,
      message,
      errorCode: explicitCode ?? codeByStatus[status] ?? 'INTERNAL_ERROR',
      ...(details ? { details } : {}),
    };
    res.status(status).json(payload);
  }
}