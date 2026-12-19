/**
 * Seeds de référence (idempotents) : rôles système, permissions de base, feature flags.
 * Aucun compte utilisateur n'est créé ici : les comptes de démonstration sont réservés
 * au seed de développement (Phase 2) et refusés en production.
 */
import { config as loadEnv } from 'dotenv';
import { createPrismaClient } from '../src/index';

loadEnv({ path: ['.env', '../.env'], quiet: true });

const ROLES = [
  { key: 'learner', name: 'Apprenant' },
  { key: 'instructor', name: 'Formateur' },
  { key: 'editor', name: 'Éditeur' },
  { key: 'admin', name: 'Administrateur' },
  { key: 'super_admin', name: 'Super administrateur' },
] as const;

const PERMISSIONS: Record<string, readonly string[]> = {
  learner: ['profile:read', 'profile:update', 'course:read', 'enrollment:create', 'ai:use'],
  instructor: ['course:create', 'course:update:own', 'course:submit:own', 'media:upload'],
  editor: ['course:review', 'course:approve', 'article:update'],
  admin: [
    'user:read',
    'user:update',
    'role:assign:basic',
    'category:manage',
    'course:publish',
    'audit:read',
    'media:manage',
    'certificate:revoke',
    'ai:manage',
  ],
  super_admin: [
    'role:assign:admin',
    'settings:manage',
    'integration:manage',
    'security-policy:manage',
  ],
};

// Héritage cumulatif : chaque rôle reçoit les permissions des rôles précédents (sauf editor/instructor croisés).
const INHERITS: Record<string, readonly string[]> = {
  learner: ['learner'],
  instructor: ['learner', 'instructor'],
  editor: ['learner', 'editor'],
  admin: ['learner', 'instructor', 'editor', 'admin'],
  super_admin: ['learner', 'instructor', 'editor', 'admin', 'super_admin'],
};

const FEATURE_FLAGS = [
  {
    key: 'code_execution',
    enabled: false,
    description: 'Exécution de code des apprenants (ADR-0007)',
  },
  { key: 'ai_assistant', enabled: false, description: 'Assistant ItCamp AI (Phase 7)' },
  { key: 'community', enabled: false, description: 'Discussions et commentaires' },
];

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquant');
  const prisma = createPrismaClient({ connectionString: url });
  try {
    const allPermissionKeys = [...new Set(Object.values(PERMISSIONS).flat())];
    await prisma.$transaction(async (tx) => {
      for (const key of allPermissionKeys) {
        await tx.permission.upsert({ where: { key }, update: {}, create: { key } });
      }
      for (const role of ROLES) {
        const saved = await tx.role.upsert({
          where: { key: role.key },
          update: { name: role.name, isSystem: true },
          create: { key: role.key, name: role.name, isSystem: true },
        });
        const keys = (INHERITS[role.key] ?? []).flatMap((r) => PERMISSIONS[r] ?? []);
        const perms = await tx.permission.findMany({ where: { key: { in: keys } } });
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: saved.id, permissionId: p.id })),
          skipDuplicates: true,
        });
      }
      for (const flag of FEATURE_FLAGS) {
        await tx.featureFlag.upsert({ where: { key: flag.key }, update: {}, create: flag });
      }
    });
    const counts = {
      roles: await prisma.role.count(),
      permissions: await prisma.permission.count(),
      featureFlags: await prisma.featureFlag.count(),
    };
    process.stdout.write(`Seed terminé : ${JSON.stringify(counts)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed échoué : ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
