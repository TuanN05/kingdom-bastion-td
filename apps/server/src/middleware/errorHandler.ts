import type { ApiErrorDTO } from '@kingdom-bastion/shared';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly extra?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppHttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

export function formatZodError(err: ZodError): string {
  return err.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${path}${issue.message}`;
    })
    .join('; ');
}

export function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof ZodError) {
    const body: ApiErrorDTO = {
      error: 'VALIDATION_ERROR',
      message: formatZodError(error),
      statusCode: 400,
    };
    void reply.status(400).send(body);
    return;
  }

  if (error instanceof AppHttpError) {
    const body: ApiErrorDTO & Record<string, unknown> = {
      error: error.code,
      message: error.message,
      statusCode: error.statusCode,
      ...(error.extra ?? {}),
    };
    void reply.status(error.statusCode).send(body);
    return;
  }

  const fastifyErr = error as FastifyError;
  if (typeof fastifyErr.statusCode === 'number' && fastifyErr.statusCode >= 400 && fastifyErr.statusCode < 500) {
    const code =
      fastifyErr.statusCode === 429
        ? 'TOO_MANY_REQUESTS'
        : fastifyErr.statusCode === 401
          ? 'UNAUTHORIZED'
          : fastifyErr.code ?? 'BAD_REQUEST';

    const body: ApiErrorDTO = {
      error: code,
      message: fastifyErr.message || 'Bad Request',
      statusCode: fastifyErr.statusCode,
    };
    void reply.status(fastifyErr.statusCode).send(body);
    return;
  }

  request.log.error({ err: error }, 'Unhandled server error');
  const body: ApiErrorDTO = {
    error: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred',
    statusCode: 500,
  };
  void reply.status(500).send(body);
}
