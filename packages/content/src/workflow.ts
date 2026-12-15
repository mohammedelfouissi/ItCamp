/**
 * Cycle de vie d'un cours (FR-CMS-4). La copie de travail passe par la relecture ; les apprenants ne voient
 * jamais la copie de travail mais un instantané figé au moment de la publication (ou de sa programmation).
 */
export const COURSE_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const COURSE_VISIBILITIES = ['PUBLIC', 'UNLISTED', 'PRIVATE', 'RESTRICTED'] as const;
export type CourseVisibility = (typeof COURSE_VISIBILITIES)[number];

export const COURSE_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];

/** Statuts dans lesquels la copie de travail peut être modifiée. Modifier un cours publié le repasse en brouillon. */
export const EDITABLE_STATUSES: readonly CourseStatus[] = ['DRAFT', 'PUBLISHED'];

export type Actor = 'owner' | 'reviewer' | 'publisher';

export interface TransitionRule {
  from: CourseStatus;
  to: CourseStatus;
  /** Qui peut déclencher la transition : propriétaire (avec permission), relecteur ou publieur. */
  allowed: readonly Actor[];
}

export const TRANSITIONS: readonly TransitionRule[] = [
  { from: 'DRAFT', to: 'IN_REVIEW', allowed: ['owner', 'publisher'] },
  { from: 'IN_REVIEW', to: 'DRAFT', allowed: ['owner', 'reviewer', 'publisher'] },
  { from: 'IN_REVIEW', to: 'APPROVED', allowed: ['reviewer'] },
  { from: 'APPROVED', to: 'DRAFT', allowed: ['owner', 'reviewer', 'publisher'] },
  { from: 'APPROVED', to: 'PUBLISHED', allowed: ['publisher'] },
  { from: 'APPROVED', to: 'SCHEDULED', allowed: ['publisher'] },
  { from: 'SCHEDULED', to: 'APPROVED', allowed: ['publisher'] },
  { from: 'PUBLISHED', to: 'ARCHIVED', allowed: ['publisher'] },
  { from: 'ARCHIVED', to: 'DRAFT', allowed: ['owner', 'publisher'] },
];

export interface ActorContext {
  isOwner: boolean;
  permissions: ReadonlySet<string>;
}

/** Rôles effectifs d'un utilisateur vis-à-vis d'un cours, dérivés des permissions serveur. */
export function actorsFor(ctx: ActorContext): Set<Actor> {
  const actors = new Set<Actor>();
  if (ctx.isOwner && ctx.permissions.has('course:submit:own')) actors.add('owner');
  // Quatre yeux : on ne relit pas son propre cours.
  if (!ctx.isOwner && ctx.permissions.has('course:approve')) actors.add('reviewer');
  if (ctx.permissions.has('course:publish')) actors.add('publisher');
  return actors;
}

export function findTransition(from: CourseStatus, to: CourseStatus): TransitionRule | undefined {
  return TRANSITIONS.find((t) => t.from === from && t.to === to);
}

export function canTransition(from: CourseStatus, to: CourseStatus, ctx: ActorContext): boolean {
  const rule = findTransition(from, to);
  if (!rule) return false;
  const actors = actorsFor(ctx);
  return rule.allowed.some((a) => actors.has(a));
}

/** Transitions proposées à l'utilisateur dans l'interface (l'API revérifie toujours). */
export function availableTransitions(from: CourseStatus, ctx: ActorContext): CourseStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && canTransition(from, t.to, ctx)).map(
    (t) => t.to,
  );
}

/** Statut affiché : une publication programmée dont l'heure est passée est publiée. */
export function effectiveStatus(status: CourseStatus, publishAt: Date | null, now = new Date()) {
  return status === 'SCHEDULED' && publishAt !== null && publishAt <= now ? 'PUBLISHED' : status;
}
