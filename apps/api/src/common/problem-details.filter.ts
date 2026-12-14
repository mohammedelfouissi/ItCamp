import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/** Corps d'erreur conforme à la RFC 9457 (Problem Details for HTTP APIs). */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  requestId?: string;
  errors?: string[];
}

const TITLES: Partial<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

function extractMessages(response: string | object): { detail?: string; errors?: string[] } {
  if (typeof response === 'string') return { detail: response };
  const message = (response as { message?: unknown }).message;
  if (Array.isArray(message)) {
    return { detail: 'La requête contient des données invalides.', errors: message.map(String) };
  }
  if (typeof message === 'string') return { detail: message };
  return {};
}

/**
 * Convertit toute exception en `application/problem+json` (SR-HTTP-6).
 * Les erreurs inattendues sont journalisées côté serveur avec leur pile, mais le client
 * ne reçoit qu'un message générique : aucune stack trace ni détail interne n'est exposé.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & { id?: string }>();
    const response = ctx.getResponse<Response>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let detail: string | undefined = 'Une erreur inattendue est survenue.';
    let errors: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      ({ detail, errors } = extractMessages(exception.getResponse()));
      if (status >= 500) detail = 'Une erreur inattendue est survenue.';
    } else if (isBodyParserError(exception)) {
      status = exception.status;
      detail =
        status === 413
          ? 'Le corps de la requête est trop volumineux.'
          : 'Corps de requête invalide.';
    }

    if (status >= 500) {
      this.logger.error(
        { err: exception, requestId: request.id },
        exception instanceof Error ? exception.message : 'Unknown error',
      );
    }

    const body: ProblemDetails = {
      type: 'about:blank',
      title: TITLES[status] ?? 'Error',
      status,
      ...(detail ? { detail } : {}),
      instance: request.originalUrl?.split('?')[0],
      ...(request.id ? { requestId: request.id } : {}),
      ...(errors ? { errors } : {}),
    };

    response.status(status).type('application/problem+json').json(body);
  }
}

function isBodyParserError(error: unknown): error is { status: number; type: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { status?: unknown }).status === 'number' &&
    typeof (error as { type?: unknown }).type === 'string' &&
    (error as { status: number }).status >= 400 &&
    (error as { status: number }).status < 500
  );
}
