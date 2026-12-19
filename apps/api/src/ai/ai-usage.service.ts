import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AiOperation } from '@itcamp/database';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import type { AiInfo } from './ai-client.service';

const DAY_MS = 86_400_000;
/** Verrou consultatif : les réservations sont sérialisées, deux requêtes ne peuvent pas dépasser le même quota. */
const QUOTA_LOCK = 7_130_001;
/** Réserve pour la réponse du modèle, ajustée à la consommation réelle après l'appel. */
const OUTPUT_RESERVE = 1500;

/** Estimation prudente : environ 3 caractères par jeton en français. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

export interface Consumption {
  inputTokens: number;
  outputTokens: number;
}

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Quotas et budget de l'assistant (SR-AI, LLM10) : réservation avant l'appel, consommation réelle ensuite. */
@Injectable()
export class AiUsageService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  async quota(userId: string) {
    const used = await this.prisma.client.aiUsageRecord.aggregate({
      where: {
        userId,
        status: { not: 'FAILED' },
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
      },
      _count: { _all: true },
      _sum: { tokens: true },
    });
    return {
      requests: { used: used._count._all, limit: this.config.AI_DAILY_REQUESTS_PER_USER },
      tokens: { used: used._sum.tokens ?? 0, limit: this.config.AI_DAILY_TOKENS_PER_USER },
    };
  }

  private async reserve(
    userId: string | null,
    operation: AiOperation,
    info: AiInfo,
    estimate: number,
  ): Promise<string> {
    const now = new Date();
    return this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${QUOTA_LOCK}::bigint)`;
      const month = await tx.aiUsageRecord.aggregate({
        where: { status: { not: 'FAILED' }, createdAt: { gte: monthStart(now) } },
        _sum: { tokens: true },
      });
      if ((month._sum.tokens ?? 0) + estimate > this.config.AI_MONTHLY_TOKEN_BUDGET) {
        throw new ServiceUnavailableException({
          message: 'Le budget mensuel de l’assistant IA est épuisé.',
          code: 'ai_budget_exhausted',
        });
      }
      if (userId) {
        const day = await tx.aiUsageRecord.aggregate({
          where: {
            userId,
            status: { not: 'FAILED' },
            createdAt: { gt: new Date(now.getTime() - DAY_MS) },
          },
          _count: { _all: true },
          _sum: { tokens: true },
        });
        if (
          day._count._all >= this.config.AI_DAILY_REQUESTS_PER_USER ||
          (day._sum.tokens ?? 0) + estimate > this.config.AI_DAILY_TOKENS_PER_USER
        ) {
          throw new HttpException(
            {
              message: 'Vous avez atteint votre quota quotidien de l’assistant IA.',
              code: 'ai_quota_exceeded',
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
      const record = await tx.aiUsageRecord.create({
        data: {
          userId,
          operation,
          provider: info.provider,
          model: operation === 'EMBED' ? info.embedding_model : info.chat_model,
          tokens: estimate,
        },
        select: { id: true },
      });
      return record.id;
    });
  }

  /** Exécute `run` dans les limites de quota. Un échec du fournisseur ne consomme rien. */
  async track<T extends Consumption>(
    userId: string | null,
    operation: AiOperation,
    info: AiInfo,
    inputText: string,
    run: () => Promise<T>,
  ): Promise<T> {
    const estimate = estimateTokens(inputText) + (operation === 'EMBED' ? 0 : OUTPUT_RESERVE);
    const id = await this.reserve(userId, operation, info, estimate);
    const startedAt = Date.now();
    try {
      const result = await run();
      await this.prisma.client.aiUsageRecord.update({
        where: { id },
        data: {
          status: 'DONE',
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          tokens: result.inputTokens + result.outputTokens,
          durationMs: Date.now() - startedAt,
        },
      });
      return result;
    } catch (error) {
      await this.prisma.client.aiUsageRecord.update({
        where: { id },
        data: { status: 'FAILED', tokens: 0, durationMs: Date.now() - startedAt },
      });
      throw error;
    }
  }

  /** Consommation du mois en cours, pour l'administration : totaux seulement, aucune question d'utilisateur. */
  async monthly() {
    const since = monthStart(new Date());
    const [byOperation, users] = await Promise.all([
      this.prisma.client.aiUsageRecord.groupBy({
        by: ['operation', 'status'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { tokens: true },
        _avg: { durationMs: true },
      }),
      this.prisma.client.aiUsageRecord.findMany({
        where: { createdAt: { gte: since }, userId: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      }),
    ]);
    return {
      since,
      budget: this.config.AI_MONTHLY_TOKEN_BUDGET,
      tokens: byOperation.reduce((sum, r) => sum + (r._sum.tokens ?? 0), 0),
      users: users.length,
      operations: byOperation.map((r) => ({
        operation: r.operation,
        status: r.status,
        requests: r._count._all,
        tokens: r._sum.tokens ?? 0,
        averageMs: r._avg.durationMs === null ? null : Math.round(r._avg.durationMs),
      })),
    };
  }
}
