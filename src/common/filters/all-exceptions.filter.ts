import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

const PG_ERROR_MAP: Record<string, { status: number; message: string }> = {
  '23505': { status: HttpStatus.CONFLICT, message: 'Duplicate record exists' },
  '23503': { status: HttpStatus.BAD_REQUEST, message: 'Invalid reference' },
  '23514': { status: HttpStatus.BAD_REQUEST, message: 'Constraint check failed' },
  '23P01': { status: HttpStatus.CONFLICT, message: 'Resource already booked or conflicting range' },
  '23001': { status: HttpStatus.FORBIDDEN, message: 'Operation restricted on immutable record' },
  '42501': { status: HttpStatus.FORBIDDEN, message: 'Insufficient database privileges' },
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: unknown = null;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, unknown>;
        message = (obj.message as string) || exception.message;
        errors = obj.errors ?? (Array.isArray(obj.message) ? obj.message : null);
      }
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      'code' in exception
    ) {
      const pgErr = exception as { code: string; message?: string; detail?: string };
      const mapped = PG_ERROR_MAP[pgErr.code];
      if (mapped) {
        statusCode = mapped.status;
        message = mapped.message;
        errors = null;
      }
    }

    response.status(statusCode).json({
      success: false,
      statusCode,
      message,
      data: null,
      errors,
    });
  }
}
