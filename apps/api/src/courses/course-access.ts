import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EDITABLE_STATUSES, type CourseStatus } from '@itcamp/content';
import type { AuthContext } from '../auth/auth.types';

export const notFound = () =>
  new NotFoundException({ message: 'Ressource introuvable.', code: 'not_found' });

export const versionConflict = (currentVersion: number) =>
  new ConflictException({
    message: 'Le contenu a été modifié entre-temps. Rechargez avant d’enregistrer.',
    code: 'version_conflict',
    currentVersion,
  });

export interface CourseAccessRow {
  id: string;
  ownerId: string;
  status: CourseStatus;
}

/** Lecture de la copie de travail : propriétaire (formateur), relecteur ou publieur (FR-RBAC-3). */
export function canReadWorkingCopy(auth: AuthContext, course: CourseAccessRow): boolean {
  if (course.ownerId === auth.userId && auth.permissions.has('course:update:own')) return true;
  return auth.permissions.has('course:review') || auth.permissions.has('course:publish');
}

/** Modification : propriétaire avec `course:update:own`, ou publieur. Un relecteur ne réécrit pas le cours. */
export function canEditWorkingCopy(auth: AuthContext, course: CourseAccessRow): boolean {
  if (course.ownerId === auth.userId && auth.permissions.has('course:update:own')) return true;
  return auth.permissions.has('course:publish');
}

export function assertReadable(auth: AuthContext, course: CourseAccessRow | null): CourseAccessRow {
  // 404 plutôt que 403 : on ne révèle pas l'existence d'un cours d'autrui.
  if (!course || !canReadWorkingCopy(auth, course)) throw notFound();
  return course;
}

export function assertEditable(auth: AuthContext, course: CourseAccessRow | null): CourseAccessRow {
  const readable = assertReadable(auth, course);
  if (!canEditWorkingCopy(auth, readable))
    throw new ForbiddenException({ message: 'Modification non autorisée.', code: 'forbidden' });
  if (!EDITABLE_STATUSES.includes(readable.status))
    throw new ConflictException({
      message: 'Le cours est en relecture ou archivé : repassez-le en brouillon pour le modifier.',
      code: 'course_locked',
    });
  return readable;
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}
