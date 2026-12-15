import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';

export const MEDIA_QUEUE = 'media';
export type MediaJobName = 'scan' | 'transcode';
export interface MediaJobData {
  assetId: string;
}

/** Connexion BullMQ dédiée (BullMQ impose `maxRetriesPerRequest: null`). */
export function bullConnection(redisUrl: string) {
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

/**
 * Producteur de la file des médias. Chaque étape a un identifiant stable (`scan-<id>`, `transcode-<id>`) :
 * un double appel n'ajoute pas de second job (idempotence), tracée aussi dans `processing_jobs`.
 */
@Injectable()
export class MediaQueueService implements OnModuleDestroy {
  private queue: Queue<MediaJobData, unknown, MediaJobName> | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  private get q() {
    this.queue ??= new Queue<MediaJobData, unknown, MediaJobName>(MEDIA_QUEUE, {
      connection: bullConnection(this.config.REDIS_URL),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    });
    return this.queue;
  }

  async enqueue(name: MediaJobName, assetId: string): Promise<void> {
    const jobKey = `${name}-${assetId}`;
    await this.prisma.client.processingJob.upsert({
      where: { jobKey },
      create: { assetId, jobKey, kind: name },
      update: {},
    });
    await this.q.add(name, { assetId }, { jobId: jobKey });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
