import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APP_CONFIG } from '../../config/config.module';
import { type AppConfig, mfaRequiredForPrivileged } from '../../config/env.schema';
import { type AuthenticatedRequest, isPrivileged } from '../auth.types';
import {
  ALLOW_PENDING_MFA,
  ALLOW_WITHOUT_MFA_ENROLLMENT,
  IS_PUBLIC,
  REQUIRE_RECENT_AUTH,
} from '../decorators';
import { IdentityService } from '../identity.service';
import { SessionService } from '../session.service';

/**
 * Guard global (SR-AZ-1) : toute route est refusée sans session valide, sauf `@Public()`.
 * Applique aussi l'expiration d'inactivité, l'étape MFA, la MFA obligatoire des administrateurs
 * et la réauthentification des opérations sensibles.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly identities: IdentityService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const flag = (key: string) => this.reflector.getAllAndOverride<boolean>(key, targets) === true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isPublic = flag(IS_PUBLIC);

    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[this.sessions.cookieName];
    const token = typeof raw === 'string' ? raw : undefined;
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException({
        message: 'Authentification requise.',
        code: 'unauthenticated',
      });
    }

    const session = await this.sessions.resolve(token);
    const identity = session ? await this.identities.load(session.userId) : null;
    if (!session || !identity || identity.status !== 'ACTIVE') {
      if (session) await this.sessions.revoke(session.id);
      if (isPublic) return true;
      throw new UnauthorizedException({
        message: 'Session invalide ou expirée.',
        code: 'unauthenticated',
      });
    }

    const privileged = isPrivileged(identity.roles);
    const idleMinutes = privileged
      ? this.config.SESSION_IDLE_MINUTES_PRIVILEGED
      : this.config.SESSION_IDLE_MINUTES;
    if (Date.now() - session.lastSeenAt.getTime() > idleMinutes * 60_000) {
      await this.sessions.revoke(session.id);
      if (isPublic) return true;
      throw new UnauthorizedException({
        message: 'Session expirée par inactivité.',
        code: 'session_idle',
      });
    }

    req.auth = {
      sessionId: session.id,
      userId: identity.userId,
      email: identity.email,
      roles: identity.roles,
      permissions: identity.permissions,
      mfaEnabled: identity.mfaEnabled,
      mfaVerified: session.mfaVerified,
      authenticatedAt: session.authenticatedAt,
    };
    await this.sessions.touch(session, token);
    if (isPublic) return true;

    if (identity.mfaEnabled && !session.mfaVerified && !flag(ALLOW_PENDING_MFA)) {
      throw new UnauthorizedException({ message: 'Second facteur requis.', code: 'mfa_required' });
    }
    if (
      privileged &&
      !identity.mfaEnabled &&
      mfaRequiredForPrivileged(this.config) &&
      !flag(ALLOW_WITHOUT_MFA_ENROLLMENT)
    ) {
      throw new ForbiddenException({
        message: "La MFA est obligatoire pour les comptes administratifs. Configurez-la d'abord.",
        code: 'mfa_enrollment_required',
      });
    }
    if (flag(REQUIRE_RECENT_AUTH)) {
      const ageMs = Date.now() - session.authenticatedAt.getTime();
      if (ageMs > this.config.REAUTH_WINDOW_MINUTES * 60_000) {
        throw new ForbiddenException({
          message: 'Confirmez votre identité pour effectuer cette opération.',
          code: 'reauthentication_required',
        });
      }
    }
    return true;
  }
}
