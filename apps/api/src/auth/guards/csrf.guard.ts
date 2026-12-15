import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { APP_CONFIG } from '../../config/config.module';
import type { AppConfig } from '../../config/env.schema';
import { safeEqual } from '../../security/crypto';
import type { AuthenticatedRequest } from '../auth.types';
import { SessionService } from '../session.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protection CSRF (SR-HTTP-5, T23), en complément de SameSite=Lax :
 * 1. toute requête mutante portant un en-tête Origin doit provenir d'une origine autorisée ;
 *    `Sec-Fetch-Site: cross-site` est refusé ;
 * 2. une requête mutante authentifiée par cookie doit présenter `X-CSRF-Token`, égal au jeton
 *    signé lié à la session (double-submit signé).
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.allowedOrigins = new Set(config.API_CORS_ORIGINS.map((o) => new URL(o).origin));
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(req.method)) return true;

    const origin = req.headers.origin;
    if (origin !== undefined && !this.allowedOrigins.has(origin)) {
      throw new ForbiddenException({ message: 'Origine non autorisée.', code: 'csrf_origin' });
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      throw new ForbiddenException({ message: 'Requête intersite refusée.', code: 'csrf_origin' });
    }

    if (req.auth) {
      const header = req.headers['x-csrf-token'];
      const provided = typeof header === 'string' ? header : '';
      if (!safeEqual(provided, this.sessions.csrfTokenFor(req.auth.sessionId))) {
        throw new ForbiddenException({
          message: 'Jeton CSRF invalide ou absent.',
          code: 'csrf_token',
        });
      }
    }
    return true;
  }
}
