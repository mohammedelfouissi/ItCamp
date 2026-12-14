import { Injectable, Logger } from '@nestjs/common';
import type { SecurityEventType } from '@itcamp/database';
import { PrismaService } from '../database/prisma.service';
import type { RequestContext } from '../common/request-context';

/** Événements de sécurité (connexions, échecs, MFA…) — distincts du journal d'audit administratif. */
@Injectable()
export class SecurityEventsService {
  private readonly logger = new Logger(SecurityEventsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(
    type: SecurityEventType,
    userId: string | null,
    ctx: RequestContext,
    metadata?: Record<string, string | number | boolean>,
  ): Promise<void> {
    try {
      await this.prisma.client.securityEvent.create({
        data: {
          type,
          userId,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          requestId: ctx.requestId,
          ...(metadata ? { metadata } : {}),
        },
      });
    } catch (error) {
      // Un échec de journalisation ne doit pas bloquer l'utilisateur, mais doit être visible.
      this.logger.error({ err: error, type }, 'Échec d enregistrement d un événement de sécurité');
    }
  }
}
