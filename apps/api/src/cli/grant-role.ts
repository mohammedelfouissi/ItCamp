import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuditService } from '../audit/audit.service';
import { ALL_ROLES, type RoleKey } from '../auth/auth.types';
import { AppConfigModule } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';

/**
 * Amorçage des rôles (FR-ADM, SR-AZ) : il n'existe aucun compte administrateur prédéfini.
 * Un opérateur ayant accès à la base attribue un rôle à un compte existant, vérifié et actif :
 *
 *   node dist/cli/grant-role.js --email personne@example.com --role super_admin --confirm
 *
 * L'opération est journalisée dans l'audit chaîné (acteur nul = opération système).
 */
@Module({ imports: [AppConfigModule], providers: [PrismaService, AuditService] })
class GrantRoleModule {}

const USAGE = 'Usage : grant-role --email <adresse> --role <rôle> --confirm';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      role: { type: 'string' },
      confirm: { type: 'boolean', default: false },
    },
  });
  const email = values.email?.trim().toLowerCase();
  const role = values.role as RoleKey | undefined;
  if (!email || !role || !ALL_ROLES.includes(role)) {
    throw new Error(`${USAGE}\nRôles : ${ALL_ROLES.join(', ')}`);
  }
  if (!values.confirm)
    throw new Error(`Ajoutez --confirm pour attribuer le rôle « ${role} ».\n${USAGE}`);

  const app = await NestFactory.createApplicationContext(GrantRoleModule, { logger: false });
  try {
    const prisma = app.get(PrismaService);
    const audit = app.get(AuditService);
    const user = await prisma.client.user.findFirst({
      where: { email, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!user) throw new Error('Aucun compte avec cette adresse.');
    if (user.status !== 'ACTIVE') throw new Error('Le compte doit être actif (adresse vérifiée).');
    const roleRow = await prisma.client.role.findUniqueOrThrow({ where: { key: role } });

    await prisma.client.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: roleRow.id } },
        create: { userId: user.id, roleId: roleRow.id },
        update: {},
      });
      await audit.record(
        {
          actorId: null,
          action: 'role.assigned',
          targetType: 'user',
          targetId: user.id,
          metadata: { role, via: 'cli' },
        },
        { ip: null, userAgent: null, requestId: null },
        tx,
      );
    });
    process.stdout.write(`Rôle « ${role} » attribué.\n`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
