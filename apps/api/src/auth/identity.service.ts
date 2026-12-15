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
    const user = await this.prisma.client.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        status: true,
        mfaCredential: { select: { enabledAt: true } },
        roles: {
          select: {
            role: {
              select: {
                key: true,
                permissions: { select: { permission: { select: { key: true } } } },
              },
            },
          },
        },
      },
    });
    if (!user) return null;
    const roles = user.roles.map((r) => r.role.key).sort();
    const permissions = new Set(
      user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)),
    );
    return {
      userId: user.id,
      email: user.email,
      status: user.status,
      roles,
      permissions,
      mfaEnabled: Boolean(user.mfaCredential?.enabledAt),
    };
  }
}
