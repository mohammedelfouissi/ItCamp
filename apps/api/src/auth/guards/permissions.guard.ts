import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth.types';
import { REQUIRED_PERMISSIONS } from '../decorators';

/** Vérifie les permissions déclarées par `@RequirePermissions()` (RBAC, SR-AZ). */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const auth = context.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth || !required.every((permission) => auth.permissions.has(permission))) {
      throw new ForbiddenException({ message: 'Accès refusé.', code: 'forbidden' });
    }
    return true;
  }
}
