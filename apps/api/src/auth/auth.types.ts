import type { Request } from 'express';

/** Rôles système (seed). Les permissions effectives viennent de la base, jamais du client. */
export const PRIVILEGED_ROLES = ['admin', 'super_admin'] as const;
export const BASIC_ASSIGNABLE_ROLES = ['learner', 'instructor', 'editor'] as const;
export const ADMIN_ASSIGNABLE_ROLES = ['admin', 'super_admin'] as const;
export const ALL_ROLES = [...BASIC_ASSIGNABLE_ROLES, ...ADMIN_ASSIGNABLE_ROLES] as const;
export type RoleKey = (typeof ALL_ROLES)[number];

/** Identité résolue côté serveur pour la requête courante. */
export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  authenticatedAt: Date;
}

export type AuthenticatedRequest = Request & { auth?: AuthContext; id?: string };

export function isPrivileged(roles: readonly string[]): boolean {
  return roles.some((role) => (PRIVILEGED_ROLES as readonly string[]).includes(role));
}
