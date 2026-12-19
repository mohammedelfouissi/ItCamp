import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestContext } from '../common/request-context';
import { PrismaService } from '../database/prisma.service';
import { ADMIN_ASSIGNABLE_ROLES, type AuthContext } from '../auth/auth.types';
import { SessionService } from '../auth/session.service';
import { CurrentAuth, RequirePermissions } from '../auth/decorators';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { AssignRoleDto, CursorQueryDto, RoleParamDto, UserStatusDto } from './dto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Administration des utilisateurs et des rôles. Chaque modification est auditée. */
@ApiTags('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('users')
  @RequirePermissions('user:read')
  async listUsers(@Query() query: CursorQueryDto) {
    const take = query.limit ?? 20;
    if (query.cursor && !UUID.test(query.cursor)) {
      throw new BadRequestException({ message: 'Curseur invalide.', code: 'invalid_cursor' });
    }
    const rows = await this.prisma.client.user.findMany({
      where: { deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      // Projection explicite (SR-AZ-3) : jamais de hash de mot de passe ni de secret.
      select: {
        id: true,
        email: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        profile: { select: { displayName: true } },
        roles: { select: { role: { select: { key: true } } } },
        mfaCredential: { select: { enabledAt: true } },
      },
    });
    const items = rows.slice(0, take).map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.profile?.displayName ?? null,
      status: u.status,
      roles: u.roles.map((r) => r.role.key).sort(),
      mfaEnabled: Boolean(u.mfaCredential?.enabledAt),
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    }));
    return { items, nextCursor: rows.length > take ? (items[items.length - 1]?.id ?? null) : null };
  }

  @Post('users/:id/roles')
  @HttpCode(204)
  @RequirePermissions('role:assign:basic')
  async assignRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: AssignRoleDto,
    @Req() req: Request,
  ) {
    this.assertCanManageRole(auth, userId, dto.role);
    const [user, role] = await Promise.all([
      this.prisma.client.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.client.role.findUnique({ where: { key: dto.role }, select: { id: true } }),
    ]);
    if (!user || !role)
      throw new NotFoundException({ message: 'Utilisateur introuvable.', code: 'not_found' });
    await this.prisma.client.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_roleId: { userId, roleId: role.id } },
        create: { userId, roleId: role.id, grantedById: auth.userId },
        update: {},
      });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'role.assigned',
          targetType: 'user',
          targetId: userId,
          metadata: { role: dto.role },
        },
        requestContext(req),
        tx,
      );
    });
  }

  @Delete('users/:id/roles/:role')
  @HttpCode(204)
  @RequirePermissions('role:assign:basic')
  async revokeRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Param() params: RoleParamDto,
    @Req() req: Request,
  ) {
    this.assertCanManageRole(auth, userId, params.role);
    const role = await this.prisma.client.role.findUnique({
      where: { key: params.role },
      select: { id: true },
    });
    if (!role) throw new NotFoundException({ message: 'Rôle introuvable.', code: 'not_found' });
    await this.prisma.client.$transaction(async (tx) => {
      if (params.role === 'super_admin') {
        // Verrou : deux retraits simultanés ne peuvent pas supprimer les deux derniers super administrateurs.
        await tx.$queryRaw`SELECT 1 FROM roles WHERE id = ${role.id}::uuid FOR UPDATE`;
        const remaining = await tx.userRole.count({
          where: { roleId: role.id, userId: { not: userId } },
        });
        if (remaining === 0) {
          throw new BadRequestException({
            message: 'Impossible de retirer le dernier super administrateur.',
            code: 'last_super_admin',
          });
        }
      }
      const deleted = await tx.userRole.deleteMany({ where: { userId, roleId: role.id } });
      if (deleted.count === 0)
        throw new NotFoundException({ message: 'Attribution introuvable.', code: 'not_found' });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'role.revoked',
          targetType: 'user',
          targetId: userId,
          metadata: { role: params.role },
        },
        requestContext(req),
        tx,
      );
    });
  }

  /** Suspension : connexion refusée et sessions fermées aussitôt. Réversible. */
  @Post('users/:id/status')
  @HttpCode(204)
  @RequirePermissions('user:update')
  async setStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: UserStatusDto,
    @Req() req: Request,
  ) {
    const user = await this.prisma.client.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { roles: { select: { role: { select: { key: true } } } } },
    });
    if (!user)
      throw new NotFoundException({ message: 'Utilisateur introuvable.', code: 'not_found' });
    // Mêmes règles que pour les rôles : jamais soi-même, et un compte administratif exige un super administrateur.
    const keys = user.roles.map((r) => r.role.key);
    const privileged = ADMIN_ASSIGNABLE_ROLES.find((role) => keys.includes(role));
    this.assertCanManageRole(auth, userId, privileged ?? 'learner');
    const suspend = dto.status === 'SUSPENDED';
    await this.prisma.client.$transaction(async (tx) => {
      // Un compte jamais vérifié ne peut pas être activé par ce biais.
      const updated = await tx.user.updateMany({
        where: { id: userId, deletedAt: null, status: suspend ? 'ACTIVE' : 'SUSPENDED' },
        data: { status: dto.status },
      });
      if (updated.count === 0) {
        throw new BadRequestException({
          message: 'Ce changement de statut est impossible.',
          code: 'invalid_status_change',
        });
      }
      await this.audit.record(
        {
          actorId: auth.userId,
          action: suspend ? 'user.suspended' : 'user.reactivated',
          targetType: 'user',
          targetId: userId,
        },
        requestContext(req),
        tx,
      );
    });
    if (suspend) await this.sessions.revokeAllForUser(userId);
  }

  @Get('audit-logs')
  @RequirePermissions('audit:read')
  async auditLogs(@Query() query: CursorQueryDto) {
    const take = query.limit ?? 50;
    const cursor = query.cursor && /^\d+$/.test(query.cursor) ? BigInt(query.cursor) : undefined;
    const rows = await this.prisma.client.auditLog.findMany({
      orderBy: { id: 'desc' },
      take: take + 1,
      ...(cursor !== undefined ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        actorId: true,
        action: true,
        targetType: true,
        targetId: true,
        metadata: true,
        ip: true,
        requestId: true,
        createdAt: true,
      },
    });
    const items = rows.slice(0, take).map((r) => ({ ...r, id: r.id.toString() }));
    return { items, nextCursor: rows.length > take ? (items[items.length - 1]?.id ?? null) : null };
  }

  @Get('audit-logs/verify')
  @RequirePermissions('audit:read')
  verifyAudit() {
    return this.audit.verifyChain();
  }

  /** Séparation des privilèges : pas d'auto-attribution ; rôles admin réservés au super admin, réauthentifié. */
  private assertCanManageRole(auth: AuthContext, targetUserId: string, role: string): void {
    if (targetUserId === auth.userId) {
      throw new ForbiddenException({
        message: 'Vous ne pouvez pas modifier vos propres rôles.',
        code: 'self_role_change',
      });
    }
    if ((ADMIN_ASSIGNABLE_ROLES as readonly string[]).includes(role)) {
      if (!auth.permissions.has('role:assign:admin')) {
        throw new ForbiddenException({ message: 'Accès refusé.', code: 'forbidden' });
      }
      const ageMs = Date.now() - auth.authenticatedAt.getTime();
      if (ageMs > this.config.REAUTH_WINDOW_MINUTES * 60_000) {
        throw new ForbiddenException({
          message: 'Confirmez votre identité pour effectuer cette opération.',
          code: 'reauthentication_required',
        });
      }
    }
  }
}
