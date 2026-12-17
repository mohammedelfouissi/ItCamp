import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isCertificateName } from '@itcamp/content';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { CatalogService } from '../courses/catalog.service';
import { isUniqueViolation, notFound } from '../courses/course-access';
import { PrismaService } from '../database/prisma.service';
import { AssessmentAccess } from './access';
import { renderCertificatePdf } from './certificate-pdf';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Identifiant public non devinable : 128 bits aléatoires encodés en base32 (26 caractères). */
export function newPublicCode(): string {
  const bytes = randomBytes(17);
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  let out = '';
  for (let i = 0; i < 26; i++) {
    out += BASE32[Number(bits & 31n)];
    bits >>= 5n;
  }
  return out;
}

export const isPublicCode = (value: string) => value.length === 26 && /^[A-Z2-7]+$/.test(value);

export interface Eligibility {
  enabled: boolean;
  courseCompleted: boolean;
  missingQuizzes: { id: string; title: string }[];
  eligible: boolean;
}

/**
 * Certificats internes (FR-CERT-1) : conditions d'obtention (certificat activé, cours terminé, quiz requis
 * réussis), identifiant non devinable, PDF avec QR code, vérification publique, révocation définitive et
 * journalisée. Jamais présentés comme des diplômes accrédités (PROJECT_SPEC A8).
 */
@Injectable()
export class CertificateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssessmentAccess,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  verifyUrl(code: string) {
    return `${this.config.WEB_BASE_URL.replace(/\/$/, '')}/fr/verify/${code}`;
  }

  // --- Équipe du cours ------------------------------------------------------------------------------------------

  async setting(auth: AuthContext, courseId: string) {
    await this.access.team(auth, courseId);
    const row = await this.db.certificateSetting.findUnique({ where: { courseId } });
    const issued = await this.db.certificate.count({ where: { courseId } });
    return { enabled: row?.enabled ?? false, issued };
  }

  async setSetting(auth: AuthContext, courseId: string, enabled: boolean, ctx: RequestContext) {
    await this.access.team(auth, courseId);
    await this.db.certificateSetting.upsert({
      where: { courseId },
      create: { courseId, enabled, updatedById: auth.userId },
      update: { enabled, updatedById: auth.userId },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: enabled ? 'certificate.enabled' : 'certificate.disabled',
        targetType: 'course',
        targetId: courseId,
      },
      ctx,
    );
    return this.setting(auth, courseId);
  }

  // --- Apprenant ------------------------------------------------------------------------------------------------

  async eligibility(userId: string, courseId: string): Promise<Eligibility> {
    const [setting, enrollment, required] = await Promise.all([
      this.db.certificateSetting.findUnique({ where: { courseId } }),
      this.db.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } }),
      this.db.quiz.findMany({
        where: { courseId, isPublished: true, requiredForCertificate: true },
        select: {
          id: true,
          title: true,
          attempts: { where: { userId, passed: true }, select: { id: true }, take: 1 },
        },
      }),
    ]);
    const enabled = setting?.enabled ?? false;
    const courseCompleted = enrollment?.status === 'COMPLETED';
    const missingQuizzes = required
      .filter((q) => q.attempts.length === 0)
      .map(({ id, title }) => ({ id, title }));
    return {
      enabled,
      courseCompleted,
      missingQuizzes,
      eligible: enabled && courseCompleted && missingQuizzes.length === 0,
    };
  }

  async request(auth: AuthContext, courseSlug: string, holderName: string, ctx: RequestContext) {
    const live = await this.catalog.resolveLive(courseSlug, auth);
    const course = await this.access.learner(auth, live.courseId);
    const name = holderName.trim().replace(/\s+/g, ' ');
    if (!isCertificateName(name)) {
      throw new BadRequestException({
        message: 'Nom en caractères latins (lettres, accents, espaces, apostrophes, tirets).',
        code: 'invalid_certificate_name',
      });
    }
    const existing = await this.db.certificate.findUnique({
      where: { userId_courseId: { userId: auth.userId, courseId: course.courseId } },
    });
    if (existing) return this.present(existing.id);
    const eligibility = await this.eligibility(auth.userId, course.courseId);
    if (!eligibility.eligible) {
      throw new ForbiddenException({
        message: 'Conditions d’obtention du certificat non remplies.',
        code: 'certificate_not_eligible',
      });
    }
    try {
      const created = await this.db.certificate.create({
        data: {
          publicCode: newPublicCode(),
          userId: auth.userId,
          courseId: course.courseId,
          holderName: name,
          courseTitle: course.title.slice(0, 160),
        },
      });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'certificate.issued',
          targetType: 'certificate',
          targetId: created.id,
          metadata: { courseId: course.courseId },
        },
        ctx,
      );
      return this.present(created.id);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await this.db.certificate.findUnique({
        where: { userId_courseId: { userId: auth.userId, courseId: course.courseId } },
      });
      if (!again) throw error;
      return this.present(again.id);
    }
  }

  private async present(id: string) {
    const c = await this.db.certificate.findUnique({
      where: { id },
      include: { revocation: true, course: { select: { slug: true } } },
    });
    if (!c) throw notFound();
    return {
      code: c.publicCode,
      holderName: c.holderName,
      courseTitle: c.courseTitle,
      courseSlug: c.course.slug,
      issuedAt: c.issuedAt,
      revoked: c.revocation !== null,
      revokedAt: c.revocation?.revokedAt ?? null,
      verifyUrl: this.verifyUrl(c.publicCode),
    };
  }

  async mine(auth: AuthContext) {
    const rows = await this.db.certificate.findMany({
      where: { userId: auth.userId },
      orderBy: { issuedAt: 'desc' },
      select: { id: true },
    });
    return { items: await Promise.all(rows.map((r) => this.present(r.id))) };
  }

  /** PDF du certificat, pour son titulaire seulement. */
  async pdf(auth: AuthContext, code: string) {
    if (!isPublicCode(code)) throw notFound();
    const c = await this.db.certificate.findUnique({
      where: { publicCode: code },
      include: { revocation: true },
    });
    if (!c || c.userId !== auth.userId) throw notFound();
    return renderCertificatePdf({
      holderName: c.holderName,
      courseTitle: c.courseTitle,
      issuedAt: c.issuedAt,
      publicCode: c.publicCode,
      verifyUrl: this.verifyUrl(c.publicCode),
      revoked: c.revocation !== null,
    });
  }

  // --- Vérification publique et révocation ----------------------------------------------------------------------

  /** Vérification publique : nom, cours, date et statut ; jamais l'email ni le motif de révocation. */
  async verify(code: string) {
    if (!isPublicCode(code)) throw notFound();
    const c = await this.db.certificate.findUnique({
      where: { publicCode: code },
      include: { revocation: true },
    });
    if (!c) throw notFound();
    return {
      code: c.publicCode,
      holderName: c.holderName,
      courseTitle: c.courseTitle,
      issuedAt: c.issuedAt,
      status: c.revocation ? 'REVOKED' : 'VALID',
      revokedAt: c.revocation?.revokedAt ?? null,
      issuer: 'ItCamp',
      accredited: false,
    };
  }

  async adminLookup(code: string) {
    if (!isPublicCode(code)) throw notFound();
    const c = await this.db.certificate.findUnique({
      where: { publicCode: code },
      include: {
        revocation: { include: { revokedBy: { select: { email: true } } } },
        user: { select: { email: true } },
      },
    });
    if (!c) throw notFound();
    return {
      code: c.publicCode,
      holderName: c.holderName,
      holderEmail: c.user.email,
      courseTitle: c.courseTitle,
      issuedAt: c.issuedAt,
      revocation: c.revocation
        ? {
            reason: c.revocation.reason,
            revokedAt: c.revocation.revokedAt,
            by: c.revocation.revokedBy?.email ?? null,
          }
        : null,
    };
  }

  async revoke(auth: AuthContext, code: string, reason: string, ctx: RequestContext) {
    if (!isPublicCode(code)) throw notFound();
    const c = await this.db.certificate.findUnique({
      where: { publicCode: code },
      include: { revocation: true },
    });
    if (!c) throw notFound();
    if (c.revocation) {
      throw new ConflictException({ message: 'Certificat déjà révoqué.', code: 'already_revoked' });
    }
    await this.db.certificateRevocation.create({
      data: { certificateId: c.id, revokedById: auth.userId, reason: reason.trim() },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'certificate.revoked',
        targetType: 'certificate',
        targetId: c.id,
        metadata: { reason: reason.trim().slice(0, 200) },
      },
      ctx,
    );
    return this.adminLookup(code);
  }
}
