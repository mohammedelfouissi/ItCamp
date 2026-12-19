import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

export interface Identity {
  userId: string;
  email: string;
  status: string;
  roles: string[];
  permissions: Set<string>;
  mfaEnabled: boolean;
}

/**
 * Charge l'identité, les rôles et les permissions depuis PostgreSQL à chaque requête authentifiée :
 * un changement de rôle ou une suspension prend effet immédiatement (SR-AZ-4).
 */
@Injectable()
export class IdentityService {
  constructor(private readonly prisma: PrismaService) {}

  async load(userId: string): Promise<Identity | null> {
    // SQL écrit à la main : une seule requête au lieu de six, sur le chemin de toutes les requêtes authentifiées.
    const rows = await this.prisma.client.$queryRaw<
      {
        email: string;
        status: string;
        mfaEnabled: boolean;
        roles: string[];
        permissions: string[];
      }[]
    >`
      SELECT u.email, u.status::text AS status,
             EXISTS (
               SELECT 1 FROM mfa_credentials m WHERE m.user_id = u.id AND m.enabled_at IS NOT NULL
             ) AS "mfaEnabled",
             ARRAY(
               SELECT r.key::text FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id
             ) AS roles,
             ARRAY(
               SELECT DISTINCT p.key::text FROM user_roles ur
               JOIN role_permissions rp ON rp.role_id = ur.role_id
               JOIN permissions p ON p.id = rp.permission_id
               WHERE ur.user_id = u.id
             ) AS permissions
      FROM users u
      WHERE u.id = ${userId}::uuid AND u.deleted_at IS NULL`;
    const user = rows[0];
    if (!user) return null;
    return {
      userId,
      email: user.email,
      status: user.status,
      roles: user.roles.sort(),
      permissions: new Set(user.permissions),
      mfaEnabled: user.mfaEnabled,
    };
  }
}
