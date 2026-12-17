import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService } from '../courses/catalog.service';
import { canEditWorkingCopy, notFound } from '../courses/course-access';
import type { CourseSnapshot } from '../courses/snapshot';
import { PrismaService } from '../database/prisma.service';

export interface LearnerCourse {
  courseId: string;
  slug: string;
  title: string;
  snapshot: CourseSnapshot;
  enrollmentStatus: 'ACTIVE' | 'COMPLETED';
}

/**
 * Contrôles d'accès des évaluations (SR-AZ-2) :
 * - équipe du cours (propriétaire avec `course:update:own`, ou publieur) pour la banque, les quiz, la correction ;
 * - apprenant inscrit (inscription active ou terminée) à un cours en ligne pour passer un quiz ou soumettre.
 * Ressource d'autrui ou inaccessible : 404, sans révéler son existence.
 */
@Injectable()
export class AssessmentAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  async team(auth: AuthContext, courseId: string) {
    const course = await this.prisma.client.course.findUnique({
      where: { id: courseId },
      select: { id: true, ownerId: true, status: true, title: true },
    });
    if (!course || !canEditWorkingCopy(auth, course)) throw notFound();
    return course;
  }

  /** Apprenant : cours en ligne, non retiré, et inscription non abandonnée. */
  async learner(auth: AuthContext, courseId: string): Promise<LearnerCourse> {
    const course = await this.prisma.client.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        slug: true,
        withdrawnAt: true,
        enrollments: { where: { userId: auth.userId }, select: { status: true } },
      },
    });
    if (!course || course.withdrawnAt) throw notFound();
    const live = await this.catalog.liveSnapshotById(courseId);
    if (!live) throw notFound();
    const status = course.enrollments[0]?.status;
    if (status !== 'ACTIVE' && status !== 'COMPLETED') {
      throw new ForbiddenException({
        message: 'Inscrivez-vous au cours pour accéder à cette activité.',
        code: 'enrollment_required',
      });
    }
    return {
      courseId: course.id,
      slug: course.slug,
      title: live.snapshot.course.title,
      snapshot: live.snapshot,
      enrollmentStatus: status,
    };
  }
}

/** Leçons du dernier instantané en ligne, par identifiant (liens de révision). */
export function lessonIndex(
  snapshot: CourseSnapshot,
): Map<string, { slug: string; title: string }> {
  return new Map(
    snapshot.modules.flatMap((m) => m.lessons.map((l) => [l.id, { slug: l.slug, title: l.title }])),
  );
}
