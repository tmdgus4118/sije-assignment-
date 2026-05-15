import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch = (exception: unknown, host: ArgumentsHost): void => {
    try {
      const ctx = host.switchToHttp();
      const res = ctx.getResponse<Response>();
      const req = ctx.getRequest<Request>();

      const status =
        exception instanceof HttpException
          ? exception.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR;

      let message: string | string[] = '요청을 처리하는 중 오류가 발생했습니다.';
      let error = 'InternalServerError';

      if (exception instanceof HttpException) {
        const body = exception.getResponse();
        if (typeof body === 'string') {
          message = body;
        } else if (typeof body === 'object' && body !== null) {
          const obj = body as Record<string, unknown>;
          message = (obj.message as string | string[]) ?? exception.message;
          error = (obj.error as string) ?? exception.name;
        }
      } else if (exception instanceof Error) {
        message = exception.message;
        error = exception.name;
      }

      if (status >= 500) {
        this.logger.error(
          `[${req.method}] ${req.url} -> ${status} ${error}: ${Array.isArray(message) ? message.join(', ') : message}`,
          exception instanceof Error ? exception.stack : undefined,
        );
      }

      res.status(status).json({
        statusCode: status,
        error,
        message,
        path: req.url,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      this.logger.error(`Exception filter failed: ${(err as Error).message}`);
      const res = host.switchToHttp().getResponse<Response>();
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'InternalServerError',
        message: '예외 처리 중 오류가 발생했습니다.',
        timestamp: new Date().toISOString(),
      });
    }
  };
}
