import { ArgumentsHost, CallHandler, Catch, ExecutionContext, ExceptionFilter, HttpException, HttpStatus, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Response } from 'express';
import { Observable, map } from 'rxjs';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const details = error instanceof HttpException ? error.getResponse() : null;
    const message = status === 500 ? 'Internal server error' : typeof details === 'string' ? details : (details as {message?: string | string[]})?.message ?? 'Request failed';
    if (status === 500) this.logger.error(JSON.stringify({ event: 'request_failed', status }));
    response.status(status).json({ error: { status, message } });
  }
}

@Injectable()
export class ResponseEnvelope implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((value: unknown) => {
      if (value === undefined) return undefined;
      if (value !== null && typeof value === 'object' && 'data' in value) return value;
      return { data: value };
    }));
  }
}
