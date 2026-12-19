// Doit rester le premier import : instrumente les bibliothèques avant leur chargement.
import { stopTracing } from './observability/tracing';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Queue, Worker, type Job } from 'bullmq';
import { Logger } from 'nestjs-pino';
import { AiIndexService } from './ai/ai-index.service';
import { APP_CONFIG } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { MediaProcessorService } from './media/media-processor.service';
import { bullConnection, MEDIA_QUEUE, type MediaJobData } from './media/media-queue.service';
import { StorageService } from './media/storage.service';
import { jobs, startMetricsServer, trackQueue } from './observability/metrics';
import { WorkerModule } from './worker.module';

type JobName = 'scan' | 'transcode' | 'cleanup';

const AI_QUEUE = 'ai-index';

/** Worker des médias (BullMQ) : analyse antivirus, vérification du type réel, transcodage HLS, nettoyage. */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.enableShutdownHooks();
  const config = app.get<AppConfig>(APP_CONFIG);
  const processor = app.get(MediaProcessorService);
  await app.get(StorageService).ensureBuckets();
  const connection = bullConnection(config.REDIS_URL);

  const scheduler = new Queue(MEDIA_QUEUE, { connection });
  await scheduler.upsertJobScheduler('cleanup', { every: 15 * 60 * 1000 }, { name: 'cleanup' });
  startMetricsServer(config.METRICS_PORT);
  trackQueue(MEDIA_QUEUE, () => scheduler.getJobCounts());

  const worker = new Worker<MediaJobData, unknown, JobName>(
    MEDIA_QUEUE,
    async (job: Job<MediaJobData, unknown, JobName>) => {
      if (job.name === 'scan') return processor.scan(job.data.assetId);
      if (job.name === 'transcode') return processor.transcode(job.data.assetId);
      return processor.cleanupExpiredUploads();
    },
    { connection, concurrency: config.WORKER_CONCURRENCY, lockDuration: 5 * 60 * 1000 },
  );
  worker.on('failed', (job, error) => {
    jobs.inc({ queue: MEDIA_QUEUE, job: job?.name ?? 'unknown', result: 'failed' });
    if (!job || job.name === 'cleanup') return;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1);
    logger.warn(
      { jobId: job.id, attempt: job.attemptsMade, final, err: error.message },
      'Job média en échec',
    );
    if (final) {
      void processor.markFailed(job.data.assetId, String(job.id), 'processing_failed');
    }
  });
  worker.on('completed', (job) => {
    jobs.inc({ queue: MEDIA_QUEUE, job: job.name, result: 'completed' });
    logger.log({ jobId: job.id, name: job.name }, 'Job média terminé');
  });
  logger.log({ concurrency: config.WORKER_CONCURRENCY }, 'Worker médias démarré');

  // Assistant IA (facultatif) : calcule chaque minute les embeddings manquants, sans bloquer les médias.
  const aiIndex = app.get(AiIndexService);
  let aiWorker: Worker | undefined;
  let aiQueue: Queue | undefined;
  if (config.AI_SERVICE_URL) {
    const queue = new Queue(AI_QUEUE, { connection });
    aiQueue = queue;
    await queue.upsertJobScheduler(
      'index',
      { every: 60 * 1000 },
      { name: 'index', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    trackQueue(AI_QUEUE, () => queue.getJobCounts());
    aiWorker = new Worker(AI_QUEUE, () => aiIndex.run(), {
      connection,
      concurrency: 1,
      lockDuration: 5 * 60 * 1000,
    });
    aiWorker.on('completed', () =>
      jobs.inc({ queue: AI_QUEUE, job: 'index', result: 'completed' }),
    );
    aiWorker.on('failed', (_job, error) => {
      jobs.inc({ queue: AI_QUEUE, job: 'index', result: 'failed' });
      logger.warn({ err: error.message }, 'Indexation IA en échec, nouvel essai dans une minute');
    });
  }

  const stop = async () => {
    await aiWorker?.close();
    await worker.close();
    await aiQueue?.close();
    await scheduler.close();
    await app.close();
    await stopTracing();
    process.exit(0);
  };
  process.once('SIGTERM', () => void stop());
  process.once('SIGINT', () => void stop());
}

bootstrap().catch((error: unknown) => {
  process.stderr.write(
    `Échec du démarrage du worker : ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
