import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthContext, AuthenticatedRequest } from './auth.types';

export const IS_PUBLIC = 'itcamp:isPublic';
export const REQUIRED_PERMISSIONS = 'itcamp:permissions';
export const ALLOW_PENDING_MFA = 'itcamp:allowPendingMfa';
export const ALLOW_WITHOUT_MFA_ENROLLMENT = 'itcamp:allowWithoutMfaEnrollment';
export const REQUIRE_RECENT_AUTH = 'itcamp:requireRecentAuth';

/** Route accessible sans session. Toute autre route exige une session valide (deny by default). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Permissions requises (toutes). Vérifiées côté serveur à partir de la base. */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

/** Route utilisable alors que le second facteur n'a pas encore été vérifié (vérification MFA, déconnexion). */
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA, true);

/** Route utilisable par un compte administratif qui n'a pas encore configuré sa MFA obligatoire. */
export const AllowWithoutMfaEnrollment = () => SetMetadata(ALLOW_WITHOUT_MFA_ENROLLMENT, true);

/** Opération sensible : exige une preuve d'identité récente (SR-AUTH-6). */
export const RequireRecentAuth = () => SetMetadata(REQUIRE_RECENT_AUTH, true);

/** Injecte le contexte d'authentification résolu par le guard. */
export const CurrentAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth;
  if (!auth) throw new Error('CurrentAuth utilisé sur une route publique');
  return auth satisfies AuthContext;
});

/**
 * Contexte d'authentification facultatif, pour une route `@Public()` qui s'enrichit quand le visiteur est connecté
 * (inscription, progression). Une session dont le second facteur n'est pas vérifié compte comme anonyme.
 */
export const OptionalAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth;
  if (!auth || (auth.mfaEnabled && !auth.mfaVerified)) return null;
  return auth satisfies AuthContext;
});
